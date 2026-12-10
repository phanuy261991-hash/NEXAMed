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
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e — "Diễn biến" ở màn khám, tab Sinh hiệu (docs/DECISIONS.md #317): `GET /encounters/by-patient/:patientId/vital-trend` + `POST .../progress-print`. Bao phủ: sinh hiệu theo thời gian qua mọi lượt khám
 * (mới nhất trước, kèm số lượt khám + bác sĩ), bỏ lượt đã huỷ, đi theo bệnh nhân qua CHI NHÁNH khác, dải bình thường chỉ có với người từ 13 tuổi (trẻ em/không rõ tuổi → null), quyền
 * `encounter.read_clinical`, cô lập công ty B, 404 id lạ, nhật ký xem/in (không chứa giá trị sinh hiệu).
 */
describe('HTTP e2e — diễn biến sinh hiệu của bệnh nhân (/api/v1/encounters/by-patient/:id/vital-trend)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let adminToken: string;
  let receptionistToken: string;
  let receptionistBToken: string; // chi nhánh B của cùng công ty
  let doctorToken: string;
  let doctorUserId: string;
  let doctorBUserId: string;
  let tenantBAdminToken: string;

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const randomNationalId = (): string => '079' + Math.floor(100000000 + Math.random() * 899999999).toString();
  const trendUrl = (patientId: string) => `/api/v1/encounters/by-patient/${patientId}/vital-trend`;
  const trend = (token: string, patientId: string) => http().get(trendUrl(patientId)).set(authed(token));

  async function createUserWithRole(tenantId: string, roleName: string, extra: { branchId?: string } = {}) {
    const username = `e2e-vt-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    if (extra.branchId) await privileged.userBranch.create({ data: { tenantId, userId: user.id, branchId: extra.branchId, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  async function createPatient(dob: string): Promise<string> {
    const res = await http()
      .post('/api/v1/patients')
      .set(authed(receptionistToken))
      .send({ fullName: 'Bệnh nhân e2e sinh hiệu', dob, gender: 'male', phone: `09${Math.floor(10000000 + Math.random() * 89999999)}`, nationalId: dob < '2015-01-01' ? randomNationalId() : undefined });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  /** Tiếp nhận kèm sinh hiệu (đo lúc tiếp nhận) tại chi nhánh của `token`; trả id lượt khám. */
  async function checkIn(token: string, doctorId: string, patientId: string, vitals: Record<string, number>): Promise<string> {
    const res = await http()
      .post('/api/v1/reception/direct')
      .set(authed(token))
      .send({
        patientId,
        doctorId,
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
        receptionTypeCode: 'RT_NEW',
        examFormCode: 'EF_NORMAL',
        checkedInAt: new Date().toISOString(),
        ...vitals,
      });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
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

    fixture = await createTwoTenantFixture(privileged, 'PatientVitalTrend e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    adminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    const doctor = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorToken = doctor.token;
    doctorUserId = doctor.userId;
    tenantBAdminToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;

    const branchB = await http().post('/api/v1/branches').set(authed(adminToken)).send({ name: 'Chi nhánh B sinh hiệu (e2e)', address: '1 Đường B', phone: '0283777003' });
    expect(branchB.status, JSON.stringify(branchB.body)).toBe(200);
    const branchBId = branchB.body.data.id as string;
    receptionistBToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist', { branchId: branchBId })).token;
    doctorBUserId = (await createUserWithRole(fixture.tenantA.id, 'doctor', { branchId: branchBId })).userId;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('sinh hiệu theo thời gian qua mọi lượt khám: mới nhất trước, kèm số lượt khám + bác sĩ; dải bình thường của người lớn', async () => {
    const patientId = await createPatient('1985-01-01');
    const first = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 80, bpSystolic: 142, bpDiastolic: 88, temperatureC: 36.8, spo2: 98, weightGram: 74_000, heightMm: 1_700 });
    const second = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 76, bpSystolic: 130, bpDiastolic: 84, temperatureC: 37.1, spo2: 97, weightGram: 72_500, heightMm: 1_700 });

    const res = await trend(doctorToken, patientId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body.data as { items: Record<string, unknown>[]; ageYears: number; ranges: Record<string, { low: number | null; high: number | null }> };
    expect(body.items.map((i) => i.encounterId)).toEqual([second, first]); // mới nhất trước
    expect(body.items[0]).toMatchObject({ pulse: 76, bpSystolic: 130, bpDiastolic: 84, temperatureC: 37.1, spo2: 97, weightGram: 72_500, heightMm: 1_700, doctorName: 'User doctor' });
    expect(typeof body.items[0]!.encounterNo).toBe('string');
    expect(body.ageYears).toBeGreaterThanOrEqual(40);
    expect(body.ranges).toEqual({
      pulse: { low: 60, high: 100 },
      temperatureC: { low: 36, high: 38.5 },
      spo2: { low: 95, high: null },
      bpSystolic: { low: 90, high: 140 },
      bpDiastolic: { low: 60, high: 90 },
    });
    // Quản trị viên cũng xem được.
    expect((await trend(adminToken, patientId)).status).toBe(200);
  });

  it('lượt khám đã huỷ không tính; bệnh nhân chưa có sinh hiệu trả danh sách rỗng', async () => {
    const patientId = await createPatient('1990-05-05');
    expect((await trend(doctorToken, patientId)).body.data.items).toEqual([]);
    const kept = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 70, bpSystolic: 120, bpDiastolic: 80 });
    const cancelled = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 99, bpSystolic: 160, bpDiastolic: 100 });
    const detail = await http().get(`/api/v1/encounters/${cancelled}/consultation`).set(authed(doctorToken));
    const cancel = await http().post(`/api/v1/encounters/${cancelled}/cancel`).set(authed(doctorToken)).send({ cancelReason: 'Khách bỏ về (e2e)', version: detail.body.data?.encounter?.version ?? 1 });
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    const items = (await trend(doctorToken, patientId)).body.data.items as { encounterId: string }[];
    expect(items.map((i) => i.encounterId)).toEqual([kept]);
  });

  it('dữ liệu đã xoá mềm không tính: sinh hiệu bị xoá mềm và lượt khám bị xoá mềm đều biến mất khỏi diễn biến', async () => {
    const patientId = await createPatient('1988-08-08');
    const kept = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 70, bpSystolic: 120, bpDiastolic: 80 });
    const vitalDeleted = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 91, bpSystolic: 150, bpDiastolic: 95 });
    const encounterDeleted = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 92, bpSystolic: 151, bpDiastolic: 96 });
    expect(((await trend(doctorToken, patientId)).body.data.items as unknown[]).length).toBe(3);
    await privileged.vitalSign.updateMany({ where: { encounterId: vitalDeleted }, data: { deletedAt: new Date(), deletedReason: 'e2e xoá mềm sinh hiệu' } });
    await privileged.encounter.update({ where: { id: encounterDeleted }, data: { deletedAt: new Date(), deletedReason: 'e2e xoá mềm lượt khám' } });
    const items = (await trend(doctorToken, patientId)).body.data.items as { encounterId: string }[];
    expect(items.map((i) => i.encounterId)).toEqual([kept]);
  });

  it('đi theo bệnh nhân qua CHI NHÁNH khác: lượt khám ở chi nhánh B hiện cho bác sĩ chi nhánh A', async () => {
    const patientId = await createPatient('1980-02-02');
    const atA = await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 72, bpSystolic: 125, bpDiastolic: 82 });
    const atB = await checkIn(receptionistBToken, doctorBUserId, patientId, { pulse: 88, bpSystolic: 138, bpDiastolic: 89 });
    const items = (await trend(doctorToken, patientId)).body.data.items as { encounterId: string; pulse: number }[];
    expect(items.map((i) => i.encounterId).sort()).toEqual([atA, atB].sort());
    expect(items.find((i) => i.encounterId === atB)!.pulse).toBe(88);
  });

  it('trẻ em (dưới 13 tuổi): vẫn có số đo nhưng KHÔNG có dải bình thường', async () => {
    const patientId = await createPatient('2020-03-03');
    await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 110, temperatureC: 37.0, spo2: 99, weightGram: 18_000, heightMm: 1_100 });
    const res = await trend(doctorToken, patientId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.ageYears).toBeLessThan(13);
    expect(res.body.data.ranges).toBeNull();
  });

  it('phân quyền: lễ tân (không có quyền xem lâm sàng) bị chặn, chưa đăng nhập 401; nhật ký xem KHÔNG chứa giá trị sinh hiệu', async () => {
    const patientId = await createPatient('1975-07-07');
    await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 123, bpSystolic: 133, bpDiastolic: 87 });
    expect((await trend(receptionistToken, patientId)).status).toBe(403);
    expect((await http().get(trendUrl(patientId))).status).toBe(401);
    expect((await trend(doctorToken, patientId)).status).toBe(200);
    const viewed = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityId: patientId } });
    expect(viewed.some((l) => l.action.includes('viewed'))).toBe(true);
    expect(JSON.stringify(viewed.map((l) => l.afterJson))).not.toMatch(/\b123\b|\b133\b/);
  });

  it('cô lập: công ty B không xem được bệnh nhân của A (404, không rò rỉ); id lạ và id sai định dạng không phải 200', async () => {
    const patientId = await createPatient('1982-08-08');
    await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 70 });
    expect((await trend(tenantBAdminToken, patientId)).status).toBe(404);
    expect((await trend(doctorToken, randomUUID())).status).toBe(404);
    expect((await http().get('/api/v1/encounters/by-patient/khong-phai-uuid/vital-trend').set(authed(doctorToken))).status).not.toBe(200);
  });

  it('ghi nhật ký in: chỉ loại + số biểu đồ; dữ liệu sai bị từ chối; không quyền → 403; công ty B → 404', async () => {
    const patientId = await createPatient('1970-09-09');
    const post = (token: string, body: unknown, id = patientId) => http().post(`/api/v1/encounters/by-patient/${id}/progress-print`).set(authed(token)).send(body as object);
    const ok = await post(doctorToken, { kind: 'VITALS', count: 6 });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const logged = await privileged.auditLog.findFirst({ where: { tenantId: fixture.tenantA.id, action: 'patient_progress.printed', entityId: patientId } });
    expect(logged?.afterJson).toEqual({ kind: 'VITALS', count: 6 });
    // Biểu đồ tăng trưởng WHO (gói Nhi N2) dùng chung điểm ghi nhật ký in này.
    expect((await post(doctorToken, { kind: 'GROWTH', count: 4 })).status).toBe(200);
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'patient_progress.printed', entityId: patientId } })).toBe(2);
    expect((await post(doctorToken, { kind: 'KHAC', count: 1 })).status).toBe(400);
    expect((await post(doctorToken, { kind: 'LAB', count: 0 })).status).toBe(400);
    expect((await post(receptionistToken, { kind: 'LAB', count: 1 })).status).toBe(403);
    expect((await post(tenantBAdminToken, { kind: 'LAB', count: 1 })).status).toBe(404);
  });
});
