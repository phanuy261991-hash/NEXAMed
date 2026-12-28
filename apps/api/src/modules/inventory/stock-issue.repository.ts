import { Injectable } from '@nestjs/common';
import { returnableControlTypeSchema, type ReturnableIssueLine } from '@nexamed/shared';
import { Prisma, type StockIssue, type StockIssueStatus, type StockIssueType } from '@prisma/client';
import type { DocumentBranchRef } from '../../common/document-branch-ref';

export interface StockIssueLineData {
  prescriptionItemId: string | null;
  drugId: string;
  batchId: string | null;
  quantity: number;
  unitCost: bigint;
  sellPrice: bigint;
  lineAmount: bigint;
  /** "Công nợ nhà cung cấp" Phần C — CHỈ có giá trị cho dòng của phiếu `RETURN_TO_SUPPLIER`. */
  returnUnitPrice: bigint | null;
}

export type ReturnableCandidateRow = Omit<ReturnableIssueLine, 'occurredAt' | 'expiryDate' | 'manufactureDate' | 'unitCost' | 'returnableQuantity'> & {
  occurredAt: Date;
  expiryDate: Date | null;
  manufactureDate: Date | null;
  unitCost: bigint;
};

export interface CreateStockIssueData {
  issueNo: string;
  warehouseId: string;
  /** `null` CHỈ hợp lệ cho `issueType != 'RETAIL_SALE'` (Kho Thuốc GĐ4 #170 — ví dụ `COUNT_SHORTAGE`
   * tự sinh từ Kiểm kê, không gắn đơn thuốc nào). */
  prescriptionId: string | null;
  issueType: StockIssueType;
  countId: string | null;
  /** Kho Thuốc GĐ4 (#170) — trỏ về `stock_transfer` khi phiếu này TỰ SINH từ Duyệt xuất
   * (`issueType='TRANSFER_OUT'`). `null` cho mọi phiếu xuất khác. */
  transferId: string | null;
  /** "Phiếu xuất kho mở rộng" (#170) — Khoa/Phòng TIẾP NHẬN, CHỈ có ý nghĩa với `INTERNAL_ALLOCATION`. */
  departmentId: string | null;
  /** "Công nợ nhà cung cấp" Phần C — CHỈ có ý nghĩa với `RETURN_TO_SUPPLIER`. */
  supplierId: string | null;
  sourceReceiptId: string | null;
  /** "Chi phí vật tư theo dịch vụ" (#297 GĐ4) — CHỈ cho `issueType='SERVICE_CONSUMPTION'`: lượt khám, ĐÚNG MỘT dòng dịch vụ, người thực hiện (CHECK ở CSDL). */
  encounterId?: string | null;
  clinicalOrderItemId?: string | null;
  encounterServiceItemId?: string | null;
  performedBy?: string | null;
  /** "Xuất tiêm chủng" (#341 lát 4b) — CHỈ cho `issueType='VACCINATION'`, cùng `encounterId` + `performedBy`. */
  vaccinationOrderItemId?: string | null;
  /** Đợt của đơn “N” và người nhận thuốc (Thông tư 26/2025), CHỈ cho `issueType='RETAIL_SALE'` (CHECK ở CSDL). */
  narcotic?: Pick<StockIssue, 'narcoticCourseNo' | 'recipientName' | 'recipientIdNoEnc' | 'recipientRelation' | 'offScheduleReason'> | null;
  occurredAt: Date;
  note: string | null;
  totalAmount: bigint;
  /** Mặc định `POSTED` (không truyền = hành vi cũ, mọi call site hiện có không đổi). "Phiếu xuất kho
   * mở rộng" (#170) truyền `DRAFT` tường minh cho 3 loại Nháp→Duyệt lập tay. */
  status?: StockIssueStatus;
  lines: StockIssueLineData[];
}

