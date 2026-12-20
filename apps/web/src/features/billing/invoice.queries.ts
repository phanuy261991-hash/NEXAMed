import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApplyInvoiceDiscountRequest,
  DeclineServicesRequest,
  BillingListTabValue,
  MarkInvoicePaidRequest,
  PayInvoiceWithWalletRequest,
  RefundInvoiceItemsRequest,
  RefundInvoiceRequest,
  RevertInvoicePaymentRequest,
  SaveInvoiceDraftRequest,
  TopUpAndPayInvoiceWithWalletRequest,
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
  payInvoiceWithWallet,
  printCombinedInvoices,
  printInvoice,
  quoteServiceDecline,
  refundInvoice,
  refundInvoiceItems,
  refundVaccination,
  revertInvoicePayment,
  saveInvoiceDraft,
  topUpAndPayInvoiceWithWallet,
  type BillingScope,
} from './invoice.api';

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

/** `invoiceId` tuỳ chọn (Kho Thuốc GĐ3, #165) — mở đúng hoá đơn đó thay vì mặc định hoá đơn SERVICE. */
export function useBillingInvoiceQuery(scope: BillingScope, invoiceId?: string, enabled = true) {
  const { tenantId } = useAppConfig();
  const key = 'packInvoiceId' in scope ? ['pack', scope.packInvoiceId] : [scope.encounterId, invoiceId ?? ''];
  return useQuery({
    queryKey: queryKey(tenantId, 'invoice', 'detail', ...key),
    queryFn: () => getBillingInvoice(scope, invoiceId),
    enabled: enabled && ('packInvoiceId' in scope ? scope.packInvoiceId !== '' : scope.encounterId !== ''),
  });
}

function useInvalidateInvoice() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice') });
}

export function useMarkInvoicePaidMutation(scope: BillingScope) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: MarkInvoicePaidRequest) => markInvoicePaid(scope, body),
    // Thu tiền xong có thể mở khoá "Hàng đợi khám" ngay (gate theo thanh toán) — làm mới cả
    // 'reception' để bác sĩ thấy đúng, không cần F5 thủ công.
    onSuccess: () => {
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
    },
  });
}

/** Ví tạm ứng — trừ số dư ví HIỆN CÓ. Cùng invalidate 'reception' như `useMarkInvoicePaidMutation` (mở khoá "Hàng đợi khám" ngay). */
export function usePayInvoiceWithWalletMutation(scope: BillingScope) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: PayInvoiceWithWalletRequest) => payInvoiceWithWallet(scope, body),
    onSuccess: () => {
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
    },
  });
}

/** Ví tạm ứng — nạp thêm rồi trừ ngay (Luồng "Nạp phần thiếu"/"Nạp mức chuẩn"). */
export function useTopUpAndPayInvoiceWithWalletMutation(scope: BillingScope) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: TopUpAndPayInvoiceWithWalletRequest) => topUpAndPayInvoiceWithWallet(scope, body),
    onSuccess: () => {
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
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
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
      void invalidate();
      // Tổng kết cuối ngày đổi (paidTotalAmount/refundedTotalAmount/netTotalAmount) — làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice', 'list') });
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
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice', 'list') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-balance') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-receipt') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-ledger') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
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
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinical-order') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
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
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'wallet') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-queue') });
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
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice', 'list') });
    },
  });
}

export function useSaveInvoiceDraftMutation(scope: BillingScope) {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: (body: SaveInvoiceDraftRequest) => saveInvoiceDraft(scope, body),
    onSuccess: () => void invalidate(),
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

export function usePrintInvoiceMutation(scope: BillingScope, invoiceId?: string) {
  const invalidate = useInvalidateInvoice();
  return useMutation({
    mutationFn: () => printInvoice(scope, invoiceId),
    onSuccess: () => void invalidate(),
  });
}
