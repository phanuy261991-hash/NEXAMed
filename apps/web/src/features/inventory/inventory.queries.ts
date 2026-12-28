import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  ApproveStockCountRequest,
  ConfirmStockTransferReturnRequest,
  GetStockTransferShrinkageQuery,
  RejectStockTransferReceiptRequest,
  ResolveStockTransferVarianceRequest,
  ApproveStockIssueRequest,
  ApproveStockReceiptRequest,
  CreateManualStockIssueRequest,
  CreateStockCountRequest,
  CreateStockIssueRequest,
  CreateStockReceiptRequest,
  CreateStockTransferRequest,
  GetStockLedgerReportQuery,
  ListDispenseQueueQuery,
  ListStockBalancesQuery,
  ListStockCountsQuery,
  ListReturnableIssueLinesQuery,
  ListStockIssuesQuery,
  ListStockReceiptsQuery,
  ListStockTransfersQuery,
  ReceiveStockTransferRequest,
  RejectStockCountRequest,
  RejectStockIssueRequest,
  RejectStockReceiptRequest,
  RejectStockTransferRequest,
  ShipStockTransferRequest,
  UpdateManualStockIssueRequest,
  UpdateStockCountRequest,
  UpdateStockReceiptRequest,
  UpdateStockTransferRequest,
  VoidStockIssueRequest,
  VoidStockReceiptRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import {
  approveStockCount,
  confirmStockTransferReturn,
  getStockTransferPendingCounts,
  getStockTransferShrinkage,
  rejectStockTransferReceipt,
  resolveStockTransferVariance,
  approveStockIssue,
  approveStockReceipt,
  createManualStockIssue,
  createStockCount,
  createStockIssue,
  createStockReceipt,
  createStockTransfer,
  exportStockLedgerReport,
  exportStockTransferShrinkage,
  getDispenseQueue,
  getDrugBatchBalances,
  getDrugLedger,
  getPrescriptionDispenseStatus,
  getStockBalances,
  getStockOnHandSummary,
  getStockCount,
  getStockCounts,
  getStockExpiryWarnings,
  getMedicationGuide,
  getMedicineLabels,
  getStockIssue,
  getStockIssues,
  getStockLedgerReport,
  getStockReceipt,
  getReturnableIssueLines,
  getStockReceipts,
  getStockTransfer,
  getStockTransfers,
  receiveStockTransfer,
  rejectStockCount,
  rejectStockIssue,
  rejectStockReceipt,
  rejectStockTransfer,
  shipStockTransfer,
  updateManualStockIssue,
  updateStockCount,
  updateStockReceipt,
  updateStockTransfer,
  voidStockIssue,
  voidStockReceipt,
} from './inventory.api';
import { STALE_COUNTER_MS } from '../../shared/api/stale-time';

export function useStockReceiptsQuery(query: ListStockReceiptsQuery, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-receipt', 'list', JSON.stringify(query)),
    queryFn: () => getStockReceipts(query),
    enabled,
  });
}

export function useStockReceiptQuery(id: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-receipt', 'detail', id),
    queryFn: () => getStockReceipt(id),
    enabled: enabled && id !== '',
  });
}

/** Các lô đã xuất còn trả được, để chọn phiếu xuất gốc. Giữ kết quả cũ trong lúc gõ để bảng không nháy. */
export function useReturnableIssueLinesQuery(query: ListReturnableIssueLinesQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-receipt', 'returnable-issue-lines', JSON.stringify(query)),
    queryFn: () => getReturnableIssueLines(query),
    placeholderData: keepPreviousData,
  });
}

