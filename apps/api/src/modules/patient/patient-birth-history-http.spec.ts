import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedSystemReferenceDataForTenant } from '../../infrastructure/persistence/seed-reference-catalog';

/**
 * HTTP e2e — Tiền sử sinh + vòng đầu (gói Nhi khoa N1, docs/DECISIONS.md #330): quyền riêng `patient_birth_history`, ghi chỉ ở chi nhánh loại Nhi,
 * chi nhánh khác loại chỉ ĐỌC dữ liệu đã có (dữ liệu theo bệnh nhân = chung cả công ty), khoá lạc quan, nhật ký không ghi giá trị,
 * cô lập công ty khác, gộp hồ sơ, và vòng đầu trong sinh hiệu lúc Tiếp nhận.
 */
describe('HTTP e2e — tiền sử sinh và vòng đầu (gói Nhi N1)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let branchPediatric: string;
  let branchGeneral: string;
  let receptionistToken: string;
  let doctorToken: string;
  let nurseToken: string;
  let adminToken: string;
  let generalBranchAdminToken: string;
  let tenantBAdminToken: string;
  let doctorId: string;

  const BIRTH = { gestationalAgeWeeks: 39, deliveryMethod: 'NORMAL', birthWeightGram: 3200, birthLengthMm: 500, birthHeadCircumferenceMm: 340, apgar1: 8, apgar5: 9, note: 'Vàng da sơ sinh' };

  function randomNationalId(): string {
    return '079' + Math.floor(100000000 + Math.random() * 899999999).toString();
  }

  async function createPatient(token: string) {
    const res = await http()
      .post('/api/v1/patients')
      .set(authed(token))
      .send({ fullName: 'Bé tiền sử sinh', dob: '2026-03-26', gender: 'male', phone: '0933444555', nationalId: randomNationalId() });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as { id: string };
  }

  const url = (patientId: string) => `/api/v1/patients/${patientId}/birth-history`;
  const get = (token: string, patientId: string) => http().get(url(patientId)).set(authed(token));
  const put = (token: string, patientId: string, body: Record<string, unknown>) => http().put(url(patientId)).set(authed(token)).send(body);

  function register(token: string, patientId: string, vital: Record<string, unknown>) {
    return http()
      .post('/api/v1/reception/direct')
      .set(authed(token))
      .send({
        patientId,
        doctorId,
        checkedInAt: new Date().toISOString(),
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
        receptionTypeCode: 'RT_NEW',
        examFormCode: 'EF_NORMAL',
        ...vital,
      });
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

    fixture = await createTwoTenantFixture(privileged, 'Birth history e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    // 3 mục "Cách sinh" mặc định (NORMAL/CESAREAN/ASSISTED) — danh mục quản lý được, nạp như lúc tạo công ty/db:seed.
    await seedSystemReferenceDataForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedSystemReferenceDataForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    branchPediatric = (await privileged.branch.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, isDefault: true }, select: { id: true } })).id;
    await privileged.branch.update({ where: { id: branchPediatric }, data: { enabledSpecialties: ['pediatric'] } });
    branchGeneral = (
      await privileged.branch.create({
        data: { tenantId: fixture.tenantA.id, code: 'CN00002', name: 'Chi nhánh Đa khoa', isDefault: false, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
      })
    ).id;

    const receptionist = await h.createUser(fixture.tenantA.id, { name: 'receptionist' }, 'bh-recep', [branchPediatric]);
    const doctor = await h.createUser(fixture.tenantA.id, { name: 'doctor' }, 'bh-doctor', [branchPediatric]);
    const nurse = await h.createUser(fixture.tenantA.id, { name: 'nurse' }, 'bh-nurse', [branchPediatric]);
    const admin = await h.createUser(fixture.tenantA.id, { name: 'clinic_admin' }, 'bh-admin', [branchPediatric]);
    const generalAdmin = await h.createUser(fixture.tenantA.id, { name: 'clinic_admin' }, 'bh-adminG', [branchGeneral]);
    const tenantBAdmin = await h.createUser(fixture.tenantB.id, { name: 'clinic_admin' }, 'bh-adminTB', []);
    doctorId = doctor.id;
    receptionistToken = await h.login(fixture.tenantA.id, receptionist.username);
    doctorToken = await h.login(fixture.tenantA.id, doctor.username);
    nurseToken = await h.login(fixture.tenantA.id, nurse.username);
    adminToken = await h.login(fixture.tenantA.id, admin.username);
    generalBranchAdminToken = await h.login(fixture.tenantA.id, generalAdmin.username);
    tenantBAdminToken = await h.login(fixture.tenantB.id, tenantBAdmin.username);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('đọc và ghi ở chi nhánh Nhi', () => {
    it('chưa có dữ liệu → item null, chi nhánh Nhi cho phép ghi', async () => {
      const patient = await createPatient(receptionistToken);
      const res = await get(receptionistToken, patient.id);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual({ item: null, branchAllowsWrite: true });
    });

    it('lễ tân ghi trước (không version) → tạo mới; bác sĩ thấy và sửa với version → version tăng, xoá trường bằng null', async () => {
      const patient = await createPatient(receptionistToken);
      const created = await put(receptionistToken, patient.id, BIRTH);
      expect(created.status, JSON.stringify(created.body)).toBe(200);
      expect(created.body.data.item).toMatchObject({ ...BIRTH, deliveryMethodName: 'Sinh thường', patientId: patient.id, version: 1 });

      const seen = await get(doctorToken, patient.id);
      expect(seen.body.data.item).toMatchObject({ gestationalAgeWeeks: 39, deliveryMethod: 'NORMAL' });

      const updated = await put(doctorToken, patient.id, { version: 1, apgar5: 10, note: null });
      expect(updated.status, JSON.stringify(updated.body)).toBe(200);
      expect(updated.body.data.item).toMatchObject({ apgar5: 10, apgar1: 8, note: null, birthWeightGram: 3200, version: 2 });
    });

    it('khoá lạc quan: sai version hoặc thiếu version khi đã có dòng → 409 CONCURRENT_MODIFICATION', async () => {
      const patient = await createPatient(receptionistToken);
      await put(receptionistToken, patient.id, BIRTH);
      const stale = await put(doctorToken, patient.id, { version: 7, apgar1: 5 });
      expect(stale.status).toBe(409);
      expect(stale.body.error.code).toBe('CONCURRENT_MODIFICATION');
      const missing = await put(doctorToken, patient.id, { apgar1: 5 });
      expect(missing.status).toBe(409);
      expect(missing.body.error.code).toBe('CONCURRENT_MODIFICATION');
      const row = await privileged.patientBirthHistory.findFirstOrThrow({ where: { patientId: patient.id } });
      expect(row.apgar1).toBe(8);
    });

    it('giá trị ngoài khoảng hoặc toàn rỗng → 400, không tạo dòng', async () => {
      const patient = await createPatient(receptionistToken);
      expect((await put(receptionistToken, patient.id, { apgar1: 11 })).status).toBe(400);
      expect((await put(receptionistToken, patient.id, { gestationalAgeWeeks: 10 })).status).toBe(400);
      expect((await put(receptionistToken, patient.id, { deliveryMethod: '' })).status).toBe(400);
      const empty = await put(receptionistToken, patient.id, { note: '   ' });
      expect(empty.status).toBe(400);
      expect(await privileged.patientBirthHistory.count({ where: { patientId: patient.id } })).toBe(0);
    });

    it('nhật ký chỉ ghi tên trường đổi và id bệnh nhân, KHÔNG ghi giá trị', async () => {
      const patient = await createPatient(receptionistToken);
      const created = await put(receptionistToken, patient.id, BIRTH);
      await put(receptionistToken, patient.id, { version: 1, note: 'Ghi chú bí mật' });
      const rows = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityId: created.body.data.item.id, entityType: 'patient_birth_history' } });
      expect(rows.map((r) => r.action).sort()).toEqual(['patient_birth_history.created', 'patient_birth_history.updated']);
      const text = rows.map((r) => JSON.stringify(r.afterJson ?? {}) + JSON.stringify(r.beforeJson ?? {})).join('');
      expect(text).toContain('changedFields');
      expect(text).not.toContain('Ghi chú bí mật');
      expect(text).not.toContain('Vàng da');
    });
  });

  describe('danh mục "Cách sinh" quản lý được', () => {
    it('3 mục mặc định có sẵn; mục phòng khám thêm (mã tự sinh) dùng được, đổi tên thì hiển thị tên mới, ẩn rồi vẫn đọc được dữ liệu cũ; mã lạ bị từ chối', async () => {
      const list = await http().get('/api/v1/reference-catalog/BIRTH_DELIVERY_METHOD').set(authed(adminToken));
      expect(list.status, JSON.stringify(list.body)).toBe(200);
      expect(list.body.data.items.map((i: { code: string }) => i.code)).toEqual(expect.arrayContaining(['NORMAL', 'CESAREAN', 'ASSISTED']));

      const added = await http().post('/api/v1/reference-catalog').set(authed(adminToken)).send({ category: 'BIRTH_DELIVERY_METHOD', name: 'Sinh thụ tinh ống nghiệm', sortOrder: 9 });
      expect(added.status, JSON.stringify(added.body)).toBe(200);
      const custom = added.body.data as { id: string; code: string; version: number };
      expect(custom.code).toMatch(/^CB\d{5}$/);

      const patient = await createPatient(receptionistToken);
      const saved = await put(receptionistToken, patient.id, { deliveryMethod: custom.code });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      expect(saved.body.data.item).toMatchObject({ deliveryMethod: custom.code, deliveryMethodName: 'Sinh thụ tinh ống nghiệm' });

      const renamed = await http().patch(`/api/v1/reference-catalog/${custom.id}`).set(authed(adminToken)).send({ name: 'Sinh IVF', version: custom.version });
      expect(renamed.status, JSON.stringify(renamed.body)).toBe(200);
      expect((await get(doctorToken, patient.id)).body.data.item.deliveryMethodName).toBe('Sinh IVF');

      const hidden = await http().delete(`/api/v1/reference-catalog/${custom.id}?version=${renamed.body.data.version}`).set(authed(adminToken));
      expect(hidden.status, JSON.stringify(hidden.body)).toBe(200);
      expect((await get(doctorToken, patient.id)).body.data.item).toMatchObject({ deliveryMethod: custom.code, deliveryMethodName: 'Sinh IVF' });

      const unknown = await put(receptionistToken, (await createPatient(receptionistToken)).id, { deliveryMethod: 'KHONG_CO' });
      expect(unknown.status).toBe(400);
    });
  });

  describe('quyền', () => {
    it('y tá không có quyền riêng → 403 cả xem lẫn ghi; clinic_admin có đủ', async () => {
      const patient = await createPatient(receptionistToken);
      expect((await get(nurseToken, patient.id)).status).toBe(403);
      expect((await put(nurseToken, patient.id, BIRTH)).status).toBe(403);
      expect((await put(adminToken, patient.id, BIRTH)).status).toBe(200);
      expect((await http().get(url(patient.id))).status).toBe(401);
    });
  });

  describe('chi nhánh khác loại và công ty khác', () => {
    it('chi nhánh Đa khoa cùng công ty: ĐỌC được dữ liệu đã có (chung cả công ty) nhưng ghi → 409 SPECIALTY_NOT_ENABLED', async () => {
      const patient = await createPatient(receptionistToken);
      await put(receptionistToken, patient.id, BIRTH);

      const read = await get(generalBranchAdminToken, patient.id);
      expect(read.status).toBe(200);
      expect(read.body.data.item).toMatchObject({ gestationalAgeWeeks: 39 });
      expect(read.body.data.branchAllowsWrite).toBe(false);

      const write = await put(generalBranchAdminToken, patient.id, { version: 1, apgar1: 3 });
      expect(write.status).toBe(409);
      expect(write.body.error.code).toBe('SPECIALTY_NOT_ENABLED');

      const fresh = await createPatient(receptionistToken);
      const create = await put(generalBranchAdminToken, fresh.id, BIRTH);
      expect(create.status).toBe(409);
      expect(create.body.error.code).toBe('SPECIALTY_NOT_ENABLED');
      expect(await privileged.patientBirthHistory.count({ where: { patientId: fresh.id } })).toBe(0);
    });

    it('công ty khác không thấy, không ghi được bệnh nhân của công ty này (404) và không đếm được dòng nào', async () => {
      const patient = await createPatient(receptionistToken);
      await put(receptionistToken, patient.id, BIRTH);
      expect((await get(tenantBAdminToken, patient.id)).status).toBe(404);
      expect((await put(tenantBAdminToken, patient.id, { version: 1, apgar1: 1 })).status).toBe(404);
      expect((await get(tenantBAdminToken, randomUUID())).status).toBe(404);
      const row = await privileged.patientBirthHistory.findFirstOrThrow({ where: { patientId: patient.id } });
      expect(row.apgar1).toBe(8);
    });
  });

  describe('gộp hồ sơ', () => {
    it('đích chưa có → chuyển tiền sử sinh sang đích; đích đã có → giữ của đích, bản nguồn nằm nguyên ở hồ sơ nguồn', async () => {
      const source = await createPatient(receptionistToken);
      const target = await createPatient(receptionistToken);
      await put(receptionistToken, source.id, BIRTH);
      const first = await http().post('/api/v1/patients/merge').set(authed(adminToken)).send({ sourceId: source.id, targetId: target.id });
      expect(first.status, JSON.stringify(first.body)).toBe(200);
      expect((await get(adminToken, target.id)).body.data.item).toMatchObject({ gestationalAgeWeeks: 39 });

      const source2 = await createPatient(receptionistToken);
      const target2 = await createPatient(receptionistToken);
      await put(receptionistToken, source2.id, BIRTH);
      await put(receptionistToken, target2.id, { gestationalAgeWeeks: 41 });
      const second = await http().post('/api/v1/patients/merge').set(authed(adminToken)).send({ sourceId: source2.id, targetId: target2.id });
      expect(second.status, JSON.stringify(second.body)).toBe(200);
      expect((await get(adminToken, target2.id)).body.data.item).toMatchObject({ gestationalAgeWeeks: 41, apgar1: null });
      expect(await privileged.patientBirthHistory.count({ where: { patientId: source2.id, deletedAt: null } })).toBe(1);
    });
  });

  describe('vòng đầu trong sinh hiệu lúc Tiếp nhận', () => {
    it('chi nhánh Nhi: lưu và trả lại vòng đầu; ngoài khoảng → 400', async () => {
      const patient = await createPatient(receptionistToken);
      const bad = await register(receptionistToken, patient.id, { headCircumferenceMm: 900 });
      expect(bad.status).toBe(400);

      const res = await register(receptionistToken, patient.id, { weightGram: 8450, headCircumferenceMm: 452 });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const vital = await privileged.vitalSign.findFirstOrThrow({ where: { encounterId: res.body.data.id } });
      expect(vital.headCircumferenceMm).toBe(452);
      expect(vital.weightGram).toBe(8450);
    });

    it('lượt khám Đa khoa: gửi vòng đầu → 409 SPECIALTY_NOT_ENABLED và không tạo lượt khám', async () => {
      const patient = await createPatient(receptionistToken);
      await privileged.branch.update({ where: { id: branchPediatric }, data: { enabledSpecialties: ['general'] } });
      try {
        const res = await register(receptionistToken, patient.id, { headCircumferenceMm: 452 });
        expect(res.status).toBe(409);
        expect(res.body.error.code).toBe('SPECIALTY_NOT_ENABLED');
        expect(await privileged.encounter.count({ where: { patientId: patient.id } })).toBe(0);
      } finally {
        await privileged.branch.update({ where: { id: branchPediatric }, data: { enabledSpecialties: ['pediatric'] } });
      }
    });
  });
});
