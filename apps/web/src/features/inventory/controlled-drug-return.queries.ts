import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateControlledDrugReturnRequest, DestroyControlledDrugReturnRequest, ListControlledDrugReturnsQuery } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import {
  createControlledDrugReturn,
  destroyControlledDrugReturn,
  exportControlledDrugReturns,
  getControlledDrugReturns,
  getReturnablePrescription,
  getReturnablePrescriptions,
} from './controlled-drug-return.api';

export function useControlledDrugReturnsQuery(query: ListControlledDrugReturnsQuery) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'controlled-return', 'list', JSON.stringify(query)), queryFn: () => getControlledDrugReturns(query) });
}

/** Đơn đã cấp còn thuốc nộp lại được, tìm ở máy chủ. */
export function useReturnablePrescriptionsQuery(q: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'controlled-return', 'prescriptions', q), queryFn: () => getReturnablePrescriptions(q || undefined), placeholderData: keepPreviousData });
}

export function useReturnablePrescriptionQuery(prescriptionId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'controlled-return', 'prescription', prescriptionId), queryFn: () => getReturnablePrescription(prescriptionId), enabled: prescriptionId !== '' });
}

function useInvalidateReturns() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'controlled-return') });
}

export function useCreateControlledDrugReturnMutation() {
  const invalidate = useInvalidateReturns();
  return useMutation({ mutationFn: (body: CreateControlledDrugReturnRequest) => createControlledDrugReturn(body), onSuccess: invalidate });
}

export function useDestroyControlledDrugReturnMutation() {
  const invalidate = useInvalidateReturns();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: DestroyControlledDrugReturnRequest }) => destroyControlledDrugReturn(id, body), onSuccess: invalidate });
}

export function useExportControlledDrugReturnsMutation() {
  return useMutation({ mutationFn: exportControlledDrugReturns });
}
