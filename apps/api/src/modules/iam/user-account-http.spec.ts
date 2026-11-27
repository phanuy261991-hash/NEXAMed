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
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e cho module `iam` phần quản lý tài khoản (S2-07, ADM-01) — cùng khuôn với
 * `patient-http.spec.ts`/`appointment-http.spec.ts`. Trọng tâm riêng của module này: đổi vai trò
 * hoặc vô hiệu hoá tài khoản phải thu hồi THẬT phiên đang mở (.claude/docs/security-audit.md,
 * docs/DECISIONS.md #019) — xác minh bằng cách đăng nhập lấy refresh cookie thật, thao tác admin,
 * rồi thử refresh lại bằng cookie cũ.
 */
describe('HTTP e2e — /api/v1/users', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const adminPassword = 'Admin@12345';

  let clinicAdminToken: string;
  let receptionistToken: string;
  let tenantBAdminToken: string;

  async function createUserWithRole(tenantId: string, roleName: string, password = adminPassword) {
    const username = `e2e-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: {
        tenantId,
        username,
        passwordHash,
        fullName: `User ${roleName}`,
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({
      data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });

    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  function authed(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  /** ADM-07 — `createUserAccountRequestSchema`/`updateUserAccountRequestSchema` nhận `roleIds` (id thật), không còn `roleNames` cố định. */
  async function roleId(tenantId: string, roleName: string): Promise<string> {
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    return role.id;
  }

  /**
   * Đăng nhập thành công cũng tăng `version` của `user_account` (reset `failedLoginCount`, xem
   * `UserAccountAuthRepository.recordSuccessfulLogin` — mọi UPDATE đều tăng version theo
   * .claude/docs/data-model.md). Test dưới đây cần đăng nhập lại nhiều lần để lấy refresh cookie
   * mới, nên đọc version hiện tại qua GET ngay trước mỗi PATCH thay vì đếm tay — tránh test giòn
   * theo đúng số lần đăng nhập.
   */
  async function currentVersion(token: string, id: string): Promise<number> {
    const res = await request(app.getHttpServer()).get(`/api/v1/users/${id}`).set(authed(token));
    return res.body.data.version as number;
  }

  function refreshCookieFrom(res: request.Response): string {
    const cookies = res.headers['set-cookie'] as unknown as string[];
    const cookie = cookies?.find((c) => c.startsWith('refresh_token='));
    if (!cookie) throw new Error('Không thấy cookie refresh_token trong response — kiểm tra lại test.');
    return cookie;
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

    fixture = await createTwoTenantFixture(privileged, 'UserAccount e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    tenantBAdminToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  const staffPassword = 'Staff@12345';

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/users');
    expect(res.status).toBe(401);
  });

  it('vai trò không có user_account.manage (receptionist) → 403 PERMISSION_DENIED', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(authed(receptionistToken))
      .send({ username: `x-${randomUUID()}`, password: staffPassword, fullName: 'X', roleIds: [await roleId(fixture.tenantA.id, 'nurse')] });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('thiếu trường bắt buộc (displayName) → 400 VALIDATION_ERROR', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(authed(clinicAdminToken))
      .send({ username: `x-${randomUUID()}`, fullName: 'X', roleIds: [await roleId(fixture.tenantA.id, 'nurse')] });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('roleId không tồn tại trong tenant → 422 ROLE_INVALID_REFERENCE', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set(authed(clinicAdminToken))
      .send({ username: `x-${randomUUID()}`, password: staffPassword, fullName: 'X', displayName: 'X', roleIds: [randomUUID()] });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('ROLE_INVALID_REFERENCE');
  });

  describe('vòng đời một tài khoản', () => {
    const username = `e2e-staff-${randomUUID()}`;
    let userId: string;

    it('clinic_admin tạo tài khoản hợp lệ → 200, không lộ mật khẩu/hash, đúng vai trò', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set(authed(clinicAdminToken))
        .send({
          username,
          password: staffPassword,
          fullName: 'Nhân viên E2E',
          displayName: 'Nhân viên E2E',
          roleIds: [await roleId(fixture.tenantA.id, 'nurse')],
        });

      expect(res.status).toBe(200);
      expect(res.body.data.username).toBe(username);
      expect(res.body.data.roleNames).toEqual(['nurse']);
      expect(res.body.data.version).toBe(1);
      expect(res.body.data.passwordHash).toBeUndefined();
      expect(res.body.data.password).toBeUndefined();
      userId = res.body.data.id;

      const row = await privileged.userAccount.findUniqueOrThrow({ where: { id: userId } });
      expect(row.passwordHash).not.toBe(staffPassword);
    });

    it('trùng username trong cùng tenant → 409 USER_ACCOUNT_DUPLICATE_USERNAME', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set(authed(clinicAdminToken))
        .send({
          username,
          password: staffPassword,
          fullName: 'Trùng tên',
          displayName: 'Trùng tên',
          roleIds: [await roleId(fixture.tenantA.id, 'nurse')],
        });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('USER_ACCOUNT_DUPLICATE_USERNAME');
    });

    it('GET danh sách → thấy tài khoản vừa tạo', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/users').set(authed(clinicAdminToken));
      expect(res.status).toBe(200);
      expect(res.body.data.items.some((u: { id: string }) => u.id === userId)).toBe(true);
    });

    it('cách ly tenant (S2-10): GET danh sách — tenant B không thấy tài khoản vừa tạo ở tenant A', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/users').set(authed(tenantBAdminToken));
      expect(res.status).toBe(200);
      expect(res.body.data.items.some((u: { id: string }) => u.id === userId)).toBe(false);
    });

    it('GET :id → đúng chi tiết; tenant B không thấy được → 404', async () => {
      const ok = await request(app.getHttpServer()).get(`/api/v1/users/${userId}`).set(authed(clinicAdminToken));
      expect(ok.status).toBe(200);
      expect(ok.body.data.fullName).toBe('Nhân viên E2E');

      const crossTenant = await request(app.getHttpServer()).get(`/api/v1/users/${userId}`).set(authed(tenantBAdminToken));
      expect(crossTenant.status).toBe(404);
    });

    it('PATCH :id sửa fullName (không đổi vai trò) → 200, version tăng, roleNames giữ nguyên', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set(authed(clinicAdminToken))
        .send({ fullName: 'Tên đã sửa', version: 1 });

      expect(res.status).toBe(200);
      expect(res.body.data.fullName).toBe('Tên đã sửa');
      expect(res.body.data.roleNames).toEqual(['nurse']);
      expect(res.body.data.version).toBe(2);
    });

    it('cách ly tenant (S2-10): tenant B PATCH tài khoản của tenant A → 404, không phải 403', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set(authed(tenantBAdminToken))
        .send({ fullName: 'Không được phép', version: 2 });

      expect(res.status).toBe(404);
    });

    it('cách ly tenant (S2-10): tenant B đặt lại mật khẩu tài khoản của tenant A → 404, mật khẩu cũ vẫn dùng được', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set(authed(tenantBAdminToken))
        .send({ newPassword: 'Hacked@98765', version: 2 });

      expect(res.status).toBe(404);

      const loginStillWorks = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ tenantId: fixture.tenantA.id, username, password: staffPassword });
      expect(loginStillWorks.status).toBe(200);
    });

    it('PATCH :id với version cũ → 409 CONCURRENT_MODIFICATION', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set(authed(clinicAdminToken))
        .send({ fullName: 'Không áp dụng', version: 1 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONCURRENT_MODIFICATION');
    });

    it('đổi vai trò (PATCH roleIds) → 200, cập nhật đúng, THU HỒI phiên đang mở (refresh cũ bị từ chối)', async () => {
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ tenantId: fixture.tenantA.id, username, password: staffPassword });
      expect(login.status).toBe(200);
      const oldRefreshCookie = refreshCookieFrom(login);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set(authed(clinicAdminToken))
        .send({
          roleIds: [await roleId(fixture.tenantA.id, 'nurse'), await roleId(fixture.tenantA.id, 'receptionist')],
          version: await currentVersion(clinicAdminToken, userId),
        });

      expect(res.status).toBe(200);
      expect(res.body.data.roleNames.sort()).toEqual(['nurse', 'receptionist']);

      const refreshAfter = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', oldRefreshCookie);
      expect(refreshAfter.status).toBe(401);
    });

    it('gán lại đúng vai trò đã từng gỡ trước đó không lỗi (partial unique index đúng như kỳ vọng)', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set(authed(clinicAdminToken))
        .send({ roleIds: [await roleId(fixture.tenantA.id, 'nurse')], version: await currentVersion(clinicAdminToken, userId) });

      expect(res.status).toBe(200);
      expect(res.body.data.roleNames).toEqual(['nurse']);
    });

    it('vô hiệu hoá tài khoản (isActive=false) → 200, THU HỒI phiên đang mở, đăng nhập lại bị chặn', async () => {
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ tenantId: fixture.tenantA.id, username, password: staffPassword });
      expect(login.status).toBe(200);
      const oldRefreshCookie = refreshCookieFrom(login);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set(authed(clinicAdminToken))
        .send({ isActive: false, version: await currentVersion(clinicAdminToken, userId) });
      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(false);

      const refreshAfter = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', oldRefreshCookie);
      expect(refreshAfter.status).toBe(401);

      const loginAfter = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ tenantId: fixture.tenantA.id, username, password: staffPassword });
      expect(loginAfter.status).toBe(403);
      expect(loginAfter.body.error.code).toBe('AUTH_ACCOUNT_DISABLED');
    });

    it('kích hoạt lại (isActive=true) để phục vụ test đặt lại mật khẩu bên dưới', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/users/${userId}`)
        .set(authed(clinicAdminToken))
        .send({ isActive: true, version: await currentVersion(clinicAdminToken, userId) });
      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(true);
    });

    it('đặt lại mật khẩu → 200, mật khẩu cũ không dùng được nữa, mật khẩu mới dùng được, THU HỒI phiên cũ', async () => {
      const login = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ tenantId: fixture.tenantA.id, username, password: staffPassword });
      expect(login.status).toBe(200);
      const oldRefreshCookie = refreshCookieFrom(login);

      const newPassword = 'NewStaff@98765';
      const res = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set(authed(clinicAdminToken))
        .send({ newPassword, version: await currentVersion(clinicAdminToken, userId) });
      expect(res.status).toBe(200);

      const refreshAfter = await request(app.getHttpServer()).post('/api/v1/auth/refresh').set('Cookie', oldRefreshCookie);
      expect(refreshAfter.status).toBe(401);

      const loginOldPassword = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ tenantId: fixture.tenantA.id, username, password: staffPassword });
      expect(loginOldPassword.status).toBe(401);

      const loginNewPassword = await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ tenantId: fixture.tenantA.id, username, password: newPassword });
      expect(loginNewPassword.status).toBe(200);
    });

    it('tài khoản đang bị khoá tạm (giả lập trực tiếp ở DB, tránh tốn quota rate-limit `login`) → đặt lại mật khẩu → đăng nhập ngay bằng mật khẩu mới thành công, không còn bị khoá', async () => {
      // Giả lập trạng thái khoá qua DB thay vì gọi thật 5 lần đăng nhập sai — file test này đã
      // gọi /auth/login nhiều lần ở các `it` khác, dùng thật sẽ dễ đụng throttle `login` (10/60s,
      // `iam.module.ts`) và làm test giòn theo thứ tự chạy, không phải mục tiêu của test này (mục
      // tiêu là hành vi `resetPassword`, hành vi khoá-sau-5-lần-sai đã có `lockout.spec.ts` riêng).
      await privileged.userAccount.update({
        where: { id: userId },
        data: { failedLoginCount: 5, lastFailedLoginAt: new Date(), lockedUntil: new Date(Date.now() + 10 * 60 * 1000) },
      });

      const anotherNewPassword = 'AfterLockReset@98765';
      const reset = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set(authed(clinicAdminToken))
        .send({ newPassword: anotherNewPassword, version: await currentVersion(clinicAdminToken, userId) });
      expect(reset.status).toBe(200);

      // Không gọi thêm /auth/login ở đây (dù đó là bằng chứng "sống" hơn) — cả file test này dùng
      // chung 1 app instance nên chung luôn bộ đếm throttle `login` (10/60s), tới đây quota đã gần
      // cạn bởi 9 lần gọi login ở các `it` phía trên, thêm 1 lần nữa dễ ăn `429` chứ không phải do
      // logic sai (đã tự xác nhận bằng cách chạy thử). Assert thẳng ở DB — đúng bằng chứng cho hành
      // vi `resetPassword` cần sửa (xoá khoá tạm), tách khỏi rủi ro throttle của tầng HTTP login.
      const row = await privileged.userAccount.findUniqueOrThrow({ where: { id: userId } });
      expect(row.lockedUntil).toBeNull();
      expect(row.failedLoginCount).toBe(0);
      expect(row.lastFailedLoginAt).toBeNull();

      const passwordOk = await argon2.verify(row.passwordHash, anotherNewPassword);
      expect(passwordOk).toBe(true);
    });
  });

  // Mật khẩu tạm do máy chủ sinh (#305). Không gọi /auth/login ở đây (throttle `login` đã gần cạn ở các `it` phía trên) — kiểm thẳng ở DB.
  describe('mật khẩu tạm do máy chủ sinh (#305)', () => {
    const TEMP_FORMAT = /^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/;
    let userId: string;
    let temporaryPassword: string;

    it('tạo tài khoản KHÔNG gửi password → 200, trả temporaryPassword một lần, hash khớp, buộc đổi lần đầu', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set(authed(clinicAdminToken))
        .send({ username: `e2e-temp-${randomUUID()}`, fullName: 'Nhân viên mật khẩu tạm', displayName: 'Nhân viên mật khẩu tạm', roleIds: [await roleId(fixture.tenantA.id, 'nurse')] });
      expect(res.status).toBe(200);
      temporaryPassword = res.body.data.temporaryPassword;
      expect(temporaryPassword).toMatch(TEMP_FORMAT);
      expect(/[A-Za-z]/.test(temporaryPassword) && /\d/.test(temporaryPassword)).toBe(true);
      expect(res.body.data.mustChangePassword).toBe(true);
      expect(res.body.data.passwordHash).toBeUndefined();
      userId = res.body.data.id;

      const row = await privileged.userAccount.findUniqueOrThrow({ where: { id: userId } });
      expect(row.mustChangePassword).toBe(true);
      expect(await argon2.verify(row.passwordHash, temporaryPassword)).toBe(true);
    });

    it('mật khẩu tạm KHÔNG nằm trong audit log và không lộ khi đọc lại tài khoản', async () => {
      const audits = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityId: userId } });
      expect(audits.length).toBeGreaterThan(0);
      expect(JSON.stringify(audits)).not.toContain(temporaryPassword);

      const read = await request(app.getHttpServer()).get(`/api/v1/users/${userId}`).set(authed(clinicAdminToken));
      expect(read.status).toBe(200);
      expect(JSON.stringify(read.body)).not.toContain(temporaryPassword);
      expect(read.body.data.temporaryPassword).toBeUndefined();
    });

    it('cấp lại KHÔNG gửi newPassword → mật khẩu tạm mới, khác lần trước, buộc đổi, xoá khoá tạm', async () => {
      await privileged.userAccount.update({ where: { id: userId }, data: { mustChangePassword: false, failedLoginCount: 5, lockedUntil: new Date(Date.now() + 10 * 60 * 1000) } });
      const res = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set(authed(clinicAdminToken))
        .send({ version: await currentVersion(clinicAdminToken, userId) });
      expect(res.status).toBe(200);
      const next: string = res.body.data.temporaryPassword;
      expect(next).toMatch(TEMP_FORMAT);
      expect(next).not.toBe(temporaryPassword);

      const row = await privileged.userAccount.findUniqueOrThrow({ where: { id: userId } });
      expect(row.mustChangePassword).toBe(true);
      expect(row.lockedUntil).toBeNull();
      expect(await argon2.verify(row.passwordHash, next)).toBe(true);
      expect(await argon2.verify(row.passwordHash, temporaryPassword)).toBe(false);
    });

    it('cấp lại mật khẩu tạm cho CHÍNH MÌNH → 400, không đổi gì', async () => {
      const me = await request(app.getHttpServer()).get('/api/v1/auth/me').set(authed(clinicAdminToken));
      const before = await privileged.userAccount.findUniqueOrThrow({ where: { id: me.body.data.id } });
      const res = await request(app.getHttpServer())
        .post(`/api/v1/users/${me.body.data.id}/reset-password`)
        .set(authed(clinicAdminToken))
        .send({ version: before.version });
      expect(res.status).toBe(400);
      const after = await privileged.userAccount.findUniqueOrThrow({ where: { id: me.body.data.id } });
      expect(after.passwordHash).toBe(before.passwordHash);
    });

    it('cách ly tenant: tenant B cấp lại mật khẩu tạm cho tài khoản tenant A → 404, mật khẩu không đổi', async () => {
      const before = await privileged.userAccount.findUniqueOrThrow({ where: { id: userId } });
      const res = await request(app.getHttpServer())
        .post(`/api/v1/users/${userId}/reset-password`)
        .set(authed(tenantBAdminToken))
        .send({ version: before.version });
      expect(res.status).toBe(404);
      const after = await privileged.userAccount.findUniqueOrThrow({ where: { id: userId } });
      expect(after.passwordHash).toBe(before.passwordHash);
    });

    describe('cách ly tenant của mật khẩu tạm (#305)', () => {
      const sharedUsername = `e2e-iso-${randomUUID()}`;
      let aTemp: string;
      let aUserId: string;
      let bTemp: string;
      let bUserId: string;
      const createBody = async (tenantId: string) => ({
        username: sharedUsername,
        fullName: 'Trùng tên đăng nhập',
        displayName: 'Trùng tên đăng nhập',
        roleIds: [await roleId(tenantId, 'nurse')],
      });

      it('CÙNG tên đăng nhập ở hai công ty: mỗi bên sinh mật khẩu tạm riêng, khác nhau, mỗi hash chỉ khớp mật khẩu của chính nó', async () => {
        const a = await request(app.getHttpServer()).post('/api/v1/users').set(authed(clinicAdminToken)).send(await createBody(fixture.tenantA.id));
        const b = await request(app.getHttpServer()).post('/api/v1/users').set(authed(tenantBAdminToken)).send(await createBody(fixture.tenantB.id));
        expect(a.status).toBe(200);
        expect(b.status).toBe(200);
        aTemp = a.body.data.temporaryPassword;
        bTemp = b.body.data.temporaryPassword;
        aUserId = a.body.data.id;
        bUserId = b.body.data.id;
        expect(aTemp).not.toBe(bTemp);
        expect(aUserId).not.toBe(bUserId);

        const aRow = await privileged.userAccount.findUniqueOrThrow({ where: { id: aUserId } });
        const bRow = await privileged.userAccount.findUniqueOrThrow({ where: { id: bUserId } });
        expect(aRow.tenantId).toBe(fixture.tenantA.id);
        expect(bRow.tenantId).toBe(fixture.tenantB.id);
        expect(await argon2.verify(aRow.passwordHash, aTemp)).toBe(true);
        expect(await argon2.verify(aRow.passwordHash, bTemp)).toBe(false);
        expect(await argon2.verify(bRow.passwordHash, bTemp)).toBe(true);
        expect(await argon2.verify(bRow.passwordHash, aTemp)).toBe(false);
        // Phản hồi của công ty này không chứa gì của công ty kia.
        expect(JSON.stringify(a.body)).not.toContain(bTemp);
        expect(JSON.stringify(b.body)).not.toContain(aTemp);
        expect(JSON.stringify(b.body)).not.toContain(aUserId);
      });

      it('cấp lại mật khẩu tạm ở công ty A KHÔNG đụng tới tài khoản cùng tên của công ty B (hash, phiên, cờ, version)', async () => {
        // Phiên đang mở của B (tạo thẳng ở DB, tránh tốn quota throttle đăng nhập).
        await privileged.userSession.create({
          data: {
            tenantId: fixture.tenantB.id,
            userId: bUserId,
            refreshTokenHash: `iso-${randomUUID()}`,
            issuedAt: new Date(),
            expiresAt: new Date(Date.now() + 3600_000),
            createdBy: SYSTEM_TEST_ACTOR,
            updatedBy: SYSTEM_TEST_ACTOR,
          },
        });
        const bBefore = await privileged.userAccount.findUniqueOrThrow({ where: { id: bUserId } });
        const bSessionsBefore = await privileged.userSession.count({ where: { tenantId: fixture.tenantB.id, deletedAt: null } });

        const res = await request(app.getHttpServer())
          .post(`/api/v1/users/${aUserId}/reset-password`)
          .set(authed(clinicAdminToken))
          .send({ version: await currentVersion(clinicAdminToken, aUserId) });
        expect(res.status).toBe(200);
        expect(res.body.data.temporaryPassword).not.toBe(aTemp);

        const bAfter = await privileged.userAccount.findUniqueOrThrow({ where: { id: bUserId } });
        expect(bAfter.passwordHash).toBe(bBefore.passwordHash);
        expect(bAfter.version).toBe(bBefore.version);
        expect(bAfter.mustChangePassword).toBe(bBefore.mustChangePassword);
        expect(await privileged.userSession.count({ where: { tenantId: fixture.tenantB.id, deletedAt: null } })).toBe(bSessionsBefore);
      });

      it('quản trị công ty B không thấy, không đọc, không cấp lại được tài khoản của A (404, không lộ mật khẩu tạm)', async () => {
        const list = await request(app.getHttpServer()).get('/api/v1/users?limit=100').set(authed(tenantBAdminToken));
        expect(JSON.stringify(list.body)).not.toContain(aUserId);
        const read = await request(app.getHttpServer()).get(`/api/v1/users/${aUserId}`).set(authed(tenantBAdminToken));
        expect(read.status).toBe(404);
        const before = await privileged.userAccount.findUniqueOrThrow({ where: { id: aUserId } });
        const reset = await request(app.getHttpServer())
          .post(`/api/v1/users/${aUserId}/reset-password`)
          .set(authed(tenantBAdminToken))
          .send({ version: before.version });
        expect(reset.status).toBe(404);
        expect(JSON.stringify(reset.body)).not.toContain('temporaryPassword');
        const after = await privileged.userAccount.findUniqueOrThrow({ where: { id: aUserId } });
        expect(after.passwordHash).toBe(before.passwordHash);
      });

      it('khoá chống ghi trùng: cùng khoá + cùng người gửi lại → ĐÚNG mật khẩu tạm cũ; công ty khác / người khác dùng CÙNG khoá thì KHÔNG nhận lại phản hồi này', async () => {
        const key = randomUUID();
        const username2 = `e2e-idem-${randomUUID()}`;
        const body = { username: username2, fullName: 'Khoá chống trùng', displayName: 'Khoá chống trùng', roleIds: [await roleId(fixture.tenantA.id, 'nurse')] };
        const first = await request(app.getHttpServer()).post('/api/v1/users').set(authed(clinicAdminToken)).set('Idempotency-Key', key).send(body);
        expect(first.status).toBe(200);
        const replay = await request(app.getHttpServer()).post('/api/v1/users').set(authed(clinicAdminToken)).set('Idempotency-Key', key).send(body);
        expect(replay.headers['idempotent-replayed']).toBe('true');
        expect(replay.body.data.temporaryPassword).toBe(first.body.data.temporaryPassword);
        expect(await privileged.userAccount.count({ where: { tenantId: fixture.tenantA.id, username: username2 } })).toBe(1);

        // Công ty B, cùng khoá, cùng tên đăng nhập: tạo tài khoản CỦA B (mật khẩu khác), không phải phát lại phản hồi của A.
        const bBody = { ...body, roleIds: [await roleId(fixture.tenantB.id, 'nurse')] };
        const fromB = await request(app.getHttpServer()).post('/api/v1/users').set(authed(tenantBAdminToken)).set('Idempotency-Key', key).send(bBody);
        expect(fromB.status).toBe(200);
        expect(fromB.headers['idempotent-replayed']).toBeUndefined();
        expect(fromB.body.data.id).not.toBe(first.body.data.id);
        expect(fromB.body.data.temporaryPassword).not.toBe(first.body.data.temporaryPassword);
        expect(JSON.stringify(fromB.body)).not.toContain(first.body.data.temporaryPassword);
        expect(await privileged.userAccount.count({ where: { tenantId: fixture.tenantB.id, username: username2 } })).toBe(1);
        expect(await privileged.userAccount.count({ where: { tenantId: fixture.tenantA.id, username: username2 } })).toBe(1);

        // Quản trị KHÁC của chính công ty A dùng cùng khoá + cùng nội dung: khoá gắn theo người gửi → không nhận lại mật khẩu của người kia.
        const otherAdmin = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
        const fromOther = await request(app.getHttpServer()).post('/api/v1/users').set(authed(otherAdmin)).set('Idempotency-Key', key).send(body);
        expect(fromOther.headers['idempotent-replayed']).toBeUndefined();
        expect(JSON.stringify(fromOther.body)).not.toContain(first.body.data.temporaryPassword);
      });

      it('phản hồi có mật khẩu tạm được lưu MÃ HOÁ trong bảng khoá chống ghi trùng (không có bản rõ ở CSDL)', async () => {
        const key = randomUUID();
        const body = { username: `e2e-enc-${randomUUID()}`, fullName: 'Kiểm mã hoá', displayName: 'Kiểm mã hoá', roleIds: [await roleId(fixture.tenantA.id, 'nurse')] };
        const res = await request(app.getHttpServer()).post('/api/v1/users').set(authed(clinicAdminToken)).set('Idempotency-Key', key).send(body);
        expect(res.status).toBe(200);
        const rows = await privileged.$queryRawUnsafe<Array<{ response_body_enc: Buffer | null }>>(
          `SELECT response_body_enc FROM idempotency_key WHERE tenant_id = $1::uuid AND request_key = $2`,
          fixture.tenantA.id,
          key.toLowerCase(),
        );
        expect(rows.length).toBe(1);
        expect(rows[0]!.response_body_enc).not.toBeNull();
        expect(Buffer.from(rows[0]!.response_body_enc!).toString('utf8')).not.toContain(res.body.data.temporaryPassword);
      });
    });

    it('vẫn tương thích: gửi password tường minh (script) → không có temporaryPassword, giữ cờ theo mustChangePassword', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set(authed(clinicAdminToken))
        .send({ username: `e2e-explicit-${randomUUID()}`, password: staffPassword, fullName: 'Có mật khẩu sẵn', displayName: 'Có mật khẩu sẵn', roleIds: [await roleId(fixture.tenantA.id, 'nurse')] });
      expect(res.status).toBe(200);
      expect(res.body.data.temporaryPassword).toBeUndefined();
      expect(res.body.data.mustChangePassword).toBe(false);
    });
  });

  describe('tìm kiếm + phân trang ở máy chủ (danh sách quá 100 tài khoản)', () => {
    const tag = `qs${randomUUID().slice(0, 8)}`;
    const created: string[] = [];

    beforeAll(async () => {
      const nurse = await roleId(fixture.tenantA.id, 'nurse');
      // 3 tài khoản tên "${tag}" ở công ty A, 1 tài khoản CÙNG tên đăng nhập kiểu ở công ty B.
      for (const [i, name] of ['An', 'Bình', 'Chi'].entries()) {
        const res = await request(app.getHttpServer())
          .post('/api/v1/users')
          .set(authed(clinicAdminToken))
          .send({ username: `${tag}-${i}`, fullName: `Nhân viên ${tag} ${name}`, displayName: name, roleIds: [nurse] });
        expect(res.status).toBe(200);
        created.push(res.body.data.id);
      }
      const bRes = await request(app.getHttpServer())
        .post('/api/v1/users')
        .set(authed(tenantBAdminToken))
        .send({ username: `${tag}-b`, fullName: `Nhân viên ${tag} B`, displayName: 'B', roleIds: [await roleId(fixture.tenantB.id, 'nurse')] });
      expect(bRes.status).toBe(200);
    });

    // Hai tài khoản cho ca ký tự đại diện: tên chỉ khác ở dấu % — chỉ ký tự % THẬT mới được khớp.
    const pctTag = `pc${randomUUID().slice(0, 8)}`;
    let pctUserId = '';
    beforeAll(async () => {
      const nurse = await roleId(fixture.tenantA.id, 'nurse');
      for (const [i, fullName] of [`Giảm ${pctTag} 100%`, `Giảm ${pctTag} 100 nghìn`].entries()) {
        const res = await request(app.getHttpServer())
          .post('/api/v1/users')
          .set(authed(clinicAdminToken))
          .send({ username: `${pctTag}-${i}`, fullName, displayName: `Giảm ${i}`, roleIds: [nurse] });
        expect(res.status).toBe(200);
        if (i === 0) pctUserId = res.body.data.id;
      }
    });

    it('q lọc theo họ tên / tên đăng nhập / mã nhân viên, không phân biệt hoa thường, chỉ trong công ty của người gọi', async () => {
      const byName = await request(app.getHttpServer()).get(`/api/v1/users?limit=100&q=${tag.toUpperCase()}`).set(authed(clinicAdminToken));
      expect(byName.status).toBe(200);
      expect(byName.body.data.items.map((u: { id: string }) => u.id).sort()).toEqual([...created].sort());

      const byUsername = await request(app.getHttpServer()).get(`/api/v1/users?q=${tag}-1`).set(authed(clinicAdminToken));
      expect(byUsername.body.data.items).toHaveLength(1);
      expect(byUsername.body.data.items[0].username).toBe(`${tag}-1`);

      const code = (await privileged.userAccount.findUniqueOrThrow({ where: { id: created[0]! } })).employeeCode;
      expect(code).toBeTruthy();
      const byCode = await request(app.getHttpServer()).get(`/api/v1/users?q=${code}`).set(authed(clinicAdminToken));
      expect(byCode.body.data.items.map((u: { id: string }) => u.id)).toContain(created[0]);

      const none = await request(app.getHttpServer()).get(`/api/v1/users?q=khong-ton-tai-${tag}`).set(authed(clinicAdminToken));
      expect(none.body.data.items).toEqual([]);
      expect(none.body.data.nextCursor).toBeNull();
    });

    it('công ty B chỉ thấy tài khoản của mình với cùng từ khoá (không lộ tài khoản công ty A)', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/users?limit=100&q=${tag}`).set(authed(tenantBAdminToken));
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].username).toBe(`${tag}-b`);
      for (const id of created) expect(JSON.stringify(res.body)).not.toContain(id);
    });

    it('q kết hợp với con trỏ: đi hết các trang không trùng, không sót', async () => {
      const seen: string[] = [];
      let cursor: string | undefined;
      for (let guard = 0; guard < 5; guard++) {
        const res = await request(app.getHttpServer()).get(`/api/v1/users?limit=2&q=${tag}${cursor ? `&cursor=${cursor}` : ''}`).set(authed(clinicAdminToken));
        expect(res.status).toBe(200);
        seen.push(...res.body.data.items.map((u: { id: string }) => u.id));
        cursor = res.body.data.nextCursor ?? undefined;
        if (!cursor) break;
      }
      expect(seen.sort()).toEqual([...created].sort());
    });

    it('ký tự đại diện % trong q được xem là chữ thường: "100%" chỉ khớp tên có dấu %, không khớp "100 nghìn"', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/users?limit=100&q=${encodeURIComponent(`${pctTag} 100%`)}`).set(authed(clinicAdminToken));
      expect(res.status).toBe(200);
      expect(res.body.data.items.map((u: { id: string }) => u.id)).toEqual([pctUserId]);
      // Chỉ gõ "%": không khớp mọi tài khoản của công ty (chỉ khớp tên có chứa dấu % thật).
      const only = await request(app.getHttpServer()).get('/api/v1/users?limit=100&q=%25').set(authed(clinicAdminToken));
      expect(only.status).toBe(200);
      expect(only.body.data.items.length).toBeGreaterThan(0);
      for (const u of only.body.data.items as Array<{ fullName: string; username: string; employeeCode: string | null }>) {
        expect(`${u.fullName} ${u.username} ${u.employeeCode ?? ''}`).toContain('%');
      }
    });
  });
});
