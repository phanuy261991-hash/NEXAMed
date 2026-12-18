import type {
  AdministerVaccinationRequest,
  GetVaccinationAdministerResponse,
  GetVaccinationQueueResponse,
  GetVaccinationStationsResponse,
  NotGivenVaccinationRequest,
  StartVaccinationSessionRequest,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b). */

export async function getVaccinationQueue(): Promise<GetVaccinationQueueResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-queue')) as GetVaccinationQueueResponse;
}

export async function getVaccinationStations(): Promise<GetVaccinationStationsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-queue/stations')) as GetVaccinationStationsResponse;
}

export async function startVaccinationSession(body: StartVaccinationSessionRequest): Promise<GetVaccinationStationsResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-queue/session', { body })) as GetVaccinationStationsResponse;
}

export async function claimVaccinationPatient(encounterId: string): Promise<GetVaccinationQueueResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-queue/encounters/{encounterId}/claim', { params: { path: { encounterId } } })) as GetVaccinationQueueResponse;
}

export async function releaseVaccinationPatient(encounterId: string): Promise<GetVaccinationQueueResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-queue/encounters/{encounterId}/release', { params: { path: { encounterId } } })) as GetVaccinationQueueResponse;
}

export async function getVaccinationAdminister(itemId: string, warehouseId?: string): Promise<GetVaccinationAdministerResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/vaccination-queue/items/{itemId}/administer', { params: { path: { itemId }, query: warehouseId ? { warehouseId } : {} } }),
  ) as GetVaccinationAdministerResponse;
}

export async function administerVaccination(itemId: string, body: AdministerVaccinationRequest): Promise<GetVaccinationQueueResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-queue/items/{itemId}/administer', { params: { path: { itemId } }, body })) as GetVaccinationQueueResponse;
}

export async function markVaccinationNotGiven(itemId: string, body: NotGivenVaccinationRequest): Promise<GetVaccinationQueueResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-queue/items/{itemId}/not-given', { params: { path: { itemId } }, body })) as GetVaccinationQueueResponse;
}
