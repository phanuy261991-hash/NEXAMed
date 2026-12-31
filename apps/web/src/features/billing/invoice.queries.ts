import { keepPreviousData, useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApplyInvoiceDiscountRequest,
  DeclineServicesRequest,
  BillingListTabValue,
  CombinedInvoicePrintResponse,
  Invoice,
  RefundInvoiceItemsRequest,
  RefundInvoiceRequest,
  RevertInvoicePaymentRequest,
  SaveInvoiceDraftRequest,
  VaccinationRefundRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import {
  applyInvoiceDiscount,
  declineServices,
  getBillingInvoice,
  getBillingInvoiceList,
  getServiceDeclinePreview,
  getVaccinationRefundPreview,
  markInvoicePaid,
  payInvoiceBatch,
  payInvoiceWithWallet,
  printCombinedInvoices,
  printInvoice,
  quoteServiceDecline,
  refundInvoice,
  refundInvoiceItems,
  refundVaccination,
  revertInvoicePayment,
  saveInvoiceDraft,
  topUpAndPayInvoiceBatch,
  topUpAndPayInvoiceWithWallet,
  type BillingScope,
} from './invoice.api';
import { isPackInvoice, type CollectPlan } from './invoice-payment';

/** "Thu ngân" (danh sách trong ngày) + tổng kết cuối ngày (BIL-04) — 1 ngày/tenant nhỏ, không cursor. */
/** Số dòng mỗi lô của "Thu ngân" (mockup đã duyệt, docs/DECISIONS.md #251) — cố định, danh sách cuộn tải tiếp. */
export const BILLING_LIST_PAGE_SIZE = 50;

/**
 * "Thu ngân" tải THEO LÔ khi cuộn (docs/DECISIONS.md #251): tab + từ khoá lọc ở máy chủ trên CẢ NGÀY; tổng kết ngày (`paidTotalAmount`...) và số trên tab do máy chủ tính trên cả ngày nên lấy ở
 * lô ĐẦU. Khoá bắt đầu bằng `'invoice','list'` nên các mutation vẫn làm mới qua `invalidateQueries` theo tiền tố; `keepPreviousData` giữ bảng cũ khi đổi tab/từ khoá/ngày.
 */
export function useBillingInvoiceListInfiniteQuery(params: { date?: string; tab: BillingListTabValue; q: string }) {
  const { tenantId } = useAppConfig();
  const { date, tab, q } = params;
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'invoice', 'list', 'paged', date, tab, q),
    queryFn: ({ pageParam }) => getBillingInvoiceList(date, { tab, q, limit: BILLING_LIST_PAGE_SIZE, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    // Làm mới định kỳ chạy lại TẤT CẢ lô đã tải: đã cuộn sâu (> 8 lô) thì giãn ra 2 phút để không gọi hàng chục yêu cầu mỗi 30 giây.
    refetchInterval: (query) => ((query.state.data?.pages.length ?? 0) > 8 ? 120_000 : 30_000),
  });
}

export function useBillingInvoiceListQuery(date?: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'invoice', 'list', date),
    queryFn: () => getBillingInvoiceList(date),
    refetchInterval: 30_000,
  });
}

function invoiceDetailKey(tenantId: string, scope: BillingScope, invoiceId?: string) {
  return queryKey(tenantId, 'invoice', 'detail', ...('packInvoiceId' in scope ? ['pack', scope.packInvoiceId] : [scope.encounterId, invoiceId ?? '']));
}

/** `invoiceId` tuỳ chọn (Kho Thuốc GĐ3, #165) — mở đúng hoá đơn đó thay vì mặc định hoá đơn SERVICE. */
export function useBillingInvoiceQuery(scope: BillingScope, invoiceId?: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: invoiceDetailKey(tenantId, scope, invoiceId),
    queryFn: () => getBillingInvoice(scope, invoiceId),
    enabled: enabled && ('packInvoiceId' in scope ? scope.packInvoiceId !== '' : scope.encounterId !== ''),
  });
}

/** #346 — chi tiết các phiếu KHÁC hiện chung một bảng ở màn thanh toán (phiếu cùng lượt khám, hoặc phiếu gói và phiếu thu thêm của cùng gói). Cùng khoá cache với `useBillingInvoiceQuery`. */
export function useSiblingInvoiceQueries(encounterId: string, siblings: Invoice['otherInvoices']) {
  const { tenantId } = useAppConfig();
  return useQueries({
    queries: siblings.map((s) => {
      const scope: BillingScope = isPackInvoice(s.invoiceType) ? { packInvoiceId: s.invoiceId } : { encounterId };
      return { queryKey: invoiceDetailKey(tenantId, scope, s.invoiceId), queryFn: () => getBillingInvoice(scope, s.invoiceId) };
    }),
  });
}

