import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateVaccineRequest, LinkVaccineProductRequest, ReplaceVaccineDosesRequest, UpdateVaccineRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { createVaccine, linkVaccineProduct, listVaccines, replaceVaccineDoses, unlinkVaccineProduct, updateVaccine } from './vaccine.api';

/** Màn quản trị: luôn lấy bản mới khi mở/focus (người khác có thể vừa sửa lịch mũi). Chỉ gọi khi gói "Tiêm chủng" đã bật (`enabled`). */
export function useVaccinesQuery(options: { enabled?: boolean } = {}) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine'), queryFn: listVaccines, staleTime: 0, enabled: options.enabled ?? true });
}

function useInvalidateVaccines() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine') });
}

export function useCreateVaccineMutation() {
  const invalidate = useInvalidateVaccines();
  return useMutation({ mutationFn: (body: CreateVaccineRequest) => createVaccine(body), onSuccess: invalidate });
}

export function useUpdateVaccineMutation() {
  const invalidate = useInvalidateVaccines();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateVaccineRequest }) => updateVaccine(id, body), onSuccess: invalidate });
}

export function useReplaceVaccineDosesMutation() {
  const invalidate = useInvalidateVaccines();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: ReplaceVaccineDosesRequest }) => replaceVaccineDoses(id, body), onSuccess: invalidate });
}

export function useLinkVaccineProductMutation() {
  const invalidate = useInvalidateVaccines();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: LinkVaccineProductRequest }) => linkVaccineProduct(id, body), onSuccess: invalidate });
}

export function useUnlinkVaccineProductMutation() {
  const invalidate = useInvalidateVaccines();
  return useMutation({ mutationFn: ({ id, drugId }: { id: string; drugId: string }) => unlinkVaccineProduct(id, drugId), onSuccess: invalidate });
}
