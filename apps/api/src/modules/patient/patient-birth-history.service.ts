import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  PatientAlreadyMergedError,
  REFERENCE_CATALOG_READER_PORT,
  SpecialtyNotEnabledError,
  type ReferenceCatalogReaderPort,
} from '@nexamed/core';
import {
  hasAnyBirthHistoryValue,
  specialtyCapabilities,
  type BirthHistory,
  type BirthHistoryResponse,
  type SaveBirthHistoryRequest,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { PatientRepository } from './patient.repository';
import { PatientBirthHistoryRepository, type BirthHistoryData, type BirthHistoryRow } from './patient-birth-history.repository';

const FIELD_KEYS = ['gestationalAgeWeeks', 'deliveryMethod', 'birthWeightGram', 'birthLengthMm', 'birthHeadCircumferenceMm', 'apgar1', 'apgar5', 'note'] as const;

/**
 * Tiền sử sinh (gói Nhi N1, docs/DECISIONS.md #330). Xem: quyền `patient_birth_history.read` (mọi chi nhánh — dữ liệu đi theo bệnh nhân). Ghi: quyền
 * `patient_birth_history.update` VÀ chi nhánh đang làm việc có loại Nhi (nếu không 409 `SPECIALTY_NOT_ENABLED`). Một transaction mỗi request, không gọi port.
 */
@Injectable()
export class PatientBirthHistoryService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: PatientBirthHistoryRepository,
    private readonly patientRepository: PatientRepository,
    @Inject(REFERENCE_CATALOG_READER_PORT) private readonly referenceCatalog: ReferenceCatalogReaderPort,
  ) {}

  /** Mã → tên của danh mục "Cách sinh" (kể cả mục đã ẩn). Port tự mở transaction nên gọi TRƯỚC `runInTenantScope`. */
  private async deliveryMethodNames(tenantId: string): Promise<Map<string, string>> {
    const items = await this.referenceCatalog.listByCategory(tenantId, 'BIRTH_DELIVERY_METHOD');
    return new Map(items.map((i) => [i.code, i.name]));
  }

  async getForPatient(tenantId: string, patientId: string, branchId: string | null): Promise<BirthHistoryResponse> {
    const names = await this.deliveryMethodNames(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.assertPatientExists(tx, tenantId, patientId);
      const row = await this.repository.findByPatient(tx, tenantId, patientId);
      return { item: row ? toBirthHistory(row, names) : null, branchAllowsWrite: await this.branchAllowsWrite(tx, tenantId, branchId) };
    });
  }

  async save(tenantId: string, actorId: string, patientId: string, branchId: string, dto: SaveBirthHistoryRequest, meta: RequestMeta): Promise<BirthHistoryResponse> {
    const { version, ...fields } = dto;
    const data = normalize(fields);
    const names = await this.deliveryMethodNames(tenantId);
    // Cách sinh phải là mã CÓ trong danh mục (đổi tên/ẩn mục về sau không làm hỏng dòng đã ghi, nhưng không ghi mã lạ mới).
    if (data.deliveryMethod && !names.has(data.deliveryMethod)) {
      throw new BadRequestException('Cách sinh không có trong danh mục.');
    }

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const patient = await this.patientRepository.findById(tx, tenantId, patientId);
      if (!patient) throw new NotFoundException();
      if (patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
      if (!(await this.branchAllowsWrite(tx, tenantId, branchId))) throw new SpecialtyNotEnabledError();

      const existing = await this.repository.findByPatient(tx, tenantId, patientId);
      let saved: BirthHistoryRow;
      if (!existing) {
        // Có `version` mà chưa có dòng nào: bản đang xem đã không còn → xung đột, để người dùng tải lại.
        if (version !== undefined) throw new ConcurrentModificationError();
        if (!hasAnyBirthHistoryValue(data)) throw new BadRequestException('Nhập ít nhất một thông tin tiền sử sinh.');
        saved = await this.repository.create(tx, tenantId, patientId, actorId, data);
      } else {
        // Người khác (vd. lễ tân) vừa tạo trong lúc mình mở hộp "Thêm" → không có `version` → xung đột thay vì ghi đè im lặng.
        if (version === undefined) throw new ConcurrentModificationError();
        const count = await this.repository.updateIfVersionMatches(tx, tenantId, patientId, existing.id, version, actorId, data);
        if (count === 0) throw new ConcurrentModificationError();
        const reloaded = await this.repository.findByPatient(tx, tenantId, patientId);
        if (!reloaded) throw new NotFoundException();
        saved = reloaded;
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: existing ? 'patient_birth_history.updated' : 'patient_birth_history.created',
        entityType: 'patient_birth_history',
        entityId: saved.id,
        // Chỉ ghi TÊN trường đổi + id bệnh nhân, không ghi giá trị.
        afterJson: { patientId, changedFields: Object.keys(data) },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return { item: toBirthHistory(saved, names), branchAllowsWrite: true };
    });
  }

  private async branchAllowsWrite(tx: Prisma.TransactionClient, tenantId: string, branchId: string | null): Promise<boolean> {
    if (!branchId) return false;
    return specialtyCapabilities(await this.repository.findEnabledSpecialties(tx, tenantId, branchId)).birthHistory;
  }

  private async assertPatientExists(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<void> {
    if (!(await this.patientRepository.findById(tx, tenantId, patientId))) throw new NotFoundException();
  }
}

/** Chỉ giữ các khoá có mặt; ghi chú rỗng → `null`. */
function normalize(fields: Omit<SaveBirthHistoryRequest, 'version'>): BirthHistoryData {
  const data: BirthHistoryData = {};
  for (const key of FIELD_KEYS) {
    const value = fields[key];
    if (value === undefined) continue;
    (data as Record<string, unknown>)[key] = key === 'note' ? ((value as string | null)?.trim() || null) : value;
  }
  return data;
}

export function toBirthHistory(row: BirthHistoryRow, deliveryMethodNames: ReadonlyMap<string, string>): BirthHistory {
  return {
    id: row.id,
    patientId: row.patientId,
    gestationalAgeWeeks: row.gestationalAgeWeeks,
    deliveryMethod: row.deliveryMethod,
    deliveryMethodName: row.deliveryMethod === null ? null : (deliveryMethodNames.get(row.deliveryMethod) ?? row.deliveryMethod),
    birthWeightGram: row.birthWeightGram,
    birthLengthMm: row.birthLengthMm,
    birthHeadCircumferenceMm: row.birthHeadCircumferenceMm,
    apgar1: row.apgar1,
    apgar5: row.apgar5,
    note: row.note,
    updatedAt: row.updatedAt.toISOString(),
    version: row.version,
  };
}
