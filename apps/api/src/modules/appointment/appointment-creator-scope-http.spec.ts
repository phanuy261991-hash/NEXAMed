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

/**
 * HTTP e2e cho phạm vi dữ liệu `created` của lịch hẹn (docs/DECISIONS.md #323): công tắc "Chỉ xem chi tiết lịch hẹn do mình tạo" (mặc định TẮT).
 * BẬT + vai trò có phạm vi `created`: lịch người khác tạo (kể cả đặt online) bị XOÁ họ tên/SĐT/mã/lý do/nguồn ở MÁY CHỦ nhưng vẫn hiện giờ + bác sĩ + trạng thái (ô bận);
 * mở/sửa/dời/huỷ lịch đó → 403 `APPOINTMENT_DETAIL_RESTRICTED`; Tiếp nhận qua `reveal-for-checkin` (ghi nhật ký). TẮT lại → không còn hiệu lực. Cô lập công ty + chi nhánh.
 */
describe('HTTP e2e — phạm vi lịch hẹn "Do tôi tạo" (#323)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let adminToken: string; // clinic_admin: bật/tắt công tắc + lưu ma trận vai trò
  let r1Token: string;
  let r2Token: string;
  let globalToken: string; // lễ tân phạm vi Toàn bộ
  let doctorToken: string;
  let doctorId: string;
  let noEncounterToken: string; // chỉ có appointment.read
  let otherBranchToken: string;
  let tenantBReceptionToken: string;
  let restrictedRoleId: string;
  let r1Id: string;

  let apptR1: { id: string; version: number };
  let apptR2: { id: string; version: number };
  let apptGlobal: { id: string; version: number };
  let apptOnline: { id: string; version: number };

  function iso(hour: number, minute: number) {
    return new Date(Date.UTC(2026, 7, 21, hour, minute, 0)).toISOString();
  }

  async function book(token: string, minute: number, name: string) {
    const res = await http()
      .post('/api/v1/appointments')
      .set(authed(token))
      .send({ doctorId, fullName: name, phone: '0911222333', reason: `Lý do ${name}`, scheduledAt: iso(2, minute), source: 'phone' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { id: res.body.data.id as string, version: res.body.data.version as number };
  }

  async function setToggle(value: boolean) {
    const res = await http().patch('/api/v1/clinic-settings').set(authed(adminToken)).send({ appointmentCreatorScopeEnabled: value });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  async function listItems(token: string) {
    const res = await http().get('/api/v1/appointments').query({ date: '2026-08-21', limit: 100 }).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items as Array<Record<string, unknown>>;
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

    fixture = await createTwoTenantFixture(privileged, 'Appointment creator scope e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    const A = fixture.tenantA.id;

    // Vai trò "chỉ lịch do tôi tạo": xem/sửa/huỷ = created, đặt lịch + tiếp nhận = global.
    restrictedRoleId = await h.createRoleWithPermissions(A, `rl-created-${randomUUID().slice(0, 8)}`, [
      ['appointment', 'read'],
      ['appointment', 'create'],
      ['appointment', 'update'],
      ['appointment', 'cancel'],
      ['encounter', 'create'],
    ]);
    const scoped = await privileged.permission.findMany({ where: { OR: [{ module: 'appointment', action: { in: ['read', 'update', 'cancel'] } }] } });
    await privileged.rolePermission.updateMany({ where: { tenantId: A, roleId: restrictedRoleId, permissionId: { in: scoped.map((p) => p.id) } }, data: { dataScope: 'created' } });
    const readOnlyRoleId = await h.createRoleWithPermissions(A, `rl-readonly-${randomUUID().slice(0, 8)}`, [['appointment', 'read']]);

    const login = async (user: { username: string }) => h.login(A, user.username);
    adminToken = await login(await h.createUser(A, { name: 'clinic_admin' }, 'admin'));
    const r1 = await h.createUser(A, { id: restrictedRoleId }, 'r1');
    r1Id = r1.id;
    r1Token = await login(r1);
    r2Token = await login(await h.createUser(A, { id: restrictedRoleId }, 'r2'));
    globalToken = await login(await h.createUser(A, { name: 'receptionist' }, 'global'));
    const doctor = await h.createUser(A, { name: 'doctor' }, 'doctor');
    doctorId = doctor.id;
    doctorToken = await login(doctor);
    noEncounterToken = await login(await h.createUser(A, { id: readOnlyRoleId }, 'readonly'));
    tenantBReceptionToken = await h.login(fixture.tenantB.id, (await h.createUser(fixture.tenantB.id, { name: 'receptionist' }, 'b-recep')).username);

    apptR1 = await book(r1Token, 0, 'Khách của R1');
    apptR2 = await book(r2Token, 15, 'Khách của R2');
    apptGlobal = await book(globalToken, 30, 'Khách của lễ tân chung');
    apptOnline = await book(globalToken, 45, 'Khách đặt online');
    // Lịch đặt online/hệ thống: người tạo không phải nhân viên nào → với vai trò bị giới hạn là "người khác".
    await privileged.appointment.update({ where: { id: apptOnline.id }, data: { createdBy: randomUUID() } });

    // Người ở CHI NHÁNH KHÁC cùng công ty (vai trò Toàn bộ).
    const otherBranch = await privileged.branch.create({ data: { tenantId: A, code: `ZS${Date.now() % 100000}`, name: 'Chi nhánh khác', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const stranger = await h.createUser(A, { name: 'receptionist' }, 'other-branch', [otherBranch.id]);
    otherBranchToken = await login(stranger);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('công tắc TẮT (mặc định): vai trò có phạm vi created vẫn xem đủ chi tiết, danh sách không có trường người tạo', async () => {
    const items = await listItems(r1Token);
    const other = items.find((i) => i.id === apptR2.id)!;
    expect(other.fullName).toBe('Khách của R2');
    expect(other.restricted).toBeUndefined();
    expect(other.createdByName).toBeUndefined();
    expect((await http().get(`/api/v1/appointments/${apptR2.id}`).set(authed(r1Token))).status).toBe(200);
  });

  it('lưu ma trận: phạm vi created chỉ cho appointment.read/update/cancel — gán cho quyền khác → 400 DATA_SCOPE_NOT_ALLOWED', async () => {
    const patientRead = await privileged.permission.findFirstOrThrow({ where: { module: 'patient', action: 'read' } });
    const role = await privileged.role.findUniqueOrThrow({ where: { id: restrictedRoleId } });
    const res = await http()
      .put(`/api/v1/roles/${restrictedRoleId}/permissions`)
      .set(authed(adminToken))
      .send({ version: role.version, entries: [{ permissionId: patientRead.id, dataScope: 'created' }] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('DATA_SCOPE_NOT_ALLOWED');
  });

  describe('công tắc BẬT', () => {
    beforeAll(async () => {
      await setToggle(true);
    });
    afterAll(async () => {
      await setToggle(false);
    });

    it('GET /clinic-settings trả cờ appointmentCreatorScopeEnabled = true', async () => {
      const res = await http().get('/api/v1/clinic-settings').set(authed(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.data.appointmentCreatorScopeEnabled).toBe(true);
    });

    it('danh sách: vẫn đủ mọi lịch (ô bận); lịch của mình đủ chi tiết, lịch người khác bị XOÁ họ tên/SĐT/mã/lý do/nguồn', async () => {
      const items = await listItems(r1Token);
      for (const id of [apptR1.id, apptR2.id, apptGlobal.id, apptOnline.id]) expect(items.some((i) => i.id === id)).toBe(true);

      const mine = items.find((i) => i.id === apptR1.id)!;
      expect(mine).toMatchObject({ fullName: 'Khách của R1', phone: '0911222333', restricted: false });
      expect(mine.bookingCode).toMatch(/^LH/);

      for (const id of [apptR2.id, apptGlobal.id, apptOnline.id]) {
        const other = items.find((i) => i.id === id)!;
        expect(other).toMatchObject({ restricted: true, fullName: '', phone: '', bookingCode: '', reason: null, source: null, cancelReason: null, patientId: null });
        expect(other.scheduledAt).toBeTruthy();
        expect(other.doctorId).toBe(doctorId);
        expect(other.status).toBe('SCHEDULED');
      }
      // Tên người tạo cho cột "Người tạo"; lịch đặt online (người tạo không còn/không phải nhân viên) → null.
      expect(items.find((i) => i.id === apptR2.id)!.createdByName).toBe('User r2');
      expect(items.find((i) => i.id === apptOnline.id)!.createdByName).toBeNull();
      // Không lọt chuỗi chi tiết nào của lịch người khác vào phản hồi.
      const raw = JSON.stringify(items.filter((i) => i.id !== apptR1.id));
      for (const secret of ['Khách của R2', 'Khách đặt online', 'Lý do Khách', '0911222333']) expect(raw).not.toContain(secret);
    });

    it('xem chi tiết: lịch của mình 200; lịch người khác → 403 APPOINTMENT_DETAIL_RESTRICTED', async () => {
      expect((await http().get(`/api/v1/appointments/${apptR1.id}`).set(authed(r1Token))).status).toBe(200);
      const res = await http().get(`/api/v1/appointments/${apptR2.id}`).set(authed(r1Token));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('APPOINTMENT_DETAIL_RESTRICTED');
    });

    it('sửa/dời/huỷ/không đến lịch người khác → 403 APPOINTMENT_DETAIL_RESTRICTED, lịch không đổi', async () => {
      const t = authed(r1Token);
      const edit = await http().patch(`/api/v1/appointments/${apptR2.id}`).set(t).send({ doctorId, scheduledAt: iso(3, 0), durationMinutes: 15, version: apptR2.version });
      const resched = await http().post(`/api/v1/appointments/${apptR2.id}/reschedule`).set(t).send({ doctorId, scheduledAt: iso(3, 15), version: apptR2.version });
      const cancel = await http().post(`/api/v1/appointments/${apptR2.id}/cancel`).set(t).send({ cancelReason: 'thử', version: apptR2.version });
      const noShow = await http().post(`/api/v1/appointments/${apptR2.id}/no-show`).set(t).send({ version: apptR2.version });
      for (const res of [edit, resched, cancel, noShow]) {
        expect(res.status, JSON.stringify(res.body)).toBe(403);
        expect(res.body.error.code).toBe('APPOINTMENT_DETAIL_RESTRICTED');
      }
      const row = await privileged.appointment.findUniqueOrThrow({ where: { id: apptR2.id } });
      expect(row.status).toBe('SCHEDULED');
      expect(row.version).toBe(apptR2.version);
    });

    it('Tiếp nhận: reveal-for-checkin trả ĐỦ thông tin lịch người khác tạo và ghi nhật ký appointment.revealed', async () => {
      const res = await http().post(`/api/v1/appointments/${apptR2.id}/reveal-for-checkin`).set(authed(r1Token));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ id: apptR2.id, fullName: 'Khách của R2', phone: '0911222333' });
      const log = await privileged.auditLog.findFirst({ where: { tenantId: fixture.tenantA.id, action: 'appointment.revealed', entityId: apptR2.id } });
      expect(log?.actorId).toBe(r1Id);
    });

    it('reveal-for-checkin cần quyền encounter.create: vai trò chỉ có appointment.read → 403', async () => {
      const res = await http().post(`/api/v1/appointments/${apptR2.id}/reveal-for-checkin`).set(authed(noEncounterToken));
      expect(res.status).toBe(403);
    });

    it('vai trò phạm vi Toàn bộ (lễ tân thường) và bác sĩ (phạm vi cá nhân) vẫn thấy đủ chi tiết; có cột người tạo', async () => {
      const globalItems = await listItems(globalToken);
      expect(globalItems.find((i) => i.id === apptR2.id)).toMatchObject({ fullName: 'Khách của R2', restricted: false, createdByName: 'User r2' });
      const doctorItems = await listItems(doctorToken);
      expect(doctorItems.find((i) => i.id === apptR2.id)).toMatchObject({ fullName: 'Khách của R2', restricted: false });
      expect((await http().get(`/api/v1/appointments/${apptR2.id}`).set(authed(doctorToken))).status).toBe(200);
    });

    it('lịch của mình vẫn sửa/huỷ được bình thường', async () => {
      const res = await http().post(`/api/v1/appointments/${apptR1.id}/cancel`).set(authed(r1Token)).send({ cancelReason: 'khách xin huỷ', version: apptR1.version });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.status).toBe('CANCELLED');
    });

    it('cô lập công ty: công ty B không thấy lịch công ty A và reveal → 404', async () => {
      const items = await listItems(tenantBReceptionToken);
      expect(items.some((i) => i.id === apptR2.id)).toBe(false);
      const res = await http().post(`/api/v1/appointments/${apptR2.id}/reveal-for-checkin`).set(authed(tenantBReceptionToken));
      expect(res.status).toBe(404);
    });

    it('cô lập chi nhánh: người ở chi nhánh khác cùng công ty không thấy lịch, không mở, không reveal (404)', async () => {
      const items = await listItems(otherBranchToken);
      expect(items.some((i) => i.id === apptR2.id)).toBe(false);
      expect((await http().get(`/api/v1/appointments/${apptR2.id}`).set(authed(otherBranchToken))).status).toBe(404);
      expect((await http().post(`/api/v1/appointments/${apptR2.id}/reveal-for-checkin`).set(authed(otherBranchToken))).status).toBe(404);
    });
  });

  it('TẮT lại công tắc: lựa chọn created vẫn lưu nhưng hết hiệu lực — vai trò xem đủ chi tiết, danh sách bỏ trường người tạo', async () => {
    await setToggle(false);
    const stored = await privileged.rolePermission.count({ where: { tenantId: fixture.tenantA.id, roleId: restrictedRoleId, dataScope: 'created' } });
    expect(stored).toBe(3);
    const items = await listItems(r1Token);
    const other = items.find((i) => i.id === apptR2.id)!;
    expect(other.fullName).toBe('Khách của R2');
    expect(other.restricted).toBeUndefined();
    expect((await http().get(`/api/v1/appointments/${apptR2.id}`).set(authed(r1Token))).status).toBe(200);
  });
});
