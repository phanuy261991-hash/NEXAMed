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
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

interface ProductItem {
  drugId: string;
  code: string;
  name: string;
  manufacturerCode: string | null;
  countryOfOrigin: string | null;
  isActive: boolean;
}
interface VaccineItem {
  id: string;
  name: string;
  products: ProductItem[];
}

/**
 * HTTP e2e — sản phẩm vắc-xin (docs/DECISIONS.md #341, N4 lát 2b): mặt hàng kho loại Vắc-xin, nối/gỡ vào vắc-xin, mỗi mặt hàng chỉ một vắc-xin,
 * vắc-xin không lọt vào hàng "bán được" (kê đơn/phát), không đổi sang/khỏi loại Vắc-xin, cô lập 2 công ty, nhật ký.
 */
describe('HTTP e2e — sản phẩm vắc-xin (mặt hàng kho loại Vắc-xin)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let adminA: string;
  let adminB: string;
  let doctorA: string;

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createUser(tenantId: string, roleName: string): Promise<string> {
    const username = `e2e-vprod-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: roleName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(login.status, JSON.stringify(login.body)).toBe(200);
    return login.body.data.accessToken as string;
  }

  /** Mặt hàng kho tạo qua API thật (đi qua kiểm Zod + service). `itemType` mặc định VACCINE. */
  const drugBody = (overrides: Record<string, unknown> = {}) => ({
    code: `VX-${randomUUID().slice(0, 8)}`,
    name: `Vắc-xin thử ${randomUUID().slice(0, 6)}`,
    itemType: 'VACCINE',
    baseUnitCode: 'LIEU',
    manufacturerCode: 'TEST_MANUFACTURER',
    defaultSellPrice: 250000,
    registrationNumber: 'QLVX-TEST-0001',
    countryOfOrigin: 'Bỉ',
    ingredients: [],
    units: [],
    isBatchManaged: true,
    ...overrides,
  });
  async function createDrug(token: string, overrides: Record<string, unknown> = {}): Promise<{ id: string; code: string; name: string }> {
    const res = await http().post('/api/v1/drugs').set(authed(token)).send(drugBody(overrides));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as { id: string; code: string; name: string };
  }
  async function createVaccine(token: string, name: string): Promise<VaccineItem> {
    const res = await http().post('/api/v1/vaccines').set(authed(token)).send({ name });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as VaccineItem;
  }
  const link = (token: string, vaccineId: string, drugId: string) => http().post(`/api/v1/vaccines/${vaccineId}/products`).set(authed(token)).send({ drugId });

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

    fixture = await createTwoTenantFixture(privileged, 'Vacxin san pham e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    adminA = await createUser(fixture.tenantA.id, 'clinic_admin');
    adminB = await createUser(fixture.tenantB.id, 'clinic_admin');
    doctorA = await createUser(fixture.tenantA.id, 'doctor');
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, ['vaccination']));
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('mặt hàng kho loại Vắc-xin', () => {
    it('tạo được; không có thuốc kiểm soát/kê đơn của thuốc (giá trị trung tính)', async () => {
      const drug = await createDrug(adminA);
      const row = await privileged.drug.findFirstOrThrow({ where: { id: drug.id } });
      expect(row.itemType).toBe('VACCINE');
      expect(row.isBatchManaged).toBe(true);
      expect(row.controlType).toBe('NORMAL');
      expect(row.doseMode).toBe('SCHEDULED');
    });

    it('bắt buộc quản lý theo lô và có số đăng ký lưu hành (400, giữ nguyên thông điệp tiếng Việt)', async () => {
      const noBatch = await http().post('/api/v1/drugs').set(authed(adminA)).send(drugBody({ isBatchManaged: false }));
      expect(noBatch.status).toBe(400);
      expect(JSON.stringify(noBatch.body)).toContain('quản lý theo lô');
      const noReg = await http().post('/api/v1/drugs').set(authed(adminA)).send(drugBody({ registrationNumber: undefined }));
      expect(noReg.status).toBe(400);
      expect(JSON.stringify(noReg.body)).toContain('số đăng ký');
      const noCountry = await http().post('/api/v1/drugs').set(authed(adminA)).send(drugBody({ countryOfOrigin: undefined }));
      expect(noCountry.status).toBe(400);
      expect(JSON.stringify(noCountry.body)).toContain('nước sản xuất');
    });

    it('không khai hoạt chất ở mặt hàng kho (400)', async () => {
      const res = await http().post('/api/v1/drugs').set(authed(adminA)).send(drugBody({ ingredients: [{ activeIngredientCode: 'TEST_INGREDIENT', strengthValue: 1000, strengthUnitCode: 'MG' }] }));
      expect(res.status).toBe(400);
    });

    it('KHÔNG lọt vào hàng "bán được" (kê đơn/phát) nhưng vẫn thấy ở danh mục kho và lọc theo loại', async () => {
      const name = `Vacxin ban ${randomUUID().slice(0, 6)}`;
      const drug = await createDrug(adminA, { name });
      const sellable = await http().get('/api/v1/drugs').query({ q: name, sellableOnly: 'true' }).set(authed(doctorA));
      expect(sellable.status, JSON.stringify(sellable.body)).toBe(200);
      expect((sellable.body.data.items as Array<{ id: string }>).some((d) => d.id === drug.id)).toBe(false);
      const all = await http().get('/api/v1/drugs').query({ q: name }).set(authed(doctorA));
      expect((all.body.data.items as Array<{ id: string }>).some((d) => d.id === drug.id)).toBe(true);
      const byType = await http().get('/api/v1/drugs').query({ q: name, itemType: 'VACCINE' }).set(authed(doctorA));
      expect((byType.body.data.items as Array<{ id: string }>).some((d) => d.id === drug.id)).toBe(true);
    });

    it('không đổi mặt hàng sang hoặc khỏi loại Vắc-xin sau khi tạo (400)', async () => {
      const vaccineDrug = await createDrug(adminA);
      const cur = await http().get(`/api/v1/drugs/${vaccineDrug.id}`).set(authed(adminA));
      const res = await http().patch(`/api/v1/drugs/${vaccineDrug.id}`).set(authed(adminA)).send({ version: cur.body.data.version, itemType: 'SUPPLY' });
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      expect(JSON.stringify(res.body)).toContain('Vắc-xin');
    });
  });

  describe('nối / gỡ sản phẩm vào vắc-xin', () => {
    it('nối mặt hàng loại Vắc-xin: hiện trong danh sách kèm mã, tên, nước sản xuất; có nhật ký', async () => {
      const vaccine = await createVaccine(adminA, `Viêm gan B ${randomUUID().slice(0, 6)}`);
      const drug = await createDrug(adminA);
      const res = await link(adminA, vaccine.id, drug.id);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const item = res.body.data as VaccineItem;
      expect(item.products).toHaveLength(1);
      expect(item.products[0]).toMatchObject({ drugId: drug.id, code: drug.code, name: drug.name, manufacturerCode: 'TEST_MANUFACTURER', countryOfOrigin: 'Bỉ', isActive: true });
      const listed = (await http().get('/api/v1/vaccines').set(authed(adminA))).body.data.items as VaccineItem[];
      expect(listed.find((v) => v.id === vaccine.id)?.products).toHaveLength(1);
      const logs = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityType: 'vaccine', entityId: vaccine.id } });
      expect(logs.map((l) => l.action)).toContain('vaccine.product_linked');
    });

    it('một vắc-xin có nhiều sản phẩm (hãng khác nhau)', async () => {
      const vaccine = await createVaccine(adminA, `Sởi ${randomUUID().slice(0, 6)}`);
      const a = await createDrug(adminA, { manufacturerCode: 'HANG_A' });
      const b = await createDrug(adminA, { manufacturerCode: 'HANG_B' });
      expect((await link(adminA, vaccine.id, a.id)).status).toBe(200);
      const res = await link(adminA, vaccine.id, b.id);
      expect(res.status).toBe(200);
      expect((res.body.data as VaccineItem).products.map((p) => p.manufacturerCode).sort()).toEqual(['HANG_A', 'HANG_B']);
    });

    it('mặt hàng chỉ thuộc MỘT vắc-xin: nối sang vắc-xin khác → 409 nêu tên vắc-xin đang giữ; gỡ rồi nối lại được', async () => {
      const first = await createVaccine(adminA, `Uốn ván ${randomUUID().slice(0, 6)}`);
      const second = await createVaccine(adminA, `Bạch hầu ${randomUUID().slice(0, 6)}`);
      const drug = await createDrug(adminA);
      expect((await link(adminA, first.id, drug.id)).status).toBe(200);
      const dup = await link(adminA, second.id, drug.id);
      expect(dup.status, JSON.stringify(dup.body)).toBe(409);
      expect(dup.body.error.code).toBe('VACCINE_PRODUCT_ALREADY_LINKED');
      expect(dup.body.error.message).toContain(first.name);

      const removed = await http().delete(`/api/v1/vaccines/${first.id}/products/${drug.id}`).set(authed(adminA));
      expect(removed.status, JSON.stringify(removed.body)).toBe(200);
      expect((removed.body.data as VaccineItem).products).toHaveLength(0);
      const again = await link(adminA, second.id, drug.id);
      expect(again.status, JSON.stringify(again.body)).toBe(200);
      // Gỡ là xoá mềm: dòng cũ vẫn còn, có lý do.
      const old = await privileged.vaccineProduct.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, vaccineId: first.id, drugId: drug.id } });
      expect(old.deletedAt).not.toBeNull();
      expect(old.deletedReason).toBe('Gỡ mặt hàng khỏi vắc-xin');
      const logs = (await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityType: 'vaccine', entityId: first.id } })).map((l) => l.action);
      expect(logs).toContain('vaccine.product_unlinked');
    });

    it('chỉ nối được mặt hàng loại Vắc-xin: thuốc → 400; mặt hàng không tồn tại → 400; id sai định dạng → 400', async () => {
      const vaccine = await createVaccine(adminA, `Thủy đậu ${randomUUID().slice(0, 6)}`);
      const medicine = await createDrug(adminA, {
        itemType: 'MEDICINE',
        drugGroupCode: 'TEST_GROUP',
        routeCode: 'TEST_ROUTE',
        dosageForm: 'Viên nén',
        isBatchManaged: false,
        ingredients: [{ activeIngredientCode: 'TEST_INGREDIENT', strengthValue: 500000, strengthUnitCode: 'MG' }],
      });
      const notVaccine = await link(adminA, vaccine.id, medicine.id);
      expect(notVaccine.status, JSON.stringify(notVaccine.body)).toBe(400);
      expect(JSON.stringify(notVaccine.body)).toContain('Vắc-xin');
      expect((await link(adminA, vaccine.id, randomUUID())).status).toBe(400);
      expect((await http().post(`/api/v1/vaccines/${vaccine.id}/products`).set(authed(adminA)).send({ drugId: 'khong-phai-uuid' })).status).toBe(400);
      expect(await privileged.vaccineProduct.count({ where: { tenantId: fixture.tenantA.id, vaccineId: vaccine.id } })).toBe(0);
    });

    it('gỡ mặt hàng không thuộc vắc-xin này → 404', async () => {
      const vaccine = await createVaccine(adminA, `HPV ${randomUUID().slice(0, 6)}`);
      const drug = await createDrug(adminA);
      expect((await http().delete(`/api/v1/vaccines/${vaccine.id}/products/${drug.id}`).set(authed(adminA))).status).toBe(404);
    });

    it('phân quyền: bác sĩ chỉ ĐỌC danh sách sản phẩm, nối/gỡ → 403', async () => {
      const vaccine = await createVaccine(adminA, `Cúm ${randomUUID().slice(0, 6)}`);
      const drug = await createDrug(adminA);
      expect((await link(adminA, vaccine.id, drug.id)).status).toBe(200);
      const listed = (await http().get('/api/v1/vaccines').set(authed(doctorA))).body.data.items as VaccineItem[];
      expect(listed.find((v) => v.id === vaccine.id)?.products).toHaveLength(1);
      expect((await link(doctorA, vaccine.id, drug.id)).status).toBe(403);
      expect((await http().delete(`/api/v1/vaccines/${vaccine.id}/products/${drug.id}`).set(authed(doctorA))).status).toBe(403);
    });

    it('CÔ LẬP công ty: B không nối/gỡ vào vắc-xin của A (404) và không nối mặt hàng kho của A (400)', async () => {
      const vaccineA = await createVaccine(adminA, `Phế cầu ${randomUUID().slice(0, 6)}`);
      const drugA = await createDrug(adminA);
      expect((await link(adminA, vaccineA.id, drugA.id)).status).toBe(200);
      const vaccineB = await createVaccine(adminB, `Phế cầu B ${randomUUID().slice(0, 6)}`);
      expect((await link(adminB, vaccineA.id, drugA.id)).status).toBe(404);
      expect((await http().delete(`/api/v1/vaccines/${vaccineA.id}/products/${drugA.id}`).set(authed(adminB))).status).toBe(404);
      expect((await link(adminB, vaccineB.id, drugA.id)).status).toBe(400);
      const listedB = (await http().get('/api/v1/vaccines').set(authed(adminB))).body.data.items as VaccineItem[];
      expect(listedB.every((v) => v.products.length === 0)).toBe(true);
    });

    it('bảng nối không có cột branch_id (dữ liệu chung cả công ty) và có đủ cột bắt buộc', async () => {
      const cols = await privileged.$queryRaw<Array<{ column_name: string }>>`SELECT column_name FROM information_schema.columns WHERE table_name = 'vaccine_product'`;
      const names = cols.map((c) => c.column_name);
      expect(names).not.toContain('branch_id');
      expect(names).toEqual(expect.arrayContaining(['id', 'tenant_id', 'created_at', 'updated_at', 'deleted_at', 'version', 'created_by', 'updated_by']));
    });
  });
});
