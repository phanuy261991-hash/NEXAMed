import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  getVietnamDateString,
  isExternalMedicationActive,
  maxDataScope,
  PatientAlreadyMergedError,
  remainingCourseDays,
  vietnamDayStartUtc,
  type DoctorDirectoryPort,
  type InteractionDrugLine,
} from '@nexamed/core';
import type {
  CreateExternalMedicationRequest,
  CurrentMedicationsResponse,
  ExternalMedication,
  ExternalMedicationOptionsResponse,
  SignedPrescriptionMedication,
  StopExternalMedicationRequest,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { PatientRepository } from '../patient/patient.repository';
import { PrescriptionRepository, type PrescriptionWithItems } from './prescription.repository';
import { PatientExternalMedicationRepository, type ExternalMedicationRow } from './patient-external-medication.repository';

/** Đơn đã ký lâu hơn bấy nhiêu ngày thì không còn là "đang dùng" (cận trên của số ngày kê trong một dòng thuốc) — chỉ để giới hạn truy vấn, mốc chính xác do `remainingCourseDays`. */
const SIGNED_LOOKBACK_DAYS = 366;
const DAY_MS = 86_400_000;

/** Một thuốc đang dùng đã quy ra dòng kiểm tương tác kèm chữ nguồn ("đơn đã ký 08/12/2026, còn 3 ngày" / "đang dùng ngoài phòng khám"). */
export interface CurrentMedicationLine {
  line: InteractionDrugLine;
  note: string;
}

interface ActiveSignedItem {
  item: PrescriptionWithItems['items'][number];
  prescriptionNo: string | null;
  signedDate: string;
  remainingDays: number;
}

/** `2026-12-08` → `08/12/2026`. */
function formatDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

/** Các dòng thuốc của đơn đã ký còn trong số ngày dùng tính đến `today` (dòng "Khi cần" không có số ngày thì không theo dõi). */
function activeSignedItems(prescriptions: PrescriptionWithItems[], today: string): ActiveSignedItem[] {
  const result: ActiveSignedItem[] = [];
  for (const p of prescriptions) {
    if (p.signedAt === null) continue;
    const signedDate = getVietnamDateString(p.signedAt);
    for (const item of p.items) {
      const remaining = remainingCourseDays(signedDate, item.durationDays, today);
      if (remaining !== null && remaining >= 1) result.push({ item, prescriptionNo: p.prescriptionNo, signedDate, remainingDays: remaining });
    }
  }
  return result;
}

function dateOnlyToString(date: Date | null): string | null {
  return date === null ? null : date.toISOString().slice(0, 10);
}

/**
 * "Thuốc bệnh nhân đang dùng" (docs/DECISIONS.md #338): thuốc trong đơn đã ký còn trong số ngày dùng (tự động, chỉ đọc) + thuốc NGOÀI phòng khám nhập tay.
 * Quyền `patient_external_medication.read` (xem) / `.manage` (thêm, ngừng dùng). Dữ liệu theo bệnh nhân, chung cả công ty. Mỗi request một transaction; việc gọi port
 * (tên người nhập) làm SAU khi đóng transaction. `linesForInteractionCheck` chỉ dùng repository, gọi được TRONG transaction của đơn thuốc.
 */
@Injectable()
export class CurrentMedicationService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly externalRepository: PatientExternalMedicationRepository,
    private readonly prescriptionRepository: PrescriptionRepository,
    private readonly patientRepository: PatientRepository,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
  ) {}

  private signedSince(today: string): Date {
    return new Date(vietnamDayStartUtc(today).getTime() - SIGNED_LOOKBACK_DAYS * DAY_MS);
  }

  async list(tenantId: string, actorId: string, patientId: string): Promise<CurrentMedicationsResponse> {
    const today = getVietnamDateString();
    const { rows, signed, canManage } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.assertPatientExists(tx, tenantId, patientId);
      return {
        rows: await this.externalRepository.listNotStopped(tx, tenantId, patientId),
        signed: await this.prescriptionRepository.listSignedForPatient(tx, tenantId, patientId, null, this.signedSince(today)),
        canManage: maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'patient_external_medication', 'manage')) !== 'none',
      };
    });
    const active = rows.filter((r) => isExternalMedicationActive({ untilDate: dateOnlyToString(r.untilDate), stopped: r.stoppedAt !== null }, today));
    const names = await this.doctorDirectory.getUserFullNames(tenantId, [...new Set(active.map((r) => r.createdBy))]);
    const fromPrescriptions: SignedPrescriptionMedication[] = activeSignedItems(signed, today)
      .map((s) => ({ drugName: s.item.drugName, prescriptionNo: s.prescriptionNo, signedDate: s.signedDate, remainingDays: s.remainingDays }))
      .sort((a, b) => (a.signedDate === b.signedDate ? a.drugName.localeCompare(b.drugName, 'vi') : a.signedDate < b.signedDate ? 1 : -1));
    return { fromPrescriptions, external: active.map((r) => toExternalMedication(r, names)), canManage };
  }

  async options(tenantId: string, patientId: string, q: string): Promise<ExternalMedicationOptionsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.assertPatientExists(tx, tenantId, patientId);
      return { items: await this.externalRepository.searchOptions(tx, tenantId, q) };
    });
  }

  async create(tenantId: string, actorId: string, patientId: string, dto: CreateExternalMedicationRequest, meta: RequestMeta): Promise<ExternalMedication> {
    const today = getVietnamDateString();
    if (dto.untilDate !== null && dto.untilDate < today) throw new BadRequestException('Ngày kết thúc phải từ hôm nay trở đi.');
    const created = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const patient = await this.patientRepository.findById(tx, tenantId, patientId);
      if (!patient) throw new NotFoundException();
      if (patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
      const displayName = dto.drugId ? await this.externalRepository.findDrugName(tx, tenantId, dto.drugId) : await this.externalRepository.findIngredientName(tx, tenantId, dto.activeIngredientCode!);
      if (displayName === null) throw new BadRequestException(dto.drugId ? 'Thuốc không có trong danh mục.' : 'Hoạt chất không có trong danh mục.');
      const untilDate = dto.untilDate === null ? null : new Date(`${dto.untilDate}T00:00:00.000Z`);
      const row = await this.externalRepository.create(
        tx,
        tenantId,
        patientId,
        actorId,
        { drugId: dto.drugId ?? null, activeIngredientCode: dto.activeIngredientCode ?? null, displayName },
        untilDate,
        dto.note?.trim() || null,
      );
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'patient_external_medication.created',
        entityType: 'patient_external_medication',
        entityId: row.id,
        afterJson: { patientId, drugId: row.drugId, activeIngredientCode: row.activeIngredientCode, untilDate: dto.untilDate },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return row;
    });
    const names = await this.doctorDirectory.getUserFullNames(tenantId, [created.createdBy]);
    return toExternalMedication(created, names);
  }

  async stop(tenantId: string, actorId: string, patientId: string, id: string, dto: StopExternalMedicationRequest, meta: RequestMeta): Promise<void> {
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.externalRepository.findById(tx, tenantId, patientId, id);
      if (!existing) throw new NotFoundException();
      // Đã ngừng rồi (người khác vừa bấm) → xung đột để người dùng tải lại, không ghi đè im lặng.
      if (existing.stoppedAt !== null) throw new ConcurrentModificationError();
      const count = await this.externalRepository.stopIfVersionMatches(tx, tenantId, patientId, id, dto.version, actorId, new Date());
      if (count === 0) throw new ConcurrentModificationError();
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'patient_external_medication.stopped',
        entityType: 'patient_external_medication',
        entityId: id,
        afterJson: { patientId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });
  }

  /**
   * Thuốc đang dùng của bệnh nhân quy ra dòng kiểm tương tác (#338) — chạy TRONG transaction của đơn thuốc, chỉ ĐỌC (không gọi port). `excludeEncounterId`: bỏ đơn của chính lượt khám đang kê.
   * Gồm đơn phòng khám đã ký còn trong số ngày dùng và thuốc ngoài phòng khám còn hạn, chưa ngừng.
   */
  async linesForInteractionCheck(tx: Prisma.TransactionClient, tenantId: string, patientId: string, excludeEncounterId: string): Promise<CurrentMedicationLine[]> {
    const today = getVietnamDateString();
    const [signed, rows] = await Promise.all([
      this.prescriptionRepository.listSignedForPatient(tx, tenantId, patientId, excludeEncounterId, this.signedSince(today)),
      this.externalRepository.listNotStopped(tx, tenantId, patientId),
    ]);
    const signedLines = activeSignedItems(signed, today).map(
      (s): CurrentMedicationLine => ({
        line: {
          drugId: s.item.drugId,
          drugName: s.item.drugName,
          names: s.item.ingredientNames.length > 0 || s.item.ingredientAltNames.length > 0 ? [...s.item.ingredientNames, ...s.item.ingredientAltNames] : s.item.activeIngredient?.trim() ? [s.item.activeIngredient.trim()] : [],
          groupCodes: s.item.ingredientGroupCodes,
          origin: 'signed',
        },
        note: `đơn đã ký ${formatDate(s.signedDate)}, còn ${s.remainingDays} ngày`,
      }),
    );
    const activeExternal = rows.filter((r) => isExternalMedicationActive({ untilDate: dateOnlyToString(r.untilDate), stopped: false }, today));
    const externalLines = (await this.externalRepository.toInteractionLines(tx, tenantId, activeExternal)).map((line): CurrentMedicationLine => ({ line, note: 'đang dùng ngoài phòng khám' }));
    return [...signedLines, ...externalLines];
  }

  private async assertPatientExists(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<void> {
    if (!(await this.patientRepository.findById(tx, tenantId, patientId))) throw new NotFoundException();
  }
}

function toExternalMedication(row: ExternalMedicationRow, names: ReadonlyMap<string, string>): ExternalMedication {
  return {
    id: row.id,
    displayName: row.displayName,
    untilDate: dateOnlyToString(row.untilDate),
    note: row.note,
    enteredByName: names.get(row.createdBy) ?? '—',
    enteredAt: row.createdAt.toISOString(),
    version: row.version,
  };
}
