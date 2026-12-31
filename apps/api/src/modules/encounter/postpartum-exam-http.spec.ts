import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import ExcelJS from 'exceljs';
import { PrismaClient } from '@prisma/client';
import { addDaysToDateString, getVietnamDateString } from '@nexamed/core';
import type {
  CareEpisode,
  GynCareResponse,
  ListPostpartumContactsResponse,
  ListPostpartumFollowUpsResponse,
  ListPostpartumVisitsResponse,
  ObgynGynecologyReport,
  ObgynPregnancyList,
  ObgynPregnancyReport,
  ObgynQualityReport,
  PostpartumExamContent,
  PostpartumExamResponse,
} from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedReferenceCatalogForTenant } from '../../infrastructure/persistence/seed-reference-catalog';

const BY = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);

/** HTTP e2e — Khám sau sinh và báo cáo Sản phụ khoa S9 (docs/DECISIONS.md #370): gắn hồ sơ đã sinh, phiếu, sàng lọc trầm cảm bị che, chặn hoàn tất, danh sách gọi, báo cáo; từng vai trò, công ty và chi nhánh khác. */
describe('HTTP e2e — Khám sau sinh S9', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const today = getVietnamDateString();
  const daysAgo = (n: number) => addDaysToDateString(today, -n)!;

  let tenantA: string;
  let doctorId: string;
  let doctorBId: string;
  const token = { admin: '', doctor: '', doctorB: '', rec: '', recB: '', nurse: '', lab: '', tenantB: '' };

  type Res = { status: number; body: { data?: unknown; error?: { code?: string; message?: string } } };
  const get = (t: string, url: string) => http().get(`/api/v1${url}`).set(authed(t));
  const post = (t: string, url: string, body: object = {}) => http().post(`/api/v1${url}`).set(authed(t)).send(body);
  const put = (t: string, url: string, body: object) => http().put(`/api/v1${url}`).set(authed(t)).send(body);
  const patch = (t: string, url: string, body: object) => http().patch(`/api/v1${url}`).set(authed(t)).send(body);
  const outcome = (res: Res) => [res.status, res.body.error?.code];
  const ok = <T>(res: Res): T => {
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    return res.body.data as T;
  };

  async function createPatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    return (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-PP-${n}`, fullName: `Mẹ thử ${n}`, dob: new Date('1994-05-10'), gender: 'female', phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...BY } })).id;
  }
  const episodes = (patientId: string, t = token.doctor) => get(t, `/patients/${patientId}/care-episodes`).then((r) => ok<{ items: CareEpisode[] }>(r).items);

  /** Người bệnh có thai kỳ theo dõi tại đây, đã sinh `days` ngày trước. */
  async function delivered(days: number, { infants = [{ weightGram: 3150, living: true }], deliveryMethod = 'CESAREAN', closed = {} as object } = {}): Promise<{ patientId: string; episode: CareEpisode }> {
    const patientId = await createPatient();
    const [open] = ok<{ items: CareEpisode[] }>(
      await post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ thử', openedOn: daysAgo(days + 200), dating: { method: 'LMP', referenceOn: daysAgo(days + 275), referenceDays: null, embryoDay: null } }),
    ).items;
    const fetus = infants.length > 1 ? ok<{ items: CareEpisode[] }>(await post(token.doctor, `/patients/${patientId}/care-episodes/${open!.id}/pregnancy`, { fetusCount: infants.length, chorionicity: null, note: null, version: open!.version })).items[0]! : open!;
    const [episode] = ok<{ items: CareEpisode[] }>(
      await post(token.doctor, `/patients/${patientId}/care-episodes/${open!.id}/close`, { outcome: 'TERM', closedOn: daysAgo(days), deliveryMethod, birthPlace: 'Bệnh viện khác', infants, version: fetus.version, ...closed }),
    ).items;
    return { patientId, episode: episode! };
  }

  const place = { rec: '', doctor: '', doctorId: '' };
  async function visit(patientId: string, { start = true, at = place } = {}): Promise<string> {
    const { id } = ok<{ id: string }>(
      await post(at.rec, '/reception/direct', {
        patientId, doctorId: at.doctorId, specialty: 'obstetric', checkedInAt: new Date().toISOString(), receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL',
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
      }),
    );
    if (start) await begin(id, at);
    return id;
  }
  async function begin(id: string, at = place) {
    ok(await post(at.rec, `/billing/invoices/${id}/pay`, { method: 'CASH', version: 1 }));
    ok(await post(at.doctor, `/encounters/${id}/start`, { version: 1 }));
  }
  async function prepare(id: string) {
    const blank = { content: '' };
    ok(await put(token.doctor, `/encounters/${id}/clinical-note`, { reasonForVisit: { content: 'Khám sau sinh' }, illnessProgress: blank, preliminaryDiagnosis: { content: 'Hậu sản thường' }, generalExam: blank, regionalExam: blank, plan: blank }));
    ok(await put(token.doctor, `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00.0', type: 'PRIMARY' }] }));
  }
  async function complete(id: string) {
    const { encounter } = ok<{ encounter: { version: number } }>(await get(token.doctor, `/encounters/${id}/consultation`));
    return post(token.doctor, `/encounters/${id}/complete`, { version: encounter.version });
  }

  const url = (id: string) => `/encounters/${id}/postpartum-exam`;
  const exam = async (id: string, t = token.doctor) => ok<PostpartumExamResponse>(await get(t, url(id)));
  const content = (birth: PostpartumExamResponse['birth'], extra: Partial<PostpartumExamContent> = {}): PostpartumExamContent => ({
    involution: 'NOT_PALPABLE', lochia: 'ENDED', wound: 'DRY', breast: 'NORMAL', excretion: 'NORMAL', feeding: 'BREAST',
    infants: birth!.infants.filter((b) => b.living).map((b) => ({ infantId: b.id, weightGram: 4900, suckling: 'GOOD' as const, cord: 'FALLEN' as const, jaundice: 'NONE' as const })),
    conclusion: 'Hậu sản ổn định', contraception: 'DONE', action: null, actionNote: '', ...extra,
  });
  const vitals = (id: string, extra: object = {}) => post(token.nurse, `/reception/encounters/${id}/vital-signs`, { temperatureC: 36.8, bpSystolic: 115, bpDiastolic: 75, weightGram: 56_000, ...extra });
  const screen = (id: string, body: object, t = token.nurse) => put(t, `/encounters/${id}/postpartum-screening`, { lowMood: null, lowInterest: null, epds: null, notifiedDoctorId: null, ...body });
  const answers = [1, 1, 2, 2, 1, 2, 2, 2, 1, 0];
  const epds = (extra: object = {}) => ({ answers, total: 14, item10: 0, documentId: null, ...extra });
  const followUps = async (t: string, q = '') => ok<ListPostpartumFollowUpsResponse>(await get(t, `/postpartum-follow-ups?limit=200&q=${encodeURIComponent(q)}`));
  const codeOf = async (patientId: string) => (await privileged.patient.findFirstOrThrow({ where: { id: patientId } })).patientCode;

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
    fixture = await createTwoTenantFixture(privileged, 'Khám sau sinh e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const id of [tenantA, fixture.tenantB.id]) await seedDefaultRolesForTenant(privileged, id, SYSTEM_TEST_ACTOR);
    await seedReferenceCatalogForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
    const branchA = await getDefaultBranchId(privileged, tenantA);
    await privileged.branch.update({ where: { id: branchA }, data: { enabledSpecialties: ['general', 'obstetric'] } });
    const branchB = (await privileged.branch.create({ data: { tenantId: tenantA, code: 'CN00002', name: 'Chi nhánh hai', isDefault: false, enabledSpecialties: ['obstetric'], ...BY } })).id;
    const user = async (tenantId: string, role: string, tag: string, branches: string[]) => {
      const u = await h.createUser(tenantId, { name: role }, tag, branches);
      return { id: u.id, token: await h.login(tenantId, u.username) };
    };
    token.admin = (await user(tenantA, 'clinic_admin', 'pp-admin', [branchA])).token;
    ({ id: doctorId, token: token.doctor } = await user(tenantA, 'doctor', 'pp-doc', [branchA]));
    ({ id: doctorBId, token: token.doctorB } = await user(tenantA, 'doctor', 'pp-docB', [branchB]));
    token.nurse = (await user(tenantA, 'nurse', 'pp-nurse', [branchA])).token;
    token.rec = (await user(tenantA, 'receptionist', 'pp-rec', [branchA])).token;
    token.recB = (await user(tenantA, 'receptionist', 'pp-recB', [branchB])).token;
    token.lab = (await user(tenantA, 'lab_technician', 'pp-lab', [branchA])).token;
    token.tenantB = (await user(fixture.tenantB.id, 'clinic_admin', 'pp-tb', [])).token;
    Object.assign(place, { rec: token.rec, doctor: token.doctor, doctorId });
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('lượt mới tự gắn hồ sơ đã sinh; ghi phiếu, ký, đính chính; hồ sơ vẫn đóng', async () => {
    const { patientId, episode } = await delivered(38);
    const id = await visit(patientId);
    ok(await vitals(id));
    const first = await exam(id);
    expect(first).toMatchObject({
      applicable: true, milestoneName: 'Khám 6 tuần', item: null, alerts: [], previous: [],
      birth: { careEpisodeId: episode.id, days: 38, cesarean: true, gestationalDays: 275, infants: [{ label: null, weightGram: 3150, living: true }] },
      vitals: { temperatureC: 36.8, bpSystolic: 115, weightGram: 56_000 }, screening: { state: 'NONE' },
    });
    // Không lẫn với phiếu khám thai của cùng hồ sơ.
    expect(ok<{ applicable: boolean }>(await get(token.doctor, `/encounters/${id}/antenatal-exam`)).applicable).toBe(false);

    const saved = ok<PostpartumExamResponse>(await put(token.doctor, url(id), content(first.birth)));
    expect(saved.item).toMatchObject({ conclusion: 'Hậu sản ổn định', signedAt: null, version: 1 });
    expect(outcome(await put(token.doctor, url(id), content(first.birth)))).toEqual([409, 'CONCURRENT_MODIFICATION']);
    expect(outcome(await put(token.doctor, url(id), { ...content(first.birth, { infants: [] }), version: 1 }))).toEqual([400, 'OBGYN_INVALID']);
    ok(await put(token.doctor, url(id), { ...content(first.birth, { conclusion: 'Ổn định' }), version: 1 }));

    await prepare(id);
    ok(await complete(id));
    const signed = await exam(id);
    expect(signed.item).toMatchObject({ conclusion: 'Ổn định', signedByName: expect.any(String) });
    expect(outcome(await put(token.doctor, url(id), { ...content(first.birth), version: signed.item!.version }))).toEqual([409, 'CLINICAL_RECORD_ALREADY_SIGNED']);
    const amended = ok<PostpartumExamResponse>(await post(token.doctor, `${url(id)}/amend`, { ...content(first.birth, { conclusion: 'Sửa cân nặng bé' }), version: signed.item!.version, amendmentReason: 'Ghi nhầm' }));
    expect(amended.item).toMatchObject({ conclusion: 'Sửa cân nặng bé', amendmentReason: 'Ghi nhầm' });
    expect(await privileged.encounterPostpartumExam.count({ where: { encounterId: id } })).toBe(2);
    expect((await episodes(patientId))[0]).toMatchObject({ closedOn: daysAgo(38), outcome: 'TERM' });
    expect(ok<ListPostpartumVisitsResponse>(await get(token.doctor, `/patients/${patientId}/care-episodes/${episode.id}/postpartum-visits`)).items).toEqual([expect.objectContaining({ encounterId: id, days: 38, signed: true, conclusion: 'Sửa cân nặng bé' })]);
  });

  it('dấu hiệu nguy hiểm: không hoàn tất được khi chưa ghi hướng xử trí, kể cả chưa có phiếu', async () => {
    const { patientId } = await delivered(8);
    const id = await visit(patientId);
    ok(await vitals(id, { temperatureC: 38.6, bpSystolic: 150, bpDiastolic: 95 }));
    await prepare(id);
    expect(outcome(await complete(id))).toEqual([409, 'POSTPARTUM_ACTION_REQUIRED']);
    const { birth, alerts } = await exam(id);
    expect(alerts.map((a) => a.field)).toEqual(['temperature', 'bloodPressure']);
    const bad = content(birth, { lochia: 'FOUL' });
    expect(ok<PostpartumExamResponse>(await put(token.doctor, url(id), bad)).alerts.map((a) => a.field)).toEqual(['temperature', 'lochia', 'bloodPressure']);
    expect(outcome(await complete(id))).toEqual([409, 'POSTPARTUM_ACTION_REQUIRED']);
    expect(outcome(await put(token.doctor, url(id), { ...bad, action: 'TRANSFER', version: 1 }))).toEqual([400, 'OBGYN_INVALID']);
    ok(await put(token.doctor, url(id), { ...bad, action: 'TRANSFER', actionNote: 'Chuyển bệnh viện phụ sản', version: 1 }));
    ok(await complete(id));
  });

  it('sàng lọc trầm cảm: điều dưỡng ghi trước khi khám, người khác chỉ thấy có thông tin hạn chế, câu 10 phải báo bác sĩ', async () => {
    const { patientId } = await delivered(37);
    const id = await visit(patientId, { start: false });
    expect((await screen(id, {})).status).toBe(400);
    ok(await screen(id, { lowMood: 'YES', lowInterest: 'NO' }));
    expect((await screen(id, { epds: epds({ total: 13 }), version: 1 })).status).toBe(400);
    expect((await screen(id, { epds: { answers: null, total: 7, item10: 1, documentId: null }, version: 1 })).status).toBe(400);
    const asked = ok<PostpartumExamResponse>(await screen(id, { lowMood: 'YES', lowInterest: 'NO', epds: epds(), version: 1 }));
    expect(asked.screening).toMatchObject({ state: 'VISIBLE', item: { epds: { total: 14, level: 'HIGH', answers } }, thresholds: { watchFrom: 9, highFrom: 13 } });
    expect(asked.screening.doctors.map((d) => d.id)).toEqual([doctorId]);

    const risky = { answers: null, total: 7, item10: 1, documentId: null };
    expect(outcome(await screen(id, { epds: risky, notifiedDoctorId: doctorBId, version: 2 }))).toEqual([400, 'OBGYN_INVALID']);
    expect(outcome(await screen(id, { epds: { ...risky, documentId: patientId }, notifiedDoctorId: doctorId, version: 2 }))).toEqual([400, 'OBGYN_INVALID']);
    ok(await screen(id, { epds: risky, notifiedDoctorId: doctorId, version: 2 }));

    // Quản lý xem được phiếu nhưng không thấy điểm lẫn câu cảnh báo.
    const hidden = await exam(id, token.admin);
    expect(hidden.screening).toMatchObject({ state: 'HIDDEN', item: null });
    expect(hidden.alerts).toEqual([]);
    expect(JSON.stringify(hidden)).not.toMatch(/tự làm hại|"total"/);

    await begin(id);
    await prepare(id);
    expect((await exam(id)).alerts.map((a) => a.field)).toEqual(['selfHarm']);
    expect(outcome(await complete(id))).toEqual([409, 'POSTPARTUM_ACTION_REQUIRED']);
    const { birth } = await exam(id);
    ok(await put(token.doctor, url(id), content(birth, { action: 'TREAT', actionNote: 'Mời bác sĩ tâm thần hội chẩn' })));
    ok(await complete(id));
    expect((await exam(id, token.nurse)).screening.state).toBe('HIDDEN');
    expect((await exam(id)).screening.state).toBe('VISIBLE');
    expect(outcome(await screen(id, { lowMood: 'NO', version: 3 }))).toEqual([409, 'CLINICAL_RECORD_ALREADY_SIGNED']);
    // Nhật ký không chứa điểm hay câu trả lời.
    const logs = await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityId: id, action: { startsWith: 'postpartum_' } } });
    expect(logs.length).toBeGreaterThan(3);
    expect(JSON.stringify(logs.map((l) => l.afterJson))).not.toMatch(/epds|total|low/i);
  });

  it('nhãn "Cần gặp ngay" ở hàng đợi: chỉ bác sĩ của lượt và bác sĩ được báo thấy, hết khi phiếu đã ký', async () => {
    const { patientId } = await delivered(36);
    const id = await visit(patientId, { start: false });
    const branchA = await getDefaultBranchId(privileged, tenantA);
    const colleague = async (tag: string) => {
      const u = await h.createUser(tenantA, { name: 'doctor' }, tag, [branchA]);
      return { id: u.id, token: await h.login(tenantA, u.username) };
    };
    const [notified, other] = [await colleague('pp-doc2'), await colleague('pp-doc3')];
    type Queue = { items: { encounterId: string; needsUrgentVisit: boolean }[] };
    const flag = async (t: string) => ok<Queue>(await get(t, `/reception/list?date=${today}`)).items.find((i) => i.encounterId === id)?.needsUrgentVisit;
    expect(await flag(token.doctor)).toBe(false);
    ok(await screen(id, { epds: { answers: null, total: 7, item10: 1, documentId: null }, notifiedDoctorId: notified.id }));
    expect([await flag(token.doctor), await flag(notified.token)]).toEqual([true, true]);
    for (const t of [token.rec, token.nurse, token.admin, other.token]) expect(await flag(t)).toBe(false);
    for (const t of [token.doctorB, token.tenantB]) expect(await flag(t)).toBeUndefined();
    await begin(id);
    await prepare(id);
    ok(await put(token.doctor, url(id), content((await exam(id)).birth, { action: 'TREAT', actionNote: 'Đã gặp và tư vấn' })));
    ok(await complete(id));
    expect(await flag(token.doctor)).toBe(false);
  });

  it('mốc điểm EPDS sửa ở cấu hình, chỉ áp cho lần ghi sau', async () => {
    const { patientId } = await delivered(39);
    const id = await visit(patientId, { start: false });
    ok(await screen(id, { epds: epds() }));
    expect((await patch(token.admin, '/clinic-settings', { epdsWatchFrom: 13, epdsHighFrom: 13 })).status).toBe(400);
    ok(await patch(token.admin, '/clinic-settings', { epdsWatchFrom: 10, epdsHighFrom: 15 }));
    expect((await exam(id)).screening).toMatchObject({ item: { epds: { level: 'HIGH' } }, thresholds: { watchFrom: 10, highFrom: 15 } });
    expect(ok<PostpartumExamResponse>(await screen(id, { epds: epds(), version: 1 })).screening.item!.epds!.level).toBe('WATCH');
    ok(await patch(token.admin, '/clinic-settings', { epdsWatchFrom: 9, epdsHighFrom: 13 }));
  });

  it('sinh nơi khác: hỏi nhanh rồi tạo hồ sơ đã sinh, ghi tiền sử, gắn lượt đang khám', async () => {
    const patientId = await createPatient();
    const id = await visit(patientId);
    expect((await exam(id)).applicable).toBe(false);
    expect(outcome(await put(token.doctor, url(id), content({ infants: [] } as never)))).toEqual([409, 'POSTPARTUM_NOT_APPLICABLE']);
    const birthUrl = `/patients/${patientId}/care-episodes/birth`;
    const body = { encounterId: id, deliveredOn: daysAgo(11), deliveryMethod: 'NORMAL', gestationalWeeks: 38, birthPlace: 'Bệnh viện khác', infants: [{ weightGram: 2350, living: true }, { weightGram: 2200, living: true }] };
    expect((await post(token.doctor, birthUrl, { ...body, deliveredOn: daysAgo(-1) })).status).toBe(400);
    expect((await post(token.doctor, birthUrl, { ...body, deliveredOn: daysAgo(100) })).status).toBe(409);
    expect((await post(token.nurse, birthUrl, body)).status).toBe(403);
    ok(await post(token.doctor, birthUrl, body));
    expect((await exam(id)).birth).toMatchObject({ days: 11, gestationalDays: 266, cesarean: false, infants: [{ label: 'Bé A', weightGram: 2350 }, { label: 'Bé B', weightGram: 2200 }] });
    expect(await privileged.patientPregnancy.findMany({ where: { tenantId: tenantA, history: { patientId }, deletedAt: null } })).toEqual([expect.objectContaining({ outcome: 'TERM', gestationalWeeks: 38, infantCount: 2, livingCount: 2 })]);
  });

  it('quá 12 tuần là lượt phụ khoa thường, không tự gắn hồ sơ', async () => {
    const { patientId } = await delivered(85);
    expect((await exam(await visit(patientId))).applicable).toBe(false);
  });

  it('tránh thai: cảnh báo đang cho con bú thì phải ghi lý do vẫn dùng', async () => {
    const { patientId } = await delivered(40);
    const id = await visit(patientId);
    ok(await put(token.doctor, url(id), content((await exam(id)).birth)));
    const care = ok<GynCareResponse>(await get(token.doctor, `/patients/${patientId}/gyn-care`));
    expect(care.postpartum).toEqual({ deliveredOn: daysAgo(40), breastfeeding: true });
    const use = (extra: object = {}) => post(token.doctor, `/patients/${patientId}/contraceptive-uses`, { typeCode: 'COMBINED_PILL', startedOn: today, place: '', lotNumber: '', expiresOn: null, endedOn: null, endReason: '', note: '', ...extra });
    const blocked = await use();
    expect([...outcome(blocked), blocked.body.error?.message]).toEqual([400, 'OBGYN_INVALID', expect.stringContaining('estrogen')]);
    ok(await use({ postpartumReason: 'Không hợp vòng' }));
  });

  describe('danh sách Sau sinh', () => {
    it('ai tới hạn mà chưa khám lại; lễ tân chỉ thấy ngày hẹn; khám nơi khác và không khám nữa', async () => {
      const { patientId, episode } = await delivered(51);
      const code = await codeOf(patientId);
      const row = (await followUps(token.doctor, code)).items;
      expect(row).toEqual([expect.objectContaining({ careEpisodeId: episode.id, status: 'OVERDUE', overdueDays: 9, dueOn: daysAgo(9), lastContact: null, clinical: expect.objectContaining({ cesarean: true, days: 51, taskName: 'Khám 6 tuần' }) })]);
      const front = await followUps(token.rec, code);
      expect(front).toMatchObject({ clinical: false, items: [{ dueOn: daysAgo(9), clinical: null }] });
      expect(JSON.stringify(front)).not.toMatch(/CESAREAN|cesarean|Khám 6 tuần|deliveredOn/);

      const contacts = `/postpartum-follow-ups/${episode.id}/contacts`;
      ok(await post(token.rec, contacts, { result: 'NO_ANSWER', note: null }));
      expect((await followUps(token.nurse, code)).items[0]!.lastContact).toMatchObject({ result: 'NO_ANSWER', contactedOn: today });
      expect(ok<ListPostpartumContactsResponse>(await get(token.rec, contacts)).items).toHaveLength(1);
      ok(await post(token.rec, contacts, { result: 'STOPPED', note: 'Ở xa' }));
      expect((await followUps(token.doctor, code)).items).toEqual([]);
      expect((await post(token.rec, contacts, { result: 'BOOKED', note: null })).status).toBe(404);
    });

    it('sẩy thai và lần sinh không còn bé sống không vào danh sách; đã khám tuần đầu thì chờ mốc 6 tuần', async () => {
      const lost = await delivered(45, { closed: { outcome: 'MISCARRIAGE', deliveryMethod: null, birthPlace: null, infants: [] } });
      const stillborn = await delivered(45, { infants: [{ weightGram: 900, living: false }] });
      for (const p of [lost, stillborn]) expect((await followUps(token.doctor, await codeOf(p.patientId))).items).toEqual([]);
      const { patientId } = await delivered(6);
      const code = await codeOf(patientId);
      expect((await followUps(token.doctor, code)).items[0]).toMatchObject({ status: 'DUE', clinical: { taskName: 'Khám tuần đầu' } });
      await visit(patientId);
      expect((await followUps(token.doctor, code)).items[0]).toMatchObject({ status: 'UPCOMING', clinical: { taskName: 'Khám 6 tuần', lastVisitName: 'Khám tuần đầu' } });
    });
  });

  it('quyền và cô lập: lễ tân, xét nghiệm không thấy phiếu; công ty khác và chi nhánh khác là 404', async () => {
    const { patientId, episode } = await delivered(36);
    const id = await visit(patientId);
    ok(await screen(id, { lowMood: 'YES' }));
    const { birth } = await exam(id);
    const visits = `/patients/${patientId}/care-episodes/${episode.id}/postpartum-visits`;
    for (const t of [token.rec, token.lab]) {
      expect((await get(t, url(id))).status).toBe(403);
      expect((await get(t, visits)).status).toBe(403);
      expect((await screen(id, { lowMood: 'NO', version: 1 }, t)).status).toBe(403);
    }
    for (const t of [token.nurse, token.admin]) expect((await put(t, url(id), content(birth))).status).toBe(403);
    expect((await screen(id, { lowMood: 'NO', version: 1 }, token.admin)).status).toBe(403);
    expect((await get(token.lab, '/postpartum-follow-ups')).status).toBe(403);

    for (const [t, saveStatus] of [[token.doctorB, 404], [token.tenantB, 403]] as const) {
      expect((await get(t, url(id))).status).toBe(404);
      expect((await put(t, url(id), content(birth))).status).toBe(saveStatus);
      expect((await get(t, `/postpartum-follow-ups/${episode.id}/contacts`)).status).toBe(404);
      expect((await post(t, `/postpartum-follow-ups/${episode.id}/contacts`, { result: 'BOOKED', note: null })).status).toBe(404);
      expect((await followUps(t, await codeOf(patientId))).items).toEqual([]);
    }
    expect((await screen(id, { lowMood: 'NO', version: 1 }, token.doctorB)).status).toBe(404);
    expect((await get(token.tenantB, visits)).status).toBe(404);
    expect((await exam(id)).screening.item).toMatchObject({ lowMood: 'YES', version: 1 });
  });

  describe('báo cáo Sản phụ khoa', () => {
    const REPORT = '/reports/obgyn';
    const period = `from=${daysAgo(60)}&to=${today}`;
    const quality = async (t: string, extra = '') => ok<ObgynQualityReport>(await get(t, `${REPORT}/quality?${period}${extra}`));

    it('thai phụ: con số khớp danh sách, chỉ của chi nhánh đang làm việc, gộp cần quyền báo cáo công ty', async () => {
      const patientId = await createPatient();
      ok(await post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: daysAgo(200), dating: { method: 'LMP', referenceOn: daysAgo(260), referenceDays: null, embryoDay: null } }));
      const [episode] = await episodes(patientId);
      ok(await post(token.doctor, `/patients/${patientId}/care-episodes/${episode!.id}/risk`, { riskFactors: [], riskOther: 'Tiền sản giật lần trước', riskLevel: 'HIGH', version: episode!.version }));
      const id = await visit(patientId);
      await privileged.encounterTreatmentPlan.create({ data: { tenantId: tenantA, encounterId: id, directions: ['FOLLOW_UP'], followUpDate: new Date(daysAgo(3)), signedAt: new Date(), signedBy: doctorId, ...BY } });
      await prepare(id);
      await privileged.encounter.update({ where: { id }, data: { status: 'COMPLETED' } });

      const report = ok<ObgynPregnancyReport>(await get(token.doctor, `${REPORT}/pregnancies`));
      expect(report.summary).toMatchObject({ highRisk: 1, overdue: 1, dueSoon: 1 });
      const list = async (query: string, t = token.doctor) => ok<ObgynPregnancyList>(await get(t, `${REPORT}/pregnancies/list?${query}`));
      for (const [kind, n] of [['ALL', report.summary.total], ['HIGH_RISK', 1], ['OVERDUE', 1], ['DUE_SOON', 1]] as const) expect((await list(`kind=${kind}`)).total).toBe(n);
      const [row] = (await list('kind=OVERDUE')).items;
      expect(row).toMatchObject({ patientId, highRisk: true, plannedOn: daysAgo(3), overdueDays: 3, gestationalDays: 260 });
      expect(JSON.stringify(row)).not.toContain('Tiền sản giật');
      expect((await list('kind=OVERDUE', token.doctorB)).items).toEqual([]);
      expect((await list('kind=OVERDUE', token.admin)).total).toBe(1);
      expect((await get(token.doctorB, `${REPORT}/pregnancies?scope=all`)).status).toBe(403);
      expect(ok<ObgynPregnancyReport>(await get(token.admin, `${REPORT}/pregnancies?scope=all`)).branchCount).toBe(2);
    });

    it('chất lượng: đếm ca sinh, khám lại, bé nhẹ cân; bỏ lần sinh nơi khác; không nêu lý do kết thúc khác', async () => {
      const before = await quality(token.admin);
      const { patientId } = await delivered(37, { infants: [{ weightGram: 2400, living: true }] });
      await visit(patientId);
      const lost = await delivered(37, { closed: { outcome: 'ABORTION', deliveryMethod: null, birthPlace: null, infants: [], abortionMethod: 'MEDICAL' } });
      await visit(lost.patientId);
      const elsewhere = await createPatient();
      const id = await visit(elsewhere);
      ok(await post(token.doctor, `/patients/${elsewhere}/care-episodes/birth`, { encounterId: id, deliveredOn: daysAgo(11), deliveryMethod: 'NORMAL', gestationalWeeks: 38, birthPlace: 'Bệnh viện khác', infants: [{ weightGram: 3000, living: true }] }));
      const after = await quality(token.admin);
      expect(after.summary).toEqual({ ...before.summary, ended: before.summary.ended + 2, births: before.summary.births + 1, postpartumReturn: before.summary.postpartumReturn + 1 });
      expect(after.lowBirthWeight).toBe(before.lowBirthWeight + 1);
      expect(after.deliveries.find((d) => d.code === 'CESAREAN')!.count).toBe(before.deliveries.find((d) => d.code === 'CESAREAN')!.count + 1);
      expect(JSON.stringify(after)).not.toMatch(/ABORTION|phá thai/i);
      expect((await quality(token.doctorB)).summary.births).toBe(0);
    });

    it('phụ khoa: tầm soát quá hạn khớp danh sách, không nêu kết quả', async () => {
      const patientId = await createPatient();
      const branchId = await getDefaultBranchId(privileged, tenantA);
      const service = ok<{ id: string }>(await post(token.admin, '/technical-services', { name: 'HPV e2e', serviceKind: 'LAB', resultType: 'NARRATIVE', isPerformedInHouse: true, prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 100_000, effectiveFrom: '2020-01-01' }] }));
      const { order } = ok<{ order: { items: { id: string }[] } }>(await put(token.doctor, `/encounters/${await visit(patientId)}/clinical-orders`, { items: [{ performance: 'IN_HOUSE', technicalServiceId: service.id, quantity: 1 }] }));
      await privileged.cervicalScreening.create({ data: { tenantId: tenantA, branchId, patientId, source: 'RESULT', orderItemId: order.items[0]!.id, method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'], performedOn: new Date(daysAgo(20)), nextAction: 'COLPOSCOPY', nextDueOn: new Date(daysAgo(5)), confirmedAt: new Date(), confirmedBy: doctorId, ...BY } });
      const report = ok<ObgynGynecologyReport>(await get(token.doctor, `${REPORT}/gynecology?${period}`));
      expect(report.summary).toEqual({ screened: 1, abnormal: 1, overdue: 1, procedures: 0 });
      const res = await get(token.doctor, `${REPORT}/gynecology/overdue`);
      expect(res.body.data).toMatchObject({ total: 1, items: [{ patientId, method: 'HPV', dueOn: daysAgo(5), overdueDays: 5 }] });
      expect(JSON.stringify(res.body)).not.toMatch(/POSITIVE|COLPOSCOPY|"16"/);
      expect(ok<{ total: number }>(await get(token.doctorB, `${REPORT}/gynecology/overdue`)).total).toBe(0);
    });

    it('quyền: chỉ quản lý và bác sĩ; bác sĩ không xem được tiền gói; công ty khác không thấy số; Excel có nhật ký', async () => {
      const paths = ['pregnancies', 'pregnancies/list', `quality?${period}`, `gynecology?${period}`, 'gynecology/overdue', `packs?${period}`];
      for (const path of paths) for (const t of [token.rec, token.nurse, token.lab]) expect((await get(t, `${REPORT}/${path}`)).status, path).toBe(403);
      for (const suffix of ['packs', 'packs/export']) expect((await get(token.doctor, `${REPORT}/${suffix}?${period}`)).status).toBe(403);
      expect((await quality(token.tenantB)).summary).toEqual({ ended: 0, births: 0, fullMilestones: 0, postpartumReturn: 0 });
      expect(ok<{ total: number }>(await get(token.tenantB, `${REPORT}/pregnancies/list`)).total).toBe(0);
      const branchB = await privileged.branch.findFirstOrThrow({ where: { tenantId: tenantA, isDefault: false } });
      expect((await get(token.tenantB, `${REPORT}/pregnancies?scope=pick&branchIds=${branchB.id}`)).status).toBe(404);

      for (const path of paths) {
        const [base, query = ''] = path.split('?');
        const res = await get(token.admin, `${REPORT}/${base}/export?${query}`).buffer(true).parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
        expect(res.status, path).toBe(200);
        const book = new ExcelJS.Workbook();
        await book.xlsx.load(res.body);
        expect(book.worksheets[0]!.rowCount, path).toBeGreaterThan(3);
      }
      expect(await privileged.auditLog.count({ where: { tenantId: tenantA, action: 'obgyn_report.exported' } })).toBe(paths.length);
    });
  });

  it('ảnh tờ trả lời EPDS là tài liệu hạn chế xem, gộp hồ sơ thì đi theo người bệnh', async () => {
    const { patientId } = await delivered(37);
    const id = await visit(patientId, { start: false });
    const upload = await http().post(`/api/v1/patients/${patientId}/documents`).set(authed(token.nurse)).field('category', 'OTHER').field('restricted', 'true').attach('file', JPG, { filename: 'to-tra-loi.jpg', contentType: 'image/jpeg' });
    const documentId = ok<{ id: string }>(upload as Res).id;
    ok(await screen(id, { epds: { answers: null, total: 5, item10: 0, documentId } }));
    const target = await createPatient();
    ok(await post(token.admin, '/patients/merge', { sourceId: patientId, targetId: target }));
    expect((await exam(id)).screening.item!.epds).toMatchObject({ total: 5, documentId });
  });
});
