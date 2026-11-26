import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';

/**
 * HTTP e2e cho `POST /api/v1/auth/change-password` (mở rộng ADM-01 — bắt buộc đổi mật khẩu ở
 * lần đăng nhập đầu, dùng chung endpoint cho đổi mật khẩu tự nguyện sau này). Chỉ `JwtAuthGuard`
 * — mọi vai trò tự phục vụ được, không cần `user_account.manage`.
 */
describe('HTTP e2e — POST /api/v1/auth/change-password', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  function refreshCookieFrom(res: request.Response): string {
    const cookies = res.headers['set-cookie'] as unknown as string[];
    const cookie = cookies?.find((c) => c.startsWith('refresh_token='));
    if (!cookie) throw new Error('Không thấy cookie refresh_token trong response — kiểm tra lại test.');
    return cookie;
  }

  async function createUser(mustChangePassword: boolean) {
    const username = `e2e-changepw-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: {
        tenantId: fixture.tenantA.id,
        username,
        passwordHash,
        fullName: 'Người dùng đổi mật khẩu',
        mustChangePassword,
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
    return { userId: user.id, username };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();

    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();

    fixture = await createTwoTenantFixture(privileged, 'AuthChangePassword e2e');
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .send({ currentPassword: password, newPassword: 'New@12345' });
    expect(res.status).toBe(401);
  });

  it('mustChangePassword=true lúc login → me trả đúng cờ; đổi đúng mật khẩu → 200, cờ về false, phiên khác bị thu hồi, đăng nhập lại bằng mật khẩu mới', async () => {
    const { username } = await createUser(true);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ tenantId: fixture.tenantA.id, username, password });
    expect(login.status).toBe(200);
    expect(login.body.data.user.mustChangePassword).toBe(true);
    const oldRefreshCookie = refreshCookieFrom(login);

    const me = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`);
    expect(me.body.data.mustChangePassword).toBe(true);

    const newPassword = 'New@12345';
    const changed = await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: password, newPassword });
    expect(changed.status).toBe(200);
    expect(changed.body.data.success).toBe(true);

    const refreshAfter = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', oldRefreshCookie);
    expect(refreshAfter.status).toBe(401);

    const loginOld = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ tenantId: fixture.tenantA.id, username, password });
    expect(loginOld.status).toBe(401);

    const loginNew = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ tenantId: fixture.tenantA.id, username, password: newPassword });
    expect(loginNew.status).toBe(200);
    expect(loginNew.body.data.user.mustChangePassword).toBe(false);
  });

  it('sai currentPassword → 401 AUTH_INVALID_CREDENTIALS, không đổi gì', async () => {
    const { username } = await createUser(false);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ tenantId: fixture.tenantA.id, username, password });

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: 'Sai@Mat123', newPassword: 'New@12345' });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_INVALID_CREDENTIALS');

    const stillOldPassword = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ tenantId: fixture.tenantA.id, username, password });
    expect(stillOldPassword.status).toBe(200);
  });

  it('newPassword quá ngắn (< 8 ký tự) → 400 VALIDATION_ERROR', async () => {
    const { username } = await createUser(false);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ tenantId: fixture.tenantA.id, username, password });

    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${login.body.data.accessToken}`)
      .send({ currentPassword: password, newPassword: '123' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  describe('chặn ở máy chủ khi còn phải đổi mật khẩu (#305)', () => {
    it('token còn cờ phải đổi: route nghiệp vụ → 403 PASSWORD_CHANGE_REQUIRED, /auth/me vẫn gọi được', async () => {
      const { username } = await createUser(true);
      const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantA.id, username, password });
      expect(login.status).toBe(200);
      const auth = `Bearer ${login.body.data.accessToken}`;

      const blocked = await request(app.getHttpServer()).get('/api/v1/users').set('Authorization', auth);
      expect(blocked.status).toBe(403);
      expect(JSON.stringify(blocked.body)).toContain('PASSWORD_CHANGE_REQUIRED');

      const me = await request(app.getHttpServer()).get('/api/v1/auth/me').set('Authorization', auth);
      expect(me.status).toBe(200);
      expect(me.body.data.mustChangePassword).toBe(true);

      // Làm mới phiên khi chưa đổi mật khẩu vẫn cấp token còn cờ → vẫn bị chặn.
      const refreshed = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', refreshCookieFrom(login));
      expect(refreshed.status).toBe(200);
      const stillBlocked = await request(app.getHttpServer()).get('/api/v1/users').set('Authorization', `Bearer ${refreshed.body.data.accessToken}`);
      expect(stillBlocked.status).toBe(403);
    });

    it('đổi xong → nhận phiên mới (access token + cookie refresh), token cũ bỏ cờ, gọi route nghiệp vụ không còn bị chặn bởi cờ', async () => {
      const { username } = await createUser(true);
      const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantA.id, username, password });
      const changed = await request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${login.body.data.accessToken}`)
        .send({ currentPassword: password, newPassword: 'Moi@Pass2026' });
      expect(changed.status).toBe(200);
      expect(typeof changed.body.data.accessToken).toBe('string');

      const afterToken = `Bearer ${changed.body.data.accessToken}`;
      const users = await request(app.getHttpServer()).get('/api/v1/users').set('Authorization', afterToken);
      // Tài khoản thử không có quyền xem danh sách → 403 PERMISSION_DENIED, nhưng KHÔNG còn là PASSWORD_CHANGE_REQUIRED.
      expect(JSON.stringify(users.body)).not.toContain('PASSWORD_CHANGE_REQUIRED');

      const refreshed = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', refreshCookieFrom(changed));
      expect(refreshed.status).toBe(200);
    });
  });

  describe('cách ly tenant khi đổi mật khẩu (#305)', () => {
    it('hai công ty có tài khoản CÙNG tên đăng nhập + cùng mật khẩu: A đổi mật khẩu → hash, phiên, cờ của B không đổi; phiên mới của A thuộc tenant A', async () => {
      const username = `e2e-same-${randomUUID()}`;
      const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
      const mk = (tenantId: string) =>
        privileged.userAccount.create({
          data: { tenantId, username, passwordHash, fullName: 'Trùng tên', mustChangePassword: true, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
        });
      const userA = await mk(fixture.tenantA.id);
      const userB = await mk(fixture.tenantB.id);

      const loginA = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantA.id, username, password });
      const loginB = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantB.id, username, password });
      expect(loginA.status).toBe(200);
      expect(loginB.status).toBe(200);
      const bBefore = await privileged.userAccount.findUniqueOrThrow({ where: { id: userB.id } });
      const bSessionsBefore = await privileged.userSession.count({ where: { tenantId: fixture.tenantB.id, userId: userB.id, deletedAt: null } });
      expect(bSessionsBefore).toBe(1);

      const changed = await request(app.getHttpServer())
        .post('/api/v1/auth/change-password')
        .set('Authorization', `Bearer ${loginA.body.data.accessToken}`)
        .send({ currentPassword: password, newPassword: 'Rieng@A2026x' });
      expect(changed.status).toBe(200);

      const bAfter = await privileged.userAccount.findUniqueOrThrow({ where: { id: userB.id } });
      expect(bAfter.passwordHash).toBe(bBefore.passwordHash);
      expect(bAfter.mustChangePassword).toBe(true);
      expect(bAfter.version).toBe(bBefore.version);
      expect(await privileged.userSession.count({ where: { tenantId: fixture.tenantB.id, userId: userB.id, deletedAt: null } })).toBe(bSessionsBefore);
      // Phiên B vẫn làm mới được (không bị thu hồi nhầm), cờ phải đổi của B vẫn còn.
      const refreshB = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', refreshCookieFrom(loginB));
      expect(refreshB.status).toBe(200);
      const stillBlockedB = await request(app.getHttpServer()).get('/api/v1/users').set('Authorization', `Bearer ${refreshB.body.data.accessToken}`);
      expect(JSON.stringify(stillBlockedB.body)).toContain('PASSWORD_CHANGE_REQUIRED');

      // Phiên mới sinh ra sau khi A đổi mật khẩu thuộc đúng tenant A + đúng người.
      const newSessions = await privileged.userSession.findMany({ where: { userId: userA.id, deletedAt: null } });
      expect(newSessions.length).toBe(1);
      expect(newSessions[0]!.tenantId).toBe(fixture.tenantA.id);

      // Mật khẩu mới của A không đăng nhập được vào B, và ngược lại mật khẩu cũ vẫn là của B.
      const crossLogin = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantB.id, username, password: 'Rieng@A2026x' });
      expect(crossLogin.status).toBe(401);
    });

    it('mật khẩu tạm của tenant A KHÔNG đăng nhập được vào tenant B (kể cả cùng tên đăng nhập hoặc không có tên đó)', async () => {
      const { username } = await createUser(true);
      const intoB = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantB.id, username, password });
      expect(intoB.status).toBe(401);
    });
  });

  describe('chính sách mật khẩu mới (#305)', () => {
    async function loginFresh() {
      const { username } = await createUser(false);
      const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantA.id, username, password });
      return { username, auth: `Bearer ${login.body.data.accessToken}` };
    }
    const change = (auth: string, newPassword: string, currentPassword = password) =>
      request(app.getHttpServer()).post('/api/v1/auth/change-password').set('Authorization', auth).send({ currentPassword, newPassword });

    it('chỉ có chữ → 400', async () => {
      const { auth } = await loginFresh();
      const res = await change(auth, 'chuchucuchu');
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toContain('chữ và số');
    });

    it('chứa tên đăng nhập → 400', async () => {
      const { username, auth } = await loginFresh();
      const res = await change(auth, `${username}-9`);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).toContain('tên đăng nhập');
    });

    it('mật khẩu quá phổ biến → 400', async () => {
      const { auth } = await loginFresh();
      expect((await change(auth, 'Password123')).status).toBe(400);
    });

    it('trùng mật khẩu hiện tại → 400, và mật khẩu cũ vẫn dùng được', async () => {
      const { username, auth } = await loginFresh();
      const res = await change(auth, password);
      expect(res.status).toBe(400);
      const stillOld = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantA.id, username, password });
      expect(stillOld.status).toBe(200);
    });
  });
});
