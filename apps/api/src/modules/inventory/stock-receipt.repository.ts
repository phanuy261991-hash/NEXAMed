import { Injectable } from '@nestjs/common';
import type { DiscountType, Prisma, StockReceipt, StockReceiptType } from '@prisma/client';
import type { DocumentBranchRef } from '../../common/document-branch-ref';

export interface StockReceiptLineData {
  drugId: string;
  unitCode: string;
  quantity: number;
  unitCost: bigint;
  batchNo: string | null;
  expiryDate: Date | null;
  /** Ngày sản xuất (#297 GĐ2), tuỳ chọn. */
  manufactureDate: Date | null;
  lineAmount: bigint;
  /** Chiết khấu "Từng dòng" (Kho Thuốc GĐ4, "Phiếu nhập kho mở rộng", docs/DECISIONS.md #170). */
  discountType: DiscountType | null;
  discountValue: bigint | null;
  /** Dòng đơn đặt hàng NCC mà dòng nhận này đáp ứng (#298 giai đoạn 2); vắng = phiếu lập tay. */
  purchaseOrderLineId?: string | null;
}

export interface CreateStockReceiptData {
  receiptNo: string;
  warehouseId: string;
  supplierId: string | null;
  receiptType: StockReceiptType;
  occurredAt: Date;
  note: string | null;
  supplierInvoiceNo: string | null;
  totalAmount: bigint;
  /** Chiết khấu "Toàn phiếu" — `null` cả 3 khi không chiết khấu/dùng chế độ "Từng dòng". */
  discountType: DiscountType | null;
  discountValue: bigint | null;
  discountReason: string | null;
  /** "Trả ngay" cho NCC (Công nợ nhà cung cấp, #180/#182) — 0/null khi không có. */
  prepaidAmount: bigint;
  prepaidPaymentMethodCode: string | null;
  prepaidCashAccountId: string | null;
  lines: StockReceiptLineData[];
  /** Kho Thuốc GĐ4 (#170) — trỏ về `stock_count` khi phiếu này TỰ SINH từ Duyệt phiếu kiểm kê
   * (`receiptType='COUNT_SURPLUS'`). `null` cho mọi phiếu nhập lập tay bình thường. */
  countId: string | null;
  /** Kho Thuốc GĐ4 (#170) — trỏ về `stock_transfer` khi phiếu này TỰ SINH từ Xác nhận nhận hàng
   * (`receiptType='TRANSFER_IN'`). `null` cho mọi phiếu nhập khác. */
  transferId: string | null;
  /** Phiếu xuất gốc TUỲ CHỌN (docs/DECISIONS.md #195) — chỉ có ý nghĩa khi `receiptType='RETURN_FROM_USE'`. */
  sourceIssueId: string | null;
  /** Đơn đặt hàng NCC mà phiếu nhận theo (#298 giai đoạn 2). */
  purchaseOrderId?: string | null;
}

export interface UpdateStockReceiptData {
  warehouseId: string;
  supplierId: string | null;
  receiptType: StockReceiptType;
  occurredAt: Date;
  note: string | null;
  supplierInvoiceNo: string | null;
  totalAmount: bigint;
  discountType: DiscountType | null;
  discountValue: bigint | null;
  discountReason: string | null;
  prepaidAmount: bigint;
  prepaidPaymentMethodCode: string | null;
  prepaidCashAccountId: string | null;
  lines: StockReceiptLineData[];
  sourceIssueId: string | null;
  purchaseOrderId?: string | null;
}

const LINE_INCLUDE = {
  where: { deletedAt: null },
  orderBy: { createdAt: 'asc' as const },
  include: { drug: { select: { code: true, name: true } } },
} satisfies Prisma.StockReceipt$linesArgs;

export type StockReceiptWithLines = StockReceipt & {
  lines: (Prisma.StockReceiptLineGetPayload<{ include: { drug: { select: { code: true; name: true } } } }>)[];
  sourceIssue: { issueNo: string } | null;
  purchaseOrder: { orderNo: string } | null;
};

export interface StockReceiptListRow extends StockReceipt {
  warehouse: { name: string };
  supplier: { name: string } | null;
  sourceIssue: { issueNo: string } | null;
  purchaseOrder: { orderNo: string } | null;
  _count: { lines: number };
}

