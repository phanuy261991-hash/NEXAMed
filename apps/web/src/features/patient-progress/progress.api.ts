import type { PatientIndicatorTrendQuery, PatientIndicatorTrendResponse, PatientVitalTrendResponse, RecordPatientProgressPrintRequest } from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Hộp "Diễn biến" ở màn khám (docs/DECISIONS.md #317). Diễn biến chỉ số xét nghiệm dùng lại API của tab Kết quả cận lâm sàng ở hồ sơ bệnh nhân. */

export async function getPatientVitalTrend(patientId: string): Promise<PatientVitalTrendResponse> {
  return unwrap(await getApiClient().GET('/api/v1/encounters/by-patient/{patientId}/vital-trend', { params: { path: { patientId } } })) as PatientVitalTrendResponse;
}

export async function recordPatientProgressPrint(patientId: string, body: RecordPatientProgressPrintRequest): Promise<void> {
  unwrap(await getApiClient().POST('/api/v1/encounters/by-patient/{patientId}/progress-print', { params: { path: { patientId } }, body }));
}

export async function getIndicatorTrendFor(patientId: string, query: PatientIndicatorTrendQuery): Promise<PatientIndicatorTrendResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/paraclinical/lab/patients/{patientId}/indicators/trend', { params: { path: { patientId }, query } }),
  ) as PatientIndicatorTrendResponse;
}
