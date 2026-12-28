import type { ObgynHistoryResponse, SaveObgynHistoryRequest } from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Tiền sử sản phụ khoa (gói Sản phụ khoa S1, docs/DECISIONS.md #360) — theo bệnh nhân nên chung cả công ty; ghi chỉ ở chi nhánh loại Sản phụ khoa. */
export async function getObgynHistory(patientId: string): Promise<ObgynHistoryResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/obgyn-history', { params: { path: { patientId } } })) as ObgynHistoryResponse;
}

export async function saveObgynHistory(patientId: string, body: SaveObgynHistoryRequest): Promise<ObgynHistoryResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/patients/{patientId}/obgyn-history', { params: { path: { patientId } }, body })) as ObgynHistoryResponse;
}