export interface ListStockReceiptsFilter {
  /** Chi nhánh được phép đọc (Đợt 2, docs/DECISIONS.md #233) — phiếu thuộc chi nhánh qua kho; BẮT BUỘC, không có đường liệt kê "mọi chi nhánh". */
  branchIds: string[];
  warehouseId?: string;
  receiptType?: StockReceiptType;
  status?: StockReceipt['status'];
  from?: Date;
  to?: Date;
  q?: string;
  /** Tab "Phiếu nhập" ở trang chi tiết NCC (#180/#182). */
  supplierId?: string;
  /** Bộ lọc "Từ đơn" (#298 giai đoạn 2). */
  fromOrder?: 'yes' | 'no';
  purchaseOrderId?: string;
  cursor?: string;
  take: number;
  /** Phân quyền theo Khoa/Phòng (retrofit #173, đúng khuôn `StockCountRepository.list()`) — chỉ set
   * khi actor giữ `stock_receipt.read` ở scope `department`, lọc CHỈ phiếu thuộc kho do đúng Khoa
   * này quản lý (`warehouse.departmentId`). `undefined` (scope `global`) = không lọc gì thêm. */
  departmentId?: string;
}

/** Chỗ DUY NHẤT gọi Prisma cho bảng `stock_receipt`/`stock_receipt_line` (Kho Thuốc GĐ2). */
@Injectable()
export class StockReceiptRepository {
  /**
   * Các dòng của phiếu nhập hoàn trả (`RETURN_FROM_USE`) ĐÃ gắn các phiếu xuất gốc này — Nháp + Đã duyệt
   * (Nháp cũng tính để 2 phiếu nháp không cùng "xin" hết số đã xuất), trừ chính phiếu đang sửa
   * (`excludeReceiptId`). Đơn vị theo `unitCode` của dòng — người gọi tự quy đổi về đơn vị cơ sở.
   */
  listReturnLinesForSourceIssues(tx: Prisma.TransactionClient, tenantId: string, sourceIssueIds: string[], excludeReceiptId?: string) {
    return tx.stockReceiptLine.findMany({
      where: {
        tenantId,
        deletedAt: null,
        receipt: { sourceIssueId: { in: sourceIssueIds }, receiptType: 'RETURN_FROM_USE', deletedAt: null, status: { in: ['DRAFT', 'POSTED'] }, ...(excludeReceiptId ? { id: { not: excludeReceiptId } } : {}) },
      },
      select: { drugId: true, unitCode: true, quantity: true, batchNo: true, receipt: { select: { sourceIssueId: true, receiptNo: true } } },
    });
  }

