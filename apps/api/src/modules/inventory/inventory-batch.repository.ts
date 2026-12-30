import { Injectable } from '@nestjs/common';
import type { InventoryBatch, Prisma } from '@prisma/client';
import { stripVietnameseDiacritics } from '@nexamed/core';

export interface CreateInventoryBatchData {
  drugId: string;
  warehouseId: string;
  batchNo: string;
  expiryDate: Date | null;
  /** Ngày sản xuất (#297 GĐ2), tuỳ chọn. */
  manufactureDate: Date | null;
  unitCost: bigint;
}

export interface DrugBatchBalanceRow {
  batchId: string;
  batchNo: string;
  warehouseId: string;
  warehouseName: string;
  expiryDate: Date | null;
  manufactureDate: Date | null;
  unitCost: bigint;
  quantityOnHand: number;
}

export interface ExpiryWarningRow {
  batchId: string;
  batchNo: string;
  drugId: string;
  drugName: string;
  warehouseId: string;
  warehouseName: string;
  manufactureDate: Date | null;
  expiryDate: Date;
  quantityOnHand: number;
}

/** Chỗ DUY NHẤT gọi Prisma cho bảng `inventory_batch` (Kho Thuốc GĐ2). */
@Injectable()
export class InventoryBatchRepository {
  /** Nhập lại đúng `batchNo` (+ cùng `expiryDate`) cho cùng `drugId`+`warehouseId` → reuse dòng cũ. */
  findByKey(tx: Prisma.TransactionClient, tenantId: string, drugId: string, warehouseId: string, batchNo: string): Promise<InventoryBatch | null> {
    return tx.inventoryBatch.findFirst({ where: { tenantId, drugId, warehouseId, batchNo, deletedAt: null } });
  }

