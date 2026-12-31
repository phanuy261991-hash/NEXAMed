import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PatientInsuranceCardService } from '../patient/patient-insurance-card.service';
import {
  allocateInvoiceDueToLines,
  canRefundInvoice,
  CASHIER_SHIFT_READER_PORT,
  CLINIC_CONFIG_READER_PORT,
  computeCombinedInvoiceTotals,
  computeDailyBillingTotals,
  decodeKeysetCursor,
  computeBillingTabCounts,
  computeDiscountAmount,
  computeInvoiceDiscount,
  ConcurrentModificationError,
  DOCTOR_DIRECTORY_PORT,
  getVietnamDateString,
  InvoiceAlreadyPaidError,
  InvoiceClosedError,
  InvoiceDiscountNotAllowedError,
  InvoiceHasRefundsError,
  InvoiceNotPaidError,
  InvoiceNotRefundableError,
  isInvoiceClosed,
  matchesBillingSearch,
  matchesBillingTab,
  pageAfterCursor,
  needsRefund as computeNeedsRefund,
  REFERENCE_CATALOG_READER_PORT,
  MATERNITY_PACK_PORT,
  MaternityPackConflictError,
  VACCINE_PACK_BILLING_PORT,
  VaccinePackChangeLockedError,
  VaccinePackInvoiceDiscountError,
  vietnamDayRange,
  WalletInsufficientBalanceError,
  type MaternityPackPort,
  type VaccinePackBillingPort,
  type CashierShiftReaderPort,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
  type BillingListTab,
  type ReferenceCatalogReaderPort,
} from '@nexamed/core';
import type {
  ApplyInvoiceDiscountRequest,
  CombinedInvoicePrintResponse,
  EncounterInsurance,
  Invoice as InvoiceDto,
  ListBillingInvoicesResponse,
  MarkInvoicePaidRequest,
  PayInvoiceBatchRequest,
  PayInvoiceWithWalletRequest,
  RefundInvoiceRequest,
  RevertInvoicePaymentRequest,
  SaveInvoiceDraftRequest,
  TopUpAndPayInvoiceBatchRequest,
  TopUpAndPayInvoiceWithWalletRequest,
} from '@nexamed/shared';
import { isReturnableControlType } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { InvoiceRepository, type BillingListRow, type InvoiceWithLines, type OtherInvoiceRow } from './invoice.repository';
import { PaymentRepository } from './payment.repository';
import { CashAccountRepository } from '../cash-book/cash-account.repository';
import { PatientWalletService } from '../patient-wallet/patient-wallet.service';

/** Bối cảnh một lượt "Hoàn tiền" — lấy TRƯỚC khi mở transaction (ca thu ngân, két, danh mục phương thức). */
interface RefundContext {
  tenantId: string;
  branchId: string;
  actorId: string;
  reason: string;
  cashierShiftId: string | null;
  drawerAccountId: string | null;
  paymentMethods: PaymentMethodMeta[];
  meta: RequestMeta;
}

/** Bối cảnh một lượt thu tiền — như `RefundContext`, lấy TRƯỚC khi mở transaction. */
interface PayContext {
  tenantId: string;
  branchId: string;
  actorId: string;
  cashierShiftId: string | null;
  drawerAccountId: string | null;
  paymentMethods: PaymentMethodMeta[];
  meta: RequestMeta;
}

/** Vết audit thêm khi phiếu được thu trong một lần thu gộp. */
type BatchAuditExtra = { batchInvoiceCount?: number };

/** Luôn ghi các phiếu theo cùng một thứ tự: hai người cùng thu gộp một nhóm phiếu thì xếp hàng, không khoá chéo nhau. */
function sortForLock<T extends { invoiceId: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.invoiceId < b.invoiceId ? -1 : 1));
}

/**
 * Nguồn tính `dueAmount` (số tiền THẬT phải thu/đã thu) DUY NHẤT cho cả DTO trả về lẫn mọi thao tác
 * tiền bạc bên dưới (`markPaid`/`payWithWalletCore`/tổng kết ngày) — xem `computeInvoiceDiscount()`
 * ở `@nexamed/core`. KHÔNG đọc thẳng `row.totalAmount` làm số tiền phải thu ở bất kỳ đâu khác.
 */
function computeDue(row: { totalAmount: bigint; discountType: 'PERCENT' | 'AMOUNT' | null; discountValue: bigint | null; lines: { lineTotal: bigint; discountType: 'PERCENT' | 'AMOUNT' | null; discountValue: bigint | null }[] }) {
  return computeInvoiceDiscount({
    totalAmount: Number(row.totalAmount),
    discountType: row.discountType,
    discountValue: row.discountValue !== null ? Number(row.discountValue) : null,
    lines: row.lines.map((l) => ({
      lineTotal: Number(l.lineTotal),
      discountType: l.discountType,
      discountValue: l.discountValue !== null ? Number(l.discountValue) : null,
    })),
  });
}

/** Kho Thuốc GĐ3 (#165) — tóm tắt hoá đơn KHÁC của cùng lượt khám cho khối tham chiếu chéo. */
function toInvoiceSibling(row: OtherInvoiceRow): InvoiceDto['otherInvoices'][number] {
  return {
    invoiceId: row.id,
    invoiceNo: row.invoiceNo,
    invoiceType: row.invoiceType,
    status: row.status,
    dueAmount: computeDue(row).dueAmount,
    packTopUp: row.packTopUp,
  };
}

/** Nguồn của dòng hoá đơn — nhóm hiển thị "Dịch vụ khám"/"Tiền thuốc"/"Cận lâm sàng"/"Gói tiêm" ở InvoiceDetailPage.tsx. */
function lineSourceOf(line: InvoiceWithLines['lines'][number]): InvoiceDto['lines'][number]['lineSource'] {
  if (line.sourceServiceItemId !== null) return 'SERVICE';
  if (line.sourceStockIssueLineId !== null) return 'DRUG';
  if (line.sourceVaccinePackId !== null || line.sourceVaccinePackChangeId !== null) return 'VACCINE_PACK';
  if (line.sourceVaccinationOrderItemId !== null) return 'VACCINATION';
  if (line.sourceMaternityPackId !== null || line.sourceMaternityPackChangeId !== null) return 'MATERNITY_PACK';
  return 'PARACLINICAL';
}

/** Gói của hoá đơn "Gói tiêm" (#341 lát 3b) — phiếu gói (cả gói một dòng) hoặc phiếu thu thêm đổi sản phẩm của gói (mục 5c); `null` với mọi loại hoá đơn khác. */
function vaccinePackOf(row: InvoiceWithLines): { id: string; packNo: string; name: string } | null {
  if (row.invoiceType !== 'VACCINE_PACK') return null;
  for (const line of row.lines) {
    const pack = line.sourceVaccinePack ?? line.sourceVaccinePackChange?.pack ?? null;
    if (pack) return pack;
  }
  return null;
}

/** Các lần đổi sản phẩm của phiếu "thu thêm" (#341 mục 5c) — rỗng với mọi hoá đơn khác. */
function packChangeIdsOf(row: InvoiceWithLines): string[] {
  return row.invoiceType === 'VACCINE_PACK' ? row.lines.flatMap((l) => (l.sourceVaccinePackChangeId !== null ? [l.sourceVaccinePackChangeId] : [])) : [];
}

/** Gói của hoá đơn "Gói thai sản" (#369): phiếu gói, hoặc phiếu thu thêm khi đổi (`changeId` có giá trị). */
function maternityPackOf(row: InvoiceWithLines): { id: string; packNo: string; name: string; summary: string; changeId: string | null } | null {
  for (const line of row.lines) {
    if (line.sourceMaternityPack) {
      const { id, packNo, name, items } = line.sourceMaternityPack;
      return { id, packNo, name, summary: `${items.reduce((sum, i) => sum + i.quantity, 0)} lượt, dùng đến 6 tuần sau sinh`, changeId: null };
    }
    if (line.sourceMaternityPackChange) return { ...line.sourceMaternityPackChange.pack, summary: line.sourceMaternityPackChange.summary, changeId: line.sourceMaternityPackChange.id };
  }
  return null;
}

