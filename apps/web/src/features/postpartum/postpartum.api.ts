import type {
  AmendPostpartumExamRequest,
  CreatePostpartumContactRequest,
  ListPostpartumContactsResponse,
  ListPostpartumFollowUpsResponse,
  ListPostpartumVisitsResponse,
  PostpartumExamResponse,
  SavePostpartumExamRequest,
  SavePostpartumScreeningRequest,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

const exam = '/api/v1/encounters/{id}/postpartum-exam' as const;
const followUps = '/api/v1/postpartum-follow-ups' as const;

export async function getPostpartumExam(id: string): Promise<PostpartumExamResponse> {
  return unwrap(await getApiClient().GET(exam, { params: { path: { id } } })) as PostpartumExamResponse;
}

export async function savePostpartumExam(id: string, body: SavePostpartumExamRequest): Promise<PostpartumExamResponse> {
  return unwrap(await getApiClient().PUT(exam, { params: { path: { id } }, body })) as PostpartumExamResponse;
}

/** Sau khi "Hoàn tất khám": tạo bản đính chính, bản đã ký giữ nguyên. */
export async function amendPostpartumExam(id: string, body: AmendPostpartumExamRequest): Promise<PostpartumExamResponse> {
  return unwrap(await getApiClient().POST(`${exam}/amend`, { params: { path: { id } }, body })) as PostpartumExamResponse;
}

export async function savePostpartumScreening(id: string, body: SavePostpartumScreeningRequest): Promise<PostpartumExamResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/encounters/{id}/postpartum-screening', { params: { path: { id } }, body })) as PostpartumExamResponse;
}

export async function listPostpartumVisits(patientId: string, id: string): Promise<ListPostpartumVisitsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/care-episodes/{id}/postpartum-visits', { params: { path: { patientId, id } } })) as ListPostpartumVisitsResponse;
}

export async function listPostpartumFollowUps(query: { q?: string; offset: number; limit: number }): Promise<ListPostpartumFollowUpsResponse> {
  return unwrap(await getApiClient().GET(followUps, { params: { query } })) as ListPostpartumFollowUpsResponse;
}

export async function listPostpartumContacts(id: string): Promise<ListPostpartumContactsResponse> {
  return unwrap(await getApiClient().GET(`${followUps}/{id}/contacts`, { params: { path: { id } } })) as ListPostpartumContactsResponse;
}

export async function addPostpartumContact(id: string, body: CreatePostpartumContactRequest): Promise<ListPostpartumContactsResponse> {
  return unwrap(await getApiClient().POST(`${followUps}/{id}/contacts`, { params: { path: { id } }, body })) as ListPostpartumContactsResponse;
}
