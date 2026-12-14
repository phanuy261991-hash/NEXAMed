import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import type { VaccinePackTemplate } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — gói tiêm MẪU (docs/DECISIONS.md #341 lát 3a, mockup màn G): giá lấy từ mặt hàng kho hôm nay, dòng "Chọn khi bán" = "từ" giá thấp nhất,
 * tổng trừ chiết khấu / giá cố định, mũi phải có trong lịch, sản phẩm phải thuộc vắc-xin, khoá lạc quan, quyền, cô lập 2 công ty, gói tắt → 409, nhật ký.
 */
describe('HTTP e2e — gói tiêm mẫu', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let adminA: string;
  let adminB: string;
  let doctorA: string;
  let receptionistA: string;
  /** Vắc-xin A: 2 mũi, một sản phẩm 420.000 đ. Vắc-xin B: 3 mũi, hai sản phẩm 900.000 / 1.000.000 đ. */
  let vaccineA: { id: string; productId: string };
  let vaccineB: { id: string; cheapId: string; dearId: string };

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const PATH = '/api/v1/vaccine-pack-templates';

  async function createUser(tenantId: string, roleName: string): Promise<string> {
    const username = `e2e-vpack-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: roleName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(login.status, JSON.stringify(login.body)).toBe(200);
    return login.body.data.accessToken as string;
  }

  async function createDrug(token: string, defaultSellPrice: number): Promise<string> {
    const res = await http()
      .post('/api/v1/drugs')
      .set(authed(token))
      .send({
        code: `VX-${randomUUID().slice(0, 8)}`,
        name: `Vắc-xin thử ${randomUUID().slice(0, 6)}`,
        itemType: 'VACCINE',
        baseUnitCode: 'LIEU',
        manufacturerCode: 'TEST_MANUFACTURER',
        defaultSellPrice,
        registrationNumber: 'QLVX-TEST-0001',
        countryOfOrigin: 'Bỉ',
        ingredients: [],
        units: [],
        isBatchManaged: true,
      });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  /** Vắc-xin có lịch `doseCount` mũi (mũi 1 từ 2 tháng, mũi sau cách 1 tháng) và các sản phẩm theo giá cho trước. */
  async function createVaccine(token: string, doseCount: number, prices: number[]): Promise<{ id: string; drugIds: string[] }> {
    const created = await http().post('/api/v1/vaccines').set(authed(token)).send({ name: `Vắc-xin gói ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const doses = Array.from({ length: doseCount }, (_, i) => ({ doseNo: i + 1, isBooster: false, minAge: { value: 2 + i, unit: 'MONTH' }, minInterval: i === 0 ? null : { value: 1, unit: 'MONTH' } }));
    const scheduled = await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(token)).send({ version: created.body.data.version, doses });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const drugIds: string[] = [];
    for (const price of prices) {
      const drugId = await createDrug(token, price);
      const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(token)).send({ drugId });
      expect(linked.status, JSON.stringify(linked.body)).toBe(200);
      drugIds.push(drugId);
    }
    return { id: created.body.data.id as string, drugIds };
  }

  const body = (overrides: Record<string, unknown> = {}) => ({
    name: `Gói mẫu ${randomUUID().slice(0, 6)}`,
    fromAge: { value: 0, unit: 'MONTH' },
    toAge: { value: 11, unit: 'MONTH' },
    pricingMode: 'SUM_MINUS_DISCOUNT',
    discountPercent: 5,
    fixedPrice: null,
    maxExtraDiscountPercent: 3,
    validityMonths: 12,
    isActive: true,
    items: [
      { vaccineId: vaccineA.id, doseNo: 1, defaultDrugId: vaccineA.productId },
      { vaccineId: vaccineB.id, doseNo: 1, defaultDrugId: null },
    ],
    ...overrides,
  });
  const create = (token: string, overrides: Record<string, unknown> = {}) => http().post(PATH).set(authed(token)).send(body(overrides));
  const listOf = async (token: string) => {
    const res = await http().get(PATH).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items as VaccinePackTemplate[];
  };
  const countA = () => privileged.vaccinePackTemplate.count({ where: { tenantId: fixture.tenantA.id } });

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

    fixture = await createTwoTenantFixture(privileged, 'Goi tiem mau e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    adminA = await createUser(fixture.tenantA.id, 'clinic_admin');
    adminB = await createUser(fixture.tenantB.id, 'clinic_admin');
    doctorA = await createUser(fixture.tenantA.id, 'doctor');
    receptionistA = await createUser(fixture.tenantA.id, 'receptionist');
    for (const t of [fixture.tenantA, fixture.tenantB]) await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));

    const a = await createVaccine(adminA, 2, [420_000]);
    vaccineA = { id: a.id, productId: a.drugIds[0]! };
    const b = await createVaccine(adminA, 3, [1_000_000, 900_000]);
    vaccineB = { id: b.id, dearId: b.drugIds[0]!, cheapId: b.drugIds[1]! };
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('tạo gói tổng trừ chiết khấu: giá theo mặt hàng kho hôm nay, dòng "Chọn khi bán" lấy giá thấp nhất và đánh dấu tạm tính', async () => {
    const res = await create(adminA);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const t = res.body.data as VaccinePackTemplate;
    expect(t.items).toHaveLength(2);
    expect(t.items[0]).toMatchObject({ vaccineId: vaccineA.id, doseNo: 1, doseCount: 2, minAge: { value: 2, unit: 'MONTH' }, unitPrice: 420_000, priceIsFrom: false });
    expect(t.items[0]!.defaultProduct?.drugId).toBe(vaccineA.productId);
    expect(t.items[1]).toMatchObject({ vaccineId: vaccineB.id, doseNo: 1, doseCount: 3, defaultProduct: null, unitPrice: 900_000, priceIsFrom: true });
    // 1.320.000 trừ 5% = 1.254.000; có dòng "từ" nên là tạm tính.
    expect(t).toMatchObject({ retailTotal: 1_320_000, packPrice: 1_254_000, isEstimate: true, unpricedItemCount: 0, version: 1 });
  });

  it('giá cố định: bắt buộc nhập giá (400), có giá thì giá gói = giá nhập, chiết khấu mặc định bỏ về 0', async () => {
    const missing = await create(adminA, { pricingMode: 'FIXED', fixedPrice: null });
    expect(missing.status).toBe(400);
    const res = await create(adminA, { pricingMode: 'FIXED', fixedPrice: 1_000_000, items: [{ vaccineId: vaccineA.id, doseNo: 2, defaultDrugId: vaccineA.productId }] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ pricingMode: 'FIXED', fixedPrice: 1_000_000, discountPercent: 0, packPrice: 1_000_000, retailTotal: 420_000, isEstimate: false });
  });

  it('dữ liệu sai → 400, không ghi gì: mũi không có trong lịch, sản phẩm của vắc-xin khác, mũi trùng, tuổi "đến" nhỏ hơn "từ", gói rỗng', async () => {
    const before = await countA();
    const cases = [
      { items: [{ vaccineId: vaccineA.id, doseNo: 3, defaultDrugId: null }] },
      { items: [{ vaccineId: vaccineA.id, doseNo: 1, defaultDrugId: vaccineB.cheapId }] },
      { items: [{ vaccineId: vaccineA.id, doseNo: 1, defaultDrugId: null }, { vaccineId: vaccineA.id, doseNo: 1, defaultDrugId: null }] },
      { fromAge: { value: 2, unit: 'YEAR' }, toAge: { value: 11, unit: 'MONTH' } },
      { items: [] },
    ];
    for (const overrides of cases) {
      const res = await create(adminA, overrides);
      expect(res.status, JSON.stringify(res.body)).toBe(400);
    }
    expect(await countA()).toBe(before);
  });

  it('tên trùng (không phân biệt hoa/thường) → 409; công ty B dùng lại tên đó được', async () => {
    expect((await create(adminA, { name: 'Gói trẻ 12 – 24 tháng' })).status).toBe(200);
    const dup = await create(adminA, { name: 'GÓI TRẺ 12 – 24 THÁNG' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('VACCINE_PACK_TEMPLATE_DUPLICATE_NAME');
    const bVaccine = await createVaccine(adminB, 1, [100_000]);
    const inB = await create(adminB, { name: 'Gói trẻ 12 – 24 tháng', items: [{ vaccineId: bVaccine.id, doseNo: 1, defaultDrugId: null }] });
    expect(inB.status, JSON.stringify(inB.body)).toBe(200);
  });

  it('lưu lại thay TOÀN BỘ mũi, tăng version; version cũ → 409 không đổi gì; nhật ký thêm + sửa', async () => {
    const created = (await create(adminA)).body.data as VaccinePackTemplate;
    const saved = await http()
      .put(`${PATH}/${created.id}`)
      .set(authed(adminA))
      .send(body({ name: created.name, version: created.version, discountPercent: 10, items: [{ vaccineId: vaccineB.id, doseNo: 2, defaultDrugId: vaccineB.dearId }] }));
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data).toMatchObject({ version: 2, discountPercent: 10, retailTotal: 1_000_000, packPrice: 900_000, isEstimate: false });
    expect(saved.body.data.items).toHaveLength(1);
    expect(await privileged.vaccinePackTemplateItem.count({ where: { templateId: created.id, deletedAt: null } })).toBe(1);

    const stale = await http().put(`${PATH}/${created.id}`).set(authed(adminA)).send(body({ name: 'Không được', version: created.version }));
    expect(stale.status).toBe(409);
    expect((await listOf(adminA)).find((t) => t.id === created.id)).toMatchObject({ name: created.name, version: 2 });

    const actions = (await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityType: 'vaccine_pack_template', entityId: created.id } })).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['vaccine_pack_template.created', 'vaccine_pack_template.updated']));
  });

  it('quyền: bác sĩ xem được, không sửa được (403); lễ tân không xem được (403); chưa đăng nhập 401', async () => {
    expect((await http().get(PATH)).status).toBe(401);
    expect((await http().get(PATH).set(authed(doctorA))).status).toBe(200);
    expect((await http().get(PATH).set(authed(receptionistA))).status).toBe(403);
    const before = await countA();
    expect((await create(doctorA)).status).toBe(403);
    expect(await countA()).toBe(before);
  });

  it('cô lập công ty: B không thấy gói của A, không sửa được (404), không dùng được vắc-xin của A (400)', async () => {
    const aTemplate = (await create(adminA)).body.data as VaccinePackTemplate;
    expect((await listOf(adminB)).some((t) => t.id === aTemplate.id)).toBe(false);
    const put = await http().put(`${PATH}/${aTemplate.id}`).set(authed(adminB)).send(body({ name: 'Chiếm gói', version: aTemplate.version }));
    expect(put.status).toBe(404);
    const useAVaccine = await create(adminB);
    expect(useAVaccine.status).toBe(400);
    expect((await listOf(adminA)).find((t) => t.id === aTemplate.id)).toMatchObject({ name: aTemplate.name, version: 1 });
  });

  it('dữ liệu chung cả công ty (không có branch_id)', async () => {
    const columns = await privileged.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.columns WHERE column_name = 'branch_id' AND table_name IN ('vaccine_pack_template', 'vaccine_pack_template_item')`;
    expect(columns).toEqual([]);
  });

  it('gói "Tiêm chủng" tắt → 409 MODULE_NOT_ENABLED, dữ liệu còn nguyên', async () => {
    const before = await countA();
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, []));
    const res = await http().get(PATH).set(authed(adminA));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MODULE_NOT_ENABLED');
    expect(await countA()).toBe(before);
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    expect((await listOf(adminA)).length).toBe(before);
  });
});
