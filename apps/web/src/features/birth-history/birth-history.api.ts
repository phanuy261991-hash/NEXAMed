import type { BirthHistoryResponse, SaveBirthHistoryRequest } from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Tiền sử sinh của bệnh nhân (gói Nhi N1, docs/DECISIONS.md #330) — theo bệnh nhân nên chung cả công ty; ghi chỉ ở chi nhánh loại Nhi. */
export async function getBirthHistory(patientId: string): Promise<BirthHistoryResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/patients/{patientId}/birth-history', { params: { path: { patientId } } }),
  ) as BirthHistoryResponse;
}

/** Không `version` = tạo mới; có `version` = sửa bản đang xem. */
export async function saveBirthHistory(patientId: string, body: SaveBirthHistoryRequest): Promise<BirthHistoryResponse> {
  return unwrap(
    await getApiClient().PUT('/api/v1/patients/{patientId}/birth-history', { params: { path: { patientId } }, body }),
  ) as BirthHistoryResponse;
}
