import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateExternalMedicationRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { createExternalMedication, getCurrentMedications, searchExternalMedicationOptions, stopExternalMedication } from './current-medication.api';

/** Danh sách "Thuốc đang dùng" — luôn lấy bản mới khi mở (đơn vừa ký ở lượt khám khác, người khác vừa nhập thuốc ngoài). */
export function useCurrentMedicationsQuery(patientId: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'current-medication', patientId), queryFn: () => getCurrentMedications(patientId), enabled, staleTime: 0 });
}

/** Gợi ý "Thuốc hoặc hoạt chất" — chỉ gọi khi đã gõ từ 2 ký tự. */
export function useExternalMedicationOptionsQuery(patientId: string, q: string) {
  const { tenantId } = useAppConfig();
  const term = q.trim();
  return useQuery({
    queryKey: queryKey(tenantId, 'current-medication-options', patientId, term),
    queryFn: () => searchExternalMedicationOptions(patientId, term),
    enabled: term.length >= 2,
    placeholderData: keepPreviousData,
  });
}

/** Thêm/ngừng thuốc làm đổi cả danh sách lẫn cảnh báo tương tác của đơn đang kê → `onChanged` để nơi gọi tải lại màn khám. */
function useInvalidateCurrentMedications(patientId: string, onChanged?: () => void) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return async () => {
    await queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'current-medication', patientId) });
    onChanged?.();
  };
}

export function useCreateExternalMedicationMutation(patientId: string, onChanged?: () => void) {
  const invalidate = useInvalidateCurrentMedications(patientId, onChanged);
  return useMutation({ mutationFn: (body: CreateExternalMedicationRequest) => createExternalMedication(patientId, body), onSuccess: invalidate });
}

export function useStopExternalMedicationMutation(patientId: string, onChanged?: () => void) {
  const invalidate = useInvalidateCurrentMedications(patientId, onChanged);
  return useMutation({ mutationFn: ({ id, version }: { id: string; version: number }) => stopExternalMedication(patientId, id, { version }), onSuccess: invalidate });
}
