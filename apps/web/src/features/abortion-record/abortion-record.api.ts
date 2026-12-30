import type {
  AbortionEncounterResponse,
  AmendAbortionRecordRequest,
  CancelAbortionRecordRequest,
  CreatePregnancyContactRequest,
  ListAbortionFollowUpsQuery,
  ListAbortionFollowUpsResponse,
  ListPregnancyContactsResponse,
  PatientAbortionRecordsResponse,
  SaveAbortionRecordRequest,
  SaveAbortionSupportRequest,
  SignAbortionRecordRequest,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

const record = '/api/v1/encounters/{id}/abortion-record' as const;
const followUps = '/api/v1/abortion-follow-ups' as const;

export async function getAbortionRecord(id: string): Promise<AbortionEncounterResponse> {
  return unwrap(await getApiClient().GET(record, { params: { path: { id } } })) as AbortionEncounterResponse;
}

export async function saveAbortionRecord(id: string, body: SaveAbortionRecordRequest): Promise<AbortionEncounterResponse> {
  return unwrap(await getApiClient().PUT(record, { params: { path: { id } }, body })) as AbortionEncounterResponse;
}

/** Phần tư vấn và theo dõi: bác sĩ và điều dưỡng dùng chung đường này. */
export async function saveAbortionSupport(id: string, body: SaveAbortionSupportRequest): Promise<AbortionEncounterResponse> {
  return unwrap(await getApiClient().PUT(`${record}/support`, { params: { path: { id } }, body })) as AbortionEncounterResponse;
}

export async function signAbortionRecord(id: string, body: SignAbortionRecordRequest): Promise<AbortionEncounterResponse> {
  return unwrap(await getApiClient().POST(`${record}/sign`, { params: { path: { id } }, body })) as AbortionEncounterResponse;
}

export async function amendAbortionRecord(id: string, body: AmendAbortionRecordRequest): Promise<AbortionEncounterResponse> {
  return unwrap(await getApiClient().POST(`${record}/amend`, { params: { path: { id } }, body })) as AbortionEncounterResponse;
}

export async function cancelAbortionRecord(id: string, body: CancelAbortionRecordRequest): Promise<AbortionEncounterResponse> {
  return unwrap(await getApiClient().POST(`${record}/cancel`, { params: { path: { id } }, body })) as AbortionEncounterResponse;
}

export async function listPatientAbortionRecords(patientId: string): Promise<PatientAbortionRecordsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/abortion-records', { params: { path: { patientId } } })) as PatientAbortionRecordsResponse;
}

export async function listAbortionFollowUps(query: ListAbortionFollowUpsQuery): Promise<ListAbortionFollowUpsResponse> {
  return unwrap(await getApiClient().GET(followUps, { params: { query } })) as ListAbortionFollowUpsResponse;
}

export async function listAbortionContacts(id: string): Promise<ListPregnancyContactsResponse> {
  return unwrap(await getApiClient().GET(`${followUps}/{id}/contacts`, { params: { path: { id } } })) as ListPregnancyContactsResponse;
}

export async function addAbortionContact(id: string, body: CreatePregnancyContactRequest): Promise<ListPregnancyContactsResponse> {
  return unwrap(await getApiClient().POST(`${followUps}/{id}/contacts`, { params: { path: { id } }, body })) as ListPregnancyContactsResponse;
}
