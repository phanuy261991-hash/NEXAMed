import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { CancelVaccinationOrderItemRequest, GetVaccinationOrderResponse, SaveVaccinationOrderRequest, VaccinationQuickPackRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { cancelVaccinationItem, getVaccinationOrders, quickVaccinationPack, recordVaccinationOrderPrint, saveVaccinationDraft, signVaccinationDraft } from './vaccination-order.api';

/** Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a). */

export function useVaccinationOrdersQuery(encounterId: string, enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'vaccination-order', encounterId), queryFn: () => getVaccinationOrders(encounterId), enabled });
}

/** Mọi thao tác ghi trả lại toàn bộ chỉ định → đặt thẳng vào cache; tiền tiêm lẻ/gói vừa tạo đổi Thu ngân và gói tiêm của hồ sơ. */
function useApply(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return (data: GetVaccinationOrderResponse, touchesPacks = false) => {
    queryClient.setQueryData(queryKey(tenantId, 'vaccination-order', encounterId), data);
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'invoice') });
    if (touchesPacks) {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'vaccine-pack-patient') });
    }
  };
}

export function useSaveVaccinationDraftMutation(encounterId: string) {
  const apply = useApply(encounterId);
  return useMutation({ mutationFn: (body: SaveVaccinationOrderRequest) => saveVaccinationDraft(encounterId, body), onSuccess: (data) => apply(data) });
}

/** Lưu nháp rồi ký trong một thao tác ("In & ký phiếu chỉ định tiêm"). Ký lỗi thì nháp vẫn đã lưu — cache nhận bản nháp mới để không mất dữ liệu đang nhập. */
export function useSaveAndSignVaccinationMutation(encounterId: string) {
  const apply = useApply(encounterId);
  return useMutation({
    mutationFn: async (body: SaveVaccinationOrderRequest) => {
      const saved = await saveVaccinationDraft(encounterId, body);
      apply(saved);
      const draft = saved.orders.find((o) => o.status === 'DRAFT');
      if (!draft) throw new Error('Chưa có mũi nào để ký.');
      return signVaccinationDraft(encounterId, { version: draft.version });
    },
    onSuccess: (data) => apply(data, true),
  });
}

export function useQuickVaccinationPackMutation(encounterId: string) {
  const apply = useApply(encounterId);
  return useMutation({ mutationFn: (body: VaccinationQuickPackRequest) => quickVaccinationPack(encounterId, body), onSuccess: (data) => apply(data, true) });
}

export function useCancelVaccinationItemMutation(encounterId: string) {
  const apply = useApply(encounterId);
  return useMutation({
    mutationFn: (v: { orderId: string; itemId: string; body: CancelVaccinationOrderItemRequest }) => cancelVaccinationItem(encounterId, v.orderId, v.itemId, v.body),
    onSuccess: (data) => apply(data, true),
  });
}

export function usePrintVaccinationOrderMutation(encounterId: string) {
  return useMutation({ mutationFn: (orderId: string) => recordVaccinationOrderPrint(encounterId, orderId) });
}
