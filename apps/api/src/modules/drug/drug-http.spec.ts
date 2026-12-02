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

/** HTTP e2e cho module `drug` (Sprint 4, S4-03) — danh mục thuốc THEO TENANT, "Trường hợp A" đã chốt (không kho, không giá bán). */
describe('HTTP e2e — /api/v1/drugs', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let clinicAdminToken: string;
  let doctorToken: string;
  let receptionistToken: string;
  let tenantBAdminToken: string;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-drug-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({
      data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }

  function authed(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  async function createDrug(
    token: string,
    overrides: Partial<{
      code: string;
      name: string;
      itemType: 'MEDICINE' | 'SUPPLY';
      ingredients: unknown[];
      units: unknown[];
      defaultSellPrice: number;
      unitPricingEnabled: boolean;
      drugGroupCode: string;
      routeCode: string;
      manufacturer: string;
      controlType: string;
      isPrescriptionOnly: boolean;
      registrationNumber: string;
      dosageForm: string;
      countryOfOrigin: string;
      barcode: string;
      shortcutCode: string;
      doseMode: 'SCHEDULED' | 'AS_NEEDED';
      doseUnitCode: string;
      dosePerBaseUnit: number;
      dosePresets: unknown[];
      // #297 — cờ nội bộ, tính chất vật tư, bỏ trống giá bán.
      internalUseOnly: boolean;
      supplyUsageNature: 'SINGLE_USE' | 'REUSABLE' | null;
      omitPrice: boolean;
      omitCode: boolean;
      omitSupplyRequired: boolean;
    }> = {},
  ) {
    const itemType = overrides.itemType ?? 'MEDICINE';
    // Rà soát #151 đối chiếu tài liệu quy chuẩn kho thuốc/VTYT: Nhóm thuốc/Đường dùng/Hoạt chất bắt
    // buộc CHỈ khi MEDICINE (Vật tư y tế không có các khái niệm này, và không có hoạt chất — xem
    // test "Vật tư kèm hoạt chất → 400"). Giá bán/Hãng sản xuất bắt buộc cho CẢ 2 loại.
    const defaultIngredients = itemType === 'MEDICINE' ? [{ activeIngredientCode: 'TEST_INGREDIENT', strengthValue: 500000, strengthUnitCode: 'MG' }] : [];
    const res = await request(app.getHttpServer())
      .post('/api/v1/drugs')
      .set(authed(token))
      .send({
        ...(overrides.omitCode ? {} : { code: overrides.code ?? `DRG-${randomUUID().slice(0, 8)}` }),
        name: overrides.name ?? 'Paracetamol 500mg',
        itemType,
        baseUnitCode: 'VIEN',
        activeIngredient: 'Paracetamol',
        unit: 'Viên',
        concentration: '500mg',
        manufacturerCode: overrides.manufacturer ?? 'TEST_MANUFACTURER',
        ...(overrides.omitPrice ? {} : { defaultSellPrice: overrides.defaultSellPrice ?? 10000 }),
        ...(overrides.internalUseOnly !== undefined ? { internalUseOnly: overrides.internalUseOnly } : {}),
        ...(overrides.supplyUsageNature !== undefined ? { supplyUsageNature: overrides.supplyUsageNature } : {}),
        ...(itemType === 'MEDICINE'
          ? {
              drugGroupCode: overrides.drugGroupCode ?? 'TEST_GROUP',
              routeCode: overrides.routeCode ?? 'TEST_ROUTE',
              registrationNumber: overrides.registrationNumber ?? 'VD-TEST-0001',
              dosageForm: overrides.dosageForm ?? 'Viên nén',
              countryOfOrigin: overrides.countryOfOrigin ?? 'Việt Nam',
            }
          : overrides.omitSupplyRequired
            ? {}
            : {
                // Vật tư TẠO MỚI bắt buộc Phân nhóm VTYT + Số đăng ký (#297).
                drugGroupCode: overrides.drugGroupCode ?? 'TEST_SUPPLY_GROUP',
                registrationNumber: overrides.registrationNumber ?? 'GPNK-TEST-0001',
              }),
        ingredients: overrides.ingredients ?? defaultIngredients,
        units: overrides.units ?? [],
        ...(overrides.unitPricingEnabled !== undefined ? { unitPricingEnabled: overrides.unitPricingEnabled } : {}),
        ...(overrides.controlType !== undefined ? { controlType: overrides.controlType } : {}),
        ...(overrides.isPrescriptionOnly !== undefined ? { isPrescriptionOnly: overrides.isPrescriptionOnly } : {}),
        ...(overrides.barcode !== undefined ? { barcode: overrides.barcode } : {}),
        ...(overrides.shortcutCode !== undefined ? { shortcutCode: overrides.shortcutCode } : {}),
        ...(overrides.doseMode !== undefined ? { doseMode: overrides.doseMode } : {}),
        ...(overrides.doseUnitCode !== undefined ? { doseUnitCode: overrides.doseUnitCode } : {}),
        ...(overrides.dosePerBaseUnit !== undefined ? { dosePerBaseUnit: overrides.dosePerBaseUnit } : {}),
        ...(overrides.dosePresets !== undefined ? { dosePresets: overrides.dosePresets } : {}),
      });
    return res;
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

    fixture = await createTwoTenantFixture(privileged, 'Drug e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    clinicAdminToken = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    doctorToken = await createUserWithRole(fixture.tenantA.id, 'doctor');
    receptionistToken = await createUserWithRole(fixture.tenantA.id, 'receptionist');
    tenantBAdminToken = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/drugs');
    expect(res.status).toBe(401);
  });

  it('clinic_admin tạo thuốc mới → 201/200, đủ trường', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Augmentin 1g' });
    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Augmentin 1g');
    expect(res.body.data.activeIngredient).toBe('Paracetamol');
    expect(res.body.data.isActive).toBe(true);
    expect(res.body.data.version).toBe(1);
  });

  it('trùng mã thuốc trong cùng tenant → 409 DRUG_DUPLICATE_CODE', async () => {
    const code = `DRG-DUP-${randomUUID().slice(0, 8)}`;
    await createDrug(clinicAdminToken, { code });
    const res = await createDrug(clinicAdminToken, { code });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DRUG_DUPLICATE_CODE');
  });

  it('không truyền mã → máy chủ tự sinh mã MH... tăng dần, không trùng; mã tự đặt vẫn được giữ nguyên (#298 bổ sung 2)', async () => {
    const a = await createDrug(clinicAdminToken, { name: 'Tự sinh mã A', omitCode: true });
    const b = await createDrug(clinicAdminToken, { name: 'Tự sinh mã B', omitCode: true });
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.data.code).toMatch(/^MH/);
    expect(b.body.data.code).toMatch(/^MH/);
    expect(a.body.data.code).not.toBe(b.body.data.code);
    const manual = await createDrug(clinicAdminToken, { code: 'TU-DAT-' + randomUUID().slice(0, 6) });
    expect(manual.body.data.code).toMatch(/^TU-DAT-/);
  });

  it('bác sĩ (drug.read) tìm thuốc theo tên không dấu/phân biệt hoa thường → khớp', async () => {
    await createDrug(clinicAdminToken, { name: 'Cefixim 200mg' });
    const res = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: 'cefixim' }).set(authed(doctorToken));
    expect(res.status).toBe(200);
    expect(res.body.data.items.some((d: { name: string }) => d.name === 'Cefixim 200mg')).toBe(true);
  });

  it('tìm thuốc theo mã vạch (yêu cầu chủ dự án 22/09/2026) → khớp, không khớp nhầm mã vạch khác', async () => {
    const barcode = `89${randomUUID().replace(/-/g, '').slice(0, 11)}`;
    await createDrug(clinicAdminToken, { name: 'Vitamin C 500mg', barcode });
    const res = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: barcode }).set(authed(doctorToken));
    expect(res.status).toBe(200);
    expect(res.body.data.items.some((d: { name: string }) => d.name === 'Vitamin C 500mg')).toBe(true);

    const missRes = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: `${barcode}9999` }).set(authed(doctorToken));
    expect(missRes.body.data.items.some((d: { name: string }) => d.name === 'Vitamin C 500mg')).toBe(false);
  });

  it('Kho Thuốc GĐ5 — tìm thuốc gõ KHÔNG DẤU khớp tên CÓ DẤU (cột search_key)', async () => {
    await createDrug(clinicAdminToken, { name: 'Viêm phế quản - Salbutamol xịt' });
    const res = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: 'viem phe quan' }).set(authed(doctorToken));
    expect(res.status).toBe(200);
    expect(res.body.data.items.some((d: { name: string }) => d.name === 'Viêm phế quản - Salbutamol xịt')).toBe(true);
  });

  it('Kho Thuốc GĐ5 — "Gõ tắt tìm thuốc": tạo có shortcutCode, tìm đúng gõ tắt (không phân biệt hoa thường), trùng gõ tắt → 409', async () => {
    const shortcut = `pa${randomUUID().slice(0, 6)}`;
    const createRes = await createDrug(clinicAdminToken, { name: 'Paracetamol 500mg gõ tắt', shortcutCode: shortcut });
    expect(createRes.status).toBe(200);
    expect(createRes.body.data.shortcutCode).toBe(shortcut.toLowerCase());

    const searchRes = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: shortcut.toUpperCase() }).set(authed(doctorToken));
    expect(searchRes.body.data.items.some((d: { name: string }) => d.name === 'Paracetamol 500mg gõ tắt')).toBe(true);

    const dupRes = await createDrug(clinicAdminToken, { name: 'Thuốc khác', shortcutCode: shortcut.toUpperCase() });
    expect(dupRes.status).toBe(409);
    expect(dupRes.body.error.code).toBe('DRUG_DUPLICATE_SHORTCUT_CODE');
  });

  it('receptionist (drug.read) xem được danh sách nhưng không tạo được thuốc (thiếu drug.create) → 403', async () => {
    const listRes = await request(app.getHttpServer()).get('/api/v1/drugs').set(authed(receptionistToken));
    expect(listRes.status).toBe(200);

    const createRes = await createDrug(receptionistToken);
    expect(createRes.status).toBe(403);
  });

  it('clinic_admin ẩn thuốc (isActive=false) qua PATCH → mặc định không còn trong danh sách, includeInactive=true vẫn thấy', async () => {
    const created = await createDrug(clinicAdminToken, { name: 'Thuốc ẩn e2e' });
    const drugId = created.body.data.id as string;

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ isActive: false, version: 1 });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.isActive).toBe(false);
    expect(patchRes.body.data.version).toBe(2);

    const defaultList = await request(app.getHttpServer()).get('/api/v1/drugs').set(authed(doctorToken));
    expect(defaultList.body.data.items.some((d: { id: string }) => d.id === drugId)).toBe(false);

    const includeInactiveList = await request(app.getHttpServer()).get('/api/v1/drugs').query({ includeInactive: 'true' }).set(authed(doctorToken));
    expect(includeInactiveList.body.data.items.some((d: { id: string }) => d.id === drugId)).toBe(true);
  });

  it('version cũ → 409 CONCURRENT_MODIFICATION', async () => {
    const created = await createDrug(clinicAdminToken);
    const drugId = created.body.data.id as string;
    await request(app.getHttpServer()).patch(`/api/v1/drugs/${drugId}`).set(authed(clinicAdminToken)).send({ name: 'Đổi tên lần 1', version: 1 });

    const res = await request(app.getHttpServer()).patch(`/api/v1/drugs/${drugId}`).set(authed(clinicAdminToken)).send({ name: 'Đổi tên lần 2', version: 1 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONCURRENT_MODIFICATION');
  });

  it('đổi "Quản lý theo lô" khi còn tồn kho → 409 DRUG_BATCH_MANAGEMENT_CHANGE_BLOCKED; hết tồn thì đổi được (21/09/2026)', async () => {
    const created = await createDrug(clinicAdminToken, { name: 'Guard đổi Quản lý theo lô' });
    const drugId = created.body.data.id as string;
    expect(created.body.data.isBatchManaged).toBe(true); // mặc định tạo mới

    const defaultBranch = await privileged.branch.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, isDefault: true } });
    const warehouse = await privileged.warehouse.create({
      data: { tenantId: fixture.tenantA.id, branchId: defaultBranch.id, code: `WH-${randomUUID().slice(0, 6)}`, name: 'Kho test guard', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const balance = await privileged.stockBalance.create({
      data: {
        tenantId: fixture.tenantA.id,
        drugId,
        warehouseId: warehouse.id,
        batchId: null,
        quantityOnHand: 10,
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });

    // Còn tồn (10) → đổi cờ bị chặn, dù đổi sang giá trị nào.
    const blocked = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ isBatchManaged: false, version: 1 });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('DRUG_BATCH_MANAGEMENT_CHANGE_BLOCKED');

    // Sửa trường KHÁC, giữ nguyên isBatchManaged=true (không đổi giá trị) — vẫn qua được dù còn tồn.
    const unchanged = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ isBatchManaged: true, name: 'Guard đổi Quản lý theo lô (sửa tên)', version: 1 });
    expect(unchanged.status).toBe(200);

    // Hết tồn (0) → đổi cờ được bình thường.
    await privileged.stockBalance.update({ where: { id: balance.id }, data: { quantityOnHand: 0 } });
    const allowed = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ isBatchManaged: false, version: 2 });
    expect(allowed.status).toBe(200);
    expect(allowed.body.data.isBatchManaged).toBe(false);
  });

  it('cách ly tenant — tenant B không thấy/sửa được thuốc tenant A (404)', async () => {
    const created = await createDrug(clinicAdminToken);
    const drugId = created.body.data.id as string;

    const listRes = await request(app.getHttpServer()).get('/api/v1/drugs').set(authed(tenantBAdminToken));
    expect(listRes.body.data.items.some((d: { id: string }) => d.id === drugId)).toBe(false);

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(tenantBAdminToken))
      .send({ name: 'Sửa từ tenant khác', version: 1 });
    expect(patchRes.status).toBe(404);
    expect((await request(app.getHttpServer()).get(`/api/v1/drugs/${drugId}`).set(authed(tenantBAdminToken))).status).toBe(404);
  });

  it('GET /drugs/:id trả đúng 1 mặt hàng đủ chi tiết kèm version mới nhất; không đăng nhập → 401; id lạ → 404', async () => {
    const created = await createDrug(clinicAdminToken, { name: 'Thuốc lấy theo id' });
    const drugId = created.body.data.id as string;
    const patched = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ name: 'Thuốc lấy theo id (đã sửa)', version: 1 });
    expect(patched.status).toBe(200);

    const one = await request(app.getHttpServer()).get(`/api/v1/drugs/${drugId}`).set(authed(doctorToken));
    expect(one.status).toBe(200);
    expect(one.body.data).toMatchObject({ id: drugId, name: 'Thuốc lấy theo id (đã sửa)', version: 2 });
    expect(Array.isArray(one.body.data.ingredients)).toBe(true);

    expect((await request(app.getHttpServer()).get(`/api/v1/drugs/${drugId}`)).status).toBe(401);
    expect((await request(app.getHttpServer()).get('/api/v1/drugs/00000000-0000-0000-0000-000000000000').set(authed(clinicAdminToken))).status).toBe(404);
  });

  it('2 người bấm Lưu ĐỒNG THỜI cùng 1 thuốc (cùng version) → đúng 1 thành công, người kia 409 CONCURRENT_MODIFICATION, dữ liệu không bị ghi đè lẫn nhau', async () => {
    const created = await createDrug(clinicAdminToken, { name: 'Thuốc 2 người lưu cùng lúc' });
    const drugId = created.body.data.id as string;
    const save = (name: string) =>
      request(app.getHttpServer()).patch(`/api/v1/drugs/${drugId}`).set(authed(clinicAdminToken)).send({ name, version: 1 });

    const [a, b] = await Promise.all([save('Bản của máy A'), save('Bản của máy B')]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const loser = a.status === 409 ? a : b;
    expect(loser.body.error.code).toBe('CONCURRENT_MODIFICATION');

    // Bản cuối cùng là của người THẮNG (version 2), không phải trộn/ghi đè.
    const winnerName = a.status === 200 ? 'Bản của máy A' : 'Bản của máy B';
    const final = await request(app.getHttpServer()).get(`/api/v1/drugs/${drugId}`).set(authed(clinicAdminToken));
    expect(final.body.data).toMatchObject({ name: winnerName, version: 2 });
  });

  // Kho Thuốc & Vật tư y tế GĐ1 (docs/DECISIONS.md #146).
  it('GĐ1 — tạo thuốc kèm hoạt chất + chuỗi quy đổi đơn vị, đọc lại đủ dữ liệu', async () => {
    const res = await createDrug(clinicAdminToken, {
      name: 'Panadol Extra GĐ1',
      ingredients: [
        { activeIngredientCode: 'PARA', strengthValue: 500000, strengthUnitCode: 'MG' },
        { activeIngredientCode: 'CAF', strengthValue: 65000, strengthUnitCode: 'MG' },
      ],
      units: [
        { unitCode: 'Vỉ', sortOrder: 0, factorToUnitBelow: 10 },
        { unitCode: 'Hộp', sortOrder: 1, factorToUnitBelow: 10 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.itemType).toBe('MEDICINE');
    expect(res.body.data.ingredients).toHaveLength(2);
    expect(res.body.data.units).toHaveLength(2);
    expect(res.body.data.units.map((u: { unitCode: string }) => u.unitCode)).toEqual(['Vỉ', 'Hộp']);
    expect(res.body.data.unitPricingEnabled).toBe(false);
  });

  it('Giá theo từng đơn vị — mặc định TẮT, không bắt buộc giá riêng từng bậc', async () => {
    const res = await createDrug(clinicAdminToken, {
      name: 'Amoxicillin GĐ1',
      defaultSellPrice: 2000,
      units: [{ unitCode: 'Vỉ', sortOrder: 0, factorToUnitBelow: 10 }],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.unitPricingEnabled).toBe(false);
    expect(res.body.data.units[0].sellPrice).toBeNull();
  });

  it('Giá theo từng đơn vị — bật nhưng thiếu giá đơn vị nhỏ nhất → 400', async () => {
    // Gửi thẳng request (không qua helper `createDrug()`) vì cố ý OMIT `defaultSellPrice` — helper
    // luôn điền mặc định 10000 kể từ khi trường này trở thành bắt buộc (rà soát #151).
    const res = await request(app.getHttpServer())
      .post('/api/v1/drugs')
      .set(authed(clinicAdminToken))
      .send({
        code: `DRG-${randomUUID().slice(0, 8)}`,
        name: 'Cefixim GĐ1',
        itemType: 'MEDICINE',
        baseUnitCode: 'VIEN',
        manufacturer: 'Test Manufacturer',
        drugGroupCode: 'TEST_GROUP',
        routeCode: 'TEST_ROUTE',
        ingredients: [{ activeIngredientCode: 'TEST_INGREDIENT', strengthValue: 500000, strengthUnitCode: 'MG' }],
        unitPricingEnabled: true,
        units: [{ unitCode: 'Vỉ', sortOrder: 0, factorToUnitBelow: 10, sellPrice: 9000 }],
      });
    expect(res.status).toBe(400);
  });

  it('Giá theo từng đơn vị — bật nhưng thiếu giá 1 bậc quy đổi → 400', async () => {
    const res = await createDrug(clinicAdminToken, {
      name: 'Cefixim GĐ1b',
      unitPricingEnabled: true,
      defaultSellPrice: 500,
      units: [
        { unitCode: 'Vỉ', sortOrder: 0, factorToUnitBelow: 10, sellPrice: 9000 },
        { unitCode: 'Hộp', sortOrder: 1, factorToUnitBelow: 10 },
      ],
    });
    expect(res.status).toBe(400);
  });

  it('Giá theo từng đơn vị — bật + đủ giá mọi bậc → 200, đọc lại đúng giá riêng từng đơn vị', async () => {
    const res = await createDrug(clinicAdminToken, {
      name: 'Cefixim GĐ1c',
      unitPricingEnabled: true,
      defaultSellPrice: 500,
      units: [
        { unitCode: 'Vỉ', sortOrder: 0, factorToUnitBelow: 10, sellPrice: 9000 },
        { unitCode: 'Hộp', sortOrder: 1, factorToUnitBelow: 10, sellPrice: 85000 },
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.unitPricingEnabled).toBe(true);
    expect(res.body.data.defaultSellPrice).toBe(500);
    const byUnit = Object.fromEntries(res.body.data.units.map((u: { unitCode: string; sellPrice: number }) => [u.unitCode, u.sellPrice]));
    expect(byUnit['Vỉ']).toBe(9000);
    expect(byUnit['Hộp']).toBe(85000);
  });

  it('GĐ1 — sửa thuốc thay TOÀN BỘ hoạt chất (bulk-replace, không cộng dồn)', async () => {
    const created = await createDrug(clinicAdminToken, {
      ingredients: [{ activeIngredientCode: 'PARA', strengthValue: 500000, strengthUnitCode: 'MG' }],
    });
    const drugId = created.body.data.id as string;

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ version: 1, ingredients: [{ activeIngredientCode: 'IBU', strengthValue: 400000, strengthUnitCode: 'MG' }] });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.ingredients).toHaveLength(1);
    expect(patchRes.body.data.ingredients[0].activeIngredientCode).toBe('IBU');
  });

  it('GĐ1 — Vật tư y tế kèm hoạt chất → 400 (vật tư không có hoạt chất/hàm lượng)', async () => {
    const res = await createDrug(clinicAdminToken, {
      itemType: 'SUPPLY',
      ingredients: [{ activeIngredientCode: 'PARA', strengthValue: 500000, strengthUnitCode: 'MG' }],
    });
    expect(res.status).toBe(400);
  });

  it('GĐ1 — lọc theo itemType=SUPPLY chỉ trả vật tư, không lẫn thuốc', async () => {
    await createDrug(clinicAdminToken, { name: 'Bơm tiêm GĐ1', itemType: 'SUPPLY' });
    await createDrug(clinicAdminToken, { name: 'Amlodipin GĐ1', itemType: 'MEDICINE' });
    const res = await request(app.getHttpServer()).get('/api/v1/drugs').query({ itemType: 'SUPPLY' }).set(authed(doctorToken));
    expect(res.status).toBe(200);
    expect(res.body.data.items.every((d: { itemType: string }) => d.itemType === 'SUPPLY')).toBe(true);
    expect(res.body.data.items.some((d: { name: string }) => d.name === 'Bơm tiêm GĐ1')).toBe(true);
  });

  // #325 — phân trang cursor cho Danh mục Thuốc & Vật tư (kho hàng nghìn mặt hàng): chỉ khi truyền `limit`; không truyền = trả tất cả như cũ.
  it('#325 phân trang — duyệt hết các trang đúng thứ tự tên/id, không lặp, không sót (kể cả trùng tên); totalCount chỉ ở trang đầu; nextCursor null ở trang cuối', async () => {
    const prefix = `Phantrang${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    // 5 mặt hàng, hai cặp trùng tên (thứ tự phải ổn định nhờ id) — tạo xen kẽ để thứ tự tạo khác thứ tự tên.
    const names = [`${prefix} B`, `${prefix} A`, `${prefix} B`, `${prefix} C`, `${prefix} A`];
    for (const name of names) await createDrug(clinicAdminToken, { name });

    const all = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: prefix }).set(authed(doctorToken));
    expect(all.status).toBe(200);
    expect(all.body.data.items).toHaveLength(5);
    // Không truyền `limit` → giữ nguyên hình dạng cũ, không có nextCursor/totalCount.
    expect(all.body.data).not.toHaveProperty('nextCursor');
    expect(all.body.data).not.toHaveProperty('totalCount');
    const expectedIds = all.body.data.items.map((d: { id: string }) => d.id);
    expect(all.body.data.items.map((d: { name: string }) => d.name)).toEqual([...names].sort());

    const collected: string[] = [];
    let cursor: string | undefined;
    const pageSizes: number[] = [];
    for (let guard = 0; guard < 10; guard++) {
      const res = await request(app.getHttpServer())
        .get('/api/v1/drugs')
        .query({ q: prefix, limit: 2, ...(cursor ? { cursor } : {}) })
        .set(authed(doctorToken));
      expect(res.status).toBe(200);
      pageSizes.push(res.body.data.items.length);
      collected.push(...res.body.data.items.map((d: { id: string }) => d.id));
      if (guard === 0) expect(res.body.data.totalCount).toBe(5);
      else expect(res.body.data).not.toHaveProperty('totalCount');
      cursor = res.body.data.nextCursor ?? undefined;
      if (!cursor) break;
    }
    expect(pageSizes).toEqual([2, 2, 1]);
    expect(collected).toEqual(expectedIds);
    expect(new Set(collected).size).toBe(5);
  });

  it('#325 phân trang — lọc itemType/includeInactive áp cho cả đếm và các trang; limit/cursor sai định dạng → 400', async () => {
    const prefix = `Phantrang${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    const hidden = await createDrug(clinicAdminToken, { name: `${prefix} An`, itemType: 'SUPPLY' });
    await createDrug(clinicAdminToken, { name: `${prefix} Bom`, itemType: 'SUPPLY' });
    await createDrug(clinicAdminToken, { name: `${prefix} Cam`, itemType: 'MEDICINE' });
    await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${hidden.body.data.id as string}`)
      .set(authed(clinicAdminToken))
      .send({ isActive: false, version: hidden.body.data.version });

    const supplies = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: prefix, itemType: 'SUPPLY', limit: 10 }).set(authed(doctorToken));
    expect(supplies.body.data.totalCount).toBe(1);
    expect(supplies.body.data.items).toHaveLength(1);
    expect(supplies.body.data.nextCursor).toBeNull();
    const withHidden = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: prefix, itemType: 'SUPPLY', includeInactive: 'true', limit: 10 }).set(authed(doctorToken));
    expect(withHidden.body.data.totalCount).toBe(2);

    expect((await request(app.getHttpServer()).get('/api/v1/drugs').query({ limit: 201 }).set(authed(doctorToken))).status).toBe(400);
    expect((await request(app.getHttpServer()).get('/api/v1/drugs').query({ limit: 0 }).set(authed(doctorToken))).status).toBe(400);
    expect((await request(app.getHttpServer()).get('/api/v1/drugs').query({ limit: 10, cursor: 'khong-phai-uuid' }).set(authed(doctorToken))).status).toBe(400);
  });

  it('#325 phân trang — cách ly tenant: tenant B không thấy mặt hàng tenant A ở trang đầu, đếm, hay khi dùng id của tenant A làm cursor', async () => {
    const prefix = `Phantrang${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    const created = await createDrug(clinicAdminToken, { name: `${prefix} A` });
    await createDrug(clinicAdminToken, { name: `${prefix} B` });
    const idA = created.body.data.id as string;

    const first = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: prefix, limit: 10 }).set(authed(tenantBAdminToken));
    expect(first.status).toBe(200);
    expect(first.body.data.items).toHaveLength(0);
    expect(first.body.data.totalCount).toBe(0);

    const withForeignCursor = await request(app.getHttpServer()).get('/api/v1/drugs').query({ limit: 200, cursor: idA }).set(authed(tenantBAdminToken));
    expect(withForeignCursor.status).toBe(200);
    expect(withForeignCursor.body.data.items.some((d: { name: string }) => d.name.startsWith(prefix))).toBe(false);
  });

  // Rà soát #151 đối chiếu tài liệu quy chuẩn kho thuốc/VTYT — bổ sung bắt buộc Nhóm thuốc/Đường
  // dùng/Hoạt chất (chỉ Thuốc) và Giá bán/Hãng sản xuất (cả 2 loại), cùng 2 trường mới Rx/OTC +
  // phân loại kiểm soát đặc biệt (docs/DECISIONS.md #151).
  it('#151 — Thuốc thiếu Nhóm thuốc → 400', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Thiếu nhóm thuốc', drugGroupCode: '' });
    expect(res.status).toBe(400);
  });

  it('#151 — Thuốc thiếu Đường dùng → 400', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Thiếu đường dùng', routeCode: '' });
    expect(res.status).toBe(400);
  });

  it('#151 — Thuốc thiếu Hoạt chất & hàm lượng (rỗng) → 400', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Thiếu hoạt chất', ingredients: [] });
    expect(res.status).toBe(400);
  });

  it('#151 — Vật tư y tế KHÔNG bắt buộc Nhóm thuốc/Đường dùng/Hoạt chất (chỉ Thuốc mới bắt buộc)', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Vật tư OK GĐ1', itemType: 'SUPPLY' });
    expect(res.status).toBe(200);
  });

  it('"Quy cách đóng gói" (đảo ngược hoãn #151) — Vật tư y tế cũng lưu được, không giới hạn Thuốc', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/drugs')
      .set(authed(clinicAdminToken))
      .send({
        code: `DRG-${randomUUID().slice(0, 8)}`,
        name: 'Gạc y tế đóng gói',
        itemType: 'SUPPLY',
        baseUnitCode: 'VIEN',
        manufacturerCode: 'MFR_DUOC_HAU_GIANG',
        defaultSellPrice: 5000,
        drugGroupCode: 'TEST_SUPPLY_GROUP',
        registrationNumber: 'GPNK-TEST-0002',
        packagingSpec: 'Hộp 5 gói x 10 miếng',
        ingredients: [],
        units: [],
      });
    expect(res.status).toBe(200);
    expect(res.body.data.packagingSpec).toBe('Hộp 5 gói x 10 miếng');
  });

  it('#151 — thiếu Hãng sản xuất → 400 (bắt buộc cho cả Thuốc lẫn Vật tư y tế)', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Thiếu hãng SX', manufacturer: '' });
    expect(res.status).toBe(400);
  });

  it('#151 — thiếu Giá bán mặc định → 400 (bắt buộc cho cả Thuốc lẫn Vật tư y tế)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/drugs')
      .set(authed(clinicAdminToken))
      .send({
        code: `DRG-${randomUUID().slice(0, 8)}`,
        name: 'Thiếu giá bán',
        itemType: 'SUPPLY',
        baseUnitCode: 'VIEN',
        manufacturer: 'Test Manufacturer',
        drugGroupCode: 'TEST_SUPPLY_GROUP',
        registrationNumber: 'GPNK-TEST-0003',
        ingredients: [],
        units: [],
      });
    expect(res.status).toBe(400);
  });

  it('#151 — không truyền controlType/isPrescriptionOnly → mặc định NORMAL/true', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Mặc định Rx/kiểm soát' });
    expect(res.status).toBe(200);
    expect(res.body.data.controlType).toBe('NORMAL');
    expect(res.body.data.isPrescriptionOnly).toBe(true);
  });

  it('#151 — tạo thuốc kiểm soát đặc biệt + OTC tường minh → 200, đọc lại đúng; PATCH đổi lại → version tăng', async () => {
    const created = await createDrug(clinicAdminToken, {
      name: 'Morphin GĐ1',
      controlType: 'NARCOTIC',
      isPrescriptionOnly: false,
    });
    expect(created.status).toBe(200);
    expect(created.body.data.controlType).toBe('NARCOTIC');
    expect(created.body.data.isPrescriptionOnly).toBe(false);

    const drugId = created.body.data.id as string;
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ version: 1, controlType: 'PSYCHOTROPIC', isPrescriptionOnly: true });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.version).toBe(2);
    expect(patchRes.body.data.controlType).toBe('PSYCHOTROPIC');
    expect(patchRes.body.data.isPrescriptionOnly).toBe(true);
  });

  // Mở rộng #151 (chủ dự án rà soát chi tiết tài liệu, xác nhận thêm từng trường qua nhiều lượt) —
  // registrationNumber/dosageForm/countryOfOrigin bắt buộc CHỈ khi MEDICINE; defaultDosage/
  // usageInstruction/contraindications/storageConditions/barcode tùy chọn. Tất cả CHỈ có ý nghĩa với
  // MEDICINE — Vật tư y tế (VTYT) giữ nguyên hoãn, không có field nào trong nhóm này.
  it('#151 — Thuốc thiếu Số đăng ký lưu hành → 400', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Thiếu SĐK', registrationNumber: '' });
    expect(res.status).toBe(400);
  });

  it('#151 — Thuốc thiếu Dạng bào chế → 400', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Thiếu dạng bào chế', dosageForm: '' });
    expect(res.status).toBe(400);
  });

  it('#151 — Thuốc thiếu Nước sản xuất → 400', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Thiếu nước SX', countryOfOrigin: '' });
    expect(res.status).toBe(400);
  });

  it('#151 — Vật tư y tế KHÔNG bắt buộc SĐK/Dạng bào chế/Nước sản xuất', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Vật tư OK GĐ1b', itemType: 'SUPPLY' });
    expect(res.status).toBe(200);
  });

  it('#151 — tạo đủ SĐK/Dạng bào chế/Nước sản xuất + 4 trường tùy chọn → 200, đọc lại đúng; PATCH sửa lại → version tăng', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/drugs')
      .set(authed(clinicAdminToken))
      .send({
        code: `DRG-${randomUUID().slice(0, 8)}`,
        name: 'Paracetamol đầy đủ GĐ1',
        itemType: 'MEDICINE',
        baseUnitCode: 'VIEN',
        manufacturerCode: 'MFR_DUOC_HAU_GIANG',
        defaultSellPrice: 2000,
        drugGroupCode: 'TEST_GROUP',
        routeCode: 'TEST_ROUTE',
        registrationNumber: 'VD-25432-16',
        dosageForm: 'VIEN_NEN_BAO_PHIM',
        countryOfOrigin: 'VIET_NAM',
        defaultDosage: 'Uống 1 viên/lần x 2 lần/ngày',
        usageInstruction: 'Uống sau khi ăn no',
        contraindications: 'Không dùng cho người suy gan nặng',
        storageConditions: 'BAO_QUAN_KHO_RAO',
        storageLocation: 'KE_A1',
        barcode: '8938501234567',
        packagingSpec: 'Hộp 10 vỉ x 10 viên',
        ingredients: [{ activeIngredientCode: 'TEST_INGREDIENT', strengthValue: 500000, strengthUnitCode: 'MG' }],
        units: [],
      });
    expect(res.status).toBe(200);
    expect(res.body.data.registrationNumber).toBe('VD-25432-16');
    expect(res.body.data.dosageForm).toBe('VIEN_NEN_BAO_PHIM');
    expect(res.body.data.countryOfOrigin).toBe('VIET_NAM');
    expect(res.body.data.defaultDosage).toBe('Uống 1 viên/lần x 2 lần/ngày');
    expect(res.body.data.usageInstruction).toBe('Uống sau khi ăn no');
    expect(res.body.data.contraindications).toBe('Không dùng cho người suy gan nặng');
    expect(res.body.data.storageConditions).toBe('BAO_QUAN_KHO_RAO');
    expect(res.body.data.storageLocation).toBe('KE_A1');
    expect(res.body.data.barcode).toBe('8938501234567');
    expect(res.body.data.packagingSpec).toBe('Hộp 10 vỉ x 10 viên');

    const drugId = res.body.data.id as string;
    const patchRes = await request(app.getHttpServer())
      .patch(`/api/v1/drugs/${drugId}`)
      .set(authed(clinicAdminToken))
      .send({ version: 1, barcode: '8938501234568', storageConditions: null, packagingSpec: 'Hộp 10 vỉ x 10 viên nén bao phim' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.version).toBe(2);
    expect(patchRes.body.data.barcode).toBe('8938501234568');
    expect(patchRes.body.data.storageConditions).toBeNull();
    expect(patchRes.body.data.packagingSpec).toBe('Hộp 10 vỉ x 10 viên nén bao phim');
  });

  it('#151 — không truyền 5 trường tùy chọn mới → mặc định null, không lỗi', async () => {
    const res = await createDrug(clinicAdminToken, { name: 'Không có trường tuỳ chọn GĐ1' });
    expect(res.status).toBe(200);
    expect(res.body.data.defaultDosage).toBeNull();
    expect(res.body.data.usageInstruction).toBeNull();
    expect(res.body.data.contraindications).toBeNull();
    expect(res.body.data.storageConditions).toBeNull();
    expect(res.body.data.barcode).toBeNull();
  });

  describe('"Cách kê liều" của thuốc (docs/DECISIONS.md #267)', () => {
    const syrupPresets = [
      { name: 'Người lớn', doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 10 },
      { name: 'Trẻ 2 - 6 tuổi', doseMorning: 5, doseNoon: 0, doseAfternoon: 0, doseEvening: 5 },
      { name: 'Trẻ dưới 2 tuổi', doseMorning: 2.5, doseNoon: 0, doseAfternoon: 0, doseEvening: 2.5 },
    ];

    it('thuốc mới không cấu hình gì → mặc định theo buổi, không đơn vị liều, không liều mẫu', async () => {
      const res = await createDrug(clinicAdminToken, { name: 'Cách kê mặc định' });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ doseMode: 'SCHEDULED', doseUnitCode: null, dosePerBaseUnit: null, dosePresets: [] });
    });

    it('tạo dung dịch: đơn vị liều ml + mỗi Hộp 60 ml + 3 liều mẫu → đọc lại đúng, giữ thứ tự và liều lẻ 2,5', async () => {
      const res = await createDrug(clinicAdminToken, { name: 'Zyrtec cách kê', doseUnitCode: 'ml', dosePerBaseUnit: 60, dosePresets: syrupPresets });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ doseMode: 'SCHEDULED', doseUnitCode: 'ml', dosePerBaseUnit: 60 });
      expect(res.body.data.dosePresets.map((p: { name: string; sortOrder: number }) => [p.sortOrder, p.name])).toEqual([[0, 'Người lớn'], [1, 'Trẻ 2 - 6 tuổi'], [2, 'Trẻ dưới 2 tuổi']]);
      expect(res.body.data.dosePresets[2]).toMatchObject({ doseMorning: 2.5, doseNoon: 0, doseAfternoon: 0, doseEvening: 2.5 });

      const again = await request(app.getHttpServer()).get(`/api/v1/drugs/${res.body.data.id}`).set(authed(doctorToken));
      expect(again.status).toBe(200);
      expect(again.body.data.dosePresets).toHaveLength(3);
      expect(again.body.data.dosePerBaseUnit).toBe(60);
    });

    it('kiểu "Khi cần" làm mặc định lưu được', async () => {
      const res = await createDrug(clinicAdminToken, { name: 'Hapacol khi cần', doseMode: 'AS_NEEDED' });
      expect(res.status).toBe(200);
      expect(res.body.data.doseMode).toBe('AS_NEEDED');
    });

    it('sửa thuốc thay TOÀN BỘ liều mẫu (không cộng dồn), bỏ trống thì xoá hết; không gửi dosePresets thì giữ nguyên', async () => {
      const created = await createDrug(clinicAdminToken, { name: 'Sửa liều mẫu', doseUnitCode: 'ml', dosePerBaseUnit: 60, dosePresets: syrupPresets });
      const id = created.body.data.id as string;
      let version = created.body.data.version as number;

      const keep = await request(app.getHttpServer()).patch(`/api/v1/drugs/${id}`).set(authed(clinicAdminToken)).send({ version, name: 'Sửa liều mẫu (đổi tên)' });
      expect(keep.status).toBe(200);
      expect(keep.body.data.dosePresets).toHaveLength(3);
      version = keep.body.data.version;

      const replaced = await request(app.getHttpServer())
        .patch(`/api/v1/drugs/${id}`)
        .set(authed(clinicAdminToken))
        .send({ version, dosePresets: [{ name: 'Người lớn', doseMorning: 15, doseNoon: 0, doseAfternoon: 0, doseEvening: 15 }] });
      expect(replaced.status).toBe(200);
      expect(replaced.body.data.dosePresets).toHaveLength(1);
      expect(replaced.body.data.dosePresets[0]).toMatchObject({ name: 'Người lớn', doseMorning: 15, sortOrder: 0 });
      version = replaced.body.data.version;

      const cleared = await request(app.getHttpServer()).patch(`/api/v1/drugs/${id}`).set(authed(clinicAdminToken)).send({ version, dosePresets: [], doseUnitCode: null, dosePerBaseUnit: null });
      expect(cleared.status).toBe(200);
      expect(cleared.body.data).toMatchObject({ dosePresets: [], doseUnitCode: null, dosePerBaseUnit: null });
    });

    it('nhập sai → 400: đơn vị liều thiếu dung tích; dung tích thiếu đơn vị liều; dung tích không phải bội ¼; tên liều mẫu trùng; liều mẫu toàn 0; liều lẻ không phải bội ¼; quá 8 liều mẫu', async () => {
      const bad = async (overrides: Parameters<typeof createDrug>[1]) => (await createDrug(clinicAdminToken, overrides)).status;
      expect(await bad({ doseUnitCode: 'ml' })).toBe(400);
      expect(await bad({ dosePerBaseUnit: 60 })).toBe(400);
      expect(await bad({ doseUnitCode: 'ml', dosePerBaseUnit: 60.1 })).toBe(400);
      expect(await bad({ dosePresets: [syrupPresets[0], { ...syrupPresets[1], name: ' người lớn ' }] })).toBe(400);
      expect(await bad({ dosePresets: [{ name: 'Rỗng', doseMorning: 0, doseNoon: 0, doseAfternoon: 0, doseEvening: 0 }] })).toBe(400);
      expect(await bad({ dosePresets: [{ name: 'Lẻ', doseMorning: 1.1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0 }] })).toBe(400);
      expect(await bad({ dosePresets: Array.from({ length: 9 }, (_, i) => ({ name: `Nhóm ${i}`, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0 })) })).toBe(400);
    });

    it('vật tư y tế bị bỏ qua cấu hình liều (luôn theo buổi, không đơn vị liều, không liều mẫu)', async () => {
      const res = await createDrug(clinicAdminToken, { name: 'Bông gạc', itemType: 'SUPPLY', doseMode: 'AS_NEEDED', doseUnitCode: 'ml', dosePerBaseUnit: 60, dosePresets: syrupPresets });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ doseMode: 'SCHEDULED', doseUnitCode: null, dosePerBaseUnit: null, dosePresets: [] });
    });

    it('cách ly tenant — tenant B không thấy liều mẫu của thuốc tenant A (404 theo thuốc)', async () => {
      const res = await createDrug(clinicAdminToken, { name: 'Liều mẫu cách ly', dosePresets: syrupPresets });
      const peek = await request(app.getHttpServer()).get(`/api/v1/drugs/${res.body.data.id}`).set(authed(tenantBAdminToken));
      expect(peek.status).toBe(404);
    });
  });

  // ===== Hoàn thiện quản lý Vật tư y tế (docs/DECISIONS.md #297) =====
  describe('#297 — Vật tư y tế: trường mới + cờ "Chỉ dùng nội bộ"', () => {
    it('Vật tư TẠO MỚI thiếu Phân nhóm hoặc Số đăng ký → 400; đủ thì lưu và trả đủ trường (Mã VTYT BYT, Nước SX, bảo quản, vị trí, mã vạch, tính chất)', async () => {
      const missingGroup = await createDrug(clinicAdminToken, { name: 'VT thiếu nhóm', itemType: 'SUPPLY', omitSupplyRequired: true, registrationNumber: 'GPNK-1' });
      expect(missingGroup.status).toBe(400);
      const missingReg = await createDrug(clinicAdminToken, { name: 'VT thiếu số ĐK', itemType: 'SUPPLY', omitSupplyRequired: true, drugGroupCode: 'TEST_SUPPLY_GROUP' });
      expect(missingReg.status).toBe(400);

      const res = await request(app.getHttpServer())
        .post('/api/v1/drugs')
        .set(authed(clinicAdminToken))
        .send({
          code: `VT-${randomUUID().slice(0, 8)}`,
          name: 'Găng tay y tế không bột',
          itemType: 'SUPPLY',
          baseUnitCode: 'CHIEC',
          manufacturerCode: 'TEST_MANUFACTURER',
          defaultSellPrice: 1200,
          drugGroupCode: 'TEST_SUPPLY_GROUP',
          registrationNumber: '2300456ĐKLH/BYT-HTTB',
          nationalCode: 'N05.01.040',
          countryOfOrigin: 'MY',
          storageConditions: 'ROOM_TEMP',
          storageLocation: 'KE_B2',
          barcode: '8935001234567',
          supplyUsageNature: 'SINGLE_USE',
          ingredients: [],
          units: [],
        });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        drugGroupCode: 'TEST_SUPPLY_GROUP',
        registrationNumber: '2300456ĐKLH/BYT-HTTB',
        nationalCode: 'N05.01.040',
        countryOfOrigin: 'MY',
        storageConditions: 'ROOM_TEMP',
        storageLocation: 'KE_B2',
        barcode: '8935001234567',
        supplyUsageNature: 'SINGLE_USE',
        internalUseOnly: false,
      });
    });

    it('Vật tư CŨ thiếu các trường mới vẫn sửa được (không bị chặn ở update)', async () => {
      const created = await createDrug(clinicAdminToken, { name: 'VT cũ', itemType: 'SUPPLY' });
      await privileged.drug.update({ where: { id: created.body.data.id }, data: { drugGroupCode: null, registrationNumber: null } });
      const fresh = await request(app.getHttpServer()).get(`/api/v1/drugs/${created.body.data.id}`).set(authed(clinicAdminToken));
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/drugs/${created.body.data.id}`)
        .set(authed(clinicAdminToken))
        .send({ name: 'VT cũ đổi tên', version: fresh.body.data.version });
      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('VT cũ đổi tên');
    });

    it('Thuốc không có "Tính chất sử dụng" (chỉ vật tư): gửi lên cũng được lưu null', async () => {
      const res = await createDrug(clinicAdminToken, { name: 'Thuốc có tính chất', supplyUsageNature: 'SINGLE_USE' });
      expect(res.status).toBe(200);
      expect(res.body.data.supplyUsageNature).toBeNull();
    });

    it('"Chỉ dùng nội bộ": tạo KHÔNG cần giá bán (cả Thuốc lẫn Vật tư); không bật mà thiếu giá → 400', async () => {
      const med = await createDrug(clinicAdminToken, { name: 'Lidocain 2% nội bộ', internalUseOnly: true, omitPrice: true });
      expect(med.status).toBe(200);
      expect(med.body.data).toMatchObject({ internalUseOnly: true, defaultSellPrice: null });
      const sup = await createDrug(clinicAdminToken, { name: 'Sát khuẩn tay nội bộ', itemType: 'SUPPLY', internalUseOnly: true, omitPrice: true });
      expect(sup.status).toBe(200);
      expect(sup.body.data.internalUseOnly).toBe(true);
      const noPrice = await createDrug(clinicAdminToken, { name: 'Thiếu giá và không nội bộ', omitPrice: true });
      expect(noPrice.status).toBe(400);
    });

    it('"Chỉ dùng nội bộ" + giá theo từng đơn vị → 400; bật cờ lúc Sửa thì tự tắt giá theo đơn vị', async () => {
      const bad = await createDrug(clinicAdminToken, { name: 'Nội bộ giá đơn vị', internalUseOnly: true, unitPricingEnabled: true });
      expect(bad.status).toBe(400);

      const withTiers = await createDrug(clinicAdminToken, {
        name: 'Có giá theo đơn vị',
        unitPricingEnabled: true,
        units: [{ unitCode: 'HOP', sortOrder: 0, factorToUnitBelow: 10, sellPrice: 90000 }],
      });
      expect(withTiers.status).toBe(200);
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/drugs/${withTiers.body.data.id}`)
        .set(authed(clinicAdminToken))
        .send({ internalUseOnly: true, version: withTiers.body.data.version });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ internalUseOnly: true, unitPricingEnabled: false });
    });

    it('Tắt "Chỉ dùng nội bộ" mà mặt hàng chưa có giá bán → 400; có giá thì tắt được', async () => {
      const created = await createDrug(clinicAdminToken, { name: 'Nội bộ rồi mở bán', internalUseOnly: true, omitPrice: true });
      const noPrice = await request(app.getHttpServer())
        .patch(`/api/v1/drugs/${created.body.data.id}`)
        .set(authed(clinicAdminToken))
        .send({ internalUseOnly: false, version: created.body.data.version });
      expect(noPrice.status).toBe(400);
      const withPrice = await request(app.getHttpServer())
        .patch(`/api/v1/drugs/${created.body.data.id}`)
        .set(authed(clinicAdminToken))
        .send({ internalUseOnly: false, defaultSellPrice: 15000, version: created.body.data.version });
      expect(withPrice.status).toBe(200);
      expect(withPrice.body.data).toMatchObject({ internalUseOnly: false, defaultSellPrice: 15000 });
    });

    it('sellableOnly=true loại hàng "Chỉ dùng nội bộ" khỏi danh sách; không đặt thì vẫn thấy (nhập kho, xuất nội bộ, kiểm kê cần thấy)', async () => {
      const name = `Hàng nội bộ ${randomUUID().slice(0, 6)}`;
      await createDrug(clinicAdminToken, { name, internalUseOnly: true, omitPrice: true });
      const all = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: name }).set(authed(doctorToken));
      expect(all.body.data.items.map((d: { name: string }) => d.name)).toContain(name);
      const sellable = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: name, sellableOnly: 'true' }).set(authed(doctorToken));
      expect(sellable.body.data.items).toHaveLength(0);
    });
  });
});
