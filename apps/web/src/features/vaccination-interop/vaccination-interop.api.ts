import type {
  ImmunizationProfileResponse,
  InteropActionResult,
  ListVaccinationInteropAccountsResponse,
  ListVaccinationSubmissionsQuery,
  ListVaccinationSubmissionsResponse,
  SaveImmunizationProfileRequest,
  SaveVaccinationInteropAccountRequest,
  UpdateVaccinationInteropSettingsRequest,
  VaccinationInteropSettingsResponse,
  VaccinationInteropStatus,
  VaccinationSubmissionActionResponse,
} from '@nexamed/shared';
import { getApiClient, unwrap } from '../../shared/api/client';

/** Công tắc "Có liên thông", tự-phục vụ cho mọi nhân viên đã đăng nhập. */
export async function getVaccinationInteropStatus(): Promise<VaccinationInteropStatus> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-interop/status')) as VaccinationInteropStatus;
}

export async function getVaccinationInteropSettings(): Promise<VaccinationInteropSettingsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-interop/settings')) as VaccinationInteropSettingsResponse;
}

export async function updateVaccinationInteropSettings(body: UpdateVaccinationInteropSettingsRequest): Promise<VaccinationInteropSettingsResponse> {
  return unwrap(await getApiClient().PATCH('/api/v1/vaccination-interop/settings', { body })) as VaccinationInteropSettingsResponse;
}

export async function listVaccinationInteropAccounts(): Promise<ListVaccinationInteropAccountsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-interop/accounts')) as ListVaccinationInteropAccountsResponse;
}

export async function saveVaccinationInteropAccount(branchId: string, body: SaveVaccinationInteropAccountRequest): Promise<ListVaccinationInteropAccountsResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/vaccination-interop/accounts/{branchId}', { params: { path: { branchId } }, body })) as ListVaccinationInteropAccountsResponse;
}

/** "Kiểm tra kết nối". Trả 200 kể cả khi hệ thống quốc gia từ chối (xem `outcome`). */
export async function testVaccinationInteropAccount(branchId: string): Promise<InteropActionResult> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-interop/accounts/{branchId}/test', { params: { path: { branchId } } })) as InteropActionResult;
}

export async function listVaccinationSubmissions(query: ListVaccinationSubmissionsQuery): Promise<ListVaccinationSubmissionsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/vaccination-interop/submissions', { params: { query } })) as ListVaccinationSubmissionsResponse;
}

/** "Gửi ngay" và "Gửi lại". */
export async function sendVaccinationSubmission(id: string): Promise<VaccinationSubmissionActionResponse> {
  return unwrap(await getApiClient().POST('/api/v1/vaccination-interop/submissions/{id}/send', { params: { path: { id } } })) as VaccinationSubmissionActionResponse;
}

export async function getImmunizationProfile(patientId: string): Promise<ImmunizationProfileResponse> {
  return unwrap(await getApiClient().GET('/api/v1/patients/{patientId}/immunization-profile', { params: { path: { patientId } } })) as ImmunizationProfileResponse;
}

export async function saveImmunizationProfile(patientId: string, body: SaveImmunizationProfileRequest): Promise<ImmunizationProfileResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/patients/{patientId}/immunization-profile', { params: { path: { patientId } }, body })) as ImmunizationProfileResponse;
}
