import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { addDaysToDateString, getVietnamDateString } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedPregnancyDrugRulesForTenant } from '../../infrastructure/persistence/seed-pregnancy-drug-rules';
import type { PregnancyDrugSeed } from '../../infrastructure/persistence/data/pregnancy-drug-default.data';

interface Warning {
  kind: string;
  key: string;
  drugNames: string[];
  severity: string;
  acknowledged: { reason: string | null } | null;
  pregnancy: { stage: string; note: string | null };
}

/** Quy tắc giả cho test: hoạt chất đặt tên riêng, không phải dữ liệu y khoa. */
const SEEDS: PregnancyDrugSeed[] = [
  { ref: 'TEST-A', label: 'Hoạt chất thử Alpha', names: ['Hoạt chất thử Alpha'], trimester1: 'CAUTION', trimester2: 'CAUTION', trimester3: 'CONTRAINDICATED', breastfeeding: null, reason: 'Lý do thử', alternative: 'Thuốc thử khác', source: 'Nguồn thử' },
  { ref: 'TEST-B', label: 'Hoạt chất thử Beta', names: ['Hoạt chất thử Beta'], trimester1: null, trimester2: null, trimester3: null, breastfeeding: 'CAUTION', reason: 'Lý do thử', alternative: null, source: 'Nguồn thử' },
];

