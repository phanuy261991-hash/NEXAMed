import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SaveBirthHistoryRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import { getBirthHistory, saveBirthHistory } from './birth-history.api';

/** Tiền sử sinh của một bệnh nhân; chỉ gọi khi tài khoản có quyền xem (`patient_birth_history.read`). Lỗi KHÔNG chặn phần còn lại của trang — nơi gọi tự hiện báo lỗi cục bộ. */
export function useBirthHistoryQuery(patientId: string | undefined) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('patient_birth_history', 'read');
  return useQuery({
    queryKey: queryKey(tenantId, 'patient', 'birth-history', patientId),
    queryFn: () => getBirthHistory(patientId!),
    enabled: canRead && patientId !== undefined && patientId !== '',
  });
}

export function useSaveBirthHistoryMutation(patientId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SaveBirthHistoryRequest) => saveBirthHistory(patientId, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(queryKey(tenantId, 'patient', 'birth-history', patientId), saved);
    },
  });
}
