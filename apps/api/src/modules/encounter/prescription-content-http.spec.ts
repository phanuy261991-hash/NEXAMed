import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { Prisma, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';

/**
 * HTTP e2e — Kê đơn theo Thông tư 26/2025/TT-BYT, Đợt 1 (docs/product/prescription-tt26-plan.md): đơn thiếu nội dung bắt buộc thì không ký/đính chính được và báo ĐỦ lỗi một lần;
 * bổ sung nơi cư trú, cân nặng, người đưa trẻ trong một thao tác; giới hạn số ngày theo chẩn đoán và loại đơn; phân quyền, cô lập công ty và chi nhánh.
 */
describe('Nội dung đơn theo Thông tư 26/2025 (Đợt 2): tên thuốc, thứ tự, đường dùng, thời điểm dùng', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantId: string;
  let branchA: string;
  let departmentId: string;
  let doctorId: string;
  let doctorToken: string;
  let panadol: string;
  let panadolExtra: string;
  let nolvadex: string;

  const password = 'Test@12345';
  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  const ADDRESS = { street: '12 Nguyễn Trãi' };

  async function createUser(tenant: string, roleName: string) {
    const username = `e2e-tt26-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId: tenant, username, passwordHash, fullName: `User ${roleName}`, ...audit } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId: tenant, name: roleName } });
    await privileged.userRole.create({ data: { tenantId: tenant, userId: user.id, roleId: role.id, ...audit } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId: tenant, username, password });
    return { id: user.id, token: login.body.data.accessToken as string };
  }

  async function createDrug(name: string, data: Partial<Prisma.DrugUncheckedCreateInput>, ingredients: [string, number][]) {
    const drug = await privileged.drug.create({ data: { tenantId, code: `DRG-${randomUUID().slice(0, 8)}`, name, ...data, ...audit } });
    await privileged.drugIngredient.createMany({
      data: ingredients.map(([activeIngredientCode, mg]) => ({ tenantId, drugId: drug.id, activeIngredientCode, strengthValue: mg * 1000, strengthUnitCode: 'DV-MG', ...audit })),
    });
    return drug.id;
  }

  /** Lượt khám đang khám của bác sĩ, có chẩn đoán chính. */
  async function prepare() {
    const patient = await privileged.patient.create({
      data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân e2e', dob: new Date('1970-01-01'), gender: 'male', phone: '0933555666', addressJson: ADDRESS, ...audit },
    });
    const encounter = await privileged.encounter.create({
      data: { tenantId, branchId: branchA, patientId: patient.id, doctorId, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), departmentId, insuranceSnapshot: {}, ...audit },
    });
    const diag = await http().put(`/api/v1/encounters/${encounter.id}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    expect(diag.status, JSON.stringify(diag.body)).toBe(200);
    return { encounterId: encounter.id, patientId: patient.id };
  }

  const line = (drugId: string, extra: Record<string, unknown> = {}) => ({ drugId, doseMorning: 1, durationDays: 5, usageTiming: 'AFTER_MEAL', ...extra });
  const put = (encounterId: string, items: Record<string, unknown>[]) => http().put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorToken)).send({ items });
  async function save(encounterId: string, items: Record<string, unknown>[]) {
    const res = await put(encounterId, items);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  }
  const sign = (encounterId: string, version: number) => http().post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorToken)).send({ version });
  const blockingCodes = (issues: { code: string; blocking: boolean }[]) => issues.filter((i) => i.blocking).map((i) => i.code);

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
    fixture = await createTwoTenantFixture(privileged, 'TT26 e2e');
    tenantId = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantId);
    departmentId = (await privileged.department.findFirstOrThrow({ where: { tenantId, deletedAt: null } })).id;
    ({ id: doctorId, token: doctorToken } = await createUser(tenantId, 'doctor'));
    await privileged.referenceCatalog.createMany({
      data: [
        { category: 'ACTIVE_INGREDIENT', code: 'HC-TAM', name: 'Tamoxifen' },
        { category: 'ACTIVE_INGREDIENT', code: 'HC-PARA', name: 'Paracetamol' },
        { category: 'ACTIVE_INGREDIENT', code: 'HC-CAF', name: 'Cafein' },
        { category: 'UNIT', code: 'DV-MG', name: 'Miligam', description: 'mg' },
        { category: 'DRUG_ROUTE', code: 'U02', name: 'Tiêm IV', fullName: 'Tiêm tĩnh mạch' },
      ].map((r) => ({ tenantId, ...r, ...audit })) as Prisma.ReferenceCatalogCreateManyInput[],
    });
    await privileged.referenceCatalog.create({ data: { tenantId: fixture.tenantB.id, category: 'DRUG_ROUTE', code: 'RIENG-B', name: 'Đường dùng của B', ...audit } });
    panadol = await createDrug('Panadol', { concentration: '500 mg', routeCode: 'U01' }, [['HC-PARA', 500]]);
    panadolExtra = await createDrug('Panadol Extra', {}, [['HC-PARA', 500], ['HC-CAF', 65]]);
    nolvadex = await createDrug('Nolvadex', { controlType: 'TOXIC', routeCode: 'U01' }, [['HC-TAM', 20]]);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  const namesOf = (data: { items: { printName: string }[] }) => data.items.map((i) => i.printName);

  it('tên ghép từ danh mục, thuốc độc lên đầu; ký thì chụp tên, đổi tên thuốc sau đó không đổi đơn cũ', async () => {
    const { encounterId } = await prepare();
    const draft = await save(encounterId, [line(panadolExtra, { routeCode: 'U01' }), line(panadol), line(nolvadex)]);
    expect(namesOf(draft)).toEqual(['tamoxifen (Nolvadex) 20mg', 'Panadol Extra', 'paracetamol (Panadol) 500mg']);
    expect(draft.items.map((i: { isToxic: boolean }) => i.isToxic)).toEqual([true, false, false]);
    expect(draft.items[2]).toMatchObject({ drugName: 'Panadol', patientName: 'Panadol (paracetamol) 500mg', routeCode: 'U01', routeName: 'Uống', usageTiming: 'AFTER_MEAL' });

    const signed = await sign(encounterId, draft.version);
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    await privileged.drug.update({ where: { id: panadol }, data: { name: 'Panadol đổi tên' } });
    const read = await http().get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorToken));
    await privileged.drug.update({ where: { id: panadol }, data: { name: 'Panadol' } });
    expect(namesOf(read.body.data.prescription)).toEqual(['tamoxifen (Nolvadex) 20mg', 'Panadol Extra', 'paracetamol (Panadol) 500mg']);

    const amended = await http()
      .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
      .set(authed(doctorToken))
      .send({ items: [line(panadol, { usageTiming: 'BEFORE_SLEEP' }), line(nolvadex)], amendmentReason: 'Bỏ một thuốc', version: signed.body.data.version });
    expect(amended.status, JSON.stringify(amended.body)).toBe(200);
    expect(namesOf(amended.body.data)).toEqual(['tamoxifen (Nolvadex) 20mg', 'paracetamol (Panadol) 500mg']);
    const rows = await privileged.prescriptionItem.findMany({ where: { tenantId, prescriptionId: amended.body.data.id }, orderBy: { sortOrder: 'asc' } });
    expect(rows.map((r) => r.printName)).toEqual(['tamoxifen (Nolvadex) 20mg', 'paracetamol (Panadol) 500mg']);
  });

  it('đơn ký trước khi có bản chụp giữ tên trong danh mục', async () => {
    const { encounterId } = await prepare();
    const signed = await sign(encounterId, (await save(encounterId, [line(panadol)])).version);
    await privileged.prescriptionItem.updateMany({ where: { tenantId, prescriptionId: signed.body.data.id }, data: { printName: null } });
    const read = await http().get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorToken));
    expect(namesOf(read.body.data.prescription)).toEqual(['Panadol']);
  });

  it('thiếu đường dùng hoặc thời điểm dùng: nháp lưu được, ký và đính chính bị chặn 422; "Khi cần" không cần thời điểm', async () => {
    const { encounterId } = await prepare();
    const draft = await save(encounterId, [line(panadolExtra, { usageTiming: undefined }), { drugId: panadol, doseMode: 'AS_NEEDED', singleDose: 1, quantity: 5, durationDays: 3 }]);
    expect(blockingCodes(draft.compliance.issues)).toEqual(['ROUTE_MISSING', 'USAGE_TIMING_MISSING']);
    const blocked = await sign(encounterId, draft.version);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('PRESCRIPTION_NOT_COMPLIANT');

    const ready = await save(encounterId, [line(panadolExtra, { routeCode: 'U02', usageTiming: 'ANY_TIME' })]);
    expect(ready.items[0]).toMatchObject({ routeName: 'Tiêm tĩnh mạch', usageTiming: 'ANY_TIME' });
    const signed = await sign(encounterId, ready.version);
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    const amend = await http()
      .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
      .set(authed(doctorToken))
      .send({ items: [line(panadol, { usageTiming: null })], amendmentReason: 'Thiếu thời điểm', version: signed.body.data.version });
    expect(amend.status).toBe(422);
    expect((await privileged.prescription.findFirstOrThrow({ where: { tenantId, encounterId, deletedAt: null } })).id).toBe(signed.body.data.id);
  });

  it('đường dùng của công ty khác hoặc thời điểm lạ bị từ chối 400; CSDL cũng chặn thời điểm lạ', async () => {
    const { encounterId } = await prepare();
    expect((await put(encounterId, [line(panadol, { routeCode: 'RIENG-B' })])).status).toBe(400);
    expect((await put(encounterId, [line(panadol, { usageTiming: 'KHAC' })])).status).toBe(400);
    const draft = await save(encounterId, [line(panadol)]);
    await expect(privileged.prescriptionItem.update({ where: { id: draft.items[0].id }, data: { usageTiming: 'KHAC' } })).rejects.toThrow();
  });

  it('đơn mẫu lưu đường dùng, thời điểm dùng và giữ thứ tự; không gửi đường dùng thì lấy của thuốc', async () => {
    const res = await http()
      .post('/api/v1/prescription-templates')
      .set(authed(doctorToken))
      .send({ name: `Mẫu ${randomUUID().slice(0, 6)}`, items: [line(panadol, { usageTiming: 'BEFORE_MEAL' }), line(panadolExtra, { routeCode: 'U02' })] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.items).toMatchObject([
      { drugName: 'Panadol', routeCode: 'U01', usageTiming: 'BEFORE_MEAL' },
      { drugName: 'Panadol Extra', routeCode: 'U02', usageTiming: 'AFTER_MEAL' },
    ]);
  });
});
