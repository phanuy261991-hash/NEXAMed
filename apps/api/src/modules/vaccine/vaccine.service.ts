import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Vaccine } from '@prisma/client';
import { ConcurrentModificationError, VaccineDuplicateNameError, VaccineProductAlreadyLinkedError } from '@nexamed/core';
import type {
  CreateVaccineRequest,
  DoseAgeBound,
  ListVaccinesResponse,
  ReplaceVaccineDosesRequest,
  UpdateVaccineRequest,
  VaccineDoseItem,
  VaccineIntervalUnit,
  LinkVaccineProductRequest,
  VaccineItem,
  VaccineSource,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { VaccineRepository, type VaccineWithDoses } from './vaccine.repository';

const ageOf = (value: number | null, unit: string | null): DoseAgeBound | null => (value === null || unit === null ? null : { value, unit: unit as DoseAgeBound['unit'] });

function toItem(row: VaccineWithDoses): VaccineItem {
  const doses: VaccineDoseItem[] = row.doses.map((d) => ({
    id: d.id,
    doseNo: d.doseNo,
    isBooster: d.isBooster,
    minAge: { value: d.minAgeValue, unit: d.minAgeUnit as DoseAgeBound['unit'] },
    recommendedAge: ageOf(d.recommendedAgeValue, d.recommendedAgeUnit),
    minInterval: d.minIntervalValue === null || d.minIntervalUnit === null ? null : { value: d.minIntervalValue, unit: d.minIntervalUnit as VaccineIntervalUnit },
    note: d.note,
  }));
  return {
    id: row.id,
    name: row.name,
    disease: row.disease,
    postVaccinationAdvice: row.postVaccinationAdvice,
    interopName: row.interopName,
    interopAntigen: row.interopAntigen,
    source: row.source as VaccineSource,
    isActive: row.isActive,
    primaryDoseCount: doses.filter((d) => !d.isBooster).length,
    boosterDoseCount: doses.filter((d) => d.isBooster).length,
    doses,
    products: row.products.map((p) => ({
      drugId: p.drugId,
      code: p.drug.code,
      name: p.drug.name,
      manufacturerCode: p.drug.manufacturerCode,
      countryOfOrigin: p.drug.countryOfOrigin,
      isActive: p.drug.isActive,
    })),
    version: row.version,
  };
}

/** Tóm tắt để ghi nhật ký (không chứa dữ liệu bệnh nhân). */
function snapshot(row: Vaccine | VaccineWithDoses): Prisma.InputJsonValue {
  return { name: row.name, disease: row.disease, hasAdvice: row.postVaccinationAdvice !== null, interopName: row.interopName, interopAntigen: row.interopAntigen, isActive: row.isActive, ...('doses' in row ? { doseCount: row.doses.length } : {}) };
}

/** Tên trùng bắt ở chỉ mục duy nhất (không phân biệt hoa/thường, chỉ dòng chưa xoá) → lỗi nghiệp vụ 409, kể cả khi hai người cùng thêm một lúc. */
function isUniqueViolation(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002';
}

/**
 * Danh mục vắc-xin + lịch mũi (docs/DECISIONS.md #341). Dữ liệu CHUNG cả công ty. Mỗi thao tác ghi = MỘT transaction, khoá lạc quan bằng `version`, nhật ký cùng transaction.
 * Gói "Tiêm chủng" tắt thì controller đã chặn 409 trước khi tới đây.
 */
@Injectable()
export class VaccineService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccineRepository,
  ) {}

  list(tenantId: string): Promise<ListVaccinesResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({ items: (await this.repository.list(tx, tenantId)).map(toItem) }));
  }

  async create(tenantId: string, actorId: string, dto: CreateVaccineRequest, meta: RequestMeta): Promise<VaccineItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      let created;
      try {
        created = await this.repository.create(tx, tenantId, actorId, dto);
      } catch (err) {
        if (isUniqueViolation(err)) throw new VaccineDuplicateNameError();
        throw err;
      }
      await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine.created', entityType: 'vaccine', entityId: created.id, afterJson: snapshot(created), ip: meta.ip, userAgent: meta.userAgent });
      return toItem({ ...created, doses: [], products: [] });
    });
  }

  async update(tenantId: string, actorId: string, id: string, dto: UpdateVaccineRequest, meta: RequestMeta): Promise<VaccineItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireVaccine(tx, tenantId, id);
      let count: number;
      try {
        count = await this.repository.update(tx, tenantId, id, dto.version, actorId, { name: dto.name, disease: dto.disease, postVaccinationAdvice: dto.postVaccinationAdvice, interopName: dto.interopName, interopAntigen: dto.interopAntigen, isActive: dto.isActive });
      } catch (err) {
        if (isUniqueViolation(err)) throw new VaccineDuplicateNameError();
        throw err;
      }
      if (count === 0) throw new ConcurrentModificationError();
      const updated = await this.requireVaccine(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine.updated', entityType: 'vaccine', entityId: id, beforeJson: snapshot(existing), afterJson: snapshot(updated), ip: meta.ip, userAgent: meta.userAgent });
      return toItem(updated);
    });
  }

  async replaceDoses(tenantId: string, actorId: string, id: string, dto: ReplaceVaccineDosesRequest, meta: RequestMeta): Promise<VaccineItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const existing = await this.requireVaccine(tx, tenantId, id);
      const count = await this.repository.replaceDoses(tx, tenantId, id, dto.version, actorId, dto.doses);
      if (count === null) throw new ConcurrentModificationError();
      const updated = await this.requireVaccine(tx, tenantId, id);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'vaccine.schedule_replaced',
        entityType: 'vaccine',
        entityId: id,
        beforeJson: { ...(snapshot(existing) as Record<string, unknown>), doseCount: existing.doses.length },
        afterJson: { ...(snapshot(updated) as Record<string, unknown>), doseCount: updated.doses.length },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return toItem(updated);
    });
  }

  /** Nối một mặt hàng kho loại Vắc-xin vào vắc-xin (mỗi mặt hàng chỉ thuộc một vắc-xin). */
  async linkProduct(tenantId: string, actorId: string, id: string, dto: LinkVaccineProductRequest, meta: RequestMeta): Promise<VaccineItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.requireVaccine(tx, tenantId, id);
      const drug = await this.repository.findDrug(tx, tenantId, dto.drugId);
      if (!drug) throw new BadRequestException('Không tìm thấy mặt hàng này trong kho.');
      if (drug.itemType !== 'VACCINE') throw new BadRequestException('Chỉ nối được mặt hàng kho thuộc loại Vắc-xin.');
      const link = await this.repository.findLinkOfDrug(tx, tenantId, dto.drugId);
      if (link) throw new VaccineProductAlreadyLinkedError(link.vaccine.name);
      try {
        await this.repository.linkProduct(tx, tenantId, actorId, id, dto.drugId);
      } catch (err) {
        // Hai người nối cùng một mặt hàng cùng lúc: chỉ mục duy nhất bắt được.
        if (isUniqueViolation(err)) throw new VaccineProductAlreadyLinkedError('khác');
        throw err;
      }
      await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine.product_linked', entityType: 'vaccine', entityId: id, afterJson: { drugId: dto.drugId, drugCode: drug.code }, ip: meta.ip, userAgent: meta.userAgent });
      return toItem(await this.requireVaccine(tx, tenantId, id));
    });
  }

  /** Gỡ mặt hàng khỏi vắc-xin (xoá mềm dòng nối; mặt hàng kho và tồn kho không đổi). */
  async unlinkProduct(tenantId: string, actorId: string, id: string, drugId: string, meta: RequestMeta): Promise<VaccineItem> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.requireVaccine(tx, tenantId, id);
      const removed = await this.repository.unlinkProduct(tx, tenantId, actorId, id, drugId);
      if (removed === 0) throw new NotFoundException('Mặt hàng này không thuộc vắc-xin đang chọn.');
      await writeAuditLog(tx, tenantId, { actorId, action: 'vaccine.product_unlinked', entityType: 'vaccine', entityId: id, beforeJson: { drugId }, ip: meta.ip, userAgent: meta.userAgent });
      return toItem(await this.requireVaccine(tx, tenantId, id));
    });
  }

  /** Không thấy (hoặc của công ty khác) → 404, không lộ sự tồn tại. */
  private async requireVaccine(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<VaccineWithDoses> {
    const row = await this.repository.findById(tx, tenantId, id);
    if (!row) throw new NotFoundException('Không tìm thấy vắc-xin này.');
    return row;
  }
}
