import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ApproveLabPartnerResultRequest, LabPartnerStatementQuery, ListLabPartnerQueueQuery, ReceiveLabPartnerResultRequest, RejectLabPartnerItemRequest, ReturnLabPartnerResultRequest, SaveLabPartnerIndicatorsRequest, SendLabPartnerSamplesRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { commitLabPartnerPriceImport, downloadLabPartnerPriceTemplate, exportLabPartnerPrices, getLabPartnerIndicators, getLabPartnerPendingSummary, getLabPartnerStatement, listLabPartnerAwaiting, approveLabPartnerResult, getLabPartnerCounts, listLabPartnerDone, listLabPartnerPending, listLabPartnerSent, receiveLabPartnerResult, rejectLabPartnerItem, returnLabPartnerResult, saveLabPartnerIndicators, sendLabPartnerSamples } from './lab-partner.api';
import { STALE_COUNTER_MS } from '../../shared/api/stale-time';
import type { ImportInput } from '../../shared/api/import-file';
import { toImportCommit } from './lab-partner-price-import-model';

/** Hàng đợi gửi mẫu là màn "treo" ở quầy kỹ thuật — tự làm mới 30 giây để thấy mẫu vừa lấy, như hàng đợi Xét nghiệm. */
const QUEUE_REFRESH_MS = 30_000;

export function useLabPartnerPendingQuery(params: ListLabPartnerQueueQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'lab-partner', 'pending', JSON.stringify(params)),
    queryFn: () => listLabPartnerPending(params),
    refetchInterval: QUEUE_REFRESH_MS,
  });
}

export function useLabPartnerSentQuery(params: ListLabPartnerQueueQuery, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'lab-partner', 'sent', JSON.stringify(params)),
    queryFn: () => listLabPartnerSent(params),
    enabled,
    refetchInterval: QUEUE_REFRESH_MS,
  });
}

/** Bảng kê mẫu gửi của một đối tác — tải khi mở tab "Mẫu đã gửi" và khi đổi bộ lọc; không tự làm mới (như sổ công nợ). */
export function useLabPartnerStatementQuery(supplierId: string, query: LabPartnerStatementQuery, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'lab-partner', 'statement', supplierId, JSON.stringify(query)),
    queryFn: () => getLabPartnerStatement(supplierId, query),
    enabled,
  });
}

/** Mẫu đang chờ kết quả của đối tác (dải số trên trang chi tiết đối tác). */
export function useLabPartnerPendingSummaryQuery(supplierId: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'lab-partner', 'pending-summary', supplierId),
    queryFn: () => getLabPartnerPendingSummary(supplierId),
    enabled,
  });
}

/** Ghi giá trả từ Excel: làm mới danh mục đối tác (cột "Dịch vụ"), dịch vụ kỹ thuật (form hiện giá trả) và hàng đợi gửi mẫu (giá theo cặp). */
export function useCommitLabPartnerPriceImportMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ImportInput) => toImportCommit(await commitLabPartnerPriceImport(input)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'lab-partner') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'technical-service') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'supplier') });
    },
  });
}

export function useDownloadLabPartnerPriceTemplateMutation() {
  return useMutation({ mutationFn: downloadLabPartnerPriceTemplate });
}

export function useExportLabPartnerPricesMutation() {
  return useMutation({ mutationFn: exportLabPartnerPrices });
}

/** Sau khi gửi, mẫu rời "Chờ gửi" sang "Đã gửi" và rời hàng đợi Xét nghiệm → làm mới cả hai. */
export function useSendLabPartnerSamplesMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SendLabPartnerSamplesRequest) => sendLabPartnerSamples(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'lab-partner') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'paraclinical', 'queue') });
    },
  });
}

/** Số đếm nhẹ cho chấm số ở menu: bác sĩ thấy ngay có kết quả đối tác chờ duyệt. Chỉ tải khi `enabled` (bật công tắc + có quyền xem). */
export function useLabPartnerCountsQuery(enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'lab-partner', 'counts'), staleTime: STALE_COUNTER_MS, queryFn: getLabPartnerCounts, enabled, refetchInterval: 60_000 });
}

/** Kết quả đối tác chờ bác sĩ duyệt (khối ở màn khám và Tổng quan bác sĩ); tự làm mới 30 giây, bị làm mới khi nhận/duyệt/trả lại (khoá bắt đầu bằng `lab-partner`). */
export function useLabPartnerAwaitingQuery(params: { encounterId?: string; mine?: boolean }, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'lab-partner', 'awaiting', JSON.stringify(params)), queryFn: () => listLabPartnerAwaiting(params), enabled, refetchInterval: QUEUE_REFRESH_MS });
}

export function useLabPartnerDoneQuery(params: ListLabPartnerQueueQuery, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'lab-partner', 'done', JSON.stringify(params)),
    queryFn: () => listLabPartnerDone(params),
    enabled,
    refetchInterval: QUEUE_REFRESH_MS,
  });
}

/** Mọi thao tác nhận/không nhận/duyệt/trả lại đổi trạng thái dòng gửi và dòng chỉ định → làm mới hàng đợi gửi mẫu, hàng đợi xét nghiệm và công nợ nhà cung cấp. */
function useRefreshAfterResultChange() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'lab-partner') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'paraclinical') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'supplier-debt') });
  };
}

export function useReceiveLabPartnerResultMutation() {
  const refresh = useRefreshAfterResultChange();
  return useMutation({ mutationFn: ({ file, data }: { file: File; data: ReceiveLabPartnerResultRequest }) => receiveLabPartnerResult(file, data), onSuccess: refresh });
}

export function useRejectLabPartnerItemMutation() {
  const refresh = useRefreshAfterResultChange();
  return useMutation({ mutationFn: ({ itemId, body }: { itemId: string; body: RejectLabPartnerItemRequest }) => rejectLabPartnerItem(itemId, body), onSuccess: refresh });
}

export function useApproveLabPartnerResultMutation() {
  const refresh = useRefreshAfterResultChange();
  return useMutation({ mutationFn: ({ itemId, body }: { itemId: string; body: ApproveLabPartnerResultRequest }) => approveLabPartnerResult(itemId, body), onSuccess: refresh });
}

/** Bảng chỉ số của một dịch vụ đã nhận kết quả (mở hộp thoại xem/duyệt); luôn đọc mới vì người khác có thể vừa nhập. */
export function useLabPartnerIndicatorsQuery(itemId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'lab-partner', 'indicators', itemId), queryFn: () => getLabPartnerIndicators(itemId), refetchOnWindowFocus: false });
}

/** Lưu số chỉ số gõ từ PDF → làm mới danh sách (cột "Chỉ số") và bảng chỉ số. */
export function useSaveLabPartnerIndicatorsMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, body }: { itemId: string; body: SaveLabPartnerIndicatorsRequest }) => saveLabPartnerIndicators(itemId, body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'lab-partner') }),
  });
}

export function useReturnLabPartnerResultMutation() {
  const refresh = useRefreshAfterResultChange();
  return useMutation({ mutationFn: ({ itemId, body }: { itemId: string; body: ReturnLabPartnerResultRequest }) => returnLabPartnerResult(itemId, body), onSuccess: refresh });
}
