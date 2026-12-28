import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { PDF_RENDERER_PORT, type PdfRendererPort } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedSystemReferenceDataForTenant } from '../../infrastructure/persistence/seed-reference-catalog';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';

/**
 * HTTP e2e — tiền sử sản phụ khoa và phiếu khám phụ khoa (gói Sản phụ khoa S1, docs/DECISIONS.md #360): quyền từng vai trò, che phần hạn chế, ghi nối khi không thấy phần cũ,
 * mở khẩn có nhật ký, khoá lạc quan, ký và đính chính, bệnh án in theo quyền người in, gộp hồ sơ, cô lập công ty khác và chi nhánh khác.
 */
describe('HTTP e2e — tiền sử và phiếu khám phụ khoa', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let tenantA: string;
  let branchA: string;
  let branchB: string;
  let doctorId: string;
  let adminId: string;
  const token = { admin: '', doctor: '', otherDoctor: '', nurse: '', reception: '', branchBDoctor: '', tenantB: '' };

  const EMPTY = {
    menarcheAge: null, cycleMinDays: null, cycleMaxDays: null, periodDays: null, flow: null, dysmenorrhea: null, lastPeriodOn: null, lastPeriodUnknown: false, menopausal: false, menopauseAge: null,
    contraceptionCurrent: null, contraceptionPast: null, surgeries: null, gynecologicalDiseases: null, pregnancies: [] as object[], sawRestricted: true,
  };
  const pregnancy = (over: object = {}) => ({ year: 2021, outcome: 'TERM', gestationalWeeks: 39, deliveryMethod: 'NORMAL', abortionMethod: null, infantCount: 1, infantWeightGram: 3100, livingCount: 1, note: null, restricted: false, ...over });
  const loss = (outcome: string, year: number, over: object = {}) => pregnancy({ year, outcome, gestationalWeeks: 8, deliveryMethod: null, infantCount: null, infantWeightGram: null, livingCount: null, ...over });
  const FULL = { ...EMPTY, menarcheAge: 13, cycleMinDays: 28, cycleMaxDays: 30, periodDays: 5, surgeries: 'Nội soi u nang', restrictedNote: 'Chlamydia đã điều trị', pregnancies: [pregnancy(), loss('MISCARRIAGE', 2023), loss('ABORTION', 2024, { abortionMethod: 'MEDICAL' })] };

  const finding = (status: string | null = 'NORMAL', note = '') => ({ status, note });
  const EXAM = {
    findings: { vulva: finding(), vagina: finding('ABNORMAL', 'Niêm mạc đỏ'), cervix: finding('ABNORMAL', 'Lộ tuyến nhẹ'), uterus: finding(), adnexaRight: finding(), adnexaLeft: finding(null) },
    discharge: { amount: 'Nhiều', color: 'Trắng đục', texture: 'Vón cục', odor: 'Không mùi' },
    marks: [{ diagram: 'CERVIX', x: 182, y: 120, kind: 'POLYP', note: '0,5 cm' }],
    note: '',
  };

  const historyUrl = (id: string) => `/api/v1/patients/${id}/obgyn-history`;
  const examUrl = (id: string) => `/api/v1/encounters/${id}/gynecological-exam`;
  const get = (t: string, url: string) => http().get(url).set(authed(t));
  const put = (t: string, url: string, body: object) => http().put(url).set(authed(t)).send(body);
  const post = (t: string, url: string, body: object) => http().post(url).set(authed(t)).send(body);
  const outcome = (res: { status: number; body: { error?: { code?: string } } }) => [res.status, res.body.error?.code];

  async function createPatient(gender = 'female'): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    return (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-OB-${n}`, fullName: `Người bệnh thử ${n}`, dob: new Date('1997-04-12'), gender, phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...by } })).id;
  }
  async function createHistory(patientId: string, body: object = FULL) {
    // Bác sĩ điều trị mới thấy đủ, nên người ghi phải có lượt khám với người bệnh.
    const res = await put(token.doctor, historyUrl(patientId), body);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.item as { id: string; version: number; pregnancies: { id: string; outcome: string }[] };
  }
  async function visit(patientId: string, specialty = 'obstetric', start = true): Promise<string> {
    const res = await post(token.reception, '/api/v1/reception/direct', {
      patientId, doctorId, specialty, checkedInAt: new Date().toISOString(), receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL',
      services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const id = res.body.data.id as string;
    if (start) {
      await post(token.reception, `/api/v1/billing/invoices/${id}/pay`, { method: 'CASH', version: 1 });
      const started = await post(token.doctor, `/api/v1/encounters/${id}/start`, { version: 1 });
      expect(started.status, JSON.stringify(started.body)).toBe(200);
    }
    return id;
  }
  async function complete(id: string) {
    const empty = { content: '' };
    const note = await put(token.doctor, `/api/v1/encounters/${id}/clinical-note`, { reasonForVisit: { content: 'Ra khí hư' }, illnessProgress: empty, preliminaryDiagnosis: { content: 'Viêm âm đạo' }, generalExam: empty, regionalExam: { content: 'Bụng mềm' }, plan: empty });
    expect(note.status, JSON.stringify(note.body)).toBe(200);
    const dx = await put(token.doctor, `/api/v1/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00.0', type: 'PRIMARY' }] });
    expect(dx.status, JSON.stringify(dx.body)).toBe(200);
    const detail = await get(token.doctor, `/api/v1/encounters/${id}/consultation`);
    const done = await post(token.doctor, `/api/v1/encounters/${id}/complete`, { version: detail.body.data.encounter.version });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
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

    fixture = await createTwoTenantFixture(privileged, 'Obgyn records e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [tenantA, fixture.tenantB.id]) {
      await seedDefaultRolesForTenant(privileged, t, SYSTEM_TEST_ACTOR);
      await seedSystemReferenceDataForTenant(privileged, t, SYSTEM_TEST_ACTOR);
      await privileged.branch.update({ where: { id: await getDefaultBranchId(privileged, t) }, data: { enabledSpecialties: ['general', 'obstetric'] } });
    }
    branchA = await getDefaultBranchId(privileged, tenantA);
    branchB = (await privileged.branch.create({ data: { tenantId: tenantA, code: 'CN00002', name: 'Chi nhánh Đa khoa', isDefault: false, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const user = async (tenantId: string, role: string, tag: string, branches: string[]) => {
      const u = await h.createUser(tenantId, { name: role }, tag, branches);
      return { id: u.id, token: await h.login(tenantId, u.username) };
    };
    const [doctor, admin] = [await user(tenantA, 'doctor', 'ob-doc', [branchA]), await user(tenantA, 'clinic_admin', 'ob-admin', [branchA])];
    doctorId = doctor.id;
    adminId = admin.id;
    token.doctor = doctor.token;
    token.admin = admin.token;
    token.otherDoctor = (await user(tenantA, 'doctor', 'ob-doc2', [branchA])).token;
    token.nurse = (await user(tenantA, 'nurse', 'ob-nurse', [branchA])).token;
    token.reception = (await user(tenantA, 'receptionist', 'ob-rec', [branchA])).token;
    token.branchBDoctor = (await user(tenantA, 'doctor', 'ob-docB', [branchB])).token;
    token.tenantB = (await user(fixture.tenantB.id, 'clinic_admin', 'ob-tb', [])).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('tiền sử: đọc, ghi, PARA', () => {
    it('chưa có dữ liệu → item null; người bệnh nam không ghi được', async () => {
      const patientId = await createPatient();
      const res = await get(token.admin, historyUrl(patientId));
      expect(res.body.data).toEqual({ item: null, canViewRestricted: false, branchAllowsWrite: true });
      const male = await createPatient('male');
      expect((await get(token.admin, historyUrl(male))).body.data.branchAllowsWrite).toBe(false);
      expect(outcome(await put(token.admin, historyUrl(male), { ...EMPTY, sawRestricted: false, menarcheAge: 13 }))).toEqual([400, 'OBGYN_INVALID']);
    });

    it('bác sĩ điều trị ghi và thấy đủ; PARA tính từ danh sách; phá thai luôn hạn chế dù gửi restricted=false', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const item = await createHistory(patientId);
      expect(item).toMatchObject({ para: { term: 1, preterm: 0, abortion: 2, living: 1 }, hasHidden: false, restrictedNote: 'Chlamydia đã điều trị', menarcheAge: 13, version: 1 });
      expect(item.pregnancies).toMatchObject([
        { year: 2021, deliveryMethodName: 'Sinh thường', restricted: false },
        { year: 2023, restricted: false },
        { year: 2024, abortionMethod: 'MEDICAL', restricted: true },
      ]);
    });

    it('PARA gõ tay khi chưa ghi lần nào; ghi lần đầu thì tự tính; xoá hết thì quay lại số gõ tay', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const manualPara = { term: 2, preterm: 0, abortion: 1, living: 2 };
      const first = await createHistory(patientId, { ...EMPTY, manualPara });
      expect(first).toMatchObject({ para: manualPara, pregnancies: [] });
      const second = await createHistory(patientId, { ...EMPTY, pregnancies: [pregnancy()], version: 1 });
      expect(second).toMatchObject({ para: { term: 1, preterm: 0, abortion: 0, living: 1 }, manualPara });
      expect(await createHistory(patientId, { ...EMPTY, version: 2 })).toMatchObject({ para: manualPara, pregnancies: [] });
    });

    it('sửa một dòng, xoá một dòng, thêm một dòng trong cùng lần lưu; dòng bỏ ra chỉ xoá mềm', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const item = await createHistory(patientId);
      const [birth, , abortion] = item.pregnancies;
      const next = await createHistory(patientId, { ...FULL, version: 1, pregnancies: [pregnancy({ id: birth!.id, infantWeightGram: 3200 }), loss('ABORTION', 2024, { id: abortion!.id, abortionMethod: 'MEDICAL' }), loss('ECTOPIC', 2025)] });
      expect(next.pregnancies.map((p) => p.outcome)).toEqual(['TERM', 'ABORTION', 'ECTOPIC']);
      const rows = await privileged.patientPregnancy.findMany({ where: { historyId: item.id }, orderBy: { year: 'asc' } });
      expect(rows.map((r) => [r.outcome, r.version, r.deletedAt !== null])).toEqual([['TERM', 2, false], ['MISCARRIAGE', 2, true], ['ABORTION', 1, false], ['ECTOPIC', 1, false]]);
    });

    it('dữ liệu sai → 400 và không tạo dòng', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const bad = [
        EMPTY,
        { ...EMPTY, menarcheAge: 3 },
        { ...EMPTY, cycleMinDays: 30, cycleMaxDays: 28 },
        { ...EMPTY, lastPeriodOn: '2999-01-01' },
        { ...EMPTY, lastPeriodOn: '2026-02-31' },
        { ...EMPTY, pregnancies: [pregnancy({ year: 2001 })] },
        { ...EMPTY, pregnancies: [pregnancy({ deliveryMethod: 'KHONG_CO' })] },
        { ...EMPTY, pregnancies: [pregnancy({ livingCount: 2 })] },
        { ...EMPTY, pregnancies: [loss('MISCARRIAGE', 2023, { livingCount: 1 })] },
      ];
      for (const body of bad) expect((await put(token.doctor, historyUrl(patientId), body)).status, JSON.stringify(body)).toBe(400);
      expect(await privileged.patientObgynHistory.count({ where: { patientId } })).toBe(0);
    });

    it('khoá lạc quan: thiếu hoặc sai version, mã dòng lạ → 409 và không đổi gì', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const { version } = await createHistory(patientId);
      for (const body of [FULL, { ...FULL, version: 9 }, { ...FULL, version, pregnancies: [pregnancy({ id: randomUUID() })] }]) {
        expect(outcome(await put(token.doctor, historyUrl(patientId), body))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      }
      expect((await get(token.doctor, historyUrl(patientId))).body.data.item).toMatchObject({ version, para: { abortion: 2 } });
    });
  });

  describe('phần hạn chế', () => {
    const SECRETS = /Chlamydia|ABORTION|Phá thai|2024/;

    it('quản trị, điều dưỡng, bác sĩ chưa từng khám: không nhận ghi chú, dòng phá thai và PARA; được báo có phần bị che', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      await createHistory(patientId);
      for (const t of [token.admin, token.nurse, token.otherDoctor, token.branchBDoctor]) {
        const res = await get(t, historyUrl(patientId));
        expect(res.status).toBe(200);
        expect(res.body.data).toMatchObject({ canViewRestricted: false, item: { hasHidden: true, para: null, manualPara: null, restrictedNote: null, surgeries: 'Nội soi u nang' } });
        expect(res.body.data.item.pregnancies).toHaveLength(2);
        expect(JSON.stringify(res.body.data.item.pregnancies) + String(res.body.data.item.restrictedNote)).not.toMatch(SECRETS);
      }
    });

    it('không có gì hạn chế thì ai có quyền xem cũng thấy đủ PARA', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      await createHistory(patientId, { ...EMPTY, pregnancies: [pregnancy(), loss('MISCARRIAGE', 2023)] });
      expect((await get(token.nurse, historyUrl(patientId))).body.data.item).toMatchObject({ hasHidden: false, para: { term: 1, abortion: 1 } });
    });

    it('lượt khám đã huỷ không cho bác sĩ xem phần hạn chế; được cấp quyền thì xem được', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      await createHistory(patientId);
      await privileged.encounter.update({ where: { id: encounterId }, data: { status: 'CANCELLED' } });
      expect((await get(token.doctor, historyUrl(patientId))).body.data.canViewRestricted).toBe(false);

      const roleId = await h.createRoleWithPermissions(tenantA, `restricted-${randomUUID().slice(0, 8)}`, [['restricted_info', 'read']]);
      const link = await privileged.userRole.create({ data: { tenantId: tenantA, userId: adminId, roleId, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
      try {
        expect((await get(token.admin, historyUrl(patientId))).body.data).toMatchObject({ canViewRestricted: true, item: { restrictedNote: 'Chlamydia đã điều trị', hasHidden: false } });
      } finally {
        await privileged.userRole.delete({ where: { id: link.id } });
      }
      expect((await get(token.admin, historyUrl(patientId))).body.data.canViewRestricted).toBe(false);
    });

    it('điều dưỡng ghi được mục hạn chế: ghi NỐI vào phần cũ, không xoá dòng đang bị che, lưu xong không xem lại được', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      await createHistory(patientId);
      const seen = (await get(token.nurse, historyUrl(patientId))).body.data.item;
      const saved = await put(token.nurse, historyUrl(patientId), {
        ...FULL, sawRestricted: false, restrictedNote: 'HIV âm tính 2025', version: seen.version,
        pregnancies: [...seen.pregnancies.map(({ deliveryMethodName: _n, ...p }: { deliveryMethodName: string }) => p), loss('ABORTION', 2025)],
      });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      expect(saved.body.data.item).toMatchObject({ hasHidden: true, para: null, restrictedNote: null });
      expect(JSON.stringify(saved.body.data)).not.toMatch(/HIV|ABORTION/);
      const full = (await get(token.doctor, historyUrl(patientId))).body.data.item;
      expect(full.restrictedNote).toBe('Chlamydia đã điều trị; HIV âm tính 2025');
      expect(full.para).toEqual({ term: 1, preterm: 0, abortion: 3, living: 1 });
    });

    it('người không thấy phần hạn chế mà gửi mã của dòng bị che, hoặc nhận là đã thấy → 409', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const item = await createHistory(patientId);
      const hidden = item.pregnancies[2]!.id;
      const base = { ...FULL, restrictedNote: undefined, version: item.version };
      expect(outcome(await put(token.nurse, historyUrl(patientId), { ...base, sawRestricted: false, pregnancies: [loss('MISCARRIAGE', 2024, { id: hidden })] }))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      expect(outcome(await put(token.nurse, historyUrl(patientId), { ...base, sawRestricted: true, pregnancies: [] }))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      expect((await get(token.doctor, historyUrl(patientId))).body.data.item.pregnancies).toHaveLength(3);
    });

    it('mở khẩn: sai mật khẩu bị từ chối; đúng thì xem được đúng người bệnh đó, có nhật ký; hết hạn thì che lại', async () => {
      const [patientId, other] = [await createPatient(), await createPatient()];
      for (const id of [patientId, other]) {
        await visit(id);
        await createHistory(id);
      }
      const request = (password: string) => post(token.nurse, '/api/v1/break-glass', { entityType: 'restricted_info', entityId: patientId, reason: 'Cấp cứu', password });
      expect((await request('sai-mat-khau')).status).toBe(401);
      expect((await get(token.nurse, historyUrl(patientId))).body.data.canViewRestricted).toBe(false);
      expect((await request('Test@12345')).status).toBeLessThan(300);

      expect((await get(token.nurse, historyUrl(patientId))).body.data).toMatchObject({ canViewRestricted: true, item: { para: { abortion: 2 }, restrictedNote: 'Chlamydia đã điều trị' } });
      expect((await get(token.nurse, historyUrl(other))).body.data.canViewRestricted).toBe(false);
      expect((await get(token.admin, historyUrl(patientId))).body.data.canViewRestricted).toBe(false);
      const logs = await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityType: 'restricted_info', entityId: patientId } });
      expect(logs.map((l) => l.action).sort()).toEqual(['break_glass.access', 'break_glass.request']);

      await privileged.breakGlassSession.updateMany({ where: { tenantId: tenantA, entityId: patientId }, data: { expiresAt: new Date(Date.now() - 1000) } });
      expect((await get(token.nurse, historyUrl(patientId))).body.data.canViewRestricted).toBe(false);
    });

    it('nhật ký ghi tiền sử không lộ nội dung', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const item = await createHistory(patientId);
      const logs = await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityType: 'patient_obgyn_history', entityId: item.id } });
      expect(logs.map((l) => [l.action, l.afterJson])).toEqual([['patient_obgyn_history.created', { patientId, pregnanciesAdded: 3, pregnanciesUpdated: 0, pregnanciesRemoved: 0 }]]);
    });
  });

  describe('phân quyền và cô lập', () => {
    it('lễ tân không xem, không ghi được tiền sử và phiếu khám; chưa đăng nhập → 401', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      for (const res of [await get(token.reception, historyUrl(patientId)), await put(token.reception, historyUrl(patientId), FULL), await get(token.reception, examUrl(encounterId)), await put(token.reception, examUrl(encounterId), EXAM)]) expect(res.status).toBe(403);
      expect((await http().get(historyUrl(patientId))).status).toBe(401);
      expect((await http().get(examUrl(encounterId))).status).toBe(401);
    });

    it('điều dưỡng và quản trị xem được phiếu khám nhưng không ghi được; bác sĩ khác không ghi được lượt của người khác', async () => {
      const encounterId = await visit(await createPatient());
      for (const t of [token.nurse, token.admin]) {
        expect((await get(t, examUrl(encounterId))).body.data).toEqual({ item: null, applicable: true });
        expect((await put(t, examUrl(encounterId), EXAM)).status).toBe(403);
      }
      expect((await put(token.otherDoctor, examUrl(encounterId), EXAM)).status).toBe(404);
      expect(await privileged.encounterGynecologicalExam.count({ where: { encounterId } })).toBe(0);
    });

    it('chi nhánh không có loại Sản phụ khoa: đọc được tiền sử, ghi → 409; phiếu khám chỉ thấy khi lượt đã hoàn tất', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      const { version } = await createHistory(patientId, { ...EMPTY, menarcheAge: 13 });
      expect((await get(token.branchBDoctor, historyUrl(patientId))).body.data).toMatchObject({ item: { menarcheAge: 13 }, branchAllowsWrite: false });
      expect(outcome(await put(token.branchBDoctor, historyUrl(patientId), { ...EMPTY, sawRestricted: false, menarcheAge: 14, version }))).toEqual([409, 'SPECIALTY_NOT_ENABLED']);

      expect((await put(token.doctor, examUrl(encounterId), EXAM)).status).toBe(200);
      expect((await get(token.branchBDoctor, examUrl(encounterId))).status).toBe(404);
      await complete(encounterId);
      expect((await get(token.branchBDoctor, examUrl(encounterId))).body.data.item.findings.vagina.note).toBe('Niêm mạc đỏ');
      expect((await post(token.branchBDoctor, `${examUrl(encounterId)}/amend`, { ...EXAM, version: 2, amendmentReason: 'x' })).status).toBe(404);
    });

    it('công ty khác: mọi đường dẫn đều 404 và dữ liệu giữ nguyên', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      const item = await createHistory(patientId);
      await put(token.doctor, examUrl(encounterId), EXAM);
      const responses = [await get(token.tenantB, historyUrl(patientId)), await put(token.tenantB, historyUrl(patientId), { ...EMPTY, sawRestricted: false, version: 1 }), await get(token.tenantB, examUrl(encounterId))];
      for (const res of responses) {
        expect(res.status).toBe(404);
        expect(JSON.stringify(res.body)).not.toContain('Chlamydia');
      }
      expect((await get(token.doctor, historyUrl(patientId))).body.data.item.version).toBe(item.version);
    });
  });

  describe('phiếu khám phụ khoa', () => {
    it('ghi, sửa với version, ký khi hoàn tất; sau đó chỉ sửa qua đính chính có lý do, bản cũ giữ nguyên', async () => {
      const encounterId = await visit(await createPatient());
      const created = await put(token.doctor, examUrl(encounterId), EXAM);
      expect(created.status, JSON.stringify(created.body)).toBe(200);
      expect(created.body.data).toMatchObject({ applicable: true, item: { ...EXAM, version: 1, signedAt: null } });
      expect(outcome(await put(token.doctor, examUrl(encounterId), EXAM))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      expect((await put(token.doctor, examUrl(encounterId), { ...EXAM, note: 'Tái khám 1 tuần', version: 1 })).body.data.item).toMatchObject({ version: 2, note: 'Tái khám 1 tuần' });
      expect((await post(token.doctor, `${examUrl(encounterId)}/amend`, { ...EXAM, version: 2, amendmentReason: 'Sớm' })).status).toBe(404);

      await complete(encounterId);
      const signed = (await get(token.doctor, examUrl(encounterId))).body.data.item;
      expect(signed.signedAt).not.toBeNull();
      expect(outcome(await put(token.doctor, examUrl(encounterId), { ...EXAM, version: signed.version }))).toEqual([409, 'CLINICAL_RECORD_ALREADY_SIGNED']);
      expect((await post(token.doctor, `${examUrl(encounterId)}/amend`, { ...EXAM, version: signed.version, amendmentReason: '  ' })).status).toBe(400);
      expect(outcome(await post(token.doctor, `${examUrl(encounterId)}/amend`, { ...EXAM, version: 1, amendmentReason: 'Lệch' }))).toEqual([409, 'CONCURRENT_MODIFICATION']);

      const amended = await post(token.doctor, `${examUrl(encounterId)}/amend`, { ...EXAM, note: 'Đã sửa', version: signed.version, amendmentReason: 'Ghi nhầm' });
      expect(amended.status, JSON.stringify(amended.body)).toBe(200);
      expect(amended.body.data.item).toMatchObject({ note: 'Đã sửa', amendmentReason: 'Ghi nhầm' });
      const rows = await privileged.encounterGynecologicalExam.findMany({ where: { encounterId }, orderBy: { createdAt: 'asc' } });
      expect(rows.map((r) => [(r.content as { note: string }).note, r.deletedAt !== null, r.supersedesId])).toEqual([['Tái khám 1 tuần', true, null], ['Đã sửa', false, rows[0]!.id]]);
      await expect(privileged.encounterGynecologicalExam.update({ where: { id: rows[1]!.id }, data: { content: {} } })).rejects.toThrow(/đã ký/);
    });

    it('quên ghi phiếu trước khi hoàn tất: đính chính tạo bản mới đã ký', async () => {
      const encounterId = await visit(await createPatient());
      await complete(encounterId);
      const res = await post(token.doctor, `${examUrl(encounterId)}/amend`, { ...EXAM, amendmentReason: 'Bổ sung' });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.item.signedAt).not.toBeNull();
    });

    it('lượt Đa khoa, người bệnh nam, chưa bắt đầu khám, phiếu trống, vị trí ngoài hình → từ chối', async () => {
      const general = await visit(await createPatient(), 'general');
      expect((await get(token.doctor, examUrl(general))).body.data.applicable).toBe(false);
      expect(outcome(await put(token.doctor, examUrl(general), EXAM))).toEqual([409, 'GYNECOLOGICAL_EXAM_NOT_APPLICABLE']);
      expect(outcome(await put(token.doctor, examUrl(await visit(await createPatient('male'))), EXAM))).toEqual([409, 'GYNECOLOGICAL_EXAM_NOT_APPLICABLE']);
      expect((await put(token.doctor, examUrl(await visit(await createPatient(), 'obstetric', false)), EXAM)).status).toBe(409);
      const encounterId = await visit(await createPatient());
      const blank = finding(null);
      expect(outcome(await put(token.doctor, examUrl(encounterId), { findings: { vulva: blank, vagina: blank, cervix: blank, uterus: blank, adnexaRight: blank, adnexaLeft: blank }, discharge: { amount: null, color: null, texture: null, odor: null }, marks: [], note: ' ' }))).toEqual([400, 'OBGYN_INVALID']);
      expect((await put(token.doctor, examUrl(encounterId), { ...EXAM, marks: [{ ...EXAM.marks[0], x: 999 }] })).status).toBe(400);
      expect(await privileged.encounterGynecologicalExam.count({ where: { tenantId: tenantA, encounterId: { in: [general, encounterId] } } })).toBe(0);
    });
  });

  describe('bệnh án in và gộp hồ sơ', () => {
    it('in theo quyền của NGƯỜI IN: bác sĩ điều trị có đủ, quản trị thì bỏ phần hạn chế và ghi "Có thông tin hạn chế"; có trang hình vẽ', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      await createHistory(patientId);
      await put(token.doctor, examUrl(encounterId), EXAM);
      await complete(encounterId);
      const general = await visit(await createPatient(), 'general');
      await complete(general);

      const spy = vi.spyOn(app.get<PdfRendererPort>(PDF_RENDERER_PORT), 'renderHtmlToPdf').mockResolvedValue(Buffer.from('%PDF-gia'));
      const print = async (t: string, url: string) => {
        const res = await post(t, url, { reason: 'Kiểm bản in' });
        expect(res.status).toBe(200);
        return String(spy.mock.calls.at(-1)![0]).replace(/<style>[\s\S]*?<\/style>|<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      };
      const single = `/api/v1/encounters/${encounterId}/medical-record/export`;
      const all = `/api/v1/encounters/patient-medical-record/export?patientId=${patientId}`;
      try {
        // Quyền xuất bệnh án mặc định chỉ quản trị có; cấp thêm cho bác sĩ để so hai người in.
        const [role, permission] = [await privileged.role.findFirstOrThrow({ where: { tenantId: tenantA, name: 'doctor' } }), await privileged.permission.findFirstOrThrow({ where: { module: 'patient', action: 'export_medical_record' } })];
        const has = await privileged.rolePermission.findFirst({ where: { roleId: role.id, permissionId: permission.id, deletedAt: null } });
        if (!has) await privileged.rolePermission.create({ data: { tenantId: tenantA, roleId: role.id, permissionId: permission.id, dataScope: 'global', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });

        for (const url of [single, all]) {
          const full = await print(token.doctor, url);
          for (const s of ['PARA 1-0-2-1', 'Chlamydia đã điều trị', 'phá thai', 'Khám phụ khoa:', 'Hình vẽ khám phụ khoa', 'Cổ tử cung, 3 giờ', 'Bụng mềm']) expect(full).toContain(s);
          expect(full).not.toContain('Có thông tin hạn chế');
          const masked = await print(token.admin, url);
          expect(masked).toContain('Có thông tin hạn chế');
          expect(masked).toContain('sẩy thai');
          for (const s of ['PARA', 'Chlamydia', 'phá thai']) expect(masked).not.toContain(s);
        }
        const plain = await print(token.admin, `/api/v1/encounters/${general}/medical-record/export`);
        for (const s of ['PARA', 'Khám phụ khoa', 'Hình vẽ']) expect(plain).not.toContain(s);
      } finally {
        spy.mockRestore();
      }
    });

    it('gộp hồ sơ: đích chưa có thì nhận tiền sử kèm các lần mang thai, đích đã có thì giữ của đích', async () => {
      const merge = async (sourceId: string, targetId: string) => {
        const res = await post(token.admin, '/api/v1/patients/merge', { sourceId, targetId });
        expect(res.status, JSON.stringify(res.body)).toBe(200);
      };
      const [source, target, source2, target2] = [await createPatient(), await createPatient(), await createPatient(), await createPatient()];
      const simple = (year: number) => ({ ...EMPTY, sawRestricted: false, pregnancies: [pregnancy({ year })] });
      for (const [id, year] of [[source, 2019], [source2, 2020], [target2, 2022]] as const) expect((await put(token.admin, historyUrl(id), simple(year))).status).toBe(200);
      await merge(source, target);
      expect((await get(token.admin, historyUrl(target))).body.data.item.pregnancies).toMatchObject([{ year: 2019 }]);
      expect(outcome(await put(token.admin, historyUrl(source), { ...EMPTY, sawRestricted: false, menarcheAge: 12 }))[0]).toBe(409);
      await merge(source2, target2);
      expect((await get(token.admin, historyUrl(target2))).body.data.item.pregnancies).toMatchObject([{ year: 2022 }]);
    });
  });
});
