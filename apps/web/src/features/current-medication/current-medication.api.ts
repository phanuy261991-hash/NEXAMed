import type { CreateExternalMedicationRequest, CurrentMedicationsResponse, ExternalMedication, ExternalMedicationOptionsResponse, StopExternalMedicationRequest } from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** "Thuốc bệnh nhân đang dùng" (docs/DECISIONS.md #338) — dữ liệu theo bệnh nhân, chung cả công ty. */
export async function getCurrentMedications(patientId: string): Promise<CurrentMedicationsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/current-medications', { params: { path: { patientId } } })) as CurrentMedicationsResponse;
}

export async function searchExternalMedicationOptions(patientId: string, q: string): Promise<ExternalMedicationOptionsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/external-medications/options', { params: { path: { patientId }, query: { q } } })) as ExternalMedicationOptionsResponse;
}

export async function createExternalMedication(patientId: string, body: CreateExternalMedicationRequest): Promise<ExternalMedication> {
  return unwrap(await getApiClient().POST('/api/v1/patients/{patientId}/external-medications', { params: { path: { patientId } }, body })) as ExternalMedication;
}

export async function stopExternalMedication(patientId: string, id: string, body: StopExternalMedicationRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/patients/{patientId}/external-medications/{id}/stop', { params: { path: { patientId, id } }, body }));
}
