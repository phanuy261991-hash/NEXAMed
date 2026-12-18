import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AdministerVaccinationRequest, GetVaccinationQueueResponse, GetVaccinationStationsResponse, NotGivenVaccinationRequest, StartVaccinationSessionRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import {
  administerVaccination,
  claimVaccinationPatient,
  getVaccinationAdminister,
  getVaccinationQueue,
  getVaccinationStations,
  markVaccinationNotGiven,
  releaseVaccinationPatient,
  startVaccinationSession,
} from './vaccination-queue.api';

/** Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b). */

/** Hai bàn cùng phòng nhìn chung một hàng đợi — tự làm mới để thấy người mới vào / bàn khác vừa nhận. */
const QUEUE_REFRESH_MS = 15_000;

export function useVaccinationQueueQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccination-queue'), queryFn: getVaccinationQueue, refetchInterval: QUEUE_REFRESH_MS });
}

export function useVaccinationStationsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccination-stations'), queryFn: getVaccinationStations });
}

export function useVaccinationAdministerQuery(itemId: string, warehouseId: string | undefined) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccination-administer', itemId, warehouseId), queryFn: () => getVaccinationAdminister(itemId, warehouseId), staleTime: 0 });
}

/** Thao tác ghi trả lại hàng đợi mới → đặt thẳng vào cache; ghi mũi tiêm còn đổi tồn kho và chỉ định ở màn khám. */
function useApplyQueue() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return (data: GetVaccinationQueueResponse, touchesStock = false) => {
    queryClient.setQueryData(queryKey(tenantId, 'vaccination-queue'), data);
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-order') });
    if (touchesStock) void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-administer') });
  };
}

export function useStartVaccinationSessionMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: StartVaccinationSessionRequest) => startVaccinationSession(body),
    onSuccess: (data: GetVaccinationStationsResponse) => {
      queryClient.setQueryData(queryKey(tenantId, 'vaccination-stations'), data);
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-queue') });
    },
  });
}

export function useClaimVaccinationMutation() {
  const apply = useApplyQueue();
  return useMutation({ mutationFn: (encounterId: string) => claimVaccinationPatient(encounterId), onSuccess: (data) => apply(data) });
}

export function useReleaseVaccinationMutation() {
  const apply = useApplyQueue();
  return useMutation({ mutationFn: (encounterId: string) => releaseVaccinationPatient(encounterId), onSuccess: (data) => apply(data) });
}

export function useAdministerVaccinationMutation() {
  const apply = useApplyQueue();
  return useMutation({ mutationFn: (v: { itemId: string; body: AdministerVaccinationRequest }) => administerVaccination(v.itemId, v.body), onSuccess: (data) => apply(data, true) });
}

export function useNotGivenVaccinationMutation() {
  const apply = useApplyQueue();
  return useMutation({ mutationFn: (v: { itemId: string; body: NotGivenVaccinationRequest }) => markVaccinationNotGiven(v.itemId, v.body), onSuccess: (data) => apply(data) });
}
