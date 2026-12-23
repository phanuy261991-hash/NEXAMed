import type {
  ApplyInvoiceDiscountRequest,
  DeclineQuoteRequest,
  DeclineServicesRequest,
  ServiceDeclinePreview,
  ServiceDeclineQuote,
  BillingListTabValue,
  CombinedInvoicePrintResponse,
  Invoice,
  InvoiceResponse,
  ListBillingInvoicesResponse,
  MarkInvoicePaidRequest,
  PayInvoiceBatchRequest,
  PayInvoiceWithWalletRequest,
  RefundInvoiceItemsRequest,
  RefundInvoiceRequest,
  RevertInvoicePaymentRequest,
  SaveInvoiceDraftRequest,
  TopUpAndPayInvoiceBatchRequest,
  TopUpAndPayInvoiceWithWalletRequest,
  VaccinationRefundPreview,
  VaccinationRefundRequest,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Tham số tải THEO LÔ (docs/DECISIONS.md #251) — bỏ trống thì máy chủ trả cả ngày như trước. */
export interface BillingListPaging {
  tab?: BillingListTabValue;
  q?: string;
  limit?: number;
  cursor?: string;
}

export async function getBillingInvoiceList(date?: string, paging?: BillingListPaging): Promise<ListBillingInvoicesResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/billing/invoices', { params: { query: { date, tab: paging?.tab, q: paging?.q || undefined, limit: paging?.limit, cursor: paging?.cursor } } }),
  ) as ListBillingInvoicesResponse;
}

/**
 * Đích của thao tác Thu ngân: hoá đơn theo lượt khám (`/billing/invoices/{encounterId}`), hoặc hoá đơn "Gói tiêm" theo id (`/billing/pack-invoices/{invoiceId}`,
 * #341 lát 3b — không có lượt khám). Thân request/response giống nhau.
 */
export type BillingScope = { encounterId: string } | { packInvoiceId: string };

export async function getBillingInvoice(scope: BillingScope, invoiceId?: string): Promise<InvoiceResponse> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.GET('/api/v1/billing/pack-invoices/{invoiceId}', { params: { path: { invoiceId: scope.packInvoiceId } } })
      : await client.GET('/api/v1/billing/invoices/{encounterId}', { params: { path: { encounterId: scope.encounterId }, query: { invoiceId } } }),
  ) as InvoiceResponse;
}

export async function markInvoicePaid(scope: BillingScope, body: MarkInvoicePaidRequest): Promise<Invoice> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.POST('/api/v1/billing/pack-invoices/{invoiceId}/pay', { params: { path: { invoiceId: scope.packInvoiceId } }, body })
      : await client.POST('/api/v1/billing/invoices/{encounterId}/pay', { params: { path: { encounterId: scope.encounterId } }, body }),
  ) as Invoice;
}

/** Ví tạm ứng — trừ số dư ví HIỆN CÓ (không nạp thêm). */
export async function payInvoiceWithWallet(scope: BillingScope, body: PayInvoiceWithWalletRequest): Promise<Invoice> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.POST('/api/v1/billing/pack-invoices/{invoiceId}/pay-with-wallet', { params: { path: { invoiceId: scope.packInvoiceId } }, body })
      : await client.POST('/api/v1/billing/invoices/{encounterId}/pay-with-wallet', { params: { path: { encounterId: scope.encounterId } }, body }),
  ) as Invoice;
}

/** Ví tạm ứng — nạp thêm vào ví rồi trừ ngay trong 1 lượt (Luồng "Nạp phần thiếu"/"Nạp mức chuẩn"). */
export async function topUpAndPayInvoiceWithWallet(scope: BillingScope, body: TopUpAndPayInvoiceWithWalletRequest): Promise<Invoice> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.POST('/api/v1/billing/pack-invoices/{invoiceId}/topup-and-pay-with-wallet', { params: { path: { invoiceId: scope.packInvoiceId } }, body })
      : await client.POST('/api/v1/billing/invoices/{encounterId}/topup-and-pay-with-wallet', { params: { path: { encounterId: scope.encounterId } }, body }),
  ) as Invoice;
}

/** #346 — thu GỘP nhiều phiếu chờ thu của cùng lượt khám bằng một phương thức; mỗi phiếu vẫn có khoản thu riêng. Trả đúng các phiếu vừa thu để in gộp. */
export async function payInvoiceBatch(encounterId: string, body: PayInvoiceBatchRequest): Promise<CombinedInvoicePrintResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/pay-batch', { params: { path: { encounterId } }, body }),
  ) as CombinedInvoicePrintResponse;
}

/** #346 — nạp thêm vào ví rồi trừ ví cho các phiếu đang chọn, trong một lượt. */
export async function topUpAndPayInvoiceBatch(encounterId: string, body: TopUpAndPayInvoiceBatchRequest): Promise<CombinedInvoicePrintResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/topup-and-pay-batch', { params: { path: { encounterId } }, body }),
  ) as CombinedInvoicePrintResponse;
}

export async function revertInvoicePayment(scope: BillingScope, body: RevertInvoicePaymentRequest): Promise<Invoice> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.POST('/api/v1/billing/pack-invoices/{invoiceId}/revert-payment', { params: { path: { invoiceId: scope.packInvoiceId } }, body })
      : await client.POST('/api/v1/billing/invoices/{encounterId}/revert-payment', { params: { path: { encounterId: scope.encounterId } }, body }),
  ) as Invoice;
}

