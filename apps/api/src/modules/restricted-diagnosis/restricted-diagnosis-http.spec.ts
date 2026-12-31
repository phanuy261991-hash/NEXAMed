import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { PDF_RENDERER_PORT, type PdfRendererPort } from '@nexamed/core';
import { RESTRICTED_INFO_NOTICE } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';

/**
 * HTTP e2e — che mã bệnh nhạy cảm (docs/DECISIONS.md #373): mọi nơi trả tên bệnh kèm tên người, người có quyền và mở khẩn vẫn thấy, giấy của người bệnh in đủ,
 * không mất mã khi người không thấy bấm Lưu, lọc theo mã không làm lộ, mã phòng khám tự thêm, cô lập công ty khác và chi nhánh khác.
 */
describe('HTTP e2e — che mã bệnh nhạy cảm', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  const day = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);

  let tenantA: string;
  let branchA: string;
  let branchB: string;
  let departmentId: string;
  let doctorId: string;
  let adminId: string;
  const token = { admin: '', doctor: '', otherDoctor: '', nurse: '', reception: '', adminB: '', tenantB: '' };

  const get = (t: string, url: string) => http().get(`/api/v1/${url}`).set(authed(t));
  const send = (method: 'post' | 'put' | 'patch' | 'delete', t: string, url: string, body?: object) => http()[method](`/api/v1/${url}`).set(authed(t)).send(body);
  const ok = (res: { status: number; body: { data: never } }) => {
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    return res.body.data as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  };

  async function createPatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    return (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-RD-${n}`, fullName: `Người bệnh thử ${n}`, dob: new Date('1990-04-12'), gender: 'female', phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...by } })).id;
  }
  /** Lượt khám đã hoàn tất, chẩn đoán đã ký. */
  async function visit(patientId: string, primary: string, secondary: string[] = [], branchId = branchA, status: 'COMPLETED' | 'IN_CONSULTATION' = 'COMPLETED'): Promise<string> {
    const signed = status === 'COMPLETED' ? { signedAt: new Date(), signedBy: doctorId } : {};
    const e = await privileged.encounter.create({
      data: { tenantId: tenantA, branchId, patientId, doctorId, departmentId, encounterNo: `LK-RD-${randomUUID().slice(0, 10)}`, status, checkedInAt: new Date(), ...(status === 'COMPLETED' ? { completedAt: new Date() } : {}), insuranceSnapshot: { selfPay: true }, ...by },
    });
    for (const [i, icd10Code] of [primary, ...secondary].entries()) {
      await privileged.diagnosis.create({ data: { tenantId: tenantA, encounterId: e.id, icd10Code, type: i === 0 ? 'PRIMARY' : 'SECONDARY', note: i === 0 ? 'ghi chú kín' : null, ...signed, ...by } });
    }
    return e.id;
  }
  const breakGlass = (t: string, patientId: string) => send('post', t, 'break-glass', { entityType: 'restricted_info', entityId: patientId, reason: 'Cấp cứu', password: 'Test@12345' });
  async function withPermission(fn: () => Promise<void>, permission: readonly [string, string] = ['restricted_info', 'read']) {
    const roleId = await h.createRoleWithPermissions(tenantA, `restricted-${randomUUID().slice(0, 8)}`, [permission]);
    const link = await privileged.userRole.create({ data: { tenantId: tenantA, userId: adminId, roleId, ...by } });
    try {
      await fn();
    } finally {
      await privileged.userRole.delete({ where: { id: link.id } });
    }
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

    fixture = await createTwoTenantFixture(privileged, 'Restricted diagnosis e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [tenantA, fixture.tenantB.id]) await seedDefaultRolesForTenant(privileged, t, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantA);
    branchB = (await privileged.branch.create({ data: { tenantId: tenantA, code: 'CN00002', name: 'Chi nhánh hai', isDefault: false, ...by } })).id;
    departmentId = (await privileged.department.findFirstOrThrow({ where: { tenantId: tenantA } })).id;

    const user = async (tenantId: string, role: string, tag: string, branches: string[]) => {
      const u = await h.createUser(tenantId, { name: role }, tag, branches);
      return { id: u.id, token: await h.login(tenantId, u.username) };
    };
    const doctor = await user(tenantA, 'doctor', 'rd-doc', [branchA]);
    const admin = await user(tenantA, 'clinic_admin', 'rd-admin', [branchA]);
    doctorId = doctor.id;
    adminId = admin.id;
    token.doctor = doctor.token;
    token.admin = admin.token;
    token.otherDoctor = (await user(tenantA, 'doctor', 'rd-doc2', [branchA])).token;
    token.nurse = (await user(tenantA, 'nurse', 'rd-nurse', [branchA])).token;
    token.reception = (await user(tenantA, 'receptionist', 'rd-rec', [branchA])).token;
    token.adminB = (await user(tenantA, 'clinic_admin', 'rd-adminB', [branchB])).token;
    token.tenantB = (await user(fixture.tenantB.id, 'clinic_admin', 'rd-tb', [])).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('lượt khám và lịch sử khám', () => {
    it('người không có quyền thấy "Có thông tin hạn chế", chẩn đoán khác vẫn hiện; bác sĩ điều trị thấy đủ', async () => {
      const patientId = await createPatient();
      const id = await visit(patientId, 'B20.0', ['K29.7']);
      for (const t of [token.admin, token.nurse, token.adminB]) {
        const res = await get(t, `encounters/${id}/consultation`);
        const { diagnoses } = ok(res);
        expect(diagnoses).toMatchObject([{ icd10Code: '', icd10Name: RESTRICTED_INFO_NOTICE, note: null, type: 'PRIMARY' }, { icd10Code: 'K29.7' }]);
        expect(JSON.stringify(res.body)).not.toMatch(/B20|HIV|ghi chú kín/);
      }
      expect(ok(await get(token.doctor, `encounters/${id}/consultation`)).diagnoses).toMatchObject([{ icd10Code: 'B20.0', note: 'ghi chú kín' }, { icd10Code: 'K29.7' }]);

      const history = `encounters/by-patient/${patientId}/history`;
      for (const t of [token.admin, token.otherDoctor, token.nurse, token.adminB]) {
        const res = await get(t, history);
        expect(ok(res).items[0].clinical).toMatchObject({ primaryDiagnosisCode: null, primaryDiagnosisName: RESTRICTED_INFO_NOTICE, otherDiagnosisCount: 1 });
        expect(JSON.stringify(res.body)).not.toMatch(/B20|HIV/);
      }
      expect(ok(await get(token.doctor, history)).items[0].clinical.primaryDiagnosisCode).toBe('B20.0');
      expect((await get(token.tenantB, history)).status).toBe(404);
      expect((await get(token.tenantB, `encounters/${id}/consultation`)).status).toBe(404);
    });

    it('lượt khám cũ ở khung tiền sử của màn khám cũng che', async () => {
      const patientId = await createPatient();
      await visit(patientId, 'A53.9');
      const now = await visit(patientId, 'K29.7');
      expect(ok(await get(token.admin, `encounters/${now}/consultation`)).history[0].primaryDiagnosisName).toBe(RESTRICTED_INFO_NOTICE);
      expect(ok(await get(token.doctor, `encounters/${now}/consultation`)).history[0].primaryDiagnosisName).not.toBe(RESTRICTED_INFO_NOTICE);
    });

    it('có quyền restricted_info.read hoặc mở khẩn thì thấy; mở khẩn chỉ đúng người bệnh đó và có nhật ký', async () => {
      const [patientId, other] = [await createPatient(), await createPatient()];
      const [id, otherId] = [await visit(patientId, 'O04.9'), await visit(other, 'O04.9')];
      const codeOf = async (t: string, e: string) => ok(await get(t, `encounters/${e}/consultation`)).diagnoses[0].icd10Code;
      await withPermission(async () => expect(await codeOf(token.admin, id)).toBe('O04.9'));
      expect(await codeOf(token.admin, id)).toBe('');

      const logs = () => privileged.auditLog.count({ where: { tenantId: tenantA, entityType: 'restricted_info', entityId: patientId, action: 'break_glass.access' } });
      ok(await breakGlass(token.nurse, patientId));
      expect(await logs()).toBe(0);
      expect(await codeOf(token.nurse, id)).toBe('O04.9');
      expect(await logs()).toBe(1);
      expect(await codeOf(token.nurse, otherId)).toBe('');
      await privileged.breakGlassSession.updateMany({ where: { tenantId: tenantA, entityId: patientId }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect(await codeOf(token.nurse, id)).toBe('');
    });

    it('giấy của người bệnh lấy chẩn đoán đủ và ghi nhật ký; người xem được thì không ghi thêm', async () => {
      const id = await visit(await createPatient(), 'B24');
      const printed = () => privileged.auditLog.count({ where: { tenantId: tenantA, entityId: id, action: 'encounter.restricted_diagnosis_printed' } });
      const info = async (t: string, query = '?forPrint=true') => ok(await get(t, `encounters/${id}/prescription-print-info${query}`)).diagnoses;
      expect(await info(token.doctor)).toMatchObject([{ icd10Code: 'B24', type: 'PRIMARY' }]);
      expect(await info(token.admin, '')).toEqual([{ icd10Code: '', icd10Name: RESTRICTED_INFO_NOTICE, type: 'PRIMARY', note: null }]);
      expect(await info(token.admin), 'thiếu quyền in đơn thì vẫn che').toMatchObject([{ icd10Code: '' }]);
      expect(await printed()).toBe(0);
      await withPermission(async () => expect(await info(token.admin)).toMatchObject([{ icd10Code: 'B24' }]), ['prescription', 'print']);
      expect(await printed()).toBe(1);
      expect((await get(token.reception, `encounters/${id}/prescription-print-info`)).status).toBe(403);
      expect((await get(token.adminB, `encounters/${id}/prescription-print-info`)).status).toBe(404);
    });

    it('không thấy mã thì không lưu đè được chẩn đoán; mở khẩn rồi mới sửa được, nhật ký đính chính không ghi mã', async () => {
      const patientId = await createPatient();
      const id = await visit(patientId, 'B20.0', ['K29.7']);
      const roleId = await h.createRoleWithPermissions(tenantA, `dx-${randomUUID().slice(0, 8)}`, [['diagnosis', 'create'], ['diagnosis', 'sign'], ['encounter', 'read_clinical'], ['encounter', 'read']]);
      const editor = await h.createUser(tenantA, { id: roleId }, 'rd-editor', [branchA]);
      const t = await h.login(tenantA, editor.username);
      const body = { diagnoses: [{ icd10Code: 'K29.7', type: 'PRIMARY' }, { icd10Code: 'B20.0', type: 'SECONDARY' }], amendmentReason: 'Đổi thứ tự' };
      const denied = await send('post', t, `encounters/${id}/diagnoses/amend`, body);
      expect([denied.status, denied.body.error?.code]).toEqual([403, 'RESTRICTED_DIAGNOSIS_LOCKED']);
      expect(await privileged.diagnosis.count({ where: { encounterId: id, icd10Code: 'B20.0', deletedAt: null } })).toBe(1);

      const draft = await visit(patientId, 'B20.0', [], branchA, 'IN_CONSULTATION');
      expect((await send('put', t, `encounters/${draft}/diagnoses`, { diagnoses: [] })).body.error?.code).toBe('RESTRICTED_DIAGNOSIS_LOCKED');

      ok(await breakGlass(t, patientId));
      expect(ok(await send('post', t, `encounters/${id}/diagnoses/amend`, body)).items[0]).toMatchObject({ icd10Code: 'K29.7', type: 'PRIMARY' });
      const log = await privileged.auditLog.findFirstOrThrow({ where: { tenantId: tenantA, entityId: id, action: 'diagnosis.amended' } });
      expect(JSON.stringify([log.beforeJson, log.afterJson])).toContain('K29.7');
      expect(JSON.stringify([log.beforeJson, log.afterJson])).not.toMatch(/B20|ghi chú kín/);
    });
  });

  describe('danh sách, báo cáo, Excel', () => {
    it('Hẹn tái khám: danh sách và Excel', async () => {
      const patientId = await createPatient();
      const id = await visit(patientId, 'A51.0');
      await privileged.encounterTreatmentPlan.create({ data: { tenantId: tenantA, encounterId: id, directions: ['FOLLOW_UP'], followUpDate: new Date(day), signedAt: new Date(), signedBy: doctorId, ...by } });
      const nameFor = async (t: string) => ok(await get(t, 'follow-ups?tab=all&limit=50')).items.find((i: { encounterId: string }) => i.encounterId === id)?.diagnosisName;
      expect(await nameFor(token.admin)).toBe(RESTRICTED_INFO_NOTICE);
      expect(await nameFor(token.doctor)).toMatch(/[Gg]iang mai/);
      expect(await nameFor(token.adminB)).toBeUndefined();
      const text = await excelText(token.admin, 'follow-ups/export?tab=all');
      expect(text).toContain(RESTRICTED_INFO_NOTICE);
      expect(text).not.toMatch(/[Gg]iang mai/);
    });

    it('Sổ khám bệnh: che mã và tên; lọc theo mã bị che không ra lượt đó, có quyền thì ra', async () => {
      const [hidden, plain] = [await visit(await createPatient(), 'B21.0'), await visit(await createPatient(), 'J00')];
      const range = `from=${day}&to=${day}&limit=100`;
      const rows = async (q = '') => ok(await get(token.admin, `reports/operations/visit-book?${range}${q}`)) as { total: number; items: { encounterId: string; diagnosisCode: string | null; diagnosisName: string | null }[] };
      const byId = new Map((await rows()).items.map((i) => [i.encounterId, i]));
      expect(byId.get(hidden)).toMatchObject({ diagnosisCode: null, diagnosisName: RESTRICTED_INFO_NOTICE });
      expect(byId.get(plain)).toMatchObject({ diagnosisCode: 'J00' });
      expect(await rows('&icd10Code=B21')).toMatchObject({ total: 0, items: [] });
      expect((await rows('&icd10Code=J00')).total).toBe(1);
      await withPermission(async () => expect((await rows('&icd10Code=B21')).items).toMatchObject([{ encounterId: hidden, diagnosisCode: 'B21.0' }]));
      const text = await excelText(token.admin, `reports/operations/visit-book/export?from=${day}&to=${day}`);
      expect(text).toContain(RESTRICTED_INFO_NOTICE);
      expect(text).not.toMatch(/B21/);
    });

    it('Sổ chỉ định cận lâm sàng', async () => {
      const id = await visit(await createPatient(), 'A54.0');
      const order = await privileged.clinicalOrder.create({ data: { tenantId: tenantA, orderNo: `RD-${randomUUID().slice(0, 8)}`, encounterId: id, ...by } });
      await privileged.clinicalOrderItem.create({ data: { tenantId: tenantA, clinicalOrderId: order.id, itemKind: 'FREE_TEXT', freeTextName: 'Xét nghiệm ngoài', name: 'Xét nghiệm ngoài', performance: 'EXTERNAL', status: 'ORDERED', ...by } });
      const primary = async (t: string) => ok(await get(t, 'clinical-orders?group=EXTERNAL&limit=100')).items.find((i: { orderId: string }) => i.orderId === order.id)?.primaryDiagnosis;
      expect(await primary(token.admin)).toEqual({ code: '', name: RESTRICTED_INFO_NOTICE });
      expect(await primary(token.doctor)).toMatchObject({ code: 'A54.0' });

      // Bấm In: phiếu của người bệnh ghi đủ, có nhật ký; người không được đọc bệnh án thì không nhận chẩn đoán.
      const print = (t: string) => send('post', t, `encounters/${id}/clinical-orders/print`, {});
      const doctorAccount = await privileged.userAccount.findUniqueOrThrow({ where: { id: doctorId } });
      expect(ok(await print(token.admin))).toMatchObject({ doctorName: doctorAccount.displayName ?? doctorAccount.fullName, diagnoses: [{ icd10Code: 'A54.0', type: 'PRIMARY' }] });
      expect(await privileged.auditLog.count({ where: { tenantId: tenantA, entityId: id, action: 'encounter.restricted_diagnosis_printed' } })).toBe(1);
      const desk = await h.createUser(tenantA, { id: await h.createRoleWithPermissions(tenantA, `dx-${randomUUID().slice(0, 8)}`, [['clinical_order', 'read']]) }, 'rd-desk', [branchA]);
      expect(ok(await print(await h.login(tenantA, desk.username))).diagnoses).toBeNull();
      expect((await print(token.adminB)).status).toBe(404);
    });

    it('bệnh án in theo quyền của người in', async () => {
      const patientId = await createPatient();
      await privileged.patientCondition.create({ data: { tenantId: tenantA, patientId, icd10Code: 'Z21', ...by } });
      const id = await visit(patientId, 'B20.0', ['K29.7']);
      const spy = vi.spyOn(app.get<PdfRendererPort>(PDF_RENDERER_PORT), 'renderHtmlToPdf').mockResolvedValue(Buffer.from('%PDF-gia'));
      try {
        const html = async (t: string, url: string) => {
          spy.mockClear();
          const res = await send('post', t, url, { reason: 'Người bệnh xin bản sao' });
          expect(res.status).toBe(200);
          return spy.mock.calls.map((c) => c[0]).join('');
        };
        for (const url of [`encounters/${id}/medical-record/export`, `encounters/patient-medical-record/export?patientId=${patientId}`]) {
          const masked = await html(token.admin, url);
          expect(masked).toContain(RESTRICTED_INFO_NOTICE);
          expect(masked).toMatch(/[Vv]iêm dạ dày/);
          expect(masked).not.toMatch(/B20|HIV|ghi chú kín/);
        }
        await withPermission(async () => expect(await html(token.admin, `encounters/${id}/medical-record/export`)).toMatch(/HIV/));
      } finally {
        spy.mockRestore();
      }
    });
  });

  describe('bệnh nền và tiền sử gia đình', () => {
    const detail = async (t: string, id: string) => ok(await get(t, `patients/${id}`));
    const codes = async (patientId: string) => (await privileged.patientCondition.findMany({ where: { patientId, deletedAt: null } })).map((c) => c.icd10Code).sort();
    async function patientWithHistory() {
      const patientId = await createPatient();
      await visit(patientId, 'K29.7');
      for (const icd10Code of ['Z21', 'I10']) await privileged.patientCondition.create({ data: { tenantId: tenantA, patientId, icd10Code, ...by } });
      for (const icd10Code of ['B20', 'E11']) await privileged.patientFamilyHistory.create({ data: { tenantId: tenantA, patientId, relation: 'FATHER', icd10Code, ...by } });
      return patientId;
    }

    it('dòng hạn chế bị bỏ ra và có cờ báo; người có quyền thấy đủ', async () => {
      const patientId = await patientWithHistory();
      for (const t of [token.admin, token.reception, token.adminB]) {
        const d = await detail(t, patientId);
        expect(d).toMatchObject({ hasRestrictedHistory: true, conditions: [{ icd10Code: 'I10' }], familyHistoryRows: [{ icd10Code: 'E11' }] });
      }
      expect(await detail(token.doctor, patientId)).toMatchObject({ hasRestrictedHistory: false, conditions: { length: 2 }, familyHistoryRows: { length: 2 } });
      expect((await get(token.tenantB, `patients/${patientId}`)).status).toBe(404);
    });

    it('người không thấy bấm Lưu: mã hạn chế không mất, kể cả khi nhận là đã thấy', async () => {
      const patientId = await patientWithHistory();
      for (const sawRestrictedHistory of [undefined, false, true]) {
        const { version } = await detail(token.admin, patientId);
        const saved = ok(await send('patch', token.admin, `patients/${patientId}`, { version, conditionCodes: ['J45'], familyHistoryRows: [], sawRestrictedHistory }));
        expect(saved).toMatchObject({ hasRestrictedHistory: true, conditions: [{ icd10Code: 'J45' }], familyHistoryRows: [] });
        expect(await codes(patientId)).toEqual(['J45', 'Z21']);
        expect(await privileged.patientFamilyHistory.count({ where: { patientId, icd10Code: 'B20', deletedAt: null } })).toBe(1);
      }
    });

    it('người thấy đủ thì xoá được mã hạn chế; gửi thiếu cờ thì vẫn giữ', async () => {
      const patientId = await patientWithHistory();
      await withPermission(async () => {
        const first = await detail(token.admin, patientId);
        ok(await send('patch', token.admin, `patients/${patientId}`, { version: first.version, conditionCodes: ['I10'] }));
        expect(await codes(patientId)).toEqual(['I10', 'Z21']);
        ok(await send('patch', token.admin, `patients/${patientId}`, { version: first.version + 1, conditionCodes: ['I10'], familyHistoryRows: [], sawRestrictedHistory: true }));
        expect(await codes(patientId)).toEqual(['I10']);
        expect(await privileged.patientFamilyHistory.count({ where: { patientId, deletedAt: null } })).toBe(0);
      });
    });
  });

  describe('danh mục mã bệnh hạn chế xem', () => {
    const url = 'restricted-icd10-codes';
    it('thêm mã nhóm thì che mã con ngay cả ở lượt cũ, bỏ ra thì hiện lại; công ty khác không bị ảnh hưởng', async () => {
      const id = await visit(await createPatient(), 'F32.1');
      const codeOf = async () => ok(await get(token.admin, `encounters/${id}/consultation`)).diagnoses[0].icd10Code;
      expect(await codeOf()).toBe('F32.1');
      const added = ok(await send('post', token.admin, url, { code: 'f32' })).items[0];
      expect(added).toMatchObject({ code: 'F32', source: 'CLINIC' });
      expect(await codeOf()).toBe('');
      expect(ok(await get(token.tenantB, url)).items.some((i: { source: string }) => i.source === 'CLINIC')).toBe(false);
      expect((await send('delete', token.tenantB, `${url}/${added.id}`)).status).toBe(404);
      for (const code of ['F32', 'F32.1', 'B20', 'X-KHONG']) expect([(await send('post', token.admin, url, { code })).status, code]).toEqual([422, code]);
      ok(await send('delete', token.admin, `${url}/${added.id}`));
      expect(await codeOf()).toBe('F32.1');
      expect((await send('delete', token.admin, `${url}/${added.id}`)).status).toBe(404);
      const logs = await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityType: 'restricted_icd10_code' }, orderBy: { occurredAt: 'asc' } });
      expect(logs.map((l) => l.action)).toEqual(['restricted_icd10_code.created', 'restricted_icd10_code.removed']);
    });

    it('mã mặc định luôn có, không có id để bỏ; quyền xem và sửa theo danh mục', async () => {
      const { items } = ok(await get(token.admin, url)) as { items: { id: string | null; code: string; name: string; source: string }[] };
      expect(items.find((i) => i.code === 'B20')).toMatchObject({ id: null, source: 'HIV' });
      expect(items.every((i) => i.name !== i.code)).toBe(true);
      expect((await http().get(`/api/v1/${url}`)).status).toBe(401);
      for (const t of [token.doctor, token.nurse, token.reception]) expect((await send('post', t, url, { code: 'F32' })).status).toBe(403);
    });
  });

  async function excelText(t: string, url: string): Promise<string> {
    const res = await get(t, url).buffer(true).parse((r, cb) => {
      const chunks: Buffer[] = [];
      r.on('data', (c: Buffer) => chunks.push(c));
      r.on('end', () => cb(null, Buffer.concat(chunks)));
    });
    expect(res.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(res.body);
    return wb.worksheets.flatMap((s) => s.getSheetValues().map((v) => JSON.stringify(v))).join('\n');
  }
});