/** Dịch vụ đã trả bằng gói thai sản, gom theo dòng dịch vụ. Hoá đơn thuốc và tiêm chủng không liên quan nên không hiện. */
function coveredLinesOf(row: InvoiceWithLines): InvoiceDto['coveredLines'] {
  if (row.invoiceType !== 'SERVICE' && row.invoiceType !== 'PARACLINICAL') return [];
  const lines = new Map<string, InvoiceDto['coveredLines'][number]>();
  for (const usage of row.encounter?.maternityPackUsages ?? []) {
    const sourceId = (usage.sourceServiceItemId ?? usage.sourceOrderItemId)!;
    const line = lines.get(sourceId);
    const price = usage.listPrice === null ? null : Number(usage.listPrice);
    if (line) {
      line.quantity += 1;
      line.listAmount = line.listAmount === null || price === null ? null : line.listAmount + price;
    } else lines.set(sourceId, { sourceId, name: usage.item.name, quantity: 1, listAmount: price, packNo: usage.pack.packNo });
  }
  return [...lines.values()];
}

/** In gộp nhiều phiếu của một lượt khám: dòng trong gói chỉ ghi ở phiếu đầu có, không lặp lại. */
function showCoveredOnce(invoices: InvoiceDto[]): InvoiceDto[] {
  const first = invoices.find((i) => i.coveredLines.length > 0);
  return invoices.map((i) => (i === first ? i : { ...i, coveredLines: [] }));
}

export function toInvoiceResponse(row: InvoiceWithLines, otherInvoices: OtherInvoiceRow[] = [], collectedByName: string | null = null): InvoiceDto {
  const encounterCancelled = row.encounter?.status === 'CANCELLED';
  const maternityPack = maternityPackOf(row);
  const discount = computeDue(row);
  // Hoàn MỘT PHẦN (#203) — "net" của từng dòng (tổng khớp `dueAmount` từng đồng) + số lượng/tiền đã hoàn
  // cộng theo `invoiceLineId` từ các lần hoàn một phần còn hiệu lực.
  const lineNets = allocateInvoiceDueToLines({
    totalAmount: Number(row.totalAmount),
    discountType: row.discountType,
    discountValue: row.discountValue !== null ? Number(row.discountValue) : null,
    lines: row.lines.map((l) => ({
      lineTotal: Number(l.lineTotal),
      discountType: l.discountType,
      discountValue: l.discountValue !== null ? Number(l.discountValue) : null,
    })),
  });
  const refundedByLine = new Map<string, { quantity: number; amount: number }>();
  for (const refund of row.refunds) {
    for (const rl of refund.lines) {
      const prev = refundedByLine.get(rl.invoiceLineId) ?? { quantity: 0, amount: 0 };
      refundedByLine.set(rl.invoiceLineId, { quantity: prev.quantity + rl.quantity, amount: prev.amount + Number(rl.amount) });
    }
  }
  return {
    id: row.id,
    encounterId: row.encounterId,
    invoiceNo: row.invoiceNo,
    invoiceType: row.invoiceType,
    status: row.status,
    totalAmount: Number(row.totalAmount),
    discountMode: discount.mode,
    discountType: row.discountType,
    discountValue: row.discountValue !== null ? Number(row.discountValue) : null,
    discountReason: row.discountReason,
    discountAmount: discount.discountAmount,
    dueAmount: discount.dueAmount,
    encounterNo: row.encounter?.encounterNo ?? null,
    checkedInAt: row.encounter?.checkedInAt.toISOString() ?? null,
    encounterVersion: row.encounter?.version ?? null,
    patientId: row.patient.id,
    patientCode: row.patient.patientCode,
    fullName: row.patient.fullName,
    departmentName: row.encounter?.department.name ?? null,
    vaccinePack: vaccinePackOf(row),
    maternityPack: maternityPack && { id: maternityPack.id, packNo: maternityPack.packNo, name: maternityPack.name, summary: maternityPack.summary },
    coveredLines: coveredLinesOf(row),
    packTopUp: packChangeIdsOf(row).length > 0 || !!maternityPack?.changeId,
    createdAt: row.createdAt.toISOString(),
    lines: row.lines.map((line, index) => ({
      id: line.id,
      examTypeCode: line.examTypeCode,
      examTypeName: line.examTypeName,
      priceTypeCode: line.priceTypeCode,
      unitCode: line.unitCode,
      unitPrice: Number(line.unitPrice),
      quantity: line.quantity,
      lineTotal: Number(line.lineTotal),
      discountType: line.discountType,
      discountValue: line.discountValue !== null ? Number(line.discountValue) : null,
      discountAmount: computeDiscountAmount(Number(line.lineTotal), line.discountType, line.discountValue !== null ? Number(line.discountValue) : null),
      lineSource: lineSourceOf(line),
      stockIssueNo: line.sourceStockIssueLine?.issue.issueNo ?? null,
      clinicalOrderNo: line.sourceOrderItem?.order.orderNo ?? line.sourceOrderPackage?.order.orderNo ?? null,
      vaccinationOrderNo: line.sourceVaccinationOrderItem?.order.orderNo ?? null,
      vaccinationItemStatus: (line.sourceVaccinationOrderItem?.status as InvoiceDto['lines'][number]['vaccinationItemStatus']) ?? null,
      netAmount: lineNets[index] ?? 0,
      refundedQuantity: refundedByLine.get(line.id)?.quantity ?? 0,
      refundedAmount: refundedByLine.get(line.id)?.amount ?? 0,
      restockable: line.sourceStockIssueLine !== null && !isReturnableControlType(line.sourceStockIssueLine.drug.controlType),
      vaccinePackChange: line.sourceVaccinePackChange
        ? { fromUnitPrice: Number(line.sourceVaccinePackChange.fromUnitPrice), toUnitPrice: Number(line.sourceVaccinePackChange.toUnitPrice) }
        : null,
    })),
    printedAt: row.printedAt?.toISOString() ?? null,
    pendingPaymentMethod: row.pendingPaymentMethod,
    pendingCashReceivedAmount: row.pendingCashReceivedAmount !== null ? Number(row.pendingCashReceivedAmount) : null,
    paymentMethod: row.activePayment?.method ?? null,
    paidAt: row.activePayment?.paidAt.toISOString() ?? null,
    collectedByName,
    payments: row.activePayments.map((p) => ({ method: p.method, amount: Number(p.amount) })),
    // #085 — cảnh báo hoàn tiền + vết hoàn tiền, xem `needsRefund()`/`invoice-lifecycle.ts` ở `@nexamed/core`.
    encounterCancelled,
    needsRefund: computeNeedsRefund({ invoiceStatus: row.status, encounterCancelled }),
    refundedAt: row.refundPayment?.paidAt.toISOString() ?? null,
    refundReason: row.refundPayment?.reason ?? null,
    refundedAmount: Number(row.refundedTotal),
    refunds: row.refunds.map((refund) => ({
      id: refund.id,
      refundNo: refund.refundNo,
      refundedAt: refund.refundedAt.toISOString(),
      reason: refund.reason,
      totalAmount: Number(refund.totalAmount),
      lines: refund.lines.map((rl) => ({
        invoiceLineId: rl.invoiceLineId,
        itemName: rl.invoiceLine.examTypeName,
        quantity: rl.quantity,
        amount: Number(rl.amount),
        restocked: rl.restocked,
      })),
    })),
    otherInvoices: otherInvoices.map(toInvoiceSibling),
    version: row.version,
  };
}

/**
 * Điều phối use case Thu ngân cơ bản (Sprint 5/6, BIL-01→04) — phiếu thu tự động tạo lúc tiếp
 * nhận (`ReceptionService`, dùng chung `InvoiceRepository` — không đi qua service này, đúng "chia
 * sẻ Repository giữa module trong 1 transaction"). Service này chỉ phục vụ các thao tác SAU khi
 * phiếu thu đã tồn tại: xem/đánh dấu đã thu/huỷ đánh dấu/lưu tạm/in — không có `create()`.
 */
/** Một mục danh mục `PAYMENT_METHOD` (khớp `ReferenceCatalogReaderPort.listByCategory`). */
export type PaymentMethodMeta = { code: string; name: string; countsAsCash: boolean };

