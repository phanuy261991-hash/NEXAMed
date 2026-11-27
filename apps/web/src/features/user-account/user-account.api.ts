import type {
  CreateUserAccountRequest,
  ListUserAccountsResponse,
  LoginHistoryResponse,
  ResetUserPasswordRequest,
  UpdateOwnProfileRequest,
  UnlockUserAccountRequest,
  UpdateUserAccountRequest,
  UserAccountSummary,
  UserAccountWithTemporaryPassword,
} from '@nexamed/shared';
import { getApiClient, unwrap, uploadFile } from '../../shared/api/client';

export async function listUserAccounts(params: { cursor?: string; limit?: number; q?: string }): Promise<ListUserAccountsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/users', { params: { query: params } })) as ListUserAccountsResponse;
}

/** Hồ sơ của chính tài khoản đang đăng nhập — menu avatar "Thông tin tài khoản". */
export async function getMyProfile(): Promise<UserAccountSummary> {
  return unwrap(await getApiClient().GET('/api/v1/users/me')) as UserAccountSummary;
}

/** Tự sửa 4 trường liên hệ (SĐT/Email/Ngày sinh/Giới tính) của chính mình. */
export async function updateMyProfile(body: UpdateOwnProfileRequest): Promise<UserAccountSummary> {
  return unwrap(await getApiClient().PATCH('/api/v1/users/me', { body })) as UserAccountSummary;
}

/** Bỏ trống `password` (giao diện luôn thế) → máy chủ sinh mật khẩu tạm, trả một lần ở `temporaryPassword` (#305). */
export async function createUserAccount(body: CreateUserAccountRequest): Promise<UserAccountWithTemporaryPassword> {
  return unwrap(await getApiClient().POST('/api/v1/users', { body })) as UserAccountWithTemporaryPassword;
}

export async function updateUserAccount(id: string, body: UpdateUserAccountRequest): Promise<UserAccountSummary> {
  return unwrap(await getApiClient().PATCH('/api/v1/users/{id}', { params: { path: { id } }, body })) as UserAccountSummary;
}

/** Bỏ trống `newPassword` (giao diện luôn thế) → máy chủ sinh mật khẩu tạm, trả một lần ở `temporaryPassword` (#305). */
export async function resetUserPassword(id: string, body: ResetUserPasswordRequest): Promise<UserAccountWithTemporaryPassword> {
  return unwrap(
    await getApiClient().POST('/api/v1/users/{id}/reset-password', { params: { path: { id } }, body }),
  ) as UserAccountWithTemporaryPassword;
}

/** Mở khoá tài khoản bị khoá do đăng nhập sai (docs/DECISIONS.md #239) — cần quyền `user_account.unlock`, chỉ tài khoản chung chi nhánh. */
export async function unlockUserAccount(id: string, body: UnlockUserAccountRequest): Promise<UserAccountSummary> {
  return unwrap(await getApiClient().POST('/api/v1/users/{id}/unlock', { params: { path: { id } }, body })) as UserAccountSummary;
}

/** Upload/thay ảnh chữ ký (redesign 3-tab, #082) — multipart, cùng khuôn `uploadPatientPhoto`. */
export async function uploadUserAccountSignature(id: string, file: File, version: number): Promise<UserAccountSummary> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('version', String(version));
  return uploadFile<UserAccountSummary>(`/api/v1/users/${id}/signature`, formData);
}

/** Một tài khoản theo id — dùng cho `useEditedRecordGuard`. */
export async function getUserAccount(id: string): Promise<UserAccountSummary> {
  return unwrap(await getApiClient().GET('/api/v1/users/{id}', { params: { path: { id } } })) as UserAccountSummary;
}

/** Lịch sử đăng nhập (docs/DECISIONS.md #306 bổ sung): của một tài khoản (quyền sửa tài khoản, phân trang con trỏ) và của chính mình (10 lần gần nhất). */
export async function getUserLoginHistory(id: string, query: { filter: 'all' | 'failed'; cursor?: string }): Promise<LoginHistoryResponse> {
  return unwrap(await getApiClient().GET('/api/v1/users/{id}/login-history', { params: { path: { id }, query } })) as LoginHistoryResponse;
}

export async function getMyLoginHistory(): Promise<LoginHistoryResponse> {
  return unwrap(await getApiClient().GET('/api/v1/users/me/login-history')) as LoginHistoryResponse;
}
