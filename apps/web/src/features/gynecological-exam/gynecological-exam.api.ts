import type { AmendGynecologicalExamRequest, GynecologicalExamResponse, SaveGynecologicalExamRequest } from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

const path = '/api/v1/encounters/{id}/gynecological-exam' as const;

export async function getGynecologicalExam(id: string): Promise<GynecologicalExamResponse> {
  return unwrap(await getApiClient().GET(path, { params: { path: { id } } })) as GynecologicalExamResponse;
}

export async function saveGynecologicalExam(id: string, body: SaveGynecologicalExamRequest): Promise<GynecologicalExamResponse> {
  return unwrap(await getApiClient().PUT(path, { params: { path: { id } }, body })) as GynecologicalExamResponse;
}

/** Sau khi "Hoàn tất khám": tạo bản đính chính, bản đã ký giữ nguyên. */
export async function amendGynecologicalExam(id: string, body: AmendGynecologicalExamRequest): Promise<GynecologicalExamResponse> {
  return unwrap(await getApiClient().POST(`${path}/amend`, { params: { path: { id } }, body })) as GynecologicalExamResponse;
}
