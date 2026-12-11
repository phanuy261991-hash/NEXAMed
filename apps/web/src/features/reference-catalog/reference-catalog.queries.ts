import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateReferenceCatalogRequest,
  ReferenceCatalogCategory,
  UpdateReferenceCatalogRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { STALE_REFERENCE_MS } from '../../shared/api/stale-time';
import type { ImportInput } from '../../shared/api/import-file';
import {
  commitIngredientImport,
  createReferenceCatalogItem,
  deactivateReferenceCatalogItem,
  listReferenceCatalog,
  reactivateReferenceCatalogItem,
  updateReferenceCatalogItem,
} from './reference-catalog.api';

/** Dữ liệu do `clinic_admin` sửa qua UI quản lý — không `staleTime: Infinity`, invalidate sau mỗi mutation. */
export function useReferenceCatalogQuery(category: ReferenceCatalogCategory, includeInactive?: boolean, options?: { fresh?: boolean; enabled?: boolean }) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'reference-catalog', category, includeInactive ? 'all' : 'active'),
    queryFn: () => listReferenceCatalog(category, includeInactive),
    // `fresh`: màn QUẢN TRỊ danh mục luôn lấy bản mới nhất khi mở/focus (người khác có thể vừa sửa); nơi chỉ dùng làm tuỳ chọn thì cache.
    staleTime: options?.fresh ? 0 : STALE_REFERENCE_MS,
    // `enabled: false` cho người không có quyền xem danh mục (máy chủ trả 403) — danh mục chỉ là phần phụ của màn hình, không được gọi API biết trước sẽ bị từ chối.
    enabled: options?.enabled ?? true,
  });
}

function useInvalidateReferenceCatalog(category: ReferenceCatalogCategory) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reference-catalog', category) });
  };
}

export function useCreateReferenceCatalogItemMutation(category: ReferenceCatalogCategory) {
  const invalidate = useInvalidateReferenceCatalog(category);
  return useMutation({
    mutationFn: (body: CreateReferenceCatalogRequest) => createReferenceCatalogItem(body),
    onSuccess: invalidate,
  });
}

export function useUpdateReferenceCatalogItemMutation(category: ReferenceCatalogCategory) {
  const invalidate = useInvalidateReferenceCatalog(category);
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateReferenceCatalogRequest }) => updateReferenceCatalogItem(id, body),
    onSuccess: invalidate,
  });
}

/** Nhập Excel Hoạt chất: ghi cả lô trong một giao dịch ở máy chủ; thành công thì tải lại danh sách hoạt chất. */
export function useCommitIngredientImportMutation() {
  const invalidate = useInvalidateReferenceCatalog('ACTIVE_INGREDIENT');
  return useMutation({ mutationFn: (input: ImportInput) => commitIngredientImport(input), onSuccess: invalidate });
}

export function useDeactivateReferenceCatalogItemMutation(category: ReferenceCatalogCategory) {
  const invalidate = useInvalidateReferenceCatalog(category);
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => deactivateReferenceCatalogItem(id, version),
    onSuccess: invalidate,
  });
}

export function useReactivateReferenceCatalogItemMutation(category: ReferenceCatalogCategory) {
  const invalidate = useInvalidateReferenceCatalog(category);
  return useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) => reactivateReferenceCatalogItem(id, version),
    onSuccess: invalidate,
  });
}
