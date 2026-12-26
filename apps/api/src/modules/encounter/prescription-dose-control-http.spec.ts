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

/**
 * HTTP e2e — "Kiểm soát liều khi kê đơn" (docs/DECISIONS.md #334): quy tắc liều lưu theo thuốc (chồng khoảng/thiếu hàm lượng bị từ chối, cô lập 2 công ty), cảnh báo + gợi ý trên đơn nháp,
 * "Bỏ qua cảnh báo này", chặn ký khi bật chế độ chặn.
 */
describe('HTTP e2e — Kiểm soát liều khi kê đơn', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let receptionistToken: string;
  let clinicAdminToken: string;
  let doctorToken: string;
  let doctorUserId: string;
  let tenantBAdminToken: string;
  let unitMlCode: string;
  let hourCursor = 0;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-dc-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  /** Thuốc siro 120 mg/5 mL, đơn vị liều ml. Quy tắc theo cân nặng gắn qua API (đúng đường người dùng đi). */
  async function createDrug(name: string, withUnit = true) {
    const drug = await privileged.drug.create({
      data: {
        tenantId: fixture.tenantA.id,
        code: `DRG-${randomUUID().slice(0, 8)}`,
        name,
        activeIngredient: `HC-${randomUUID().slice(0, 6)}`,
        doseUnitCode: withUnit ? unitMlCode : null,
        dosePerBaseUnit: withUnit ? 60 : null,
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
    const branch = await privileged.branch.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, isDefault: true } });
    const warehouse = await privileged.warehouse.create({
      data: { tenantId: fixture.tenantA.id, branchId: branch.id, code: `KHO-${randomUUID().slice(0, 8)}`, name: 'Kho test', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await privileged.stockBalance.create({ data: { tenantId: fixture.tenantA.id, drugId: drug.id, warehouseId: warehouse.id, quantityOnHand: 999, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    return { id: drug.id as string, version: drug.version as number };
  }

  const perKgRule = {
    label: 'Trẻ nhỏ',
    ageFrom: { value: 1, unit: 'MONTH' },
    ageTo: { value: 12, unit: 'YEAR' },
    kind: 'PER_KG_PER_DOSE',
    doseLow: 10,
    doseHigh: 15,
    minIntervalHours: 4,
    dosesPerDayMax: 4,
    maxPerDay: 60,
  };

  async function setRules(drug: { id: string; version: number }, body: Record<string, unknown>) {
    const res = await http().patch(`/api/v1/drugs/${drug.id}`).set(authed(clinicAdminToken)).send({ version: drug.version, ...body });
    if (res.status === 200) drug.version = res.body.data.version;
    return res;
  }

  /** Bệnh nhân sinh `dob`, đã đo `weightGram` hôm nay; trả về lượt khám đang khám. */
  async function prepareEncounter(dob: string, weightGram: number | null) {
    hourCursor += 1;
    const appointmentRes = await http()
      .post('/api/v1/appointments')
      .set(authed(receptionistToken))
      .send({ doctorId: doctorUserId, fullName: 'Khách kiểm soát liều', phone: '0911222333', scheduledAt: new Date(Date.UTC(2026, 8, 5, hourCursor % 24, 0, 0)).toISOString(), source: 'phone' as const });
    const appointment = appointmentRes.body.data as { id: string; version: number };
    const patientRes = await http()
      .post('/api/v1/patients')
      .set(authed(receptionistToken))
      .send({ address: { street: '12 Trần Thái Tông' }, fullName: 'Bệnh nhân kiểm soát liều', dob, gender: 'male', phone: '0933555666', nationalId: '079' + Math.floor(100000000 + Math.random() * 899999999) });
    const patientId = (patientRes.body.data as { id: string }).id;
    const checkInRes = await http()
      .post('/api/v1/reception/check-in')
      .set(authed(receptionistToken))
      .send({
        appointmentId: appointment.id,
        patientId,
        version: appointment.version,
        doctorId: doctorUserId,
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
        receptionTypeCode: 'RT_NEW',
        examFormCode: 'EF_NORMAL',
      });
    const encounterId = checkInRes.body.data.id as string;
    await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
    await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 });
    await http().put(`/api/v1/encounters/${encounterId}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' as const }] });
    if (weightGram !== null) {
      await privileged.vitalSign.create({ data: { tenantId: fixture.tenantA.id, encounterId, weightGram, measuredAt: new Date(), createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    }
    return encounterId;
  }

  /** Lưu nháp kèm người đưa trẻ: bệnh nhân ở đây là trẻ dưới 72 tháng, thiếu thì không ký được (TT 26/2025). */
  const save = async (encounterId: string, items: Record<string, unknown>[]) => {
    const res = await http().put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorToken)).send({ items });
    if (res.status !== 200 || res.body.data.escortName) return res;
    return http().put(`/api/v1/encounters/${encounterId}/prescription/required-info`).set(authed(doctorToken)).send({ escortName: 'Lê Thị Hoa' });
  };
  const sign = (encounterId: string, version: number) => http().post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorToken)).send({ version });
  const setting = (body: Record<string, unknown>) => http().patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send(body);
  /** Mỗi buổi `ml` mL, cả 4 buổi (`times` buổi đầu), 3 ngày. */
  const ml = (drugId: string, amount: number, times = 1) => ({
    drugId,
    doseMode: 'SCHEDULED',
    doseMorning: amount,
    doseNoon: times >= 2 ? amount : 0,
    doseAfternoon: times >= 3 ? amount : 0,
    doseEvening: times >= 4 ? amount : 0,
    routeCode: 'U01',
    usageTiming: 'AFTER_MEAL',
    durationDays: 3,
  });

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

    fixture = await createTwoTenantFixture(privileged, 'Prescription dose control e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    tenantBAdminToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;
    const doctor = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorToken = doctor.token;
    doctorUserId = doctor.userId;

    unitMlCode = `DV-ML-${randomUUID().slice(0, 6)}`;
    await privileged.referenceCatalog.create({ data: { tenantId: fixture.tenantA.id, category: 'UNIT', code: unitMlCode, name: 'ml', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('lưu quy tắc theo thuốc', () => {
    it('lưu hàm lượng + quy tắc, đọc lại đúng đơn vị đời thường; công ty khác không thấy (404)', async () => {
      const drug = await createDrug('Siro cô lập');
      const res = await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule] });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ doseStrengthMg: 120, doseStrengthPer: 5 });
      expect(res.body.data.doseRules).toHaveLength(1);
      expect(res.body.data.doseRules[0]).toMatchObject({ label: 'Trẻ nhỏ', kind: 'PER_KG_PER_DOSE', doseLow: 10, doseHigh: 15, maxPerDay: 60, ageFrom: { value: 1, unit: 'MONTH' }, ageTo: { value: 12, unit: 'YEAR' } });

      const other = await http().get(`/api/v1/drugs/${drug.id}`).set(authed(tenantBAdminToken));
      expect(other.status).toBe(404);
      const otherPatch = await http().patch(`/api/v1/drugs/${drug.id}`).set(authed(tenantBAdminToken)).send({ version: drug.version, doseRules: [] });
      expect(otherPatch.status).toBe(404);
      const still = await http().get(`/api/v1/drugs/${drug.id}`).set(authed(clinicAdminToken));
      expect(still.body.data.doseRules).toHaveLength(1);
    });

    it('hai dòng chồng khoảng tuổi → 422 nêu đúng hai dòng; sửa lại thì lưu được', async () => {
      const drug = await createDrug('Siro chồng khoảng');
      const adult = { label: 'Người lớn', ageFrom: { value: 12, unit: 'YEAR' }, ageTo: null, kind: 'FIXED_PER_DOSE', doseLow: 500, doseHigh: 1000 };
      const overlapped = await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule, { ...adult, ageFrom: { value: 10, unit: 'YEAR' } }] });
      expect(overlapped.status).toBe(422);
      expect(overlapped.body.error.code).toBe('DRUG_DOSE_RULE_INVALID');
      expect(overlapped.body.error.message).toContain('Trẻ nhỏ');
      expect(overlapped.body.error.message).toContain('Người lớn');
      const fixed = await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule, adult] });
      expect(fixed.status).toBe(200);
      expect(fixed.body.data.doseRules).toHaveLength(2);
    });

    it('quy tắc theo mg mà chưa khai hàm lượng → 422; "Không dùng" không cần hàm lượng; "Không dùng" kèm liều bị dọn sạch', async () => {
      const drug = await createDrug('Siro thiếu hàm lượng');
      const missing = await setRules(drug, { doseRules: [perKgRule] });
      expect(missing.status).toBe(422);
      expect(missing.body.error.code).toBe('DRUG_DOSE_RULE_INVALID');
      const contra = await setRules(drug, { doseRules: [{ label: 'Sơ sinh', ageTo: { value: 1, unit: 'MONTH' }, kind: 'CONTRAINDICATED', doseLow: 5, doseHigh: 9 }] });
      expect(contra.status).toBe(200);
      expect(contra.body.data.doseRules[0]).toMatchObject({ kind: 'CONTRAINDICATED', doseLow: null, doseHigh: null });
    });

    it('bước liều: lưu 0,1 / 0,5, mặc định 0,25; giá trị khác bị từ chối (400)', async () => {
      const drug = await createDrug('Siro bước liều');
      expect((await setRules(drug, {})).body.data.doseStep).toBe(0.25);
      expect((await setRules(drug, { doseStep: 0.1 })).body.data.doseStep).toBe(0.1);
      expect((await setRules(drug, { doseStep: 0.5 })).body.data.doseStep).toBe(0.5);
      expect((await setRules(drug, { doseStep: 0.3 })).status).toBe(400);
    });

    it('dữ liệu sai (liều thấp > liều cao, tuổi từ ≥ đến, "Không dùng" không có tuổi) → 400', async () => {
      const drug = await createDrug('Siro dữ liệu sai');
      for (const bad of [
        { ...perKgRule, doseLow: 20, doseHigh: 10 },
        { ...perKgRule, ageFrom: { value: 12, unit: 'YEAR' }, ageTo: { value: 5, unit: 'YEAR' } },
        { kind: 'CONTRAINDICATED' },
        { ...perKgRule, doseLow: null },
      ]) {
        const res = await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [bad] });
        expect(res.status, JSON.stringify(bad)).toBe(400);
      }
    });
  });

  describe('lưới liều 1/20 và bước liều 0,1 mL (#335)', () => {
    const scheduled = (drugId: string, dose: number, days = 5) => ({ drugId, doseMode: 'SCHEDULED', doseMorning: dose, doseNoon: dose, doseAfternoon: 0, doseEvening: dose, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: days });

    it('thuốc bước 0,1 nhận 4,5 và 4,1; tổng 4,5 × 3 lần × 5 ngày = 67,5 mL → 2 chai 60 mL', async () => {
      const drug = await createDrug('Siro bước 0,1');
      expect((await setRules(drug, { doseStep: 0.1 })).status).toBe(200);
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      const res = await save(encounterId, [scheduled(drug.id, 4.5)]);
      expect(res.status).toBe(200);
      expect(res.body.data.items[0]).toMatchObject({ doseMorning: 4.5, quantity: 2 });
      const res41 = await save(encounterId, [scheduled(drug.id, 4.1)]);
      expect(res41.status).toBe(200);
      expect(res41.body.data.items[0].doseMorning).toBe(4.1);
      // "Khi cần": liều mỗi lần cũng theo bước 0,1 (thuốc cấu hình kiểu kê "Khi cần").
      const prn = await createDrug('Siro khi cần bước 0,1');
      expect((await setRules(prn, { doseStep: 0.1, doseMode: 'AS_NEEDED' })).status).toBe(200);
      const asNeeded = await save(encounterId, [{ drugId: prn.id, doseMode: 'AS_NEEDED', routeCode: 'U01', singleDose: 2.3, quantity: 1 }]);
      expect(asNeeded.status, JSON.stringify(asNeeded.body)).toBe(200);
    });

    it('thuốc bước ¼ (mặc định) từ chối 4,1 (400 tiếng Việt) nhưng vẫn nhận ¼; liều lệch lưới 1/20 bị schema chặn (400)', async () => {
      const drug = await createDrug('Siro bước ¼');
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      const bad = await save(encounterId, [scheduled(drug.id, 4.1)]);
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body)).toContain('bước liều');
      const quarter = await save(encounterId, [scheduled(drug.id, 4.25)]);
      expect(quarter.status).toBe(200);
      const offGrid = await save(encounterId, [scheduled(drug.id, 4.33)]);
      expect(offGrid.status).toBe(400);
    });

    it('thuốc bước 0,1 vẫn nhận liều ¼ (đơn cũ nạp lại không bị chặn)', async () => {
      const drug = await createDrug('Siro bước 0,1 nhận ¼');
      await setRules(drug, { doseStep: 0.1 });
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      expect((await save(encounterId, [scheduled(drug.id, 4.25)])).status).toBe(200);
    });

    it('đơn thuốc mẫu: thuốc bước 0,1 lưu được 4,1; thuốc bước ¼ bị từ chối 4,1', async () => {
      const fine = await createDrug('Siro mẫu bước 0,1');
      await setRules(fine, { doseStep: 0.1 });
      const coarse = await createDrug('Siro mẫu bước ¼');
      const post = (drugId: string) =>
        http().post('/api/v1/prescription-templates').set(authed(clinicAdminToken)).send({ name: `Mẫu ${randomUUID().slice(0, 6)}`, items: [{ drugId, doseMorning: 4.1, doseNoon: 0, doseAfternoon: 0, doseEvening: 4.1, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 3 }] });
      expect((await post(fine.id)).status).toBe(200);
      const refused = await post(coarse.id);
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.body)).toContain('bước liều');
    });

    it('liều mẫu của thuốc: bước 0,1 nhận 4,1; bước ¼ từ chối; đổi bước về ¼ khi còn liều mẫu 4,1 thì lưu lại liều mẫu bị từ chối', async () => {
      const drug = await createDrug('Siro liều mẫu');
      const preset = (dose: number) => ({ name: 'Trẻ nhỏ', doseMorning: dose, doseNoon: 0, doseAfternoon: 0, doseEvening: dose });
      const refused = await setRules(drug, { dosePresets: [preset(4.1)] });
      expect(refused.status).toBe(400);
      expect((await setRules(drug, { doseStep: 0.1, dosePresets: [preset(4.1)] })).status).toBe(200);
      expect((await setRules(drug, { doseStep: 0.25, dosePresets: [preset(4.1)] })).status).toBe(400);
    });

    it('CHECK của DB nhận 1/20 và chặn lệch lưới (kể cả khi bỏ qua API)', async () => {
      const drug = await createDrug('Siro CHECK');
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      expect((await save(encounterId, [scheduled(drug.id, 4.5)])).status).toBe(200);
      const prescriptionId = (await privileged.prescription.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, encounterId } })).id as string;
      const row = { tenantId: fixture.tenantA.id, prescriptionId, drugId: drug.id, doseMorning: 0.1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1, quantity: 1, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
      await expect(privileged.prescriptionItem.create({ data: { ...row, doseMorning: 0.33 } as never })).rejects.toThrow();
      await expect(privileged.prescriptionItem.create({ data: { ...row, doseMorning: 0.1 } as never })).resolves.toMatchObject({ prescriptionId });
    });

    it('công ty khác không kê được thuốc của công ty này (cô lập tenant)', async () => {
      const drug = await createDrug('Siro cô lập bước');
      await setRules(drug, { doseStep: 0.1 });
      const res = await http().patch(`/api/v1/drugs/${drug.id}`).set(authed(tenantBAdminToken)).send({ version: drug.version, doseStep: 0.25 });
      expect(res.status).toBe(404);
      const still = await http().get(`/api/v1/drugs/${drug.id}`).set(authed(clinicAdminToken));
      expect(still.body.data.doseStep).toBe(0.1);
    });
  });

  describe('cảnh báo trên đơn nháp', () => {
    it('bé 20 kg: 10 mL/lần = 240 mg = 12 mg/kg → trong quy tắc, có dòng xác nhận + gợi ý; 20 mL/lần → cảnh báo lệch liều', async () => {
      const drug = await createDrug('Siro theo cân');
      await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule] });
      const encounterId = await prepareEncounter('2023-01-01', 20_000);

      const ok = await save(encounterId, [ml(drug.id, 10, 2)]);
      expect(ok.status).toBe(200);
      expect(ok.body.data.doseCheck.findings).toEqual([]);
      expect(ok.body.data.doseCheck.inRule).toHaveLength(1);
      expect(ok.body.data.doseCheck.suggestions).toHaveLength(1);
      expect(ok.body.data.doseCheck.suggestions[0]).toMatchObject({ unit: 'ml' });
      expect(ok.body.data.doseCheck.weightNotice).toBeNull();

      const high = await save(encounterId, [ml(drug.id, 20, 1)]);
      expect(high.body.data.doseCheck.findings.map((f: { code: string }) => f.code)).toContain('ABOVE_RULE_DOSE');
      expect(high.body.data.doseCheck.findings[0].itemId).toBe(high.body.data.items[0].id);

      // Cùng dữ liệu đọc lại qua màn khám (không chỉ phản hồi lưu).
      const detail = await http().get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorToken));
      expect(detail.body.data.prescription.doseCheck.findings.length).toBeGreaterThan(0);
    });

    it('chưa có cân nặng → nhắc "chưa có cân nặng", không kiểm mg/kg; công tắc tắt → doseCheck = null', async () => {
      const drug = await createDrug('Siro chưa cân');
      await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule] });
      const encounterId = await prepareEncounter('2023-01-01', null);
      const res = await save(encounterId, [ml(drug.id, 20, 1)]);
      expect(res.body.data.doseCheck.weightNotice).toMatchObject({ code: 'WEIGHT_MISSING' });
      expect(res.body.data.doseCheck.findings).toEqual([]);

      expect((await setting({ prescriptionDoseControlEnabled: false })).status).toBe(200);
      const off = await save(encounterId, [ml(drug.id, 20, 1)]);
      expect(off.body.data.doseCheck).toBeNull();
      expect((await setting({ prescriptionDoseControlEnabled: true })).status).toBe(200);
    });

    it('thuốc không có quy tắc → không bị kiểm (doseCheck = null)', async () => {
      const drug = await createDrug('Thuốc không quy tắc');
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      const res = await save(encounterId, [ml(drug.id, 20, 4)]);
      expect(res.body.data.doseCheck).toBeNull();
    });
  });

  describe('chặn ký và "Bỏ qua cảnh báo này"', () => {
    it('mặc định chỉ cảnh báo: vượt trần ngày vẫn ký được; nhật ký ký đơn ghi cảnh báo liều', async () => {
      const drug = await createDrug('Siro vượt trần mặc định');
      await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule] });
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      // 4 lần × 10 mL = 960 mg/ngày = 48 mg/kg — chưa vượt; 4 lần × 12,5 mL = 1.200 mg = 60 mg/kg — sát trần; 4 lần × 15 mL = 72 mg/kg vượt.
      const res = await save(encounterId, [ml(drug.id, 15, 4)]);
      const codes = res.body.data.doseCheck.findings.map((f: { code: string }) => f.code);
      expect(codes).toContain('OVER_MAX_PER_DAY');
      expect(res.body.data.doseCheck.blockEnabled).toBe(false);
      const signed = await sign(encounterId, res.body.data.version);
      expect(signed.status).toBe(200);
      expect(signed.body.data.doseCheck).toBeNull();
      const audit = await privileged.auditLog.findFirst({ where: { tenantId: fixture.tenantA.id, entityId: encounterId, action: 'prescription.signed_with_warnings' } });
      expect(JSON.stringify(audit?.afterJson)).toContain('dose:OVER_MAX_PER_DAY');
    });

    it('bật "Chặn ký": vượt trần ngày → 422 PRESCRIPTION_DOSE_VIOLATION, không bỏ qua được; hạ liều thì ký được; lệch khoảng liều chỉ cảnh báo', async () => {
      const drug = await createDrug('Siro chặn ký');
      await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule] });
      expect((await setting({ prescriptionDoseBlockEnabled: true })).status).toBe(200);
      try {
        const encounterId = await prepareEncounter('2023-01-01', 20_000);
        const bad = await save(encounterId, [ml(drug.id, 15, 4)]);
        expect(bad.body.data.doseCheck.blockEnabled).toBe(true);
        const blockable = bad.body.data.doseCheck.findings.find((f: { severity: string }) => f.severity === 'blockable');
        expect(blockable).toBeDefined();

        const refused = await sign(encounterId, bad.body.data.version);
        expect(refused.status).toBe(422);
        expect(refused.body.error.code).toBe('PRESCRIPTION_DOSE_VIOLATION');

        const ack = await http()
          .post(`/api/v1/encounters/${encounterId}/prescription/warnings/acknowledge`)
          .set(authed(doctorToken))
          .send({ key: blockable.key, acknowledged: true, version: bad.body.data.version });
        expect(ack.status).toBe(422);

        // Hạ liều 4 × 10 mL (48 mg/kg/ngày) → hết vi phạm chặn được → ký được.
        const fixed = await save(encounterId, [ml(drug.id, 10, 4)]);
        expect(fixed.body.data.doseCheck.findings.filter((f: { severity: string }) => f.severity === 'blockable')).toEqual([]);
        expect((await sign(encounterId, fixed.body.data.version)).status).toBe(200);

        // Liều mỗi lần cao hơn khoảng quy tắc nhưng không vượt trần: chỉ cảnh báo → ký được dù đang bật chặn.
        const encounter2 = await prepareEncounter('2023-01-01', 20_000);
        const soft = await save(encounter2, [ml(drug.id, 17.5, 1)]);
        expect(soft.body.data.doseCheck.findings.map((f: { code: string }) => f.code)).toContain('ABOVE_RULE_DOSE');
        expect((await sign(encounter2, soft.body.data.version)).status).toBe(200);
      } finally {
        await setting({ prescriptionDoseBlockEnabled: false });
      }
    });

    it('tắt chế độ chặn: bỏ qua cảnh báo liều được, ghi dấu vết, bật lại được; khoá lạ bị từ chối', async () => {
      const drug = await createDrug('Siro bỏ qua cảnh báo');
      await setRules(drug, { doseStrengthMg: 120, doseStrengthPer: 5, doseRules: [perKgRule] });
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      const res = await save(encounterId, [ml(drug.id, 15, 4)]);
      const finding = res.body.data.doseCheck.findings.find((f: { severity: string }) => f.severity === 'blockable');
      const url = `/api/v1/encounters/${encounterId}/prescription/warnings/acknowledge`;
      const ack = await http().post(url).set(authed(doctorToken)).send({ key: finding.key, acknowledged: true, reason: 'Đã cân nhắc', version: res.body.data.version });
      expect(ack.status).toBe(200);
      const acked = ack.body.data.doseCheck.findings.find((f: { key: string }) => f.key === finding.key);
      expect(acked.acknowledged).toMatchObject({ reason: 'Đã cân nhắc' });
      const restore = await http().post(url).set(authed(doctorToken)).send({ key: finding.key, acknowledged: false, version: ack.body.data.version });
      expect(restore.status).toBe(200);
      expect(restore.body.data.doseCheck.findings.find((f: { key: string }) => f.key === finding.key).acknowledged).toBeNull();
      const unknown = await http().post(url).set(authed(doctorToken)).send({ key: 'dose:OVER_MAX_PER_DAY:khong-co:khong-co', acknowledged: true, version: restore.body.data.version });
      expect(unknown.status).toBe(422);
    });

    it('chống chỉ định theo tuổi: chặn ký khi bật chế độ chặn; đính chính cũng bị chặn', async () => {
      const drug = await createDrug('Thuốc không dùng dưới 12 tuổi', false);
      await setRules(drug, { doseRules: [{ label: 'Trẻ em', ageTo: { value: 12, unit: 'YEAR' }, kind: 'CONTRAINDICATED' }] });
      const encounterId = await prepareEncounter('2023-01-01', 20_000);
      const draft = await save(encounterId, [{ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 3 }]);
      expect(draft.body.data.doseCheck.findings[0]).toMatchObject({ code: 'CONTRAINDICATED_AGE', severity: 'blockable' });
      // Mặc định chỉ cảnh báo → ký được; sau đó bật chặn thì đính chính chính thuốc đó bị chặn.
      const signed = await sign(encounterId, draft.body.data.version);
      expect(signed.status).toBe(200);
      expect((await setting({ prescriptionDoseBlockEnabled: true })).status).toBe(200);
      try {
        const amend = await http()
          .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
          .set(authed(doctorToken))
          .send({ items: [{ drugId: drug.id, doseMode: 'SCHEDULED', doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 5 }], amendmentReason: 'Đổi số ngày', version: signed.body.data.version });
        expect(amend.status).toBe(422);
        expect(amend.body.error.code).toBe('PRESCRIPTION_DOSE_VIOLATION');
      } finally {
        await setting({ prescriptionDoseBlockEnabled: false });
      }
    });
  });
});
