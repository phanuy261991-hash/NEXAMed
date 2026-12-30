import type {
  AmendProcedureRequest,
  ConfirmScreeningStepRequest,
  CreateInjectionRequest,
  CreatePregnancyContactRequest,
  ExportGynFollowUpsQuery,
  GynCareResponse,
  GynDueResponse,
  GynSupplyOptionsResponse,
  ListContraceptiveTypesResponse,
  ListGynFollowUpsQuery,
  ListGynFollowUpsResponse,
  ListPregnancyContactsResponse,
  ProcedureObservationInput,
  ProcedureView,
  SaveContraceptiveTypeRequest,
  SaveExternalContraceptiveRequest,
  SaveExternalScreeningRequest,
  SaveProcedureRequest,
  StopContraceptiveRequest,
  VoidGynCareEntryRequest,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';

const at = (id: string) => ({ params: { path: { id } } });

export async function getGynCare(patientId: string, encounterId?: string): Promise<GynCareResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{id}/gyn-care', { params: { path: { id: patientId }, query: { ...(encounterId ? { encounterId } : {}) } } })) as GynCareResponse;
}
export async function getGynDue(patientId: string): Promise<GynDueResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{id}/gyn-due', at(patientId))) as GynDueResponse;
}

export async function createExternalScreening(patientId: string, body: SaveExternalScreeningRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/patients/{id}/cervical-screenings', { ...at(patientId), body }));
}
export async function updateExternalScreening(id: string, body: SaveExternalScreeningRequest): Promise<void> {
  unwrap(await getApiClient().PUT('/api/v1/cervical-screenings/{id}', { ...at(id), body }));
}
export async function confirmScreeningStep(id: string, body: ConfirmScreeningStepRequest): Promise<void> {
  unwrap(await getApiClient().PUT('/api/v1/cervical-screenings/{id}/next-step', { ...at(id), body }));
}
export async function voidScreening(id: string, body: VoidGynCareEntryRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/cervical-screenings/{id}/void', { ...at(id), body }));
}

export async function createExternalContraceptive(patientId: string, body: SaveExternalContraceptiveRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/patients/{id}/contraceptive-uses', { ...at(patientId), body }));
}
export async function createInjection(patientId: string, body: CreateInjectionRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/patients/{id}/contraceptive-injections', { ...at(patientId), body }));
}
export async function stopContraceptive(id: string, body: StopContraceptiveRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/contraceptive-uses/{id}/stop', { ...at(id), body }));
}
export async function voidContraceptive(id: string, body: VoidGynCareEntryRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/contraceptive-uses/{id}/void', { ...at(id), body }));
}
export async function searchGynSupplies(q: string): Promise<GynSupplyOptionsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/gyn-supplies', { params: { query: { q } } })) as GynSupplyOptionsResponse;
}

export async function listContraceptiveTypes(): Promise<ListContraceptiveTypesResponse> {
  return unwrap(await getApiClient().GET('/api/v1/contraceptive-types', {})) as ListContraceptiveTypesResponse;
}
export async function createContraceptiveType(body: SaveContraceptiveTypeRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/contraceptive-types', { body }));
}
export async function updateContraceptiveType(id: string, body: SaveContraceptiveTypeRequest): Promise<void> {
  unwrap(await getApiClient().PUT('/api/v1/contraceptive-types/{id}', { ...at(id), body }));
}

export async function getProcedure(itemId: string): Promise<ProcedureView> {
  return unwrap(await getApiClient().GET('/api/v1/procedures/{id}', at(itemId))) as ProcedureView;
}
export async function saveProcedure(itemId: string, body: SaveProcedureRequest): Promise<ProcedureView> {
  return unwrap(await getApiClient().PUT('/api/v1/procedures/{id}', { ...at(itemId), body })) as ProcedureView;
}
export async function signProcedure(itemId: string, body: SaveProcedureRequest): Promise<ProcedureView> {
  return unwrap(await getApiClient().POST('/api/v1/procedures/{id}/sign', { ...at(itemId), body })) as ProcedureView;
}
export async function amendProcedure(itemId: string, body: AmendProcedureRequest): Promise<ProcedureView> {
  return unwrap(await getApiClient().POST('/api/v1/procedures/{id}/amend', { ...at(itemId), body })) as ProcedureView;
}
export async function addProcedureObservation(itemId: string, body: ProcedureObservationInput): Promise<ProcedureView> {
  return unwrap(await getApiClient().POST('/api/v1/procedures/{id}/observations', { ...at(itemId), body })) as ProcedureView;
}

export async function listGynFollowUps(query: ListGynFollowUpsQuery): Promise<ListGynFollowUpsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/gyn-follow-ups', { params: { query } })) as ListGynFollowUpsResponse;
}
export async function exportGynFollowUps(query: ExportGynFollowUpsQuery): Promise<void> {
  const params = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => typeof e[1] === 'string' && e[1] !== ''));
  await downloadFile(`/api/v1/gyn-follow-ups/export?${params.toString()}`, 'theo-doi-phu-khoa.xlsx');
}
export async function listGynContacts(patientId: string): Promise<ListPregnancyContactsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/gyn-follow-ups/{patientId}/contacts', { params: { path: { patientId } } })) as ListPregnancyContactsResponse;
}
export async function addGynContact(patientId: string, body: CreatePregnancyContactRequest): Promise<ListPregnancyContactsResponse> {
  return unwrap(await getApiClient().POST('/api/v1/gyn-follow-ups/{patientId}/contacts', { params: { path: { patientId } }, body })) as ListPregnancyContactsResponse;
}
