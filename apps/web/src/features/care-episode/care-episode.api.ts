import type {
  AttachCareEpisodeEncountersRequest,
  CareEpisodeFlagsResponse,
  CareEpisodeListResponse,
  CloseCareEpisodeRequest,
  DetachCareEpisodeEncounterRequest,
  OpenCareEpisodeRequest,
  ReopenCareEpisodeRequest,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Hồ sơ quản lý dài hạn của bệnh nhân (thai kỳ, docs/DECISIONS.md #359) — chung cả công ty. Mọi thao tác ghi trả lại danh sách mới. */
export async function getCareEpisodeFlags(patientId: string): Promise<CareEpisodeFlagsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/care-episode-flags', { params: { path: { patientId } } })) as CareEpisodeFlagsResponse;
}

export async function listCareEpisodes(patientId: string): Promise<CareEpisodeListResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/care-episodes', { params: { path: { patientId } } })) as CareEpisodeListResponse;
}

export async function openCareEpisode(patientId: string, body: OpenCareEpisodeRequest): Promise<CareEpisodeListResponse> {
  return unwrap(await getApiClient().POST('/api/v1/patients/{patientId}/care-episodes', { params: { path: { patientId } }, body })) as CareEpisodeListResponse;
}

export async function closeCareEpisode(patientId: string, id: string, body: CloseCareEpisodeRequest): Promise<CareEpisodeListResponse> {
  return unwrap(await getApiClient().POST('/api/v1/patients/{patientId}/care-episodes/{id}/close', { params: { path: { patientId, id } }, body })) as CareEpisodeListResponse;
}

export async function reopenCareEpisode(patientId: string, id: string, body: ReopenCareEpisodeRequest): Promise<CareEpisodeListResponse> {
  return unwrap(await getApiClient().POST('/api/v1/patients/{patientId}/care-episodes/{id}/reopen', { params: { path: { patientId, id } }, body })) as CareEpisodeListResponse;
}

export async function attachCareEpisodeEncounters(patientId: string, id: string, body: AttachCareEpisodeEncountersRequest): Promise<CareEpisodeListResponse> {
  return unwrap(await getApiClient().POST('/api/v1/patients/{patientId}/care-episodes/{id}/attach', { params: { path: { patientId, id } }, body })) as CareEpisodeListResponse;
}

export async function detachCareEpisodeEncounter(patientId: string, id: string, body: DetachCareEpisodeEncounterRequest): Promise<CareEpisodeListResponse> {
  return unwrap(await getApiClient().POST('/api/v1/patients/{patientId}/care-episodes/{id}/detach', { params: { path: { patientId, id } }, body })) as CareEpisodeListResponse;
}
