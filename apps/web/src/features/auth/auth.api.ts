import type { ChangePasswordRequest, ChangePasswordResponse, LoginResponse, MeResponse, RefreshResponse, SwitchBranchResponse } from '@nexamed/shared';
import { getApiClient, setAccessToken, unwrap } from '../../shared/api/client';

export async function login(tenantId: string, username: string, password: string): Promise<LoginResponse> {
  const result = unwrap(
    await getApiClient().POST('/api/v1/auth/login', { body: { tenantId, username, password } }),
  ) as LoginResponse;
  setAccessToken(result.accessToken);
  return result;
}

export async function refresh(): Promise<RefreshResponse> {
  const result = unwrap(await getApiClient().POST('/api/v1/auth/refresh', {})) as RefreshResponse;
  setAccessToken(result.accessToken);
  return result;
}

export async function logout(): Promise<{ success: boolean }> {
  try {
    return unwrap(await getApiClient().POST('/api/v1/auth/logout', {}));
  } finally {
    setAccessToken(undefined);
  }
}

/**
 * Đổi chi nhánh làm việc của PHIÊN (docs/DECISIONS.md #231) — máy chủ cấp access token mới mang chi nhánh mới (claim `bid`). `remember=true` lưu thành
 * chi nhánh mặc định cho lần đăng nhập sau.
 */
export async function switchBranch(branchId: string, remember: boolean): Promise<SwitchBranchResponse> {
  const result = unwrap(await getApiClient().POST('/api/v1/auth/switch-branch', { body: { branchId, remember } })) as SwitchBranchResponse;
  setAccessToken(result.accessToken);
  return result;
}

export async function getMe(): Promise<MeResponse> {
  return unwrap(await getApiClient().GET('/api/v1/auth/me', {})) as MeResponse;
}

/**
 * Mở rộng ADM-01 — dùng cho cả luồng bắt buộc lần đầu (`mustChangePassword`) lẫn đổi tự nguyện. Máy chủ thu hồi phiên cũ và cấp token MỚI (#305):
 * phải đặt vào client ngay, nếu không các yêu cầu kế tiếp còn gửi token cũ và bị 403 `PASSWORD_CHANGE_REQUIRED` cho tới khi tải lại trang.
 */
export async function changePassword(body: ChangePasswordRequest): Promise<ChangePasswordResponse> {
  const result = unwrap(await getApiClient().POST('/api/v1/auth/change-password', { body })) as ChangePasswordResponse;
  if (result.accessToken) setAccessToken(result.accessToken);
  return result;
}
