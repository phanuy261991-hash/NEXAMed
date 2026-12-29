import type {
  AmendAntenatalExamRequest,
  AntenatalExamResponse,
  AntenatalMilestoneListResponse,
  AntenatalRegisterQuery,
  AntenatalRegisterResponse,
  AntenatalScheduleResponse,
  AntenatalVisitListResponse,
  CreatePregnancyContactRequest,
  ListPregnancyContactsResponse,
  ListPregnancyFollowUpsResponse,
  MarkAntenatalMilestoneRequest,
  PregnancyFollowUpTab,
  SaveAntenatalExamRequest,
  SaveAntenatalScheduleRequest,
} from '@nexamed/shared';
import { downloadFile, getApiClient, unwrap } from '../../shared/api/client';

const path = '/api/v1/encounters/{id}/antenatal-exam' as const;

export async function getAntenatalExam(id: string): Promise<AntenatalExamResponse> {
  return unwrap(await getApiClient().GET(path, { params: { path: { id } } })) as AntenatalExamResponse;
}

export async function saveAntenatalExam(id: string, body: SaveAntenatalExamRequest): Promise<AntenatalExamResponse> {
  return unwrap(await getApiClient().PUT(path, { params: { path: { id } }, body })) as AntenatalExamResponse;
}

/** Sau khi "Hoàn tất khám": tạo bản đính chính, bản đã ký giữ nguyên. */
export async function amendAntenatalExam(id: string, body: AmendAntenatalExamRequest): Promise<AntenatalExamResponse> {
  return unwrap(await getApiClient().POST(`${path}/amend`, { params: { path: { id } }, body })) as AntenatalExamResponse;
}

export async function listAntenatalVisits(patientId: string, id: string): Promise<AntenatalVisitListResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/care-episodes/{id}/antenatal-visits', { params: { path: { patientId, id } } })) as AntenatalVisitListResponse;
}

const milestones = '/api/v1/patients/{patientId}/care-episodes/{id}/milestones' as const;

export async function listAntenatalMilestones(patientId: string, id: string): Promise<AntenatalMilestoneListResponse> {
  return unwrap(await getApiClient().GET(milestones, { params: { path: { patientId, id } } })) as AntenatalMilestoneListResponse;
}

export async function markAntenatalMilestone(patientId: string, id: string, key: string, body: MarkAntenatalMilestoneRequest): Promise<AntenatalMilestoneListResponse> {
  return unwrap(await getApiClient().PUT(`${milestones}/{key}`, { params: { path: { patientId, id, key } }, body })) as AntenatalMilestoneListResponse;
}

const followUps = '/api/v1/pregnancy-follow-ups' as const;

export async function listPregnancyFollowUps(query: { tab: PregnancyFollowUpTab; q?: string; offset: number; limit: number }): Promise<ListPregnancyFollowUpsResponse> {
  return unwrap(await getApiClient().GET(followUps, { params: { query } })) as ListPregnancyFollowUpsResponse;
}

export async function listPregnancyContacts(id: string): Promise<ListPregnancyContactsResponse> {
  return unwrap(await getApiClient().GET(`${followUps}/{id}/contacts`, { params: { path: { id } } })) as ListPregnancyContactsResponse;
}

export async function addPregnancyContact(id: string, body: CreatePregnancyContactRequest): Promise<ListPregnancyContactsResponse> {
  return unwrap(await getApiClient().POST(`${followUps}/{id}/contacts`, { params: { path: { id } }, body })) as ListPregnancyContactsResponse;
}

export async function getAntenatalRegister(query: AntenatalRegisterQuery): Promise<AntenatalRegisterResponse> {
  return unwrap(await getApiClient().GET('/api/v1/antenatal-register', { params: { query } })) as AntenatalRegisterResponse;
}

export async function exportAntenatalRegister(query: AntenatalRegisterQuery): Promise<void> {
  await downloadFile(`/api/v1/antenatal-register/export?${new URLSearchParams({ ...query }).toString()}`, `so-kham-thai-${query.from}-${query.to}.xlsx`);
}

export async function getAntenatalSchedule(): Promise<AntenatalScheduleResponse> {
  return unwrap(await getApiClient().GET('/api/v1/antenatal-schedule')) as AntenatalScheduleResponse;
}

export async function saveAntenatalSchedule(body: SaveAntenatalScheduleRequest): Promise<AntenatalScheduleResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/antenatal-schedule', { body })) as AntenatalScheduleResponse;
}
