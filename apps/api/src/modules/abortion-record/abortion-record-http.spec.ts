import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { getVietnamDateString } from '@nexamed/core';
import { COUNSELING_TOPICS, type AbortionEncounterResponse, type AbortionFullView } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedReferenceCatalogForTenant } from '../../infrastructure/persistence/seed-reference-catalog';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
/** Chữ không bao giờ được lọt tới người không xem được. */
const SECRET = /MEDICAL|VACUUM|ABORTION|phá thai|gestationalDays/i;

/** HTTP e2e — Hồ sơ phá thai an toàn (gói Sản phụ khoa S6, docs/DECISIONS.md #367): điều kiện thực hiện, từng vai trò, công ty và chi nhánh khác, ảnh hạn chế, tên kín, ký, đính chính, gộp hồ sơ. */
describe('HTTP e2e — Hồ sơ phá thai S6', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantA: string;
  let branchA: string;
  let branchB: string;
  let doctorId: string;
  let nurseId: string;
  let doctorBId: string;
  const password = 'Test@12345';
  const today = getVietnamDateString();
  const token = { admin: '', doctor: '', doctorOther: '', doctorB: '', rec: '', recB: '', lab: '', nurse: '', tenantB: '' };

  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(`/api/v1${url}`).set(auth(t));
  const post = (t: string, url: string, body: object) => http().post(`/api/v1${url}`).set(auth(t)).send(body);
  const put = (t: string, url: string, body: object) => http().put(`/api/v1${url}`).set(auth(t)).send(body);
  const outcome = (res: { status: number; body: { error?: { code?: string } } }) => [res.status, res.body.error?.code];
  const daysAgo = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
  function ok<T>(res: { status: number; body: { data: T } }): T {
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    return res.body.data;
  }

  async function createUser(tenantId: string, roleName: string, ...branchIds: string[]) {
    const username = `e2e-ab-${randomUUID()}`;
    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash: await argon2.hash(password, { type: argon2.argon2id }), fullName: `User ${roleName}`, ...by } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, ...by } });
    for (const branchId of branchIds) await privileged.userBranch.create({ data: { tenantId, userId: user.id, branchId, ...by } });
    const res = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { id: user.id, token: res.body.data.accessToken as string };
  }

  async function createPatient(dob = '1997-05-10', gender = 'female'): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    return (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-AB-${n}`, fullName: `Người thử ${n}`, dob: new Date(dob), gender, phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...by } })).id;
  }

  async function visit(patientId: string, { specialty = 'obstetric', start = true, service = 'KT', serviceName = 'Khám thường', at = { rec: token.rec, doctor: token.doctor, doctorId } } = {}): Promise<string> {
    const { id } = ok<{ id: string }>(
      await post(at.rec, '/reception/direct', {
        patientId, doctorId: at.doctorId, specialty, checkedInAt: new Date().toISOString(), receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL',
        services: [{ examTypeCode: service, examTypeName: serviceName, examTypePrice: 150_000, quantity: 1 }],
      }),
    );
    if (start) {
      await post(at.rec, `/billing/invoices/${id}/pay`, { method: 'CASH', version: 1 });
      ok(await post(at.doctor, `/encounters/${id}/start`, { version: 1 }));
    }
    return id;
  }

  const url = (id: string, tail = '') => `/encounters/${id}/abortion-record${tail}`;
  const read = async (t: string, id: string) => ok<AbortionEncounterResponse>(await get(t, url(id)));
  const full = (r: AbortionEncounterResponse) => r.record as AbortionFullView;
  const save = (id: string, section: string, data: object, version?: number, t = token.doctor) => put(t, url(id), { section, data, ...(version ? { version } : {}) });
  const support = (t: string, id: string, section: string, data: object, version: number) => put(t, url(id, '/support'), { section, data, version });
  const saved = (res: Parameters<typeof ok>[0]) => full(ok<AbortionEncounterResponse>(res as never));

  const assessment = (days: number, extra: object = {}) => ({
    lmpOn: daysAgo(days), ultrasoundOn: null, ultrasoundDays: null, ultrasoundNote: '', datingBasis: 'LMP', method: 'MEDICAL', contraindications: [], cautions: [], noneOfAbove: true, transferTo: '', transferNote: '', ...extra,
  });
  const counseling = (extra: object = {}) => ({ topics: [...COUNSELING_TOPICS], decisionConfirmed: true, contraception: 'IMPLANT', counselorId: nurseId, note: '', ...extra });
  const consent = (extra: object = {}) => ({ patientSigned: true, patientSignedAt: minutesAgo(5), guardian: null, guardianSigned: false, guardianSignedAt: null, documentIds: [], ...extra });
  const dose = (drug: string, hoursAgo: number) => ({ drug, dose: drug === 'MIFEPRISTONE' ? 200 : 800, route: 'ORAL', takenAt: minutesAgo(hoursAgo * 60), place: 'CLINIC', note: '' });
  const medication = (doses: object[], extra: object = {}) => ({ doses, followUpOn: null, emergencyPhone: '02800000000', ...extra });
  const procedure = (extra: object = {}) => ({
    startedAt: minutesAgo(60), endedAt: minutesAgo(45), doctorId, anesthesia: 'PARACERVICAL', cannulaSize: '8', bloodLossMl: 30, tissueCheck: 'COMPLETE', complication: 'NONE', complicationNote: '', dischargedAt: null, followUpOn: null, ...extra,
  });
  const review = (extra: object = {}) => ({ outcome: 'COMPLETE', expelledOn: today, bleeding: 'STOPPED', ultrasound: 'Buồng tử cung sạch', contraception: 'IMPLANT', management: null, transferTo: '', followUpOn: null, ...extra });

  /** Đi tới lúc đã thực hiện bằng thuốc. */
  async function performed(patientId: string, days = 50) {
    const id = await visit(patientId);
    let r = saved(await save(id, 'assessment', assessment(days)));
    r = saved(await support(token.nurse, id, 'counseling', counseling(), r.version).then(async () => get(token.doctor, url(id))));
    r = saved(await save(id, 'consent', consent(), r.version));
    r = saved(await save(id, 'medication', medication([dose('MIFEPRISTONE', 1)]), r.version));
    return { id, r };
  }

  async function upload(t: string, patientId: string, name: string, restricted: boolean) {
    const res = await http().post(`/api/v1/patients/${patientId}/documents`).set(auth(t)).field('category', 'OTHER').field('restricted', String(restricted)).attach('file', JPG, name);
    return ok<{ id: string; version: number }>(res);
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
    fixture = await createTwoTenantFixture(privileged, 'Abortion record e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    for (const id of [tenantA, fixture.tenantB.id]) await seedDefaultRolesForTenant(privileged, id, SYSTEM_TEST_ACTOR);
    await seedReferenceCatalogForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantA);
    await privileged.branch.update({ where: { id: branchA }, data: { enabledSpecialties: ['general', 'obstetric'] } });
    token.admin = (await createUser(tenantA, 'clinic_admin', branchA)).token;
    branchB = ok<{ id: string }>(await post(token.admin, '/branches', { name: 'Chi nhánh hai e2e' })).id;
    await privileged.branch.update({ where: { id: branchB }, data: { enabledSpecialties: ['obstetric'], abortionCareEnabled: true } });
    const doctor = await createUser(tenantA, 'doctor', branchA);
    [doctorId, token.doctor] = [doctor.id, doctor.token];
    const nurse = await createUser(tenantA, 'nurse', branchA);
    [nurseId, token.nurse] = [nurse.id, nurse.token];
    token.doctorOther = (await createUser(tenantA, 'doctor', branchA)).token;
    const doctorB = await createUser(tenantA, 'doctor', branchB);
    [doctorBId, token.doctorB] = [doctorB.id, doctorB.token];
    token.recB = (await createUser(tenantA, 'receptionist', branchB)).token;
    token.rec = (await createUser(tenantA, 'receptionist', branchA)).token;
    token.lab = (await createUser(tenantA, 'lab_technician', branchA)).token;
    token.tenantB = (await createUser(fixture.tenantB.id, 'doctor', await getDefaultBranchId(privileged, fixture.tenantB.id))).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  const setBranch = async (enabled: boolean) => {
    const { version } = await privileged.branch.findUniqueOrThrow({ where: { id: branchA } });
    return http().patch(`/api/v1/branches/${branchA}`).set(auth(token.admin)).send({ abortionCareEnabled: enabled, version });
  };

  it('công tắc chi nhánh: mặc định tắt thì không có gì để mở; chỉ quản trị bật được', async () => {
    const id = await visit(await createPatient());
    expect(await read(token.doctor, id)).toMatchObject({ visible: false, record: null });
    expect(outcome(await save(id, 'assessment', assessment(50)))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
    const { version } = await privileged.branch.findUniqueOrThrow({ where: { id: branchA } });
    expect((await http().patch(`/api/v1/branches/${branchA}`).set(auth(token.doctor)).send({ abortionCareEnabled: true, version })).status).toBe(403);
    ok(await setBranch(true));
    expect(await read(token.doctor, id)).toMatchObject({ visible: true, canStart: true, minor: false, record: null });
    // Lượt không phải Sản phụ khoa, người bệnh nam: không có.
    const general = await visit(await createPatient(), { specialty: 'general' });
    expect(await read(token.doctor, general)).toMatchObject({ visible: false });
    expect(outcome(await save(general, 'assessment', assessment(50)))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
    expect(await read(token.doctor, await visit(await createPatient('1990-01-01', 'male')))).toMatchObject({ visible: false });
  });

  describe('trọn ca dùng thuốc', () => {
    it('đi đủ 5 bước, ký, đóng thai kỳ, ghi tiền sử, PARA cộng đúng, bất biến rồi đính chính', async () => {
      const patientId = await createPatient();
      const episode = ok<{ items: { id: string }[] }>(await post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ thử', openedOn: today, dating: { method: 'LMP', referenceOn: daysAgo(50), referenceDays: null, embryoDay: null } })).items[0]!;
      const id = await visit(patientId);
      expect((await read(token.doctor, id)).suggestion).toEqual({ lmpOn: daysAgo(50), ultrasoundOn: null, ultrasoundDays: null });

      let r = saved(await save(id, 'assessment', assessment(50)));
      expect(r).toMatchObject({ access: 'FULL', status: 'OPEN', method: 'MEDICAL', gestationalDays: 50, episodeTitle: 'Thai kỳ thử', steps: { ASSESSMENT: true, COUNSELING: false, CONSENT: false, PERFORM: false, RESULT: false } });
      expect(r.blockers).toHaveLength(2);
      // Chưa tư vấn, chưa ký cam kết: không ghi được lần dùng thuốc, không ghi được kết quả.
      const early = await save(id, 'medication', medication([dose('MIFEPRISTONE', 1)]), r.version);
      expect(outcome(early)).toEqual([409, 'ABORTION_NOT_ALLOWED']);
      expect(early.body.error.message).toContain('Người bệnh chưa ký giấy cam kết.');
      expect(outcome(await save(id, 'review', review(), r.version))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);

      const byNurse = ok<AbortionEncounterResponse>(await support(token.nurse, id, 'counseling', counseling(), r.version));
      expect(byNurse.record).toMatchObject({ access: 'SUPPORT', counseling: { counselorName: 'User nurse' }, steps: { COUNSELING: true } });
      r = full(await read(token.doctor, id));
      expect(outcome(await save(id, 'consent', consent(), r.version - 1))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      r = saved(await save(id, 'consent', consent(), r.version));
      expect(r.blockers).toEqual([]);
      r = saved(await save(id, 'medication', medication([dose('MIFEPRISTONE', 1)]), r.version));
      expect(r).toMatchObject({ performedOn: today, followUpOn: daysAgo(-14), steps: { PERFORM: true } });
      // Đã thực hiện: không đổi phương pháp, không bỏ cam kết, không dừng hồ sơ.
      expect(outcome(await save(id, 'assessment', assessment(50), r.version))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
      expect(outcome(await save(id, 'consent', consent({ patientSigned: false, patientSignedAt: null }), r.version))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
      expect(outcome(await post(token.doctor, url(id, '/cancel'), { reason: 'x', version: r.version }))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);

      expect((await read(token.doctor, id)).para).toEqual({ before: '0-0-0-0', after: '0-0-1-0' });
      expect(outcome(await post(token.doctor, url(id, '/sign'), { data: review({ expelledOn: null }), version: r.version }))).toEqual([400, 'OBGYN_INVALID']);
      const draft = saved(await save(id, 'review', review(), r.version));
      expect(draft).toMatchObject({ status: 'OPEN', content: { reviews: [], draftReview: { outcome: 'COMPLETE' } } });
      const done = saved(await post(token.doctor, url(id, '/sign'), { data: review(), version: draft.version }));
      expect(done).toMatchObject({ status: 'COMPLETED', signedByName: 'User doctor', content: { reviews: [{ outcome: 'COMPLETE', reviewedOn: today }], draftReview: null } });

      const [closed] = ok<{ items: object[] }>(await get(token.doctor, `/patients/${patientId}/care-episodes`)).items;
      expect(closed).toMatchObject({ id: episode.id, outcome: 'ABORTION', abortionMethod: 'MEDICAL', closedOn: today });
      const history = ok<{ item: { para: object; pregnancies: object[] } }>(await get(token.doctor, `/patients/${patientId}/obgyn-history`)).item;
      expect(history.para).toEqual({ term: 0, preterm: 0, abortion: 1, living: 0 });
      expect(history.pregnancies).toEqual([expect.objectContaining({ outcome: 'ABORTION', abortionMethod: 'MEDICAL', gestationalWeeks: 7, restricted: true, careEpisodeId: episode.id })]);

      expect(outcome(await save(id, 'medication', medication([dose('MIFEPRISTONE', 1)]), done.version))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
      const row = await privileged.abortionRecord.findUniqueOrThrow({ where: { id: done.id } });
      await expect(privileged.abortionRecord.update({ where: { id: done.id }, data: { method: 'VACUUM' } })).rejects.toThrow(/đã ký/);
      const amend = (section: string, data: object, extra: object = {}) => post(token.doctor, url(id, '/amend'), { section, data, version: done.version, amendmentReason: 'Ghi thiếu', ...extra });
      expect((await amend('review', review(), { amendmentReason: ' ' })).status).toBe(400);
      expect(outcome(await amend('review', review({ outcome: 'INCOMPLETE', management: 'VACUUM', followUpOn: today })))).toEqual([400, 'OBGYN_INVALID']);
      expect(outcome(await amend('medication', medication([dose('MIFEPRISTONE', 49)])))).toEqual([400, 'OBGYN_INVALID']);
      const amended = saved(await amend('review', review({ ultrasound: 'Không còn hình ảnh sót' })));
      expect(amended).toMatchObject({ status: 'COMPLETED', amendmentReason: 'Ghi thiếu', content: { reviews: [{ ultrasound: 'Không còn hình ảnh sót' }] } });
      expect(amended.id).not.toBe(done.id);
      expect(await privileged.abortionRecord.findUniqueOrThrow({ where: { id: done.id } })).toMatchObject({ content: row.content, deletedReason: 'amended' });
      expect(ok<{ item: { pregnancies: object[] } }>(await get(token.doctor, `/patients/${patientId}/obgyn-history`)).item.pregnancies).toHaveLength(1);

      // Nhật ký không lộ nội dung.
      const audits = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityId: { in: [done.id, amended.id, episode.id] } } }), (_k, v) => (typeof v === 'bigint' ? String(v) : v));
      expect(audits).toContain('abortion_record.signed');
      expect(audits).not.toMatch(/MEDICAL|COMPLETE"|Không còn hình ảnh/);
    });

    it('chưa có hồ sơ thai kỳ và PARA gõ tay: vẫn cộng đúng, không mất số cũ', async () => {
      const patientId = await createPatient();
      const { id, r } = await performed(patientId);
      const empty = { menarcheAge: null, cycleMinDays: null, cycleMaxDays: null, periodDays: null, flow: null, dysmenorrhea: null, lastPeriodOn: null, lastPeriodUnknown: false, menopausal: false, menopauseAge: null, contraceptionCurrent: null, contraceptionPast: null, surgeries: null, gynecologicalDiseases: null };
      ok(await put(token.doctor, `/patients/${patientId}/obgyn-history`, { ...empty, manualPara: { term: 1, preterm: 0, abortion: 0, living: 1 }, pregnancies: [], sawRestricted: true }));
      expect((await read(token.doctor, id)).para).toEqual({ before: '1-0-0-1', after: '1-0-1-1' });
      ok(await post(token.doctor, url(id, '/sign'), { data: review(), version: r.version }));
      expect(ok<{ item: { para: object } }>(await get(token.doctor, `/patients/${patientId}/obgyn-history`)).item.para).toEqual({ term: 1, preterm: 0, abortion: 1, living: 1 });
      expect(ok<{ items: object[] }>(await get(token.doctor, `/patients/${patientId}/care-episodes`)).items).toEqual([expect.objectContaining({ outcome: 'ABORTION', closedOn: today })]);
    });
  });

  describe('điều kiện thực hiện', () => {
    it('đúng 12 tuần 0 ngày còn làm được, hơn một ngày thì chỉ chuyển tuyến; chống chỉ định thuốc', async () => {
      const id = await visit(await createPatient());
      expect(outcome(await save(id, 'assessment', assessment(85, { method: 'VACUUM', noneOfAbove: false })))).toEqual([409, 'ABORTION_NOT_ALLOWED']);
      expect((await save(id, 'assessment', assessment(50, { contraindications: ['ADRENAL'], noneOfAbove: false }))).status).toBe(400);
      expect((await save(id, 'assessment', assessment(50, { noneOfAbove: false }))).status).toBe(400);
      expect(outcome(await save(id, 'assessment', assessment(-1)))).toEqual([400, 'OBGYN_INVALID']);
      let r = saved(await save(id, 'assessment', assessment(84, { method: 'VACUUM', noneOfAbove: false })));
      expect(r).toMatchObject({ method: 'VACUUM', gestationalDays: 84 });
      // Mở lại lần hai khi đang có hồ sơ: xung đột, không ghi đè.
      expect(outcome(await save(id, 'assessment', assessment(50)))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      r = saved(await post(token.doctor, url(id, '/cancel'), { reason: 'Người bệnh đổi ý', version: r.version }).then(() => save(id, 'assessment', assessment(93, { method: 'TRANSFER', transferTo: 'Bệnh viện Từ Dũ', noneOfAbove: false }))));
      expect(r).toMatchObject({ status: 'TRANSFERRED', method: 'TRANSFER', content: { assessment: { transferTo: 'Bệnh viện Từ Dũ' } } });
      expect(r.signedAt).not.toBeNull();
    });

    it('dưới 18 tuổi: thiếu người giám hộ hoặc đơn thì chặn; số căn cước mã hoá trong cơ sở dữ liệu', async () => {
      const id = await visit(await createPatient(`${Number(today.slice(0, 4)) - 16}-01-01`));
      let r = saved(await save(id, 'assessment', assessment(50)));
      expect((await read(token.doctor, id)).minor).toBe(true);
      r = full(ok(await support(token.doctor, id, 'counseling', counseling(), r.version)));
      const guardian = { fullName: 'Trần Thị Thử', relationship: 'Mẹ', idNumber: '079180000123', phone: '0900000021', present: true };
      r = saved(await save(id, 'consent', consent({ guardian }), r.version));
      expect(r.blockers).toEqual(['Thiếu đơn cam kết của người giám hộ.']);
      expect(outcome(await save(id, 'medication', medication([dose('MIFEPRISTONE', 1)]), r.version))).toEqual([409, 'ABORTION_NOT_ALLOWED']);
      r = saved(await save(id, 'consent', consent({ guardian: { ...guardian, present: false }, guardianSigned: true, guardianSignedAt: minutesAgo(4) }), r.version));
      expect(r.blockers).toEqual(['Thiếu thông tin hoặc sự có mặt của người giám hộ.']);
      r = saved(await save(id, 'consent', consent({ guardian, guardianSigned: true, guardianSignedAt: minutesAgo(4) }), r.version));
      expect(r.content.consent?.guardian?.idNumber).toBe('079180000123');
      expect(JSON.stringify((await privileged.abortionRecord.findUniqueOrThrow({ where: { id: r.id } })).content)).not.toContain('079180000123');
      saved(await save(id, 'medication', medication([dose('MIFEPRISTONE', 1)]), r.version));
    });

    it('hút chân không: điều dưỡng ghi theo dõi, đủ 30 phút mới cho về; chưa hoàn toàn thì hồ sơ vẫn mở và hút lại không mất lần trước', async () => {
      const patientId = await createPatient();
      const id = await visit(patientId);
      let r = saved(await save(id, 'assessment', assessment(77, { method: 'VACUUM', noneOfAbove: false })));
      r = full(ok(await support(token.doctor, id, 'counseling', counseling(), r.version)));
      r = saved(await save(id, 'consent', consent(), r.version));
      const observation = { observedAt: minutesAgo(20), pulse: 84, bpSystolic: 112, bpDiastolic: 70, bleeding: 'LIGHT', pain: 'MILD' };
      expect(outcome(await support(token.nurse, id, 'observation', observation, r.version))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
      expect(outcome(await save(id, 'medication', medication([dose('MIFEPRISTONE', 1)]), r.version))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
      expect(outcome(await save(id, 'procedure', procedure({ doctorId: nurseId }), r.version))).toEqual([400, 'OBGYN_INVALID']);
      r = saved(await save(id, 'procedure', procedure(), r.version));
      expect(outcome(await save(id, 'procedure', procedure({ dischargedAt: minutesAgo(1) }), r.version))).toEqual([400, 'OBGYN_INVALID']);
      const nurseView = ok<AbortionEncounterResponse>(await support(token.nurse, id, 'observation', observation, r.version));
      expect(nurseView.record).toMatchObject({ access: 'SUPPORT', observations: [{ byName: 'User nurse', pulse: 84 }] });
      expect(outcome(await save(id, 'procedure', procedure({ dischargedAt: minutesAgo(20) }), nurseView.record!.version))).toEqual([400, 'OBGYN_INVALID']);
      r = saved(await save(id, 'procedure', procedure({ dischargedAt: minutesAgo(1) }), nurseView.record!.version));
      r = saved(await save(id, 'review', review({ outcome: 'INCOMPLETE', expelledOn: null, management: 'VACUUM', followUpOn: daysAgo(-7) }), r.version));
      expect(r).toMatchObject({ status: 'OPEN', method: 'VACUUM', followUpOn: daysAgo(-7), steps: { PERFORM: false }, content: { procedure: null, observations: [], pastProcedures: [{ observations: [{ pulse: 84 }] }], reviews: [{ outcome: 'INCOMPLETE' }] } });
      expect(outcome(await post(token.doctor, url(id, '/sign'), { data: review({ expelledOn: null }), version: r.version }))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
      r = saved(await save(id, 'procedure', procedure({ startedAt: minutesAgo(10), endedAt: minutesAgo(5) }), r.version));
      r = saved(await post(token.doctor, url(id, '/sign'), { data: review({ expelledOn: null }), version: r.version }));
      expect(r.status).toBe('COMPLETED');
      expect(ok<{ item: { pregnancies: object[] } }>(await get(token.doctor, `/patients/${patientId}/obgyn-history`)).item.pregnancies).toEqual([expect.objectContaining({ abortionMethod: 'SURGICAL', gestationalWeeks: 11 })]);
    });
  });

  describe('rò rỉ và phân quyền', () => {
    it('lễ tân, xét nghiệm, quản trị, bác sĩ chưa khám, chi nhánh khác, công ty khác: không thấy gì; mở khẩn thì thấy và có nhật ký', async () => {
      const patientId = await createPatient();
      const { id, r } = await performed(patientId);
      for (const t of [token.rec, token.lab]) {
        const res = await get(t, url(id));
        expect(res.status === 403 || ok<AbortionEncounterResponse>(res).visible === false).toBe(true);
        expect(JSON.stringify(res.body)).not.toMatch(SECRET);
      }
      for (const t of [token.admin, token.doctorOther]) {
        const res = await get(t, url(id));
        expect(ok(res)).toMatchObject({ visible: false, record: null, staff: [], para: null });
        expect(ok(await get(t, `/patients/${patientId}/abortion-records`))).toEqual({ hasHidden: true, items: [] });
      }
      for (const t of [token.doctorB, token.tenantB]) expect((await get(t, url(id))).status).toBe(404);
      expect((await get(token.tenantB, `/patients/${patientId}/abortion-records`)).status).toBe(404);
      // Ghi: đủ mọi đường, không ai ngoài bác sĩ điều trị và điều dưỡng (phần của mình) ghi được.
      const writes: [string, string, object][] = [
        ['put', '', { section: 'medication', data: medication([dose('MIFEPRISTONE', 1)]), version: r.version }],
        ['put', '/support', { section: 'counseling', data: counseling(), version: r.version }],
        ['post', '/sign', { data: review(), version: r.version }],
        ['post', '/amend', { section: 'review', data: review(), version: r.version, amendmentReason: 'x' }],
        ['post', '/cancel', { reason: 'x', version: r.version }],
      ];
      const call = (t: string, [method, tail, body]: (typeof writes)[number]) => (method === 'put' ? put : post)(t, url(id, tail), body);
      for (const w of writes) {
        for (const t of [token.rec, token.lab, token.admin]) expect((await call(t, w)).status).toBe(403);
        for (const t of [token.doctorOther, token.doctorB, token.tenantB]) expect((await call(t, w)).status).toBe(404);
        if (w[1] !== '/support') expect((await call(token.nurse, w)).status).toBe(403);
      }
      // Điều dưỡng: chỉ tư vấn và theo dõi.
      const nurseBody = await get(token.nurse, url(id));
      expect(ok<AbortionEncounterResponse>(nurseBody)).toMatchObject({ visible: true, canEdit: false, canSupport: true, para: null, suggestion: null, record: { access: 'SUPPORT' } });
      expect(JSON.stringify(nurseBody.body)).not.toMatch(/MEDICAL|gestationalDays|consent"|doses|followUpOn/);
      expect(ok(await get(token.nurse, `/patients/${patientId}/abortion-records`))).toEqual({ hasHidden: true, items: [] });

      expect((await post(token.doctorOther, '/break-glass', { entityType: 'restricted_info', entityId: patientId, reason: 'Cấp cứu', password })).status).toBeLessThan(300);
      expect(full(await read(token.doctorOther, id))).toMatchObject({ method: 'MEDICAL' });
      expect(await privileged.auditLog.count({ where: { tenantId: tenantA, action: 'break_glass.access', entityId: patientId } })).toBeGreaterThan(0);
      expect(ok<{ items: object[] }>(await get(token.doctorOther, `/patients/${patientId}/abortion-records`)).items).toHaveLength(1);

      // Người bệnh sang chi nhánh khác: hồ sơ đang mở thì không mở thêm được.
      const other = await visit(patientId, { at: { rec: token.recB, doctor: token.doctorB, doctorId: doctorBId } });
      expect(outcome(await save(other, 'assessment', assessment(50), undefined, token.doctorB))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
    });

    it('danh sách chờ khám lại: chỉ người xem được; thai phụ rời danh sách theo dõi thai kỳ; ghi cuộc gọi', async () => {
      const patientId = await createPatient();
      ok(await post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: today }));
      const inPregnancyList = async () => ok<{ items: { patientId: string }[] }>(await get(token.rec, '/pregnancy-follow-ups?tab=all&limit=100')).items.some((i) => i.patientId === patientId);
      expect(await inPregnancyList()).toBe(true);
      const { r } = await performed(patientId);
      expect(await inPregnancyList()).toBe(false);
      await privileged.abortionRecord.update({ where: { id: r.id }, data: { followUpOn: new Date(daysAgo(2)) } });
      const list = async (t: string, tab: string) => ok<{ items: { id: string }[]; counts: { overdue: number } }>(await get(t, `/abortion-follow-ups?tab=${tab}`));
      expect((await list(token.doctor, 'overdue')).items.map((i) => i.id)).toContain(r.id);
      expect((await list(token.doctor, 'upcoming')).items.map((i) => i.id)).not.toContain(r.id);
      for (const t of [token.rec, token.nurse, token.doctorOther, token.doctorB]) {
        const other = await list(t, 'all');
        expect(other.items.map((i) => i.id)).not.toContain(r.id);
        expect((await get(t, `/abortion-follow-ups/${r.id}/contacts`)).status).toBe(404);
        expect((await post(t, `/abortion-follow-ups/${r.id}/contacts`, { result: 'NO_ANSWER', callBackOn: null, note: null })).status).toBe(404);
      }
      expect([403, 404]).toContain((await get(token.tenantB, `/abortion-follow-ups/${r.id}/contacts`)).status);
      expect(ok<{ items: object[] }>(await post(token.doctor, `/abortion-follow-ups/${r.id}/contacts`, { result: 'NO_ANSWER', callBackOn: null, note: 'Gọi 2 lần' })).items).toEqual([expect.objectContaining({ result: 'NO_ANSWER', note: 'Gọi 2 lần', byName: 'User doctor' })]);
      expect((await list(token.doctor, 'overdue')).items.find((i) => i.id === r.id)).toMatchObject({ lastContact: { result: 'NO_ANSWER', contactedOn: today } });
    });

    it('ảnh giấy cam kết: chỉ người xem được thấy, sửa, xoá, gắn vào hồ sơ; không đính tệp thường', async () => {
      const patientId = await createPatient();
      const id = await visit(patientId);
      let r = saved(await save(id, 'assessment', assessment(50)));
      const doc = await upload(token.doctor, patientId, 'cam-ket.jpg', true);
      const plain = await upload(token.doctor, patientId, 'thuong.jpg', false);
      expect(outcome(await save(id, 'consent', consent({ documentIds: [plain.id] }), r.version))).toEqual([400, 'OBGYN_INVALID']);
      r = saved(await save(id, 'consent', consent({ documentIds: [doc.id] }), r.version));
      expect(r.documents).toEqual([expect.objectContaining({ id: doc.id, name: 'cam-ket.jpg' })]);
      const listed = async (t: string) => ok<{ items: { id: string }[]; summary: { total: number } }>(await get(t, `/patients/${patientId}/documents`));
      expect((await listed(token.doctor)).items.map((i) => i.id).sort()).toEqual([doc.id, plain.id].sort());
      for (const t of [token.admin, token.nurse, token.doctorOther]) {
        const seen = await listed(t);
        expect(seen.items.map((i) => i.id)).toEqual([plain.id]);
        expect(seen.summary.total).toBe(1);
        const patch = await http().patch(`/api/v1/patients/${patientId}/documents/${doc.id}`).set(auth(t)).send({ note: 'x', version: doc.version });
        const remove = await http().delete(`/api/v1/patients/${patientId}/documents/${doc.id}`).query({ version: doc.version, reason: 'Tải nhầm tệp' }).set(auth(t));
        const thumb = await http().post(`/api/v1/patients/${patientId}/documents/${doc.id}/thumbnail`).set(auth(t)).attach('thumbnail', JPG, 't.jpg');
        for (const res of [patch, remove, thumb]) expect([403, 404]).toContain(res.status);
      }
    });

    it('tên hiển thị kín: chỉ quản trị thấy tên thật; hàng đợi, hoá đơn dùng tên kín dù máy trạm gửi tên thật', async () => {
      const created = ok<{ id: string; code: string; version: number }>(await post(token.admin, '/reference-catalog', { category: 'EXAM_TYPE', name: 'Phá thai bằng thuốc', sortOrder: 0, discreetName: 'Thủ thuật phụ khoa' }));
      type Item = { code: string; name: string; discreetName: string | null };
      const find = async (t: string) => ok<{ items: Item[] }>(await get(t, '/reference-catalog/EXAM_TYPE')).items.find((i) => i.code === created.code);
      expect(await find(token.admin)).toMatchObject({ name: 'Phá thai bằng thuốc', discreetName: 'Thủ thuật phụ khoa' });
      for (const t of [token.rec, token.doctor, token.nurse]) expect(await find(t)).toMatchObject({ name: 'Thủ thuật phụ khoa', discreetName: null });
      const id = await visit(await createPatient(), { service: created.code, serviceName: 'Phá thai bằng thuốc' });
      const invoice = await get(token.rec, `/billing/invoices/${id}`);
      expect(invoice.status).toBe(200);
      expect(JSON.stringify(invoice.body)).toContain('Thủ thuật phụ khoa');
      const queue = await get(token.rec, '/reception');
      for (const res of [invoice, queue]) expect(JSON.stringify(res.body)).not.toMatch(/phá thai/i);
      const patch = await http().patch(`/api/v1/reference-catalog/${created.id}`).set(auth(token.admin)).send({ discreetName: null, version: created.version });
      expect(ok<Item>(patch).discreetName).toBeNull();
    });

    it('thu hồi quyền ghi thì hết ghi được ngay; tắt công tắc: hồ sơ đã thực hiện vẫn làm nốt, hồ sơ chưa thực hiện thì dừng lại', async () => {
      const running = await performed(await createPatient());
      const waiting = await visit(await createPatient());
      let w = saved(await save(waiting, 'assessment', assessment(50)));
      w = full(ok(await support(token.doctor, waiting, 'counseling', counseling(), w.version)));
      w = saved(await save(waiting, 'consent', consent(), w.version));
      ok(await setBranch(false));
      expect(outcome(await save(waiting, 'medication', medication([dose('MIFEPRISTONE', 1)]), w.version))).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
      const next = saved(await save(running.id, 'medication', medication([dose('MIFEPRISTONE', 1), dose('MISOPROSTOL', 0)]), running.r.version));
      expect(next.content.doses).toHaveLength(2);
      ok(await setBranch(true));

      const grant = await privileged.rolePermission.findFirstOrThrow({ where: { tenantId: tenantA, role: { name: 'doctor' }, permission: { module: 'abortion_record', action: 'update' }, deletedAt: null } });
      await privileged.rolePermission.update({ where: { id: grant.id }, data: { deletedAt: new Date() } });
      expect((await save(running.id, 'medication', medication([]), next.version)).status).toBe(403);
      expect(await read(token.doctor, running.id)).toMatchObject({ visible: true, canEdit: false });
      await privileged.rolePermission.update({ where: { id: grant.id }, data: { deletedAt: null } });
    });
  });

  it('gộp hồ sơ: hồ sơ đi theo; cả hai cùng đang mở thì báo lỗi, không nêu tên và không đổi gì', async () => {
    const [source, target, third] = [await createPatient(), await createPatient(), await createPatient()];
    await performed(source);
    await performed(third);
    ok(await post(token.admin, '/patients/merge', { sourceId: source, targetId: target }));
    expect(ok<{ items: object[] }>(await get(token.doctor, `/patients/${target}/abortion-records`)).items).toHaveLength(1);
    const both = await post(token.admin, '/patients/merge', { sourceId: third, targetId: target });
    expect(outcome(both)).toEqual([409, 'ABORTION_RECORD_CONFLICT']);
    expect(both.body.error.message).not.toMatch(/phá thai/i);
    expect((await privileged.patient.findUniqueOrThrow({ where: { id: third } })).mergedIntoId).toBeNull();
  });

  it('hai người cùng mở hồ sơ: đúng một người được', async () => {
    const id = await visit(await createPatient());
    const both = await Promise.all([save(id, 'assessment', assessment(50)), save(id, 'assessment', assessment(50))]);
    expect(both.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});
