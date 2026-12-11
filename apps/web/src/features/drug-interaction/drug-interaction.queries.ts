import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreateDrugInteractionRequest, DisableDrugInteractionRequest, UpdateDrugInteractionRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import type { ImportInput } from '../../shared/api/import-file';
import {
  commitInteractionImport,
  createDrugInteraction,
  deleteDrugInteraction,
  disableDrugInteraction,
  enableDrugInteraction,
  listDrugInteractions,
  updateDrugInteraction,
} from './drug-interaction.api';

/** Màn quản trị: luôn lấy bản mới khi mở/focus (người khác có thể vừa tạm tắt/sửa cặp). */
export function useDrugInteractionsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'drug-interaction'), queryFn: listDrugInteractions, staleTime: 0 });
}

function useInvalidateDrugInteractions() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'drug-interaction') });
}

export function useCreateDrugInteractionMutation() {
  const invalidate = useInvalidateDrugInteractions();
  return useMutation({ mutationFn: (body: CreateDrugInteractionRequest) => createDrugInteraction(body), onSuccess: invalidate });
}

export function useUpdateDrugInteractionMutation() {
  const invalidate = useInvalidateDrugInteractions();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: UpdateDrugInteractionRequest }) => updateDrugInteraction(id, body), onSuccess: invalidate });
}

export function useDeleteDrugInteractionMutation() {
  const invalidate = useInvalidateDrugInteractions();
  return useMutation({ mutationFn: ({ id, version }: { id: string; version: number }) => deleteDrugInteraction(id, version), onSuccess: invalidate });
}

export function useDisableDrugInteractionMutation() {
  const invalidate = useInvalidateDrugInteractions();
  return useMutation({ mutationFn: ({ id, body }: { id: string; body: DisableDrugInteractionRequest }) => disableDrugInteraction(id, body), onSuccess: invalidate });
}

/** Ghi cả lô trong một giao dịch ở máy chủ; thành công thì tải lại danh sách cặp. */
export function useCommitInteractionImportMutation() {
  const invalidate = useInvalidateDrugInteractions();
  return useMutation({ mutationFn: (input: ImportInput) => commitInteractionImport(input), onSuccess: invalidate });
}

export function useEnableDrugInteractionMutation() {
  const invalidate = useInvalidateDrugInteractions();
  return useMutation({ mutationFn: ({ id, version }: { id: string; version: number }) => enableDrugInteraction(id, version), onSuccess: invalidate });
}
