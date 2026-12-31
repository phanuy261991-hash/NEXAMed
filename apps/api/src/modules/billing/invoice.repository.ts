import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { EncounterServiceItem, EncounterStatus, Invoice, InvoiceLine, InvoiceRefund, InvoiceRefundLine, Payment } from '@prisma/client';
import { computeInvoiceFromServiceItems, type ServiceItemForInvoice } from '@nexamed/core';
import type { ApplyInvoiceDiscountRequest } from '@nexamed/shared';
import { BusinessCodeService } from '../clinic/business-code.service';

interface EncounterContext {
  id: string;
  encounterNo: string;
  checkedInAt: Date;
  departmentId: string;
  /** #085 — nguồn cho `encounterCancelled`/`needsRefund` (cảnh báo "Cần hoàn tiền"). */
  status: EncounterStatus;
  /** #085 — version RIÊNG của `encounter` (khác `version` của `Invoice`) — cần cho web gọi thẳng
   * `POST /encounters/:id/cancel` ("Khách bỏ về/Huỷ lượt khám") ngay từ màn Chi tiết thanh toán. */
  version: number;
  department: { name: string };
  /** Lượt gói thai sản đang trừ cho lượt khám (#369); danh sách ngày không nạp. */
  maternityPackUsages?: { listPrice: bigint | null; sourceServiceItemId: string | null; sourceOrderItemId: string | null; item: { name: string }; pack: { packNo: string } }[];
}

/** Bệnh nhân của hoá đơn — đọc từ CHÍNH `invoice.patient_id` (#341 lát 3b: hoá đơn "Gói tiêm" không có lượt khám). */
interface PatientContext {
  id: string;
  patientCode: string;
  fullName: string;
}

/** #085 — dòng `payment` hiệu lực tách theo chiều tiền: thu vào (`PAYMENT`) và trả ra (`REFUND`). */
interface PaymentSides {
  /** Dòng ĐẦU TIÊN (đủ cho hiển thị đơn giản khi chỉ có 1 dòng — trường hợp phổ biến). */
  activePayment: { method: string; paidAt: Date; createdBy: string | null } | null;
  /** MỌI dòng PAYMENT hiệu lực — thường 1 phần tử, 2 phần tử khi "trả hỗn hợp" (Ví tạm ứng: 1 dòng
   * `WALLET` + 1 dòng tiền mặt/CK). `refund()`/`revertPayment()` (invoice.service.ts) lặp qua mảng
   * này thay vì giả định đúng 1 dòng. */
  activePayments: { id: string; method: string; amount: bigint; paidAt: Date; cashAccountId: string | null }[];
  refundPayment: { paidAt: Date; reason: string | null } | null;
  /** Hoàn MỘT PHẦN (#203) — TỔNG mọi dòng payment REFUND còn hiệu lực (cả hoàn toàn phần #085 lẫn từng
   * lần hoàn một phần); 0n khi chưa hoàn. Nguồn duy nhất của "đã hoàn" — không lưu cột trên invoice. */
  refundedTotal: bigint;
  /** Từng dòng payment REFUND còn hiệu lực (method + amount) — `refund()` toàn phần và hoàn một phần dùng
   * để tính "còn hoàn được" theo TỪNG phương thức (= đã thu − đã hoàn), tránh hoàn thừa. */
  refundRows: { method: string; amount: bigint }[];
}

/** Một lần hoàn một phần kèm dòng (#203) — tên thuốc lấy từ chính `InvoiceLine` để hiển thị lịch sử. */
export interface InvoiceRefundWithLines extends InvoiceRefund {
  lines: (InvoiceRefundLine & { invoiceLine: { examTypeName: string } })[];
}

/** Kho Thuốc GĐ3 (#163) — mỗi dòng hoá đơn kèm theo `issueNo` của Phiếu xuất kho nguồn (chỉ có ý
 * nghĩa khi `sourceStockIssueLineId != null`), phục vụ nhóm hiển thị "Tiền thuốc — Phiếu xuất
 * PXK-...". `prescription` KHÔNG có mã hiển thị riêng (chỉ có `id`) nên không nhóm theo đơn thuốc
 * được — chỉ nhóm theo phiếu xuất, khác nhãn mockup ban đầu ("Đơn ... · Phiếu xuất ..."). */
interface InvoiceLineWithIssue extends InvoiceLine {
  sourceStockIssueLine: { issue: { issueNo: string }; drug: { controlType: string | null } } | null;
  /** Cận lâm sàng GĐ3 (#212) — mã phiếu chỉ định nguồn (dòng chỉ định lẻ hoặc dòng gói), cho nhãn nhóm "Cận lâm sàng — Phiếu CLS...". */
  sourceOrderItem: { order: { orderNo: string } } | null;
  sourceOrderPackage: { order: { orderNo: string } } | null;
  /** Hoá đơn "Gói tiêm" (#341 lát 3b) — gói nguồn của dòng (cả gói là MỘT dòng). */
  sourceVaccinePack: { id: string; packNo: string; name: string } | null;
  /** Phiếu "thu thêm đổi sản phẩm" (#341 mục 5c) — lần đổi nguồn của dòng, kèm gói được đổi. */
  sourceVaccinePackChange: { id: string; fromUnitPrice: bigint; toUnitPrice: bigint; pack: { id: string; packNo: string; name: string } } | null;
  /** Mũi tiêm lẻ (#341 lát 4a) — mã phiếu chỉ định tiêm nguồn, cho nhãn nhóm "Tiêm chủng — Phiếu CĐT...". */
  sourceVaccinationOrderItem: { status: string; notGivenReason: string | null; order: { orderNo: string } } | null;
  /** Gói thai sản (#369): gói nguồn, hoặc lần đổi nguồn của phiếu thu thêm. */
  sourceMaternityPack: { id: string; packNo: string; name: string; items: { quantity: number }[] } | null;
  sourceMaternityPackChange: { id: string; summary: string; pack: { id: string; packNo: string; name: string } } | null;
}

/** Dòng hoá đơn để TẠO MỚI — đúng-1 nguồn. Dịch vụ khám thường đi đường `createFromServiceItems`; `sourceServiceItemId` chỉ dùng khi chuyển lượt gói thai sản sang thu lẻ (#369). */
export interface InvoiceLineToCreate {
  sourceServiceItemId?: string;
  sourceStockIssueLineId?: string;
  sourceOrderItemId?: string;
  sourceOrderPackageId?: string;
  /** #341 lát 4a — dòng tiền mũi tiêm lẻ (chốt giá lúc ký chỉ định). */
  sourceVaccinationOrderItemId?: string;
  examTypeCode: string;
  examTypeName: string;
  unitPrice: bigint;
  quantity: number;
  lineTotal: bigint;
}

export interface InvoiceWithLines extends Invoice, PaymentSides {
  lines: InvoiceLineWithIssue[];
  /** `null` với hoá đơn "Gói tiêm" (#341 lát 3b). */
  encounter: EncounterContext | null;
  patient: PatientContext;
  /** Các lần hoàn tiền MỘT PHẦN (#203), cũ → mới. */
  refunds: InvoiceRefundWithLines[];
}

/** Tóm tắt hoá đơn KHÁC của CÙNG lượt khám — cho khối tham chiếu chéo khi 1 lượt khám có >1 hoá
 * đơn (hoá đơn khám đã đóng + hoá đơn thuốc riêng, Kho Thuốc GĐ3 #163). */
export interface OtherInvoiceRow {
  id: string;
  invoiceNo: string;
  invoiceType: Invoice['invoiceType'];
  status: Invoice['status'];
  totalAmount: bigint;
  discountType: Invoice['discountType'];
  discountValue: bigint | null;
  lines: LineDiscountFields[];
  /** Phiếu "thu thêm đổi sản phẩm" của gói tiêm (#341 mục 5c). */
  packTopUp: boolean;
}

/** Field tối thiểu để tính `dueAmount` (chiết khấu "Từng dịch vụ") — không cần đủ `InvoiceLine`. */
interface LineDiscountFields {
  lineTotal: bigint;
  discountType: Invoice['discountType'];
  discountValue: bigint | null;
}

export interface BillingListRow extends PaymentSides {
  id: string;
  invoiceNo: string;
  invoiceType: Invoice['invoiceType'];
  status: Invoice['status'];
  totalAmount: bigint;
  discountType: Invoice['discountType'];
  discountValue: bigint | null;
  lines: LineDiscountFields[];
  printedAt: Date | null;
  /** `null` với hoá đơn "Gói tiêm" (#341 lát 3b). */
  encounter: EncounterContext | null;
  patient: PatientContext;
  /** Mốc xếp ở danh sách: giờ tiếp nhận của lượt khám, hoặc giờ chốt gói (= giờ tạo hoá đơn "Gói tiêm"). */
  listedAt: Date;
  vaccinePackNo: string | null;
  maternityPackNo: string | null;
  /** Phiếu "thu thêm đổi sản phẩm" của gói tiêm (#341 mục 5c). */
  packTopUp: boolean;
  /** #341 lát 4d — phiếu ĐÃ THU còn mũi tiêm lẻ "Không tiêm" chưa hoàn (badge "Chờ hoàn tiền"). */
  vaccinationRefundPending: boolean;
}