export interface UpdateManualStockIssueData {
  warehouseId: string;
  issueType: StockIssueType;
  departmentId: string | null;
  supplierId: string | null;
  sourceReceiptId: string | null;
  occurredAt: Date;
  note: string | null;
  /** Tổng tiền — CHỈ khác 0 với `issueType='RETURN_TO_SUPPLIER'` (Phần C). */
  totalAmount: bigint;
  lines: StockIssueLineData[];
}

const LINE_INCLUDE = {
  where: { deletedAt: null },
  orderBy: { createdAt: 'asc' as const },
  include: { drug: { select: { code: true, name: true } }, batch: { select: { batchNo: true } } },
} satisfies Prisma.StockIssue$linesArgs;

const CONTEXT_INCLUDE = {
  lines: LINE_INCLUDE,
  // `departmentId` (thêm cho retrofit phân quyền Khoa/Phòng #173) — `getById()`/`voidIssue()` cần
  // kiểm scope trực tiếp trên kết quả JOIN sẵn có, không phải gọi thêm `WarehouseRepository.findById()`.
  warehouse: { select: { name: true, departmentId: true } },
  // `documents` = các đơn pháp lý mang mã chuẩn Bộ Y tế (#242) để phiếu xuất kho hiện mã chuẩn của đơn nguồn.
  prescription: { select: { encounter: { select: { id: true, encounterNo: true, patient: { select: { patientCode: true, fullName: true } } } }, documents: { where: { deletedAt: null }, orderBy: { nationalCode: 'asc' as const }, select: { kind: true, nationalCode: true } } } },
  // "Phiếu xuất kho mở rộng" (#170) — Khoa/Phòng TIẾP NHẬN của INTERNAL_ALLOCATION, resolve tên NGAY
  // trong JOIN thay vì gọi thêm `DoctorDirectoryPort.getDepartmentNames()`.
  department: { select: { name: true } },
  // "Công nợ nhà cung cấp" Phần C — NCC + phiếu nhập gốc (tuỳ chọn) của RETURN_TO_SUPPLIER.
  supplier: { select: { name: true } },
  sourceReceipt: { select: { receiptNo: true } },
} satisfies Prisma.StockIssueInclude;

export type StockIssueWithContext = Prisma.StockIssueGetPayload<{ include: typeof CONTEXT_INCLUDE }>;

export interface StockIssueListRow extends StockIssue {
  warehouse: { name: string };
  // Nullable từ Kho Thuốc GĐ4 (#170) — `COUNT_SHORTAGE` tự sinh không có `prescriptionId`.
  prescription: { encounter: { id: string; encounterNo: string; patient: { patientCode: string; fullName: string } }; documents: { kind: 'C' | 'N' | 'H' | 'Y'; nationalCode: string }[] } | null;
  department: { name: string } | null;
  // "Công nợ nhà cung cấp" Phần C — `null` cho mọi phiếu không phải RETURN_TO_SUPPLIER.
  supplier: { name: string } | null;
  sourceReceipt: { receiptNo: string } | null;
  _count: { lines: number };
}

export interface ListStockIssuesFilter {
  /** Chi nhánh được phép đọc (Đợt 2, docs/DECISIONS.md #233) — phiếu thuộc chi nhánh qua kho. */
  branchIds: string[];
  warehouseId?: string;
  status?: StockIssue['status'];
  issueType?: StockIssueType;
  from?: Date;
  to?: Date;
  q?: string;
  cursor?: string;
  take: number;
  /** Phân quyền theo Khoa/Phòng (retrofit #173, đúng khuôn `StockCountRepository.list()`) — chỉ set
   * khi actor giữ `stock_issue.read` ở scope `department`, lọc CHỈ phiếu thuộc kho do đúng Khoa này
   * quản lý (`warehouse.departmentId`). `undefined` (scope `global`) = không lọc gì thêm. */
  departmentId?: string;
  /** "Công nợ nhà cung cấp" Phần C — tab "Phiếu trả hàng" ở trang chi tiết NCC. */
  supplierId?: string;
}