function useInvalidateInventory() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-receipt') });
    // Bug thật phát hiện lúc verify Playwright "Phiếu xuất kho mở rộng" (GĐ4 phần 3, 23/09/2026):
    // thiếu invalidate 'stock-issue' — Duyệt/Từ chối/Tạo/Sửa phiếu xuất tay (4 mutation dùng hàm
    // này) cập nhật đúng ở server (đã xác nhận qua DB) nhưng danh sách KHÔNG tự làm mới, hiện
    // "Nháp" mãi tới khi F5 tay. Cũng đúng cho Kiểm kê/Điều chuyển kho (tự sinh `stock_issue` khi
    // Duyệt) — cùng 1 hàm dùng chung, sửa 1 chỗ áp dụng hết.
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-issue') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-balance') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-ledger') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-expiry') });
    // Duyệt phiếu PURCHASE cập nhật cache "giá nhập gần nhất" trên chính `drug`.
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'drug') });
  };
}

export function useCreateStockReceiptMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (body: CreateStockReceiptRequest) => createStockReceipt(body),
    onSuccess: invalidate,
  });
}

export function useUpdateStockReceiptMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateStockReceiptRequest }) => updateStockReceipt(id, body),
    onSuccess: invalidate,
  });
}

export function useApproveStockReceiptMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ApproveStockReceiptRequest }) => approveStockReceipt(id, body),
    onSuccess: invalidate,
  });
}

export function useRejectStockReceiptMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RejectStockReceiptRequest }) => rejectStockReceipt(id, body),
    onSuccess: invalidate,
  });
}

export function useVoidStockReceiptMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: VoidStockReceiptRequest }) => voidStockReceipt(id, body),
    onSuccess: invalidate,
  });
}

export function useStockBalancesQuery(query: ListStockBalancesQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-balance', 'list', JSON.stringify(query)),
    queryFn: () => getStockBalances(query),
  });
}

/** Kho Thuốc GĐ5 — tổng tồn TOÀN PHÒNG KHÁM cho một danh sách thuốc (`DrugPicker.tsx`/`PrescriptionPanel.tsx`).
 * `drugIds` rỗng → không gọi API, tránh refetch vô ích khi chưa gõ/chưa có dòng thuốc nào. */
export function useStockOnHandSummaryQuery(drugIds: string[], enabled = true) {
  const { tenantId } = useAppConfig();
  const sortedIds = [...drugIds].sort();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-balance', 'on-hand-summary', sortedIds.join(',')),
    queryFn: () => getStockOnHandSummary(sortedIds),
    enabled: enabled && sortedIds.length > 0,
  });
}

export function useDrugBatchBalancesQuery(drugId: string, warehouseId?: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-balance', 'by-drug', drugId, warehouseId ?? ''),
    queryFn: () => getDrugBatchBalances(drugId, warehouseId),
    enabled: enabled && drugId !== '',
  });
}

export function useDrugLedgerQuery(drugId: string, params: { warehouseId?: string; limit?: number } = {}, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-ledger', drugId, JSON.stringify(params)),
    queryFn: () => getDrugLedger(drugId, params),
    enabled: enabled && drugId !== '',
  });
}

export function useStockExpiryWarningsQuery(warehouseId?: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-expiry', warehouseId ?? ''),
    queryFn: () => getStockExpiryWarnings(warehouseId),
  });
}

// ============ Kho Thuốc GĐ3 — "Phiếu xuất kho" / "Phát thuốc" (docs/DECISIONS.md #163) ============

export function useStockIssuesQuery(query: ListStockIssuesQuery, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-issue', 'list', JSON.stringify(query)),
    queryFn: () => getStockIssues(query),
    enabled,
  });
}

export function useStockIssueQuery(id: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-issue', 'detail', id),
    queryFn: () => getStockIssue(id),
    enabled: enabled && id !== '',
  });
}

/** Dữ liệu in nhãn dán bì thuốc của một phiếu xuất (#267) — luôn lấy mới khi mở (số lượng thực phát đổi nếu phiếu bị huỷ sau đó). */
export function useMedicineLabelsQuery(issueId: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-issue', 'medicine-labels', issueId),
    queryFn: () => getMedicineLabels(issueId),
    enabled: enabled && issueId !== '',
    staleTime: 0,
  });
}

/** Dữ liệu in phiếu hướng dẫn dùng thuốc của một đơn đã ký (#351). */
export function useMedicationGuideQuery(prescriptionId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'prescription', 'medication-guide', prescriptionId),
    queryFn: () => getMedicationGuide(prescriptionId),
    staleTime: 0,
  });
}