/**
 * Lấy MỌI dòng payment còn hiệu lực (không `take: 1` như trước #085) — từ khi có hoàn tiền, một
 * phiếu có thể có đồng thời 1 dòng `PAYMENT` (tiền đã thu) và 1 dòng `REFUND` (tiền đã trả lại),
 * cả hai đều sống. Tách chiều ở `toPaymentSides()` bên dưới.
 */
const ACTIVE_PAYMENT_INCLUDE = {
  // Tie-break `createdAt asc` — trả hỗn hợp (Ví tạm ứng) tạo 2 dòng CÙNG `paidAt` (cùng 1 lệnh
  // `createMany`), cần thứ tự ổn định (dòng WALLET trước, dòng còn lại sau) để hiển thị nhất quán.
  payments: { where: { deletedAt: null }, orderBy: [{ paidAt: 'desc' as const }, { createdAt: 'asc' as const }] },
} satisfies Prisma.InvoiceInclude;

/** Chỉ đủ field tính `dueAmount` (chiết khấu "Từng dịch vụ") cho danh sách/tổng kết ngày — không
 * cần đủ `InvoiceLine` như `findByEncounterId()` (tránh tải dư dữ liệu cho N phiếu/ngày). */
const LINE_DISCOUNT_INCLUDE = {
  lines: { where: { deletedAt: null }, select: { lineTotal: true, discountType: true, discountValue: true } },
} satisfies Prisma.InvoiceInclude;

/** Kho Thuốc GĐ3 (#163) — dòng hoá đơn đầy đủ + `issueNo` của Phiếu xuất kho nguồn (chỉ có dữ liệu
 * khi dòng đó xuất phát từ Phiếu xuất, `sourceStockIssueLineId != null`). Dùng chung cho
 * `findByEncounterId()`/`findByIdWithLines()` — cả 2 nơi web cần nhóm 2 phần "Dịch vụ khám"/"Tiền
 * thuốc" trên CÙNG 1 hoá đơn (điểm 10, #163). */
const LINE_WITH_ISSUE_INCLUDE = {
  lines: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' as const },
    include: {
      sourceStockIssueLine: { select: { issue: { select: { issueNo: true } }, drug: { select: { controlType: true } } } },
      sourceOrderItem: { select: { order: { select: { orderNo: true } } } },
      sourceOrderPackage: { select: { order: { select: { orderNo: true } } } },
      sourceVaccinePack: { select: { id: true, packNo: true, name: true } },
      sourceVaccinePackChange: { select: { id: true, fromUnitPrice: true, toUnitPrice: true, pack: { select: { id: true, packNo: true, name: true } } } },
      sourceVaccinationOrderItem: { select: { status: true, notGivenReason: true, order: { select: { orderNo: true } } } },
      sourceMaternityPack: { select: { id: true, packNo: true, name: true, items: { where: { deletedAt: null }, select: { quantity: true } } } },
      sourceMaternityPackChange: { select: { id: true, summary: true, pack: { select: { id: true, packNo: true, name: true } } } },
    },
  },
} satisfies Prisma.InvoiceInclude;

/** Tóm tắt hoá đơn cho khối tham chiếu chéo (hoá đơn khác của cùng lượt khám / cùng gói tiêm). */
const OTHER_INVOICE_SELECT = {
  id: true,
  invoiceNo: true,
  invoiceType: true,
  status: true,
  totalAmount: true,
  discountType: true,
  discountValue: true,
  lines: { where: { deletedAt: null }, select: { lineTotal: true, discountType: true, discountValue: true, sourceVaccinePackChangeId: true, sourceMaternityPackChangeId: true } },
} satisfies Prisma.InvoiceSelect;

type OtherInvoiceSelected = Prisma.InvoiceGetPayload<{ select: typeof OTHER_INVOICE_SELECT }>;
const toOtherInvoiceRow = (row: OtherInvoiceSelected): OtherInvoiceRow => ({ ...row, packTopUp: row.lines.some((l) => l.sourceVaccinePackChangeId !== null || l.sourceMaternityPackChangeId !== null) });

/** Hoá đơn còn hiệu lực của MỘT gói thai sản: phiếu gói + các phiếu thu thêm khi đổi (#369). */
const maternityInvoicesWhere = (tenantId: string, packId: string): Prisma.InvoiceWhereInput => ({
  tenantId,
  deletedAt: null,
  invoiceType: 'MATERNITY_PACK',
  lines: { some: { deletedAt: null, OR: [{ sourceMaternityPackId: packId }, { sourceMaternityPackChange: { packId } }] } },
});

/** Hoá đơn còn hiệu lực của MỘT gói tiêm: phiếu gói (dòng nguồn gói) + các phiếu thu thêm đổi sản phẩm (dòng nguồn lần đổi của gói). */
const packInvoicesWhere = (tenantId: string, packId: string): Prisma.InvoiceWhereInput => ({
  tenantId,
  deletedAt: null,
  invoiceType: 'VACCINE_PACK',
  lines: { some: { deletedAt: null, OR: [{ sourceVaccinePackId: packId }, { sourceVaccinePackChange: { packId } }] } },
});

/** Hoàn MỘT PHẦN (#203) — lịch sử các lần hoàn + dòng của từng lần, dùng cho DTO chi tiết/in gộp. */
const REFUND_HISTORY_INCLUDE = {
  refunds: {
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' as const },
    include: {
      lines: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' as const }, include: { invoiceLine: { select: { examTypeName: true } } } },
    },
  },
} satisfies Prisma.InvoiceInclude;

/** Bối cảnh lượt khám (trống với hoá đơn "Gói tiêm") + bệnh nhân của CHÍNH hoá đơn — dùng chung cho chi tiết 1 phiếu thu lẫn in gộp. */
const ENCOUNTER_CONTEXT_INCLUDE = {
  encounter: {
    select: {
      id: true,
      encounterNo: true,
      checkedInAt: true,
      departmentId: true,
      status: true,
      version: true,
      department: { select: { name: true } },
      maternityPackUsages: {
        where: { deletedAt: null, releasedAt: null },
        orderBy: [{ createdAt: 'asc' as const }, { id: 'asc' as const }],
        select: { listPrice: true, sourceServiceItemId: true, sourceOrderItemId: true, item: { select: { name: true } }, pack: { select: { packNo: true } } },
      },
    },
  },
  patient: { select: { id: true, patientCode: true, fullName: true } },
} satisfies Prisma.InvoiceInclude;

