import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { ACTIVE_INGREDIENT_SEED, CROSS_ALLERGY_GROUP_SEED } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedActiveIngredientCatalogForTenant } from '../../infrastructure/persistence/seed-active-ingredients';

interface Item {
  id: string;
  code: string;
  name: string;
  version: number;
  atcCode: string | null;
  crossAllergyGroupCode: string | null;
  altNames: string[];
}

/**
 * HTTP e2e — Kho hoạt chất mặc định + Nhóm dị ứng chéo (docs/DECISIONS.md #338): nạp đủ bộ, chạy lại không nhân đôi, mục đã có chỉ được điền phần thiếu,
 * Mã ATC KHÔNG bắt buộc (chỉ kiểm định dạng khi có), tên khác/nhóm sửa được, công ty khác không thấy dữ liệu của nhau.
 */
describe('HTTP e2e — kho hoạt chất mặc định', () => {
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
  async function list(token: string, category: string): Promise<Item[]> {
    const res = await http().get(`/api/v1/reference-catalog/${category}?includeInactive=true`).set(authed(token));
    expect(res.status).toBe(200);
    return res.body.data.items as Item[];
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

    fixture = await createTwoTenantFixture(privileged, 'KhoHoatChat e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    // Công ty B đã có sẵn hoạt chất "Ambroxol hydroclorid" (tên khác muối so với kho) và 1 mã do phòng khám tự đặt ATC riêng.
    await privileged.referenceCatalog.create({
      data: { tenantId: fixture.tenantB.id, category: 'ACTIVE_INGREDIENT', code: 'HC00001', name: 'Ambroxol hydroclorid', sortOrder: 0, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await privileged.referenceCatalog.create({
      data: { tenantId: fixture.tenantB.id, category: 'ACTIVE_INGREDIENT', code: 'HC00002', name: 'Amoxicillin', atcCode: 'J01CA04', crossAllergyGroupCode: 'NHOM_RIENG', sortOrder: 0, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await seedActiveIngredientCatalogForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedActiveIngredientCatalogForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    adminA = await createAdmin(fixture.tenantA.id);
    adminB = await createAdmin(fixture.tenantB.id);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('công ty mới được nạp đủ kho hoạt chất và 108 nhóm dị ứng chéo', async () => {
    const items = await list(adminA, 'ACTIVE_INGREDIENT');
    expect(items).toHaveLength(ACTIVE_INGREDIENT_SEED.length);
    expect(new Set(items.map((i) => i.code)).size).toBe(items.length);
    const groups = await list(adminA, 'CROSS_ALLERGY_GROUP');
    expect(groups).toHaveLength(CROSS_ALLERGY_GROUP_SEED.length);
    expect(groups.find((g) => g.code === 'BETA_LACTAM_PENICILLIN')?.name).toBe('Penicillin');
  });

  it('nạp lại lần hai không nhân đôi và không đổi version', async () => {
    const before = await list(adminA, 'ACTIVE_INGREDIENT');
    await seedActiveIngredientCatalogForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    const after = await list(adminA, 'ACTIVE_INGREDIENT');
    expect(after).toHaveLength(before.length);
    expect(after.map((i) => i.version)).toEqual(before.map((i) => i.version));
  });

  it('mục đã có (khác hậu tố muối) chỉ được điền phần thiếu; giá trị phòng khám đã nhập không bị đè', async () => {
    const items = await list(adminB, 'ACTIVE_INGREDIENT');
    expect(items).toHaveLength(ACTIVE_INGREDIENT_SEED.length); // không tạo "Ambroxol" và "Amoxicillin" thứ hai
    const ambroxol = items.find((i) => i.code === 'HC00001')!;
    expect(ambroxol.name).toBe('Ambroxol hydroclorid');
    expect(ambroxol.atcCode).toBe(ACTIVE_INGREDIENT_SEED.find((s) => s.name === 'Ambroxol')?.atc);
    const amox = items.find((i) => i.code === 'HC00002')!;
    expect(amox.crossAllergyGroupCode).toBe('NHOM_RIENG');
    expect(amox.atcCode).toBe('J01CA04');
  });

  it('Mã ATC không bắt buộc: tạo không ATC được; ATC sai định dạng bị từ chối; sửa/xoá ATC được', async () => {
    const ok = await http().post('/api/v1/reference-catalog').set(authed(adminA)).send({ category: 'ACTIVE_INGREDIENT', name: 'Hoạt chất thử nghiệm', sortOrder: 0 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const created = ok.body.data as Item;
    expect(created.atcCode).toBeNull();
    expect(created.altNames).toEqual([]);

    const bad = await http().patch(`/api/v1/reference-catalog/${created.id}`).set(authed(adminA)).send({ version: created.version, atcCode: 'J01' });
    expect(bad.status).toBe(400);

    const set = await http()
      .patch(`/api/v1/reference-catalog/${created.id}`)
      .set(authed(adminA))
      .send({ version: created.version, atcCode: 'j01ca04', altNames: ['Test INN'], crossAllergyGroupCode: 'BETA_LACTAM_PENICILLIN' });
    expect(set.status, JSON.stringify(set.body)).toBe(200);
    expect(set.body.data).toMatchObject({ atcCode: 'J01CA04', altNames: ['Test INN'], crossAllergyGroupCode: 'BETA_LACTAM_PENICILLIN' });

    const cleared = await http().patch(`/api/v1/reference-catalog/${created.id}`).set(authed(adminA)).send({ version: set.body.data.version, atcCode: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data.atcCode).toBeNull();
  });

  it('thêm Nhóm dị ứng chéo của phòng khám: mã tự sinh tiền tố NC', async () => {
    const res = await http().post('/api/v1/reference-catalog').set(authed(adminA)).send({ category: 'CROSS_ALLERGY_GROUP', name: 'Nhóm riêng của phòng khám', altNames: ['Tên Anh'], sortOrder: 0 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.code).toMatch(/^NC\d+$/);
    expect(res.body.data.altNames).toEqual(['Tên Anh']);
  });

  it('cô lập công ty: nhóm/hoạt chất tự thêm ở công ty A không xuất hiện ở công ty B', async () => {
    const a = await list(adminA, 'CROSS_ALLERGY_GROUP');
    const b = await list(adminB, 'CROSS_ALLERGY_GROUP');
    expect(a.some((g) => g.name === 'Nhóm riêng của phòng khám')).toBe(true);
    expect(b.some((g) => g.name === 'Nhóm riêng của phòng khám')).toBe(false);
    const bItems = await list(adminB, 'ACTIVE_INGREDIENT');
    expect(bItems.some((i) => i.name === 'Hoạt chất thử nghiệm')).toBe(false);
  });
});
