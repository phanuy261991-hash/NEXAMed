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
  label: string;
  drugNames: string[];
  severity?: 'CONTRAINDICATED' | 'CAUTION';
  acknowledged: { reason: string | null } | null;
  interaction?: { tier: string; conditional: boolean };
}

/**
 * HTTP e2e — Kiểm tương tác thuốc khi kê đơn (docs/DECISIONS.md #338): cảnh báo theo cặp BYT/phòng khám (kể cả theo Nhóm dị ứng chéo), bỏ qua kèm lý do bắt buộc,
 * "Chặn ký" chỉ chặn Chống chỉ định chưa bỏ qua, tạm tắt cặp thì hết cảnh báo, công tắc tắt thì không kiểm, thuốc chưa có hoạt chất nêu rõ "chưa kiểm được".
 */
describe('HTTP e2e — kiểm tương tác thuốc khi kê đơn', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let receptionistToken: string;
  let clinicAdminToken: string;
  let doctorToken: string;
  let doctorUserId: string;
  let drugA: string; // khớp bên A của cặp BYT đầu tiên
  let drugB: string; // khớp bên B
  let drugFree: string; // thuốc chưa khai hoạt chất có cấu trúc
  let bytRuleId: string;
  let hour = 0;
  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-ix-${roleName}-${randomUUID()}`;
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

  async function prepareEncounter() {
    hour += 1;
    const appointment = (
      await http().post('/api/v1/appointments').set(authed(receptionistToken)).send({ doctorId: doctorUserId, fullName: 'Khách e2e tương tác', phone: '0911222444', scheduledAt: new Date(Date.UTC(2026, 7, 28, hour, 0, 0)).toISOString(), source: 'phone' })
    ).body.data as { id: string; version: number };
    const patient = (
      await http().post('/api/v1/patients').set(authed(receptionistToken)).send({ address: { street: '12 Trần Thái Tông' }, fullName: 'Bệnh nhân e2e tương tác', dob: '1990-01-01', gender: 'female', phone: '0933555666', nationalId: '079' + Math.floor(100000000 + Math.random() * 899999999) })
    ).body.data as { id: string };
    const checkIn = await http()
      .post('/api/v1/reception/check-in')
      .set(authed(receptionistToken))
      .send({ appointmentId: appointment.id, patientId: patient.id, version: appointment.version, doctorId: doctorUserId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL' });
    const encounterId = checkIn.body.data.id as string;
    await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
    await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 });
    await http().put(`/api/v1/encounters/${encounterId}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    return encounterId;
  }

  const line = (drugId: string) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 3 });
  const putItems = (encounterId: string, drugIds: string[]) => http().put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorToken)).send({ items: drugIds.map(line) });
  const warningsOf = (res: request.Response): Warning[] => (res.body.data.warnings as Warning[]).filter((w) => w.kind === 'interaction');
  const sign = (encounterId: string, version: number) => http().post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorToken)).send({ version });
  const ack = (encounterId: string, key: string, version: number, reason?: string) =>
    http().post(`/api/v1/encounters/${encounterId}/prescription/warnings/acknowledge`).set(authed(doctorToken)).send({ key, acknowledged: true, version, ...(reason ? { reason } : {}) });
  const setting = (body: Record<string, boolean>) => http().patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send(body);
  const errCode = (res: request.Response) => res.body.error?.code ?? res.body.code;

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

    fixture = await createTwoTenantFixture(privileged, 'KeDonTuongTac e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    await seedDrugInteractionsForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);

    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    const doctor = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorToken = doctor.token;
    doctorUserId = doctor.userId;

    // Cặp Bộ Y tế đầu tiên trong dữ liệu nguồn: thuốc A mang hoạt chất đúng tên bên A, thuốc B đúng tên bên B.
    const first = DRUG_INTERACTION_BYT_SEED[0]!;
    drugA = await createDrugWithIngredient('Thuốc bên A (test)', first.a.names[0]!);
    drugB = await createDrugWithIngredient('Thuốc bên B (test)', first.b.names[0]!);
    drugFree = await createDrugWithIngredient('Thuốc chưa khai hoạt chất (test)', null);
    bytRuleId = (await privileged.drugInteraction.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, sourceRef: first.ref } })).id;
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('hai thuốc khớp một cặp Bộ Y tế → cảnh báo Chống chỉ định kèm nguồn; thuốc chưa khai hoạt chất được nêu là "chưa kiểm được"; một thuốc lẻ không có cảnh báo', async () => {
    const encounterId = await prepareEncounter();
    const single = await putItems(encounterId, [drugA]);
    expect(single.status, JSON.stringify(single.body)).toBe(200);
    expect(warningsOf(single)).toHaveLength(0);

    const res = await putItems(encounterId, [drugA, drugB, drugFree]);
    expect(res.status).toBe(200);
    const found = warningsOf(res);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ severity: 'CONTRAINDICATED', acknowledged: null, interaction: { tier: 'BYT' } });
    expect(found[0]!.key).toContain(`interaction:${bytRuleId}:`);
    expect(found[0]!.drugNames).toEqual(['Thuốc bên A (test)', 'Thuốc bên B (test)']);
    expect(res.body.data.interactionCheck).toEqual({ blockEnabled: false, unverifiedDrugNames: ['Thuốc chưa khai hoạt chất (test)'] });
  });

  it('mặc định (không chặn ký) bỏ qua cảnh báo tương tác KHÔNG cần lý do; có lý do thì ghi dấu vết; ký được', async () => {
    const encounterId = await prepareEncounter();
    const saved = await putItems(encounterId, [drugA, drugB]);
    const warning = warningsOf(saved)[0]!;

    const ok = await ack(encounterId, warning.key, saved.body.data.version, 'Bệnh nhân đã dùng phối hợp nhiều năm, theo dõi sát');
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(warningsOf(ok)[0]!.acknowledged).toMatchObject({ reason: 'Bệnh nhân đã dùng phối hợp nhiều năm, theo dõi sát' });

    const signed = await sign(encounterId, ok.body.data.version);
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    expect(signed.body.data.interactionCheck).toBeNull(); // đơn đã ký không kiểm lại theo quy tắc hiện hành
    const log = await privileged.auditLog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, entityId: encounterId, action: 'prescription.signed_with_warnings' } });
    expect(JSON.stringify(log.afterJson)).toContain(warning.key);
  });

  it('không có cảnh báo tương tác bỏ qua được nếu khoá không có thật (không bỏ qua "khống")', async () => {
    const encounterId = await prepareEncounter();
    const saved = await putItems(encounterId, [drugA]);
    const res = await ack(encounterId, `interaction:${bytRuleId}:x:y`, saved.body.data.version, 'Thử');
    expect(res.status).toBe(422);
    expect(errCode(res)).toBe('PRESCRIPTION_WARNING_NOT_ACKNOWLEDGEABLE');
  });

  it('không ghi lý do vẫn bỏ qua được khi chưa bật "Chặn ký"', async () => {
    const encounterId = await prepareEncounter();
    const saved = await putItems(encounterId, [drugA, drugB]);
    const res = await ack(encounterId, warningsOf(saved)[0]!.key, saved.body.data.version);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(warningsOf(res)[0]!.acknowledged).toMatchObject({ reason: null });
  });

  it('bật "Chặn ký": Chống chỉ định chưa bỏ qua → 422 không ký được; bỏ qua PHẢI kèm lý do rồi mới ký được', async () => {
    expect((await setting({ prescriptionInteractionBlockEnabled: true })).status).toBe(200);
    try {
      const encounterId = await prepareEncounter();
      const saved = await putItems(encounterId, [drugA, drugB]);
      expect(saved.body.data.interactionCheck.blockEnabled).toBe(true);

      const blocked = await sign(encounterId, saved.body.data.version);
      expect(blocked.status).toBe(422);
      expect(errCode(blocked)).toBe('PRESCRIPTION_INTERACTION_BLOCKED');

      const noReason = await ack(encounterId, warningsOf(saved)[0]!.key, saved.body.data.version, '   ');
      expect(noReason.status).toBe(422);
      expect(errCode(noReason)).toBe('PRESCRIPTION_INTERACTION_REASON_REQUIRED');

      const acked = await ack(encounterId, warningsOf(saved)[0]!.key, saved.body.data.version, 'Cần thiết cho điều trị, đã cân nhắc');
      expect(acked.status).toBe(200);
      expect((await sign(encounterId, acked.body.data.version)).status).toBe(200);
    } finally {
      await setting({ prescriptionInteractionBlockEnabled: false });
    }
  });

  it('cặp của phòng khám theo Nhóm dị ứng chéo mức Thận trọng: báo màu vàng, không bao giờ chặn ký kể cả khi bật "Chặn ký"', async () => {
    const tenantId = fixture.tenantA.id;
    const groupCode = `NHOM_TEST_${randomUUID().slice(0, 6).toUpperCase()}`;
    await privileged.referenceCatalog.create({ data: { tenantId, category: 'CROSS_ALLERGY_GROUP', code: groupCode, name: 'Nhóm thử tương tác', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const inGroup1 = await createDrugWithIngredient('Thuốc nhóm 1 (test)', `Hoạt chất nhóm một ${randomUUID().slice(0, 5)}`, groupCode);
    const otherIngredient = `Hoạt chất đối ứng ${randomUUID().slice(0, 5)}`;
    const other = await createDrugWithIngredient('Thuốc đối ứng (test)', otherIngredient);
    const created = await http()
      .post('/api/v1/drug-interactions')
      .set(authed(clinicAdminToken))
      .send({ a: { label: 'Nhóm thử tương tác', names: [], groupCodes: [groupCode] }, b: { label: 'Hoạt chất đối ứng', names: [otherIngredient], groupCodes: [] }, severity: 'CAUTION', consequence: 'Tăng nguy cơ thử nghiệm' });
    expect(created.status, JSON.stringify(created.body)).toBe(200);

    expect((await setting({ prescriptionInteractionBlockEnabled: true })).status).toBe(200);
    try {
      const encounterId = await prepareEncounter();
      const saved = await putItems(encounterId, [other, inGroup1]);
      const found = warningsOf(saved);
      expect(found).toHaveLength(1);
      expect(found[0]).toMatchObject({ severity: 'CAUTION', interaction: { tier: 'CLINIC', conditional: false } });
      expect((await sign(encounterId, saved.body.data.version)).status).toBe(200);
    } finally {
      await setting({ prescriptionInteractionBlockEnabled: false });
    }
  });

  it('tạm tắt cặp Bộ Y tế → hết cảnh báo; bật lại → cảnh báo trở lại', async () => {
    const row = await privileged.drugInteraction.findFirstOrThrow({ where: { id: bytRuleId } });
    const off = await http().post(`/api/v1/drug-interactions/${bytRuleId}/disable`).set(authed(clinicAdminToken)).send({ version: row.version, reason: 'Phòng khám không dùng' });
    expect(off.status).toBe(200);
    const encounterId = await prepareEncounter();
    const without = await putItems(encounterId, [drugA, drugB]);
    expect(warningsOf(without)).toHaveLength(0);

    const on = await http().post(`/api/v1/drug-interactions/${bytRuleId}/enable?version=${off.body.data.version}`).set(authed(clinicAdminToken));
    expect(on.status).toBe(200);
    const withAgain = await putItems(encounterId, [drugA, drugB]);
    expect(warningsOf(withAgain)).toHaveLength(1);
  });

  it('tắt công tắc "Kiểm tương tác" → không cảnh báo và không có thông tin kiểm; bật lại bình thường', async () => {
    expect((await setting({ prescriptionInteractionControlEnabled: false })).status).toBe(200);
    try {
      const encounterId = await prepareEncounter();
      const res = await putItems(encounterId, [drugA, drugB]);
      expect(warningsOf(res)).toHaveLength(0);
      expect(res.body.data.interactionCheck).toBeNull();
    } finally {
      await setting({ prescriptionInteractionControlEnabled: true });
    }
    const encounterId = await prepareEncounter();
    expect(warningsOf(await putItems(encounterId, [drugA, drugB]))).toHaveLength(1);
  });
});
