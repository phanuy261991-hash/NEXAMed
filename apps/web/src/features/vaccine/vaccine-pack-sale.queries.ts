import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CancelVaccinePackRequest, CreateVaccinePackRequest, ListVaccinePacksQuery, UpdateVaccinePackRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useAuthStore } from '../auth/auth.store';
import { cancelVaccinePack, createVaccinePack, getVaccinePackOtherDoses, getVaccinePackSaleCatalog, listVaccinePacks, updateVaccinePack } from './vaccine-pack-sale.api';

/** Khoá theo chi nhánh đang làm việc — đổi chi nhánh thì danh sách tải lại, không lẫn gói của chi nhánh trước. */
function usePackKey() {
  const { tenantId } = useAppConfig();
  const branchId = useAuthStore((s) => s.user?.currentBranchId ?? undefined);
  return (...parts: (string | undefined)[]) => queryKey(tenantId, 'vaccine-pack', branchId, ...parts);
}

/** Gói mẫu + vắc-xin + giá sản phẩm hôm nay; lấy bản mới khi mở/focus (giá, gói mẫu có thể vừa đổi). */
export function useVaccinePackSaleCatalogQuery() {
  const key = usePackKey();
  return useQuery({ queryKey: key('catalog'), queryFn: getVaccinePackSaleCatalog, staleTime: 0 });
}

export function useVaccinePackOtherDosesQuery(patientId: string | null, excludePackId?: string) {
  const key = usePackKey();
  return useQuery({
    queryKey: key('other-doses', patientId ?? undefined, excludePackId),
    queryFn: () => getVaccinePackOtherDoses(patientId!, excludePackId),
    enabled: patientId !== null,
  });
}

export function useVaccinePackListQuery(query: ListVaccinePacksQuery) {
  const key = usePackKey();
  return useQuery({ queryKey: key('list', query.tab, query.q ?? ''), queryFn: () => listVaccinePacks(query), staleTime: 0, placeholderData: (prev) => prev });
}

function useInvalidatePacks() {
  const { tenantId } = useAppConfig();
  const key = usePackKey();
  const queryClient = useQueryClient();
  // Gói chờ thu cũng là hoá đơn chờ thu ở Thu ngân → làm mới cả danh sách hoá đơn đang mở.
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: key() }), queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice') })]);
}

export function useCreateVaccinePackMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({ mutationFn: (body: CreateVaccinePackRequest) => createVaccinePack(body), onSuccess: invalidate });
}

export function useUpdateVaccinePackMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateVaccinePackRequest }) => updateVaccinePack(id, body), onSuccess: invalidate });
}

export function useCancelVaccinePackMutation() {
  const invalidate = useInvalidatePacks();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: CancelVaccinePackRequest }) => cancelVaccinePack(id, body), onSuccess: invalidate });
}