/** #085 — HOÀN TIỀN cho lượt khám đã huỷ (hoặc cả gói tiêm, #341), quyền riêng `invoice.refund` (không phải mọi vai trò gọi được). */
export async function refundInvoice(scope: BillingScope, body: RefundInvoiceRequest): Promise<Invoice> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.POST('/api/v1/billing/pack-invoices/{invoiceId}/refund', { params: { path: { invoiceId: scope.packInvoiceId } }, body })
      : await client.POST('/api/v1/billing/invoices/{encounterId}/refund', { params: { path: { encounterId: scope.encounterId } }, body }),
  ) as Invoice;
}

/** #203 — HOÀN TIỀN MỘT PHẦN theo từng dòng thuốc, quyền riêng `invoice.refund_drug`. */
export async function refundInvoiceItems(encounterId: string, body: RefundInvoiceItemsRequest): Promise<Invoice> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/refund-items', { params: { path: { encounterId } }, body }),
  ) as Invoice;
}

/** #280 — mở hộp thoại "Khách không làm dịch vụ": dịch vụ liên quan tới phiếu + dòng nào bỏ được / vì sao không. Quyền riêng `invoice.cancel_service`. */
export async function getServiceDeclinePreview(encounterId: string, invoiceId: string): Promise<ServiceDeclinePreview> {
  return unwrap(
    await getApiClient().GET('/api/v1/billing/invoices/{encounterId}/service-decline', { params: { path: { encounterId }, query: { invoiceId } } }),
  ) as ServiceDeclinePreview;
}

/** #280 — số tiền hiện ở chân hộp thoại. Web KHÔNG tự cộng trừ (không import @nexamed/core) nên mọi con số do máy chủ tính, cùng nguồn với bước xác nhận. */
export async function quoteServiceDecline(encounterId: string, body: DeclineQuoteRequest): Promise<ServiceDeclineQuote> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/service-decline/quote', { params: { path: { encounterId } }, body }),
  ) as ServiceDeclineQuote;
}

/** #280 — xác nhận khách không làm dịch vụ: phiếu chưa thu → gỡ dòng; phiếu đã thu → hoàn tiền. Máy chủ tự chọn nhánh. */
export async function declineServices(encounterId: string, body: DeclineServicesRequest): Promise<Invoice> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/service-decline', { params: { path: { encounterId } }, body }),
  ) as Invoice;
}

/** #341 lát 4d — mở hộp thoại "Hoàn tiền tiêm chủng": mũi tiêm lẻ của hoá đơn + dòng nào hoàn được + phương thức "Hoàn về". Quyền `invoice.cancel_service`. */
export async function getVaccinationRefundPreview(encounterId: string, invoiceId: string): Promise<VaccinationRefundPreview> {
  return unwrap(
    await getApiClient().GET('/api/v1/billing/invoices/{encounterId}/vaccination-refund', { params: { path: { encounterId }, query: { invoiceId } } }),
  ) as VaccinationRefundPreview;
}

/** #341 lát 4d — hoàn tiền các mũi tiêm lẻ "Không tiêm" đã chọn. Số tiền do máy chủ tính; web chỉ gửi dòng + nơi hoàn về. */
export async function refundVaccination(encounterId: string, body: VaccinationRefundRequest): Promise<Invoice> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/vaccination-refund', { params: { path: { encounterId } }, body }),
  ) as Invoice;
}

export async function saveInvoiceDraft(scope: BillingScope, body: SaveInvoiceDraftRequest): Promise<Invoice> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.POST('/api/v1/billing/pack-invoices/{invoiceId}/save-draft', { params: { path: { invoiceId: scope.packInvoiceId } }, body })
      : await client.POST('/api/v1/billing/invoices/{encounterId}/save-draft', { params: { path: { encounterId: scope.encounterId } }, body }),
  ) as Invoice;
}

/** `invoiceId` tuỳ chọn — bỏ trống = hoá đơn khám (SERVICE), có = đúng hoá đơn đó (hoá đơn thuốc riêng, #202). */
export async function printInvoice(scope: BillingScope, invoiceId?: string): Promise<Invoice> {
  const client = getApiClient();
  return unwrap(
    'packInvoiceId' in scope
      ? await client.POST('/api/v1/billing/pack-invoices/{invoiceId}/print', { params: { path: { invoiceId: scope.packInvoiceId } }, body: { invoiceId } })
      : await client.POST('/api/v1/billing/invoices/{encounterId}/print', { params: { path: { encounterId: scope.encounterId } }, body: { invoiceId } }),
  ) as Invoice;
}

/** Phiếu thu tổng hợp — dữ liệu in gộp mọi phiếu chưa huỷ của lượt khám, đồng thời ghi nhận đã in cho từng phiếu. */
export async function printCombinedInvoices(encounterId: string): Promise<CombinedInvoicePrintResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/print-combined', { params: { path: { encounterId } } }),
  ) as CombinedInvoicePrintResponse;
}

/** Chiết khấu (Toàn hoá đơn/Từng dịch vụ) — chỉ khi phiếu còn UNPAID, bắt buộc lý do. */
export async function applyInvoiceDiscount(encounterId: string, body: ApplyInvoiceDiscountRequest): Promise<Invoice> {
  return unwrap(
    await getApiClient().POST('/api/v1/billing/invoices/{encounterId}/discount', { params: { path: { encounterId } }, body }),
  ) as Invoice;
}
