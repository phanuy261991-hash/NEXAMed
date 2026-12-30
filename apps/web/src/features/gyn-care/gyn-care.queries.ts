import { keepPreviousData, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type {
  AmendProcedureRequest,
  ConfirmScreeningStepRequest,
  CreateInjectionRequest,
  CreatePregnancyContactRequest,
  ExportGynFollowUpsQuery,
  ProcedureObservationInput,
  ProcedureView,
  SaveContraceptiveTypeRequest,
  SaveExternalContraceptiveRequest,
  SaveExternalScreeningRequest,
  SaveProcedureRequest,
  StopContraceptiveRequest,
  VoidGynCareEntryRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import * as api from './gyn-care.api';

/** `encounterId`: thủ thuật của lượt khám đang mở; vắng thì là các thủ thuật đã ký. */
export function useGynCareQuery(patientId: string, encounterId?: string, enabled = true) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('gyn_care', 'read');
  return useQuery({ queryKey: queryKey(tenantId, 'gyn-care', 'patient', patientId, encounterId ?? ''), queryFn: () => api.getGynCare(patientId, encounterId), enabled: enabled && canRead && patientId !== '' });
}

/** Người chỉ hẹn lịch: ngày cần hẹn, không có lý do. */
export function useGynDueQuery(patientId: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'gyn-care', 'due', patientId), queryFn: () => api.getGynDue(patientId), enabled });
}

const refreshCare = (client: QueryClient, tenantId: string) =>
  Promise.all([client.invalidateQueries({ queryKey: queryKey(tenantId, 'gyn-care') }), client.invalidateQueries({ queryKey: queryKey(tenantId, 'gyn-follow-up') })]);

export type GynCareAction =
  | { type: 'external-screening'; id: string | null; body: SaveExternalScreeningRequest }
  | { type: 'next-step'; id: string; body: ConfirmScreeningStepRequest }
  | { type: 'void-screening'; id: string; body: VoidGynCareEntryRequest }
  | { type: 'external-use'; body: SaveExternalContraceptiveRequest }
  | { type: 'injection'; body: CreateInjectionRequest }
  | { type: 'stop-use'; id: string; body: StopContraceptiveRequest }
  | { type: 'void-use'; id: string; body: VoidGynCareEntryRequest };

function send(patientId: string, a: GynCareAction): Promise<void> {
  switch (a.type) {
    case 'external-screening':
      return a.id === null ? api.createExternalScreening(patientId, a.body) : api.updateExternalScreening(a.id, a.body);
    case 'next-step':
      return api.confirmScreeningStep(a.id, a.body);
    case 'void-screening':
      return api.voidScreening(a.id, a.body);
    case 'external-use':
      return api.createExternalContraceptive(patientId, a.body);
    case 'injection':
      return api.createInjection(patientId, a.body);
    case 'stop-use':
      return api.stopContraceptive(a.id, a.body);
    case 'void-use':
      return api.voidContraceptive(a.id, a.body);
  }
}

export function useGynCareMutation(patientId: string) {
  const { tenantId } = useAppConfig();
  const client = useQueryClient();
  return useMutation({ mutationFn: (action: GynCareAction) => send(patientId, action), onSuccess: () => refreshCare(client, tenantId) });
}

export function useProcedureQuery(itemId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'gyn-care', 'procedure', itemId), queryFn: () => api.getProcedure(itemId) });
}

export type ProcedureAction =
  | { type: 'save'; body: SaveProcedureRequest }
  | { type: 'sign'; body: SaveProcedureRequest }
  | { type: 'amend'; body: AmendProcedureRequest }
  | { type: 'observe'; body: ProcedureObservationInput };

export function useProcedureMutation(itemId: string) {
  const { tenantId } = useAppConfig();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (a: ProcedureAction): Promise<ProcedureView> =>
      a.type === 'save' ? api.saveProcedure(itemId, a.body) : a.type === 'sign' ? api.signProcedure(itemId, a.body) : a.type === 'amend' ? api.amendProcedure(itemId, a.body) : api.addProcedureObservation(itemId, a.body),
    onSuccess: (saved, a) => {
      client.setQueryData(queryKey(tenantId, 'gyn-care', 'procedure', itemId), saved);
      void client.invalidateQueries({ queryKey: queryKey(tenantId, 'gyn-care', 'patient') });
      if (a.type !== 'sign' && a.type !== 'amend') return;
      // Ký xong: dòng chỉ định thành đã làm, dòng thời gian và biện pháp tránh thai đổi theo.
      void client.invalidateQueries({ queryKey: queryKey(tenantId, 'clinical-order') });
      void client.invalidateQueries({ queryKey: queryKey(tenantId, 'gyn-follow-up') });
    },
  });
}

export function useGynSuppliesQuery(q: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'gyn-supply', q), queryFn: () => api.searchGynSupplies(q), enabled, placeholderData: keepPreviousData });
}

export function useContraceptiveTypesQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'contraceptive-type'), queryFn: api.listContraceptiveTypes });
}
export function useSaveContraceptiveTypeMutation() {
  const { tenantId } = useAppConfig();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string | null; body: SaveContraceptiveTypeRequest }) => (id === null ? api.createContraceptiveType(body) : api.updateContraceptiveType(id, body)),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: queryKey(tenantId, 'contraceptive-type') }), client.invalidateQueries({ queryKey: queryKey(tenantId, 'gyn-care') })]),
  });
}

const PAGE_SIZE = 50;
const REFRESH_MS = 30_000;

/** Nhiều người cùng gọi: mỗi 30 giây lấy lại để không gọi trùng. */
export function useGynFollowUpsQuery(filter: ExportGynFollowUpsQuery) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'gyn-follow-up', 'list', JSON.stringify(filter)),
    queryFn: ({ pageParam }) => api.listGynFollowUps({ ...filter, offset: pageParam, limit: PAGE_SIZE }),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextOffset ?? undefined,
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
  });
}
export function useGynContactsQuery(patientId: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'gyn-follow-up', 'contacts', patientId), queryFn: () => api.listGynContacts(patientId) });
}
export function useAddGynContactMutation(patientId: string) {
  const { tenantId } = useAppConfig();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePregnancyContactRequest) => api.addGynContact(patientId, body),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKey(tenantId, 'gyn-follow-up') }),
  });
}
