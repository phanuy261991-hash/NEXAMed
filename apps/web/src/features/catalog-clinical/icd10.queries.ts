import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { addRestrictedIcd10, listIcd10Chapters, listIcd10Codes, listIcd10Groups, listLongTermDiseases, listRestrictedIcd10, removeRestrictedIcd10, searchIcd10 } from './icd10.api';

/** Danh mục ICD-10 read-only (S3-01) — `staleTime: Infinity`, không có mutation nào invalidate. */
export function useIcd10ChaptersQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'icd10', 'chapters'),
    queryFn: listIcd10Chapters,
    staleTime: Infinity,
  });
}

/** Chỉ gọi khi đã chọn Chương (`enabled`) — cascade cột 2. */
export function useIcd10GroupsQuery(chapterCode: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'icd10', 'groups', chapterCode),
    queryFn: () => listIcd10Groups(chapterCode),
    enabled: chapterCode !== '',
    staleTime: Infinity,
  });
}

/** Chỉ gọi khi đã chọn Nhóm (`enabled`) — cascade cột 3. */
export function useIcd10CodesQuery(groupCode: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'icd10', 'codes', groupCode),
    queryFn: () => listIcd10Codes(groupCode),
    enabled: groupCode !== '',
    staleTime: Infinity,
  });
}

/** Phụ lục VII, Thông tư 26/2025 — danh mục cố định theo bản phần mềm. */
export function useLongTermDiseasesQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'icd10', 'long-term-diseases'),
    queryFn: listLongTermDiseases,
    staleTime: Infinity,
  });
}

/** Danh mục "Mã bệnh hạn chế xem" (#373): khác các danh mục trên, phòng khám thêm bớt được. */
export function useRestrictedIcd10Query() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'restricted-icd10'), queryFn: listRestrictedIcd10 });
}
/** Đổi danh sách là đổi luôn cái gì bị che, nên làm mới mọi dữ liệu đang giữ. */
function useRestrictedIcd10Mutation(mutationFn: (value: string) => Promise<void>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn, onSuccess: () => queryClient.invalidateQueries() });
}
export const useAddRestrictedIcd10Mutation = () => useRestrictedIcd10Mutation(addRestrictedIcd10);
export const useRemoveRestrictedIcd10Mutation = () => useRestrictedIcd10Mutation(removeRestrictedIcd10);

/** Ô tìm nhanh, bỏ qua cascade — gọi component nên tự `useDebouncedValue(q, 300)` trước khi truyền vào đây. */
export function useIcd10SearchQuery(q: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'icd10', 'search', q),
    queryFn: () => searchIcd10(q),
    enabled: q.trim() !== '',
    staleTime: Infinity,
  });
}