function toPaymentSides(payments: Payment[]): PaymentSides {
  const paymentRows = payments.filter((p) => p.type === 'PAYMENT');
  const refund = payments.find((p) => p.type === 'REFUND') ?? null;
  const refundedTotal = payments.filter((p) => p.type === 'REFUND').reduce((sum, p) => sum + p.amount, 0n);
  return {
    activePayment: paymentRows[0] ? { method: paymentRows[0].method, paidAt: paymentRows[0].paidAt, createdBy: paymentRows[0].createdBy } : null,
    activePayments: paymentRows.map((p) => ({ id: p.id, method: p.method, amount: p.amount, paidAt: p.paidAt, cashAccountId: p.cashAccountId })),
    refundPayment: refund ? { paidAt: refund.paidAt, reason: refund.reason } : null,
    refundedTotal,
    refundRows: payments.filter((p) => p.type === 'REFUND').map((p) => ({ method: p.method, amount: p.amount })),
  };
}

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `invoice`/`invoice_line` (Thu ngân cơ bản, Sprint 5/6,
 * BIL-01→04) — module `billing` sở hữu. Export qua `BillingModule` để `ReceptionModule` dùng
 * chung trong CÙNG transaction check-in/tiếp nhận trực tiếp (đúng "chia sẻ Repository giữa module
 * trong 1 transaction", `docs/DECISIONS.md` #042).
 */
@Injectable()
export class InvoiceRepository {
  constructor(private readonly businessCodeService: BusinessCodeService) {}

  /**
   * Tạo phiếu thu (BIL-01) từ danh sách `encounter_service_item` VỪA tạo trong CÙNG transaction —
   * chỉ tính dòng có giá (`docs/DECISIONS.md` #080, xem `computeInvoiceFromServiceItems`). Trả
   * `null` (KHÔNG tạo gì) nếu không có dòng nào có giá — không có gì để thu, không cần phiếu thu.
   */
  async createFromServiceItems(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    encounterId: string,
    serviceItems: EncounterServiceItem[],
  ): Promise<Invoice | null> {
    const items: ServiceItemForInvoice[] = serviceItems.map((item) => ({
      id: item.id,
      examTypeCode: item.examTypeCode,
      examTypeName: item.examTypeName,
      priceTypeCode: item.priceTypeCode,
      unitCode: item.unitCode,
      unitPrice: item.examTypePrice !== null ? Number(item.examTypePrice) : null,
      quantity: item.quantity,
    }));
    const computed = computeInvoiceFromServiceItems(items);
    if (computed.totalAmount === 0) {
      return null;
    }

    const invoiceNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'INVOICE', new Date());

    // 2 lệnh riêng (không nested `create`) — cùng khuôn `EncounterServiceItemRepository.createMany()`:
    // nested write qua quan hệ composite FK (tenant_id, x_id) không nhận field scalar `tenantId`
    // tường minh trong input "checked" mà Prisma sinh cho nested create, chỉ createMany top-level
    // (Unchecked input) mới nhận đủ.
    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        encounterId,
        ...(await this.ownerOfEncounter(tx, tenantId, encounterId)),
        invoiceNo,
        totalAmount: BigInt(computed.totalAmount),
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    await tx.invoiceLine.createMany({
      data: computed.lines.map((line) => ({
        tenantId,
        invoiceId: invoice.id,
        sourceServiceItemId: line.sourceServiceItemId,
        examTypeCode: line.examTypeCode,
        examTypeName: line.examTypeName,
        priceTypeCode: line.priceTypeCode,
        unitCode: line.unitCode,
        unitPrice: BigInt(line.unitPrice),
        quantity: line.quantity,
        lineTotal: BigInt(line.lineTotal),
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
    return invoice;
  }

  /** Hoá đơn DỊCH VỤ KHÁM của lượt khám — lọc tường minh `invoiceType='SERVICE'` (Kho Thuốc GĐ3,
   * #163: nay `encounterId` có thể ứng nhiều hoá đơn khi có thêm hoá đơn `DRUG` riêng). Đây vẫn là
   * hoá đơn MẶC ĐỊNH mà `GET /billing/invoices/:encounterId` trả về khi không truyền `invoiceId` —
   * đúng hành vi cũ, không phá vỡ mọi nơi gọi hiện có. */
  findByEncounterId(tx: Prisma.TransactionClient, tenantId: string, branchId: string, encounterId: string): Promise<InvoiceWithLines | null> {
    return tx.invoice
      .findFirst({
        where: { tenantId, encounterId, invoiceType: 'SERVICE', deletedAt: null, branchId },
        include: { ...LINE_WITH_ISSUE_INCLUDE, ...ENCOUNTER_CONTEXT_INCLUDE, ...ACTIVE_PAYMENT_INCLUDE, ...REFUND_HISTORY_INCLUDE },
      })
      .then((row) => (row ? { ...row, ...toPaymentSides(row.payments) } : null));
  }

  /** Bản chụp thẻ BHYT trên lượt khám (S2-04, #243) — chỉ lượt khám của chi nhánh `branchId`; `undefined` = không có/không thuộc chi nhánh. */
  async findInsuranceSnapshot(tx: Prisma.TransactionClient, tenantId: string, branchId: string, encounterId: string): Promise<Prisma.JsonValue | undefined> {
    const row = await tx.encounter.findFirst({ where: { tenantId, id: encounterId, branchId, deletedAt: null }, select: { insuranceSnapshot: true } });
    return row?.insuranceSnapshot;
  }

  /** Lượt khám có thuộc chi nhánh `branchId` không (Đợt 2 chi nhánh, #233) — phân biệt "lượt khám của chi nhánh này chưa có phiếu" với "lượt khám chi nhánh khác". */
  async encounterInBranch(tx: Prisma.TransactionClient, tenantId: string, branchId: string, encounterId: string): Promise<boolean> {
    return (await tx.encounter.count({ where: { tenantId, id: encounterId, branchId } })) > 0;
  }

  /** Kho Thuốc GĐ3 (#163, mở rộng #165) — hoá đơn CỤ THỂ theo `id`, bất kể loại (SERVICE/DRUG) —
   * dùng khi web truyền `?invoiceId=` (xem hoá đơn thuốc riêng, hoặc đúng ý bấm từ "Danh sách Thu
   * ngân"). Không lọc `invoiceType` — service tự kiểm `encounterId` khớp trước khi trả về. */
  /**
   * Khoá theo hoá đơn trong transaction hiện tại (tự nhả khi commit/rollback): các request hoàn tiền cùng một hoá đơn xếp hàng nối đuôi thay vì chạy chồng nhau. Cần thiết vì Prisma đọc hoá
   * đơn và danh sách phiếu hoàn bằng NHIỀU câu lệnh riêng — request đến sau có thể thấy phiên bản cũ của hoá đơn nhưng đã thấy phiếu hoàn của request trước, dẫn tới lúc báo vượt số lượng
   * lúc báo lệch phiên bản. Sau khi được khoá, request đọc lại trọn vẹn trạng thái đã commit và bị từ chối nhất quán bằng lệch phiên bản.
   */
  async lockForRefund(tx: Prisma.TransactionClient, tenantId: string, invoiceId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:invoice-refund:${invoiceId}`}, 0))`;
  }

  findByIdWithLines(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string): Promise<InvoiceWithLines | null> {
    return tx.invoice
      .findFirst({
        where: { tenantId, id, deletedAt: null, branchId },
        include: { ...LINE_WITH_ISSUE_INCLUDE, ...ENCOUNTER_CONTEXT_INCLUDE, ...ACTIVE_PAYMENT_INCLUDE, ...REFUND_HISTORY_INCLUDE },
      })
      .then((row) => (row ? { ...row, ...toPaymentSides(row.payments) } : null));
  }

  /** Phiếu thu tổng hợp — MỌI hoá đơn chưa huỷ của lượt khám, đủ dòng/thanh toán/bối cảnh để in.
   * `CANCELLED` bị loại (chứng từ đã vô hiệu không đưa cho khách). SERVICE luôn đứng trước rồi tới
   * các hoá đơn DRUG theo thứ tự tạo — sắp ở JS (không tin thứ tự enum Postgres cho `invoiceType`). */
  async findAllForCombinedPrint(tx: Prisma.TransactionClient, tenantId: string, branchId: string, encounterId: string): Promise<InvoiceWithLines[]> {
    const rows = await tx.invoice.findMany({
      where: { tenantId, encounterId, deletedAt: null, status: { not: 'CANCELLED' }, branchId },
      include: { ...LINE_WITH_ISSUE_INCLUDE, ...ENCOUNTER_CONTEXT_INCLUDE, ...ACTIVE_PAYMENT_INCLUDE, ...REFUND_HISTORY_INCLUDE },
      orderBy: { createdAt: 'asc' },
    });
    const withSides = rows.map((row) => ({ ...row, ...toPaymentSides(row.payments) }));
    return [...withSides.filter((r) => r.invoiceType === 'SERVICE'), ...withSides.filter((r) => r.invoiceType !== 'SERVICE')];
  }

  /** Kho Thuốc GĐ3 (#165) — tóm tắt mọi hoá đơn KHÁC của CÙNG lượt khám (không phải `excludeId`) —
   * khối tham chiếu chéo khi 1 lượt khám có >1 hoá đơn (hoá đơn khám đã đóng + hoá đơn thuốc riêng). */
  async findOtherInvoicesSummary(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, excludeId?: string): Promise<OtherInvoiceRow[]> {
    const rows = await tx.invoice.findMany({
      where: { tenantId, encounterId, ...(excludeId ? { id: { not: excludeId } } : {}), deletedAt: null },
      select: OTHER_INVOICE_SELECT,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toOtherInvoiceRow);
  }

  /** Hoá đơn KHÁC của cùng gói tiêm (#341 mục 5c): phiếu gói ↔ các phiếu thu thêm đổi sản phẩm — khối tham chiếu chéo ở màn Thu ngân. */
  async findOtherPackInvoicesSummary(tx: Prisma.TransactionClient, tenantId: string, branchId: string, packId: string, excludeId: string): Promise<OtherInvoiceRow[]> {
    const rows = await tx.invoice.findMany({
      where: { branchId, id: { not: excludeId }, OR: [packInvoicesWhere(tenantId, packId), maternityInvoicesWhere(tenantId, packId)] },
      select: OTHER_INVOICE_SELECT,
      orderBy: { createdAt: 'asc' },
    });
    return rows.map(toOtherInvoiceRow);
  }

  /** Phiếu thu thêm đổi sản phẩm của một gói (#341 mục 5c) — hoàn cả gói hoàn/huỷ các phiếu này trong cùng thao tác. */
  listPackTopUpInvoiceIds(tx: Prisma.TransactionClient, tenantId: string, packId: string): Promise<{ id: string; status: Invoice['status'] }[]> {
    return tx.invoice.findMany({
      where: { tenantId, deletedAt: null, invoiceType: 'VACCINE_PACK', lines: { some: { deletedAt: null, sourceVaccinePackChange: { packId } } } },
      select: { id: true, status: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** Kho Thuốc GĐ3 (#163) — hoá đơn `DRUG` `UNPAID` GẦN NHẤT của lượt khám (khách quay lại lấy nốt
   * thuốc trong đơn, hoá đơn thuốc trước đó chưa thu thì cộng tiếp vào đó thay vì tạo mới). */
  findOpenDrugInvoiceForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<Invoice | null> {
    return tx.invoice.findFirst({
      where: { tenantId, encounterId, invoiceType: 'DRUG', status: 'UNPAID', deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Kho Thuốc GĐ3 (#163) — hoá đơn `id` bất kỳ (SERVICE hoặc DRUG), dùng cho `StockIssueService`
   * đọc lại `totalAmount`/`version` hiện tại trước khi cộng dòng hoặc huỷ phiếu xuất. */
  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<Invoice | null> {
    return tx.invoice.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  /** Kho Thuốc GĐ3 (#163) — hoá đơn ĐANG CHỨA (ít nhất 1 trong) các dòng của một phiếu xuất, dùng
   * lúc huỷ phiếu xuất để biết hoá đơn liên quan còn `UNPAID` hay đã thu (chặn huỷ nếu đã thu). Mọi
   * dòng của CÙNG 1 phiếu xuất luôn nằm trên ĐÚNG 1 hoá đơn (append cùng lúc trong `create()`), nên
   * `findFirst` là đủ, không cần gộp nhiều hoá đơn. */
  async findByStockIssueLineIds(tx: Prisma.TransactionClient, tenantId: string, stockIssueLineIds: string[]): Promise<Invoice | null> {
    if (stockIssueLineIds.length === 0) return null;
    const line = await tx.invoiceLine.findFirst({
      where: { tenantId, sourceStockIssueLineId: { in: stockIssueLineIds }, deletedAt: null },
      include: { invoice: true },
    });
    return line?.invoice ?? null;
  }

  /** Kho Thuốc GĐ3 (#163) — tạo hoá đơn `DRUG` mới (mirror `createFromServiceItems`, nhưng KHÔNG
   * cần `computeInvoiceFromServiceItems` — dòng đã tính sẵn ở `StockIssueService`). */
  createDrugInvoice(tx: Prisma.TransactionClient, tenantId: string, actorId: string, encounterId: string, lines: InvoiceLineToCreate[]): Promise<Invoice> {
    return this.createInvoiceWithLines(tx, tenantId, actorId, encounterId, 'DRUG', lines);
  }

  /** Cận lâm sàng GĐ3 (#212) — tạo hoá đơn `DRUG`/`PARACLINICAL` mới (không phải SERVICE: hoá đơn SERVICE chỉ tạo lúc tiếp nhận). */
  async createInvoiceWithLines(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    encounterId: string,
    invoiceType: 'DRUG' | 'PARACLINICAL' | 'VACCINATION',
    lines: InvoiceLineToCreate[],
  ): Promise<Invoice> {
    const totalAmount = lines.reduce((sum, l) => sum + l.lineTotal, 0n);
    const invoiceNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'INVOICE', new Date());
    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        encounterId,
        ...(await this.ownerOfEncounter(tx, tenantId, encounterId)),
        invoiceNo,
        invoiceType,
        totalAmount,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    await tx.invoiceLine.createMany({ data: lines.map((line) => this.toLineData(tenantId, invoice.id, actorId, line)) });
    return invoice;
  }

  /**
   * Hoá đơn "Gói tiêm" (#341 lát 3b) — tạo lúc chốt gói, KHÔNG lượt khám: chi nhánh bán + bệnh nhân của gói, cả gói là MỘT dòng (đơn giá = giá gói cần thanh toán).
   * Mỗi gói chỉ một dòng hoá đơn còn hiệu lực (unique `invoice_line_source_vaccine_pack_key`).
   */
  async createVaccinePackInvoice(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    pack: { id: string; branchId: string; patientId: string; packNo: string; name: string; totalAmount: bigint },
  ): Promise<Invoice> {
    const invoiceNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'INVOICE', new Date());
    const invoice = await tx.invoice.create({
      data: {
        tenantId,
        encounterId: null,
        branchId: pack.branchId,
        patientId: pack.patientId,
        invoiceNo,
        invoiceType: 'VACCINE_PACK',
        totalAmount: pack.totalAmount,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    await tx.invoiceLine.create({
      data: {
        tenantId,
        invoiceId: invoice.id,
        sourceVaccinePackId: pack.id,
        examTypeCode: pack.packNo,
        examTypeName: pack.name,
        unitPrice: pack.totalAmount,
        quantity: 1,
        lineTotal: pack.totalAmount,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    return invoice;
  }

  /** Dòng hoá đơn còn hiệu lực của gói tiêm (một gói chỉ một dòng) kèm hoá đơn cha. */
  private findVaccinePackLine(tx: Prisma.TransactionClient, tenantId: string, packId: string) {
    return tx.invoiceLine.findFirst({ where: { tenantId, sourceVaccinePackId: packId, deletedAt: null, invoice: { deletedAt: null } }, select: { id: true, invoiceId: true } });
  }

  /**
   * Sửa gói đang "Chờ thanh toán" (#341 mục 5a): hoá đơn chờ thu theo tên + giá gói mới. Chỉ khi hoá đơn còn `UNPAID`; trả 0 nếu Thu ngân đã thu/huỷ (nơi gọi báo 409).
   * Tăng `version` để màn Thu ngân đang mở thấy phiếu đã đổi.
   */
  async updateVaccinePackInvoice(tx: Prisma.TransactionClient, tenantId: string, actorId: string, packId: string, pack: { name: string; totalAmount: bigint }): Promise<number> {
    const line = await this.findVaccinePackLine(tx, tenantId, packId);
    if (!line) return 0;
    const invoice = await tx.invoice.updateMany({
      where: { tenantId, id: line.invoiceId, invoiceType: 'VACCINE_PACK', status: 'UNPAID', deletedAt: null },
      data: { totalAmount: pack.totalAmount, updatedBy: actorId, version: { increment: 1 } },
    });
    if (invoice.count === 0) return 0;
    await tx.invoiceLine.updateMany({
      where: { tenantId, id: line.id, deletedAt: null },
      data: { examTypeName: pack.name, unitPrice: pack.totalAmount, lineTotal: pack.totalAmount, updatedBy: actorId, version: { increment: 1 } },
    });
    return invoice.count;
  }

  /** Huỷ gói "Chờ thanh toán" (#341 mục 5a): hoá đơn chờ thu → `CANCELLED`. Trả 0 nếu hoá đơn không còn `UNPAID`. */
  async cancelVaccinePackInvoice(tx: Prisma.TransactionClient, tenantId: string, actorId: string, packId: string): Promise<number> {
    const line = await this.findVaccinePackLine(tx, tenantId, packId);
    if (!line) return 0;
    const result = await tx.invoice.updateMany({
      where: { tenantId, id: line.invoiceId, invoiceType: 'VACCINE_PACK', status: 'UNPAID', deletedAt: null },
      data: { status: 'CANCELLED', updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /**
   * Phiếu "thu thêm đổi sản phẩm" của gói tiêm (#341 mục 5c) — loại `VACCINE_PACK` (không lượt khám), chi nhánh bán + bệnh nhân của gói, MỘT dòng mỗi mũi đổi
   * (đơn giá = tiền chênh). Không chiết khấu (máy chủ chặn như hoá đơn gói).
   */
  async createVaccinePackChangeInvoice(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    input: { branchId: string; patientId: string; lines: { changeId: string; code: string; name: string; amount: bigint }[] },
  ): Promise<Invoice> {
    const totalAmount = input.lines.reduce((sum, l) => sum + l.amount, 0n);
    const invoiceNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'INVOICE', new Date());
    const invoice = await tx.invoice.create({
      data: { tenantId, encounterId: null, branchId: input.branchId, patientId: input.patientId, invoiceNo, invoiceType: 'VACCINE_PACK', totalAmount, createdBy: actorId, updatedBy: actorId },
    });
    await tx.invoiceLine.createMany({
      data: input.lines.map((l) => ({
        tenantId,
        invoiceId: invoice.id,
        sourceVaccinePackChangeId: l.changeId,
        examTypeCode: l.code,
        examTypeName: l.name,
        unitPrice: l.amount,
        quantity: 1,
        lineTotal: l.amount,
        createdBy: actorId,
        updatedBy: actorId,
      })),
    });
    return invoice;
  }

  /** Phiếu thu thêm chứa lần đổi `changeId` kèm MỌI lần đổi cùng phiếu (huỷ đổi một mũi huỷ cả phiếu). */
  async findVaccinePackChangeInvoice(tx: Prisma.TransactionClient, tenantId: string, changeId: string): Promise<{ id: string; status: Invoice['status']; changeIds: string[] } | null> {
    const line = await tx.invoiceLine.findFirst({
      where: { tenantId, sourceVaccinePackChangeId: changeId, deletedAt: null, invoice: { deletedAt: null } },
      select: { invoice: { select: { id: true, status: true, lines: { where: { deletedAt: null }, select: { sourceVaccinePackChangeId: true } } } } },
    });
    if (!line) return null;
    return { id: line.invoice.id, status: line.invoice.status, changeIds: line.invoice.lines.map((l) => l.sourceVaccinePackChangeId).filter((id): id is string => id !== null) };
  }

  /** Huỷ phiếu thu thêm còn chờ thu (huỷ đổi / hoàn cả gói). Trả 0 nếu phiếu không còn `UNPAID`. */
  async cancelVaccinePackChangeInvoice(tx: Prisma.TransactionClient, tenantId: string, actorId: string, invoiceId: string): Promise<number> {
    const result = await tx.invoice.updateMany({
      where: { tenantId, id: invoiceId, invoiceType: 'VACCINE_PACK', status: 'UNPAID', deletedAt: null, lines: { some: { deletedAt: null, sourceVaccinePackChangeId: { not: null } } } },
      data: { status: 'CANCELLED', updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  // ---------- Gói thai sản (#369) ----------

  /** Hoá đơn gói (`changeId` trống) hoặc phiếu thu thêm khi đổi. KHÔNG lượt khám, một dòng, thuộc chi nhánh bán. */
  async createMaternityPackInvoice(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    input: { packId: string; changeId?: string; branchId: string; patientId: string; packNo: string; name: string; amount: bigint },
  ): Promise<Invoice> {
    const invoiceNo = await this.businessCodeService.generate(tx, tenantId, actorId, 'INVOICE', new Date());
    const invoice = await tx.invoice.create({
      data: { tenantId, encounterId: null, branchId: input.branchId, patientId: input.patientId, invoiceNo, invoiceType: 'MATERNITY_PACK', totalAmount: input.amount, createdBy: actorId, updatedBy: actorId },
    });
    await tx.invoiceLine.create({
      data: {
        tenantId,
        invoiceId: invoice.id,
        ...(input.changeId ? { sourceMaternityPackChangeId: input.changeId } : { sourceMaternityPackId: input.packId }),
        examTypeCode: input.packNo,
        examTypeName: input.name,
        unitPrice: input.amount,
        quantity: 1,
        lineTotal: input.amount,
        createdBy: actorId,
        updatedBy: actorId,
      },
    });
    return invoice;
  }

  private findMaternityLine(tx: Prisma.TransactionClient, tenantId: string, source: { packId: string } | { changeId: string }) {
    return tx.invoiceLine.findFirst({
      where: { tenantId, deletedAt: null, invoice: { deletedAt: null }, ...('packId' in source ? { sourceMaternityPackId: source.packId } : { sourceMaternityPackChangeId: source.changeId }) },
      select: { id: true, invoiceId: true },
    });
  }

  /** Sửa gói chờ thu: hoá đơn theo tên và giá mới. Trả 0 khi Thu ngân đã thu hoặc huỷ. */
  async updateMaternityPackInvoice(tx: Prisma.TransactionClient, tenantId: string, actorId: string, packId: string, pack: { name: string; amount: bigint }): Promise<number> {
    const line = await this.findMaternityLine(tx, tenantId, { packId });
    if (!line) return 0;
    const invoice = await tx.invoice.updateMany({
      where: { tenantId, id: line.invoiceId, status: 'UNPAID', deletedAt: null },
      data: { totalAmount: pack.amount, updatedBy: actorId, version: { increment: 1 } },
    });
    if (invoice.count === 0) return 0;
    await tx.invoiceLine.updateMany({
      where: { tenantId, id: line.id, deletedAt: null },
      data: { examTypeName: pack.name, unitPrice: pack.amount, lineTotal: pack.amount, updatedBy: actorId, version: { increment: 1 } },
    });
    return invoice.count;
  }

  /** Huỷ hoá đơn gói hoặc phiếu thu thêm còn chờ thu. Trả 0 nếu không còn `UNPAID`. */
  async cancelMaternityPackInvoice(tx: Prisma.TransactionClient, tenantId: string, actorId: string, source: { packId: string } | { changeId: string }): Promise<number> {
    const line = await this.findMaternityLine(tx, tenantId, source);
    if (!line) return 0;
    const result = await tx.invoice.updateMany({ where: { tenantId, id: line.invoiceId, status: 'UNPAID', deletedAt: null }, data: { status: 'CANCELLED', updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }

  /** Các hoá đơn đã thu của gói (phiếu gói trước, phiếu thu thêm sau) để hoàn lần lượt. */
  async listPaidMaternityInvoiceIds(tx: Prisma.TransactionClient, tenantId: string, branchId: string, packId: string): Promise<string[]> {
    const rows = await tx.invoice.findMany({ where: { ...maternityInvoicesWhere(tenantId, packId), branchId, status: 'PAID' }, select: { id: true }, orderBy: { createdAt: 'asc' } });
    return rows.map((r) => r.id);
  }

  /** Hoá đơn DỊCH VỤ KHÁM chưa thu của lượt khám, để gắn dòng khám chuyển sang thu lẻ (#369). */
  findOpenServiceInvoice(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<Invoice | null> {
    return tx.invoice.findFirst({ where: { tenantId, encounterId, invoiceType: 'SERVICE', status: 'UNPAID', deletedAt: null }, orderBy: { createdAt: 'desc' } });
  }

  /**
   * Gộp hồ sơ: chuyển hoá đơn KHÔNG có lượt khám (hoá đơn "Gói tiêm", #341; "Gói thai sản", #369) sang hồ sơ đích. Hoá đơn có lượt khám KHÔNG đụng ở đây —
   * tự theo lượt khám qua FK 4 cột `invoice_encounter_branch_patient_fkey` (ON UPDATE CASCADE) khi `encounter.patient_id` đổi.
   */
  async moveInvoicesWithoutEncounter(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<number> {
    const result = await tx.invoice.updateMany({
      where: { tenantId, patientId: fromPatientId, encounterId: null, deletedAt: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Chi nhánh + bệnh nhân của hoá đơn theo lượt khám (#341 lát 3b) — FK 4 cột ở DB bắt buộc khớp lượt khám. */
  private async ownerOfEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<{ branchId: string; patientId: string }> {
    return tx.encounter.findFirstOrThrow({ where: { tenantId, id: encounterId }, select: { branchId: true, patientId: true } });
  }

  private toLineData(tenantId: string, invoiceId: string, actorId: string, line: InvoiceLineToCreate): Prisma.InvoiceLineCreateManyInput {
    return {
      tenantId,
      invoiceId,
      sourceServiceItemId: line.sourceServiceItemId ?? null,
      sourceStockIssueLineId: line.sourceStockIssueLineId ?? null,
      sourceOrderItemId: line.sourceOrderItemId ?? null,
      sourceOrderPackageId: line.sourceOrderPackageId ?? null,
      sourceVaccinationOrderItemId: line.sourceVaccinationOrderItemId ?? null,
      examTypeCode: line.examTypeCode,
      examTypeName: line.examTypeName,
      unitPrice: line.unitPrice,
      quantity: line.quantity,
      lineTotal: line.lineTotal,
      createdBy: actorId,
      updatedBy: actorId,
    };
  }

  /** Cận lâm sàng GĐ3 (#212) — hoá đơn `PARACLINICAL` `UNPAID` GẦN NHẤT của lượt khám (chỉ định thêm trước khi thu thì cộng tiếp vào đó). */
  /**
   * Gắn dòng dịch vụ vào hoá đơn của lượt khám (đúng khuôn tiền thuốc, #163): hoá đơn khám đang UNPAID thì cộng vào đó; không thì hoá đơn `PARACLINICAL` UNPAID gần nhất; không có
   * nữa thì tạo mới. Thử lại 1 lần khi version lệch, vẫn kẹt thì tạo hoá đơn riêng.
   */
  async attachEncounterLines(tx: Prisma.TransactionClient, tenantId: string, branchId: string, actorId: string, encounterId: string, lines: InvoiceLineToCreate[]): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const service = await this.findByEncounterId(tx, tenantId, branchId, encounterId);
      const target = service && service.status === 'UNPAID' ? service : await this.findOpenParaclinicalInvoiceForEncounter(tx, tenantId, encounterId);
      if (!target) break;
      if ((await this.appendLines(tx, tenantId, target.id, target.version, actorId, lines)) > 0) return;
    }
    await this.createInvoiceWithLines(tx, tenantId, actorId, encounterId, 'PARACLINICAL', lines);
  }

  findOpenParaclinicalInvoiceForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<Invoice | null> {
    return tx.invoice.findFirst({
      where: { tenantId, encounterId, invoiceType: 'PARACLINICAL', status: 'UNPAID', deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** #341 lát 4a — hoá đơn `VACCINATION` `UNPAID` GẦN NHẤT của lượt khám (tiền mũi tiêm lẻ khi hoá đơn khám đã thu). */
  findOpenVaccinationInvoiceForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<Invoice | null> {
    return tx.invoice.findFirst({
      where: { tenantId, encounterId, invoiceType: 'VACCINATION', status: 'UNPAID', deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** #341 lát 4a — dòng hoá đơn (kèm hoá đơn cha) của các dòng chỉ định tiêm lẻ: biết dòng còn huỷ được không (hoá đơn còn `UNPAID`) và gỡ đúng dòng tiền. */
  findLinesByVaccinationItems(tx: Prisma.TransactionClient, tenantId: string, itemIds: readonly string[]): Promise<(InvoiceLine & { invoice: Invoice })[]> {
    if (itemIds.length === 0) return Promise.resolve([]);
    return tx.invoiceLine.findMany({
      where: { tenantId, deletedAt: null, sourceVaccinationOrderItemId: { in: [...itemIds] }, invoice: { deletedAt: null } },
      include: { invoice: true },
    });
  }

  /**
   * Cận lâm sàng GĐ3 (#212) — các dòng hoá đơn do dòng chỉ định/gói nào đó sinh ra, kèm hoá đơn cha (trạng thái, version). Dùng để biết một dòng
   * chỉ định còn gỡ/đổi được không (hoá đơn còn `UNPAID`) và để gỡ đúng dòng tiền.
   */
  findLinesByOrderSources(tx: Prisma.TransactionClient, tenantId: string, sources: { itemIds: string[]; packageIds: string[] }): Promise<(InvoiceLine & { invoice: Invoice })[]> {
    const or: Prisma.InvoiceLineWhereInput[] = [];
    if (sources.itemIds.length > 0) or.push({ sourceOrderItemId: { in: sources.itemIds } });
    if (sources.packageIds.length > 0) or.push({ sourceOrderPackageId: { in: sources.packageIds } });
    if (or.length === 0) return Promise.resolve([]);
    return tx.invoiceLine.findMany({ where: { tenantId, deletedAt: null, OR: or, invoice: { deletedAt: null } }, include: { invoice: true } });
  }

  /** Gỡ (soft) các dòng hoá đơn của dòng chỉ định/gói bị bỏ + trừ lại `totalAmount` — gọi khi hoá đơn còn `UNPAID` (Service đã kiểm). */
  async removeOrderLines(tx: Prisma.TransactionClient, tenantId: string, invoiceId: string, invoiceLineIds: string[], actorId: string, removedAmount: bigint): Promise<void> {
    if (invoiceLineIds.length === 0) return;
    await tx.invoiceLine.updateMany({
      where: { tenantId, invoiceId, id: { in: invoiceLineIds }, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'clinical_order_item_removed', updatedBy: actorId },
    });
    await tx.invoice.updateMany({
      where: { tenantId, id: invoiceId, deletedAt: null },
      data: { totalAmount: { decrement: removedAmount }, updatedBy: actorId, version: { increment: 1 } },
    });
    // Hoá đơn `PARACLINICAL` riêng mà gỡ hết dòng thì không còn gì để thu → đóng sổ (CANCELLED), không để phiếu 0 đồng treo ở Thu ngân.
    const remaining = await tx.invoiceLine.count({ where: { tenantId, invoiceId, deletedAt: null } });
    if (remaining === 0) {
      await tx.invoice.updateMany({
        where: { tenantId, id: invoiceId, invoiceType: { in: ['PARACLINICAL', 'VACCINATION'] }, status: 'UNPAID', deletedAt: null },
        data: { status: 'CANCELLED', updatedBy: actorId, version: { increment: 1 } },
      });
    }
  }

  /**
   * Kho Thuốc GĐ3 (#163) — cộng THÊM dòng vào hoá đơn ĐANG UNPAID (SERVICE đang mở hoặc DRUG đang
   * mở), cập nhật lại `totalAmount`. `WHERE version=? AND status='UNPAID'` chống race 2 phiếu xuất
   * cộng vào cùng 1 hoá đơn gần như đồng thời — trả `0` thì Service tự đọc lại/thử lại (hiếm, cùng
   * mức chấp nhận rủi ro với `StockReceiptService` GĐ2).
   */
  async appendLines(
    tx: Prisma.TransactionClient,
    tenantId: string,
    invoiceId: string,
    expectedVersion: number,
    actorId: string,
    lines: InvoiceLineToCreate[],
  ): Promise<number> {
    const additionalAmount = lines.reduce((sum, l) => sum + l.lineTotal, 0n);
    const result = await tx.invoice.updateMany({
      where: { tenantId, id: invoiceId, version: expectedVersion, status: 'UNPAID', deletedAt: null },
      data: { totalAmount: { increment: additionalAmount }, updatedBy: actorId, version: { increment: 1 } },
    });
    if (result.count === 0) {
      return 0;
    }
    await tx.invoiceLine.createMany({ data: lines.map((line) => this.toLineData(tenantId, invoiceId, actorId, line)) });
    return result.count;
  }

  /**
   * "Khách không làm dịch vụ" (docs/DECISIONS.md #280), chế độ "tính lại theo giá lẻ": đổi giá MỘT dòng gói (đã bỏ bớt dịch vụ con) và cộng chênh lệch vào `total_amount`.
   * Chỉ phiếu còn `UNPAID`. KHÔNG kiểm `version` — nơi gọi đã khoá phiếu (`lockForRefund`) và kiểm phiên bản ngay đầu giao dịch; hàm này vẫn tăng `version` để mọi
   * màn đang mở thấy phiếu đã đổi. Dòng gói luôn có `quantity = 1` nên `unit_price` = `line_total`. Trả 0 nếu dòng/phiếu không còn hợp lệ.
   */
  async repriceOrderLine(tx: Prisma.TransactionClient, tenantId: string, invoiceId: string, invoiceLineId: string, newLineTotal: bigint, actorId: string): Promise<number> {
    const line = await tx.invoiceLine.findFirst({ where: { tenantId, invoiceId, id: invoiceLineId, deletedAt: null }, select: { lineTotal: true } });
    if (!line) return 0;
    const invoice = await tx.invoice.updateMany({
      where: { tenantId, id: invoiceId, status: 'UNPAID', deletedAt: null },
      data: { totalAmount: { increment: newLineTotal - line.lineTotal }, updatedBy: actorId, version: { increment: 1 } },
    });
    if (invoice.count === 0) return 0;
    await tx.invoiceLine.updateMany({
      where: { tenantId, invoiceId, id: invoiceLineId, deletedAt: null },
      data: { unitPrice: newLineTotal, lineTotal: newLineTotal, updatedBy: actorId, version: { increment: 1 } },
    });
    return invoice.count;
  }

  /** Kho Thuốc GĐ3 (#163) — huỷ phiếu xuất: xoá (soft) ĐÚNG các dòng invoice_line do CHÍNH phiếu đó
   * sinh ra (`stockIssueLineIds` — không xoá lan sang dòng của phiếu xuất KHÁC cộng chung 1 hoá đơn
   * SERVICE, ví dụ 2 lượt phát thuốc khác nhau trong cùng ngày) + trừ lại `totalAmount`. Gọi khi đã
   * biết chắc hoá đơn còn `UNPAID` (Service đã kiểm). */
  async removeStockIssueLines(tx: Prisma.TransactionClient, tenantId: string, invoiceId: string, stockIssueLineIds: string[], actorId: string, removedAmount: bigint): Promise<void> {
    await tx.invoiceLine.updateMany({
      where: { tenantId, invoiceId, sourceStockIssueLineId: { in: stockIssueLineIds }, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'stock_issue_voided', updatedBy: actorId },
    });
    await tx.invoice.updateMany({
      where: { tenantId, id: invoiceId, deletedAt: null },
      data: { totalAmount: { decrement: removedAmount }, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  /**
   * BIL-04 — phiếu thu của một ngày (biên ngày giờ Việt Nam, `vietnamDayRange()` ở service) cho danh sách + tổng kết ngày. BA câu SQL phẳng theo chi nhánh (phiếu, dòng chiết khấu, các
   * lần thu/hoàn) rồi ghép bằng JS thay cho `findMany` + `include` lồng của Prisma: đo thật 22/10/2026 với ~1.100 phiếu/ngày — Prisma ~330 ms, các câu SQL này vài chục ms
   * (docs/DECISIONS.md #250). Không truyền danh sách id (mỗi lần gửi ~1.200 id tốn ~50 ms chi phí tham số). Công thức chiết khấu/tiền thật vẫn ở `computeDue()` của `@nexamed/core`
   * — chỗ này chỉ nạp dữ liệu, KHÔNG tính tiền.
   *
   * Phiếu "của ngày": hoá đơn có lượt khám theo giờ tiếp nhận (`checked_in_at`). Hoá đơn "Gói tiêm" (không lượt khám, #341 lát 3b, chủ dự án chốt 14/12/2026): chưa thu thì
   * hiện ở MỌI ngày kể từ ngày chốt gói cho tới khi thu/huỷ; đã thu/đã hoàn theo ngày thu; đã huỷ theo ngày chốt.
   */
  async listForDay(tx: Prisma.TransactionClient, tenantId: string, branchId: string, dayStart: Date, dayEnd: Date): Promise<BillingListRow[]> {
    const branchScope = Prisma.sql`i.tenant_id = ${tenantId}::uuid AND i.deleted_at IS NULL AND i.branch_id = ${branchId}::uuid`;
    const dayInvoices = Prisma.sql`
      SELECT i.id
        FROM invoice i
        JOIN encounter e ON e.tenant_id = i.tenant_id AND e.id = i.encounter_id
       WHERE ${branchScope} AND e.checked_in_at >= ${dayStart} AND e.checked_in_at < ${dayEnd}
      UNION ALL
      SELECT i.id
        FROM invoice i
       WHERE ${branchScope} AND i.invoice_type IN ('VACCINE_PACK', 'MATERNITY_PACK')
         AND (
           (i.status = 'UNPAID' AND i.created_at < ${dayEnd})
           OR (i.status = 'CANCELLED' AND i.created_at >= ${dayStart} AND i.created_at < ${dayEnd})
           OR (i.status IN ('PAID', 'REFUNDED') AND EXISTS (
             SELECT 1 FROM payment pp
              WHERE pp.tenant_id = i.tenant_id AND pp.invoice_id = i.id AND pp.type = 'PAYMENT' AND pp.deleted_at IS NULL
                AND pp.paid_at >= ${dayStart} AND pp.paid_at < ${dayEnd}
           ))
         )
    `;
    const [invoices, lines, payments] = await Promise.all([
      tx.$queryRaw<
        Array<{
          id: string;
          invoice_no: string;
          invoice_type: Invoice['invoiceType'];
          status: Invoice['status'];
          total_amount: bigint;
          discount_type: Invoice['discountType'];
          discount_value: bigint | null;
          printed_at: Date | null;
          created_at: Date;
          encounter_id: string | null;
          encounter_no: string | null;
          checked_in_at: Date | null;
          department_id: string | null;
          encounter_status: EncounterContext['status'] | null;
          encounter_version: number | null;
          department_name: string | null;
          patient_id: string;
          patient_code: string;
          full_name: string;
          vaccine_pack_no: string | null;
          maternity_pack_no: string | null;
          pack_top_up: boolean;
          vaccination_refund_pending: boolean;
        }>
      >`
        WITH day_invoice AS (${dayInvoices})
        SELECT i.id, i.invoice_no, i.invoice_type, i.status, i.total_amount, i.discount_type, i.discount_value, i.printed_at, i.created_at,
               e.id AS encounter_id, e.encounter_no, e.checked_in_at, e.department_id, e.status AS encounter_status, e.version AS encounter_version,
               d.name AS department_name, p.id AS patient_id, p.patient_code, p.full_name,
               CASE WHEN i.invoice_type = 'VACCINE_PACK' THEN (
                 SELECT vp.pack_no
                   FROM invoice_line l
                   LEFT JOIN vaccine_pack_change c ON c.tenant_id = l.tenant_id AND c.id = l.source_vaccine_pack_change_id
                   JOIN vaccine_pack vp ON vp.tenant_id = l.tenant_id AND vp.id = COALESCE(l.source_vaccine_pack_id, c.pack_id)
                  WHERE l.tenant_id = i.tenant_id AND l.invoice_id = i.id AND l.deleted_at IS NULL
                  LIMIT 1
               ) END AS vaccine_pack_no,
               CASE WHEN i.invoice_type = 'MATERNITY_PACK' THEN (
                 SELECT mp.pack_no
                   FROM invoice_line l
                   LEFT JOIN maternity_pack_change c ON c.tenant_id = l.tenant_id AND c.id = l.source_maternity_pack_change_id
                   JOIN maternity_pack mp ON mp.tenant_id = l.tenant_id AND mp.id = COALESCE(l.source_maternity_pack_id, c.pack_id)
                  WHERE l.tenant_id = i.tenant_id AND l.invoice_id = i.id AND l.deleted_at IS NULL
                  LIMIT 1
               ) END AS maternity_pack_no,
               EXISTS (
                 SELECT 1 FROM invoice_line l
                  WHERE l.tenant_id = i.tenant_id AND l.invoice_id = i.id AND l.deleted_at IS NULL
                    AND (l.source_vaccine_pack_change_id IS NOT NULL OR l.source_maternity_pack_change_id IS NOT NULL)
               ) AS pack_top_up,
               -- #341 lát 4d: phiếu đã thu còn dòng tiêm lẻ "Không tiêm" chưa có dòng hoàn nào (mỗi dòng tiêm lẻ hoàn trọn một lần).
               (i.status = 'PAID' AND EXISTS (
                 SELECT 1 FROM invoice_line l
                   JOIN vaccination_order_item oi ON oi.tenant_id = l.tenant_id AND oi.id = l.source_vaccination_order_item_id
                  WHERE l.tenant_id = i.tenant_id AND l.invoice_id = i.id AND l.deleted_at IS NULL AND l.line_total > 0
                    AND oi.status = 'NOT_GIVEN' AND oi.deleted_at IS NULL
                    AND NOT EXISTS (
                      SELECT 1 FROM invoice_refund_line rl
                       WHERE rl.tenant_id = l.tenant_id AND rl.invoice_line_id = l.id AND rl.deleted_at IS NULL
                    )
               )) AS vaccination_refund_pending
          FROM day_invoice di
          JOIN invoice i ON i.tenant_id = ${tenantId}::uuid AND i.id = di.id
          LEFT JOIN encounter e ON e.tenant_id = i.tenant_id AND e.id = i.encounter_id
          LEFT JOIN department d ON d.tenant_id = e.tenant_id AND d.id = e.department_id
          JOIN patient p ON p.tenant_id = i.tenant_id AND p.id = i.patient_id
         ORDER BY COALESCE(e.checked_in_at, i.created_at) ASC, i.created_at ASC, i.id ASC
      `,
      tx.$queryRaw<Array<{ invoice_id: string; line_total: bigint; discount_type: Invoice['discountType']; discount_value: bigint | null }>>`
        WITH day_invoice AS (${dayInvoices})
        SELECT l.invoice_id, l.line_total, l.discount_type, l.discount_value
          FROM invoice_line l
          JOIN day_invoice di ON di.id = l.invoice_id
         WHERE l.tenant_id = ${tenantId}::uuid AND l.deleted_at IS NULL
      `,
      tx.$queryRaw<
        Array<{ id: string; invoice_id: string; type: Payment['type']; method: Payment['method']; amount: bigint; paid_at: Date; cash_account_id: string | null; reason: string | null }>
      >`
        WITH day_invoice AS (${dayInvoices})
        SELECT pay.id, pay.invoice_id, pay.type, pay.method, pay.amount, pay.paid_at, pay.cash_account_id, pay.reason
          FROM payment pay
          JOIN day_invoice di ON di.id = pay.invoice_id
         WHERE pay.tenant_id = ${tenantId}::uuid AND pay.deleted_at IS NULL
         ORDER BY pay.paid_at DESC, pay.created_at ASC
      `,
    ]);

    const linesByInvoice = new Map<string, LineDiscountFields[]>();
    for (const l of lines) {
      const list = linesByInvoice.get(l.invoice_id) ?? [];
      list.push({ lineTotal: l.line_total, discountType: l.discount_type, discountValue: l.discount_value });
      linesByInvoice.set(l.invoice_id, list);
    }
    const paymentsByInvoice = new Map<string, Payment[]>();
    for (const pay of payments) {
      const list = paymentsByInvoice.get(pay.invoice_id) ?? [];
      // `toPaymentSides` chỉ đọc các trường dưới đây của `Payment`.
      list.push({ id: pay.id, type: pay.type, method: pay.method, amount: pay.amount, paidAt: pay.paid_at, cashAccountId: pay.cash_account_id, reason: pay.reason } as Payment);
      paymentsByInvoice.set(pay.invoice_id, list);
    }

    return invoices.map((r) => ({
      id: r.id,
      invoiceNo: r.invoice_no,
      invoiceType: r.invoice_type,
      status: r.status,
      totalAmount: r.total_amount,
      discountType: r.discount_type,
      discountValue: r.discount_value,
      lines: linesByInvoice.get(r.id) ?? [],
      printedAt: r.printed_at,
      encounter:
        r.encounter_id !== null
          ? {
              id: r.encounter_id,
              encounterNo: r.encounter_no!,
              checkedInAt: r.checked_in_at!,
              departmentId: r.department_id!,
              status: r.encounter_status!,
              version: r.encounter_version!,
              department: { name: r.department_name! },
            }
          : null,
      patient: { id: r.patient_id, patientCode: r.patient_code, fullName: r.full_name },
      listedAt: r.checked_in_at ?? r.created_at,
      vaccinePackNo: r.vaccine_pack_no,
      maternityPackNo: r.maternity_pack_no,
      packTopUp: r.pack_top_up,
      vaccinationRefundPending: r.vaccination_refund_pending,
      ...toPaymentSides(paymentsByInvoice.get(r.id) ?? []),
    }));
  }

  /**
   * Hoá đơn của NHIỀU lượt khám (khám + thuốc + cận lâm sàng) kèm dòng chiết khấu + payment — nguồn cho tóm tắt chi phí ở tab "Lịch sử khám chữa bệnh" (#223).
   * Không lọc `status` (hoá đơn đã huỷ để tầng gọi bỏ qua theo `summarizeEncounterInvoices`).
   */
  listSummariesForEncounters(
    tx: Prisma.TransactionClient,
    tenantId: string,
    encounterIds: string[],
  ): Promise<{ encounterId: string; status: Invoice['status']; totalAmount: bigint; discountType: Invoice['discountType']; discountValue: bigint | null; lines: LineDiscountFields[]; refundedTotal: bigint }[]> {
    if (encounterIds.length === 0) return Promise.resolve([]);
    return tx.invoice
      .findMany({
        where: { tenantId, deletedAt: null, encounterId: { in: encounterIds } },
        include: { ...ACTIVE_PAYMENT_INCLUDE, ...LINE_DISCOUNT_INCLUDE },
      })
      .then((rows) =>
        rows.map((row) => ({
          // Lọc `encounterId IN (...)` ở trên nên luôn có giá trị.
          encounterId: row.encounterId!,
          status: row.status,
          totalAmount: row.totalAmount,
          discountType: row.discountType,
          discountValue: row.discountValue,
          lines: row.lines,
          refundedTotal: toPaymentSides(row.payments).refundedTotal,
        })),
      );
  }

  /** `WHERE version=? AND status='UNPAID'` — chống double-submit/race khi 2 request "Thu tiền" gần như đồng thời. */
  markPaid(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    return tx.invoice
      .updateMany({
        where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'UNPAID' },
        data: {
          status: 'PAID',
          pendingPaymentMethod: null,
          pendingCashReceivedAmount: null,
          updatedBy: actorId,
          version: { increment: 1 },
        },
      })
      .then((r) => r.count);
  }

  /** "Đánh dấu chưa thu" (huỷ nhầm) — `WHERE version=? AND status='PAID'`. */
  revertPayment(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    return tx.invoice
      .updateMany({
        where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'PAID' },
        data: { status: 'UNPAID', updatedBy: actorId, version: { increment: 1 } },
      })
      .then((r) => r.count);
  }

  /**
   * #085 — đóng phiếu thu CHƯA THU khi lượt khám bị huỷ. `WHERE status='UNPAID'` (KHÔNG kèm
   * `version`): gọi từ `EncounterService.cancelEncounter()` trong cùng transaction — actor ở đó
   * cầm version của `encounter`, không phải của `invoice`, và đã có optimistic lock trên chính
   * `encounter` rồi nên không cần khoá lần hai. Trả `count=0` là bình thường (phiếu đã PAID → chờ
   * hoàn tiền riêng, hoặc lượt khám không có phiếu thu nào), KHÔNG phải lỗi.
   *
   * Lý do huỷ KHÔNG lưu lại trên `invoice`: phiếu thu bị huỷ LUÔN vì lượt khám bị huỷ (không có
   * đường huỷ phiếu độc lập), nên `encounter.cancel_reason` đã là nguồn sự thật — thêm cột ở đây
   * chỉ nhân bản dữ liệu. Service ghi `audit_log` riêng cho vết thao tác.
   */
  cancelUnpaidForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string): Promise<number> {
    return tx.invoice
      .updateMany({
        where: { tenantId, encounterId, deletedAt: null, status: 'UNPAID' },
        data: {
          status: 'CANCELLED',
          // Dọn luôn "Lưu tạm" đang treo — phiếu đã đóng sổ thì phương thức/tiền khách đưa nhập dở
          // không còn ý nghĩa, để lại chỉ gây nhiễu khi tra cứu lại.
          pendingPaymentMethod: null,
          pendingCashReceivedAmount: null,
          updatedBy: actorId,
          version: { increment: 1 },
        },
      })
      .then((r) => r.count);
  }

  /**
   * #085 — đánh dấu đã hoàn tiền xong. `WHERE version=? AND status='PAID'` — có optimistic lock
   * thật vì đây là thao tác do người dùng chủ động bấm trên màn Thu ngân (khác
   * `cancelUnpaidForEncounter` ở trên đi kèm transaction huỷ lượt khám).
   */
  markRefunded(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    return tx.invoice
      .updateMany({
        where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'PAID' },
        data: { status: 'REFUNDED', updatedBy: actorId, version: { increment: 1 } },
      })
      .then((r) => r.count);
  }

  /** "Lưu tạm" (F8) — chỉ khi còn `UNPAID` (đã thu thì không còn gì để lưu tạm). */
  saveDraft(
    tx: Prisma.TransactionClient,
    tenantId: string,
    id: string,
    expectedVersion: number,
    actorId: string,
    pendingPaymentMethod: string | null,
    pendingCashReceivedAmount: number | null,
  ): Promise<number> {
    return tx.invoice
      .updateMany({
        where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'UNPAID' },
        data: {
          pendingPaymentMethod,
          pendingCashReceivedAmount: pendingCashReceivedAmount !== null ? BigInt(pendingCashReceivedAmount) : null,
          updatedBy: actorId,
          version: { increment: 1 },
        },
      })
      .then((r) => r.count);
  }

  /**
   * Chiết khấu (chốt qua `AskUserQuestion`) — `WHERE version=? AND status='UNPAID'` (đúng khuôn
   * `saveDraft`, chỉ sửa được khi phiếu chưa thu). 2 cách "Toàn hoá đơn"/"Từng dịch vụ" loại trừ
   * lẫn nhau — LUÔN xoá sạch phía không dùng ở cả invoice lẫn MỌI dòng, tránh dữ liệu chiết khấu cũ
   * còn sót lại từ lần áp trước theo cách khác (ví dụ đổi từ PER_LINE sang TOTAL).
   */
  async applyDiscount(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, dto: ApplyInvoiceDiscountRequest): Promise<number> {
    const invoiceDiscount =
      dto.mode === 'TOTAL' ? { discountType: dto.discountType, discountValue: BigInt(dto.discountValue) } : { discountType: null, discountValue: null };

    const count = await tx.invoice
      .updateMany({
        where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'UNPAID' },
        data: { ...invoiceDiscount, discountReason: dto.reason, updatedBy: actorId, version: { increment: 1 } },
      })
      .then((r) => r.count);
    if (count === 0) {
      return 0;
    }

    // Luôn xoá sạch chiết khấu MỌI dòng trước — mode NONE/TOTAL không dùng dòng nào; mode PER_LINE
    // xoá rồi set lại đúng những dòng client gửi (dòng không gửi hoặc discountType=null giữ null).
    await tx.invoiceLine.updateMany({
      where: { tenantId, invoiceId: id, deletedAt: null },
      data: { discountType: null, discountValue: null, updatedBy: actorId, version: { increment: 1 } },
    });

    if (dto.mode === 'PER_LINE') {
      // Phòng vệ: `discountValue` vẫn nullable ở schema kể cả khi `discountType` đã chọn (client có
      // thể gửi dòng "đang chọn kiểu nhưng chưa gõ số" — trạng thái dở dang, không phải lỗi input).
      // Coi dòng đó như KHÔNG chiết khấu (giữ `discountType: null` đã xoá sạch ở trên) thay vì
      // `BigInt(null)` — ném `TypeError` không bắt được, sập 500 (bug thật gặp lúc kiểm tay).
      for (const line of dto.lines) {
        if (line.discountType === null || line.discountValue === null) continue;
        await tx.invoiceLine.updateMany({
          where: { tenantId, invoiceId: id, id: line.lineId, deletedAt: null },
          data: { discountType: line.discountType, discountValue: BigInt(line.discountValue), updatedBy: actorId, version: { increment: 1 } },
        });
      }
    }

    return count;
  }

  /**
   * Hoàn MỘT PHẦN (#203) — hoá đơn VẪN `PAID`, chỉ khoá phiên bản: `WHERE version=? AND status='PAID'` +
   * tăng `version`. Đây là chốt chặn DUY NHẤT chống 2 người hoàn cùng dòng cùng lúc (không có CHECK
   * ở DB cho "tổng hoàn ≤ tổng thu"): người thứ hai đọc cùng `version`, `count===0` → 409.
   */
  touchForPartialRefund(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    return tx.invoice
      .updateMany({
        where: { tenantId, id, version: expectedVersion, deletedAt: null, status: 'PAID' },
        data: { updatedBy: actorId, version: { increment: 1 } },
      })
      .then((r) => r.count);
  }

  /** Idempotent — chỉ set lần đầu (`WHERE printed_at IS NULL`), cùng khuôn `PrescriptionRepository.markPrintedIfNotYet()`. */
  markPrintedIfNotYet(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<number> {
    return tx.invoice
      .updateMany({
        where: { tenantId, id, deletedAt: null, printedAt: null },
        data: { printedAt: new Date(), updatedBy: actorId, version: { increment: 1 } },
      })
      .then((r) => r.count);
  }
}