/**
 * Đích của một thao tác Thu ngân: hoá đơn theo LƯỢT KHÁM (`billing/invoices/:encounterId`, kèm `invoiceId` tuỳ chọn trong body như cũ) hoặc hoá đơn "Gói tiêm"
 * theo id (`billing/pack-invoices/:invoiceId`, #341 lát 3b — không có lượt khám). Đường theo lượt khám KHÔNG bao giờ trả hoá đơn gói và ngược lại.
 */
export type InvoiceTarget = { encounterId: string } | { packInvoiceId: string };

@Injectable()
export class InvoiceService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly invoiceRepository: InvoiceRepository,
    private readonly paymentRepository: PaymentRepository,
    private readonly cashAccountRepository: CashAccountRepository,
    private readonly walletService: PatientWalletService,
    @Inject(CASHIER_SHIFT_READER_PORT) private readonly cashierShiftReader: CashierShiftReaderPort,
    @Inject(REFERENCE_CATALOG_READER_PORT) private readonly referenceCatalogReader: ReferenceCatalogReaderPort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfigReader: ClinicConfigReaderPort,
    private readonly insuranceCardService: PatientInsuranceCardService,
    @Inject(VACCINE_PACK_BILLING_PORT) private readonly vaccinePackBilling: VaccinePackBillingPort,
    @Inject(MATERNITY_PACK_PORT) private readonly maternityPacks: MaternityPackPort,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly userDirectory: DoctorDirectoryPort,
  ) {}

  /** Tên người thu cho khung "Đã thu" (#346). Gọi SAU khi đóng transaction: port tự mở transaction riêng (#264). */
  private async collectorNameOf(tenantId: string, row: InvoiceWithLines): Promise<string | null> {
    const userId = row.activePayment?.createdBy;
    if (!userId) return null;
    return (await this.userDirectory.getUserFullNames(tenantId, [userId])).get(userId) ?? null;
  }

  /** Gói của PHIẾU GÓI "Gói tiêm" (#341 lát 3b; dòng nguồn là cả gói) — `null` với hoá đơn khác và với phiếu thu thêm đổi sản phẩm. Nơi gọi báo cho module tiêm chủng qua port trong CÙNG transaction. */
  private packIdOf(invoice: InvoiceWithLines): string | null {
    return invoice.invoiceType === 'VACCINE_PACK' ? (invoice.lines.find((l) => l.sourceVaccinePack !== null)?.sourceVaccinePack?.id ?? null) : null;
  }

  /** Thu đủ hoá đơn "Gói tiêm" → kích hoạt gói, ngày dự kiến tính lại từ ngày thu (giờ Việt Nam); phiếu thu thêm → các mũi áp sản phẩm mới (mục 5c). */
  private async notifyPackPaid(tx: Prisma.TransactionClient, tenantId: string, invoice: InvoiceWithLines, paidAt: Date, actorId: string): Promise<void> {
    const packId = this.packIdOf(invoice);
    if (packId) await this.vaccinePackBilling.onPaid(tx, tenantId, packId, paidAt, getVietnamDateString(paidAt), actorId);
    const changeIds = packChangeIdsOf(invoice);
    if (changeIds.length > 0) await this.vaccinePackBilling.onChangesPaid(tx, tenantId, changeIds, paidAt, actorId);
    const maternity = maternityPackOf(invoice);
    if (maternity?.changeId) await this.maternityPacks.onChangePaid(tx, tenantId, maternity.changeId, paidAt, actorId);
    else if (maternity) await this.maternityPacks.onPaid(tx, tenantId, maternity.id, paidAt, actorId);
  }

  /**
   * Thẻ BHYT đã chụp của lượt khám để IN trên phiếu thu (S2-04, #243) — web chỉ gọi khi ô tích "Số thẻ BHYT" của bản mẫu Phiếu thu bật. Công tắc "Áp dụng BHYT" tắt → `null`.
   * Lượt khám của chi nhánh khác coi như không tồn tại (404). Công tắc đọc TRƯỚC transaction (port tự mở transaction riêng).
   */
  async getInsuranceForEncounter(tenantId: string, branchId: string, encounterId: string): Promise<EncounterInsurance | null> {
    const enabled = await this.clinicConfigReader.getInsuranceEnabled(tenantId);
    if (!enabled) return null;
    const snapshot = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.invoiceRepository.findInsuranceSnapshot(tx, tenantId, branchId, encounterId));
    if (snapshot === undefined) throw new NotFoundException();
    return this.insuranceCardService.toEncounterInsurance(snapshot, enabled);
  }

  /**
   * "Thu chi tại quầy" (Sổ quỹ & Thu chi GĐ1) — quỹ nhận/xuất tiền của dòng thu/hoàn tiền khám.
   * CHỈ resolve khi hình thức thanh toán là TIỀN MẶT (`countsAsCash`) — với hình thức khác (chuyển
   * khoản/thẻ), không có tín hiệu đáng tin cậy để biết tiền vào ĐÚNG tài khoản ngân hàng nào nếu
   * tenant có nhiều tài khoản, nên để `null` (chấp nhận, xem plan).
   *
   * "Thủ quỹ riêng" (GĐ2) — nhận sẵn `drawerAccountId` đã resolve TRƯỚC transaction chính (port tự
   * mở transaction đọc riêng, không gọi port LỒNG bên trong `tx` đang mở — đúng khuôn mọi port đọc
   * khác trong dự án, xem `cashierShiftId` ở `markPaid()`/`refund()`). Có giá trị → dùng luôn (két
   * riêng của actor đang xử lý); `null` → FALLBACK về quỹ CASH mặc định như GĐ1 (tính năng tắt,
   * hoặc actor không có ca mở dùng két riêng). `null` cuối cùng nếu tenant chưa có quỹ tiền mặt mặc
   * định nào — KHÔNG chặn thu tiền.
   */
  /** Danh mục `PAYMENT_METHOD` cho `resolveCashAccountId()` — gọi TRƯỚC khi mở transaction (docs/DECISIONS.md #264). */
  async listPaymentMethods(tenantId: string): Promise<PaymentMethodMeta[]> {
    return this.referenceCatalogReader.listByCategory(tenantId, 'PAYMENT_METHOD');
  }

  async resolveCashAccountId(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    method: string,
    drawerAccountId: string | null,
    /** Danh mục `PAYMENT_METHOD` do caller lấy TRƯỚC khi mở transaction — `REFERENCE_CATALOG_READER_PORT` tự mở transaction riêng, gọi
     * từ trong transaction sẽ chiếm 2 kết nối cùng lúc và cạn bể khi nhiều người thu tiền đồng thời (docs/DECISIONS.md #264). */
    paymentMethods: PaymentMethodMeta[],
  ): Promise<string | null> {
    const isCash = paymentMethods.find((m) => m.code === method)?.countsAsCash ?? false;
    if (!isCash) {
      return null;
    }
    if (drawerAccountId) {
      return drawerAccountId;
    }
    const account = await this.cashAccountRepository.findDefault(tx, tenantId, branchId, 'CASH');
    return account?.id ?? null;
  }

  /**
   * Hoá đơn ĐÍCH của một thao tác — nguồn DUY NHẤT cho cả đọc (`getByEncounterId`) lẫn MỌI thao tác
   * ghi (thu tiền/trừ ví/lưu tạm/đánh dấu chưa thu/hoàn tiền/chiết khấu/in). `invoiceId` bỏ trống →
   * hoá đơn `SERVICE` (hành vi cũ, mọi nơi gọi trước Kho Thuốc GĐ3 không đổi); có → đúng hoá đơn đó
   * nhưng BẮT BUỘC thuộc `encounterId` (không thì `null` → 404, không lộ hoá đơn lượt khám khác).
   *
   * Trước #202 các thao tác ghi luôn tự lấy hoá đơn `SERVICE` trong khi web gửi `version` của hoá
   * đơn ĐANG XEM — hoá đơn `DRUG` riêng vì thế không thu được tiền, tệ hơn là trùng `version` thì
   * ghi nhầm sang hoá đơn khám. Mọi method ghi phải đi qua đây, kể cả lần đọc lại sau khi ghi (nếu
   * không, response trả về hoá đơn SERVICE thay vì hoá đơn vừa tác động).
   */
  private async resolveTargetInvoice(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    target: InvoiceTarget,
    invoiceId?: string,
  ): Promise<InvoiceWithLines | null> {
    // Hoá đơn "Gói tiêm" (#341 lát 3b) và "Gói thai sản" (#369): chỉ đúng hai loại này của chi nhánh đang làm; `invoiceId` trong body (nếu có) phải trùng id trên URL.
    if ('packInvoiceId' in target) {
      if (invoiceId && invoiceId !== target.packInvoiceId) return null;
      const pack = await this.invoiceRepository.findByIdWithLines(tx, tenantId, branchId, target.packInvoiceId);
      return pack?.invoiceType === 'VACCINE_PACK' || pack?.invoiceType === 'MATERNITY_PACK' ? pack : null;
    }
    if (invoiceId) {
      const specific = await this.invoiceRepository.findByIdWithLines(tx, tenantId, branchId, invoiceId);
      return specific && specific.encounterId === target.encounterId ? specific : null;
    }
    return this.invoiceRepository.findByEncounterId(tx, tenantId, branchId, target.encounterId);
  }

  /** Hoá đơn "Gói tiêm" theo id (#341 lát 3b) — chi nhánh khác / loại khác → 404 (không phân biệt "không có" với "của chi nhánh khác"). */
  async getPackInvoice(tenantId: string, branchId: string, invoiceId: string): Promise<InvoiceDto> {
    const { row, others } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const row = await this.resolveTargetInvoice(tx, tenantId, branchId, { packInvoiceId: invoiceId });
      const packId = row ? (vaccinePackOf(row) ?? maternityPackOf(row))?.id : undefined;
      // Phiếu gói ↔ phiếu thu thêm đổi sản phẩm của cùng gói (mục 5c) — khối tham chiếu chéo.
      return { row, others: row && packId ? await this.invoiceRepository.findOtherPackInvoicesSummary(tx, tenantId, branchId, packId, row.id) : [] };
    });
    if (!row) throw new NotFoundException();
    return toInvoiceResponse(row, others, await this.collectorNameOf(tenantId, row));
  }

  /** `invoiceId` tuỳ chọn (Kho Thuốc GĐ3, #165) — xem `resolveTargetInvoice()`. */
  async getByEncounterId(tenantId: string, branchId: string, encounterId: string, invoiceId?: string): Promise<InvoiceDto | null> {
    const row = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      let found = await this.resolveTargetInvoice(tx, tenantId, branchId, { encounterId }, invoiceId);
      // Dịch vụ khám nằm trong gói thai sản (#369) thì lượt khám không có hoá đơn khám: mở phiếu khác của lượt (chỉ định, thuốc).
      if (!found && !invoiceId) {
        const others = await this.invoiceRepository.findOtherInvoicesSummary(tx, tenantId, encounterId);
        const other = others.find((o) => o.status !== 'CANCELLED') ?? others[0];
        if (other) found = await this.resolveTargetInvoice(tx, tenantId, branchId, { encounterId }, other.id);
      }
      // Đợt 2 chi nhánh (#233): không có phiếu VÀ lượt khám không thuộc chi nhánh đang làm → 404 (cùng triết lý cô lập: không phân biệt "không tồn tại" với
      // "của chi nhánh khác"), để web hiện trang "Không có quyền xem nội dung này" thay vì "lượt khám này không có phiếu thu". Lượt khám CỦA chi nhánh này
      // mà chưa có phiếu (chưa chỉ định dịch vụ có đơn giá) vẫn trả null như cũ.
      if (!found && !(await this.invoiceRepository.encounterInBranch(tx, tenantId, branchId, encounterId))) throw new NotFoundException();
      return found;
    });
    if (!row) return null;
    const otherInvoices = await this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.invoiceRepository.findOtherInvoicesSummary(tx, tenantId, encounterId, row.id),
    );
    return toInvoiceResponse(row, otherInvoices, await this.collectorNameOf(tenantId, row));
  }

  async listForDay(tenantId: string, branchId: string, date?: string, paging?: { tab?: BillingListTab; q?: string; limit?: number; cursor?: string }): Promise<ListBillingInvoicesResponse> {
    const targetDate = date ?? getVietnamDateString();
    const dayRange = vietnamDayRange(targetDate);
    const rows = await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.invoiceRepository.listForDay(tx, tenantId, branchId, dayRange.startUtc, dayRange.endUtc));

    // #085 — nguồn tính duy nhất `computeDailyBillingTotals()` ở `@nexamed/core`, không cộng tay ở
    // đây nữa (giữ đúng quy ước "REFUNDED vẫn tính vào paidTotalAmount rồi trừ ra ở netTotalAmount").
    // Chiết khấu — dùng `dueAmount` (số tiền THẬT thu/hoàn), KHÔNG dùng `totalAmount` (gross) — nếu
    // không tổng kết cuối ngày sẽ sai ngay khi có phiếu chiết khấu đầu tiên.
    const totals = computeDailyBillingTotals(
      rows.map((row) => ({ status: row.status, dueAmount: computeDue(row).dueAmount, refundedAmount: Number(row.refundedTotal) })),
    );

    // Tổng kết ngày (`totals`) luôn trên TOÀN BỘ phiếu của ngày; số trên tab áp từ khoá `q`; tab + con trỏ chỉ quyết định các dòng trả về (docs/DECISIONS.md #251).
    const allItems = rows.map((row) => this.toBillingListItem(row));
    const searched = allItems.filter((i) => matchesBillingSearch(i, paging?.q));
    const tabCounts = computeBillingTabCounts(searched);
    const tabbed = searched.filter((i) => matchesBillingTab(i, paging?.tab ?? 'ALL'));
    if (paging?.limit === undefined) {
      return { items: tabbed, ...totals, tabCounts, nextCursor: null };
    }
    const cursor = paging.cursor ? decodeKeysetCursor(paging.cursor) : null;
    if (paging.cursor && !cursor) throw new BadRequestException('Con trỏ phân trang không hợp lệ.');
    // Sắp bằng CHÍNH khoá của con trỏ (`listedAt` ISO, `invoiceId`) — id UUIDv7 tăng theo thời gian nên phiếu cùng lượt khám vẫn theo thứ tự tạo.
    const ordered = [...tabbed].sort((a, b) => (a.listedAt === b.listedAt ? (a.invoiceId < b.invoiceId ? -1 : a.invoiceId > b.invoiceId ? 1 : 0) : a.listedAt < b.listedAt ? -1 : 1));
    const { page, nextCursor } = pageAfterCursor(ordered, (i) => ({ sortKey: i.listedAt, id: i.invoiceId }), { limit: paging.limit, cursor });
    return { items: page, ...totals, tabCounts, nextCursor };
  }

  private toBillingListItem(row: BillingListRow): ListBillingInvoicesResponse['items'][number] {
    const encounterCancelled = row.encounter?.status === 'CANCELLED';
    const discount = computeDue(row);
    return {
      invoiceId: row.id,
      invoiceNo: row.invoiceNo,
      invoiceType: row.invoiceType,
      encounterId: row.encounter?.id ?? null,
      encounterNo: row.encounter?.encounterNo ?? null,
      checkedInAt: row.encounter?.checkedInAt.toISOString() ?? null,
      listedAt: row.listedAt.toISOString(),
      vaccinePackNo: row.vaccinePackNo,
      maternityPackNo: row.maternityPackNo,
      packTopUp: row.packTopUp,
      patientId: row.patient.id,
      patientCode: row.patient.patientCode,
      fullName: row.patient.fullName,
      departmentId: row.encounter?.departmentId ?? null,
      departmentName: row.encounter?.department.name ?? null,
      totalAmount: Number(row.totalAmount),
      discountAmount: discount.discountAmount,
      dueAmount: discount.dueAmount,
      status: row.status,
      paymentMethod: row.activePayment?.method ?? null,
      paidAt: row.activePayment?.paidAt.toISOString() ?? null,
      needsRefund: computeNeedsRefund({ invoiceStatus: row.status, encounterCancelled }),
      vaccinationRefundPending: row.vaccinationRefundPending,
      refundedAmount: Number(row.refundedTotal),
    };
  }

  /** "Thu tiền" (BIL-03) — đánh dấu "Đã thu" + ghi nhận phương thức. */
  async markPaid(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, dto: MarkInvoicePaidRequest, meta: RequestMeta): Promise<InvoiceDto> {
    // "Đa thu ngân" (2026-09-04) — resolve TRƯỚC transaction chính (port tự mở transaction đọc
    // riêng, không lồng `runInTenantScope`, đúng khuôn mọi port đọc khác trong dự án). `null` khi
    // không có ca nào đang mở — KHÔNG chặn thu tiền, độc lập với "Yêu cầu mở ca trước khi thu tiền".
    const [cashierShiftId, drawerAccountId, paymentMethods] = await Promise.all([
      this.cashierShiftReader.getRelevantOpenShiftId(tenantId, branchId, actorId),
      this.cashierShiftReader.getCashAccountIdForActor(tenantId, branchId, actorId),
      this.referenceCatalogReader.listByCategory(tenantId, 'PAYMENT_METHOD'),
    ]);
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.markPaidCore(tx, { tenantId, branchId, actorId, cashierShiftId, drawerAccountId, paymentMethods, meta }, target, dto));
  }

  /** Lõi "Thu tiền" MỘT phiếu trong transaction có sẵn — dùng chung cho thu lẻ (`markPaid`) và thu gộp (`payBatch`). */
  private async markPaidCore(tx: Prisma.TransactionClient, ctx: PayContext, target: InvoiceTarget, dto: MarkInvoicePaidRequest, auditExtra: BatchAuditExtra = {}): Promise<InvoiceDto> {
    const { tenantId, branchId, actorId, cashierShiftId, drawerAccountId, paymentMethods, meta } = ctx;
    const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
    if (!invoice) {
      throw new NotFoundException();
    }

    const paidAt = new Date();
    const count = await this.invoiceRepository.markPaid(tx, tenantId, invoice.id, dto.version, actorId);
    if (count === 0) {
      const recheck = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      if (recheck?.status === 'PAID') {
        throw new InvoiceAlreadyPaidError();
      }
      // #085 — phiếu CANCELLED (lượt khám bị huỷ khi chưa thu) hoặc REFUNDED (đã hoàn) không còn
      // thu được nữa — khác lệch `version` thường (đó mới là ConcurrentModificationError).
      if (recheck && isInvoiceClosed(recheck.status)) {
        throw new InvoiceClosedError();
      }
      throw new ConcurrentModificationError();
    }
    // Chiết khấu — thu ĐÚNG `dueAmount` (sau chiết khấu), KHÔNG phải `invoice.totalAmount`.
    const dueAmount = BigInt(computeDue(invoice).dueAmount);
    const cashAccountId = await this.resolveCashAccountId(tx, tenantId, branchId, dto.method, drawerAccountId, paymentMethods);
    await this.paymentRepository.create(tx, tenantId, actorId, invoice.id, dto.method, dueAmount, paidAt, cashierShiftId, cashAccountId);
    await this.notifyPackPaid(tx, tenantId, invoice, paidAt, actorId);

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'invoice.paid',
      entityType: 'invoice',
      entityId: invoice.id,
      afterJson: { method: dto.method, amount: dueAmount.toString(), ...auditExtra },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    const updated = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
    return toInvoiceResponse(updated!);
  }

  /**
   * Thu GỘP nhiều phiếu chờ thu của một lượt khám (docs/DECISIONS.md #346) — mỗi phiếu đi đúng lõi thu lẻ, tất cả trong MỘT transaction nên hoặc thu hết hoặc không thu phiếu nào.
   * Trả về CÁC PHIẾU VỪA THU + tổng (cùng dạng bản in gộp) để web in ngay một tờ.
   */
  async payBatch(tenantId: string, branchId: string, actorId: string, encounterId: string, dto: PayInvoiceBatchRequest, meta: RequestMeta): Promise<CombinedInvoicePrintResponse> {
    const { ctx, mixedEnabled } = await this.resolveBatchContext(tenantId, branchId, actorId, meta);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      if (dto.method === 'WALLET') {
        await this.payBatchWithWalletCore(tx, ctx, encounterId, dto.invoices, dto.remainderPaymentMethodCode, mixedEnabled);
      } else {
        for (const item of sortForLock(dto.invoices)) {
          await this.markPaidCore(tx, ctx, { encounterId }, { ...item, method: dto.method }, { batchInvoiceCount: dto.invoices.length });
        }
      }
      return this.readBatchResult(tx, tenantId, branchId, encounterId, dto.invoices);
    });
  }

  /** Nạp thêm vào ví rồi trừ ví cho các phiếu đã chọn (docs/DECISIONS.md #346) — quyền `patient_wallet.topup`. */
  async topUpAndPayBatch(tenantId: string, branchId: string, actorId: string, encounterId: string, dto: TopUpAndPayInvoiceBatchRequest, meta: RequestMeta): Promise<CombinedInvoicePrintResponse> {
    const { ctx, mixedEnabled } = await this.resolveBatchContext(tenantId, branchId, actorId, meta);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const first = await this.resolveTargetInvoice(tx, tenantId, branchId, { encounterId }, dto.invoices[0]!.invoiceId);
      if (!first) throw new NotFoundException();
      const { cashierShiftId, drawerAccountId, paymentMethods } = ctx;
      await this.walletService.credit(tx, tenantId, branchId, actorId, first.patientId, BigInt(dto.topUpAmount), dto.topUpPaymentMethodCode, dto.cashAccountId, undefined, meta, paymentMethods, { cashierShiftId, drawerAccountId });
      await this.payBatchWithWalletCore(tx, ctx, encounterId, dto.invoices, dto.remainderPaymentMethodCode, mixedEnabled);
      return this.readBatchResult(tx, tenantId, branchId, encounterId, dto.invoices);
    });
  }

  /** Mọi port đọc TRƯỚC transaction (docs/DECISIONS.md #264, #296). */
  private async resolveBatchContext(tenantId: string, branchId: string, actorId: string, meta: RequestMeta): Promise<{ ctx: PayContext; mixedEnabled: boolean }> {
    const [cashierShiftId, drawerAccountId, paymentMethods, mixedEnabled] = await Promise.all([
      this.cashierShiftReader.getRelevantOpenShiftId(tenantId, branchId, actorId),
      this.cashierShiftReader.getCashAccountIdForActor(tenantId, branchId, actorId),
      this.referenceCatalogReader.listByCategory(tenantId, 'PAYMENT_METHOD'),
      this.clinicConfigReader.getWalletMixedPaymentEnabled(tenantId),
    ]);
    return { ctx: { tenantId, branchId, actorId, cashierShiftId, drawerAccountId, paymentMethods, meta }, mixedEnabled };
  }

  /** Trừ ví lần lượt từng phiếu; kiểm số dư trên TỔNG trước để lỗi thiếu tiền báo đúng số thiếu của cả lần thu, không phải của riêng phiếu cuối. */
  private async payBatchWithWalletCore(
    tx: Prisma.TransactionClient,
    ctx: PayContext,
    encounterId: string,
    items: PayInvoiceBatchRequest['invoices'],
    remainderPaymentMethodCode: string | undefined,
    mixedEnabled: boolean,
  ): Promise<void> {
    const { tenantId, branchId, actorId, cashierShiftId, drawerAccountId, paymentMethods, meta } = ctx;
    const ordered = sortForLock(items);
    let totalDue = 0n;
    let patientId = '';
    for (const item of ordered) {
      const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, { encounterId }, item.invoiceId);
      if (!invoice) throw new NotFoundException();
      if (invoice.status === 'PAID') throw new InvoiceAlreadyPaidError();
      if (isInvoiceClosed(invoice.status)) throw new InvoiceClosedError();
      if (invoice.version !== item.version) throw new ConcurrentModificationError();
      totalDue += BigInt(computeDue(invoice).dueAmount);
      patientId = invoice.patientId;
    }
    if (!mixedEnabled) {
      const balance = (await this.walletService.tryGetActiveWallet(tx, tenantId, patientId))?.balance ?? 0n;
      if (balance < totalDue) throw new WalletInsufficientBalanceError(Number(balance), Number(totalDue), Number(totalDue - balance));
    }
    for (const item of ordered) {
      await this.payWithWalletCore(
        tx, tenantId, branchId, actorId, { encounterId }, item.invoiceId, item.version, remainderPaymentMethodCode,
        cashierShiftId, drawerAccountId, paymentMethods, mixedEnabled, meta, { batchInvoiceCount: items.length },
      );
    }
  }

  private async readBatchResult(tx: Prisma.TransactionClient, tenantId: string, branchId: string, encounterId: string, items: PayInvoiceBatchRequest['invoices']): Promise<CombinedInvoicePrintResponse> {
    const ids = new Set(items.map((i) => i.invoiceId));
    const rows = await this.invoiceRepository.findAllForCombinedPrint(tx, tenantId, branchId, encounterId);
    const invoices = showCoveredOnce(rows.filter((r) => ids.has(r.id)).map((r) => toInvoiceResponse(r)));
    return { invoices, totals: computeCombinedInvoiceTotals(invoices) };
  }

  /**
   * Core "Trừ ví tạm ứng" (Ví tạm ứng) — dùng bởi `payWithWallet()` VÀ `topUpAndPayWithWallet()`
   * (sau khi đã nạp thêm, trong CÙNG transaction). Trừ ĐÚNG số dư hiện có (`covered`); nếu còn
   * thiếu (`remainder`) — thiếu mà tenant CHƯA bật "Cho phép thanh toán hỗn hợp" → 409
   * `WALLET_INSUFFICIENT_BALANCE` (FE hiện khối "Cần thu tối thiểu"); thiếu mà ĐÃ bật → bắt buộc
   * `remainderPaymentMethodCode`, tạo THÊM 1 dòng Payment cho phần còn lại (trả hỗn hợp, xem Bước 0
   * ở `invoice.repository.ts`/`refund()`/`revertPayment()`).
   */
  private async payWithWalletCore(
    tx: Prisma.TransactionClient,
    tenantId: string,
    branchId: string,
    actorId: string,
    target: InvoiceTarget,
    invoiceId: string | undefined,
    expectedVersion: number,
    remainderPaymentMethodCode: string | undefined,
    cashierShiftId: string | null,
    drawerAccountId: string | null,
    /** Danh mục `PAYMENT_METHOD` lấy TRƯỚC transaction (docs/DECISIONS.md #264). */
    paymentMethods: PaymentMethodMeta[],
    /** Công tắc "trả hỗn hợp" — caller lấy TRƯỚC transaction (port cấu hình tự mở transaction, docs/DECISIONS.md #296). */
    mixedEnabled: boolean,
    meta: RequestMeta,
    auditExtra: BatchAuditExtra = {},
  ): Promise<InvoiceDto> {
    const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, invoiceId);
    if (!invoice) {
      throw new NotFoundException();
    }
    if (invoice.status === 'PAID') {
      throw new InvoiceAlreadyPaidError();
    }
    if (isInvoiceClosed(invoice.status)) {
      throw new InvoiceClosedError();
    }

    const patientId = invoice.patientId;
    const wallet = await this.walletService.tryGetActiveWallet(tx, tenantId, patientId);
    const balance = wallet?.balance ?? 0n;
    // Chiết khấu — trừ ĐÚNG `dueAmount` (sau chiết khấu), KHÔNG phải `invoice.totalAmount`.
    const due = BigInt(computeDue(invoice).dueAmount);
    const covered = balance < due ? balance : due;
    const remainder = due - covered;

    if (remainder > 0n) {
      if (!mixedEnabled) {
        throw new WalletInsufficientBalanceError(Number(balance), Number(due), Number(remainder));
      }
      if (!remainderPaymentMethodCode) {
        throw new BadRequestException('Thiếu phương thức thanh toán cho phần còn lại.');
      }
    }

    const paidAt = new Date();
    const count = await this.invoiceRepository.markPaid(tx, tenantId, invoice.id, expectedVersion, actorId);
    if (count === 0) {
      const recheck = await this.resolveTargetInvoice(tx, tenantId, branchId, target, invoiceId);
      if (recheck?.status === 'PAID') {
        throw new InvoiceAlreadyPaidError();
      }
      if (recheck && isInvoiceClosed(recheck.status)) {
        throw new InvoiceClosedError();
      }
      throw new ConcurrentModificationError();
    }

    const rows: { method: string; amount: bigint; cashAccountId: string | null }[] = [];
    if (covered > 0n) {
      await this.walletService.deduct(tx, tenantId, actorId, patientId, covered, invoice.id, meta);
      rows.push({ method: 'WALLET', amount: covered, cashAccountId: null });
    }
    if (remainder > 0n) {
      const cashAccountId = await this.resolveCashAccountId(tx, tenantId, branchId, remainderPaymentMethodCode!, drawerAccountId, paymentMethods);
      rows.push({ method: remainderPaymentMethodCode!, amount: remainder, cashAccountId });
    }
    await this.paymentRepository.createMany(tx, tenantId, actorId, invoice.id, rows, paidAt, cashierShiftId);
    await this.notifyPackPaid(tx, tenantId, invoice, paidAt, actorId);

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'invoice.paid',
      entityType: 'invoice',
      entityId: invoice.id,
      afterJson: { rows: rows.map((r) => ({ method: r.method, amount: r.amount.toString() })), ...auditExtra },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    const updated = await this.resolveTargetInvoice(tx, tenantId, branchId, target, invoiceId);
    return toInvoiceResponse(updated!);
  }

  /** `POST /billing/invoices/:encounterId/pay-with-wallet` — dùng số dư ví HIỆN CÓ, không nạp thêm. */
  async payWithWallet(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, dto: PayInvoiceWithWalletRequest, meta: RequestMeta): Promise<InvoiceDto> {
    const [cashierShiftId, drawerAccountId, paymentMethods, mixedEnabled] = await Promise.all([
      this.cashierShiftReader.getRelevantOpenShiftId(tenantId, branchId, actorId),
      this.cashierShiftReader.getCashAccountIdForActor(tenantId, branchId, actorId),
      this.referenceCatalogReader.listByCategory(tenantId, 'PAYMENT_METHOD'),
      this.clinicConfigReader.getWalletMixedPaymentEnabled(tenantId),
    ]);
    return this.unitOfWork.runInTenantScope(tenantId, (tx) =>
      this.payWithWalletCore(tx, tenantId, branchId, actorId, target, dto.invoiceId, dto.version, dto.remainderPaymentMethodCode, cashierShiftId, drawerAccountId, paymentMethods, mixedEnabled, meta),
    );
  }

  /**
   * `POST /billing/invoices/:encounterId/topup-and-pay-with-wallet` — nạp thêm vào ví TRƯỚC (Luồng
   * 2 PRD: "Nạp phần thiếu"/"Nạp mức chuẩn") rồi chạy lại đúng logic `payWithWalletCore()` trong
   * CÙNG transaction. Quyền riêng `patient_wallet.topup` (có hành động nạp tiền thật).
   */
  async topUpAndPayWithWallet(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, dto: TopUpAndPayInvoiceWithWalletRequest, meta: RequestMeta): Promise<InvoiceDto> {
    const [cashierShiftId, drawerAccountId, paymentMethods, mixedEnabled] = await Promise.all([
      this.cashierShiftReader.getRelevantOpenShiftId(tenantId, branchId, actorId),
      this.cashierShiftReader.getCashAccountIdForActor(tenantId, branchId, actorId),
      this.referenceCatalogReader.listByCategory(tenantId, 'PAYMENT_METHOD'),
      this.clinicConfigReader.getWalletMixedPaymentEnabled(tenantId),
    ]);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      if (!invoice) {
        throw new NotFoundException();
      }
      const patientId = invoice.patientId;
      await this.walletService.credit(tx, tenantId, branchId, actorId, patientId, BigInt(dto.topUpAmount), dto.topUpPaymentMethodCode, dto.cashAccountId, undefined, meta, paymentMethods, { cashierShiftId, drawerAccountId });
      return this.payWithWalletCore(tx, tenantId, branchId, actorId, target, dto.invoiceId, dto.version, dto.remainderPaymentMethodCode, cashierShiftId, drawerAccountId, paymentMethods, mixedEnabled, meta);
    });
  }

  /** "Đánh dấu chưa thu" (huỷ nhầm) — lý do bắt buộc, ghi audit trước/sau. */
  async revertPayment(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, dto: RevertInvoicePaymentRequest, meta: RequestMeta): Promise<InvoiceDto> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      if (!invoice) {
        throw new NotFoundException();
      }

      // #203 — phiếu còn PAID nhưng đã có tiền hoàn một phần: tiền đã trả ra thật, không "đánh dấu chưa
      // thu" được. Phiếu đã đóng (REFUNDED/CANCELLED) KHÔNG vào đây — vẫn báo `InvoiceClosedError` như #085.
      if (invoice.status === 'PAID' && invoice.refundedTotal > 0n) {
        throw new InvoiceHasRefundsError();
      }

      const count = await this.invoiceRepository.revertPayment(tx, tenantId, invoice.id, dto.version, actorId);
      if (count === 0) {
        const recheck = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
        if (recheck?.status === 'UNPAID') {
          throw new InvoiceNotPaidError();
        }
        // #085 — REFUNDED (đã hoàn tiền thật) không "đánh dấu chưa thu" lại được: đó là sửa thao
        // tác BẤM NHẦM, không phải cách đảo ngược một khoản đã hoàn — phải xử lý qua sổ sách khác.
        if (recheck && isInvoiceClosed(recheck.status)) {
          throw new InvoiceClosedError();
        }
        throw new ConcurrentModificationError();
      }
      // Ví tạm ứng — dòng nào đã trừ ví (`method='WALLET'`) thì cộng lại TRƯỚC khi soft-delete (đảo
      // ngược đúng số tiền của TỪNG dòng, không phải toàn bộ `invoice.totalAmount` — trả hỗn hợp có
      // thể chỉ 1 trong 2 dòng là WALLET).
      for (const p of invoice.activePayments) {
        if (p.method === 'WALLET') {
          await this.walletService.creditBack(tx, tenantId, actorId, invoice.patientId, p.amount, invoice.id, 'Đánh dấu chưa thu', meta);
        }
      }
      await this.paymentRepository.voidActive(tx, tenantId, invoice.id, actorId, dto.reason);
      // Hoá đơn "Gói tiêm" thu nhầm → gói về "Chờ thanh toán" (#341 lát 3b); phiếu thu thêm thu nhầm → các mũi về sản phẩm cũ, chờ thu lại (mục 5c).
      const packId = this.packIdOf(invoice);
      if (packId) await this.vaccinePackBilling.onPaymentReverted(tx, tenantId, packId, actorId);
      const changeIds = packChangeIdsOf(invoice);
      if (changeIds.length > 0) await this.vaccinePackBilling.onChangesPaymentReverted(tx, tenantId, changeIds, actorId);
      const maternity = maternityPackOf(invoice);
      if (maternity?.changeId) await this.maternityPacks.onChangePaymentReverted(tx, tenantId, maternity.changeId, actorId);
      else if (maternity) await this.maternityPacks.onPaymentReverted(tx, tenantId, maternity.id, actorId);

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'invoice.payment_reverted',
        entityType: 'invoice',
        entityId: invoice.id,
        beforeJson: { status: 'PAID' },
        afterJson: { status: 'UNPAID', reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      return toInvoiceResponse(updated!);
    });
  }

  /**
   * #085 — "Hoàn tiền" thật cho lượt khám đã huỷ, quyền riêng `invoice.refund`. KHÁC hẳn
   * `revertPayment()` ở trên: đây là tiền đã vào két nay trả ra — tạo dòng `payment` type `REFUND`
   * ĐỐI ỨNG dòng đã thu (không xoá/sửa dòng cũ), giữ đủ vết 2 chiều để đối soát két cuối ngày.
   * Chỉ hoàn TOÀN PHẦN ở v1 — số tiền lấy đúng tổng `activePayments` đã thu (đã trừ chiết khấu nếu
   * có, xem `markPaid()`/`payWithWalletCore()`), không nhận từ client.
   */
  async refund(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, dto: RefundInvoiceRequest, meta: RequestMeta): Promise<InvoiceDto> {
    // "Đa thu ngân"/"Thủ quỹ riêng" — xem comment ở markPaid() phía trên.
    const [cashierShiftId, drawerAccountId, paymentMethods] = await Promise.all([
      this.cashierShiftReader.getRelevantOpenShiftId(tenantId, branchId, actorId),
      this.cashierShiftReader.getCashAccountIdForActor(tenantId, branchId, actorId),
      this.referenceCatalogReader.listByCategory(tenantId, 'PAYMENT_METHOD'),
    ]);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      if (!invoice) {
        throw new NotFoundException();
      }
      // Gói thai sản (#369): số hoàn phụ thuộc lượt đã dùng nên chỉ hoàn ở màn Gói thai sản.
      if (invoice.invoiceType === 'MATERNITY_PACK') throw new MaternityPackConflictError('Hoàn tiền gói thai sản ở màn Gói thai sản, nút Huỷ gói.');
      const packId = this.packIdOf(invoice);
      // Phiếu "thu thêm" khi đổi sản phẩm (mục 5c) không hoàn riêng — hoàn cả gói từ phiếu thu gói sẽ hoàn kèm.
      if (!packId && packChangeIdsOf(invoice).length > 0) {
        throw new VaccinePackChangeLockedError('TOP_UP_REFUND');
      }
      // Hoá đơn có lượt khám: chặn ĐỒNG THỜI 2 điều kiện — phiếu phải đang PAID (chưa hoàn lần nào) VÀ lượt khám phải đã thực sự bị huỷ, tránh hoàn nhầm
      // cho ca vẫn đang khám bình thường. Hoá đơn "Gói tiêm" (#341 lát 3b) không có lượt khám: hoàn được khi đã thu; module tiêm chủng tự chặn qua port
      // bên dưới nếu gói không còn hoàn được.
      const refundable = packId
        ? invoice.status === 'PAID'
        : canRefundInvoice({ invoiceStatus: invoice.status, encounterCancelled: invoice.encounter?.status === 'CANCELLED' });
      if (!refundable) {
        throw new InvoiceNotRefundableError();
      }

      const ctx: RefundContext = { tenantId, branchId, actorId, reason: dto.reason, cashierShiftId, drawerAccountId, paymentMethods, meta };
      await this.refundCore(tx, ctx, invoice, dto.version, packId ? 'Hoàn tiền gói tiêm' : 'Hoàn tiền do huỷ lượt khám');
      if (packId) {
        // Hoàn cả gói: phiếu thu thêm đã thu hoàn cùng lúc, phiếu chưa thu thì huỷ (mục 5c).
        for (const topUp of await this.invoiceRepository.listPackTopUpInvoiceIds(tx, tenantId, packId)) {
          if (topUp.status === 'PAID') {
            const row = await this.invoiceRepository.findByIdWithLines(tx, tenantId, branchId, topUp.id);
            if (!row) throw new ConcurrentModificationError();
            await this.refundCore(tx, ctx, row, row.version, 'Hoàn tiền gói tiêm');
          } else if (topUp.status === 'UNPAID') {
            await this.invoiceRepository.cancelVaccinePackChangeInvoice(tx, tenantId, actorId, topUp.id);
          }
        }
        await this.vaccinePackBilling.onRefunded(tx, tenantId, packId, actorId, dto.reason);
      }

      const updated = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      return toInvoiceResponse(updated!);
    });
  }

  /**
   * Phần lõi "Hoàn tiền" của một hoá đơn đã PAID: đánh dấu REFUNDED, tạo dòng REFUND đối ứng từng dòng đã thu, cộng lại ví,
   * ghi audit. Dùng chung cho hoá đơn chính và các phiếu thu thêm của gói tiêm hoàn kèm.
   */
  private async refundCore(tx: Prisma.TransactionClient, ctx: RefundContext, invoice: InvoiceWithLines, version: number, walletNote: string): Promise<void> {
    const { tenantId, branchId, actorId, reason, cashierShiftId, drawerAccountId, paymentMethods, meta } = ctx;
    const refundedAt = new Date();
    const count = await this.invoiceRepository.markRefunded(tx, tenantId, invoice.id, version, actorId);
    if (count === 0) {
      throw new ConcurrentModificationError();
    }
    // `activePayments` chắc chắn có ≥1 phần tử ở đây — `canRefundInvoice` đã xác nhận
    // `status='PAID'`. Thường 1 dòng; 2 dòng khi trả hỗn hợp (Ví tạm ứng) — lặp qua TỪNG dòng,
    // tạo đúng 1 dòng REFUND đối ứng mỗi dòng (cùng method/amount/cashAccountId). Tổng hoàn = tổng
    // các dòng = số tiền THẬT đã thu tại thời điểm markPaid()/payWithWalletCore() (đã trừ chiết
    // khấu nếu có — KHÔNG phải invoice.totalAmount gross). Dòng nào là `WALLET` thì CỘNG LẠI vào
    // ví đúng phần tiền của dòng đó (không phải toàn bộ).
    //
    // #203 — nếu trước đó đã hoàn MỘT PHẦN theo dòng thuốc thì CHỈ hoàn PHẦN CÒN LẠI của từng phương
    // thức (đã thu − đã hoàn), không hoàn lại số gốc (sẽ hoàn thừa).
    let refundedTotal = 0n;
    for (const p of invoice.activePayments) {
      const refundedSameMethod = invoice.refundRows.filter((r) => r.method === p.method).reduce((sum, r) => sum + r.amount, 0n);
      const paidSameMethod = invoice.activePayments.filter((x) => x.method === p.method).reduce((sum, x) => sum + x.amount, 0n);
      // Nhiều dòng cùng phương thức (hiếm): trừ phần đã hoàn dần vào từng dòng theo thứ tự.
      const paidBefore = invoice.activePayments
        .slice(0, invoice.activePayments.indexOf(p))
        .filter((x) => x.method === p.method)
        .reduce((sum, x) => sum + x.amount, 0n);
      const remainingForMethod = paidSameMethod - refundedSameMethod;
      const share = remainingForMethod - paidBefore;
      const amount = share <= 0n ? 0n : share < p.amount ? share : p.amount;
      if (amount <= 0n) {
        continue;
      }
      const cashAccountId = await this.resolveCashAccountId(tx, tenantId, branchId, p.method, drawerAccountId, paymentMethods);
      await this.paymentRepository.createRefund(tx, tenantId, actorId, invoice.id, p.method, amount, refundedAt, reason, cashierShiftId, cashAccountId);
      refundedTotal += amount;
      if (p.method === 'WALLET') {
        await this.walletService.creditBack(tx, tenantId, actorId, invoice.patientId, amount, invoice.id, walletNote, meta);
      }
    }

    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'invoice.refunded',
      entityType: 'invoice',
      entityId: invoice.id,
      beforeJson: { status: 'PAID' },
      afterJson: { status: 'REFUNDED', amount: refundedTotal.toString(), reason },
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
  }

  /** "Lưu tạm" (F8) — lễ tân đang nhập dở phương thức/tiền khách đưa, chưa "Thu tiền". */
  async saveDraft(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, dto: SaveInvoiceDraftRequest, meta: RequestMeta): Promise<InvoiceDto> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      if (!invoice) {
        throw new NotFoundException();
      }
      const count = await this.invoiceRepository.saveDraft(
        tx,
        tenantId,
        invoice.id,
        dto.version,
        actorId,
        dto.pendingPaymentMethod,
        dto.pendingCashReceivedAmount,
      );
      if (count === 0) {
        throw new ConcurrentModificationError();
      }
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'invoice.draft_saved',
        entityType: 'invoice',
        entityId: invoice.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const updated = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      return toInvoiceResponse(updated!);
    });
  }

  /**
   * Chiết khấu (chốt qua `AskUserQuestion`) — CHỈ sửa được khi phiếu còn `UNPAID` (đã "Thu tiền"
   * thì phải "Đánh dấu chưa thu" trước, tránh phải tính lại chênh lệch thu thêm/hoàn lại — ngoài
   * phạm vi "Thu ngân cơ bản" v1). `mode='NONE'` = xoá chiết khấu hiện có, cũng bắt buộc `reason`
   * (đụng tiền cần ghi vết như mọi thao tác khác). Validate "Toàn hoá đơn"/"Từng dịch vụ" loại trừ
   * lẫn nhau đã ở tầng schema (`applyInvoiceDiscountRequestSchema`, discriminated union theo
   * `mode`) — service không cần kiểm tra lại.
   */
  async applyDiscount(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, dto: ApplyInvoiceDiscountRequest, meta: RequestMeta): Promise<InvoiceDto> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      if (!invoice) {
        throw new NotFoundException();
      }
      // Giá gói tiêm (kể cả phần hạ thêm có mức trần) chốt lúc bán — không chiết khấu thêm ở Thu ngân (#341 lát 3b).
      if (invoice.invoiceType === 'VACCINE_PACK') {
        throw new VaccinePackInvoiceDiscountError();
      }
      if (invoice.invoiceType === 'MATERNITY_PACK') throw new MaternityPackConflictError('Hoá đơn gói thai sản không chỉnh chiết khấu ở Thu ngân. Muốn đổi giá, sửa gói ở màn Gói thai sản.');
      const before = computeDue(invoice);

      const count = await this.invoiceRepository.applyDiscount(tx, tenantId, invoice.id, dto.version, actorId, dto);
      if (count === 0) {
        const recheck = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
        if (recheck && recheck.status !== 'UNPAID') {
          throw new InvoiceDiscountNotAllowedError();
        }
        throw new ConcurrentModificationError();
      }

      await writeAuditLog(tx, tenantId, {
        actorId,
        action: dto.mode === 'NONE' ? 'invoice.discount_removed' : 'invoice.discount_applied',
        entityType: 'invoice',
        entityId: invoice.id,
        beforeJson: { discountMode: before.mode, discountAmount: before.discountAmount, discountReason: invoice.discountReason },
        afterJson: { mode: dto.mode, reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const updated = await this.resolveTargetInvoice(tx, tenantId, branchId, target, dto.invoiceId);
      return toInvoiceResponse(updated!);
    });
  }

  /**
   * Phiếu thu tổng hợp — in gộp MỌI phiếu thu chưa huỷ của lượt khám. Đánh dấu `printedAt` + ghi
   * audit `invoice.printed` (kèm `combined: true`) cho TỪNG phiếu có trong bản in, cùng 1
   * transaction với việc đọc dữ liệu để bản in và vết audit không thể lệch nhau. 404 khi lượt khám
   * không có phiếu thu nào còn hiệu lực.
   */
  async printCombined(tenantId: string, branchId: string, actorId: string, encounterId: string, meta: RequestMeta): Promise<CombinedInvoicePrintResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const before = await this.invoiceRepository.findAllForCombinedPrint(tx, tenantId, branchId, encounterId);
      if (before.length === 0) {
        throw new NotFoundException();
      }
      for (const row of before) {
        await this.invoiceRepository.markPrintedIfNotYet(tx, tenantId, row.id, actorId);
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'invoice.printed',
          entityType: 'invoice',
          entityId: row.id,
          afterJson: { combined: true, invoiceCount: before.length },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }
      // Đọc lại sau khi đánh dấu để `printedAt`/`version` trong bản in phản ánh đúng trạng thái mới.
      const rows = await this.invoiceRepository.findAllForCombinedPrint(tx, tenantId, branchId, encounterId);
      const invoices = showCoveredOnce(rows.map((row) => toInvoiceResponse(row)));
      return {
        invoices,
        totals: computeCombinedInvoiceTotals(invoices),
      };
    });
  }

  /** In phiếu thu (BIL-02, dùng chung hạ tầng in với PRE-04) — idempotent, ghi audit lần in. */
  async markPrinted(tenantId: string, branchId: string, actorId: string, target: InvoiceTarget, invoiceId: string | undefined, meta: RequestMeta): Promise<InvoiceDto> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const invoice = await this.resolveTargetInvoice(tx, tenantId, branchId, target, invoiceId);
      if (!invoice) {
        throw new NotFoundException();
      }
      await this.invoiceRepository.markPrintedIfNotYet(tx, tenantId, invoice.id, actorId);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'invoice.printed',
        entityType: 'invoice',
        entityId: invoice.id,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      const updated = await this.resolveTargetInvoice(tx, tenantId, branchId, target, invoiceId);
      return toInvoiceResponse(updated!);
    });
  }
}
