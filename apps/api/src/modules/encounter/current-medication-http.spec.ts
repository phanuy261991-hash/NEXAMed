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
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedDrugInteractionsForTenant } from '../../infrastructure/persistence/seed-drug-interactions';
import { DRUG_INTERACTION_BYT_SEED } from '../../infrastructure/persistence/data/drug-interactions-qd5948.data';

interface Warning {
  kind: string;
  key: string;
  drugNames: string[];
  severity?: string;
  interaction?: { parties?: { name: string; note: string }[] };
}

interface Seeded {
  drugId: string;
  ingredientCode: string;
}

/**
 * HTTP e2e — "Thuốc bệnh nhân đang dùng" (docs/DECISIONS.md #338): thuốc ngoài phòng khám nhập tay, thuốc trong đơn đã ký còn trong số ngày dùng, kiểm tương tác gộp cả hai,
 * công tắc "Kiểm cả thuốc bệnh nhân đang dùng", Ngừng dùng, phân quyền, cô lập công ty, gộp hồ sơ.
 */
describe('HTTP e2e — thuốc bệnh nhân đang dùng', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let receptionistToken: string;
  let clinicAdminToken: string;
  let doctorToken: string;
  let doctorUserId: string;
  let doctorBToken: string;
  let sideA: Seeded; // hoạt chất bên A của cặp Bộ Y tế đầu tiên
  let sideB: Seeded; // hoạt chất bên B
  let unrelated: Seeded; // không thuộc cặp nào
  let hour = 0;
  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-cm-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  async function createDrugWithIngredient(name: string, ingredientName: string): Promise<Seeded> {
    const tenantId = fixture.tenantA.id;
    const drug = await privileged.drug.create({ data: { tenantId, code: `DRG-${randomUUID().slice(0, 8)}`, name, activeIngredient: ingredientName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const ingredientCode = `CM-${randomUUID().slice(0, 8)}`;
    await privileged.referenceCatalog.create({ data: { tenantId, category: 'ACTIVE_INGREDIENT', code: ingredientCode, name: ingredientName, altNames: [`${ingredientName} alias`], createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    await privileged.drugIngredient.create({ data: { tenantId, drugId: drug.id, activeIngredientCode: ingredientCode, strengthValue: 500_000, strengthUnitCode: 'MG', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const branch = await privileged.branch.findFirstOrThrow({ where: { tenantId, isDefault: true } });
    const warehouse = await privileged.warehouse.create({ data: { tenantId, branchId: branch.id, code: `KHO-${randomUUID().slice(0, 8)}`, name: 'Kho test', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    await privileged.stockBalance.create({ data: { tenantId, drugId: drug.id, warehouseId: warehouse.id, quantityOnHand: 999, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    return { drugId: drug.id as string, ingredientCode };
  }

  async function createPatient(): Promise<string> {
    const patient = await http()
      .post('/api/v1/patients')
      .set(authed(receptionistToken))
      .send({ address: { street: '12 Trần Thái Tông' }, fullName: 'Bệnh nhân e2e thuốc đang dùng', dob: '1980-05-05', gender: 'male', phone: '0933555777', nationalId: '079' + Math.floor(100000000 + Math.random() * 899999999) });
    return patient.body.data.id as string;
  }

  /** Dựng một lượt khám đã bắt đầu khám cho `patientId` (dùng lại cùng một bệnh nhân cho nhiều lượt khám). */
  async function prepareEncounter(patientId: string) {
    hour += 1;
    const appointment = (
      await http().post('/api/v1/appointments').set(authed(receptionistToken)).send({ doctorId: doctorUserId, fullName: 'Khách e2e thuốc đang dùng', phone: '0911222555', scheduledAt: new Date(Date.UTC(2026, 7, 28, hour, 0, 0)).toISOString(), source: 'phone' })
    ).body.data as { id: string; version: number };
    const checkIn = await http()
      .post('/api/v1/reception/check-in')
      .set(authed(receptionistToken))
      .send({ appointmentId: appointment.id, patientId, version: appointment.version, doctorId: doctorUserId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL' });
    expect(checkIn.status, JSON.stringify(checkIn.body)).toBe(200);
    const encounterId = checkIn.body.data.id as string;
    await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
    await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 });
    await http().put(`/api/v1/encounters/${encounterId}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    return encounterId;
  }

  const putItems = (encounterId: string, drugIds: string[]) =>
    http()
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorToken))
      .send({ items: drugIds.map((drugId) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 3 })) });
  const interactionsOf = (res: request.Response): Warning[] => (res.body.data.warnings as Warning[]).filter((w) => w.kind === 'interaction');
  const sign = (encounterId: string, version: number) => http().post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorToken)).send({ version });
  const setting = (body: Record<string, boolean>) => http().patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send(body);
  const addExternal = (patientId: string, body: Record<string, unknown>, token = doctorToken) => http().post(`/api/v1/patients/${patientId}/external-medications`).set(authed(token)).send(body);
  const listCurrent = (patientId: string, token = doctorToken) => http().get(`/api/v1/patients/${patientId}/current-medications`).set(authed(token));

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

    fixture = await createTwoTenantFixture(privileged, 'ThuocDangDung e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    await seedDrugInteractionsForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);

    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    const doctor = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorToken = doctor.token;
    doctorUserId = doctor.userId;
    doctorBToken = (await createUserWithRole(fixture.tenantB.id, 'doctor')).token;

    const first = DRUG_INTERACTION_BYT_SEED[0]!;
    sideA = await createDrugWithIngredient('Thuốc bên A (test)', first.a.names[0]!);
    sideB = await createDrugWithIngredient('Thuốc bên B (test)', first.b.names[0]!);
    unrelated = await createDrugWithIngredient('Thuốc không liên quan (test)', 'Hoat chat khong lien quan test');
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('thêm thuốc ngoài phòng khám (chọn thuốc hoặc hoạt chất), liệt kê kèm người nhập, rồi kiểm tương tác khi kê đơn gộp thuốc đó', async () => {
    const patientId = await createPatient();
    const added = await addExternal(patientId, { activeIngredientCode: sideB.ingredientCode, untilDate: null, note: '  Warfarin 3mg tối  ' });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(added.body.data).toMatchObject({ displayName: DRUG_INTERACTION_BYT_SEED[0]!.b.names[0], untilDate: null, note: 'Warfarin 3mg tối', enteredByName: 'User doctor' });

    const list = await listCurrent(patientId);
    expect(list.status).toBe(200);
    expect(list.body.data.external).toHaveLength(1);
    expect(list.body.data.fromPrescriptions).toEqual([]);
    expect(list.body.data.canManage).toBe(true);

    const encounterId = await prepareEncounter(patientId);
    const res = await putItems(encounterId, [sideA.drugId]);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const found = interactionsOf(res);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: 'CONTRAINDICATED' });
    expect(found[0]!.interaction!.parties).toEqual([
      { name: 'Thuốc bên A (test)', note: 'đơn này' },
      { name: DRUG_INTERACTION_BYT_SEED[0]!.b.names[0], note: 'đang dùng ngoài phòng khám' },
    ]);

    const log = await privileged.auditLog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, action: 'patient_external_medication.created', entityId: added.body.data.id } });
    expect(JSON.stringify(log.afterJson)).toContain(patientId);
  });

  it('công tắc "Kiểm cả thuốc bệnh nhân đang dùng" tắt thì không gộp; bật lại thì có cảnh báo', async () => {
    const patientId = await createPatient();
    await addExternal(patientId, { drugId: sideB.drugId, untilDate: null });
    const encounterId = await prepareEncounter(patientId);
    expect((await setting({ prescriptionInteractionCurrentMedsEnabled: false })).status).toBe(200);
    try {
      expect(interactionsOf(await putItems(encounterId, [sideA.drugId]))).toHaveLength(0);
    } finally {
      expect((await setting({ prescriptionInteractionCurrentMedsEnabled: true })).status).toBe(200);
    }
    expect(interactionsOf(await putItems(encounterId, [sideA.drugId]))).toHaveLength(1);
  });

  it('Ngừng dùng: hết cảnh báo, dòng biến khỏi danh sách nhưng còn trong CSDL làm lịch sử; ngừng lần hai hoặc sai version → 409', async () => {
    const patientId = await createPatient();
    const added = (await addExternal(patientId, { drugId: sideB.drugId, untilDate: null })).body.data as { id: string; version: number };
    const encounterId = await prepareEncounter(patientId);
    expect(interactionsOf(await putItems(encounterId, [sideA.drugId]))).toHaveLength(1);

    const wrongVersion = await http().post(`/api/v1/patients/${patientId}/external-medications/${added.id}/stop`).set(authed(doctorToken)).send({ version: added.version + 5 });
    expect(wrongVersion.status).toBe(409);
    const stopped = await http().post(`/api/v1/patients/${patientId}/external-medications/${added.id}/stop`).set(authed(doctorToken)).send({ version: added.version });
    expect(stopped.status, JSON.stringify(stopped.body)).toBe(200);
    expect(interactionsOf(await putItems(encounterId, [sideA.drugId]))).toHaveLength(0);
    expect((await listCurrent(patientId)).body.data.external).toEqual([]);
    const row = await privileged.patientExternalMedication.findFirstOrThrow({ where: { id: added.id } });
    expect(row.stoppedAt).not.toBeNull();
    expect(row.deletedAt).toBeNull();
    const again = await http().post(`/api/v1/patients/${patientId}/external-medications/${added.id}/stop`).set(authed(doctorToken)).send({ version: added.version + 1 });
    expect(again.status).toBe(409);
  });

  it('thuốc "đến hết ngày" đã quá hạn không còn được kiểm (không tính vào danh sách lẫn cảnh báo)', async () => {
    const patientId = await createPatient();
    const added = (await addExternal(patientId, { drugId: sideB.drugId, untilDate: '2099-01-01' })).body.data as { id: string };
    // Đẩy ngày kết thúc về quá khứ bằng CSDL (API không cho nhập ngày đã qua).
    await privileged.patientExternalMedication.update({ where: { id: added.id }, data: { untilDate: new Date('2020-01-01T00:00:00.000Z') } });
    const encounterId = await prepareEncounter(patientId);
    expect(interactionsOf(await putItems(encounterId, [sideA.drugId]))).toHaveLength(0);
    expect((await listCurrent(patientId)).body.data.external).toEqual([]);
  });

  it('thuốc trong ĐƠN ĐÃ KÝ của lượt khám trước còn trong số ngày dùng: hiện ở danh sách (kèm mã đơn, ngày ký, số ngày còn lại) và được kiểm tương tác', async () => {
    const patientId = await createPatient();
    const first = await prepareEncounter(patientId);
    const saved = await putItems(first, [sideB.drugId]);
    expect((await sign(first, saved.body.data.version)).status).toBe(200);

    const list = await listCurrent(patientId);
    expect(list.body.data.fromPrescriptions).toHaveLength(1);
    expect(list.body.data.fromPrescriptions[0]).toMatchObject({ drugName: 'Thuốc bên B (test)', remainingDays: 3 });
    expect(list.body.data.fromPrescriptions[0].prescriptionNo).toMatch(/\S/);

    const second = await prepareEncounter(patientId);
    const res = await putItems(second, [sideA.drugId]);
    const found = interactionsOf(res);
    expect(found).toHaveLength(1);
    const partyNote = found[0]!.interaction!.parties![1]!.note;
    expect(partyNote).toMatch(/^đơn đã ký \d{2}\/\d{2}\/\d{4}, còn 3 ngày$/);
  });

  it('cặp mà CẢ HAI thuốc đều đã dùng từ trước không được báo khi đơn đang kê không dính tới', async () => {
    const patientId = await createPatient();
    const first = await prepareEncounter(patientId);
    const signedFirst = await putItems(first, [sideB.drugId]);
    expect((await sign(first, signedFirst.body.data.version)).status).toBe(200);
    await addExternal(patientId, { drugId: sideA.drugId, untilDate: null });
    const second = await prepareEncounter(patientId);
    expect(interactionsOf(await putItems(second, [unrelated.drugId]))).toHaveLength(0);
  });

  it('gợi ý "Thuốc hoặc hoạt chất": tìm không dấu theo tên khác của hoạt chất và theo tên thuốc; cần quyền quản lý', async () => {
    const patientId = await createPatient();
    const byAlias = await http().get(`/api/v1/patients/${patientId}/external-medications/options`).query({ q: 'HOAT CHAT KHONG LIEN QUAN TEST alias' }).set(authed(doctorToken));
    expect(byAlias.status, JSON.stringify(byAlias.body)).toBe(200);
    expect(byAlias.body.data.items.some((i: { kind: string; value: string }) => i.kind === 'ingredient' && i.value === unrelated.ingredientCode)).toBe(true);
    const byDrug = await http().get(`/api/v1/patients/${patientId}/external-medications/options`).query({ q: 'thuoc khong lien quan' }).set(authed(doctorToken));
    expect(byDrug.body.data.items.some((i: { kind: string; value: string }) => i.kind === 'drug' && i.value === unrelated.drugId)).toBe(true);
    expect((await http().get(`/api/v1/patients/${patientId}/external-medications/options`).query({ q: 'x' }).set(authed(receptionistToken))).status).toBe(403);
  });

  it('dữ liệu sai bị từ chối bằng thông báo rõ: chọn cả hai / không chọn / thuốc không có / ngày đã qua', async () => {
    const patientId = await createPatient();
    expect((await addExternal(patientId, { drugId: sideA.drugId, activeIngredientCode: sideA.ingredientCode, untilDate: null })).status).toBe(400);
    expect((await addExternal(patientId, { untilDate: null })).status).toBe(400);
    const missingDrug = await addExternal(patientId, { drugId: randomUUID(), untilDate: null });
    expect(missingDrug.status).toBe(400);
    expect(JSON.stringify(missingDrug.body)).toContain('Thuốc không có trong danh mục');
    const past = await addExternal(patientId, { drugId: sideA.drugId, untilDate: '2020-01-01' });
    expect(past.status).toBe(400);
    expect(JSON.stringify(past.body)).toContain('Ngày kết thúc phải từ hôm nay trở đi');
  });

  it('phân quyền: lễ tân không xem/thêm được; công ty khác không thấy hồ sơ (404); người xem không có quyền quản lý', async () => {
    const patientId = await createPatient();
    expect((await listCurrent(patientId, receptionistToken)).status).toBe(403);
    expect((await addExternal(patientId, { drugId: sideA.drugId, untilDate: null }, receptionistToken)).status).toBe(403);
    expect([404, 403]).toContain((await listCurrent(patientId, doctorBToken)).status);
    expect((await addExternal(patientId, { drugId: sideA.drugId, untilDate: null }, doctorBToken)).status).not.toBe(201);
    expect(await privileged.patientExternalMedication.count({ where: { tenantId: fixture.tenantB.id } })).toBe(0);
  });

  it('gộp hồ sơ: thuốc đang dùng ngoài phòng khám của hồ sơ nguồn chuyển sang hồ sơ đích (không mất thuốc)', async () => {
    const source = await createPatient();
    const target = await createPatient();
    await addExternal(source, { drugId: sideB.drugId, untilDate: null });
    const merged = await http().post('/api/v1/patients/merge').set(authed(clinicAdminToken)).send({ sourceId: source, targetId: target });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    expect((await listCurrent(target)).body.data.external).toHaveLength(1);
    expect((await privileged.patientExternalMedication.findMany({ where: { patientId: source, deletedAt: null } })).length).toBe(0);
  });
});
