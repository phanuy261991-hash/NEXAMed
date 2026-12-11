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

/**
 * HTTP e2e "Loại lịch hẹn" (gói Nhi N-HT, #339): mã lưu ở `appointment.appointment_type_code`, kiểm có trong danh mục `APPOINTMENT_TYPE` ĐANG HOẠT ĐỘNG của đúng công ty,
 * không bắt buộc (bỏ trống = "Khám bệnh"), lọc danh sách theo loại, dời lịch kế thừa loại.
 * Danh mục là dữ liệu CHUNG cả công ty (không theo chi nhánh); chính lịch hẹn theo chi nhánh như cũ.
 */
describe('HTTP e2e — loại lịch hẹn (/api/v1/appointments)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let receptionistToken: string;
  let doctorUserId: string;
  let tenantBReceptionistToken: string;
  let tenantBDoctorUserId: string;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-${roleName}-${randomUUID()}`;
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
  // Mỗi ca dùng một giờ riêng ngày 21/08/2026 để không trùng khung giờ cùng bác sĩ (exclusion constraint).
  const isoAt = (hour: number) => new Date(Date.UTC(2026, 7, 21, hour, 0, 0)).toISOString();
  const booking = (doctorId: string, hour: number, extra: Record<string, unknown> = {}) => ({
    doctorId,
    fullName: 'Nguyễn Văn Khách',
    phone: '0900111222',
    scheduledAt: isoAt(hour),
    source: 'phone' as const,
    ...extra,
  });
  const create = (token: string, body: Record<string, unknown>) => request(app.getHttpServer()).post('/api/v1/appointments').set(authed(token)).send(body);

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

    fixture = await createTwoTenantFixture(privileged, 'Appointment type e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    // `seedDefaultRolesForTenant` đã nạp danh mục mặc định cho cả hai công ty; xoá Loại lịch hẹn của B để kiểm cách ly (B không dùng được mã của A).
    await privileged.referenceCatalog.deleteMany({ where: { tenantId: fixture.tenantB.id, category: 'APPOINTMENT_TYPE' } });

    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    doctorUserId = (await createUserWithRole(fixture.tenantA.id, 'doctor')).userId;
    const receptionistB = await createUserWithRole(fixture.tenantB.id, 'receptionist');
    tenantBReceptionistToken = receptionistB.token;
    tenantBDoctorUserId = (await createUserWithRole(fixture.tenantB.id, 'doctor')).userId;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('chọn loại hợp lệ (TIEM_CHUNG) → 200, trả đúng mã; không chọn → null', async () => {
    const withType = await create(receptionistToken, booking(doctorUserId, 1, { appointmentTypeCode: 'TIEM_CHUNG' }));
    expect(withType.status).toBe(200);
    expect(withType.body.data.appointmentTypeCode).toBe('TIEM_CHUNG');

    const without = await create(receptionistToken, booking(doctorUserId, 2));
    expect(without.status).toBe(200);
    expect(without.body.data.appointmentTypeCode).toBeNull();
  });

  it('mã loại không có trong danh mục → 422 APPOINTMENT_INVALID_TYPE, không tạo lịch', async () => {
    const res = await create(receptionistToken, booking(doctorUserId, 3, { appointmentTypeCode: 'KHONG_CO' }));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('APPOINTMENT_INVALID_TYPE');
    const count = await privileged.appointment.count({ where: { tenantId: fixture.tenantA.id, doctorId: doctorUserId, scheduledAt: new Date(isoAt(3)) } });
    expect(count).toBe(0);
  });

  it('loại đã ẩn → không chọn mới được (422), nhưng lịch cũ đã gắn loại đó vẫn trả bình thường', async () => {
    const old = await create(receptionistToken, booking(doctorUserId, 4, { appointmentTypeCode: 'DINH_DUONG' }));
    expect(old.status).toBe(200);

    await privileged.referenceCatalog.updateMany({ where: { tenantId: fixture.tenantA.id, category: 'APPOINTMENT_TYPE', code: 'DINH_DUONG' }, data: { isActive: false } });
    try {
      const blocked = await create(receptionistToken, booking(doctorUserId, 5, { appointmentTypeCode: 'DINH_DUONG' }));
      expect(blocked.status).toBe(422);
      expect(blocked.body.error.code).toBe('APPOINTMENT_INVALID_TYPE');

      const list = await request(app.getHttpServer()).get('/api/v1/appointments').set(authed(receptionistToken)).query({ appointmentTypeCode: 'DINH_DUONG', limit: 100 });
      expect(list.body.data.items.map((a: { id: string }) => a.id)).toContain(old.body.data.id);
    } finally {
      await privileged.referenceCatalog.updateMany({ where: { tenantId: fixture.tenantA.id, category: 'APPOINTMENT_TYPE', code: 'DINH_DUONG' }, data: { isActive: true } });
    }
  });

  it('cách ly công ty: danh mục của B trống → mã của A bị 422; danh sách B không lẫn lịch của A', async () => {
    const res = await create(tenantBReceptionistToken, booking(tenantBDoctorUserId, 6, { appointmentTypeCode: 'TIEM_CHUNG' }));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('APPOINTMENT_INVALID_TYPE');

    const list = await request(app.getHttpServer()).get('/api/v1/appointments').set(authed(tenantBReceptionistToken)).query({ appointmentTypeCode: 'TIEM_CHUNG', limit: 100 });
    expect(list.status).toBe(200);
    expect(list.body.data.items).toHaveLength(0);
  });

  it('lọc theo loại: TIEM_CHUNG chỉ ra lịch tiêm chủng; KHAM_BENH gồm cả lịch chưa chọn loại (NULL)', async () => {
    const tiem = await request(app.getHttpServer()).get('/api/v1/appointments').set(authed(receptionistToken)).query({ appointmentTypeCode: 'TIEM_CHUNG', limit: 100 });
    expect(tiem.status).toBe(200);
    expect(tiem.body.data.items.length).toBeGreaterThan(0);
    expect(tiem.body.data.items.every((a: { appointmentTypeCode: string | null }) => a.appointmentTypeCode === 'TIEM_CHUNG')).toBe(true);

    const kham = await request(app.getHttpServer()).get('/api/v1/appointments').set(authed(receptionistToken)).query({ appointmentTypeCode: 'KHAM_BENH', limit: 100 });
    expect(kham.status).toBe(200);
    expect(kham.body.data.items.some((a: { appointmentTypeCode: string | null }) => a.appointmentTypeCode === null)).toBe(true);
    expect(kham.body.data.items.every((a: { appointmentTypeCode: string | null }) => a.appointmentTypeCode === null || a.appointmentTypeCode === 'KHAM_BENH')).toBe(true);
  });

  it('dời lịch → lịch mới kế thừa loại của lịch cũ', async () => {
    const original = await create(receptionistToken, booking(doctorUserId, 7, { appointmentTypeCode: 'TAI_KHAM' }));
    expect(original.status).toBe(200);
    const moved = await request(app.getHttpServer())
      .post(`/api/v1/appointments/${original.body.data.id}/reschedule`)
      .set(authed(receptionistToken))
      .send({ doctorId: doctorUserId, scheduledAt: new Date(Date.UTC(2026, 7, 22, 7, 0, 0)).toISOString(), version: original.body.data.version });
    expect(moved.status).toBe(200);
    expect(moved.body.data.appointmentTypeCode).toBe('TAI_KHAM');
  });
});
