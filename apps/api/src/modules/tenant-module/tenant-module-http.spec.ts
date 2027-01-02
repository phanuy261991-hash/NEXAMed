import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Controller, Get, UseGuards, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { JwtAuthGuard } from '../../common/jwt-auth.guard';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { RequireModulePack } from './module-pack.decorator';

/** Route giả chỉ để thử `@RequireModulePack` (chưa có chức năng thật dùng gói `vaccination`). */
@Controller('probe-module-pack')
@UseGuards(JwtAuthGuard)
class ProbeController {
  @Get('guarded')
  @RequireModulePack('vaccination')
  guarded() {
    return { ok: true };
  }

  @Get('open')
  open() {
    return { ok: true };
  }
}

/**
 * HTTP e2e cho "Gói chức năng bổ sung theo công ty" (docs/DECISIONS.md #341): `GET /clinic/modules`, guard 409 `MODULE_NOT_ENABLED`,
 * bật/tắt dùng lại một dòng, nhật ký, và CÔ LẬP hai công ty (gói của công ty A không làm công ty B thấy/dùng được).
 * Gói theo CÔNG TY nên không có ca cô lập chi nhánh (không `branch_id`) — chi nhánh khác cùng công ty dùng chung một trạng thái gói.
 */
describe('HTTP e2e — gói chức năng bổ sung theo công ty (tenant_module)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let tokenA: string;
  let tokenB: string;

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const modulesOf = async (token: string) => (await http().get('/api/v1/clinic/modules').set(authed(token))).body.data.enabled as string[];
  const setPacks = (tenantId: string, enabled: Array<'vaccination'>) => privileged.$transaction((tx) => setTenantModulePacks(tx, tenantId, SYSTEM_TEST_ACTOR, enabled));

  async function loginAs(tenantId: string, label: string): Promise<string> {
    const username = `e2e-mod-${label}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: `User ${label}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: 'receptionist' } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const res = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.accessToken as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule], controllers: [ProbeController] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();

    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();
    fixture = await createTwoTenantFixture(privileged, 'Module pack e2e', []);
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    tokenA = await loginAs(fixture.tenantA.id, 'a');
    tokenB = await loginAs(fixture.tenantB.id, 'b');
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('chưa đăng nhập: 401; công ty chưa có dòng nào = mọi gói tắt', async () => {
    expect((await http().get('/api/v1/clinic/modules')).status).toBe(401);
    expect(await modulesOf(tokenA)).toEqual([]);
    expect(await modulesOf(tokenB)).toEqual([]);
  });

  it('gói tắt: route có @RequireModulePack trả 409 MODULE_NOT_ENABLED kèm thông điệp tiếng Việt nêu tên gói; route không gắn thì vẫn chạy', async () => {
    const res = await http().get('/api/v1/probe-module-pack/guarded').set(authed(tokenA));
    expect(res.status, JSON.stringify(res.body)).toBe(409);
    expect(res.body.error.code).toBe('MODULE_NOT_ENABLED');
    expect(res.body.error.message).toContain('Tiêm chủng & vắc-xin');
    expect((await http().get('/api/v1/probe-module-pack/open').set(authed(tokenA))).status).toBe(200);
    // Không đăng nhập thì 401 chứ không lộ việc gói bật hay tắt.
    expect((await http().get('/api/v1/probe-module-pack/guarded')).status).toBe(401);
  });

  it('bật cho công ty A: A thấy + dùng được, công ty B KHÔNG thấy và vẫn bị 409', async () => {
    const result = await setPacks(fixture.tenantA.id, ['vaccination']);
    expect(result).toEqual({ before: [], after: ['vaccination'], changed: true });
    expect(await modulesOf(tokenA)).toEqual(['vaccination']);
    expect((await http().get('/api/v1/probe-module-pack/guarded').set(authed(tokenA))).status).toBe(200);
    expect(await modulesOf(tokenB)).toEqual([]);
    const blocked = await http().get('/api/v1/probe-module-pack/guarded').set(authed(tokenB));
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('MODULE_NOT_ENABLED');
  });

  it('tắt rồi bật lại dùng LẠI một dòng (version tăng), đặt lại giá trị cũ không ghi gì, nhật ký có trước/sau', async () => {
    expect((await setPacks(fixture.tenantA.id, ['vaccination'])).changed).toBe(false);
    expect((await setPacks(fixture.tenantA.id, [])).after).toEqual([]);
    expect(await modulesOf(tokenA)).toEqual([]);
    expect((await http().get('/api/v1/probe-module-pack/guarded').set(authed(tokenA))).status).toBe(409);
    expect((await setPacks(fixture.tenantA.id, ['vaccination'])).after).toEqual(['vaccination']);

    const rows = await privileged.tenantModule.findMany({ where: { tenantId: fixture.tenantA.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ moduleCode: 'vaccination', isEnabled: true, version: 3, deletedAt: null });
    const audit = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'tenant_module.updated' }, orderBy: { occurredAt: 'asc' } });
    expect(audit.map((a) => [a.beforeJson, a.afterJson])).toEqual([
      [{ enabled: [] }, { enabled: ['vaccination'] }],
      [{ enabled: ['vaccination'] }, { enabled: [] }],
      [{ enabled: [] }, { enabled: ['vaccination'] }],
    ]);
    // Công ty B không có dòng nào, không có nhật ký nào.
    expect(await privileged.tenantModule.count({ where: { tenantId: fixture.tenantB.id } })).toBe(0);
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantB.id, action: 'tenant_module.updated' } })).toBe(0);
  });

  it('CSDL chặn mã mô-đun rỗng/quá dài và trùng mã trong cùng công ty', async () => {
    const insert = (code: string) =>
      privileged.tenantModule.create({ data: { tenantId: fixture.tenantB.id, moduleCode: code, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    await expect(insert('')).rejects.toThrow();
    await expect(insert('x'.repeat(41))).rejects.toThrow();
    await insert('vaccination');
    await expect(insert('vaccination')).rejects.toThrow();
  });
});