/** Chỗ DUY NHẤT gọi Prisma cho bảng `stock_issue`/`stock_issue_line` (Kho Thuốc GĐ3, #163). */
@Injectable()
export class StockIssueRepository {
  /** 2 lệnh riêng (không nested create) — cùng lý do `StockReceiptRepository.create()` (composite
   * FK chia sẻ `tenantId`, Prisma loại `tenantId` khỏi kiểu nested-create trong trường hợp này). */
  async create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateStockIssueData): Promise<StockIssueWithContext> {
    const header = await tx.stockIssue.create({
      data: {
        tenantId,
        issueNo: data.issueNo,
        warehouseId: data.warehouseId,
        prescriptionId: data.prescriptionId,
        issueType: data.issueType,
        countId: data.countId,
        transferId: data.transferId,
        departmentId: data.departmentId,
        supplierId: data.supplierId,
        sourceReceiptId: data.sourceReceiptId,
        encounterId: data.encounterId ?? null,
        clinicalOrderItemId: data.clinicalOrderItemId ?? null,
        encounterServiceItemId: data.encounterServiceItemId ?? null,
        performedBy: data.performedBy ?? null,
        vaccinationOrderItemId: data.vaccinationOrderItemId ?? null,
        ...data.narcotic,
        occurredAt: data.occurredAt,
        note: data.note,
        totalAmount: data.totalAmount,
        status: data.status ?? 'POSTED',
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    if (data.lines.length > 0) {
      await tx.stockIssueLine.createMany({
        data: data.lines.map((line) => ({
          tenantId,
          issueId: header.id,
          prescriptionItemId: line.prescriptionItemId,
          drugId: line.drugId,
          batchId: line.batchId,
          quantity: line.quantity,
          unitCost: line.unitCost,
          sellPrice: line.sellPrice,
          lineAmount: line.lineAmount,
          returnUnitPrice: line.returnUnitPrice,
          createdBy: actorId,
          updatedBy: actorId,
        })),
      });
    }
    const created = await tx.stockIssue.findFirst({ where: { tenantId, id: header.id }, include: CONTEXT_INCLUDE });
    return created as StockIssueWithContext;
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<StockIssue | null> {
    return tx.stockIssue.findFirst({ where: { tenantId, id, deletedAt: null, warehouse: { branchId } } });
  }

  /** CHỈ cho sổ công nợ NCC liên chi nhánh (#233 Q4): số phiếu + chi nhánh của kho, KHÔNG lọc chi nhánh (vẫn lọc tenant). */
  async findBranchRefsByIds(tx: Prisma.TransactionClient, tenantId: string, ids: string[]): Promise<DocumentBranchRef[]> {
    if (ids.length === 0) return [];
    const rows = await tx.stockIssue.findMany({
      where: { tenantId, id: { in: ids } },
      select: { id: true, issueNo: true, warehouse: { select: { branchId: true, branch: { select: { name: true } } } } },
    });
    return rows.map((r) => ({ id: r.id, documentNo: r.issueNo, branchId: r.warehouse.branchId, branchName: r.warehouse.branch.name }));
  }

  /** Số lượng đã xuất theo TỪNG thuốc của 1 phiếu xuất (đơn vị CƠ SỞ) — cận trên cho phiếu nhập hoàn trả gắn phiếu này. */
  async sumIssuedQuantityByDrug(tx: Prisma.TransactionClient, tenantId: string, issueId: string): Promise<Map<string, number>> {
    const rows = await tx.stockIssueLine.groupBy({ by: ['drugId'], where: { tenantId, issueId, deletedAt: null }, _sum: { quantity: true } });
    return new Map(rows.map((r) => [r.drugId, r._sum.quantity ?? 0]));
  }

  async sumIssuedByIssueAndDrug(tx: Prisma.TransactionClient, tenantId: string, issueIds: string[]): Promise<Map<string, number>> {
    const rows = await tx.stockIssueLine.groupBy({ by: ['issueId', 'drugId'], where: { tenantId, issueId: { in: issueIds }, deletedAt: null }, _sum: { quantity: true } });
    return new Map(rows.map((r) => [`${r.issueId}|${r.drugId}`, r._sum.quantity ?? 0]));
  }

  /** Các lô đã xuất từ một kho cho người bệnh, khoa phòng hoặc dịch vụ, mới nhất trước. Thuốc “N”, “H”, tiền chất đã phát cho người bệnh không nhập lại kho nên bỏ ra. Người gọi kiểm kho trước. */
  listReturnableCandidates(tx: Prisma.TransactionClient, tenantId: string, filter: { warehouseId: string; terms: string[]; take: number }): Promise<ReturnableCandidateRow[]> {
    const matches = filter.terms.map(
      (term) => Prisma.sql`AND position(${term} in nexamed_unaccent_lower(concat_ws(' ', d.name, d.code, b.batch_no, dep.name, p.full_name, p.patient_code, i.issue_no))) > 0`,
    );
    return tx.$queryRaw<ReturnableCandidateRow[]>`
      SELECT i.id AS "issueId", i.issue_no AS "issueNo", i.issue_type::text AS "issueType", i.occurred_at AS "occurredAt",
             dep.name AS "departmentName", p.full_name AS "patientName", p.patient_code AS "patientCode",
             d.id AS "drugId", d.code AS "drugCode", d.name AS "drugName", d.is_batch_managed AS "isBatchManaged", d.base_unit_code AS "baseUnitCode",
             b.batch_no AS "batchNo", b.expiry_date AS "expiryDate", b.manufacture_date AS "manufactureDate",
             MAX(l.unit_cost) AS "unitCost", SUM(l.quantity)::int AS "issuedQuantity"
      FROM stock_issue i
      JOIN stock_issue_line l ON l.tenant_id = i.tenant_id AND l.issue_id = i.id AND l.deleted_at IS NULL
      JOIN drug d ON d.tenant_id = i.tenant_id AND d.id = l.drug_id
      LEFT JOIN inventory_batch b ON b.tenant_id = i.tenant_id AND b.id = l.batch_id
      LEFT JOIN department dep ON dep.tenant_id = i.tenant_id AND dep.id = i.department_id
      LEFT JOIN prescription rx ON rx.tenant_id = i.tenant_id AND rx.id = i.prescription_id
      LEFT JOIN encounter e ON e.tenant_id = i.tenant_id AND e.id = COALESCE(rx.encounter_id, i.encounter_id)
      LEFT JOIN patient p ON p.tenant_id = i.tenant_id AND p.id = e.patient_id
      WHERE i.tenant_id = ${tenantId}::uuid AND i.warehouse_id = ${filter.warehouseId}::uuid AND i.status::text = 'POSTED' AND i.deleted_at IS NULL
        AND i.issue_type::text IN ('RETAIL_SALE', 'INTERNAL_ALLOCATION', 'SERVICE_CONSUMPTION')
        AND NOT (i.issue_type::text = 'RETAIL_SALE' AND d.control_type::text IN (${Prisma.join(returnableControlTypeSchema.options)}))
        ${matches.length > 0 ? Prisma.join(matches, ' ') : Prisma.empty}
      GROUP BY i.id, dep.id, p.id, d.id, b.id
      ORDER BY i.occurred_at DESC, i.id DESC, d.name, b.expiry_date
      LIMIT ${filter.take}`;
  }

  /**
   * Hoàn tiền MỘT PHẦN (#203) — các dòng phiếu xuất cần nhập lại kho: kèm phiếu xuất (kho, trạng thái) và
   * lô (số lô, hạn dùng) để `StockReceiptService.createReturnFromUseReceipts()` dựng phiếu nhập hoàn trả.
   */
  findLinesForReturn(tx: Prisma.TransactionClient, tenantId: string, ids: string[]) {
    return tx.stockIssueLine.findMany({
      where: { tenantId, id: { in: ids }, deletedAt: null },
      include: { issue: { select: { warehouseId: true, status: true } }, batch: { select: { batchNo: true, expiryDate: true, manufactureDate: true } } },
    });
  }

  /** Dùng cho đường XEM (GET chi tiết) — KHÔNG lọc `deletedAt`, phiếu đã huỷ vẫn xem được (chỉ đọc). */
  findByIdAnyWithContext(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<StockIssueWithContext | null> {
    return tx.stockIssue.findFirst({ where: { tenantId, id, warehouse: { branchId } }, include: CONTEXT_INCLUDE }) as Promise<StockIssueWithContext | null>;
  }

  /**
   * Dữ liệu in "Nhãn dán bì thuốc" (docs/DECISIONS.md #267) — một truy vấn gọn: bệnh nhân (qua đơn → lượt khám), các dòng phiếu kèm thuốc, lô và dòng đơn thuốc gốc (liều, số ngày, hướng dẫn).
   * Lọc chi nhánh qua kho như `findByIdAnyWithContext` (id phiếu chi nhánh khác = không thấy).
   */
  findForMedicineLabels(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string) {
    return tx.stockIssue.findFirst({
      where: { tenantId, id, warehouse: { branchId } },
      select: {
        id: true,
        issueNo: true,
        status: true,
        occurredAt: true,
        narcoticCourseNo: true,
        warehouse: { select: { departmentId: true } },
        prescription: { select: { encounter: { select: { patient: { select: { patientCode: true, fullName: true, dob: true } } } } } },
        lines: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            quantity: true,
            prescriptionItemId: true,
            drugId: true,
            drug: {
              select: {
                name: true,
                activeIngredient: true,
                concentration: true,
                baseUnitCode: true,
                isTraditional: true,
                ingredients: { where: { deletedAt: null }, select: { activeIngredientCode: true, strengthValue: true, strengthUnitCode: true } },
              },
            },
            batch: { select: { batchNo: true, expiryDate: true, manufactureDate: true } },
            prescriptionItem: { select: { doseMorning: true, doseNoon: true, doseAfternoon: true, doseEvening: true, durationDays: true, doseMode: true, singleDose: true, doseUnitName: true, routeName: true, usageTiming: true, instruction: true } },
          },
        },
      },
    });
  }

  async list(tx: Prisma.TransactionClient, tenantId: string, filter: ListStockIssuesFilter): Promise<StockIssueListRow[]> {
    const where: Prisma.StockIssueWhereInput = {
      tenantId,
      warehouse: { branchId: { in: filter.branchIds } },
      warehouseId: filter.warehouseId,
      status: filter.status,
      issueType: filter.issueType,
      occurredAt: filter.from || filter.to ? { gte: filter.from, lte: filter.to } : undefined,
    };
    if (filter.q) {
      where.OR = [
        { issueNo: { contains: filter.q, mode: 'insensitive' } },
        { prescription: { encounter: { patient: { fullName: { contains: filter.q, mode: 'insensitive' } } } } },
        { prescription: { encounter: { patient: { patientCode: { contains: filter.q, mode: 'insensitive' } } } } },
      ];
    }
    if (filter.departmentId) {
      where.warehouse = { branchId: { in: filter.branchIds }, departmentId: filter.departmentId };
    }
    if (filter.supplierId) {
      where.supplierId = filter.supplierId;
    }
    const rows = await tx.stockIssue.findMany({
      where,
      include: {
        warehouse: { select: { name: true } },
        prescription: { select: { encounter: { select: { id: true, encounterNo: true, patient: { select: { patientCode: true, fullName: true } } } }, documents: { where: { deletedAt: null }, orderBy: { nationalCode: 'asc' as const }, select: { kind: true, nationalCode: true } } } },
        department: { select: { name: true } },
        supplier: { select: { name: true } },
        sourceReceipt: { select: { receiptNo: true } },
        _count: { select: { lines: { where: { deletedAt: null } } } },
      },
      orderBy: { id: 'desc' },
      take: filter.take,
      ...(filter.cursor ? { cursor: { id: filter.cursor }, skip: 1 } : {}),
    });
    return rows as StockIssueListRow[];
  }

  /** Huỷ phiếu ĐÃ PHÁT — `WHERE status='POSTED'` chống huỷ trùng, cùng kỹ thuật `StockReceiptRepository.voidPosted()`. */
  async voidPosted(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string): Promise<number> {
    const result = await tx.stockIssue.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'POSTED' },
      data: { status: 'VOIDED', voidedBy: actorId, voidedAt: new Date(), voidReason: reason, deletedAt: new Date(), deletedReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** "Phiếu xuất kho mở rộng" (#170) — Sửa Nháp, bulk-replace toàn bộ dòng hàng + header, đúng khuôn
   * `StockReceiptRepository.updateDraft()`. Chỉ gọi khi Service đã xác nhận `status='DRAFT'`. */
  async updateManualDraft(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: UpdateManualStockIssueData): Promise<number> {
    const result = await tx.stockIssue.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'DRAFT' },
      data: {
        warehouseId: data.warehouseId,
        issueType: data.issueType,
        departmentId: data.departmentId,
        supplierId: data.supplierId,
        sourceReceiptId: data.sourceReceiptId,
        occurredAt: data.occurredAt,
        note: data.note,
        totalAmount: data.totalAmount,
        updatedBy: actorId,
        version: { increment: 1 },
      },
    });
    if (result.count === 0) return 0;

    await tx.stockIssueLine.updateMany({
      where: { tenantId, issueId: id, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'replaced', updatedBy: actorId },
    });
    if (data.lines.length > 0) {
      await tx.stockIssueLine.createMany({
        data: data.lines.map((line) => ({
          tenantId,
          issueId: id,
          prescriptionItemId: line.prescriptionItemId,
          drugId: line.drugId,
          batchId: line.batchId,
          quantity: line.quantity,
          unitCost: line.unitCost,
          sellPrice: line.sellPrice,
          lineAmount: line.lineAmount,
          returnUnitPrice: line.returnUnitPrice,
          createdBy: actorId,
          updatedBy: actorId,
        })),
      });
    }
    return result.count;
  }

  /** Duyệt — `WHERE status='DRAFT'` chặn race duyệt trùng, cùng kỹ thuật `StockReceiptRepository.approve()`. */
  async approveManual(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const result = await tx.stockIssue.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'DRAFT' },
      data: { status: 'POSTED', approvedBy: actorId, approvedAt: new Date(), updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  async rejectManual(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string): Promise<number> {
    const result = await tx.stockIssue.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'DRAFT' },
      data: { status: 'REJECTED', rejectionReason: reason, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Tổng đã phát (chỉ tính phiếu CÒN HIỆU LỰC, `status='POSTED'`) của từng dòng kê đơn — dùng để
   * tính "còn lại" (chặn vượt kê đơn) và trạng thái hàng đợi "Phát thuốc". */
  async sumDispensedForItems(tx: Prisma.TransactionClient, tenantId: string, prescriptionItemIds: string[]): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (prescriptionItemIds.length === 0) return map;
    const rows = await tx.stockIssueLine.groupBy({
      by: ['prescriptionItemId'],
      where: { tenantId, prescriptionItemId: { in: prescriptionItemIds }, deletedAt: null, issue: { status: 'POSTED' } },
      _sum: { quantity: true },
    });
    for (const row of rows) {
      if (row.prescriptionItemId) map.set(row.prescriptionItemId, row._sum.quantity ?? 0);
    }
    return map;
  }

  /** Thuốc đã phát theo các bản đơn đã bị đính chính của những lượt khám này (phiếu còn hiệu lực). Đợt của đơn “N” đếm riêng ở `listNarcoticCourseIssues`. */
  async listDispensedOnReplacedPrescriptions(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<{ encounterId: string; drugId: string; quantity: number }[]> {
    if (encounterIds.length === 0) return [];
    const rows = await tx.stockIssueLine.findMany({
      where: {
        tenantId,
        deletedAt: null,
        issue: { status: 'POSTED', narcoticCourseNo: null },
        prescriptionItem: { prescription: { encounterId: { in: encounterIds }, deletedAt: { not: null } } },
      },
      select: { drugId: true, quantity: true, prescriptionItem: { select: { prescription: { select: { encounterId: true } } } } },
    });
    return rows.map(({ drugId, quantity, prescriptionItem }) => ({ encounterId: prescriptionItem!.prescription.encounterId, drugId, quantity }));
  }

  /** Phiếu còn hiệu lực đã phát các đợt của đơn “N”. Tra theo LƯỢT KHÁM: đính chính đơn sau khi phát đợt 1 thì đợt 1 vẫn là đã phát. */
  listNarcoticCourseIssues(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]) {
    return tx.stockIssue.findMany({
      where: { tenantId, status: 'POSTED', deletedAt: null, narcoticCourseNo: { not: null }, prescription: { encounterId: { in: encounterIds } } },
      select: {
        id: true,
        issueNo: true,
        narcoticCourseNo: true,
        prescription: { select: { encounterId: true } },
        lines: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' }, select: { prescriptionItemId: true, quantity: true, drug: { select: { name: true, baseUnitCode: true } } } },
      },
    });
  }

  /**
   * Hàng đợi "Phát thuốc" — mọi đơn ĐÃ KÝ (`signedAt IS NOT NULL`). `q` có giá trị → tìm XUYÊN SUỐT
   * mọi thời điểm ký (không giới hạn ngày, không giới hạn trạng thái lượt khám/hoá đơn — dược sĩ tìm
   * đúng đơn khi khách quay lại không nhớ mã). `q` rỗng → mặc định chỉ đơn ký trong `cutoff` gần
   * đây (`includeOlder=true` bỏ giới hạn này). Service tự lọc lại "chưa phát hết" sau khi tính tổng
   * đã phát (không lọc được ở tầng SQL vì cần SUM riêng `stock_issue_line`).
   */
  async listSignedPrescriptionsForDispenseQueue(
    tx: Prisma.TransactionClient,
    tenantId: string,
    params: { branchId: string; qRaw?: string; qNormalized?: string; includeOlder: boolean; cutoff: Date },
  ) {
    // Đợt 2 chi nhánh (#233): hàng đợi phát thuốc CHỈ gồm đơn của lượt khám thuộc chi nhánh đang làm.
    const where: Prisma.PrescriptionWhereInput = { tenantId, signedAt: { not: null }, deletedAt: null, encounter: { branchId: params.branchId } };
    if (params.qRaw) {
      where.encounter = {
        branchId: params.branchId,
        patient: {
          OR: [
            { patientCode: { startsWith: params.qRaw, mode: 'insensitive' } },
            { phone: { startsWith: params.qRaw } },
            { searchKey: { contains: params.qNormalized } },
          ],
        },
      };
    } else if (!params.includeOlder) {
      where.signedAt = { gte: params.cutoff };
    }
    return tx.prescription.findMany({
      where,
      select: {
        id: true,
        signedAt: true,
        narcoticStartDate: true,
        documents: { where: { deletedAt: null }, select: { id: true, kind: true } },
        items: { where: { deletedAt: null }, select: { id: true, drugId: true, quantity: true, durationDays: true, documentId: true } },
        encounter: {
          select: {
            id: true,
            encounterNo: true,
            patient: { select: { id: true, patientCode: true, fullName: true, phone: true } },
          },
        },
      },
      orderBy: { signedAt: 'desc' },
    });
  }
}
