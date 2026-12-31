import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CareEpisodeListResponse, CloseCareEpisodeRequest, CreateBirthEpisodeRequest, OpenCareEpisodeRequest, PregnancyTag, RegisterInfantRequest, ReopenCareEpisodeRequest, SavePregnancyRiskRequest, UpdatePregnancyEpisodeRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import {
  attachCareEpisodeEncounters,
  closeCareEpisode,
  detachCareEpisodeEncounter,
  getCareEpisodeFlags,
  listCareEpisodes,
  openCareEpisode,
  recordBirthEpisode,
  registerInfant,
  reopenCareEpisode,
  savePregnancyRisk,
  updatePregnancyEpisode,
} from './care-episode.api';

export type CareEpisodeAction =
  | { type: 'open'; body: OpenCareEpisodeRequest }
  | { type: 'birth'; body: CreateBirthEpisodeRequest }
  | { type: 'pregnancy'; id: string; body: UpdatePregnancyEpisodeRequest }
  | { type: 'risk'; id: string; body: SavePregnancyRiskRequest }
  | { type: 'register-infant'; id: string; infantId: string; body: RegisterInfantRequest }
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

/** Tuổi thai và mức nguy cơ của hồ sơ thai kỳ đang mở, cho mọi người xem được hồ sơ bệnh nhân; `null` = không có. Lỗi tải thì không hiện nhãn, không chặn trang. */
export function usePregnancyTag(patient: { id: string; gender: string } | null): PregnancyTag | null {
  const { tenantId } = useAppConfig();
  const query = useQuery({
    queryKey: queryKey(tenantId, 'care-episode', patient?.id, 'flags'),
    queryFn: () => getCareEpisodeFlags(patient!.id),
    enabled: mayHaveEpisode(patient),
  });
  return query.data?.pregnancy ?? null;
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
        case 'birth':
          return recordBirthEpisode(patientId, action.body);
        case 'pregnancy':
          return updatePregnancyEpisode(patientId, action.id, action.body);
        case 'risk':
          return savePregnancyRisk(patientId, action.id, action.body);
        case 'register-infant':
          return registerInfant(patientId, action.id, action.infantId, action.body);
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
      // Kết thúc, mở lại đổi Tiền sử sản phụ khoa; tuổi thai còn nằm ở hàng đợi và phiếu chỉ định.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'patient', 'obgyn-history', patientId) });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinical-order') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'maternity-pack') });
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
