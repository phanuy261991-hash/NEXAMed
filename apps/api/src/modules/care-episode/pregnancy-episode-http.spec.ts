import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { getVietnamDateString } from '@nexamed/core';
import type { CareEpisode, ReceptionListItem } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedReferenceCatalogForTenant } from '../../infrastructure/persistence/seed-reference-catalog';

/**
 * HTTP e2e — Hồ sơ thai kỳ (gói Sản phụ khoa S2, docs/DECISIONS.md #361): ngày dự sinh, nguy cơ, kết thúc, tự ghi tiền sử, mở lại, hồ sơ bé, nhãn hàng đợi, dòng in; che kết quả
 * phá thai, từng vai trò, công ty khác, chi nhánh khác, gộp hồ sơ.
 */
describe('HTTP e2e — Hồ sơ thai kỳ S2', () => {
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
    const username = `e2e-pe-${randomUUID()}`;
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
      data: { tenantId: tenantA, patientCode: `BN-PE-${n}`, fullName: `Mẹ thử ${n}`, dob: new Date(dob), gender, phone: `09${String(n).padStart(8, '0').slice(-8)}`, addressJson: { line1: '12 Lê Lợi', province: '79' }, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  async function visit(patientId: string): Promise<string> {
    const res = await post(token.rec, '/reception/direct', {
      patientId, doctorId, checkedInAt: new Date().toISOString(), services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', specialty: 'obstetric',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id;
  }

  const items = (res: { status: number; body: { data: { items: CareEpisode[] } } }, status = 200): CareEpisode[] => {
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    return res.body.data.items;
  };
  const open = async (patientId: string, extra: object = {}) => items(await post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: daysAgo(30), ...extra }), 201)[0]!;
  const act = (t: string, patientId: string, id: string, action: string, body: object) => post(t, `/patients/${patientId}/care-episodes/${id}/${action}`, body);
  const basic = { fetusCount: 1, fetusNames: [], chorionicity: null, note: null };
  const list = async (t: string, patientId: string) => items(await get(t, `/patients/${patientId}/care-episodes`));
  const history = async (t: string, patientId: string) => (await get(t, `/patients/${patientId}/obgyn-history`)).body.data;
  const birth = { outcome: 'TERM', closedOn: today, deliveryMethod: 'CESAREAN', birthPlace: 'BV Từ Dũ', infants: [{ weightGram: 3150, living: true }] };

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
    fixture = await createTwoTenantFixture(privileged, 'Pregnancy episode e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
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

  describe('ngày dự sinh', () => {
    it('mở theo kinh cuối, đổi sang siêu âm phải có lý do, giữ đủ các lần đổi', async () => {
      const patientId = await createPatient();
      const e = await open(patientId, { dating: lmp(100) });
      expect(e).toMatchObject({ dueDate: daysAgo(-180), datingMethod: 'LMP', datingReferenceOn: daysAgo(100), fetusCount: 1, riskLevel: null });
      const dating = { method: 'ULTRASOUND', referenceOn: daysAgo(10), referenceDays: 80, embryoDay: null };
      expect(outcome(await act(token.doctor, patientId, e.id, 'pregnancy', { ...basic, dating, version: e.version }))).toEqual([400, 'CARE_EPISODE_INVALID']);
      const [u] = items(await act(token.doctor, patientId, e.id, 'pregnancy', { ...basic, dating, datingReason: 'Siêu âm quý I lệch', version: e.version }));
      expect(u).toMatchObject({ dueDate: daysAgo(-190), datingMethod: 'ULTRASOUND', version: e.version + 1 });
      expect(u!.datings.map((d) => [d.method, d.reason, d.byName, d.datedOn])).toEqual([['ULTRASOUND', 'Siêu âm quý I lệch', 'User doctor', today], ['LMP', null, 'User doctor', today]]);
      expect(outcome(await act(token.doctor, patientId, e.id, 'pregnancy', { ...basic, version: e.version }))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      // Chỉ sửa số thai: ngày dự sinh giữ nguyên, tự có yếu tố "Đa thai", bỏ đa thai thì hết.
      const [twins] = items(await act(token.doctor, patientId, e.id, 'pregnancy', { ...basic, fetusCount: 2, fetusNames: ['Thai A', 'Thai B'], chorionicity: 'DCDA', riskLevel: 'HIGH', version: u!.version }));
      expect(twins).toMatchObject({ dueDate: daysAgo(-190), fetusNames: ['Thai A', 'Thai B'], riskFactors: ['MULTIPLE'], riskLevel: 'HIGH' });
      expect(items(await act(token.doctor, patientId, e.id, 'pregnancy', { ...basic, version: twins!.version }))[0]).toMatchObject({ riskFactors: [], fetusNames: [] });
      const audits = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityId: e.id } }), (_k, v) => (typeof v === 'bigint' ? String(v) : v));
      expect(audits).toContain('care_episode.updated');
      expect(audits).not.toContain('Siêu âm');
    });

    it('từ chối ngày tương lai, tuổi thai ngày mở ngoài 0–44 tuần, thiếu ô; chưa xác định rồi bổ sung thì không cần lý do', async () => {
      const patientId = await createPatient();
      const bad = (dating: object) => post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'T', openedOn: today, dating });
      expect(outcome(await bad(lmp(-1)))).toEqual([400, 'CARE_EPISODE_INVALID']);
      expect(outcome(await bad(lmp(309)))).toEqual([400, 'CARE_EPISODE_INVALID']);
      expect((await bad({ ...none, method: 'ULTRASOUND', referenceOn: today })).status).toBe(400);
      const e = await open(patientId);
      expect(e).toMatchObject({ dueDate: null, datingMethod: 'UNKNOWN' });
      expect(items(await act(token.doctor, patientId, e.id, 'pregnancy', { ...basic, dating: lmp(60), version: e.version }))[0]).toMatchObject({ dueDate: daysAgo(-220) });
    });
  });

  it('nguy cơ: gợi ý tuổi từ 35 và mổ lấy thai cũ, bác sĩ chọn mức', async () => {
    const patientId = await createPatient('1985-01-01');
    const first = await open(patientId);
    expect(first.foundRisks.map((r) => r.code)).toEqual(['AGE_35']);
    items(await act(token.doctor, patientId, first.id, 'close', { ...birth, version: first.version }));
    const e = await open(patientId);
    expect(e.foundRisks.map((r) => r.code)).toEqual(['AGE_35', 'PRIOR_CESAREAN']);
    expect(e.riskLevel).toBeNull();
    const [saved] = items(await act(token.doctor, patientId, e.id, 'risk', { riskFactors: ['AGE_35', 'RH_NEGATIVE'], riskOther: 'Hen', riskLevel: 'HIGH', version: e.version }));
    expect(saved).toMatchObject({ riskFactors: ['AGE_35', 'RH_NEGATIVE'], riskOther: 'Hen', riskLevel: 'HIGH' });
    expect((await act(token.doctor, patientId, e.id, 'risk', { riskFactors: ['LẠ'], riskOther: null, riskLevel: 'HIGH', version: saved!.version })).status).toBe(400);
  });

  describe('kết thúc và mở lại', () => {
    it('sinh: tự ghi một lần mang thai, PARA cộng vào bốn số gõ tay; mở lại thì gỡ, PARA về cũ, hồ sơ bé giữ nguyên', async () => {
      const patientId = await createPatient();
      await visit(patientId);
      const empty = { menarcheAge: null, cycleMinDays: null, cycleMaxDays: null, periodDays: null, flow: null, dysmenorrhea: null, lastPeriodOn: null, lastPeriodUnknown: false, menopausal: false, menopauseAge: null, contraceptionCurrent: null, contraceptionPast: null, surgeries: null, gynecologicalDiseases: null };
      const put = (body: object) => http().put(`/api/v1/patients/${patientId}/obgyn-history`).set({ Authorization: `Bearer ${token.doctor}` }).send(body);
      const manualPara = { term: 1, preterm: 0, abortion: 0, living: 1 };
      expect((await put({ ...empty, manualPara, pregnancies: [], sawRestricted: true })).status).toBe(200);

      const e = await open(patientId, { dating: lmp(273) });
      const [closed] = items(await act(token.doctor, patientId, e.id, 'close', { ...birth, version: e.version }));
      expect(closed).toMatchObject({ outcome: 'TERM', closedOn: today, deliveryMethodName: 'Sinh mổ', birthPlace: 'BV Từ Dũ', infants: [{ label: null, weightGram: 3150, living: true, patient: null }] });
      const after = await history(token.doctor, patientId);
      expect(after.item).toMatchObject({ para: { term: 2, preterm: 0, abortion: 0, living: 2 }, version: 2 });
      expect(after.item.pregnancies).toEqual([expect.objectContaining({ year: Number(today.slice(0, 4)), outcome: 'TERM', gestationalWeeks: 39, deliveryMethod: 'CESAREAN', infantWeightGram: 3150, careEpisodeId: e.id })]);
      // Hộp Tiền sử mở từ trước khi kết thúc: xung đột, không ghi đè mất dòng vừa tự ghi.
      expect(outcome(await put({ ...empty, pregnancies: [], sawRestricted: true, version: 1 }))).toEqual([409, 'CONCURRENT_MODIFICATION']);

      const child = { fullName: 'Bé Thử', gender: 'male', dob: today, guardianName: 'Mẹ Thử', guardianRelationship: 'Mẹ', phone: '0900000021', gestationalAgeWeeks: 39, deliveryMethod: 'CESAREAN', birthWeightGram: 3150 };
      const url = `infants/${closed!.infants[0]!.id}/patient`;
      const both = await Promise.all([act(token.doctor, patientId, e.id, url, child), act(token.doctor, patientId, e.id, url, child)]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      const baby = (await list(token.doctor, patientId))[0]!.infants[0]!.patient!;
      expect(baby.fullName).toBe('Bé Thử');
      const row = await privileged.patient.findUniqueOrThrow({ where: { id: baby.id } });
      expect(row).toMatchObject({ tenantId: tenantA, relativeFullName: 'Mẹ Thử', relativeRelationship: 'Mẹ', relativePhone: '0900000021', addressJson: { line1: '12 Lê Lợi', province: '79' } });
      expect(await privileged.patientBirthHistory.findFirstOrThrow({ where: { patientId: baby.id } })).toMatchObject({ gestationalAgeWeeks: 39, deliveryMethod: 'CESAREAN', birthWeightGram: 3150 });

      const [reopened] = items(await act(token.doctor, patientId, e.id, 'reopen', { reason: 'Nhầm', version: closed!.version }));
      expect(reopened).toMatchObject({ closedOn: null, outcome: null, closeNote: null, birthPlace: null, infants: [] });
      expect((await history(token.doctor, patientId)).item).toMatchObject({ para: manualPara, pregnancies: [] });
      const [again] = items(await act(token.doctor, patientId, e.id, 'close', { ...birth, version: reopened!.version }));
      expect(again!.infants[0]!.patient!.id).toBe(baby.id);
      expect((await history(token.doctor, patientId)).item.pregnancies).toHaveLength(1);
    });

    it('đa thai: từng bé có tên thai, cân nặng vào ghi chú; bé đã mất không tạo hồ sơ; chi nhánh không có loại Nhi thì không ghi tiền sử sinh', async () => {
      const patientId = await createPatient();
      const e = await open(patientId, { dating: lmp(250), fetusCount: 2 });
      expect(e).toMatchObject({ fetusNames: ['Thai A', 'Thai B'], riskFactors: ['MULTIPLE'] });
      const [closed] = items(await act(token.doctor, patientId, e.id, 'close', { ...birth, outcome: 'PRETERM', infants: [{ weightGram: 2400, living: true }, { weightGram: 1200, living: false }], version: e.version }));
      expect(closed!.infants.map((i) => i.label)).toEqual(['Thai A', 'Thai B']);
      expect((await history(token.admin, patientId)).item.pregnancies[0]).toMatchObject({ infantCount: 2, livingCount: 1, infantWeightGram: null, note: 'Thai A 2.400 g, Thai B 1.200 g' });
      const child = { fullName: 'Bé A', gender: 'female', dob: today, guardianName: 'Mẹ', guardianRelationship: 'Mẹ', phone: '0900000021', gestationalAgeWeeks: 35, deliveryMethod: null, birthWeightGram: 2400 };
      expect(outcome(await act(token.doctor, patientId, e.id, `infants/${closed!.infants[1]!.id}/patient`, child))).toEqual([400, 'CARE_EPISODE_INVALID']);
      const made = items(await act(token.doctorB, patientId, e.id, `infants/${closed!.infants[0]!.id}/patient`, child), 201);
      expect(await privileged.patientBirthHistory.count({ where: { patientId: made[0]!.infants[0]!.patient!.id } })).toBe(0);
    });

    it('chuyển tuyến, mất theo dõi: không ghi tiền sử; dữ liệu sai thì không đổi gì', async () => {
      const patientId = await createPatient();
      const e = await open(patientId);
      expect(outcome(await act(token.doctor, patientId, e.id, 'close', { ...birth, deliveryMethod: 'LA', version: e.version }))).toEqual([400, 'CARE_EPISODE_INVALID']);
      expect((await act(token.doctor, patientId, e.id, 'close', { outcome: 'TERM', closedOn: today, version: e.version })).status).toBe(400);
      const [closed] = items(await act(token.doctor, patientId, e.id, 'close', { outcome: 'TRANSFERRED', closedOn: today, transferTo: 'BV Hùng Vương', version: e.version }));
      expect(closed).toMatchObject({ outcome: 'TRANSFERRED', transferTo: 'BV Hùng Vương', infants: [] });
      expect((await history(token.doctor, patientId)).item).toBeNull();
      expect(await privileged.careEpisodeInfant.count({ where: { careEpisodeId: e.id } })).toBe(0);
    });
  });

  it('phá thai: bác sĩ không điều trị và quản trị chỉ thấy "đã kết thúc", không mở lại được; mở khẩn thì thấy và có nhật ký', async () => {
    const patientId = await createPatient();
    await visit(patientId);
    const e = await open(patientId, { dating: lmp(50) });
    items(await act(token.doctor, patientId, e.id, 'close', { outcome: 'ABORTION', closedOn: today, abortionMethod: 'MEDICAL', closeNote: 'BÍ MẬT', version: e.version }));
    expect((await list(token.doctor, patientId))[0]).toMatchObject({ outcome: 'ABORTION', abortionMethod: 'MEDICAL', closeNote: 'BÍ MẬT', outcomeHidden: false });
    for (const t of [token.doctorOther, token.admin, token.doctorB]) {
      const res = await get(t, `/patients/${patientId}/care-episodes`);
      expect(items(res)[0]).toMatchObject({ outcome: null, abortionMethod: null, closeNote: null, outcomeHidden: true, closedOn: today });
      expect(JSON.stringify(res.body)).not.toMatch(/ABORTION|MEDICAL|BÍ MẬT/);
      expect(outcome(await act(t, patientId, e.id, 'reopen', { reason: 'x', version: e.version + 1 }))).toEqual([400, 'CARE_EPISODE_INVALID']);
    }
    expect((await get(token.rec, `/patients/${patientId}/care-episode-flags`)).body.data).toEqual({ openKinds: [], pregnancy: null });
    const audits = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId: tenantA, OR: [{ entityId: e.id }, { entityType: 'patient_obgyn_history' }] } }), (_k, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(audits).not.toMatch(/ABORTION|MEDICAL|BÍ MẬT/);

    expect((await post(token.doctorOther, '/break-glass', { entityType: 'restricted_info', entityId: patientId, reason: 'Cấp cứu', password })).status).toBeLessThan(300);
    expect((await list(token.doctorOther, patientId))[0]).toMatchObject({ outcome: 'ABORTION' });
    expect(await privileged.auditLog.count({ where: { tenantId: tenantA, action: 'break_glass.access', entityId: patientId } })).toBeGreaterThan(0);
    const [reopened] = items(await act(token.doctorOther, patientId, e.id, 'reopen', { reason: 'Nhầm', version: e.version + 1 }));
    expect(reopened).toMatchObject({ outcome: null, closeNote: null });
  });

  describe('lễ tân, điều dưỡng, hàng đợi, giấy in', () => {
    it('chỉ thấy tuổi thai, số thai và mức nguy cơ; không có ngày dự sinh, lý do, ghi chú; ghi thì 403', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      const e = await open(patientId, { dating: lmp(117), fetusCount: 2, note: 'GHI CHÚ RIÊNG', encounterId });
      await act(token.doctor, patientId, e.id, 'risk', { riskFactors: ['HYPERTENSION'], riskOther: 'LÝ DO RIÊNG', riskLevel: 'HIGH', version: e.version });
      const tag = { gestationalDays: 117, overdue: false, fetusCount: 2, highRisk: true };
      for (const t of [token.rec, token.nurse]) {
        const flags = await get(t, `/patients/${patientId}/care-episode-flags`);
        expect(flags.body.data).toEqual({ openKinds: ['PREGNANCY'], pregnancy: tag });
        expect((await get(t, `/patients/${patientId}/care-episodes`)).status).toBe(403);
        for (const action of ['pregnancy', 'risk', 'close', `infants/${randomUUID()}/patient`]) expect((await act(t, patientId, e.id, action, {})).status, action).toBe(403);
      }
      const queue = await get(token.rec, `/reception/list?date=${today}`);
      expect(queue.status, JSON.stringify(queue.body)).toBe(200);
      expect((queue.body.data.items as ReceptionListItem[]).find((i) => i.encounterId === encounterId)!.pregnancy).toEqual(tag);
      expect(JSON.stringify(queue.body)).not.toMatch(/RIÊNG|HYPERTENSION/);
      expect(JSON.stringify(queue.body)).not.toContain(e.dueDate);

      const print = await get(token.doctor, `/encounters/${encounterId}/prescription-print-info`);
      expect(print.status, JSON.stringify(print.body)).toBe(200);
      expect(print.body.data.pregnancy).toEqual({ gestationalDays: 117, dueDate: e.dueDate });
      const nursePrint = await get(token.nurse, `/encounters/${encounterId}/prescription-print-info`);
      if (nursePrint.status === 200) expect(nursePrint.body.data.pregnancy).toEqual({ gestationalDays: 117, dueDate: null });
    });

    it('phiếu chỉ định có dòng tuổi thai theo ngày khám; hồ sơ kết thúc rồi in lại ngày cũ vẫn đúng', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      const e = await open(patientId, { dating: lmp(117), encounterId });
      await privileged.encounter.update({ where: { id: encounterId }, data: { status: 'IN_CONSULTATION', startedAt: new Date() } });
      const saved = await http().put(`/api/v1/encounters/${encounterId}/clinical-orders`).set({ Authorization: `Bearer ${token.doctor}` }).send({ items: [{ itemKind: 'FREE_TEXT', freeTextName: 'Siêu âm thai', performance: 'EXTERNAL', quantity: 1 }], packages: [] });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      expect(saved.body.data.order.pregnancy).toEqual({ gestationalDays: 117, dueDate: e.dueDate });
      await privileged.encounter.update({ where: { id: encounterId }, data: { checkedInAt: new Date(Date.now() - 3 * 86_400_000) } });
      items(await act(token.doctor, patientId, e.id, 'close', { outcome: 'LOST', closedOn: today, version: e.version }));
      expect((await get(token.doctor, `/encounters/${encounterId}/clinical-orders`)).body.data.order.pregnancy).toEqual({ gestationalDays: 114, dueDate: e.dueDate });
    });

    it('từ 42 tuần: nhãn chuyển sang nhắc, không còn tuổi thai, giấy in bỏ dòng', async () => {
      const patientId = await createPatient();
      const encounterId = await visit(patientId);
      await open(patientId, { dating: lmp(294), encounterId });
      expect((await get(token.rec, `/patients/${patientId}/care-episode-flags`)).body.data.pregnancy).toMatchObject({ gestationalDays: null, overdue: true });
      expect((await get(token.doctor, `/encounters/${encounterId}/prescription-print-info`)).body.data.pregnancy).toBeNull();
    });
  });

  it('công ty B: mọi đường dẫn mới → 404 và không đổi dữ liệu; bé của hồ sơ khác → 404', async () => {
    const [patientId, otherId] = [await createPatient(), await createPatient()];
    const [e, other] = [await open(patientId), await open(otherId)];
    const [closed] = items(await act(token.doctor, otherId, other.id, 'close', { ...birth, version: other.version }));
    const child = { fullName: 'X', gender: 'male', dob: today, guardianName: 'M', guardianRelationship: 'Mẹ', phone: '0900000021', gestationalAgeWeeks: null, deliveryMethod: null, birthWeightGram: null };
    const url = `infants/${closed!.infants[0]!.id}/patient`;
    const results = await Promise.all([
      act(token.tenantB, patientId, e.id, 'pregnancy', { ...basic, version: 1 }),
      act(token.tenantB, patientId, e.id, 'risk', { riskFactors: [], riskOther: null, riskLevel: 'HIGH', version: 1 }),
      act(token.tenantB, otherId, other.id, url, child),
      act(token.doctor, patientId, e.id, url, child),
      act(token.doctor, patientId, other.id, 'risk', { riskFactors: [], riskOther: null, riskLevel: 'HIGH', version: 1 }),
    ]);
    expect(results.map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
    expect(await privileged.careEpisode.findUniqueOrThrow({ where: { id: e.id } })).toMatchObject({ version: 1, riskLevel: null });
    expect(await privileged.patient.count({ where: { fullName: 'X', tenantId: { in: [tenantA, fixture.tenantB.id] } } })).toBe(0);
  });

  it('gộp hồ sơ: lần tự ghi không mất khi hai bên đều có tiền sử; hồ sơ bé bị gộp thì liên kết trỏ sang hồ sơ nhận', async () => {
    const [source, target, babyTarget] = [await createPatient(), await createPatient(), await createPatient(today, 'male')];
    for (const id of [source, target]) {
      const e = await open(id);
      items(await act(token.doctor, id, e.id, 'close', { ...birth, version: e.version }));
    }
    const closed = (await list(token.doctor, source))[0]!;
    const child = { fullName: 'Bé gộp', gender: 'male', dob: today, guardianName: 'M', guardianRelationship: 'Mẹ', phone: '0900000021', gestationalAgeWeeks: null, deliveryMethod: null, birthWeightGram: null };
    const baby = items(await act(token.doctor, source, closed.id, `infants/${closed.infants[0]!.id}/patient`, child), 201)[0]!.infants[0]!.patient!;
    for (const body of [{ sourceId: baby.id, targetId: babyTarget }, { sourceId: source, targetId: target }]) expect((await post(token.admin, '/patients/merge', body)).status).toBe(200);
    const merged = await list(token.doctor, target);
    expect(merged).toHaveLength(2);
    expect(merged.find((e) => e.id === closed.id)!.infants[0]!.patient!.id).toBe(babyTarget);
    expect((await history(token.doctor, target)).item).toMatchObject({ para: { term: 2, living: 2 } });
    items(await act(token.doctor, target, closed.id, 'reopen', { reason: 'Nhầm', version: merged.find((e) => e.id === closed.id)!.version }));
    expect((await history(token.doctor, target)).item).toMatchObject({ para: { term: 1, living: 1 } });
  });
});
