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
import { setDockerGatewayIpsForTest } from '../../infrastructure/network/client-ip';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36';
const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36 Edg/141.0.0.0';
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';
const GATEWAY = '172.20.0.1';
const HOUR = 3_600_000;

/**
 * HTTP e2e "Lịch sử đăng nhập" (docs/DECISIONS.md #306 bổ sung, mockup chốt 27/11/2026): `GET /users/:id/login-history` (quyền `user_account.manage`, 50 dòng/trang) và
 * `GET /users/me/login-history` (10 lần gần nhất của chính mình). Trọng tâm: đúng người, đúng công ty (tenant B không thấy tài khoản của A), địa chỉ cổng Docker hiện "không xác định",
 * sai mật khẩu thật sinh dòng thất bại có IP + trình duyệt.
 */
describe('HTTP e2e — /api/v1/users/:id/login-history và /users/me/login-history', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Staff@12345';

  let adminAToken: string;
  let doctorAToken: string;
  let adminBToken: string;
  let targetAId: string;
  let doctorAId: string;

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createUser(tenantId: string, roleName: string, label: string) {
    const username = `e2e-lh-${label}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: `User ${label}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    return { id: user.id as string, username };
  }

  async function login(tenantId: string, username: string): Promise<string> {
    const res = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return res.body.data.accessToken as string;
  }

  /** Dòng nhật ký đăng nhập của `userId` cách đây `agoMs` mili giây. */
  function row(tenantId: string, userId: string, action: string, agoMs: number, ip: string | null, userAgent: string | null) {
    return { tenantId, actorId: userId, action, entityType: 'user_account', entityId: userId, ip, userAgent, occurredAt: new Date(Date.now() - agoMs) };
  }

  beforeAll(async () => {
    setDockerGatewayIpsForTest([GATEWAY]);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();

    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();

    fixture = await createTwoTenantFixture(privileged, 'Login history e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    const adminA = await createUser(fixture.tenantA.id, 'clinic_admin', 'adminA');
    const doctorA = await createUser(fixture.tenantA.id, 'doctor', 'doctorA');
    const adminB = await createUser(fixture.tenantB.id, 'clinic_admin', 'adminB');
    const target = await createUser(fixture.tenantA.id, 'doctor', 'target');
    adminAToken = await login(fixture.tenantA.id, adminA.username);
    doctorAToken = await login(fixture.tenantA.id, doctorA.username);
    adminBToken = await login(fixture.tenantB.id, adminB.username);
    doctorAId = doctorA.id;
    targetAId = target.id;

    const A = fixture.tenantA.id;
    await privileged.auditLog.createMany({
      data: [
        row(A, targetAId, 'auth.login_success', 1 * HOUR, '::ffff:192.168.3.12', CHROME),
        row(A, targetAId, 'auth.login_failed', 2 * HOUR, '192.168.5.77', EDGE),
        row(A, targetAId, 'auth.account_locked_permanently', 3 * HOUR, '192.168.5.77', EDGE),
        row(A, targetAId, 'auth.account_unlocked_by_trusted_device', 4 * HOUR, '192.168.3.12', CHROME),
        row(A, targetAId, 'auth.login_success', 5 * HOUR, GATEWAY, SAFARI_IPHONE),
        row(A, targetAId, 'auth.login_failed', 240 * HOUR, '10.0.0.9', null),
        // Không thuộc lịch sử đăng nhập: sự kiện khác của chính tài khoản đó + đăng nhập của người khác.
        row(A, targetAId, 'auth.logout', 30 * 60_000, '192.168.3.12', CHROME),
        row(A, doctorAId, 'auth.login_failed', 30 * 60_000, '192.168.9.9', CHROME),
      ],
    });
    // 12 dòng của chính bác sĩ A để thử giới hạn 10 lần gần nhất.
    await privileged.auditLog.createMany({ data: Array.from({ length: 12 }, (_, i) => row(A, doctorAId, 'auth.login_success', (i + 1) * 60_000 * 90, `192.168.7.${i + 1}`, CHROME)) });
  });

  afterAll(async () => {
    setDockerGatewayIpsForTest(null);
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('quản trị xem một tài khoản', () => {
    it('không token → 401; bác sĩ (không có user_account.manage) → 403', async () => {
      expect((await request(app.getHttpServer()).get(`/api/v1/users/${targetAId}/login-history`)).status).toBe(401);
      expect((await request(app.getHttpServer()).get(`/api/v1/users/${targetAId}/login-history`).set(authed(doctorAToken))).status).toBe(403);
    });

    it('mới nhất trước, đúng kết quả, đếm đúng, IP cổng Docker là null, IPv6 bọc được bỏ, trình duyệt rút gọn', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/users/${targetAId}/login-history`).set(authed(adminAToken));
      expect(res.status).toBe(200);
      const { items, counts, nextCursor } = res.body.data;
      expect(nextCursor).toBeNull();
      expect(items.map((i: { result: string }) => i.result)).toEqual(['SUCCESS', 'FAILED', 'LOCKED', 'UNLOCKED_TRUSTED_DEVICE', 'SUCCESS', 'FAILED']);
      expect(items.map((i: { ip: string | null }) => i.ip)).toEqual(['192.168.3.12', '192.168.5.77', '192.168.5.77', '192.168.3.12', null, '10.0.0.9']);
      expect(items.map((i: { browser: string | null }) => i.browser)).toEqual(['Chrome 142 · Windows', 'Edge 141 · Windows', 'Edge 141 · Windows', 'Chrome 142 · Windows', 'Safari 18 · iPhone', null]);
      expect(counts).toEqual({ all: 6, failed: 3 });
    });

    it('tóm tắt: lần thành công gần nhất và số lần thất bại trong 7 ngày (lần 10 ngày trước không tính)', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/users/${targetAId}/login-history`).set(authed(adminAToken));
      expect(res.body.data.lastSuccess).toMatchObject({ ip: '192.168.3.12', browser: 'Chrome 142 · Windows' });
      expect(res.body.data.failedLast7Days).toBe(2);
    });

    it('lọc "Thất bại": chỉ sai mật khẩu và bị khoá; tổng số đếm không đổi', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/users/${targetAId}/login-history?filter=failed`).set(authed(adminAToken));
      expect(res.body.data.items.map((i: { result: string }) => i.result)).toEqual(['FAILED', 'LOCKED', 'FAILED']);
      expect(res.body.data.counts).toEqual({ all: 6, failed: 3 });
    });

    it('phân trang theo con trỏ: không trùng, không sót, trang cuối nextCursor = null', async () => {
      const seen: string[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 5; page++) {
        const res: request.Response = await request(app.getHttpServer())
          .get(`/api/v1/users/${targetAId}/login-history?limit=2${cursor ? `&cursor=${cursor}` : ''}`)
          .set(authed(adminAToken));
        expect(res.status).toBe(200);
        seen.push(...res.body.data.items.map((i: { id: string }) => i.id));
        cursor = res.body.data.nextCursor;
        if (!cursor) break;
      }
      expect(seen).toHaveLength(6);
      expect(new Set(seen).size).toBe(6);
    });

    it('con trỏ sai dạng → 400', async () => {
      expect((await request(app.getHttpServer()).get(`/api/v1/users/${targetAId}/login-history?cursor=khong-phai-uuid`).set(authed(adminAToken))).status).toBe(400);
    });

    it('CÁCH LY TENANT: quản trị công ty B hỏi tài khoản của công ty A → 404, không lộ dòng nào', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/users/${targetAId}/login-history`).set(authed(adminBToken));
      expect([403, 404]).toContain(res.status);
      expect(JSON.stringify(res.body)).not.toContain('192.168.3.12');
    });

    it('tài khoản không tồn tại → 404', async () => {
      expect((await request(app.getHttpServer()).get(`/api/v1/users/${randomUUID()}/login-history`).set(authed(adminAToken))).status).toBe(404);
    });
  });

  describe('xem chính mình', () => {
    it('không token → 401', async () => {
      expect((await request(app.getHttpServer()).get('/api/v1/users/me/login-history')).status).toBe(401);
    });

    it('bác sĩ (không quyền quản trị) xem được; đúng 10 lần gần nhất, chỉ của chính mình', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/users/me/login-history').set(authed(doctorAToken));
      expect(res.status).toBe(200);
      const { items, nextCursor, counts } = res.body.data;
      expect(items).toHaveLength(10);
      expect(nextCursor).not.toBeNull(); // còn dòng cũ hơn nhưng màn cá nhân không phân trang
      expect(counts.all).toBeGreaterThanOrEqual(12);
      // Dòng mới nhất là lần đăng nhập lấy token lúc dựng dữ liệu (127.0.0.1); kế đó là dòng thất bại 30 phút trước (192.168.9.9). Không lẫn dòng của tài khoản khác.
      const ips = items.map((i: { ip: string | null }) => i.ip);
      expect(ips).not.toContain('192.168.5.77');
      expect(ips).not.toContain('192.168.3.12');
      expect(items[0]).toMatchObject({ result: 'SUCCESS', ip: '127.0.0.1' });
      expect(items[1]).toMatchObject({ result: 'FAILED', ip: '192.168.9.9' });
    });

    it('mỗi người chỉ thấy lịch sử của chính mình: quản trị B không thấy gì của công ty A', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/users/me/login-history').set(authed(adminBToken));
      expect(res.status).toBe(200);
      expect(JSON.stringify(res.body)).not.toContain('192.168.9.9');
    });
  });

  describe('đăng nhập thật sinh dòng lịch sử', () => {
    it('sai mật khẩu rồi đăng nhập đúng: hiện FAILED rồi SUCCESS kèm IP và trình duyệt của yêu cầu', async () => {
      const fresh = await createUser(fixture.tenantA.id, 'doctor', 'fresh');
      const attempt = (pwd: string) => request(app.getHttpServer()).post('/api/v1/auth/login').set('User-Agent', CHROME).send({ tenantId: fixture.tenantA.id, username: fresh.username, password: pwd });
      expect((await attempt('Sai@123456')).status).toBe(401);
      expect((await attempt(password)).status).toBe(200);
      const res = await request(app.getHttpServer()).get(`/api/v1/users/${fresh.id}/login-history`).set(authed(adminAToken));
      expect(res.status).toBe(200);
      expect(res.body.data.items.map((i: { result: string }) => i.result)).toEqual(['SUCCESS', 'FAILED']);
      expect(res.body.data.items[0].browser).toBe('Chrome 142 · Windows');
      expect(res.body.data.items[0].ip).toBe('127.0.0.1'); // bỏ lớp ::ffff: của IPv6
      expect(res.body.data.counts).toEqual({ all: 2, failed: 1 });
    });
  });
});
