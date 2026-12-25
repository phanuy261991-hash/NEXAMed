import { Injectable } from '@nestjs/common';
import type { DrugItemType, Prisma, Vaccine, VaccineDose, VaccineProduct } from '@prisma/client';
import type { VaccineDoseInput } from '@nexamed/shared';

/** Mặt hàng kho của một sản phẩm vắc-xin — chỉ cột cần hiển thị. */
export type VaccineProductDrug = { id: string; code: string; name: string; manufacturerCode: string | null; countryOfOrigin: string | null; isActive: boolean };
export type VaccineProductWithDrug = VaccineProduct & { drug: VaccineProductDrug };
export type VaccineWithDoses = Vaccine & { doses: VaccineDose[]; products: VaccineProductWithDrug[] };

const DRUG_SELECT = { id: true, code: true, name: true, manufacturerCode: true, countryOfOrigin: true, isActive: true } satisfies Prisma.DrugSelect;
const DOSES_INCLUDE = {
  doses: { where: { deletedAt: null }, orderBy: { doseNo: 'asc' } },
  products: { where: { deletedAt: null }, include: { drug: { select: DRUG_SELECT } }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.VaccineInclude;
const REPLACED_REASON = 'Thay lịch mũi tiêm';
const UNLINKED_REASON = 'Gỡ mặt hàng khỏi vắc-xin';

/** `interopName`/`interopAntigen` (#353): vắng = giữ nguyên, `null` = xoá. */
export interface VaccineWriteData {
  name: string;
  disease: string | null;
  postVaccinationAdvice: string | null;
  interopName?: string | null;
  interopAntigen?: string | null;
}

/**
 * Chỗ DUY NHẤT gọi Prisma cho `vaccine` / `vaccine_dose` (docs/DECISIONS.md #341). Dữ liệu CHUNG cả công ty (không `branch_id`); mọi truy vấn lọc `tenant_id` tường minh
 * và không bao giờ trả bản ghi đã xoá mềm. Mọi UPDATE khoá lạc quan bằng `version` và trả `count` (0 = lệch phiên bản hoặc không còn bản ghi).
 */
@Injectable()
export class VaccineRepository {
  list(tx: Prisma.TransactionClient, tenantId: string): Promise<VaccineWithDoses[]> {
    return tx.vaccine.findMany({ where: { tenantId, deletedAt: null }, include: DOSES_INCLUDE, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
  }

  findManyByIds(tx: Prisma.TransactionClient, tenantId: string, ids: readonly string[]): Promise<VaccineWithDoses[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return tx.vaccine.findMany({ where: { tenantId, id: { in: [...new Set(ids)] }, deletedAt: null }, include: DOSES_INCLUDE });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<VaccineWithDoses | null> {
    return tx.vaccine.findFirst({ where: { tenantId, id, deletedAt: null }, include: DOSES_INCLUDE });
  }

  /** Mặt hàng kho (chưa xoá) — để kiểm loại Vắc-xin trước khi nối. */
  findDrug(tx: Prisma.TransactionClient, tenantId: string, drugId: string): Promise<{ id: string; code: string; itemType: DrugItemType } | null> {
    return tx.drug.findFirst({ where: { tenantId, id: drugId, deletedAt: null }, select: { id: true, code: true, itemType: true } });
  }

  /** Vắc-xin mà mặt hàng này đang được nối (nếu có) — mỗi mặt hàng chỉ thuộc MỘT vắc-xin. */
  findLinkOfDrug(tx: Prisma.TransactionClient, tenantId: string, drugId: string): Promise<{ vaccineId: string; vaccine: { name: string } } | null> {
    return tx.vaccineProduct.findFirst({ where: { tenantId, drugId, deletedAt: null }, select: { vaccineId: true, vaccine: { select: { name: true } } } });
  }

  linkProduct(tx: Prisma.TransactionClient, tenantId: string, actorId: string, vaccineId: string, drugId: string): Promise<VaccineProduct> {
    return tx.vaccineProduct.create({ data: { tenantId, vaccineId, drugId, createdBy: actorId, updatedBy: actorId } });
  }

  /** Gỡ nối (xoá mềm). Trả số dòng gỡ — 0 = mặt hàng không thuộc vắc-xin này. */
  async unlinkProduct(tx: Prisma.TransactionClient, tenantId: string, actorId: string, vaccineId: string, drugId: string): Promise<number> {
    const result = await tx.vaccineProduct.updateMany({
      where: { tenantId, vaccineId, drugId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: UNLINKED_REASON, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: VaccineWriteData): Promise<Vaccine> {
    return tx.vaccine.create({ data: { ...data, tenantId, source: 'CUSTOM', createdBy: actorId, updatedBy: actorId } });
  }

  async update(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: VaccineWriteData & { isActive: boolean }): Promise<number> {
    const result = await tx.vaccine.updateMany({
      where: { tenantId, id, deletedAt: null, version: expectedVersion },
      data: { ...data, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  /**
   * Thay TOÀN BỘ lịch mũi (bulk-replace): khoá lạc quan trên VẮC-XIN trước (0 = lệch phiên bản, không đụng dòng nào), xoá mềm lịch cũ rồi tạo lại.
   * Trả `null` khi lệch phiên bản.
   */
  async replaceDoses(tx: Prisma.TransactionClient, tenantId: string, vaccineId: string, expectedVersion: number, actorId: string, doses: readonly VaccineDoseInput[]): Promise<number | null> {
    const bumped = await tx.vaccine.updateMany({
      where: { tenantId, id: vaccineId, deletedAt: null, version: expectedVersion },
      data: { version: { increment: 1 }, updatedBy: actorId },
    });
    if (bumped.count === 0) return null;
    await tx.vaccineDose.updateMany({
      where: { tenantId, vaccineId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: REPLACED_REASON, version: { increment: 1 }, updatedBy: actorId },
    });
    if (doses.length > 0) {
      await tx.vaccineDose.createMany({
        data: doses.map((d) => ({
          tenantId,
          vaccineId,
          doseNo: d.doseNo,
          isBooster: d.isBooster,
          minAgeValue: d.minAge.value,
          minAgeUnit: d.minAge.unit,
          recommendedAgeValue: d.recommendedAge?.value ?? null,
          recommendedAgeUnit: d.recommendedAge?.unit ?? null,
          minIntervalValue: d.minInterval?.value ?? null,
          minIntervalUnit: d.minInterval?.unit ?? null,
          note: d.note,
          createdBy: actorId,
          updatedBy: actorId,
        })),
      });
    }
    return doses.length;
  }
}