  /** Kho Thuốc GĐ3 (#163) — tra lô đã chọn theo `id` (Combobox chọn lô gửi `batchId` thẳng, khác
   * GĐ2 gõ `batchNo` tự do lúc nhập). */
  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<InventoryBatch | null> {
    return tx.inventoryBatch.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateInventoryBatchData): Promise<InventoryBatch> {
    return tx.inventoryBatch.create({
      data: {
        tenantId,
        drugId: data.drugId,
        warehouseId: data.warehouseId,
        batchNo: data.batchNo,
        expiryDate: data.expiryDate,
        manufactureDate: data.manufactureDate,
        unitCost: data.unitCost,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
  }

  /** Nhập bổ sung vào lô đã có — giá vốn ĐÍCH DANH tự cập nhật bình quân gia quyền NHƯNG chỉ trong
   * phạm vi lô đó (`newUnitCost` đã tính sẵn ở Service theo `computeWeightedAverage()`). */
  async updateCost(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, newUnitCost: bigint): Promise<void> {
    await tx.inventoryBatch.updateMany({ where: { tenantId, id, deletedAt: null }, data: { unitCost: newUnitCost, updatedBy: actorId, version: { increment: 1 } } });
  }

  /** Lô cũ chưa có Ngày sản xuất, lần nhập sau có → điền vào (#297 GĐ2). Chỉ ghi khi đang trống, không bao giờ đè giá trị đã có. */
  async fillManufactureDate(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, manufactureDate: Date): Promise<void> {
    await tx.inventoryBatch.updateMany({ where: { tenantId, id, deletedAt: null, manufactureDate: null }, data: { manufactureDate, updatedBy: actorId, version: { increment: 1 } } });
  }

  /** "Tồn kho theo lô" (panel chi tiết thuốc) — mọi lô CÒN TỒN (`quantityOnHand > 0`) của 1 thuốc. */
  async listWithBalanceForDrug(tx: Prisma.TransactionClient, tenantId: string, branchId: string, drugId: string, warehouseId?: string): Promise<DrugBatchBalanceRow[]> {
    const balances = await tx.stockBalance.findMany({
      where: { tenantId, warehouse: { branchId }, drugId, warehouseId, batchId: { not: null }, quantityOnHand: { gt: 0 }, deletedAt: null },
      select: { batchId: true, quantityOnHand: true },
    });
    if (balances.length === 0) return [];
    const qtyByBatch = new Map(balances.map((b) => [b.batchId as string, b.quantityOnHand]));
    const batches = await tx.inventoryBatch.findMany({
      where: { tenantId, id: { in: [...qtyByBatch.keys()] }, deletedAt: null },
      include: { warehouse: { select: { name: true } } },
      orderBy: [{ expiryDate: 'asc' }, { batchNo: 'asc' }],
    });
    return batches.map((b) => ({
      batchId: b.id,
      batchNo: b.batchNo,
      warehouseId: b.warehouseId,
      warehouseName: b.warehouse.name,
      expiryDate: b.expiryDate,
      manufactureDate: b.manufactureDate,
      unitCost: b.unitCost,
      quantityOnHand: qtyByBatch.get(b.id) ?? 0,
    }));
  }

  async findDrugName(tx: Prisma.TransactionClient, tenantId: string, drugId: string): Promise<string | null> {
    return (await tx.drug.findFirst({ where: { tenantId, id: drugId, deletedAt: null }, select: { name: true } }))?.name ?? null;
  }

  /** Mặt hàng còn tồn ở chi nhánh theo tên (đã bỏ dấu, chữ thường), kèm các lô còn hàng, hạn gần trước (#368). Không trả giá vốn, số lượng. */
  async searchInStock(tx: Prisma.TransactionClient, tenantId: string, branchId: string, needle: string, limit = 20): Promise<{ drugId: string; name: string; lots: { batchNo: string; expiryDate: Date | null }[] }[]> {
    const balances = await tx.stockBalance.findMany({
      where: { tenantId, warehouse: { branchId, deletedAt: null }, quantityOnHand: { gt: 0 }, deletedAt: null, drug: { deletedAt: null, isActive: true } },
      select: { drugId: true, batchId: true, drug: { select: { name: true } } },
    });
    const byDrug = new Map<string, { drugId: string; name: string; batchIds: string[] }>();
    for (const b of balances) {
      const item = byDrug.get(b.drugId) ?? { drugId: b.drugId, name: b.drug.name, batchIds: [] };
      if (b.batchId) item.batchIds.push(b.batchId);
      byDrug.set(b.drugId, item);
    }
    const found = [...byDrug.values()]
      .filter((d) => stripVietnameseDiacritics(d.name).toLowerCase().includes(needle))
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      .slice(0, limit);
    const batches = await tx.inventoryBatch.findMany({ where: { tenantId, id: { in: found.flatMap((d) => d.batchIds) }, deletedAt: null }, select: { id: true, batchNo: true, expiryDate: true }, orderBy: [{ expiryDate: 'asc' }, { batchNo: 'asc' }] });
    return found.map(({ drugId, name, batchIds }) => ({ drugId, name, lots: batches.filter((b) => batchIds.includes(b.id)).map(({ batchNo, expiryDate }) => ({ batchNo, expiryDate })) }));
  }

  /** "Cảnh báo hạn dùng" — mọi lô CÒN TỒN, hạn dùng trước/đúng `threshold` (gồm đã hết hạn). */
  async listExpiryWarnings(tx: Prisma.TransactionClient, tenantId: string, branchId: string, threshold: Date, warehouseId?: string): Promise<ExpiryWarningRow[]> {
    const balances = await tx.stockBalance.findMany({
      where: { tenantId, warehouse: { branchId }, warehouseId, batchId: { not: null }, quantityOnHand: { gt: 0 }, deletedAt: null },
      select: { batchId: true, quantityOnHand: true },
    });
    if (balances.length === 0) return [];
    const qtyByBatch = new Map(balances.map((b) => [b.batchId as string, b.quantityOnHand]));
    const batches = await tx.inventoryBatch.findMany({
      where: { tenantId, id: { in: [...qtyByBatch.keys()] }, deletedAt: null, expiryDate: { not: null, lte: threshold } },
      include: { warehouse: { select: { name: true } }, drug: { select: { name: true } } },
      orderBy: { expiryDate: 'asc' },
    });
    return batches.map((b) => ({
      batchId: b.id,
      batchNo: b.batchNo,
      drugId: b.drugId,
      drugName: b.drug.name,
      warehouseId: b.warehouseId,
      warehouseName: b.warehouse.name,
      manufactureDate: b.manufactureDate,
      expiryDate: b.expiryDate!,
      quantityOnHand: qtyByBatch.get(b.id) ?? 0,
    }));
  }
}
