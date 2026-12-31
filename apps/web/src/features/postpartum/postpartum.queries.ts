import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AmendPostpartumExamRequest, CreatePostpartumContactRequest, PostpartumExamResponse, PostpartumFollowUpItem, SavePostpartumExamRequest, SavePostpartumScreeningRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import { addPostpartumContact, amendPostpartumExam, getPostpartumExam, listPostpartumContacts, listPostpartumFollowUps, listPostpartumVisits, savePostpartumExam, savePostpartumScreening } from './postpartum.api';

/** Điều dưỡng vừa ghi sàng lọc thì màn khám đang mở của bác sĩ phải tự thấy. */
const REFRESH_MS = 30_000;
/** Dưới 'encounter' nên "Hoàn tất khám" và gắn hồ sơ đều tự làm mới phiếu. */
const examKey = (tenantId: string, encounterId: string) => queryKey(tenantId, 'encounter', 'postpartum-exam', encounterId);

/** `enabled`: lượt Sản phụ khoa đã gắn hồ sơ thai kỳ; `applicable` trong kết quả mới cho biết có phải khám sau sinh. */
export function usePostpartumExamQuery(encounterId: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('antenatal_exam', 'read');
  return useQuery({
    queryKey: examKey(tenantId, encounterId),
    queryFn: () => getPostpartumExam(encounterId),
    enabled: enabled && canRead,
    refetchInterval: (query) => (query.state.data?.applicable && query.state.data.item?.signedAt == null ? REFRESH_MS : false),
  });
}

/** Lấy bản mới nhất khi người khác vừa sửa (409) hoặc sau khi đổi sinh hiệu. */
export function useReloadPostpartumExam(encounterId: string): () => Promise<PostpartumExamResponse> {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.fetchQuery({ queryKey: examKey(tenantId, encounterId), queryFn: () => getPostpartumExam(encounterId), staleTime: 0 });
}

function useStoreExam(encounterId: string): (saved: PostpartumExamResponse) => void {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return (saved) => {
    queryClient.setQueryData(examKey(tenantId, encounterId), saved);
    // Nuôi con đổi thì cảnh báo tránh thai đổi; câu 10 đổi thì nhãn ở hàng đợi đổi.
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'gyn-care') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'postpartum-visits') });
  };
}

export function useSavePostpartumExamMutation(encounterId: string) {
  return useMutation({
    mutationFn: ({ amendmentReason, ...body }: SavePostpartumExamRequest & Partial<AmendPostpartumExamRequest>) =>
      amendmentReason === undefined ? savePostpartumExam(encounterId, body) : amendPostpartumExam(encounterId, { ...body, amendmentReason }),
    onSuccess: useStoreExam(encounterId),
  });
}

export function useSavePostpartumScreeningMutation(encounterId: string) {
  return useMutation({ mutationFn: (body: SavePostpartumScreeningRequest) => savePostpartumScreening(encounterId, body), onSuccess: useStoreExam(encounterId) });
}

/** Các lần khám sau sinh của một lần sinh. */
export function usePostpartumVisitsQuery(patientId: string, careEpisodeId: string, enabled = true) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('antenatal_exam', 'read');
  return useQuery({ queryKey: queryKey(tenantId, 'postpartum-visits', careEpisodeId), queryFn: () => listPostpartumVisits(patientId, careEpisodeId), enabled: enabled && canRead });
}

const PAGE_SIZE = 50;
const PRINT_PAGE_SIZE = 200;

export function usePostpartumFollowUpsQuery(q: string) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'pregnancy-follow-up', 'postpartum', q),
    queryFn: ({ pageParam }) => listPostpartumFollowUps({ ...(q !== '' ? { q } : {}), offset: pageParam, limit: PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
}

/** Cả danh sách, để in. */
export function useAllPostpartumFollowUpsMutation() {
  return useMutation({
    mutationFn: async (q: string): Promise<{ items: PostpartumFollowUpItem[]; clinical: boolean }> => {
      const items: PostpartumFollowUpItem[] = [];
      let offset: number | null = 0;
      let clinical = false;
      while (offset !== null) {
        const page = await listPostpartumFollowUps({ ...(q !== '' ? { q } : {}), offset, limit: PRINT_PAGE_SIZE });
        items.push(...page.items);
        clinical = page.clinical;
        offset = page.nextOffset;
      }
      return { items, clinical };
    },
  });
}

export function usePostpartumContactsQuery(careEpisodeId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'pregnancy-follow-up', 'postpartum-contacts', careEpisodeId), queryFn: () => listPostpartumContacts(careEpisodeId) });
}

export function useAddPostpartumContactMutation(careEpisodeId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePostpartumContactRequest) => addPostpartumContact(careEpisodeId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'pregnancy-follow-up') }),
  });
}