function useInvalidateInvoice() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  // Thu, huỷ thu làm gói thai sản đổi trạng thái (chờ thu, đang dùng) nên làm mới cùng lúc.
  return () => Promise.all(['invoice', 'maternity-pack'].map((k) => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, k) })));
}

export interface CollectedPayment {
  invoices: Invoice[];
  /** Có khi thu từ 2 phiếu — dữ liệu bản in gộp. */
  combined: CombinedInvoicePrintResponse | null;
}

async function collectPayment(scope: BillingScope, invoices: Pick<Invoice, 'id' | 'version'>[], plan: CollectPlan): Promise<CollectedPayment> {
  const [first] = invoices;
  if (!first) throw new Error('Chưa chọn phiếu cần thu.');
  if (invoices.length === 1 || 'packInvoiceId' in scope) {
    const target = { invoiceId: first.id, version: first.version };
    const paid =
      plan.kind === 'METHOD'
        ? await markInvoicePaid(scope, { ...target, method: plan.method })
        : plan.kind === 'WALLET'
          ? await payInvoiceWithWallet(scope, { ...target, remainderPaymentMethodCode: plan.remainderMethod ?? undefined })
          : await topUpAndPayInvoiceWithWallet(scope, { ...target, topUpAmount: plan.amount, topUpPaymentMethodCode: plan.method });
    return { invoices: [paid], combined: null };
  }
  const items = invoices.map((i) => ({ invoiceId: i.id, version: i.version }));
  const combined =
    plan.kind === 'TOP_UP'
      ? await topUpAndPayInvoiceBatch(scope.encounterId, { invoices: items, topUpAmount: plan.amount, topUpPaymentMethodCode: plan.method })
      : await payInvoiceBatch(scope.encounterId, plan.kind === 'WALLET' ? { invoices: items, method: 'WALLET', remainderPaymentMethodCode: plan.remainderMethod ?? undefined } : { invoices: items, method: plan.method });
  return { invoices: combined.invoices, combined };
}

/** Thu tiền một hoặc nhiều phiếu đang chọn (#346). Thu xong có thể mở khoá "Hàng đợi khám" nên làm mới cả 'reception'; ví đổi số dư. Lỗi cũng tải lại phiếu để bấm lại được với phiên bản mới. */
export function useCollectPaymentMutation(scope: BillingScope) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: ({ invoices, plan }: { invoices: Pick<Invoice, 'id' | 'version'>[]; plan: CollectPlan }) => collectPayment(scope, invoices, plan),
    onSettled: () => {
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
    },
  });
}

export function useRevertInvoicePaymentMutation(scope: BillingScope) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: RevertInvoicePaymentRequest) => revertInvoicePayment(scope, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
      return invalidate(); // hộp thoại đợi số mới rồi mới đóng
    },
  });
}

/** #085 — hoàn tiền cho lượt khám đã huỷ. Nút chỉ hiện với vai trò có `invoice.refund` (mặc định chỉ `clinic_admin`). */
export function useRefundInvoiceMutation(scope: BillingScope) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: RefundInvoiceRequest) => refundInvoice(scope, body),
    onSuccess: () => {
      // Tổng kết cuối ngày đổi (paidTotalAmount/refundedTotalAmount/netTotalAmount) — làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice', 'list') });
      return invalidate(); // hộp thoại đợi số mới rồi mới đóng
    },
  });
}

/** #203 — hoàn tiền MỘT PHẦN theo dòng thuốc. Nút chỉ hiện với vai trò có `invoice.refund_drug` (mặc
 * định lễ tân + quản trị). Làm mới cả tổng kết ngày (refundedAmount trong 'invoice','list') và
 * 'stock-balance'/'stock-receipt' (restock=true tự sinh phiếu nhập RETURN_FROM_USE). */
export function useRefundInvoiceItemsMutation(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: RefundInvoiceItemsRequest) => refundInvoiceItems(encounterId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice', 'list') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-balance') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-receipt') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-ledger') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
      return invalidate(); // hộp thoại đợi số mới rồi mới đóng
    },
  });
}

