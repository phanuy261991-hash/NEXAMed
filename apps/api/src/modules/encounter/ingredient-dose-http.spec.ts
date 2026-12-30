import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { addAge, getVietnamDateString } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedIngredientDoseRulesForTenant } from '../../infrastructure/persistence/seed-ingredient-dose-rules';
import type { IngredientDoseSeed } from '../../infrastructure/persistence/data/ingredient-dose-default.data';

/** Quy tắc giả cho test: hoạt chất đặt tên riêng, số liều không phải dữ liệu y khoa. */
const BLANK = { weightFromKg: null, weightToKg: null, dosesPerDayMin: null, dosesPerDayMax: null, minIntervalHours: null, maxPerDoseMg: null, maxPerDay: null };
const ALPHA: IngredientDoseSeed = { ...BLANK, ref: 'TEST-A', names: ['Chất thử Alpha'], basisName: 'Chất thử Alpha', ageFrom: { value: 1, unit: 'MONTH' }, ageTo: { value: 12, unit: 'YEAR' }, kind: 'PER_KG_PER_DOSE', doseLow: 10, doseHigh: 15, maxPerDay: 60, source: 'Nguồn thử' };
const BETA: IngredientDoseSeed = { ...BLANK, ref: 'TEST-B', names: ['Chất thử Beta'], basisName: 'Chất thử Beta', ageFrom: null, ageTo: { value: 6, unit: 'YEAR' }, kind: 'CONTRAINDICATED', doseLow: null, doseHigh: null, source: 'Nguồn thử' };

interface RuleItem {
  id: string;
  tier: string;
  names: string[];
  version: number;
  approval: { reviewerName: string } | null;
}

