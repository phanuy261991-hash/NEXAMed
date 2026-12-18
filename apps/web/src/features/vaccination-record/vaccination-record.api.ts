import type {
  AmendVaccinationRecordRequest,
  CompleteVaccinationObservationRequest,
  CompleteVaccinationObservationResponse,
  CreateExternalVaccinationRequest,
  GetVaccinationBookResponse,
  GetVaccinationWatchResponse,
  VaccinationConfirmation,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Theo dõi sau tiêm + sổ tiêm ở hồ sơ (docs/DECISIONS.md #341 lát 4c). `roomId` bỏ trống = phòng đang trực, `ALL` = tất cả phòng tiêm. */

export async function getVaccinationWatch(roomId?: string): Promise<GetVaccinationWatchResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-watch', { params: { query: roomId ? { roomId } : {} } })) as GetVaccinationWatchResponse;
}

export async function completeVaccinationObservation(recordId: string, body: CompleteVaccinationObservationRequest, roomId?: string): Promise<CompleteVaccinationObservationResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/vaccination-watch/records/{recordId}/complete', { params: { path: { recordId }, query: roomId ? { roomId } : {} }, body }),
  ) as CompleteVaccinationObservationResponse;
}

export async function getVaccinationConfirmation(recordId: string): Promise<VaccinationConfirmation> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-records/{recordId}/confirmation', { params: { path: { recordId } } })) as VaccinationConfirmation;
}

export async function getVaccinationBook(patientId: string): Promise<GetVaccinationBookResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-records/patient/{patientId}', { params: { path: { patientId } } })) as GetVaccinationBookResponse;
}

export async function createExternalVaccination(patientId: string, body: CreateExternalVaccinationRequest): Promise<GetVaccinationBookResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-records/patient/{patientId}', { params: { path: { patientId } }, body })) as GetVaccinationBookResponse;
}

export async function amendVaccinationRecord(recordId: string, body: AmendVaccinationRecordRequest): Promise<GetVaccinationBookResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-records/{recordId}/amend', { params: { path: { recordId } }, body })) as GetVaccinationBookResponse;
}
