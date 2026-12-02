import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateDrugRequest, DrugItemType, UpdateDrugRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import type { ImportInput } from '../../shared/api/import-file';
import { queryKey } from '../../shared/api/query-keys';
import { commitDrugImport, createDrug, getDrug, listDrugs, updateDrug } from './drug.api';

/** Dữ liệu do `clinic_admin` sửa qua UI quản lý — không `staleTime: Infinity`, invalidate sau mỗi mutation. */
export function useDrugsQuery(
  params: { q?: string; itemType?: DrugItemType; includeInactive?: boolean; prescriptionOnly?: boolean; sellableOnly?: boolean; limit?: number } = {},
  options: { enabled?: boolean } = {},
) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(
      tenantId,
      'drug',
      params.q ?? '',
      params.itemType ?? 'ANY',
      params.includeInactive ? 'all' : 'active',
      params.prescriptionOnly === undefined ? 'any' : String(params.prescriptionOnly),
      params.sellableOnly ? 'sellable' : 'all-items',
      params.limit === undefined ? 'no-limit' : `limit-${params.limit}`,
    ),
    queryFn: () =>
      listDrugs({
        q: params.q,
        itemType: params.itemType,
        includeInactive: params.includeInactive ?? false,
        prescriptionOnly: params.prescriptionOnly,
        sellableOnly: params.sellableOnly,
        limit: params.limit,
        cursor: undefined,
      }),
    // `limit` (#325): ô tìm thuốc chỉ cần vài chục kết quả đầu — kho nghìn mặt hàng không tải cả danh sách; kết quả kèm `totalCount` để báo "còn N kết quả khác". Không truyền = tải đủ như cũ.
    enabled: options.enabled ?? true,
  });
}

/** Số mặt hàng mỗi lô của Danh mục Thuốc & Vật tư — kho hàng nghìn mặt hàng không tải cả danh sách một lần (#325). */
const DRUG_PAGE_SIZE = 100;

/**
 * Danh mục Thuốc & Vật tư — cuộn tải theo lô, tìm/lọc ở máy chủ. `totalCount` (tổng số dòng khớp bộ lọc) chỉ có ở lô đầu. Cùng tiền tố khoá `drug` với `useDrugsQuery` nên mọi
 * mutation thuốc làm mới cả hai. Chỗ chọn thuốc khác (kê đơn, kho...) vẫn dùng `useDrugsQuery` tải đủ danh sách để chọn/tìm tại chỗ.
 */
export function useDrugsPageQuery(params: { q?: string; itemType?: DrugItemType; includeInactive?: boolean }) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'drug', 'page', params.q ?? '', params.itemType ?? 'ANY', params.includeInactive ? 'all' : 'active'),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) =>
      listDrugs({
        q: params.q,
        itemType: params.itemType,
        includeInactive: params.includeInactive ?? false,
        prescriptionOnly: undefined,
        sellableOnly: undefined,
        limit: DRUG_PAGE_SIZE,
        cursor: pageParam,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    // Giữ danh sách cũ trong lúc gõ tìm/đổi bộ lọc để bảng không nhấp nháy về khung xương.
    placeholderData: keepPreviousData,
  });
}

/** Chi tiết MỘT thuốc (kèm cấu hình "Cách kê liều") — dòng kê đơn đọc đơn vị liều, dung tích và liều mẫu từ đây (#267). `null` (dòng kê tự do) thì không gọi. */
export function useDrugQuery(drugId: string | null) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'drug', 'detail', drugId ?? ''),
    queryFn: () => getDrug(drugId!),
    enabled: drugId !== null,
    // Cấu hình thuốc hiếm đổi giữa buổi khám — giữ cache vài phút để mỗi dòng đơn không gọi lại.
    staleTime: 5 * 60_000,
  });
}

function useInvalidateDrugs() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'drug') });
}

export function useCreateDrugMutation() {
  const invalidate = useInvalidateDrugs();
  return useMutation({ mutationFn: (body: CreateDrugRequest) => createDrug(body), onSuccess: invalidate });
}

export function useUpdateDrugMutation() {
  const invalidate = useInvalidateDrugs();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateDrugRequest }) => updateDrug(id, body),
    onSuccess: invalidate,
  });
}

/** Commit nhập Excel — làm mới danh sách thuốc VÀ mọi danh mục dùng chung (có thể vừa tạo mới Đơn vị/Hãng/Hoạt chất...). */
export function useCommitDrugImportMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ImportInput) => commitDrugImport(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'drug') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reference-catalog') });
    },
  });
}
