import type { PregnancyUltrasoundListResponse } from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Siêu âm thai của một thai kỳ, ở mọi chi nhánh, mới nhất trước (docs/DECISIONS.md #363). */
export async function listPregnancyUltrasounds(patientId: string, careEpisodeId: string): Promise<PregnancyUltrasoundListResponse> {
  return unwrap(
    await getApiClient().GET('/api/v1/paraclinical/imaging/patients/{patientId}/care-episodes/{careEpisodeId}/ultrasounds', { params: { path: { patientId, careEpisodeId } } }),
  ) as PregnancyUltrasoundListResponse;
}
