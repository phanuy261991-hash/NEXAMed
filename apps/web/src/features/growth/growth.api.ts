import type {
  GetGrowthReferenceCurveQuery,
  GrowthReferenceCurveResponse,
  PatientGrowthResponse,
  PreviewGrowthRequest,
  PreviewGrowthResponse,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Biểu đồ tăng trưởng WHO (gói Nhi N2, docs/DECISIONS.md #333): web chỉ nhận kết quả đã tính ở máy chủ. */

export async function getPatientGrowth(patientId: string, useCorrectedAge: boolean): Promise<PatientGrowthResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/growth/by-patient/{patientId}', { params: { path: { patientId }, query: { useCorrectedAge: useCorrectedAge ? 'true' : 'false' } } }),
  ) as PatientGrowthResponse;
}

/** Tính thử số đo chưa lưu (POST vì số đo là dữ liệu sức khoẻ, không đặt vào URL). */
export async function previewPatientGrowth(patientId: string, body: PreviewGrowthRequest): Promise<PreviewGrowthResponse> {
  return unwrap(await getApiClient().POST('/api/v1/growth/by-patient/{patientId}/preview', { params: { path: { patientId } }, body })) as PreviewGrowthResponse;
}

export async function getGrowthReferenceCurve(query: GetGrowthReferenceCurveQuery): Promise<GrowthReferenceCurveResponse> {
  return unwrap(await getApiClient().GET('/api/v1/growth/reference-curve', { params: { query: query as never } })) as GrowthReferenceCurveResponse;
}
