import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { SYSTEM_INCOME_EXPENSE_TYPE_CODES } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedReferenceCatalogForTenant } from '../../infrastructure/persistence/seed-reference-catalog';

interface CatalogItem {
  id: string;
  code: string;
  name: string;
  isActive: boolean;
  direction: 'INCOME' | 'EXPENSE' | null;
  sortOrder: number;
  version: number;
}

/**
 * Loại thu chi do HỆ THỐNG tự dùng (PATIENT_ADVANCE, SUPPLIER_DEBT_PAYMENT, SUPPLIER_REFUND — `packages/core/src/reference-catalog/system-codes.ts`):
 * máy chủ chỉ cho đổi tên/thứ tự; ẩn, đổi mã, gán chiều thu/chi đều bị từ chối (422) — gán chiều sẽ làm dòng lọt vào form lập phiếu tay.
 */
describe('HTTP e2e — Loại thu chi hệ thống (reference_catalog, mục hệ thống tự dùng)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let adminA: string;
  let adminB: string;

  async function createAdmin(tenantId: string): Promise<string> {
    const username = `e2e-admin-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: 'Admin', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: 'clinic_admin' } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  async function types(token: string): Promise<CatalogItem[]> {
    const res = await http().get('/api/v1/reference-catalog/INCOME_EXPENSE_TYPE?includeInactive=true').set(authed(token));
    expect(res.status).toBe(200);
    return res.body.data.items as CatalogItem[];
  }

  async function systemItem(token: string, code = 'PATIENT_ADVANCE'): Promise<CatalogItem> {
    return (await types(token)).find((i) => i.code === code)!;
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

    fixture = await createTwoTenantFixture(privileged, 'LoaiThuChiHeThong e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await seedReferenceCatalogForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    }
    adminA = await createAdmin(fixture.tenantA.id);
    adminB = await createAdmin(fixture.tenantB.id);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('dữ liệu seed khớp hằng số lõi: đúng các dòng không có chiều thu/chi là mã hệ thống', async () => {
    const noDirection = (await types(adminA)).filter((i) => i.direction === null).map((i) => i.code);
    expect(noDirection.sort()).toEqual([...SYSTEM_INCOME_EXPENSE_TYPE_CODES].sort());
  });

  it('ẩn bằng DELETE hoặc PATCH isActive=false → 422 REFERENCE_CATALOG_SYSTEM_ITEM, dòng vẫn đang dùng', async () => {
    for (const code of SYSTEM_INCOME_EXPENSE_TYPE_CODES) {
      const row = await systemItem(adminA, code);
      const del = await http().delete(`/api/v1/reference-catalog/${row.id}?version=${row.version}`).set(authed(adminA));
      expect(del.status, JSON.stringify(del.body)).toBe(422);
      expect(del.body.error.code).toBe('REFERENCE_CATALOG_SYSTEM_ITEM');
      const patch = await http().patch(`/api/v1/reference-catalog/${row.id}`).set(authed(adminA)).send({ version: row.version, isActive: false });
      expect(patch.status).toBe(422);
      expect(await systemItem(adminA, code)).toMatchObject({ isActive: true, version: row.version });
    }
  });

  it('gán chiều thu/chi hoặc đổi mã → 422, dòng giữ nguyên không chiều (không lọt vào form lập phiếu tay)', async () => {
    const row = await systemItem(adminA);
    for (const body of [{ direction: 'EXPENSE' }, { direction: 'INCOME' }, { code: 'TC99999' }]) {
      const res = await http().patch(`/api/v1/reference-catalog/${row.id}`).set(authed(adminA)).send({ version: row.version, ...body });
      expect(res.status, JSON.stringify(body)).toBe(422);
      expect(res.body.error.code).toBe('REFERENCE_CATALOG_SYSTEM_ITEM');
    }
    expect(await systemItem(adminA)).toMatchObject({ code: 'PATIENT_ADVANCE', direction: null, version: row.version });
  });

  it('vẫn đổi được tên hiển thị + thứ tự (và gửi lại cùng mã thì không bị coi là đổi mã)', async () => {
    const row = await systemItem(adminA, 'SUPPLIER_REFUND');
    const res = await http()
      .patch(`/api/v1/reference-catalog/${row.id}`)
      .set(authed(adminA))
      .send({ version: row.version, code: row.code, name: 'NCC hoàn tiền (đổi tên)', sortOrder: 3 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ code: 'SUPPLIER_REFUND', name: 'NCC hoàn tiền (đổi tên)', sortOrder: 3, direction: null, isActive: true });
  });

  it('công ty đã lỡ ẩn dòng từ trước vẫn khôi phục được', async () => {
    const row = await systemItem(adminA, 'SUPPLIER_DEBT_PAYMENT');
    await privileged.referenceCatalog.update({ where: { id: row.id }, data: { isActive: false } });
    const hidden = await systemItem(adminA, 'SUPPLIER_DEBT_PAYMENT');
    expect(hidden.isActive).toBe(false);
    const res = await http().post(`/api/v1/reference-catalog/${hidden.id}/reactivate?version=${hidden.version}`).set(authed(adminA));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.isActive).toBe(true);
  });

  it('loại thu chi thường (do phòng khám tự thêm) vẫn ẩn và đổi chiều được như cũ', async () => {
    const created = await http()
      .post('/api/v1/reference-catalog')
      .set(authed(adminA))
      .send({ category: 'INCOME_EXPENSE_TYPE', name: 'Chi thử hệ thống', sortOrder: 9, direction: 'EXPENSE' });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const item = created.body.data as CatalogItem;
    const patched = await http().patch(`/api/v1/reference-catalog/${item.id}`).set(authed(adminA)).send({ version: item.version, direction: 'INCOME' });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect(patched.body.data.direction).toBe('INCOME');
    const hidden = await http().delete(`/api/v1/reference-catalog/${item.id}?version=${patched.body.data.version}`).set(authed(adminA));
    expect(hidden.status).toBe(200);
    expect(hidden.body.data.isActive).toBe(false);
  });

  it('công ty B: dòng hệ thống của B cũng được bảo vệ, và dùng id dòng của A → 404 (không lộ, không đụng)', async () => {
    const rowB = await systemItem(adminB);
    const del = await http().delete(`/api/v1/reference-catalog/${rowB.id}?version=${rowB.version}`).set(authed(adminB));
    expect(del.status).toBe(422);

    const rowA = await systemItem(adminA);
    const cross = await http().patch(`/api/v1/reference-catalog/${rowA.id}`).set(authed(adminB)).send({ version: rowA.version, name: 'Lén đổi tên' });
    expect(cross.status).toBe(404);
    expect((await systemItem(adminA)).name).toBe(rowA.name);
  });
});
