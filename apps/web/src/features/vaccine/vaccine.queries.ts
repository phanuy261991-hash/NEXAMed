import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  CreateVaccinePackTemplateRequest,
  CreateVaccineRequest,
  LinkVaccineProductRequest,
  ReplaceVaccineDosesRequest,
  UpdateVaccinePackTemplateRequest,
  UpdateVaccineRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import {
  createVaccine,
  createVaccinePackTemplate,
  linkVaccineProduct,
  listVaccinePackTemplates,
  listVaccines,
  replaceVaccineDoses,
  unlinkVaccineProduct,
  updateVaccine,
  updateVaccinePackTemplate,
} from './vaccine.api';

/** Màn quản trị: luôn lấy bản mới khi mở/focus (người khác có thể vừa sửa lịch mũi). Chỉ gọi khi gói "Tiêm chủng" đã bật (`enabled`). */
export function useVaccinesQuery(options: { enabled?: boolean } = {}) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine'), queryFn: listVaccines, staleTime: 0, enabled: options.enabled ?? true });
}

function useInvalidateVaccines() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    // Tên gửi đi và kháng nguyên quyết định mũi tiêm nào còn thiếu dữ liệu liên thông (#353).
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccination-interop', 'submissions') });
    return queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine') });
  };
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

/** Gói tiêm mẫu (#341 lát 3a) — khoá con của 'vaccine' nên sửa danh mục vắc-xin (lịch, sản phẩm) cũng làm mới màn gói. */
export function useVaccinePackTemplatesQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccine', 'pack-templates'), queryFn: listVaccinePackTemplates, staleTime: 0 });
}

export function useCreateVaccinePackTemplateMutation() {
  const invalidate = useInvalidateVaccines();
  return useMutation({ mutationFn: (body: CreateVaccinePackTemplateRequest) => createVaccinePackTemplate(body), onSuccess: invalidate });
}

export function useUpdateVaccinePackTemplateMutation() {
  const invalidate = useInvalidateVaccines();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateVaccinePackTemplateRequest }) => updateVaccinePackTemplate(id, body), onSuccess: invalidate });
}
