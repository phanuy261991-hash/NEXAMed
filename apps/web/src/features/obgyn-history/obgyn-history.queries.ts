import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SaveObgynHistoryRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import { getObgynHistory, saveObgynHistory } from './obgyn-history.api';

/** Chỉ gọi khi tài khoản có quyền xem. Lỗi KHÔNG chặn phần còn lại của trang — nơi gọi tự hiện báo lỗi cục bộ. */
export function useObgynHistoryQuery(patientId: string | undefined) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('patient_obgyn_history', 'read');
  return useQuery({
    queryKey: queryKey(tenantId, 'patient', 'obgyn-history', patientId),
    queryFn: () => getObgynHistory(patientId!),
    enabled: canRead && patientId !== undefined && patientId !== '',
  });
}

export function useSaveObgynHistoryMutation(patientId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveObgynHistoryRequest) => saveObgynHistory(patientId, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey(tenantId, 'patient', 'obgyn-history', patientId), saved);
    },
  });
}
