import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AbortionEncounterResponse, AmendAbortionRecordRequest, CancelAbortionRecordRequest, CreatePregnancyContactRequest, ListAbortionFollowUpsQuery, SaveAbortionRecordRequest, SaveAbortionSupportRequest, SignAbortionRecordRequest } from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { queryKey } from '../../shared/api/query-keys';
import { useHasPermission } from '../auth/usePermission';
import { addAbortionContact, amendAbortionRecord, cancelAbortionRecord, getAbortionRecord, listAbortionContacts, listAbortionFollowUps, listPatientAbortionRecords, saveAbortionRecord, saveAbortionSupport, signAbortionRecord } from './abortion-record.api';

/** `enabled`: lượt khám loại Sản phụ khoa. Khoá nằm dưới 'encounter' nên "Hoàn tất khám" tự làm mới. */
export function useAbortionRecordQuery(encounterId: string, enabled: boolean) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('patient_obgyn_history', 'read');
  return useQuery({ queryKey: queryKey(tenantId, 'encounter', 'abortion-record', encounterId), queryFn: () => getAbortionRecord(encounterId), enabled: enabled && canRead });
}

export type AbortionAction =
  | { type: 'save'; body: SaveAbortionRecordRequest }
  | { type: 'support'; body: SaveAbortionSupportRequest }
  | { type: 'sign'; body: SignAbortionRecordRequest }
  | { type: 'amend'; body: AmendAbortionRecordRequest }
  | { type: 'cancel'; body: CancelAbortionRecordRequest };

function send(encounterId: string, action: AbortionAction): Promise<AbortionEncounterResponse> {
  switch (action.type) {
    case 'save':
      return saveAbortionRecord(encounterId, action.body);
    case 'support':
      return saveAbortionSupport(encounterId, action.body);
    case 'sign':
      return signAbortionRecord(encounterId, action.body);
    case 'amend':
      return amendAbortionRecord(encounterId, action.body);
    case 'cancel':
      return cancelAbortionRecord(encounterId, action.body);
  }
}

export function useAbortionRecordMutation(encounterId: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (action: AbortionAction) => send(encounterId, action),
    onSuccess: (saved, action) => {
      queryClient.setQueryData(queryKey(tenantId, 'encounter', 'abortion-record', encounterId), saved);
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'abortion-record') });
      // Ký xong thì máy chủ đóng hồ sơ thai kỳ và ghi thêm một lần mang thai vào tiền sử.
      if (action.type === 'sign') {
        void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'care-episode') });
        void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'patient', 'obgyn-history') });
      }
    },
  });
}

export function usePatientAbortionRecordsQuery(patientId: string) {
  const { tenantId } = useAppConfig();
  const canRead = useHasPermission('patient_obgyn_history', 'read');
  return useQuery({ queryKey: queryKey(tenantId, 'abortion-record', 'patient', patientId), queryFn: () => listPatientAbortionRecords(patientId), enabled: canRead });
}

export function useAbortionFollowUpsQuery(tab: ListAbortionFollowUpsQuery['tab']) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'abortion-record', 'follow-ups', tab), queryFn: () => listAbortionFollowUps({ tab }) });
}

export function useAbortionContactsQuery(id: string) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'abortion-record', 'contacts', id), queryFn: () => listAbortionContacts(id) });
}

export function useAddAbortionContactMutation(id: string) {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePregnancyContactRequest) => addAbortionContact(id, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'abortion-record') }),
  });
}

/** Tab "Khám lại sau phá thai": người ghi hồ sơ hoặc người được xem thông tin hạn chế. Máy chủ vẫn lọc từng người bệnh. */
export function useCanSeeAbortionFollowUps(): boolean {
  const canUpdate = useHasPermission('abortion_record', 'update');
  const canReadRestricted = useHasPermission('restricted_info', 'read');
  return canUpdate || canReadRestricted;
}