/** HTTP e2e — thuốc cho thai phụ và người cho con bú (docs/DECISIONS.md #364): danh mục, duyệt bộ mặc định, Excel, hỏi và kiểm khi kê đơn, chặn ký, cô lập công ty và chi nhánh. */
describe('HTTP e2e — thuốc cho thai phụ và người cho con bú', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let receptionistToken: string;
  let clinicAdminToken: string;
  let nurseToken: string;
  let doctorToken: string;
  let doctorUserId: string;
  let adminBToken: string;
  let drugAlpha: string;
  let drugBeta: string;
  let drugGamma: string; // có hoạt chất, chưa có quy tắc
  let drugFree: string; // chưa khai hoạt chất
  let hour = 0;
  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const RULES = '/api/v1/pregnancy-drug-rules';
  const errCode = (res: request.Response) => res.body.error?.code ?? res.body.code;
  const today = getVietnamDateString();

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-pd-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  async function createDrugWithIngredient(name: string, ingredientName: string | null, groupCode: string | null = null) {
    const tenantId = fixture.tenantA.id;
    const drug = await privileged.drug.create({ data: { tenantId, code: `DRG-${randomUUID().slice(0, 8)}`, name, activeIngredient: ingredientName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    if (ingredientName !== null) {
      const code = `IX-${randomUUID().slice(0, 8)}`;
      await privileged.referenceCatalog.create({ data: { tenantId, category: 'ACTIVE_INGREDIENT', code, name: ingredientName, crossAllergyGroupCode: groupCode, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
      await privileged.drugIngredient.create({ data: { tenantId, drugId: drug.id, activeIngredientCode: code, strengthValue: 500_000, strengthUnitCode: 'MG', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    }
    const branch = await privileged.branch.findFirstOrThrow({ where: { tenantId, isDefault: true } });
    const warehouse = await privileged.warehouse.create({ data: { tenantId, branchId: branch.id, code: `KHO-${randomUUID().slice(0, 8)}`, name: 'Kho test', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    await privileged.stockBalance.create({ data: { tenantId, drugId: drug.id, warehouseId: warehouse.id, quantityOnHand: 999, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    return drug.id as string;
  }

  async function prepareEncounter(patientId?: string, gender: 'female' | 'male' = 'female', dob = '1998-01-01') {
    hour += 1;
    const appointment = (
      await http().post('/api/v1/appointments').set(authed(receptionistToken)).send({ doctorId: doctorUserId, fullName: 'Khách e2e thai phụ', phone: '0911222444', scheduledAt: new Date(Date.UTC(2026, 8, 1 + hour, 2, 0, 0)).toISOString(), source: 'phone' })
    ).body.data as { id: string; version: number };
    const patient = patientId
      ? { id: patientId }
      : ((
          await http().post('/api/v1/patients').set(authed(receptionistToken)).send({ address: { street: '12 Trần Thái Tông' }, fullName: 'Bệnh nhân e2e thai phụ', dob, gender, phone: '0933555666', nationalId: '079' + Math.floor(100000000 + Math.random() * 899999999) })
        ).body.data as { id: string });
    const checkIn = await http()
      .post('/api/v1/reception/check-in')
      .set(authed(receptionistToken))
      .send({ appointmentId: appointment.id, patientId: patient.id, version: appointment.version, doctorId: doctorUserId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL' });
    const encounterId = checkIn.body.data.id as string;
    await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
    await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 });
    await http().put(`/api/v1/encounters/${encounterId}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    return { encounterId, patientId: patient.id };
  }

  const line = (drugId: string) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 3 });
  const putItems = (id: string, drugIds: string[]) => http().put(`/api/v1/encounters/${id}/prescription-items`).set(authed(doctorToken)).send({ items: drugIds.map(line) });
  const answer = (id: string, body: object, token = doctorToken) => http().put(`/api/v1/encounters/${id}/pregnancy-status`).set(authed(token)).send(body);
  const sign = (id: string, version: number) => http().post(`/api/v1/encounters/${id}/prescription/sign`).set(authed(doctorToken)).send({ version });
  const ack = (id: string, key: string, version: number, reason?: string) =>
    http().post(`/api/v1/encounters/${id}/prescription/warnings/acknowledge`).set(authed(doctorToken)).send({ key, acknowledged: true, version, ...(reason ? { reason } : {}) });
  const setting = (body: Record<string, boolean>) => http().patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send(body).expect(200);
  const warningsOf = (res: request.Response): Warning[] => (res.body.data.warnings as Warning[]).filter((w) => w.kind === 'pregnancy');
  const checkOf = (res: request.Response) => res.body.data.pregnancyCheck;
  const rule = (over: object = {}) => ({ label: 'Hoạt chất thử Delta', names: ['Hoạt chất thử Delta'], groupCodes: [], trimester1: 'CAUTION', trimester2: null, trimester3: null, breastfeeding: null, reason: null, alternative: null, source: 'Nguồn thử', ...over });
  const listRules = async (token = clinicAdminToken) => (await http().get(RULES).set(authed(token)).expect(200)).body.data.items as { id: string; tier: string; label: string; names: string[]; version: number; approval: { reviewerName: string } | null }[];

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
    fixture = await createTwoTenantFixture(privileged, 'ThuocThaiPhu e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await seedPregnancyDrugRulesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR, SEEDS, 'Bản thử 1');
    }
    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    nurseToken = (await createUserWithRole(fixture.tenantA.id, 'nurse')).token;
    adminBToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;
    const doctor = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorToken = doctor.token;
    doctorUserId = doctor.userId;
    drugAlpha = await createDrugWithIngredient('Thuốc Alpha', 'Hoạt chất thử Alpha');
    drugBeta = await createDrugWithIngredient('Thuốc Beta', 'Hoạt chất thử Beta');
    drugGamma = await createDrugWithIngredient('Thuốc Gamma', 'Hoạt chất thử Gamma');
    drugFree = await createDrugWithIngredient('Thuốc chưa khai', null);
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('bộ mặc định chưa duyệt: không hỏi, không cảnh báo; đã biết đang mang thai thì báo chưa duyệt', async () => {
    const { encounterId } = await prepareEncounter();
    const res = await putItems(encounterId, [drugAlpha]);
    expect(res.status).toBe(200);
    expect(checkOf(res)).toBeNull();
    const answered = await answer(encounterId, { status: 'PREGNANT' });
    expect(answered.status).toBe(200);
    expect(warningsOf(answered)).toEqual([]);
    expect(checkOf(answered)).toMatchObject({ defaultRulesPending: true, noRuleDrugNames: [], subject: { status: 'PREGNANT', source: 'ANSWER', gestationalDays: null } });
  });

  it('bản cài chưa có bộ mặc định: không nhắc duyệt, ghi rõ thuốc chưa có quy tắc', async () => {
    const defaults = { tenantId: fixture.tenantA.id, tier: 'DEFAULT' };
    await privileged.pregnancyDrugRule.updateMany({ where: defaults, data: { deletedAt: new Date(), deletedReason: 'test' } });
    try {
      const { encounterId } = await prepareEncounter();
      await putItems(encounterId, [drugAlpha]).expect(200);
      expect(checkOf(await answer(encounterId, { status: 'PREGNANT' }))).toMatchObject({ defaultRulesPending: false, noRuleDrugNames: ['Thuốc Alpha'] });
    } finally {
      await privileged.pregnancyDrugRule.updateMany({ where: defaults, data: { deletedAt: null, deletedReason: null } });
    }
  });

  it('phân quyền: điều dưỡng chỉ xem; lễ tân không xem; chỉ bác sĩ trả lời', async () => {
    expect((await listRules(nurseToken)).length).toBe(2);
    await http().get(RULES).set(authed(receptionistToken)).expect(403);
    for (const token of [nurseToken, doctorToken, receptionistToken]) {
      await http().post(RULES).set(authed(token)).send(rule()).expect(403);
      await http().post(`${RULES}/approve`).set(authed(token)).send({ ids: [randomUUID()], reviewerId: doctorUserId }).expect(403);
      await http().get(`${RULES}/import-template`).set(authed(token)).expect(403);
    }
    await http().get(`${RULES}/export`).set(authed(receptionistToken)).expect(403);
    const { encounterId } = await prepareEncounter();
    await putItems(encounterId, [drugAlpha]).expect(200);
    for (const token of [nurseToken, clinicAdminToken, receptionistToken]) await answer(encounterId, { status: 'NONE' }, token).expect(403);
  });

  it('duyệt: người duyệt phải là bác sĩ, id của công ty khác bị từ chối và không đổi gì; duyệt xong thì không sửa, không xoá được', async () => {
    const rows = await listRules();
    const alpha = rows.find((r) => r.label.endsWith('Alpha'))!;
    const beta = rows.find((r) => r.label.endsWith('Beta'))!;
    const rowsB = await listRules(adminBToken);
    const approve = (body: object, token = clinicAdminToken) => http().post(`${RULES}/approve`).set(authed(token)).send(body);

    expect(errCode(await approve({ ids: [alpha.id], reviewerId: randomUUID() }).expect(422))).toBe('PREGNANCY_DRUG_REVIEWER_INVALID');
    // Công ty B không dùng được bác sĩ của công ty A.
    await approve({ ids: [rowsB[0]!.id], reviewerId: doctorUserId }, adminBToken).expect(422);
    // Trộn id của công ty B: cả lô bị huỷ, dòng của A chưa bị duyệt.
    expect(errCode(await approve({ ids: [alpha.id, rowsB[0]!.id], reviewerId: doctorUserId }).expect(422))).toBe('PREGNANCY_DRUG_APPROVAL_STALE');
    expect((await listRules()).every((r) => r.approval === null)).toBe(true);
    expect((await listRules(adminBToken)).every((r) => r.approval === null)).toBe(true);

    await approve({ ids: [alpha.id, beta.id], reviewerId: doctorUserId, note: 'Đã đối chiếu' }).expect(200);
    const approved = (await listRules()).find((r) => r.id === alpha.id)!;
    expect(approved.approval?.reviewerName).toBe('User doctor');
    await http().patch(`${RULES}/${alpha.id}`).set(authed(clinicAdminToken)).send({ ...rule(), version: approved.version }).expect(422);
    await http().delete(`${RULES}/${alpha.id}?version=${approved.version}`).set(authed(clinicAdminToken)).expect(422);
    expect((await listRules(adminBToken)).every((r) => r.approval === null)).toBe(true);
  });

  it('chỉ hỏi khi có thuốc cần kiểm, không hỏi nam và người ngoài tuổi 15 đến 49', async () => {
    const { encounterId } = await prepareEncounter();
    expect(checkOf(await putItems(encounterId, [drugGamma]))).toBeNull();
    const asked = await putItems(encounterId, [drugAlpha]);
    expect(checkOf(asked)).toMatchObject({ subject: null, question: { previous: null } });
    expect(warningsOf(asked)).toEqual([]);
    // Chưa trả lời vẫn ký được.
    await sign(encounterId, asked.body.data.version).expect(200);
    expect(errCode(await answer(encounterId, { status: 'NONE' }).expect(409))).toBe('PRESCRIPTION_ALREADY_SIGNED');

    const male = await prepareEncounter(undefined, 'male');
    expect(checkOf(await putItems(male.encounterId, [drugAlpha]))).toBeNull();
    await answer(male.encounterId, { status: 'PREGNANT' }).expect(422);
    const older = await prepareEncounter(undefined, 'female', '1970-01-01');
    expect(checkOf(await putItems(older.encounterId, [drugAlpha]))).toBeNull();
  });

  it('mức theo giai đoạn thai, chưa rõ tuổi thai lấy mức nặng nhất, cho con bú và không mang thai', async () => {
    const { encounterId } = await prepareEncounter();
    await putItems(encounterId, [drugAlpha, drugBeta, drugGamma, drugFree]).expect(200);
    const at = async (body: object) => {
      const res = await answer(encounterId, body).expect(200);
      return { res, w: warningsOf(res).map((x) => [x.drugNames[0], x.severity, x.pregnancy.stage]) };
    };
    expect((await at({ status: 'PREGNANT', gestationalDays: 97 })).w).toEqual([['Thuốc Alpha', 'CAUTION', 'TRIMESTER_1']]);
    expect((await at({ status: 'PREGNANT', gestationalDays: 98 })).w).toEqual([['Thuốc Alpha', 'CAUTION', 'TRIMESTER_2']]);
    expect((await at({ status: 'PREGNANT', gestationalDays: 195 })).w).toEqual([['Thuốc Alpha', 'CAUTION', 'TRIMESTER_2']]);
    const third = await at({ status: 'PREGNANT', lmp: addDaysToDateString(today, -196) });
    expect(third.w).toEqual([['Thuốc Alpha', 'CONTRAINDICATED', 'TRIMESTER_3']]);
    expect(checkOf(third.res)).toMatchObject({ subject: { gestationalDays: 196, answeredByName: 'User doctor' }, noRuleDrugNames: ['Thuốc Beta', 'Thuốc Gamma'], unverifiedDrugNames: ['Thuốc chưa khai'], defaultRulesPending: false });
    expect((await at({ status: 'PREGNANT' })).w).toEqual([['Thuốc Alpha', 'CONTRAINDICATED', 'PREGNANT_UNKNOWN']]);
    expect((await at({ status: 'BREASTFEEDING' })).w).toEqual([['Thuốc Beta', 'CAUTION', 'BREASTFEEDING']]);
    const none = await at({ status: 'NONE' });
    expect(none.w).toEqual([]);
    expect(checkOf(none.res)).toMatchObject({ subject: { status: 'NONE' }, question: null });
    await answer(encounterId, { status: 'PREGNANT', lmp: addDaysToDateString(today, 1) }).expect(422);
    await answer(encounterId, { status: 'PREGNANT', lmp: addDaysToDateString(today, -294) }).expect(422);
  });

  it('lượt sau nhắc câu trả lời cũ; giữ tuổi thai cũ thì tính tiếp theo ngày', async () => {
    const first = await prepareEncounter();
    await putItems(first.encounterId, [drugAlpha]).expect(200);
    await answer(first.encounterId, { status: 'PREGNANT', gestationalDays: 200 }).expect(200);
    const second = await prepareEncounter(first.patientId);
    const asked = await putItems(second.encounterId, [drugAlpha]);
    expect(checkOf(asked)).toMatchObject({ subject: null, question: { previous: { status: 'PREGNANT', encounterDate: today } } });
    const kept = await answer(second.encounterId, { status: 'PREGNANT', keepPrevious: true }).expect(200);
    expect(checkOf(kept).subject).toMatchObject({ gestationalDays: 200 });
    // Người bệnh khác không có câu trả lời cũ.
    const other = await prepareEncounter();
    await putItems(other.encounterId, [drugAlpha]).expect(200);
    await answer(other.encounterId, { status: 'PREGNANT', keepPrevious: true }).expect(422);
  });

  it('hồ sơ thai kỳ đang mở được dùng thay cho câu hỏi; quá 42 tuần thì hỏi lại', async () => {
    const { encounterId, patientId } = await prepareEncounter();
    const tenantId = fixture.tenantA.id;
    const episode = await privileged.careEpisode.create({ data: { tenantId, patientId, kind: 'PREGNANCY', title: 'Thai kỳ thử', openedOn: new Date(`${today}T00:00:00.000Z`), datingMethod: 'LMP', datingReferenceOn: new Date(`${addDaysToDateString(today, -240)}T00:00:00.000Z`), dueDate: new Date(`${addDaysToDateString(today, 40)}T00:00:00.000Z`), createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const res = await putItems(encounterId, [drugAlpha]);
    expect(checkOf(res)).toMatchObject({ subject: { source: 'EPISODE', gestationalDays: 240, dueDate: addDaysToDateString(today, 40) }, question: null });
    expect(warningsOf(res)[0]).toMatchObject({ severity: 'CONTRAINDICATED', pregnancy: { stage: 'TRIMESTER_3' } });
    await privileged.careEpisode.update({ where: { id: episode.id }, data: { dueDate: new Date(`${addDaysToDateString(today, -14)}T00:00:00.000Z`) } });
    expect(checkOf(await putItems(encounterId, [drugAlpha]))).toMatchObject({ subject: null, question: { previous: null } });
  });

  it('chặn ký: bỏ qua phải có lý do; đổi giai đoạn thì phải bỏ qua lại; tắt chặn thì ký được', async () => {
    await setting({ prescriptionPregnancyBlockEnabled: true });
    const { encounterId } = await prepareEncounter();
    await putItems(encounterId, [drugAlpha]).expect(200);
    const res = await answer(encounterId, { status: 'PREGNANT', gestationalDays: 210 }).expect(200);
    const version = res.body.data.version as number;
    const key = warningsOf(res)[0]!.key;
    expect(errCode(await sign(encounterId, version).expect(422))).toBe('PRESCRIPTION_PREGNANCY_BLOCKED');
    expect(errCode(await ack(encounterId, key, version).expect(422))).toBe('PRESCRIPTION_PREGNANCY_REASON_REQUIRED');
    const acked = await ack(encounterId, key, version, 'Đã hội chẩn').expect(200);
    expect(warningsOf(acked)[0]!.acknowledged?.reason).toBe('Đã hội chẩn');
    const unknown = await answer(encounterId, { status: 'PREGNANT' }).expect(200);
    expect(warningsOf(unknown)[0]!.acknowledged).toBeNull();
    expect(errCode(await sign(encounterId, unknown.body.data.version).expect(422))).toBe('PRESCRIPTION_PREGNANCY_BLOCKED');
    await setting({ prescriptionPregnancyBlockEnabled: false });
    await sign(encounterId, unknown.body.data.version).expect(200);
    const log = await privileged.auditLog.findFirst({ where: { tenantId: fixture.tenantA.id, action: 'prescription.signed_with_warnings', entityId: encounterId } });
    expect(JSON.stringify(log?.afterJson)).toContain('"pregnancy"');
  });

  it('kiểm cả thuốc đang dùng từ đơn đã ký; công tắc riêng tắt thì thôi; công tắc chung tắt thì không kiểm', async () => {
    const first = await prepareEncounter();
    const draft = await putItems(first.encounterId, [drugAlpha]).expect(200);
    await sign(first.encounterId, draft.body.data.version).expect(200);
    const { encounterId } = await prepareEncounter(first.patientId);
    await putItems(encounterId, [drugGamma]).expect(200);
    const res = await answer(encounterId, { status: 'PREGNANT', gestationalDays: 210 }).expect(200);
    expect(warningsOf(res)).toHaveLength(1);
    expect(warningsOf(res)[0]!.pregnancy.note).toContain('đơn đã ký');
    await setting({ prescriptionPregnancyCurrentMedsEnabled: false });
    expect(warningsOf(await putItems(encounterId, [drugGamma]))).toEqual([]);
    await setting({ prescriptionPregnancyCurrentMedsEnabled: true, prescriptionPregnancyControlEnabled: false });
    expect(checkOf(await putItems(encounterId, [drugAlpha]))).toBeNull();
    await setting({ prescriptionPregnancyControlEnabled: true });
  });

  it('quy tắc phòng khám: thêm, chặn trùng, sửa, xoá; công ty B không thấy và không đụng được', async () => {
    await http().post(RULES).set(authed(clinicAdminToken)).send(rule({ source: ' ' })).expect(400);
    await http().post(RULES).set(authed(clinicAdminToken)).send(rule({ trimester1: null })).expect(400);
    expect(errCode(await http().post(RULES).set(authed(clinicAdminToken)).send(rule({ groupCodes: ['KHONG-CO'] })).expect(422))).toBe('PREGNANCY_DRUG_UNKNOWN_GROUP');
    const created = (await http().post(RULES).set(authed(clinicAdminToken)).send(rule()).expect(200)).body.data as { id: string; version: number };
    expect(errCode(await http().post(RULES).set(authed(clinicAdminToken)).send(rule()).expect(422))).toBe('PREGNANCY_DRUG_DUPLICATE');
    expect((await listRules(adminBToken)).some((r) => r.id === created.id)).toBe(false);
    await http().patch(`${RULES}/${created.id}`).set(authed(adminBToken)).send({ ...rule(), version: 1 }).expect(404);
    await http().delete(`${RULES}/${created.id}?version=1`).set(authed(adminBToken)).expect(404);
    await http().patch(`${RULES}/${created.id}`).set(authed(clinicAdminToken)).send({ ...rule({ trimester2: 'CAUTION' }), version: 1 }).expect(200);
    await http().patch(`${RULES}/${created.id}`).set(authed(clinicAdminToken)).send({ ...rule(), version: 1 }).expect(409);
    await http().delete(`${RULES}/${created.id}?version=2`).set(authed(clinicAdminToken)).expect(200);
    expect((await listRules()).some((r) => r.id === created.id)).toBe(false);
  });

  it('Excel: thêm mới, đã có sẵn, lỗi kèm gợi ý; xem trước không ghi; nhập lại file xuất thì mọi dòng đã có sẵn', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Thuốc cho thai phụ');
    sheet.addRow(['Hoạt chất hoặc nhóm *', '3 tháng đầu', '3 tháng giữa', '3 tháng cuối', 'Cho con bú', 'Lý do', 'Thay bằng', 'Nguồn *']);
    sheet.addRow(['Hoạt chất thử Gamma', 'Thận trọng', '', '', 'Chống chỉ định', '', '', 'Nguồn thử']);
    sheet.addRow(['Hoạt chất thử Alpha', 'Thận trọng', '', '', '', '', '', 'Nguồn thử']);
    sheet.addRow(['Hoạt chất thử Gama', 'Thận trọng', '', '', '', '', '', 'Nguồn thử']);
    sheet.addRow(['Hoạt chất thử Beta; Hoạt chất thử Gamma', 'Có', '', '', '', '', '', '']);
    const upload = (step: string, buffer: Buffer) => http().post(`${RULES}/import/${step}`).set(authed(clinicAdminToken)).attach('file', buffer, 'a.xlsx');
    const file = Buffer.from(await workbook.xlsx.writeBuffer());
    const preview = (await upload('preview', file).expect(200)).body.data;
    expect(preview.validRows).toEqual([{ rowNumber: 2, label: 'Hoạt chất thử Gamma', trimester1: 'CAUTION', trimester2: null, trimester3: null, breastfeeding: 'CONTRAINDICATED' }]);
    expect(preview.duplicateRows).toMatchObject([{ rowNumber: 3, matchedTier: 'DEFAULT' }]);
    expect(preview.errorRows.find((e: { rowNumber: number }) => e.rowNumber === 4).reason).toContain('Gần giống');
    expect(preview.errorRows.filter((e: { rowNumber: number }) => e.rowNumber === 5).map((e: { column: string }) => e.column)).toEqual(['3 tháng đầu', 'Nguồn']);
    const before = (await listRules()).length;
    await upload('commit', file).expect(200);
    expect((await listRules()).length).toBe(before + 1);
    const exported = await http().get(`${RULES}/export`).set(authed(nurseToken)).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    const again = (await upload('preview', exported.body as Buffer).expect(200)).body.data;
    expect(again.validRows).toEqual([]);
    expect(again.errorRows).toEqual([]);
    expect(again.duplicateRows).toHaveLength(before + 1);
  });

  it('nâng cấp bản quy tắc: dòng đã duyệt giữ nguyên tới khi duyệt bản mới; chạy lại không sinh trùng', async () => {
    const tenantId = fixture.tenantA.id;
    const next = [{ ...SEEDS[0]!, reason: 'Lý do bản hai' }, SEEDS[1]!];
    for (let i = 0; i < 2; i += 1) await seedPregnancyDrugRulesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR, next, 'Bản thử 2');
    const alphas = (await listRules()).filter((r) => r.tier === 'DEFAULT' && r.label.endsWith('Alpha'));
    expect(alphas).toHaveLength(2);
    const pending = alphas.find((r) => r.approval === null)!;
    await http().post(`${RULES}/approve`).set(authed(clinicAdminToken)).send({ ids: [pending.id], reviewerId: doctorUserId }).expect(200);
    const after = (await listRules()).filter((r) => r.tier === 'DEFAULT' && r.label.endsWith('Alpha'));
    expect(after.map((r) => r.id)).toEqual([pending.id]);
  });

  it('chi nhánh khác: bác sĩ chi nhánh 2 không trả lời được lượt khám của chi nhánh 1', async () => {
    const { encounterId } = await prepareEncounter();
    await putItems(encounterId, [drugAlpha]).expect(200);
    const tenantId = fixture.tenantA.id;
    const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const branch2 = await privileged.branch.create({ data: { tenantId, code: 'CN2', name: 'Chi nhánh 2', isDefault: false, ...audit } });
    const doctor2 = await createUserWithRole(tenantId, 'doctor');
    await privileged.userBranch.create({ data: { tenantId, userId: doctor2.userId, branchId: branch2.id, ...audit } });
    const username = (await privileged.userAccount.findFirstOrThrow({ where: { id: doctor2.userId } })).username;
    const token = (await http().post('/api/v1/auth/login').send({ tenantId, username, password })).body.data.accessToken as string;
    await answer(encounterId, { status: 'NONE' }, token).expect(404);
  });
});
