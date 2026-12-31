import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ListMaternityPacksQuery, MaternityPackChangePreviewRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import * as api from './maternity-pack.api';

/** Khoá theo chi nhánh đang làm việc: tiền và danh sách khác nhau theo chi nhánh. */
function usePackKey() {
  const { tenantId } = useAppConfig();
  const branchId = useAuthStore((s) => s.user?.currentBranchId ?? undefined);
  return (...parts: (string | undefined)[]) => queryKey(tenantId, 'maternity-pack', branchId, ...parts);
}

export function useMaternityPackTemplatesQuery() {
  const key = usePackKey();
  return useQuery({ queryKey: key('templates'), queryFn: api.listMaternityPackTemplates, staleTime: 0 });
}

export function useMaternityPackListQuery(query: ListMaternityPacksQuery) {
  const key = usePackKey();
  return useQuery({ queryKey: key('list', query.tab, query.ended, query.q ?? ''), queryFn: () => api.listMaternityPacks(query), staleTime: 0, placeholderData: keepPreviousData });
}

export function useMaternityPackQuery(id: string) {
  const key = usePackKey();
  return useQuery({ queryKey: key('detail', id), queryFn: () => api.getMaternityPack(id), staleTime: 0 });
}

export function useMaternityPackContextQuery(patientId: string | null) {
  const key = usePackKey();
  return useQuery({ queryKey: key('context', patientId ?? undefined), queryFn: () => api.getMaternityPackContext(patientId!), enabled: patientId !== null, staleTime: 0 });
}

/** Gói đang dùng của người bệnh và các dòng của lượt khám đã tính vào gói. Lỗi tải thì các màn khác vẫn dùng được: máy chủ tự trừ lượt. */
export function usePatientMaternityPackQuery(patient: { id: string; gender: string } | null, encounterId?: string) {
  const key = usePackKey();
  const canRead = useHasPermission('maternity_pack', 'read');
  return useQuery({
    queryKey: key('patient', patient?.id, encounterId ?? ''),
    queryFn: () => api.getPatientMaternityPack(patient!.id, encounterId),
    enabled: canRead && patient !== null && patient.gender !== 'male',
    staleTime: 0,
  });
}

export function useMaternityPackChangePreviewQuery(id: string, body: MaternityPackChangePreviewRequest | null) {
  const key = usePackKey();
  return useQuery({ queryKey: key('change-preview', id, JSON.stringify(body)), queryFn: () => api.previewMaternityPackChange(id, body!), enabled: body !== null, staleTime: 0, retry: false });
}

export function useMaternityPackRefundPreviewQuery(id: string) {
  const key = usePackKey();
  return useQuery({ queryKey: key('refund-preview', id), queryFn: () => api.previewMaternityPackRefund(id), staleTime: 0, retry: false });
}

/** Mọi thao tác ghi của gói đi qua đây: gói còn hiện ở Thu ngân, phiếu chỉ định, hàng đợi và ví nên làm mới cùng lúc. */
export function useMaternityPackAction() {
  const { tenantId } = useAppConfig();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () => Promise.all(['maternity-pack', 'invoice', 'clinical-order', 'reception', 'care-episode', 'wallet'].map((k) => client.invalidateQueries({ queryKey: queryKey(tenantId, k) }))),
  });
}
