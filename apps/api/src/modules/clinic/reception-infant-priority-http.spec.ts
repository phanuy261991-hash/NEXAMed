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

/** Công tắc "Gợi ý ưu tiên trẻ dưới 2 tháng" ở Tiếp nhận (docs/DECISIONS.md #339): mặc định TẮT, lễ tân đọc được trạng thái, chỉ người có `clinic_config.update` đổi, tách biệt theo công ty. */
describe('HTTP e2e — công tắc gợi ý ưu tiên trẻ dưới 2 tháng', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let receptionistToken: string;
  let clinicAdminToken: string;
  let tenantBAdminToken: string;
  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const status = (token: string) => http().get('/api/v1/clinic-settings/reception-infant-priority-suggestion').set(authed(token));

  async function tokenFor(tenantId: string, roleName: string): Promise<string> {
    const username = `e2e-infant-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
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
    fixture = await createTwoTenantFixture(privileged, 'InfantPriority e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    receptionistToken = await tokenFor(fixture.tenantA.id, 'receptionist');
    clinicAdminToken = await tokenFor(fixture.tenantA.id, 'clinic_admin');
    tenantBAdminToken = await tokenFor(fixture.tenantB.id, 'clinic_admin');
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('mặc định TẮT; lễ tân đọc được trạng thái dù không có quyền đọc cấu hình', async () => {
    const res = await status(receptionistToken);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toEqual({ enabled: false });
    const full = await http().get('/api/v1/clinic-settings').set(authed(clinicAdminToken));
    expect(full.body.data.receptionInfantPrioritySuggestionEnabled).toBe(false);
  });

  it('quản lý bật → lễ tân thấy bật; tắt lại → tắt; công ty khác không bị ảnh hưởng', async () => {
    const on = await http().patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ receptionInfantPrioritySuggestionEnabled: true });
    expect(on.status, JSON.stringify(on.body)).toBe(200);
    expect(on.body.data.receptionInfantPrioritySuggestionEnabled).toBe(true);
    expect((await status(receptionistToken)).body.data).toEqual({ enabled: true });
    expect((await status(tenantBAdminToken)).body.data).toEqual({ enabled: false });
    const off = await http().patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ receptionInfantPrioritySuggestionEnabled: false });
    expect(off.status).toBe(200);
    expect((await status(receptionistToken)).body.data).toEqual({ enabled: false });
  });

  it('lễ tân không đổi được công tắc (403)', async () => {
    const res = await http().patch('/api/v1/clinic-settings').set(authed(receptionistToken)).send({ receptionInfantPrioritySuggestionEnabled: true });
    expect(res.status).toBe(403);
    expect((await status(receptionistToken)).body.data).toEqual({ enabled: false });
  });
});
