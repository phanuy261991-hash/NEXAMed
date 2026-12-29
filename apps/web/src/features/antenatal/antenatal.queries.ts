import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AmendAntenatalExamRequest, AntenatalRegisterQuery, CreatePregnancyContactRequest, MarkAntenatalMilestoneRequest, PregnancyFollowUpTab, SaveAntenatalExamRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import {
  addPregnancyContact,
  amendAntenatalExam,
  exportAntenatalRegister,
  getAntenatalExam,
  getAntenatalRegister,
  getAntenatalSchedule,
  listAntenatalMilestones,
  listAntenatalVisits,
  listPregnancyContacts,
  listPregnancyFollowUps,
  markAntenatalMilestone,
  saveAntenatalExam,
  saveAntenatalSchedule,
} from './antenatal.api';

/** Kết quả vừa duyệt ở phòng xét nghiệm, siêu âm phải tự hiện ở màn khám đang mở (cùng nhịp với phiếu chỉ định). */
const RESULTS_REFRESH_MS = 30_000;

/** `enabled`: lượt khám loại Sản phụ khoa. Khoá nằm dưới 'encounter' nên "Hoàn tất khám", đổi số thai, gắn hồ sơ đều tự làm mới phiếu. */
export function useAntenatalExamQuery(encounterId: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('antenatal_exam', 'read');
  return useQuery({ queryKey: queryKey(tenantId, 'encounter', 'antenatal-exam', encounterId), queryFn: () => getAntenatalExam(encounterId), enabled: enabled && canRead });
}

export function useAntenatalVisitsQuery(patientId: string, careEpisodeId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'encounter', 'antenatal-visits', careEpisodeId), queryFn: () => listAntenatalVisits(patientId, careEpisodeId) });
}

/** Khoá nằm dưới 'care-episode' của bệnh nhân nên đổi ngày dự sinh, đóng hồ sơ đều tự làm mới mốc. */
const milestoneKey = (tenantId: string, patientId: string, careEpisodeId: string) => queryKey(tenantId, 'care-episode', patientId, 'milestones', careEpisodeId);

export function useAntenatalMilestonesQuery(patientId: string, careEpisodeId: string | null) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('antenatal_exam', 'read');
  return useQuery({
    queryKey: milestoneKey(tenantId, patientId, careEpisodeId ?? ''),
    queryFn: () => listAntenatalMilestones(patientId, careEpisodeId!),
    enabled: canRead && careEpisodeId !== null,
    refetchInterval: RESULTS_REFRESH_MS,
  });
}

export function useMarkMilestoneMutation(patientId: string, careEpisodeId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ key, ...body }: MarkAntenatalMilestoneRequest & { key: string }) => markAntenatalMilestone(patientId, careEpisodeId, key, body),
    onSuccess: (saved) => queryClient.setQueryData(milestoneKey(tenantId, patientId, careEpisodeId), saved),
  });
}

const FOLLOW_UP_PAGE_SIZE = 50;

/** Nhiều người cùng gọi: mỗi 30 giây lấy lại để không gọi trùng. */
export function usePregnancyFollowUpsQuery(tab: PregnancyFollowUpTab, q: string) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'pregnancy-follow-up', 'list', tab, q),
    queryFn: ({ pageParam }) => listPregnancyFollowUps({ tab, ...(q !== '' ? { q } : {}), offset: pageParam, limit: FOLLOW_UP_PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: RESULTS_REFRESH_MS,
  });
}

export function usePregnancyContactsQuery(careEpisodeId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'pregnancy-follow-up', 'contacts', careEpisodeId), queryFn: () => listPregnancyContacts(careEpisodeId) });
}

export function useAddPregnancyContactMutation(careEpisodeId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePregnancyContactRequest) => addPregnancyContact(careEpisodeId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'pregnancy-follow-up') }),
  });
}

export function useAntenatalRegisterQuery(filter: AntenatalRegisterQuery, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'encounter', 'antenatal-register', filter.from, filter.to, filter.doctorId), queryFn: () => getAntenatalRegister(filter), enabled });
}

export function useExportAntenatalRegisterMutation() {
  return useMutation({ mutationFn: exportAntenatalRegister });
}

export function useAntenatalScheduleQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'antenatal-schedule'), queryFn: getAntenatalSchedule });
}

export function useSaveAntenatalScheduleMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveAntenatalSchedule,
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey(tenantId, 'antenatal-schedule'), saved);
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'care-episode') });
    },
  });
}

/** Phiếu và diễn biến đọc sinh hiệu, cân nặng trước mang thai: gọi sau khi một trong hai đổi. */
export function useInvalidateAntenatal(): () => Promise<void> {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all(['antenatal-exam', 'antenatal-visits'].map((key) => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter', key) })));
  };
}

export function useSaveAntenatalExamMutation(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ amendmentReason, ...body }: SaveAntenatalExamRequest & Partial<AmendAntenatalExamRequest>) =>
      amendmentReason === undefined ? saveAntenatalExam(encounterId, body) : amendAntenatalExam(encounterId, { ...body, amendmentReason }),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey(tenantId, 'encounter', 'antenatal-exam', encounterId), saved);
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'encounter', 'antenatal-visits') });
      // Cân nặng trước mang thai nằm ở hồ sơ thai kỳ: phiên bản hồ sơ đã tăng.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'care-episode') });
    },
  });
}