  /** Tạo header rồi `createMany` dòng hàng RIÊNG (2 lệnh, không dùng Prisma nested `lines: {create}`)
   * — `stock_receipt_line` có 2 composite FK cùng chia sẻ `tenantId` (`(tenantId,receiptId)`→
   * `stock_receipt`, `(tenantId,drugId)`→`drug`), Prisma loại hẳn `tenantId` khỏi kiểu nested-create
   * trong trường hợp này ("Unknown argument tenantId") — đúng lý do `DrugRepository`/
   * `DrugUnitRepository` cũng tách 2 lệnh riêng thay vì nested create cho `drug_unit`/`drug_ingredient`. */
  async create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateStockReceiptData): Promise<StockReceiptWithLines> {
    const header = await tx.stockReceipt.create({
      data: {
        tenantId,
        receiptNo: data.receiptNo,
        warehouseId: data.warehouseId,
        supplierId: data.supplierId,
        receiptType: data.receiptType,
        occurredAt: data.occurredAt,
        note: data.note,
        supplierInvoiceNo: data.supplierInvoiceNo,
        totalAmount: data.totalAmount,
        discountType: data.discountType,
        discountValue: data.discountValue,
        discountReason: data.discountReason,
        prepaidAmount: data.prepaidAmount,
        prepaidPaymentMethodCode: data.prepaidPaymentMethodCode,
        prepaidCashAccountId: data.prepaidCashAccountId,
        countId: data.countId,
        transferId: data.transferId,
        sourceIssueId: data.sourceIssueId,
        purchaseOrderId: data.purchaseOrderId ?? null,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    if (data.lines.length > 0) {
      await tx.stockReceiptLine.createMany({
        data: data.lines.map((line) => ({
          tenantId,
          receiptId: header.id,
          drugId: line.drugId,
          unitCode: line.unitCode,
          quantity: line.quantity,
          unitCost: line.unitCost,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate,
          manufactureDate: line.manufactureDate,
          lineAmount: line.lineAmount,
          discountType: line.discountType,
          discountValue: line.discountValue,
          purchaseOrderLineId: line.purchaseOrderLineId ?? null,
          createdBy: actorId,
          updatedBy: actorId,
        })),
      });
    }
    const created = await tx.stockReceipt.findFirst({
      where: { tenantId, id: header.id },
      include: { lines: LINE_INCLUDE, sourceIssue: { select: { issueNo: true } }, purchaseOrder: { select: { orderNo: true } } },
    });
    return created as StockReceiptWithLines;
  }

  /** Sửa Nháp — bulk-replace toàn bộ dòng hàng (soft-delete dòng cũ + tạo dòng mới), đúng khuôn
   * `DrugUnitRepository.replaceForDrug()`. Chỉ gọi khi Service đã xác nhận `status='DRAFT'`. */
  async updateDraft(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: UpdateStockReceiptData): Promise<number> {
    const result = await tx.stockReceipt.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'DRAFT' },
      data: {
        warehouseId: data.warehouseId,
        supplierId: data.supplierId,
        receiptType: data.receiptType,
        occurredAt: data.occurredAt,
        note: data.note,
        supplierInvoiceNo: data.supplierInvoiceNo,
        totalAmount: data.totalAmount,
        discountType: data.discountType,
        discountValue: data.discountValue,
        discountReason: data.discountReason,
        prepaidAmount: data.prepaidAmount,
        prepaidPaymentMethodCode: data.prepaidPaymentMethodCode,
        prepaidCashAccountId: data.prepaidCashAccountId,
        sourceIssueId: data.sourceIssueId,
        purchaseOrderId: data.purchaseOrderId ?? null,
        updatedBy: actorId,
        version: { increment: 1 },
      },
    });
    if (result.count === 0) return 0;

    await tx.stockReceiptLine.updateMany({
      where: { tenantId, receiptId: id, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'replaced', updatedBy: actorId },
    });
    if (data.lines.length > 0) {
      await tx.stockReceiptLine.createMany({
        data: data.lines.map((line) => ({
          tenantId,
          receiptId: id,
          drugId: line.drugId,
          unitCode: line.unitCode,
          quantity: line.quantity,
          unitCost: line.unitCost,
          batchNo: line.batchNo,
          expiryDate: line.expiryDate,
          manufactureDate: line.manufactureDate,
          lineAmount: line.lineAmount,
          discountType: line.discountType,
          discountValue: line.discountValue,
          purchaseOrderLineId: line.purchaseOrderLineId ?? null,
          createdBy: actorId,
          updatedBy: actorId,
        })),
      });
    }
    return result.count;
  }

  /** Phiếu của kho thuộc `branchId` (Đợt 2 chi nhánh, #233) — phiếu của chi nhánh khác → null → 404. */
  findById(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<StockReceipt | null> {
    return tx.stockReceipt.findFirst({ where: { tenantId, id, deletedAt: null, warehouse: { branchId } } });
  }

  /** CHỈ cho sổ công nợ NCC liên chi nhánh (#233 Q4): số phiếu + chi nhánh của kho, KHÔNG lọc chi nhánh (vẫn lọc tenant) — nơi gọi chỉ được trả số phiếu/chi nhánh, không mở nội dung. */
  async findBranchRefsByIds(tx: Prisma.TransactionClient, tenantId: string, ids: string[]): Promise<DocumentBranchRef[]> {
    if (ids.length === 0) return [];
    const rows = await tx.stockReceipt.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, receiptNo: true, purchaseOrderId: true, purchaseOrder: { select: { orderNo: true } }, warehouse: { select: { branchId: true, branch: { select: { name: true } } } } },
    });
    // Đợt nhận = thứ tự (theo thời điểm tạo) của phiếu trong các phiếu ĐÃ DUYỆT, chưa huỷ, cùng đơn.
    const orderIds = [...new Set(rows.map((r) => r.purchaseOrderId).filter((v): v is string => v !== null))];
    const siblings = orderIds.length === 0 ? [] : await tx.stockReceipt.findMany({ where: { tenantId, purchaseOrderId: { in: orderIds }, status: 'POSTED', deletedAt: null }, select: { id: true, purchaseOrderId: true, createdAt: true }, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
    const roundOf = (r: (typeof rows)[number]): number | null => {
      if (!r.purchaseOrderId) return null;
      const index = siblings.filter((s) => s.purchaseOrderId === r.purchaseOrderId).findIndex((s) => s.id === r.id);
      return index < 0 ? null : index + 1;
    };
    return rows.map((r) => ({ id: r.id, documentNo: r.receiptNo, branchId: r.warehouse.branchId, branchName: r.warehouse.branch.name, purchaseOrderNo: r.purchaseOrder?.orderNo ?? null, purchaseOrderRound: roundOf(r) }));
  }

  /** Dùng cho đường XEM (GET chi tiết) — KHÔNG lọc `deletedAt`, phiếu đã huỷ vẫn xem được (chỉ đọc). */
  findByIdAnyWithLines(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<StockReceiptWithLines | null> {
    return tx.stockReceipt.findFirst({
      where: { tenantId, id, warehouse: { branchId } },
      include: { lines: LINE_INCLUDE, sourceIssue: { select: { issueNo: true } }, purchaseOrder: { select: { orderNo: true } } },
    }) as Promise<StockReceiptWithLines | null>;
  }

  async list(tx: Prisma.TransactionClient, tenantId: string, filter: ListStockReceiptsFilter): Promise<StockReceiptListRow[]> {
    const where: Prisma.StockReceiptWhereInput = {
      tenantId,
      warehouse: { branchId: { in: filter.branchIds } },
      warehouseId: filter.warehouseId,
      receiptType: filter.receiptType,
      status: filter.status,
      supplierId: filter.supplierId,
      purchaseOrderId: filter.purchaseOrderId ?? (filter.fromOrder === 'yes' ? { not: null } : filter.fromOrder === 'no' ? null : undefined),
      occurredAt: filter.from || filter.to ? { gte: filter.from, lte: filter.to } : undefined,
    };
    if (filter.q) {
      where.OR = [{ receiptNo: { contains: filter.q, mode: 'insensitive' } }, { supplier: { name: { contains: filter.q, mode: 'insensitive' } } }];
    }
    if (filter.departmentId) {
      where.warehouse = { branchId: { in: filter.branchIds }, departmentId: filter.departmentId };
    }
    const rows = await tx.stockReceipt.findMany({
      where,
      include: {
        warehouse: { select: { name: true } },
        supplier: { select: { name: true } },
        sourceIssue: { select: { issueNo: true } },
        purchaseOrder: { select: { orderNo: true } },
        _count: { select: { lines: { where: { deletedAt: null } } } },
      },
      orderBy: { id: 'desc' },
      take: filter.take,
      ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    });
    return rows as StockReceiptListRow[];
  }

  /** Duyệt — `WHERE status='DRAFT'` chặn race duyệt trùng, cùng kỹ thuật `CashVoucherRepository.approve()`.
   * `prepaidVoucherId` (Công nợ nhà cung cấp, #180/#182) — gắn LUÔN trong CÙNG lệnh `updateMany` khi
   * phiếu có "Trả ngay" > 0 (tránh 1 lệnh UPDATE riêng, cùng version vừa tăng). */
  async approve(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, prepaidVoucherId?: string): Promise<number> {
    const result = await tx.stockReceipt.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'DRAFT' },
      data: {
        status: 'POSTED',
        approvedBy: actorId,
        approvedAt: new Date(),
        updatedBy: actorId,
        version: { increment: 1 },
        ...(prepaidVoucherId ? { prepaidVoucherId } : {}),
      },
    });
    return result.count;
  }

  async reject(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string): Promise<number> {
    const result = await tx.stockReceipt.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'DRAFT' },
      data: { status: 'REJECTED', rejectionReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Xoá thẳng (soft-delete thường, KHÔNG cần đảo ledger) — chỉ dùng cho phiếu `DRAFT`/`REJECTED`,
   * chưa từng đụng tồn kho. */
  async removeDraftOrRejected(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string): Promise<number> {
    const result = await tx.stockReceipt.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: { in: ['DRAFT', 'REJECTED'] } },
      data: { deletedAt: new Date(), deletedReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Huỷ phiếu ĐÃ Duyệt — `WHERE status='POSTED'`, ghi dòng ledger đảo chiều làm ở Service (cần
   * `InventoryBatchRepository`/`StockLedgerRepository`/`StockBalanceRepository`, không thuộc bảng
   * `stock_receipt`). */
  async voidPosted(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string): Promise<number> {
    const result = await tx.stockReceipt.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'POSTED' },
      data: { deletedAt: new Date(), deletedReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }
}
