import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AmendVaccinationRecordRequest, CompleteVaccinationObservationRequest, CreateExternalVaccinationRequest, GetVaccinationBookResponse } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { amendVaccinationRecord, completeVaccinationObservation, createExternalVaccination, getVaccinationBook, getVaccinationWatch } from './vaccination-record.api';

/** Theo dõi sau tiêm + sổ tiêm ở hồ sơ (docs/DECISIONS.md #341 lát 4c). */

/** Nhiều bàn cùng theo dõi — tự làm mới để thấy mũi vừa ghi / vừa hoàn thành ở máy khác. */
const WATCH_REFRESH_MS = 15_000;

export function useVaccinationWatchQuery(roomId: string | undefined) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccination-watch', roomId ?? 'DEFAULT'), queryFn: () => getVaccinationWatch(roomId), refetchInterval: WATCH_REFRESH_MS });
}

export function useCompleteVaccinationObservationMutation(roomId: string | undefined) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { recordId: string; body: CompleteVaccinationObservationRequest }) => completeVaccinationObservation(v.recordId, v.body, roomId),
    onSuccess: (data) => {
      queryClient.setQueryData(queryKey(tenantId, 'vaccination-watch', roomId ?? 'DEFAULT'), data.watch);
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-book') });
    },
  });
}

export function useVaccinationBookQuery(patientId: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccination-book', patientId), queryFn: () => getVaccinationBook(patientId), enabled });
}

function useApplyBook(patientId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return (data: GetVaccinationBookResponse) => queryClient.setQueryData(queryKey(tenantId, 'vaccination-book', patientId), data);
}

export function useCreateExternalVaccinationMutation(patientId: string) {
  const apply = useApplyBook(patientId);
  return useMutation({ mutationFn: (body: CreateExternalVaccinationRequest) => createExternalVaccination(patientId, body), onSuccess: apply });
}

export function useAmendVaccinationRecordMutation(patientId: string) {
  const apply = useApplyBook(patientId);
  return useMutation({ mutationFn: (v: { recordId: string; body: AmendVaccinationRecordRequest }) => amendVaccinationRecord(v.recordId, v.body), onSuccess: apply });
}
