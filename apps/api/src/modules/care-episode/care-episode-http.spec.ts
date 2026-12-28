import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { getVietnamDateString } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e — Hồ sơ quản lý dài hạn và lượt khám ở chi nhánh nhiều loại (gói Sản phụ khoa S0, docs/DECISIONS.md #359): gợi ý chuyên khoa, tự gắn, mở, đóng, mở lại,
 * gắn, gỡ, nhãn cho lễ tân, gộp hồ sơ bệnh nhân, phân quyền từng vai trò, cách ly công ty khác và chi nhánh khác.
 */
describe('HTTP e2e — Hồ sơ thai kỳ và chuyên khoa của lượt khám', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantA: string;
  const password = 'Test@12345';
  const today = getVietnamDateString();
  const token = { admin: '', doctor: '', doctorB: '', recA: '', recB: '', nurse: '', tenantB: '' };
  let doctorId: string;
  let branchA: string;
  let branchB: string;

  const http = () => request(app.getHttpServer());
  const authed = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(`/api/v1${url}`).set(authed(t));
  const post = (t: string, url: string, body: object) => http().post(`/api/v1${url}`).set(authed(t)).send(body);
  const outcome = (res: { status: number; body: { error?: { code?: string } } }) => [res.status, res.body.error?.code];

  async function createUser(tenantId: string, roleName: string, ...branchIds: string[]): Promise<{ id: string; token: string }> {
    const username = `e2e-ce-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, ...by } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, ...by } });
    for (const branchId of branchIds) await privileged.userBranch.create({ data: { tenantId, userId: user.id, branchId, ...by } });
    const res = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { id: user.id, token: res.body.data.accessToken as string };
  }

  async function createPatient(gender = 'female', dob = '1997-05-10'): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const patient = await privileged.patient.create({
      data: { tenantId: tenantA, patientCode: `BN-CE-${n}`, fullName: `Người bệnh thử ${n}`, dob: new Date(dob), gender, phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  const receive = (t: string, patientId: string, specialty?: string) =>
    post(t, '/reception/direct', {
      patientId,
      doctorId,
      checkedInAt: new Date().toISOString(),
      services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
      receptionTypeCode: 'RT_NEW',
      examFormCode: 'EF_NORMAL',
      ...(specialty ? { specialty } : {}),
    });

  async function visit(t: string, patientId: string, specialty?: string): Promise<{ id: string; specialty: string; careEpisodeId: string | null }> {
    const res = await receive(t, patientId, specialty);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  }

  const setBranch = (id: string, enabledSpecialties: string[]) => privileged.branch.update({ where: { id }, data: { enabledSpecialties } });
  const complete = (id: string) => privileged.encounter.update({ where: { id }, data: { status: 'COMPLETED', completedAt: new Date() } });
  const openEpisode = (t: string, patientId: string, extra: object = {}) => post(t, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ 2026', openedOn: today, ...extra });

  async function opened(patientId: string, extra: object = {}): Promise<{ id: string; version: number }> {
    const res = await openEpisode(token.doctor, patientId, extra);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return res.body.data.items[0];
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
    fixture = await createTwoTenantFixture(privileged, 'Care episode e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantA);
    await setBranch(await getDefaultBranchId(privileged, fixture.tenantB.id), ['obstetric']);

    token.admin = (await createUser(tenantA, 'clinic_admin')).token;
    const created = await post(token.admin, '/branches', { name: 'Chi nhánh Đa khoa e2e' });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    branchB = created.body.data.id as string;
    await setBranch(branchA, ['general', 'pediatric', 'obstetric']);

    const doctor = await createUser(tenantA, 'doctor', branchA);
    doctorId = doctor.id;
    token.doctor = doctor.token;
    token.doctorB = (await createUser(tenantA, 'doctor', branchB)).token;
    token.recA = (await createUser(tenantA, 'receptionist', branchA)).token;
    token.recB = (await createUser(tenantA, 'receptionist', branchB)).token;
    token.nurse = (await createUser(tenantA, 'nurse', branchA)).token;
    token.tenantB = (await createUser(fixture.tenantB.id, 'clinic_admin')).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('chuyên khoa của lượt khám', () => {
    it('chi nhánh ba loại: máy chủ gợi ý theo tuổi và giới, lễ tân đổi được', async () => {
      expect((await visit(token.recA, await createPatient('male', '2023-03-01'))).specialty).toBe('pediatric');
      expect((await visit(token.recA, await createPatient())).specialty).toBe('obstetric');
      expect((await visit(token.recA, await createPatient('male', '1963-01-01'))).specialty).toBe('general');
      expect((await visit(token.recA, await createPatient(), 'general')).specialty).toBe('general');
    });

    it('gửi chuyên khoa chi nhánh không bật → 409, không tạo lượt khám', async () => {
      const patientId = await createPatient();
      expect(outcome(await receive(token.recB, patientId, 'obstetric'))).toEqual([409, 'ENCOUNTER_SPECIALTY_NOT_ENABLED']);
      expect(outcome(await receive(token.recA, patientId, 'dental'))[0]).toBe(400);
      expect(await privileged.encounter.count({ where: { patientId } })).toBe(0);
    });

    it('chi nhánh Nhi và Sản, người bệnh nam 40 tuổi: không gửi → 400 bắt chọn; chọn rồi thì nhận', async () => {
      await setBranch(branchA, ['pediatric', 'obstetric']);
      try {
        const patientId = await createPatient('male', '1986-01-01');
        expect(outcome(await receive(token.recA, patientId))).toEqual([400, 'ENCOUNTER_SPECIALTY_REQUIRED']);
        expect((await visit(token.recA, patientId, 'pediatric')).specialty).toBe('pediatric');
      } finally {
        await setBranch(branchA, ['general', 'pediatric', 'obstetric']);
      }
    });
  });

  describe('mở, tự gắn, gỡ, gắn tay', () => {
    it('mở hồ sơ gắn luôn lượt hôm nay; lượt Sản sau đó tự gắn, lượt Đa khoa thì không', async () => {
      const patientId = await createPatient();
      const first = await visit(token.recA, patientId);
      expect(first.careEpisodeId).toBeNull();
      const episode = await opened(patientId, { encounterId: first.id, note: 'Theo dõi' });
      expect(episode).toMatchObject({ title: 'Thai kỳ 2026', openedOn: today, note: 'Theo dõi', closedOn: null, encounterCount: 1, completedCount: 0 });

      expect((await visit(token.recA, patientId)).careEpisodeId).toBe(episode.id);
      const general = await visit(token.recA, patientId, 'general');
      expect(general.careEpisodeId).toBeNull();

      const url = `/patients/${patientId}/care-episodes/${episode.id}`;
      const attached = await post(token.doctor, `${url}/attach`, { encounterIds: [general.id] });
      expect(attached.status).toBe(200);
      expect(attached.body.data.items[0].encounterCount).toBe(3);
      const detached = await post(token.doctor, `${url}/detach`, { encounterId: general.id });
      expect(detached.body.data.items[0].encounterCount).toBe(2);
      expect(outcome(await post(token.doctor, `${url}/detach`, { encounterId: general.id }))).toEqual([409, 'CARE_EPISODE_ENCOUNTER_CONFLICT']);

      const actions = (await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityType: 'care_episode', entityId: episode.id }, orderBy: { occurredAt: 'asc' } })).map((r) => r.action);
      expect(actions).toEqual(['care_episode.opened', 'care_episode.encounters_attached', 'care_episode.encounter_detached']);
    });

    it('mỗi người bệnh một hồ sơ đang mở; hai người bấm cùng lúc thì chỉ một hồ sơ được tạo', async () => {
      const patientId = await createPatient();
      const both = await Promise.all([openEpisode(token.doctor, patientId), openEpisode(token.admin, patientId)]);
      expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(outcome(await openEpisode(token.doctor, patientId))).toEqual([409, 'CARE_EPISODE_ALREADY_OPEN']);
      expect(await privileged.careEpisode.count({ where: { patientId } })).toBe(1);
    });

    it('từ chối: người bệnh nam, ngày mở sau hôm nay hoặc trước ngày sinh, tên trống, chi nhánh không có loại Sản phụ khoa', async () => {
      expect(outcome(await openEpisode(token.doctor, await createPatient('male')))).toEqual([400, 'CARE_EPISODE_INVALID']);
      const patientId = await createPatient();
      expect(outcome(await openEpisode(token.doctor, patientId, { openedOn: '2099-01-01' }))).toEqual([400, 'CARE_EPISODE_INVALID']);
      expect(outcome(await openEpisode(token.doctor, patientId, { openedOn: '1990-01-01' }))).toEqual([400, 'CARE_EPISODE_INVALID']);
      expect((await openEpisode(token.doctor, patientId, { title: '   ' })).status).toBe(400);
      expect(outcome(await openEpisode(token.doctorB, patientId))).toEqual([409, 'SPECIALTY_NOT_ENABLED']);
      expect(await privileged.careEpisode.count({ where: { patientId } })).toBe(0);
    });

    it('lượt khám của người bệnh khác → 404; lượt đã huỷ, lượt đang thuộc hồ sơ khác → 409', async () => {
      const [patientId, otherId] = [await createPatient(), await createPatient()];
      const episode = await opened(patientId);
      const url = `/patients/${patientId}/care-episodes/${episode.id}/attach`;
      const foreign = await visit(token.recA, otherId);
      expect((await post(token.doctor, url, { encounterIds: [foreign.id] })).status).toBe(404);
      const cancelled = await visit(token.recA, patientId, 'general');
      await privileged.encounter.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
      expect(outcome(await post(token.doctor, url, { encounterIds: [cancelled.id] }))).toEqual([409, 'CARE_EPISODE_ENCOUNTER_CONFLICT']);
      // CSDL tự chặn gắn chéo người bệnh kể cả khi mã nguồn sai.
      await expect(privileged.encounter.update({ where: { id: foreign.id }, data: { careEpisodeId: episode.id } })).rejects.toThrow();
    });
  });

  describe('đóng, mở lại', () => {
    it('đóng rồi thì không gắn thêm, lượt Sản mới không tự gắn; mở lại bắt buộc lý do', async () => {
      const patientId = await createPatient();
      const episode = await opened(patientId);
      const url = `/patients/${patientId}/care-episodes/${episode.id}`;
      expect(outcome(await post(token.doctor, `${url}/close`, { outcome: 'LOST', closedOn: '2020-01-01', version: episode.version }))).toEqual([400, 'CARE_EPISODE_INVALID']);
      expect(outcome(await post(token.doctor, `${url}/close`, { outcome: 'LOST', closedOn: today, version: episode.version + 5 }))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      const closed = await post(token.doctor, `${url}/close`, { outcome: 'LOST', closedOn: today, closeNote: 'Đã sinh', version: episode.version });
      expect(closed.status, JSON.stringify(closed.body)).toBe(200);
      expect(closed.body.data.items[0]).toMatchObject({ outcome: 'LOST', closedOn: today, closeNote: 'Đã sinh', closedByName: 'User doctor' });

      const later = await visit(token.recA, patientId);
      expect(later.careEpisodeId).toBeNull();
      expect(outcome(await post(token.doctor, `${url}/attach`, { encounterIds: [later.id] }))).toEqual([409, 'CARE_EPISODE_CLOSED']);
      expect(outcome(await post(token.doctor, `${url}/close`, { outcome: 'LOST', closedOn: today, version: episode.version + 1 }))).toEqual([409, 'CARE_EPISODE_CLOSED']);

      expect((await post(token.doctor, `${url}/reopen`, { reason: ' ', version: episode.version + 1 })).status).toBe(400);
      const reopened = await post(token.doctor, `${url}/reopen`, { reason: 'Đóng nhầm', version: episode.version + 1 });
      expect(reopened.body.data.items[0]).toMatchObject({ closedOn: null, closedByName: null, reopenReason: 'Đóng nhầm' });
    });

    it('không mở lại được khi đang có hồ sơ khác mở', async () => {
      const patientId = await createPatient();
      const old = await opened(patientId);
      await post(token.doctor, `/patients/${patientId}/care-episodes/${old.id}/close`, { outcome: 'LOST', closedOn: today, version: old.version });
      await opened(patientId, { title: 'Thai kỳ mới' });
      expect(outcome(await post(token.doctor, `/patients/${patientId}/care-episodes/${old.id}/reopen`, { reason: 'Đóng nhầm', version: old.version + 1 }))).toEqual([409, 'CARE_EPISODE_ALREADY_OPEN']);
    });
  });

  describe('phân quyền', () => {
    it('lễ tân, điều dưỡng: chỉ thấy nhãn đang có hồ sơ, không xem được hồ sơ và không thao tác được', async () => {
      const patientId = await createPatient();
      const encounter = await visit(token.recA, patientId);
      const episode = await opened(patientId, { encounterId: encounter.id });
      const url = `/patients/${patientId}`;
      for (const t of [token.recA, token.nurse]) {
        const flags = await get(t, `${url}/care-episode-flags`);
        expect(flags.body.data).toEqual({ openKinds: ['PREGNANCY'], pregnancy: { gestationalDays: null, overdue: false, fetusCount: 1, highRisk: false } });
        expect((await get(t, `${url}/care-episodes`)).status).toBe(403);
        expect((await openEpisode(t, patientId)).status).toBe(403);
        expect((await post(t, `${url}/care-episodes/${episode.id}/close`, { outcome: 'LOST', closedOn: today, version: 1 })).status).toBe(403);
        expect((await post(t, `${url}/care-episodes/${episode.id}/reopen`, { reason: 'x', version: 1 })).status).toBe(403);
        expect((await post(t, `${url}/care-episodes/${episode.id}/attach`, { encounterIds: [encounter.id] })).status).toBe(403);
        expect((await post(t, `${url}/care-episodes/${episode.id}/detach`, { encounterId: encounter.id })).status).toBe(403);
      }
      // Lịch sử khám: không gửi liên kết hồ sơ và không cho lọc theo hồ sơ.
      const history = await get(token.recA, `/encounters/by-patient/${patientId}/history?status=ALL`);
      expect(history.body.data.items[0].careEpisodeId).toBeNull();
      expect((await get(token.recA, `/encounters/by-patient/${patientId}/history?status=ALL&careEpisodeId=${episode.id}`)).status).toBe(403);
      // Xem hồ sơ có ghi nhật ký.
      expect((await get(token.doctor, `${url}/care-episodes`)).status).toBe(200);
      expect(await privileged.auditLog.count({ where: { tenantId: tenantA, entityType: 'patient', entityId: patientId, action: { contains: 'view' } } })).toBeGreaterThan(0);
    });
  });

  describe('danh sách lượt khám theo hồ sơ', () => {
    it('lọc theo hồ sơ và theo "chưa thuộc hồ sơ nào", phân trang riêng từng nhóm', async () => {
      const patientId = await createPatient();
      const episode = await opened(patientId);
      const inside: string[] = [];
      for (let i = 0; i < 3; i++) inside.push((await visit(token.recA, patientId)).id);
      const outside = await visit(token.recA, patientId, 'general');
      for (const id of [...inside, outside.id]) await complete(id);
      const list = (query: string) => get(token.doctor, `/encounters/by-patient/${patientId}/history?${query}`);

      const page1 = await list(`careEpisodeId=${episode.id}&limit=2`);
      const page2 = await list(`careEpisodeId=${episode.id}&limit=2&cursor=${page1.body.data.nextCursor}`);
      const ids = [...page1.body.data.items, ...page2.body.data.items].map((i: { encounterId: string }) => i.encounterId);
      expect(ids.sort()).toEqual([...inside].sort());
      expect(page2.body.data.nextCursor).toBeNull();
      const none = await list('careEpisodeId=none');
      expect(none.body.data.items.map((i: { encounterId: string }) => i.encounterId)).toEqual([outside.id]);
      const episodes = await get(token.doctor, `/patients/${patientId}/care-episodes`);
      expect(episodes.body.data.items[0]).toMatchObject({ encounterCount: 3, completedCount: 3 });
    });
  });

  describe('cách ly công ty và chi nhánh', () => {
    it('công ty B: mọi đường dẫn theo người bệnh công ty A → 404, dữ liệu không đổi', async () => {
      const patientId = await createPatient();
      const encounter = await visit(token.recA, patientId);
      const episode = await opened(patientId);
      const url = `/patients/${patientId}`;
      const t = token.tenantB;
      const results = await Promise.all([
        get(t, `${url}/care-episode-flags`),
        get(t, `${url}/care-episodes`),
        openEpisode(t, patientId),
        post(t, `${url}/care-episodes/${episode.id}/close`, { outcome: 'LOST', closedOn: today, version: 1 }),
        post(t, `${url}/care-episodes/${episode.id}/reopen`, { reason: 'x', version: 1 }),
        post(t, `${url}/care-episodes/${episode.id}/attach`, { encounterIds: [encounter.id] }),
        post(t, `${url}/care-episodes/${episode.id}/detach`, { encounterId: encounter.id }),
      ]);
      expect(results.map((r) => r.status)).toEqual(results.map(() => 404));
      const row = await privileged.careEpisode.findUniqueOrThrow({ where: { id: episode.id } });
      expect([row.closedOn, row.version]).toEqual([null, 1]);
    });

    it('chi nhánh khác cùng công ty: xem, đóng được hồ sơ chung; lượt đang dở ở chi nhánh kia → 404, lượt đã hoàn tất thì gắn được', async () => {
      const patientId = await createPatient();
      const episode = await opened(patientId);
      const encounter = await visit(token.recA, patientId, 'general');
      const url = `/patients/${patientId}/care-episodes`;
      expect((await get(token.doctorB, url)).body.data.items).toHaveLength(1);
      expect((await post(token.doctorB, `${url}/${episode.id}/attach`, { encounterIds: [encounter.id] })).status).toBe(404);
      await complete(encounter.id);
      expect((await post(token.doctorB, `${url}/${episode.id}/attach`, { encounterIds: [encounter.id] })).status).toBe(200);
      expect((await post(token.doctorB, `${url}/${episode.id}/close`, { outcome: 'LOST', closedOn: today, version: episode.version })).status).toBe(200);
    });
  });

  describe('gộp hồ sơ bệnh nhân', () => {
    const merge = (sourceId: string, targetId: string) => post(token.admin, '/patients/merge', { sourceId, targetId });

    it('hồ sơ thai kỳ và lượt khám đã gắn chuyển sang hồ sơ đích, đếm đủ lượt', async () => {
      const [source, target] = [await createPatient(), await createPatient()];
      const episode = await opened(source);
      const inside = await visit(token.recA, source);
      await visit(token.recA, source, 'general');
      const res = await merge(source, target);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.movedEncounterCount).toBe(2);
      expect(await privileged.encounter.count({ where: { patientId: target } })).toBe(2);
      expect((await privileged.encounter.findUniqueOrThrow({ where: { id: inside.id } })).careEpisodeId).toBe(episode.id);
      expect((await get(token.doctor, `/patients/${target}/care-episodes`)).body.data.items[0]).toMatchObject({ id: episode.id, closedOn: null, encounterCount: 1 });
      expect(outcome(await openEpisode(token.doctor, source))).toEqual([409, 'PATIENT_ALREADY_MERGED']);
    });

    it('hai bên cùng đang mở: giữ hồ sơ của bên nhận, hồ sơ bên nguồn được đóng kèm ghi chú, không mất lượt khám', async () => {
      const [source, target] = [await createPatient(), await createPatient()];
      const fromSource = await opened(source, { title: 'Bên nguồn' });
      await visit(token.recA, source);
      const kept = await opened(target, { title: 'Bên nhận' });
      expect((await merge(source, target)).status).toBe(200);
      const items = (await get(token.doctor, `/patients/${target}/care-episodes`)).body.data.items;
      expect(items.map((i: { id: string }) => i.id)).toEqual([kept.id, fromSource.id]);
      expect(items[1]).toMatchObject({ closedOn: today, encounterCount: 1 });
      expect(items[1].closeNote).toContain('gộp hồ sơ');
    });
  });
});
