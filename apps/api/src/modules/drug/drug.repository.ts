import { Injectable } from '@nestjs/common';
import type { Drug, DrugDoseRule, DrugControlType, DrugDoseMode, DrugItemType, DrugSupplyUsageNature, Prisma } from '@prisma/client';
import { stripVietnameseDiacritics } from '@nexamed/core';

export interface CreateDrugData {
  code: string;
  name: string;
  itemType: DrugItemType;
  isBatchManaged: boolean;
  baseUnitCode: string | null;
  defaultSellPrice: bigint | null;
  unitPricingEnabled: boolean;
  /** "Chỉ dùng nội bộ, không bán" (#297, cả Thuốc lẫn Vật tư) và "Tính chất sử dụng" của vật tư (#297). */
  internalUseOnly?: boolean;
  supplyUsageNature?: DrugSupplyUsageNature | null;
  drugGroupCode: string | null;
  routeCode: string | null;
  nationalCode: string | null;
  manufacturer: string | null;
  minStockAlert: number | null;
  maxStockAlert: number | null;
  controlType: DrugControlType;
  isPrescriptionOnly: boolean;
  isSplittable: boolean;
  isTraditional: boolean;
  /** "Cách kê liều" (#267) — mặc định SCHEDULED, không đơn vị liều. */
  doseMode?: DrugDoseMode;
  doseUnitCode?: string | null;
  dosePerBaseUnit?: number | null;
  /** Hàm lượng (#334), số nguyên ×1000: "doseStrengthMg mg trong mỗi doseStrengthPer đơn vị liều". */
  doseStrengthMg?: number | null;
  doseStrengthPer?: number | null;
  /** Bước liều ×1000 (#334): 250 / 500 / 100. */
  doseStepMilli?: number;
  manufacturerCode: string;
  registrationNumber: string | null;
  dosageForm: string | null;
  countryOfOrigin: string | null;
  defaultDosage: string | null;
  usageInstruction: string | null;
  contraindications: string | null;
  storageConditions: string | null;
  storageLocation: string | null;
  barcode: string | null;
  packagingSpec: string | null;
  activeIngredient: string | null;
  unit: string | null;
  concentration: string | null;
  shortcutCode: string | null;
}

export interface UpdateDrugData {
  code?: string;
  name?: string;
  itemType?: DrugItemType;
  isBatchManaged?: boolean;
  baseUnitCode?: string | null;
  defaultSellPrice?: bigint | null;
  unitPricingEnabled?: boolean;
  internalUseOnly?: boolean;
  supplyUsageNature?: DrugSupplyUsageNature | null;
  drugGroupCode?: string | null;
  routeCode?: string | null;
  nationalCode?: string | null;
  manufacturer?: string | null;
  minStockAlert?: number | null;
  maxStockAlert?: number | null;
  controlType?: DrugControlType;
  isPrescriptionOnly?: boolean;
  isSplittable?: boolean;
  isTraditional?: boolean;
  doseMode?: DrugDoseMode;
  doseUnitCode?: string | null;
  dosePerBaseUnit?: number | null;
  doseStrengthMg?: number | null;
  doseStrengthPer?: number | null;
  doseStepMilli?: number;
  manufacturerCode?: string | null;
  registrationNumber?: string | null;
  dosageForm?: string | null;
  countryOfOrigin?: string | null;
  defaultDosage?: string | null;
  usageInstruction?: string | null;
  contraindications?: string | null;
  storageConditions?: string | null;
  storageLocation?: string | null;
  barcode?: string | null;
  packagingSpec?: string | null;
  activeIngredient?: string | null;
  unit?: string | null;
  concentration?: string | null;
  isActive?: boolean;
  shortcutCode?: string | null;
}

/** Kèm hoạt chất/đơn vị quy đổi (GĐ1) — `DrugService` map sang `DrugSummary.ingredients/units`. */
export type DrugWithDetails = Drug & {
  /** Quy tắc liều (#334) — theo `sortOrder`. */
  doseRules: DrugDoseRule[];
  ingredients: { id: string; activeIngredientCode: string; strengthValue: number; strengthUnitCode: string }[];
  units: { id: string; unitCode: string; sortOrder: number; factorToUnitBelow: number; sellPrice: bigint | null }[];
  /** "Liều mẫu" (#267) — theo `sortOrder`. Cột liều là Decimal ở Prisma, `DrugService` đổi sang number. */
  dosePresets: { id: string; name: string; sortOrder: number; doseMorning: Prisma.Decimal; doseNoon: Prisma.Decimal; doseAfternoon: Prisma.Decimal; doseEvening: Prisma.Decimal }[];
};

