import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient, getAccessToken, getApiClient, setAccessToken } from '../../shared/api/client';
import { changePassword } from './auth.api';

/**
 * Đổi mật khẩu bắt buộc lần đầu (#305): máy chủ thu hồi phiên cũ và cấp token MỚI trong phản hồi. Client phải dùng token mới ngay cho
 * mọi yêu cầu sau đó — nếu còn gửi token cũ (còn cờ phải đổi mật khẩu) máy chủ trả 403 và trang Tổng quan hiện lỗi cho tới khi tải lại.
 */
describe('changePassword — nhận token mới của phiên', () => {
  const headersSeen: Array<string | null> = [];

  beforeEach(() => {
    headersSeen.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Request) => {
        headersSeen.push(input.headers.get('Authorization'));
        const body = input.url.endsWith('/auth/change-password') ? { data: { success: true, accessToken: 'token-moi', expiresIn: 900 }, meta: {} } : { data: {}, meta: {} };
        return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );
    configureApiClient({ apiBaseUrl: 'http://api.test', tenantId: '00000000-0000-4000-8000-000000000000' });
    setAccessToken('token-cu');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setAccessToken(undefined);
  });

  it('yêu cầu đổi mật khẩu dùng token cũ, yêu cầu ngay sau đó dùng token mới', async () => {
    const result = await changePassword({ currentPassword: 'Tam-pass-1', newPassword: 'Mat-khau-moi-2026' });
    expect(result.accessToken).toBe('token-moi');
    expect(getAccessToken()).toBe('token-moi');

    await (getApiClient() as unknown as { GET: (path: string) => Promise<unknown> }).GET('/api/v1/auth/me');
    expect(headersSeen).toEqual(['Bearer token-cu', 'Bearer token-moi']);
  });
});
