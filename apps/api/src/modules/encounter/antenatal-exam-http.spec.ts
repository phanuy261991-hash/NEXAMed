import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import ExcelJS from 'exceljs';
import { getVietnamDateString } from '@nexamed/core';
import type { AntenatalExamContent, AntenatalMilestoneListResponse, AntenatalRegisterResponse, AntenatalScheduleResponse, CareEpisode, ListPregnancyFollowUpsResponse } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { seedClsResult } from '../../testing/cls-result-fixture';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedReferenceCatalogForTenant } from '../../infrastructure/persistence/seed-reference-catalog';

/**
 * HTTP e2e — Phiếu khám thai (gói Sản phụ khoa S3, docs/DECISIONS.md #362): số đo ở sinh hiệu, ghi, ký, đính chính, diễn biến; từng vai trò, công ty khác, chi nhánh khác.
 */
describe('HTTP e2e — Phiếu khám thai S3', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantA: string;
  let branchA: string;
  let branchB: string;
  let doctorId: string;
  const password = 'Test@12345';
  const today = getVietnamDateString();
  const token = { admin: '', doctor: '', doctorOther: '', doctorB: '', rec: '', nurse: '', tenantB: '' };
  const none = { referenceDays: null, embryoDay: null };

  const http = () => request(app.getHttpServer());
  const get = (t: string, url: string) => http().get(`/api/v1${url}`).set({ Authorization: `Bearer ${t}` });
  const post = (t: string, url: string, body: object) => http().post(`/api/v1${url}`).set({ Authorization: `Bearer ${t}` }).send(body);
  const outcome = (res: { status: number; body: { error?: { code?: string } } }) => [res.status, res.body.error?.code];
  const daysAgo = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const lmp = (n: number) => ({ ...none, method: 'LMP', referenceOn: daysAgo(n) });

  async function createUser(tenantId: string, roleName: string, ...branchIds: string[]) {
    const username = `e2e-an-${randomUUID()}`;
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
    const patient = await privileged.patient.create({
      data: { tenantId: tenantA, patientCode: `BN-AN-${n}`, fullName: `Mẹ thử ${n}`, dob: new Date(dob), gender, phone: `09${String(n).padStart(8, '0').slice(-8)}`, addressJson: { line1: '12 Lê Lợi', province: '79' }, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  const items = (res: { status: number; body: { data: { items: CareEpisode[] } } }, status = 200): CareEpisode[] => {
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    return res.body.data.items;
  };
  const open = async (patientId: string, extra: object = {}) => items(await post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: daysAgo(30), ...extra }), 201)[0]!;
  const put = (t: string, url: string, body: object) => http().put(`/api/v1${url}`).set({ Authorization: `Bearer ${t}` }).send(body);
  const url = (id: string) => `/encounters/${id}/antenatal-exam`;
  const ok = <T>(res: { status: number; body: { data: T } }, status = 200): T => {
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    return res.body.data;
  };
  const content: AntenatalExamContent = {
    edema: 'NONE', anemia: 'NONE', urineProtein: 'NEGATIVE', hemoglobinGPerL: 118, pelvis: null, fundalHeightMm: 140, abdominalGirthMm: null,
    fetuses: [{ name: null, heartRate: 148, presentation: null, movement: null }],
    counseling: ['DANGER_SIGNS'], counselingNote: '', conclusion: 'Thai phát triển bình thường', birthPrognosis: null, nextVisitNote: 'Siêu âm hình thái',
  };

  async function visit(patientId: string, { specialty = 'obstetric', start = true } = {}): Promise<string> {
    const { id } = ok<{ id: string }>(
      await post(token.rec, '/reception/direct', {
        patientId, doctorId, specialty, checkedInAt: new Date().toISOString(), receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL',
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
      }),
    );
    if (start) {
      await post(token.rec, `/billing/invoices/${id}/pay`, { method: 'CASH', version: 1 });
      ok(await post(token.doctor, `/encounters/${id}/start`, { version: 1 }));
    }
    return id;
  }
  async function complete(id: string) {
    const blank = { content: '' };
    ok(await put(token.doctor, `/encounters/${id}/clinical-note`, { reasonForVisit: { content: 'Khám thai' }, illnessProgress: blank, preliminaryDiagnosis: { content: 'Thai bình thường' }, generalExam: blank, regionalExam: blank, plan: blank }));
    ok(await put(token.doctor, `/encounters/${id}/diagnoses`, { diagnoses: [{ icd10Code: 'A00.0', type: 'PRIMARY' }] }));
    const detail = ok<{ encounter: { version: number } }>(await get(token.doctor, `/encounters/${id}/consultation`));
    ok(await post(token.doctor, `/encounters/${id}/complete`, { version: detail.encounter.version }));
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
    fixture = await createTwoTenantFixture(privileged, 'Antenatal exam e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const id of [tenantA, fixture.tenantB.id]) await seedDefaultRolesForTenant(privileged, id, SYSTEM_TEST_ACTOR);
    await seedReferenceCatalogForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantA);
    for (const id of [branchA, await getDefaultBranchId(privileged, fixture.tenantB.id)]) await privileged.branch.update({ where: { id }, data: { enabledSpecialties: ['obstetric', 'pediatric'] } });
    token.admin = (await createUser(tenantA, 'clinic_admin')).token;
    const created = await post(token.admin, '/branches', { name: 'Chi nhánh Sản e2e' });
    branchB = created.body.data.id as string;
    await privileged.branch.update({ where: { id: branchB }, data: { enabledSpecialties: ['obstetric'] } });
    const doctor = await createUser(tenantA, 'doctor', branchA);
    [doctorId, token.doctor] = [doctor.id, doctor.token];
    token.doctorOther = (await createUser(tenantA, 'doctor', branchA)).token;
    token.doctorB = (await createUser(tenantA, 'doctor', branchB)).token;
    token.rec = (await createUser(tenantA, 'receptionist', branchA)).token;
    token.nurse = (await createUser(tenantA, 'nurse', branchA)).token;
    token.tenantB = (await createUser(fixture.tenantB.id, 'clinic_admin')).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('điều dưỡng ghi trước, bác sĩ ghi phiếu, hoàn tất thì ký, đính chính giữ bản cũ', async () => {
    const patientId = await createPatient();
    const e = await open(patientId, { dating: lmp(117) });
    const id = await visit(patientId);
    const vitals = { weightGram: 56_800, heightMm: 1560, bpSystolic: 144, bpDiastolic: 92, urineProtein: 'PLUS_1', fundalHeightMm: 140, prePregnancyWeightGram: 54_000 };
    expect(ok(await post(token.nurse, `/reception/encounters/${id}/vital-signs`, vitals))).toMatchObject({ urineProtein: 'PLUS_1', fundalHeightMm: 140, abdominalGirthMm: null });
    expect(ok(await get(token.nurse, url(id)))).toMatchObject({
      item: null, applicable: true, previous: null, heightMm: 1560,
      pregnancy: { careEpisodeId: e.id, gestationalDays: 117, fetusCount: 1, prePregnancyWeightGram: 54_000 },
      vitals: { weightGram: 56_800, bpSystolic: 144, urineProtein: 'PLUS_1', byName: 'User nurse' },
    });

    // Huyết áp và protein niệu bất thường vẫn lưu và ký được.
    const saved = ok<{ item: { version: number } }>(await put(token.doctor, url(id), { ...content, prePregnancyWeightGram: 53_500 }));
    expect(saved).toMatchObject({ item: { ...content, signedAt: null, version: 1 }, pregnancy: { prePregnancyWeightGram: 53_500 } });
    expect(outcome(await put(token.doctor, url(id), content))).toEqual([409, 'CONCURRENT_MODIFICATION']);
    expect(outcome(await put(token.doctor, url(id), { ...content, fetuses: [...content.fetuses, ...content.fetuses], version: 1 }))).toEqual([400, 'OBGYN_INVALID']);
    const blank = { ...content, edema: null, anemia: null, urineProtein: null, hemoglobinGPerL: null, fundalHeightMm: null, counseling: [], conclusion: '', nextVisitNote: '', fetuses: [{ name: null, heartRate: null, presentation: null, movement: null }] };
    expect(outcome(await put(token.doctor, url(id), { ...blank, version: 1 }))).toEqual([400, 'OBGYN_INVALID']);

    await complete(id);
    const signed = ok<{ item: { id: string; version: number; signedAt: string | null } }>(await get(token.doctor, url(id)));
    expect(signed.item.signedAt).not.toBeNull();
    expect((await put(token.doctor, url(id), { ...content, version: signed.item.version })).status).toBe(409);
    await expect(privileged.encounterAntenatalExam.updateMany({ where: { id: signed.item.id }, data: { content: {} } })).rejects.toThrow();
    const amended = ok<{ item: { version: number } }>(await post(token.doctor, `${url(id)}/amend`, { ...content, conclusion: 'Theo dõi tiền sản giật', version: signed.item.version, amendmentReason: 'Ghi thiếu' }));
    expect(amended).toMatchObject({ item: { conclusion: 'Theo dõi tiền sản giật', amendmentReason: 'Ghi thiếu' } });
    const rows = await privileged.encounterAntenatalExam.findMany({ where: { tenantId: tenantA, encounterId: id }, orderBy: { createdAt: 'asc' } });
    expect(rows.map((r) => [r.deletedReason, r.supersedesId])).toEqual([['amended', null], [null, signed.item.id]]);

    // Lần khám sau thấy lần trước; diễn biến mới nhất trước.
    const second = await visit(patientId);
    expect(ok(await get(token.doctor, url(second)))).toMatchObject({ item: null, heightMm: 1560, previous: { encounterId: id, vitals: { bpSystolic: 144 }, exam: { conclusion: 'Theo dõi tiền sản giật' } } });
    ok(await put(token.doctor, url(second), content));
    const list = `/patients/${patientId}/care-episodes/${e.id}/antenatal-visits`;
    expect(ok<{ items: { encounterId: string }[] }>(await get(token.nurse, list)).items.map((v) => v.encounterId)).toEqual([second, id]);

    // Bác sĩ chi nhánh khác: chỉ thấy lượt đã hoàn tất, không ghi được; công ty khác 404; lễ tân không có quyền.
    expect(ok<{ items: { encounterId: string }[] }>(await get(token.doctorB, list)).items.map((v) => v.encounterId)).toEqual([id]);
    expect([(await get(token.doctorB, url(id))).status, (await get(token.doctorB, url(second))).status, (await put(token.doctorB, url(second), { ...content, version: 1 })).status]).toEqual([200, 404, 404]);
    expect([(await get(token.tenantB, url(id))).status, (await get(token.tenantB, list)).status]).toEqual([404, 404]);
    expect([(await get(token.rec, url(id))).status, (await get(token.rec, list)).status]).toEqual([403, 403]);
    for (const t of [token.nurse, token.admin]) expect((await put(t, url(second), { ...content, version: 1 })).status).toBe(403);
    expect((await put(token.doctorOther, url(second), { ...content, version: 1 })).status).toBe(404);

    const audits = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityId: id } }), (_k, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(audits).toContain('antenatal_exam.amended');
    expect(audits).not.toContain('tiền sản giật');
  });

  it('chỉ có ở lượt Sản phụ khoa đã gắn hồ sơ thai kỳ', async () => {
    const patientId = await createPatient();
    const loose = await visit(patientId);
    expect(ok(await get(token.doctor, url(loose)))).toMatchObject({ applicable: false, pregnancy: null });
    expect(outcome(await put(token.doctor, url(loose), content))).toEqual([409, 'ANTENATAL_EXAM_NOT_APPLICABLE']);
    expect(outcome(await post(token.nurse, `/reception/encounters/${loose}/vital-signs`, { weightGram: 50_000, prePregnancyWeightGram: 50_000 }))).toEqual([409, 'ANTENATAL_EXAM_NOT_APPLICABLE']);
    const pediatric = await visit(await createPatient('2020-05-10'), { specialty: 'pediatric', start: false });
    expect(outcome(await post(token.nurse, `/reception/encounters/${pediatric}/vital-signs`, { urineProtein: 'NEGATIVE' }))).toEqual([409, 'SPECIALTY_NOT_ENABLED']);
  });

  it('danh mục mốc: mặc định theo QĐ 1139, chỉ quản trị sửa, kết quả tự đánh dấu, tích tay', async () => {
    const schedule = '/antenatal-schedule';
    const initial = ok<AntenatalScheduleResponse>(await get(token.nurse, schedule));
    expect([initial.version, initial.schedule.milestones.length, initial.schedule.visits.length, initial.services]).toEqual([0, 9, 6, []]);
    expect([(await get(token.rec, schedule)).status, (await put(token.doctor, schedule, { schedule: initial.schedule, version: 0 })).status]).toEqual([403, 403]);

    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const service = (tenantId: string, name: string) => privileged.technicalService.create({ data: { tenantId, code: `AN-${randomUUID().slice(0, 8)}`, name, serviceKind: 'IMAGING', resultType: 'NARRATIVE', ...by } });
    const [nuchal, foreign] = [await service(tenantA, 'Siêu âm đo độ mờ da gáy'), await service(fixture.tenantB.id, 'Dịch vụ công ty khác')];
    const linked = (technicalServiceId: string) => ({ ...initial.schedule, milestones: initial.schedule.milestones.map((m) => (m.key === 'NUCHAL' ? { ...m, services: [{ technicalServiceId, fromDay: 77, toDay: 97 }] } : m)) });
    expect(outcome(await put(token.admin, schedule, { schedule: linked(foreign.id), version: 0 }))).toEqual([400, 'OBGYN_INVALID']);
    expect(ok(await put(token.admin, schedule, { schedule: linked(nuchal.id), version: 0 }))).toMatchObject({ version: 1, services: [{ id: nuchal.id, name: 'Siêu âm đo độ mờ da gáy', isActive: true }] });
    expect(outcome(await put(token.admin, schedule, { schedule: initial.schedule, version: 0 }))).toEqual([409, 'CONCURRENT_MODIFICATION']);
    expect(ok<AntenatalScheduleResponse>(await get(token.tenantB, schedule)).version).toBe(0);

    const patientId = await createPatient();
    const e = await open(patientId, { dating: lmp(117) });
    const id = await visit(patientId);
    const base = `/patients/${patientId}/care-episodes/${e.id}/milestones`;
    const byKey = (r: AntenatalMilestoneListResponse) => new Map(r.items.map((m) => [m.key, m]));
    const before = ok<AntenatalMilestoneListResponse>(await get(token.nurse, base));
    expect([...byKey(before)].map(([k, m]) => [k, m.status])).toEqual([
      ['FIRST_VISIT', 'PASSED'], ['BLOOD_GROUP', 'PASSED'], ['INFECTION', 'DUE'], ['NUCHAL', 'PASSED'], ['ANEUPLOIDY', 'DUE'], ['MORPHOLOGY', 'UPCOMING'], ['DIABETES', 'UPCOMING'], ['BLOOD_COUNT_2', 'UPCOMING'], ['GBS', 'UPCOMING'],
    ]);
    expect(before).toMatchObject({ gestationalDays: 117, nextVisit: { on: daysAgo(-16), content: 'Khám thai, siêu âm hình thái' } });

    // Kết quả chưa duyệt chưa tính; duyệt rồi thì mốc tự thành Đã làm.
    const order = await privileged.clinicalOrder.create({ data: { tenantId: tenantA, orderNo: `AN-${randomUUID().slice(0, 8)}`, encounterId: id, ...by } });
    const item = await privileged.clinicalOrderItem.create({ data: { tenantId: tenantA, clinicalOrderId: order.id, itemKind: 'TECHNICAL_SERVICE', technicalServiceId: nuchal.id, name: 'Siêu âm đo độ mờ da gáy', performance: 'IN_HOUSE', unitPrice: 300_000n, priceTypeCode: 'THUONG', unitCode: 'LUOT', status: 'RESULTED', ...by } });
    const result = await privileged.paraclinicalResult.create({ data: { tenantId: tenantA, clinicalOrderItemId: item.id, conclusionText: 'Độ mờ da gáy 1,4 mm', resultedAt: new Date(), ...by } });
    expect(byKey(ok(await get(token.doctor, base))).get('NUCHAL')).toMatchObject({ status: 'PASSED', resultText: null });
    await privileged.paraclinicalResult.update({ where: { id: result.id }, data: { signedAt: new Date(), signedBy: SYSTEM_TEST_ACTOR } });
    for (const t of [token.doctor, token.doctorB]) expect(byKey(ok(await get(t, base))).get('NUCHAL')).toMatchObject({ status: 'DONE', doneOn: today, resultText: 'Độ mờ da gáy 1,4 mm' });

    const elsewhere = { status: 'ELSEWHERE', doneOn: daysAgo(40), place: 'Bệnh viện Từ Dũ', note: 'Nhóm O' };
    expect(byKey(ok(await put(token.doctor, `${base}/BLOOD_GROUP`, elsewhere))).get('BLOOD_GROUP')).toMatchObject({ ...elsewhere, resultText: null });
    expect(byKey(ok(await put(token.doctor, `${base}/BLOOD_GROUP`, { status: null, doneOn: null, place: null, note: null }))).get('BLOOD_GROUP')).toMatchObject({ status: 'PASSED', place: null });
    expect(await privileged.careEpisodeMilestone.count({ where: { tenantId: tenantA, careEpisodeId: e.id } })).toBe(1);
    const declined = { status: 'DECLINED', doneOn: null, place: null, note: null };
    expect([(await put(token.doctor, `${base}/BLOOD_GROUP`, { ...elsewhere, doneOn: null })).status, (await put(token.doctor, `${base}/BLOOD_GROUP`, { ...elsewhere, doneOn: daysAgo(-1) })).status, (await put(token.doctor, `${base}/KHAC`, declined)).status]).toEqual([400, 400, 404]);

    // Từng vai trò, công ty khác, sai bệnh nhân.
    expect([(await get(token.rec, base)).status, (await get(token.tenantB, base)).status, (await get(token.doctor, base.replace(patientId, await createPatient()))).status]).toEqual([403, 404, 404]);
    for (const t of [token.nurse, token.rec, token.admin, token.tenantB]) expect((await put(t, `${base}/GBS`, declined)).status).toBe(403);
    const audits = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityId: e.id } }), (_k, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(audits).toContain('care_episode.milestone_marked');
    expect(audits).not.toContain('Nhóm O');
  });

  it('theo dõi thai kỳ: việc cần gọi, cuộc gọi, một chi nhánh theo dõi, từng vai trò', async () => {
    const path = '/pregnancy-follow-ups';
    const list = async (t: string, query = 'tab=all') => ok<ListPregnancyFollowUpsResponse>(await get(t, `${path}?${query}&limit=200`));
    const patientId = await createPatient();
    const e = await open(patientId, { dating: lmp(117) });
    await privileged.careEpisode.update({ where: { id: e.id }, data: { riskLevel: 'HIGH', riskFactors: ['HYPERTENSION'], note: 'Ghi chú kín' } });
    const row = async (t: string, query?: string) => (await list(t, query)).items.find((i) => i.careEpisodeId === e.id);
    // Chưa khám lần nào: hiện ở mọi chi nhánh. Khám ở chi nhánh A rồi thì chỉ A theo dõi.
    expect(await row(token.doctorB)).toBeDefined();
    const id = await visit(patientId);
    await complete(id);
    expect(await row(token.doctorB)).toBeUndefined();
    const first = (await row(token.rec, 'tab=call'))!;
    expect(first).toMatchObject({ tag: { gestationalDays: 117, highRisk: true }, nextVisitOn: null, lastContact: null });
    expect(first.tasks.map((t) => [t.kind, t.name])).toEqual([['MILESTONE', 'Sàng lọc lệch bội'], ['MILESTONE', 'HIV, giang mai, viêm gan B']]);
    expect(JSON.stringify(first)).not.toMatch(/HYPERTENSION|Ghi chú kín/);

    // Hẹn khám đã ký: qua ngày thì là lỡ hẹn, còn phía trước thì không cần gọi.
    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const planFor = (on: string) => privileged.encounterTreatmentPlan.create({ data: { tenantId: tenantA, encounterId: id, directions: ['FOLLOW_UP'], followUpDate: new Date(on), signedAt: new Date(), signedBy: SYSTEM_TEST_ACTOR, ...by } });
    const plan = await planFor(daysAgo(3));
    expect((await row(token.rec, 'tab=missed'))!.tasks[0]).toEqual({ kind: 'MISSED', name: null, on: daysAgo(3) });
    const patient = await privileged.patient.findUniqueOrThrow({ where: { id: patientId } });
    const appointment = await privileged.appointment.create({
      data: { tenantId: tenantA, branchId: branchA, doctorId, bookingCode: `AN-${randomUUID().slice(0, 8)}`, fullName: patient.fullName, phone: patient.phone, scheduledAt: new Date(`${daysAgo(-5)}T02:00:00Z`), durationMinutes: 15, source: 'phone', ...by },
    });
    expect(await row(token.rec, 'tab=missed')).toBeUndefined();
    expect(await row(token.rec)).toMatchObject({ nextVisitOn: daysAgo(-5), tasks: [] });
    await privileged.appointment.update({ where: { id: appointment.id }, data: { status: 'CANCELLED', cancelReason: 'Thử' } });
    await privileged.encounterTreatmentPlan.update({ where: { id: plan.id }, data: { deletedAt: new Date(), deletedReason: 'amended' } });
    await planFor(daysAgo(-9));
    expect(await row(token.rec)).toMatchObject({ nextVisitOn: daysAgo(-9), tasks: [] });
    expect((await list(token.rec, `tab=all&q=${patient.phone.slice(0, 7)}`)).items.map((i) => i.careEpisodeId)).toContain(e.id);
    expect((await list(token.rec, 'tab=all&q=khongcoai')).items).toEqual([]);

    // Ghi cuộc gọi.
    const contacts = `${path}/${e.id}/contacts`;
    const callBack = { result: 'CALL_BACK', callBackOn: daysAgo(-1), note: 'Đang đi làm' };
    ok(await post(token.rec, contacts, { result: 'NO_ANSWER', callBackOn: null, note: null }), 201);
    expect(ok<{ items: object[] }>(await post(token.rec, contacts, callBack), 201).items).toMatchObject([{ ...callBack, byName: 'User receptionist' }, { result: 'NO_ANSWER' }]);
    expect((await row(token.nurse))!.lastContact).toEqual({ contactedOn: today, result: 'CALL_BACK', callBackOn: daysAgo(-1), byName: 'User receptionist' });
    expect([(await post(token.rec, contacts, { ...callBack, callBackOn: null })).status, outcome(await post(token.rec, contacts, { ...callBack, callBackOn: daysAgo(1) }))]).toEqual([400, [400, 'OBGYN_INVALID']]);

    // Từng vai trò, chi nhánh khác, công ty khác, hồ sơ đã đóng.
    for (const t of [token.admin, token.doctor, token.nurse, token.rec]) expect((await get(t, contacts)).status).toBe(200);
    for (const t of [token.doctorB, token.tenantB]) expect([(await get(t, contacts)).status, (await post(t, contacts, callBack)).status]).toEqual([404, 404]);
    expect((await list(token.tenantB)).counts.all).toBe(0);
    const technician = (await createUser(tenantA, 'lab_technician', branchA)).token;
    expect([(await get(technician, path)).status, (await post(technician, contacts, callBack)).status]).toEqual([403, 403]);
    const audits = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityId: e.id } }), (_k, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(audits).toContain('care_episode.contacted');
    expect(audits).not.toContain('Đang đi làm');
    await privileged.careEpisode.update({ where: { id: e.id }, data: { closedOn: new Date(today), closedBy: doctorId } });
    expect(await row(token.rec)).toBeUndefined();
    expect((await post(token.rec, contacts, callBack)).status).toBe(404);
  });

  it('sổ khám thai: đủ cột, che HIV và phá thai theo người xem, từng vai trò, chi nhánh khác, công ty khác, Excel', async () => {
    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const patientId = await createPatient();
    const { fullName } = await privileged.patient.update({ where: { id: patientId }, data: { personalHistory: 'Tăng huyết áp mạn' } });
    await privileged.patientObgynHistory.create({
      data: { tenantId: tenantA, patientId, ...by, pregnancies: { create: [{ year: 2022, outcome: 'TERM', infantCount: 1, livingCount: 1, deliveryMethod: 'CESAREAN', ...by }, { year: 2020, outcome: 'ABORTION', restricted: true, ...by }] } },
    });
    const indicator = async (name: string, antenatalUse: string) => ok<{ id: string; code: string; name: string }>(await post(token.admin, '/lab-indicators', { name, valueType: 'TEXT', antenatalUse }));
    const [hiv, hbsag] = [await indicator('Kháng thể HIV sổ', 'HIV'), await indicator('HBsAg sổ', 'HBSAG')];
    await seedClsResult(privileged, { tenantId: tenantA, branchId: branchA, patientId, serviceName: 'Bộ xét nghiệm thai', serviceKind: 'LAB', images: [], indicators: [{ ...hiv, text: 'Dương tính' }, { ...hbsag, text: 'Âm tính' }] });
    await open(patientId, { dating: lmp(200) });
    const id = await visit(patientId);
    ok(await put(token.doctor, url(id), content));

    const path = (extra = '', from = today, to = today) => `/antenatal-register?from=${from}&to=${to}${extra}`;
    const read = async (t: string, extra = '') => ok<AntenatalRegisterResponse>(await get(t, path(extra)));
    const row = async (t: string, extra = '') => (await read(t, extra)).rows.find((r) => r.encounterId === id);
    // Lượt chưa hoàn tất chưa vào sổ.
    expect(await row(token.doctor)).toBeUndefined();
    await complete(id);

    const full = (await row(token.doctor))!;
    expect((await read(token.doctor)).columns).toHaveLength(29);
    expect(full.cells).toHaveLength(29);
    expect(full.masked).toEqual([]);
    expect(full.cells[9]).toBe('PARA 1-0-1-1, sinh mổ 2022, Tăng huyết áp mạn');
    expect(full.cells[10]).toContain('28 tuần 4 ngày');
    expect([full.cells[1], full.cells[11], full.cells[15], full.cells[20], full.cells[22], full.cells[24], full.cells[27]]).toEqual([fullName, '3', '14', 'Dương tính', 'Âm tính', '148', 'BS. User doctor']);
    for (const t of [token.admin, token.doctorOther, token.nurse]) {
      const masked = (await row(t))!;
      expect([masked.cells[9], masked.cells[11], masked.cells[20], masked.cells[21], masked.cells[22], masked.masked]).toEqual(['Có thông tin hạn chế, sinh mổ 2022, Tăng huyết áp mạn', 'Hạn chế', 'Hạn chế', '', 'Âm tính', [11, 20]]);
    }
    expect(await row(token.nurse, `&doctorId=${doctorId}`)).toBeDefined();
    expect(await row(token.nurse, `&doctorId=${randomUUID()}`)).toBeUndefined();
    for (const t of [token.doctorB, token.tenantB]) expect((await read(t)).rows).toEqual([]);

    const exported = (t: string) => http().get(`/api/v1${path().replace('?', '/export?')}`).set({ Authorization: `Bearer ${t}` }).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c)).on('end', () => done(null, Buffer.concat(chunks)));
    });
    const sheetText = async (t: string) => {
      const res = await exported(t);
      expect(res.status).toBe(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(res.body);
      return JSON.stringify(workbook.worksheets[0]!.getSheetValues());
    };
    expect(await sheetText(token.doctor)).toContain('Dương tính');
    const nurseSheet = await sheetText(token.nurse);
    expect(nurseSheet).toContain(fullName);
    expect(nurseSheet).toContain('Hạn chế');
    expect(nurseSheet).not.toContain('Dương tính');
    expect(await sheetText(token.tenantB)).not.toContain(fullName);

    const technician = (await createUser(tenantA, 'lab_technician', branchA)).token;
    for (const t of [token.rec, technician]) expect([(await get(t, path())).status, (await exported(t)).status]).toEqual([403, 403]);
    expect([(await get(token.nurse, path('', today, daysAgo(1)))).status, (await get(token.nurse, path('', daysAgo(400)))).status]).toEqual([400, 400]);
    const audits = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId: tenantA, action: 'antenatal_register.exported' } }), (_k, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(audits).toContain('rowCount');
    expect(audits).not.toContain(fullName);
  });

  it('đa thai ghi riêng từng thai', async () => {
    const patientId = await createPatient();
    await open(patientId, { dating: lmp(155), fetusCount: 2 });
    const id = await visit(patientId);
    const fetuses = [{ name: 'Thai A', heartRate: 146, presentation: 'CEPHALIC', movement: 'NORMAL' }, { name: 'Thai B', heartRate: 152, presentation: 'BREECH', movement: null }];
    expect(ok(await put(token.doctor, url(id), { ...content, fetuses }))).toMatchObject({ item: { fetuses }, pregnancy: { fetusNames: ['Thai A', 'Thai B'] } });
    expect(outcome(await put(token.doctor, url(id), { ...content, version: 1 }))).toEqual([400, 'OBGYN_INVALID']);
  });
});