const DETAIL_INCLUDE = {
  ingredients: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' as const },
    select: { id: true, activeIngredientCode: true, strengthValue: true, strengthUnitCode: true },
  },
  units: {
    where: { deletedAt: null },
    orderBy: { sortOrder: 'asc' as const },
    select: { id: true, unitCode: true, sortOrder: true, factorToUnitBelow: true, sellPrice: true },
  },
  dosePresets: {
    where: { deletedAt: null },
    orderBy: { sortOrder: 'asc' as const },
    select: { id: true, name: true, sortOrder: true, doseMorning: true, doseNoon: true, doseAfternoon: true, doseEvening: true },
  },
  doseRules: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' as const } },
} satisfies Prisma.DrugInclude;

/** Chỗ DUY NHẤT gọi Prisma cho bảng `drug` (Sprint 4, S4-03; mở rộng GĐ1, docs/DECISIONS.md #146). */
@Injectable()
export class DrugRepository {
  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateDrugData): Promise<Drug> {
    return tx.drug.create({ data: { tenantId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<Drug | null> {
    return tx.drug.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  findByIdWithDetails(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<DrugWithDetails | null> {
    return tx.drug.findFirst({ where: { tenantId, id, deletedAt: null }, include: DETAIL_INCLUDE });
  }

  /** Cận lâm sàng GĐ2 (#212) — số mặt hàng đang dùng, cho dòng "Bảng giá chung" ảo ở danh sách bảng giá. */
  countActive(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
    return tx.drug.count({ where: { tenantId, deletedAt: null, isActive: true } });
  }

  /** Cận lâm sàng GĐ2 (#212) — tính giá theo bảng giá có thời hạn cần chuỗi quy đổi đơn vị của nhiều thuốc cùng lúc, không N+1. */
  findByIdsWithDetails(tx: Prisma.TransactionClient, tenantId: string, ids: string[]): Promise<DrugWithDetails[]> {
    if (ids.length === 0) return Promise.resolve([]);
    return tx.drug.findMany({ where: { tenantId, id: { in: ids }, deletedAt: null }, include: DETAIL_INCLUDE });
  }

  findByIds(tx: Prisma.TransactionClient, tenantId: string, ids: string[]): Promise<Drug[]> {
    return tx.drug.findMany({ where: { tenantId, id: { in: ids }, deletedAt: null } });
  }

  /** `q` — tìm theo tên/mã/hoạt chất/mã vạch (contains, không phân biệt hoa thường) — dùng lúc kê
   * đơn, chọn hàng nhập/xuất/kiểm kê/điều chuyển kho. Mã vạch (docs/DECISIONS.md #151) hay được quét
   * bằng máy đọc mã vạch (gõ nhanh, khớp chính xác gần như tuyệt đối) nên `contains` vẫn đúng, không
   * cần so khớp riêng. Kho Thuốc GĐ5: thêm `searchKey` (tên KHÔNG DẤU, cột generated
   * `nexamed_unaccent_lower(name)`, đúng khuôn `patient`/`icd10_catalog`) và khớp CHÍNH XÁC
   * `shortcutCode` (gõ tắt, đã chuẩn hoá thường ở `DrugService` trước khi lưu) — gõ "ptm" ra đúng
   * "Paracetamol 500mg" dù không phải chuỗi con của tên. `prescriptionOnly` (Kho Thuốc GĐ3, #163) —
   * lọc CHỈ hàng OTC (`false`) cho khu vực "+ Thêm hàng không theo đơn" ở
   * `DispensePrescriptionDialog.tsx`; `undefined` = không lọc theo cột này. */
  list(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { q?: string; itemType?: DrugItemType | DrugItemType[]; includeInactive: boolean; prescriptionOnly?: boolean; sellableOnly?: boolean; limit?: number; cursor?: string },
  ): Promise<DrugWithDetails[]> {
    return tx.drug.findMany({
      where: this.buildListWhere(tenantId, params),
      include: DETAIL_INCLUDE,
      // Tên rồi id: cùng tên (hai lô hàng hoá trùng tên) vẫn có thứ tự ổn định để cursor không bỏ sót/lặp dòng.
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      // Phân trang (#325): lấy dư 1 dòng để biết còn trang sau; cursor thuộc cùng `where` (tenant + bộ lọc) nên id của công ty khác không tìm thấy dòng nào.
      ...(params.limit ? { take: params.limit + 1 } : {}),
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    });
  }

  private buildListWhere(
    tenantId: string,
    params: { q?: string; itemType?: DrugItemType | DrugItemType[]; includeInactive: boolean; prescriptionOnly?: boolean; sellableOnly?: boolean },
  ): Prisma.DrugWhereInput {
    const where: Prisma.DrugWhereInput = {
      tenantId,
      deletedAt: null,
      ...(params.itemType ? { itemType: Array.isArray(params.itemType) ? { in: params.itemType } : params.itemType } : {}),
      ...(params.includeInactive ? {} : { isActive: true }),
      ...(params.prescriptionOnly !== undefined ? { isPrescriptionOnly: params.prescriptionOnly } : {}),
      // `sellableOnly` (#297): loại hàng "Chỉ dùng nội bộ" khỏi màn kê đơn/bán/phát; không đặt = trả cả hàng nội bộ.
      ...(params.sellableOnly ? { internalUseOnly: false } : {}),
    };
    // Vắc-xin KHÔNG kê đơn/bán lẻ/phát như thuốc (#341): tiền mũi tiêm thu theo chỉ định tiêm, trừ kho lúc tiêm. Hàng "bán được" loại hẳn loại Vắc-xin.
    if (params.sellableOnly) where.AND = [{ itemType: { not: 'VACCINE' } }];
    if (params.q) {
      const normalized = stripVietnameseDiacritics(params.q);
      where.OR = [
        { name: { contains: params.q, mode: 'insensitive' } },
        { code: { contains: params.q, mode: 'insensitive' } },
        { activeIngredient: { contains: params.q, mode: 'insensitive' } },
        { barcode: { contains: params.q, mode: 'insensitive' } },
        { searchKey: { contains: normalized } },
        { shortcutCode: { equals: normalized } },
      ];
    }
    return where;
  }

  /** Tổng số dòng khớp bộ lọc (không phân trang) — trang đầu của danh sách phân trang hiện "N mặt hàng". Dùng CÙNG điều kiện với `list`. */
  count(tx: Prisma.TransactionClient, tenantId: string, params: { q?: string; itemType?: DrugItemType | DrugItemType[]; includeInactive: boolean; prescriptionOnly?: boolean; sellableOnly?: boolean }): Promise<number> {
    return tx.drug.count({ where: this.buildListWhere(tenantId, params) });
  }

  /** Nhập/Xuất Excel Thuốc & Vật tư (#210) — mã + gõ tắt của MỌI mặt hàng (kể cả đã ẩn) để đối chiếu trùng hàng loạt, không N+1. */
  listCodesAndShortcuts(tx: Prisma.TransactionClient, tenantId: string): Promise<{ code: string; shortcutCode: string | null }[]> {
    return tx.drug.findMany({ where: { tenantId, deletedAt: null }, select: { code: true, shortcutCode: true } });
  }

  /** Nhập Excel (#335): hàm lượng/bước liều hiện có của các thuốc theo mã — để kiểm quy tắc liều của thuốc ĐÃ CÓ trước khi cập nhật. Hàm lượng lưu ×1000. */
  listDoseControlBasics(
    tx: Prisma.TransactionClient,
    tenantId: string,
  ): Promise<{ id: string; code: string; itemType: DrugItemType; doseStrengthMg: number | null; doseStrengthPer: number | null; doseStepMilli: number }[]> {
    return tx.drug.findMany({
      where: { tenantId, deletedAt: null },
      select: { id: true, code: true, itemType: true, doseStrengthMg: true, doseStrengthPer: true, doseStepMilli: true },
    });
  }

  /** Kho Thuốc GĐ5 — tra 1 thuốc theo `shortcutCode` CHÍNH XÁC (đã chuẩn hoá thường), dùng cho ô
   * tìm thuốc gõ tắt (Enter ngay khi khớp đúng 1 gõ tắt, không cần chọn từ danh sách). */
  findByShortcutCode(tx: Prisma.TransactionClient, tenantId: string, shortcutCode: string): Promise<Drug | null> {
    return tx.drug.findFirst({ where: { tenantId, shortcutCode, deletedAt: null } });
  }

  async updateIfVersionMatches(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    expectedVersion: number,
    actorId: string,
    data: UpdateDrugData,
  ): Promise<number> {
    const result = await tx.drug.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...data, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Kho Thuốc GĐ2 — cache "giá nhập gần nhất", cập nhật lúc `approve()` một phiếu nhập
   * `receiptType=PURCHASE` (`InventoryService`). KHÔNG kiểm/tăng `version` — cùng khuôn
   * `CashVoucherRepository.markPrintedIfNotYet()` (cập nhật hệ thống phụ, không phải sửa nội dung
   * người dùng chỉnh qua form "Sửa thuốc"). */
  async updateLastPurchase(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, unitCost: bigint, at: Date): Promise<void> {
    await tx.drug.updateMany({ where: { tenantId, id, deletedAt: null }, data: { lastPurchaseUnitCost: unitCost, lastPurchaseAt: at, updatedBy: actorId } });
  }
}