export function usePrescriptionDispenseStatusQuery(prescriptionId: string, warehouseId?: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'dispense-status', prescriptionId, warehouseId ?? ''),
    queryFn: () => getPrescriptionDispenseStatus(prescriptionId, warehouseId),
    // Đổi kho thì giữ nội dung đang nhập trên màn hình trong lúc tải tồn của kho mới.
    placeholderData: keepPreviousData,
    enabled: enabled && prescriptionId !== '',
  });
}

export function useDispenseQueueQuery(query: ListDispenseQueueQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'dispense-queue', JSON.stringify(query)),
    queryFn: () => getDispenseQueue(query),
  });
}

/** Đúng khuôn `useInvalidateInventory()` ở trên — thêm invalidate `invoice`/`dispense-status`/
 * `dispense-queue` (Phiếu xuất kho gắn tiền vào hoá đơn + đổi trạng thái phát của đơn thuốc). */
function useInvalidateAfterDispense() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-issue') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-balance') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-ledger') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'dispense-status') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'dispense-queue') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice') });
  };
}

export function useCreateStockIssueMutation() {
  const invalidate = useInvalidateAfterDispense();
  return useMutation({
    mutationFn: (body: CreateStockIssueRequest) => createStockIssue(body),
    onSuccess: invalidate,
  });
}

export function useVoidStockIssueMutation() {
  const invalidate = useInvalidateAfterDispense();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: VoidStockIssueRequest }) => voidStockIssue(id, body),
    onSuccess: invalidate,
  });
}

// ============ Kho Thuốc GĐ4 — "Phiếu xuất kho mở rộng" (docs/DECISIONS.md #170) ============

export function useCreateManualStockIssueMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: (body: CreateManualStockIssueRequest) => createManualStockIssue(body),
    onSuccess: invalidate,
  });
}

export function useUpdateManualStockIssueMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateManualStockIssueRequest }) => updateManualStockIssue(id, body),
    onSuccess: invalidate,
  });
}

export function useApproveStockIssueMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ApproveStockIssueRequest }) => approveStockIssue(id, body),
    onSuccess: invalidate,
  });
}

export function useRejectStockIssueMutation() {
  const invalidate = useInvalidateInventory();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RejectStockIssueRequest }) => rejectStockIssue(id, body),
    onSuccess: invalidate,
  });
}

// ============ Kho Thuốc GĐ4 — "Kiểm kê" (docs/DECISIONS.md #170) ============

export function useStockCountsQuery(query: ListStockCountsQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-count', 'list', JSON.stringify(query)),
    queryFn: () => getStockCounts(query),
  });
}

export function useStockCountQuery(id: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-count', 'detail', id),
    queryFn: () => getStockCount(id),
    enabled: enabled && id !== '',
  });
}

/** Duyệt Kiểm kê có thể tự sinh phiếu nhập/xuất kho + đụng tồn kho/thẻ kho — invalidate đủ cả 4
 * khoá cache liên quan, đúng khuôn `useInvalidateInventory()`. */
function useInvalidateAfterCount() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-count') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-receipt') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-issue') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-balance') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-ledger') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-expiry') });
  };
}

export function useCreateStockCountMutation() {
  const invalidate = useInvalidateAfterCount();
  return useMutation({
    mutationFn: (body: CreateStockCountRequest) => createStockCount(body),
    onSuccess: invalidate,
  });
}

export function useUpdateStockCountMutation() {
  const invalidate = useInvalidateAfterCount();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateStockCountRequest }) => updateStockCount(id, body),
    onSuccess: invalidate,
  });
}

export function useApproveStockCountMutation() {
  const invalidate = useInvalidateAfterCount();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ApproveStockCountRequest }) => approveStockCount(id, body),
    onSuccess: invalidate,
  });
}

