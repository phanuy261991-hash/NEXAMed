import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CareEpisodeListResponse, CloseCareEpisodeRequest, OpenCareEpisodeRequest, ReopenCareEpisodeRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import { attachCareEpisodeEncounters, closeCareEpisode, detachCareEpisodeEncounter, getCareEpisodeFlags, listCareEpisodes, openCareEpisode, reopenCareEpisode } from './care-episode.api';

export type CareEpisodeAction =
  | { type: 'open'; body: OpenCareEpisodeRequest }
  | { type: 'close'; id: string; body: CloseCareEpisodeRequest }
  | { type: 'reopen'; id: string; body: ReopenCareEpisodeRequest }
  | { type: 'attach'; id: string; encounterIds: string[] }
  | { type: 'detach'; id: string; encounterId: string };

/** Người bệnh có giới tính nam không có hồ sơ thai kỳ nên không hỏi máy chủ. */
const mayHaveEpisode = (patient: { id: string; gender: string } | null): boolean => patient !== null && patient.gender !== 'male';

/** Danh sách hồ sơ; chỉ gọi khi có quyền `care_episode.read`. */
export function useCareEpisodesQuery(patient: { id: string; gender: string }) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('care_episode', 'read');
  return useQuery({
    queryKey: queryKey(tenantId, 'care-episode', patient.id, 'list'),
    queryFn: () => listCareEpisodes(patient.id),
    enabled: canRead && mayHaveEpisode(patient),
  });
}

/** Người bệnh đang có hồ sơ thai kỳ mở không — nhãn cho mọi người xem được hồ sơ bệnh nhân. Lỗi tải thì không hiện nhãn, không chặn trang. */
export function useHasOpenPregnancy(patient: { id: string; gender: string } | null): boolean {
  const { tenantId } = useAppConfig();
  const query = useQuery({
    queryKey: queryKey(tenantId, 'care-episode', patient?.id, 'flags'),
    queryFn: () => getCareEpisodeFlags(patient!.id),
    enabled: mayHaveEpisode(patient),
  });
  return query.data?.openKinds.includes('PREGNANCY') === true;
}

/** Mọi thao tác ghi: làm mới lượt khám TRƯỚC (liên kết hồ sơ nằm trên lượt khám) rồi mới đổi danh sách, để màn khám không nháy "chưa gắn" khi vừa mở hồ sơ. */
export function useCareEpisodeMutation(patientId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: CareEpisodeAction): Promise<CareEpisodeListResponse> => {
      switch (action.type) {
        case 'open':
          return openCareEpisode(patientId, action.body);
        case 'close':
          return closeCareEpisode(patientId, action.id, action.body);
        case 'reopen':
          return reopenCareEpisode(patientId, action.id, action.body);
        case 'attach':
          return attachCareEpisodeEncounters(patientId, action.id, { encounterIds: action.encounterIds });
        case 'detach':
          return detachCareEpisodeEncounter(patientId, action.id, { encounterId: action.encounterId });
      }
    },
    onSuccess: async (list) => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'care-episode', patientId, 'flags') });
      await queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter') });
      queryClient.setQueryData(queryKey(tenantId, 'care-episode', patientId, 'list'), list);
    },
  });
}

/** Người khác vừa sửa hồ sơ (409): tải lại danh sách để thao tác trên bản mới. */
export function useReloadCareEpisodes(patientId: string): () => Promise<void> {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'care-episode', patientId) });
}