/** HTTP e2e — Liều trẻ em theo hoạt chất (docs/DECISIONS.md #366): danh mục, duyệt bộ mặc định, Excel, kiểm khi kê đơn, chặn ký, cô lập công ty. */
describe('HTTP e2e — liều trẻ em theo hoạt chất', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  let receptionistToken: string;
  let adminToken: string;
  let nurseToken: string;
  let doctorToken: string;
  let doctorUserId: string;
  let adminBToken: string;
  let warehouseId: string;
  let hour = 0;
  const drugs: Record<string, string> = {};
  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const RULES = '/api/v1/ingredient-dose-rules';
  const errCode = (res: request.Response) => res.body.error?.code ?? res.body.code;
  const today = getVietnamDateString();
  /** Ngày sinh để hôm nay vừa tròn `years` tuổi, lệch `days` ngày. */
  const born = (years: number, days = 0) => addAge(`${Number(today.slice(0, 4)) - years}${today.slice(4) === '-02-29' ? '-02-28' : today.slice(4)}`, { value: days, unit: 'DAY' });

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-id-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, ...audit } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, ...audit } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  const catalog = (tenantId: string, category: 'ACTIVE_INGREDIENT' | 'UNIT', code: string, name: string) => privileged.referenceCatalog.create({ data: { tenantId, category, code, name, ...audit } });

  /** `mg`: hàm lượng từng hoạt chất trong một đơn vị nhỏ nhất. */
  async function createDrug(name: string, ingredients: Record<string, number>, extra: Record<string, unknown> = {}) {
    const tenantId = fixture.tenantA.id;
    const drug = await privileged.drug.create({ data: { tenantId, code: `DRG-${randomUUID().slice(0, 8)}`, name, baseUnitCode: 'T-GOI', ...extra, ...audit } });
    for (const [code, mg] of Object.entries(ingredients)) await privileged.drugIngredient.create({ data: { tenantId, drugId: drug.id, activeIngredientCode: `T-${code}`, strengthValue: mg * 1000, strengthUnitCode: 'T-MG', ...audit } });
    await privileged.stockBalance.create({ data: { tenantId, drugId: drug.id, warehouseId, quantityOnHand: 999, ...audit } });
    drugs[name] = drug.id;
  }

  async function prepareEncounter(dob = born(3), weightGram: number | null = 14_000) {
    hour += 1;
    const appointment = (await http().post('/api/v1/appointments').set(authed(receptionistToken)).send({ doctorId: doctorUserId, fullName: 'Khách e2e liều trẻ em', phone: '0911222555', scheduledAt: new Date(Date.UTC(2026, 8, 1 + hour, 2, 0, 0)).toISOString(), source: 'phone' })).body.data as { id: string; version: number };
    const patient = (await http().post('/api/v1/patients').set(authed(receptionistToken)).send({ address: { street: '12 Trần Thái Tông' }, fullName: 'Bệnh nhân e2e liều trẻ em', dob, gender: 'male', phone: '0933555666', nationalId: '079' + Math.floor(100000000 + Math.random() * 899999999) })).body.data as { id: string };
    const checkIn = await http()
      .post('/api/v1/reception/check-in')
      .set(authed(receptionistToken))
      .send({ appointmentId: appointment.id, patientId: patient.id, version: appointment.version, doctorId: doctorUserId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL' });
    const encounterId = checkIn.body.data.id as string;
    await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
    await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 });
    await http().put(`/api/v1/encounters/${encounterId}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    if (weightGram !== null) await privileged.vitalSign.create({ data: { tenantId: fixture.tenantA.id, encounterId, weightGram, measuredAt: new Date(), ...audit } });
    return encounterId;
  }

  const line = (name: string, amount = 1, times = 1) => ({ drugId: drugs[name], doseMorning: amount, doseNoon: times >= 2 ? amount : 0, doseAfternoon: times >= 3 ? amount : 0, doseEvening: times >= 4 ? amount : 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 3 });
  const put = async (id: string, ...items: ReturnType<typeof line>[]) => {
    await http().put(`/api/v1/encounters/${id}/prescription-items`).set(authed(doctorToken)).send({ items }).expect(200);
    return http().put(`/api/v1/encounters/${id}/prescription/required-info`).set(authed(doctorToken)).send({ escortName: 'Lê Thị Hoa' }).expect(200);
  };
  const doseOf = (res: request.Response) => res.body.data.doseCheck;
  const messages = (res: request.Response) => (doseOf(res).findings as { message: string }[]).map((f) => f.message);
  const sign = (id: string, version: number) => http().post(`/api/v1/encounters/${id}/prescription/sign`).set(authed(doctorToken)).send({ version });
  const setting = (body: Record<string, boolean>) => http().patch('/api/v1/clinic-settings').set(authed(adminToken)).send(body).expect(200);
  const rule = (over: object = {}) => ({ names: ['Chất thử Gamma'], basisName: 'Chất thử Gamma', ageFrom: { value: 1, unit: 'YEAR' }, ageTo: { value: 12, unit: 'YEAR' }, kind: 'FIXED_PER_DOSE', doseLow: 100, doseHigh: 200, source: 'Nguồn thử', ...over });
  const post = (body: object, token = adminToken) => http().post(RULES).set(authed(token)).send(body);
  const remove = (r: { id: string; version: number }) => http().delete(`${RULES}/${r.id}?version=${r.version}`).set(authed(adminToken)).expect(200);
  const listRules = async (token = adminToken) => (await http().get(RULES).set(authed(token)).expect(200)).body.data.items as RuleItem[];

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
    fixture = await createTwoTenantFixture(privileged, 'LieuTreEm e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await seedIngredientDoseRulesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR, [ALPHA, BETA], 'Bản thử 1');
    }
    const tenantId = fixture.tenantA.id;
    for (const [code, name] of [['ALPHA', 'Chất thử Alpha'], ['BETA', 'Chất thử Beta'], ['GAMMA', 'Chất thử Gamma'], ['DELTA', 'Chất thử Delta']] as const) await catalog(tenantId, 'ACTIVE_INGREDIENT', `T-${code}`, name);
    for (const [code, name] of [['T-MG', 'mg'], ['T-GOI', 'Gói'], ['T-CHAI', 'Chai']] as const) await catalog(tenantId, 'UNIT', code, name);
    const branch = await privileged.branch.findFirstOrThrow({ where: { tenantId, isDefault: true } });
    warehouseId = (await privileged.warehouse.create({ data: { tenantId, branchId: branch.id, code: 'KHO-T', name: 'Kho test', ...audit } })).id;
    await createDrug('Gói Alpha 150', { ALPHA: 150 });
    await createDrug('Chai Alpha', { ALPHA: 250 }, { baseUnitCode: 'T-CHAI' });
    await createDrug('Gói Beta', { BETA: 5 });
    await createDrug('Gói Gamma', { GAMMA: 150 });
    await createDrug('Gói Alpha Delta', { ALPHA: 150, DELTA: 30 });

    receptionistToken = (await createUserWithRole(tenantId, 'receptionist')).token;
    adminToken = (await createUserWithRole(tenantId, 'clinic_admin')).token;
    nurseToken = (await createUserWithRole(tenantId, 'nurse')).token;
    adminBToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;
    const doctor = await createUserWithRole(tenantId, 'doctor');
    doctorToken = doctor.token;
    doctorUserId = doctor.userId;
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('bộ mặc định chưa duyệt: không cảnh báo, chỉ nhắc duyệt; người lớn và bản cài chưa có quy tắc nào thì không nhắc', async () => {
    const kid = await prepareEncounter();
    expect(doseOf(await put(kid, line('Gói Alpha 150', 2)))).toMatchObject({ defaultRulesPending: true, findings: [], unchecked: [], suggestions: [], ingredientRules: [] });
    const adult = await prepareEncounter(born(16));
    expect(doseOf(await put(adult, line('Gói Alpha 150', 2)))).toBeNull();

    const defaults = { tenantId: fixture.tenantA.id, tier: 'DEFAULT' };
    await privileged.ingredientDoseRule.updateMany({ where: defaults, data: { deletedAt: new Date(), deletedReason: 'test' } });
    try {
      expect(doseOf(await put(kid, line('Gói Alpha 150', 2)))).toBeNull();
    } finally {
      await privileged.ingredientDoseRule.updateMany({ where: defaults, data: { deletedAt: null, deletedReason: null } });
    }
  });

  it('phân quyền: bác sĩ, điều dưỡng chỉ xem và xuất; lễ tân không xem', async () => {
    expect(await listRules(nurseToken)).toHaveLength(2);
    expect(await listRules(doctorToken)).toHaveLength(2);
    await http().get(RULES).set(authed(receptionistToken)).expect(403);
    await http().get(`${RULES}/export`).set(authed(receptionistToken)).expect(403);
    const { id } = (await listRules())[0]!;
    for (const token of [nurseToken, doctorToken, receptionistToken]) {
      await post(rule(), token).expect(403);
      await http().patch(`${RULES}/${id}`).set(authed(token)).send({ ...rule(), version: 1 }).expect(403);
      await http().delete(`${RULES}/${id}?version=1`).set(authed(token)).expect(403);
      await http().post(`${RULES}/approve`).set(authed(token)).send({ ids: [id], reviewerId: doctorUserId }).expect(403);
      await http().get(`${RULES}/reviewers`).set(authed(token)).expect(403);
      await http().get(`${RULES}/import-template`).set(authed(token)).expect(403);
      for (const step of ['inspect', 'preview', 'commit']) await http().post(`${RULES}/import/${step}`).set(authed(token)).attach('file', Buffer.from('x'), 'a.xlsx').expect(403);
    }
  });

  it('duyệt: người duyệt phải là bác sĩ; trộn quy tắc công ty khác thì huỷ cả lô; duyệt xong không sửa, không xoá được', async () => {
    const rows = await listRules();
    const rowsB = await listRules(adminBToken);
    const approve = (body: object, token = adminToken) => http().post(`${RULES}/approve`).set(authed(token)).send(body);
    expect(errCode(await approve({ ids: [rows[0]!.id], reviewerId: randomUUID() }).expect(422))).toBe('DEFAULT_RULE_REVIEWER_INVALID');
    await approve({ ids: [rowsB[0]!.id], reviewerId: doctorUserId }, adminBToken).expect(422);
    expect(errCode(await approve({ ids: [rows[0]!.id, rowsB[0]!.id], reviewerId: doctorUserId }).expect(422))).toBe('DEFAULT_RULE_APPROVAL_STALE');
    expect((await listRules()).every((r) => r.approval === null)).toBe(true);

    await approve({ ids: rows.map((r) => r.id), reviewerId: doctorUserId, note: 'Đã đối chiếu' }).expect(200);
    const approved = (await listRules())[0]!;
    expect(approved.approval?.reviewerName).toBe('User doctor');
    expect(errCode(await http().patch(`${RULES}/${approved.id}`).set(authed(adminToken)).send({ ...rule(), version: approved.version }).expect(422))).toBe('DEFAULT_RULE_READ_ONLY');
    await http().delete(`${RULES}/${approved.id}?version=${approved.version}`).set(authed(adminToken)).expect(422);
    expect((await listRules(adminBToken)).every((r) => r.approval === null)).toBe(true);
  });

  it('kiểm theo hoạt chất: cao hơn, vượt tối đa, trong khoảng, gợi ý; đúng 16 tuổi thì thôi', async () => {
    const id = await prepareEncounter();
    const over = await put(id, line('Gói Alpha 150', 2));
    expect(messages(over)).toEqual(['Chất thử Alpha: 21,4 mg/kg/lần, cao hơn mức 10 đến 15 mg/kg/lần cho trẻ từ 1 tháng đến dưới 12 tuổi.']);
    expect(doseOf(over)).toMatchObject({ defaultRulesPending: false, unchecked: [], suggestions: [{ applyValue: 1.25, text: 'Gợi ý: 1,25 Gói mỗi lần (13,4 mg/kg).' }] });
    expect(doseOf(over).ingredientRules).toMatchObject([{ drugId: drugs['Gói Alpha 150'], message: 'Theo quy tắc mặc định của hoạt chất Chất thử Alpha.' }]);
    expect(messages(await put(id, line('Gói Alpha 150', 2, 4)))).toContain('Chất thử Alpha: 85,7 mg/kg/ngày, vượt mức tối đa 60 mg/kg/ngày.');
    expect(doseOf(await put(id, line('Gói Alpha 150', 1, 3)))).toMatchObject({ inRule: [{ message: '10,7 mg/kg/lần, trong khoảng quy tắc của hoạt chất Chất thử Alpha.' }], suggestions: [] });
    expect(messages(await put(id, line('Gói Beta')))).toEqual(['Chất thử Beta: không dùng cho trẻ dưới 6 tuổi (bệnh nhân 3 tuổi).']);
    // 12 đến dưới 16 tuổi: có quy tắc hoạt chất nhưng ngoài khoảng tuổi.
    expect(doseOf(await put(await prepareEncounter(born(16, 1), 50_000), line('Gói Alpha 150', 2))).unchecked).toHaveLength(1);
    expect(doseOf(await put(await prepareEncounter(born(16), 50_000), line('Gói Alpha 150', 2)))).toBeNull();
  });

  it('chưa kiểm được thì nói rõ: chưa có quy tắc, thuốc phối hợp khác bộ hoạt chất, chưa khai hàm lượng, thiếu cân nặng', async () => {
    const id = await prepareEncounter();
    const res = doseOf(await put(id, line('Gói Gamma'), line('Gói Alpha Delta'), line('Chai Alpha')));
    expect(res.findings).toEqual([]);
    expect((res.unchecked as { drugId: string; message: string }[]).map((u) => [u.drugId, u.message])).toEqual([
      [drugs['Gói Gamma'], 'Chưa có quy tắc liều trẻ em cho Chất thử Gamma. Không có cảnh báo không có nghĩa là liều đúng.'],
      [drugs['Gói Alpha Delta'], 'Chưa có quy tắc liều trẻ em cho Chất thử Alpha và Chất thử Delta. Không có cảnh báo không có nghĩa là liều đúng.'],
      [drugs['Chai Alpha'], 'Thuốc này chưa khai hàm lượng để tính liều nên chưa kiểm được theo quy tắc của hoạt chất Chất thử Alpha.'],
    ]);
    const noWeight = doseOf(await put(await prepareEncounter(born(3), null), line('Gói Alpha 150', 2)));
    expect(noWeight).toMatchObject({ findings: [], inRule: [], weightNotice: { code: 'WEIGHT_MISSING' } });
  });

  it('thuốc có quy tắc riêng thì chỉ dùng quy tắc riêng', async () => {
    const tenantId = fixture.tenantA.id;
    await createDrug('Gói Alpha riêng', { ALPHA: 150 }, { doseStrengthMg: 150_000, doseStrengthPer: 1000 });
    await privileged.drugDoseRule.create({ data: { tenantId, drugId: drugs['Gói Alpha riêng']!, sortOrder: 0, ageToValue: 12, ageToUnit: 'YEAR', kind: 'FIXED_PER_DOSE', doseLow: 200_000, doseHigh: 400_000, ...audit } });
    const res = doseOf(await put(await prepareEncounter(), line('Gói Alpha riêng', 2)));
    expect(res).toMatchObject({ findings: [], ingredientRules: [], unchecked: [], inRule: [{ message: '300 mg mỗi lần, trong khoảng quy tắc riêng của thuốc này.' }] });
  });

  it('chặn ký khi vượt mức tối đa; công tắc kiểm liều tắt thì không kiểm', async () => {
    const id = await prepareEncounter();
    await setting({ prescriptionDoseBlockEnabled: true });
    const blocked = await put(id, line('Gói Alpha 150', 2, 4));
    expect(errCode(await sign(id, blocked.body.data.version).expect(422))).toBe('PRESCRIPTION_DOSE_VIOLATION');
    await setting({ prescriptionDoseControlEnabled: false });
    const off = await put(id, line('Gói Alpha 150', 2, 4));
    expect(doseOf(off)).toBeNull();
    await setting({ prescriptionDoseControlEnabled: true });
    const fixed = await put(id, line('Gói Alpha 150', 1, 3));
    await sign(id, fixed.body.data.version).expect(200);
    await setting({ prescriptionDoseBlockEnabled: false });
  });

  it('quy tắc phòng khám: kiểm dữ liệu, không chồng khoảng tuổi, khoá lạc quan, được ưu tiên trước mặc định', async () => {
    await post(rule({ source: ' ' })).expect(400);
    await post(rule({ ageTo: null })).expect(400);
    await post(rule({ ageTo: { value: 17, unit: 'YEAR' } })).expect(400);
    await post(rule({ basisName: 'Chất thử Alpha' })).expect(400);
    expect(errCode(await post(rule({ names: ['Không có'], basisName: 'Không có' })).expect(422))).toBe('INGREDIENT_DOSE_RULE_INVALID');
    const created = (await post(rule()).expect(200)).body.data as RuleItem;
    expect((await post(rule({ ageFrom: { value: 11, unit: 'YEAR' }, ageTo: { value: 15, unit: 'YEAR' } })).expect(422)).body.error.message).toContain('từ 1 tuổi đến dưới 12 tuổi');
    const next = (await post(rule({ ageFrom: { value: 12, unit: 'YEAR' }, ageTo: { value: 16, unit: 'YEAR' } })).expect(200)).body.data as RuleItem;
    const id = await prepareEncounter();
    expect(doseOf(await put(id, line('Gói Gamma')))).toMatchObject({ inRule: [{ message: '150 mg mỗi lần, trong khoảng quy tắc của hoạt chất Chất thử Gamma.' }], unchecked: [] });

    await http().patch(`${RULES}/${created.id}`).set(authed(adminToken)).send({ ...rule({ doseHigh: 120 }), version: 1 }).expect(200);
    await http().patch(`${RULES}/${created.id}`).set(authed(adminToken)).send({ ...rule(), version: 1 }).expect(409);
    expect(messages(await put(id, line('Gói Gamma')))[0]).toContain('cao hơn mức 100 đến 120 mg/lần');
    await remove({ id: created.id, version: 2 });
    await remove(next);

    const override = (await post(rule({ names: ['Chất thử Alpha'], basisName: 'Chất thử Alpha', ageFrom: { value: 2, unit: 'YEAR' }, ageTo: { value: 4, unit: 'YEAR' }, doseLow: 300, doseHigh: 300 })).expect(200)).body.data as RuleItem;
    expect(doseOf(await put(id, line('Gói Alpha 150', 2)))).toMatchObject({ findings: [], ingredientRules: [{ ruleId: override.id, message: 'Theo quy tắc phòng khám của hoạt chất Chất thử Alpha.' }] });
    await remove(override);
  });

  it('thuốc phối hợp: quy tắc đúng bộ hoạt chất, tính theo hoạt chất đã chọn', async () => {
    const names = ['Chất thử Delta', 'Chất thử Alpha'];
    const combo = (await post(rule({ names, basisName: 'Chất thử Delta', kind: 'PER_KG_PER_DOSE', doseLow: 2, doseHigh: 3 })).expect(200)).body.data as RuleItem;
    const res = doseOf(await put(await prepareEncounter(), line('Gói Alpha Delta'), line('Gói Alpha 150')));
    expect(res.inRule.map((r: { message: string }) => r.message)).toEqual(['2,1 mg/kg/lần, trong khoảng quy tắc của hoạt chất Chất thử Delta.', '10,7 mg/kg/lần, trong khoảng quy tắc của hoạt chất Chất thử Alpha.']);
    await remove(combo);
  });

  it('công ty khác không thấy, không sửa, không xoá được quy tắc và không bị áp quy tắc', async () => {
    const created = (await post(rule()).expect(200)).body.data as RuleItem;
    expect((await listRules(adminBToken)).some((r) => r.id === created.id)).toBe(false);
    await http().patch(`${RULES}/${created.id}`).set(authed(adminBToken)).send({ ...rule(), version: 1 }).expect(404);
    await http().delete(`${RULES}/${created.id}?version=1`).set(authed(adminBToken)).expect(404);
    await remove(created);
  });

  it('Excel: thêm mới, đã có sẵn, chồng khoảng, thiếu nguồn; xem trước không ghi; nhập lại file xuất thì mọi dòng đã có sẵn', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Liều trẻ em');
    sheet.addRow(['Hoạt chất *', 'Tính liều theo', 'Tuổi từ', 'Đơn vị tuổi từ', 'Tuổi đến *', 'Đơn vị tuổi đến *', 'Kiểu liều *', 'Liều thấp', 'Liều cao', 'Nguồn *']);
    sheet.addRow(['Chất thử Gamma', '', 6, 'tháng', 12, 'tuổi', 'mg/kg/lần', 5, 10, 'Nguồn thử']);
    sheet.addRow(['Chất thử Alpha', '', 1, 'tháng', 12, 'tuổi', 'mg/kg/lần', 10, 15, 'Nguồn thử']);
    sheet.addRow(['Chất thử Gamma', '', 2, 'tuổi', 5, 'tuổi', 'mg/kg/lần', 5, 10, 'Nguồn thử']);
    sheet.addRow(['Chất thử Delta', '', '', '', 6, 'tuổi', 'Cố định mỗi lần', 5, 10, '']);
    sheet.addRow(['Chất thử Alpha; Chất thử Delta', '', '', '', 6, 'tuổi', 'Không dùng', '', '', 'Nguồn thử']);
    sheet.addRow(['Chất thử Delta', '', '', '', '', '', 'Không dùng', '', '', 'Nguồn thử']);
    const upload = (step: string, buffer: Buffer) => http().post(`${RULES}/import/${step}`).set(authed(adminToken)).attach('file', buffer, 'a.xlsx');
    const file = Buffer.from(await workbook.xlsx.writeBuffer());
    const preview = (await upload('preview', file).expect(200)).body.data;
    expect(preview.validRows).toMatchObject([{ rowNumber: 2, rule: { names: ['Chất thử Gamma'], ageFrom: { value: 6, unit: 'MONTH' }, doseLow: 5 } }]);
    expect(preview.duplicateRows).toMatchObject([{ rowNumber: 3, matchedTier: 'DEFAULT' }]);
    expect(preview.errorRows.map((e: { rowNumber: number; column: string }) => [e.rowNumber, e.column])).toEqual([[4, 'Tuổi từ'], [5, 'Nguồn'], [6, 'Tính liều theo'], [7, 'Tuổi đến']]);
    expect(preview.errorRows[0].reason).toBe('Chồng khoảng tuổi với dòng 2.');
    const before = (await listRules()).length;
    await upload('commit', file).expect(200);
    expect((await listRules()).length).toBe(before + 1);
    const exported = await http().get(`${RULES}/export`).set(authed(nurseToken)).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    const again = (await upload('preview', exported.body as Buffer).expect(200)).body.data;
    expect(again).toMatchObject({ validRows: [], errorRows: [] });
    expect(again.duplicateRows).toHaveLength(before + 1);
    const template = await http().get(`${RULES}/import-template`).set(authed(adminToken)).buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (c: Buffer) => chunks.push(c)); r.on('end', () => cb(null, Buffer.concat(chunks))); }).expect(200);
    expect((await upload('preview', template.body as Buffer).expect(200)).body.data).toMatchObject({ validRows: [], errorRows: [], exampleRowCount: 2 });
  });

  it('nâng cấp bản quy tắc: dòng đã duyệt giữ nguyên tới khi duyệt bản mới; chạy lại không sinh trùng', async () => {
    const tenantId = fixture.tenantA.id;
    for (let i = 0; i < 2; i += 1) await seedIngredientDoseRulesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR, [{ ...ALPHA, doseHigh: 20 }, BETA], 'Bản thử 2');
    const alphas = (await listRules()).filter((r) => r.tier === 'DEFAULT' && r.names[0]!.endsWith('Alpha'));
    expect(alphas).toHaveLength(2);
    const pending = alphas.find((r) => r.approval === null)!;
    await http().post(`${RULES}/approve`).set(authed(adminToken)).send({ ids: [pending.id], reviewerId: doctorUserId }).expect(200);
    expect((await listRules()).filter((r) => r.tier === 'DEFAULT' && r.names[0]!.endsWith('Alpha')).map((r) => r.id)).toEqual([pending.id]);
  });
});