export function useRejectStockCountMutation() {
  const invalidate = useInvalidateAfterCount();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RejectStockCountRequest }) => rejectStockCount(id, body),
    onSuccess: invalidate,
  });
}

// ============ Kho Thuốc GĐ4 — "Điều chuyển kho" (docs/DECISIONS.md #170) ============

export function useStockTransfersQuery(query: ListStockTransfersQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-transfer', 'list', JSON.stringify(query)),
    queryFn: () => getStockTransfers(query),
  });
}

export function useStockTransferQuery(id: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-transfer', 'detail', id),
    queryFn: () => getStockTransfer(id),
    enabled: enabled && id !== '',
  });
}

/** Duyệt xuất/Xác nhận nhận hàng đụng tồn kho CẢ 2 kho + tự sinh phiếu nhập/xuất — invalidate đủ
 * mọi khoá cache liên quan, đúng khuôn `useInvalidateAfterCount()`. */
function useInvalidateAfterTransfer() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-transfer') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-receipt') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-issue') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-balance') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-ledger') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'stock-expiry') });
  };
}

export function useCreateStockTransferMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: (body: CreateStockTransferRequest) => createStockTransfer(body),
    onSuccess: invalidate,
  });
}

export function useUpdateStockTransferMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateStockTransferRequest }) => updateStockTransfer(id, body),
    onSuccess: invalidate,
  });
}

export function useShipStockTransferMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ShipStockTransferRequest }) => shipStockTransfer(id, body),
    onSuccess: invalidate,
  });
}

export function useRejectStockTransferMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RejectStockTransferRequest }) => rejectStockTransfer(id, body),
    onSuccess: invalidate,
  });
}

export function useReceiveStockTransferMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ReceiveStockTransferRequest }) => receiveStockTransfer(id, body),
    onSuccess: invalidate,
  });
}

// ============ Đợt 2 chi nhánh (docs/DECISIONS.md #233) — Từ chối nhận / Nhận lại / Xử lý chênh lệch / chấm số / báo cáo hao hụt ============

export function useRejectStockTransferReceiptMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: RejectStockTransferReceiptRequest }) => rejectStockTransferReceipt(id, body),
    onSuccess: invalidate,
  });
}

export function useConfirmStockTransferReturnMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ConfirmStockTransferReturnRequest }) => confirmStockTransferReturn(id, body),
    onSuccess: invalidate,
  });
}

export function useResolveStockTransferVarianceMutation() {
  const invalidate = useInvalidateAfterTransfer();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: ResolveStockTransferVarianceRequest }) => resolveStockTransferVariance(id, body),
    onSuccess: invalidate,
  });
}

/** Chấm số trên menu "Điều chuyển kho" + tab "Phiếu đến": phiếu đang chờ chi nhánh NÀY nhận / chờ chi nhánh này (bên gửi) xử lý. Làm mới mỗi phút để người nhận thấy phiếu mới mà không cần tải lại. */
export function useStockTransferPendingCountsQuery(enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-transfer', 'pending-counts'),
    queryFn: getStockTransferPendingCounts,
    staleTime: STALE_COUNTER_MS,
    enabled,
    refetchInterval: 60_000,
  });
}

export function useExportStockTransferShrinkageMutation() {
  return useMutation({ mutationFn: (query: GetStockTransferShrinkageQuery) => exportStockTransferShrinkage(query) });
}

export function useStockTransferShrinkageQuery(query: GetStockTransferShrinkageQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-transfer', 'shrinkage', JSON.stringify(query)),
    queryFn: () => getStockTransferShrinkage(query),
  });
}

// ============ Kho Thuốc GĐ4 — "Báo cáo Nhập-Xuất-Tồn" (docs/DECISIONS.md #170) ============

export function useStockLedgerReportQuery(query: GetStockLedgerReportQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'stock-ledger-report', JSON.stringify(query)),
    queryFn: () => getStockLedgerReport(query),
  });
}

export function useExportStockLedgerReportMutation() {
  return useMutation({ mutationFn: (query: GetStockLedgerReportQuery) => exportStockLedgerReport(query) });
}
