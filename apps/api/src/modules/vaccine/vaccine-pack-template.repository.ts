import { Injectable } from '@nestjs/common';
import type { Prisma, VaccinePackTemplate, VaccinePackTemplateItem } from '@prisma/client';
import type { VaccinePackTemplateItemInput } from '@nexamed/shared';

export type VaccinePackTemplateWithItems = VaccinePackTemplate & { items: VaccinePackTemplateItem[] };

/** Các cột của gói (không gồm mũi). */
export type VaccinePackTemplateData = {
  name: string;
  fromAgeValue: number;
  fromAgeUnit: string;
  toAgeValue: number | null;
  toAgeUnit: string | null;
  pricingMode: string;
  discountPercent: number;
  fixedPrice: bigint | null;
  maxExtraDiscountPercent: number;
  validityMonths: number;
  isActive: boolean;
};

const ITEMS_INCLUDE = { items: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] } } satisfies Prisma.VaccinePackTemplateInclude;
const REPLACED_REASON = 'Lưu lại các mũi của gói mẫu';

/**
 * Chỗ DUY NHẤT gọi Prisma cho `vaccine_pack_template` / `vaccine_pack_template_item` (docs/DECISIONS.md #341 lát 3a). Dữ liệu CHUNG cả công ty (không `branch_id`); mọi truy vấn
 * lọc `tenant_id` tường minh và bỏ bản ghi đã xoá mềm. UPDATE khoá lạc quan bằng `version` (0 dòng = lệch phiên bản hoặc không còn bản ghi).
 */
@Injectable()
export class VaccinePackTemplateRepository {
  list(tx: Prisma.TransactionClient, tenantId: string): Promise<VaccinePackTemplateWithItems[]> {
    return tx.vaccinePackTemplate.findMany({ where: { tenantId, deletedAt: null }, include: ITEMS_INCLUDE, orderBy: [{ name: 'asc' }, { id: 'asc' }] });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<VaccinePackTemplateWithItems | null> {
    return tx.vaccinePackTemplate.findFirst({ where: { tenantId, id, deletedAt: null }, include: ITEMS_INCLUDE });
  }

  /** Số mũi đang có trong lịch của từng vắc-xin (chưa xoá) — để kiểm mũi gói mẫu có trong lịch. */
  async listDoseNos(tx: Prisma.TransactionClient, tenantId: string, vaccineIds: readonly string[]): Promise<{ vaccineId: string; doseNo: number }[]> {
    if (vaccineIds.length === 0) return [];
    return tx.vaccineDose.findMany({ where: { tenantId, vaccineId: { in: [...vaccineIds] }, deletedAt: null }, select: { vaccineId: true, doseNo: true } });
  }

  /** Sản phẩm (mặt hàng kho) đang nối với từng vắc-xin — để kiểm sản phẩm mặc định thuộc đúng vắc-xin. */
  async listProductLinks(tx: Prisma.TransactionClient, tenantId: string, vaccineIds: readonly string[]): Promise<{ vaccineId: string; drugId: string }[]> {
    if (vaccineIds.length === 0) return [];
    return tx.vaccineProduct.findMany({ where: { tenantId, vaccineId: { in: [...vaccineIds] }, deletedAt: null }, select: { vaccineId: true, drugId: true } });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: VaccinePackTemplateData): Promise<VaccinePackTemplate> {
    return tx.vaccinePackTemplate.create({ data: { ...data, tenantId, createdBy: actorId, updatedBy: actorId } });
  }

  async update(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: VaccinePackTemplateData): Promise<number> {
    const result = await tx.vaccinePackTemplate.updateMany({
      where: { tenantId, id, deletedAt: null, version: expectedVersion },
      data: { ...data, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  /** Thay TOÀN BỘ các mũi của gói (bulk-replace): xoá mềm mũi cũ rồi tạo lại theo thứ tự gửi lên. Gọi SAU khi đã khoá lạc quan trên gói. */
  async replaceItems(tx: Prisma.TransactionClient, tenantId: string, templateId: string, actorId: string, items: readonly VaccinePackTemplateItemInput[]): Promise<void> {
    await tx.vaccinePackTemplateItem.updateMany({
      where: { tenantId, templateId, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: REPLACED_REASON, version: { increment: 1 }, updatedBy: actorId },
    });
    await tx.vaccinePackTemplateItem.createMany({
      data: items.map((item, index) => ({
        tenantId,
        templateId,
        vaccineId: item.vaccineId,
        doseNo: item.doseNo,
        defaultDrugId: item.defaultDrugId,
        sortOrder: index,
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
  }
}
