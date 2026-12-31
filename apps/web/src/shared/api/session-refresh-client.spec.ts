import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configureApiClient, getApiClient, isSessionRejected, setAccessToken, setSessionExpiredHandler, unwrap } from './client';

/** Lỗi tạm thời khi làm mới phiên KHÔNG được coi là hết phiên (docs/DECISIONS.md #371). Mô phỏng `fetch` như `idempotency-client.spec.ts`. */
describe('client: làm mới phiên (#371)', () => {
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  const expired = vi.fn();
  let refreshReply: () => Response;

  beforeEach(() => {
    expired.mockClear();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: Request) => {
        if (input.url.endsWith('/auth/refresh')) return refreshReply();
        return input.headers.get('Authorization') === 'Bearer moi' ? json(200, { data: { ok: true }, meta: {} }) : json(401, { error: { code: 'UNAUTHENTICATED', message: 'x' } });
      }),
    );
    configureApiClient({ apiBaseUrl: 'http://api.test', tenantId: '00000000-0000-4000-8000-000000000000' });
    setAccessToken('cu');
    setSessionExpiredHandler(expired);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setAccessToken(undefined);
    setSessionExpiredHandler(() => undefined);
  });

  const call = async () => unwrap(await (getApiClient() as unknown as { GET: (path: string) => Promise<never> }).GET('/api/v1/patients'));

  it('mất mạng hoặc bị huỷ giữa chừng: ném lỗi mạng, không báo hết phiên; lần sau làm mới được thì chạy tiếp', async () => {
    refreshReply = () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(call()).rejects.toBeInstanceOf(TypeError);
    expect(expired).not.toHaveBeenCalled();

    refreshReply = () => json(200, { data: { accessToken: 'moi' }, meta: {} });
    await expect(call()).resolves.toEqual({ ok: true });
  });

  it.each([429, 500, 502, 503])('làm mới trả %i: lỗi giữ đúng mã đó, không báo hết phiên', async (status) => {
    refreshReply = () => json(status, { error: { code: 'X', message: 'x' } });
    await expect(call()).rejects.toMatchObject({ status });
    expect(expired).not.toHaveBeenCalled();
  });

  it.each([401, 403])('làm mới bị từ chối %i: hết phiên thật', async (status) => {
    refreshReply = () => json(status, { error: { code: 'X', message: 'x' } });
    await expect(call()).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('isSessionRejected: lỗi mạng và 5xx là tạm thời', () => {
    expect(isSessionRejected(new TypeError('Failed to fetch'))).toBe(false);
  });
});