/** #280 — dịch vụ liên quan tới phiếu + dòng nào bỏ được. Không dùng cache cũ: trạng thái dịch vụ (đã lấy mẫu chưa) đổi liên tục nên mỗi lần mở hộp thoại phải đọc lại. */
export function useServiceDeclinePreviewQuery(encounterId: string, invoiceId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'invoice', 'service-decline', 'preview', encounterId, invoiceId),
    queryFn: () => getServiceDeclinePreview(encounterId, invoiceId),
    staleTime: 0,
    gcTime: 0,
  });
}

/** #280 — báo giá theo dịch vụ đang tích; `enabled` khi đã chọn ít nhất một dòng. Khoá có danh sách id (đã sắp) để đổi lựa chọn là tính lại, tích lại đúng bộ cũ dùng được cache. */
export function useServiceDeclineQuoteQuery(encounterId: string, invoiceId: string, orderItemIds: string[]) {
  const { tenantId } = useAppConfig();
  const sorted = [...orderItemIds].sort();
  return useQuery({
    queryKey: queryKey(tenantId, 'invoice', 'service-decline', 'quote', encounterId, invoiceId, sorted.join(',')),
    queryFn: () => quoteServiceDecline(encounterId, { invoiceId, orderItemIds: sorted }),
    enabled: sorted.length > 0,
    staleTime: 0,
    placeholderData: keepPreviousData,
  });
}

/**
 * #280 — xác nhận khách không làm dịch vụ. Làm mới: phiếu thu + danh sách/tổng kết ngày ('invoice'), ví (tiền hoàn có thể trả ngược ví), và phiếu chỉ định của bác sĩ
 * ('clinical-order') để dòng đã huỷ hiện ở khối "Đã huỷ" của màn khám.
 */
export function useDeclineServicesMutation(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: DeclineServicesRequest) => declineServices(encounterId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinical-order') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
      return invalidate(); // hộp thoại đợi số mới rồi mới đóng
    },
  });
}

/** #341 lát 4d — mũi tiêm lẻ của hoá đơn + dòng nào hoàn được. Không dùng cache cũ: trạng thái mũi (vừa ghi "Không tiêm được") và phiên bản hoá đơn đổi liên tục. */
export function useVaccinationRefundPreviewQuery(encounterId: string, invoiceId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'invoice', 'vaccination-refund', 'preview', encounterId, invoiceId),
    queryFn: () => getVaccinationRefundPreview(encounterId, invoiceId),
    staleTime: 0,
    gcTime: 0,
  });
}

/** #341 lát 4d — xác nhận hoàn tiền tiêm lẻ. Làm mới: phiếu thu + danh sách/tổng kết ngày ('invoice'), ví (tiền có thể về ví), hàng đợi tiêm + sổ tiêm của bệnh nhân. */
export function useRefundVaccinationMutation(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: VaccinationRefundRequest) => refundVaccination(encounterId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-queue') });
      return invalidate(); // hộp thoại đợi số mới rồi mới đóng
    },
  });
}

/** Chiết khấu — thay đổi `dueAmount` nên phải làm mới cả tổng kết ngày ('invoice','list'), không chỉ chi tiết. */
export function useApplyInvoiceDiscountMutation(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: ApplyInvoiceDiscountRequest) => applyInvoiceDiscount(encounterId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice', 'list') });
      return invalidate(); // hộp thoại đợi số mới rồi mới đóng
    },
  });
}

/** "Lưu tạm" cho một hay nhiều phiếu (#346): ghi lần lượt; lỗi giữa chừng vẫn tải lại phiên bản mới để bấm lại được. */
export function useSaveInvoiceDraftsMutation(scope: BillingScope) {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: async (bodies: SaveInvoiceDraftRequest[]) => {
      for (const body of bodies) await saveInvoiceDraft(scope, body);
    },
    onSettled: () => void invalidate(),
  });
}

/** In gộp — server đánh dấu đã in cho MỌI phiếu trong bản in nên làm mới cả chi tiết lẫn danh sách. */
export function usePrintCombinedInvoicesMutation(encounterId: string) {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: () => printCombinedInvoices(encounterId),
    onSuccess: () => void invalidate(),
  });
}

export function usePrintInvoiceMutation(scope: BillingScope) {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (invoiceId: string) => printInvoice(scope, invoiceId),
    onSuccess: () => void invalidate(),
  });
}
