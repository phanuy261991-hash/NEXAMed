import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { evaluateGrowthMeasurement, getVietnamDateString } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e — tăng trưởng WHO (gói Nhi N2, docs/DECISIONS.md #332): `GET /growth/by-patient/:id`, `POST /growth/by-patient/:id/preview`, `GET /growth/reference-curve`.
 * Bao phủ: kết quả khớp hàm thuần của `packages/core`, đi theo bệnh nhân qua CHI NHÁNH khác (kèm tên chi nhánh), bỏ lượt huỷ/xoá mềm/số đo không có cân-cao-đầu, tuổi hiệu chỉnh
 * trẻ sinh non (tuổi thai từ Tiền sử sinh) và chuyển tuổi thực, giới tính khác → không tính, tính thử số đo chưa lưu, đường tham chiếu + kiểm đầu vào, quyền (lễ tân 403, chưa đăng nhập 401),
 * nhật ký xem không chứa số đo, và CÔ LẬP công ty B (404, không rò rỉ).
 */
describe('HTTP e2e — tăng trưởng WHO (/api/v1/growth)', () => {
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
  const branchBName = 'Chi nhánh B tăng trưởng (e2e)';

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const growthUrl = (patientId: string, query = '') => `/api/v1/growth/by-patient/${patientId}${query}`;
  const growth = (token: string, patientId: string, query = '') => http().get(growthUrl(patientId, query)).set(authed(token));
  const preview = (token: string, patientId: string, body: unknown) => http().post(`${growthUrl(patientId)}/preview`).set(authed(token)).send(body as object);

  /** Ngày sinh cách hôm nay `days` ngày (ngày lịch Việt Nam). */
  function dobDaysAgo(days: number): string {
    return getVietnamDateString(new Date(Date.now() - days * 86_400_000));
  }

  async function createUserWithRole(tenantId: string, roleName: string, extra: { branchId?: string } = {}) {
    const username = `e2e-gr-${roleName}-${randomUUID()}`;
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

  async function createPatient(dob: string, gender: 'male' | 'female' | 'other' = 'male'): Promise<string> {
    const res = await http()
      .post('/api/v1/patients')
      .set(authed(receptionistToken))
      .send({ fullName: 'Bệnh nhân e2e tăng trưởng', dob, gender, phone: `09${Math.floor(10000000 + Math.random() * 89999999)}` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  /** Tiếp nhận kèm sinh hiệu tại chi nhánh của `token`; trả id lượt khám. */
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

    fixture = await createTwoTenantFixture(privileged, 'Growth e2e');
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

    const branchB = await http().post('/api/v1/branches').set(authed(adminToken)).send({ name: branchBName, address: '1 Đường B', phone: '0283777004' });
    expect(branchB.status, JSON.stringify(branchB.body)).toBe(200);
    const branchBId = branchB.body.data.id as string;
    receptionistBToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist', { branchId: branchBId })).token;
    doctorBUserId = (await createUserWithRole(fixture.tenantA.id, 'doctor', { branchId: branchBId })).userId;
    // Cả hai chi nhánh loại Nhi để nhập được vòng đầu.
    await privileged.branch.updateMany({ where: { tenantId: fixture.tenantA.id }, data: { enabledSpecialties: ['pediatric'] } });
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('số đo kèm Z-score, phân vị, nhãn; khớp đúng hàm thuần của packages/core; mới nhất trước', async () => {
    const dob = dobDaysAgo(180);
    const patientId = await createPatient(dob, 'female');
    const first = await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 6_900, heightMm: 650, headCircumferenceMm: 420 });
    const second = await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 7_100, heightMm: 660, headCircumferenceMm: 425 });

    const res = await growth(doctorToken, patientId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const body = res.body.data;
    expect(body).toMatchObject({ sex: 'female', dob, gestationalAgeWeeks: null, correctionApplicable: false, useCorrectedAge: true });
    expect(body.items.map((i: { encounterId: string }) => i.encounterId)).toEqual([second, first]);

    const item = body.items[0];
    const expected = evaluateGrowthMeasurement({ sex: 'female', dob, measuredOn: item.measuredOn, weightGram: 7_100, heightMm: 660, headCircumferenceMm: 425 });
    expect(item.results).toEqual(JSON.parse(JSON.stringify(expected.results)));
    expect(item.bmi).toBeCloseTo(expected.bmi!, 6);
    expect(Object.keys(item.results).sort()).toEqual(['BMI_FOR_AGE', 'HEAD_CIRCUMFERENCE_FOR_AGE', 'LENGTH_HEIGHT_FOR_AGE', 'WEIGHT_FOR_AGE', 'WEIGHT_FOR_LENGTH_HEIGHT']);
    expect(item.results.WEIGHT_FOR_LENGTH_HEIGHT.lying).toBe(true);
    expect(item).toMatchObject({ weightGram: 7_100, heightMm: 660, headCircumferenceMm: 425, age: { corrected: false } });
    expect(typeof item.encounterNo).toBe('string');
    // Quản trị viên cũng xem được.
    expect((await growth(adminToken, patientId)).status).toBe(200);
  });

  it('đi theo bệnh nhân qua CHI NHÁNH khác: có số đo ở chi nhánh B kèm tên chi nhánh', async () => {
    const patientId = await createPatient(dobDaysAgo(400));
    const atA = await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 9_500 });
    const atB = await checkIn(receptionistBToken, doctorBUserId, patientId, { weightGram: 9_700 });
    const items = (await growth(doctorToken, patientId)).body.data.items as { encounterId: string; branchName: string }[];
    expect(items.map((i) => i.encounterId).sort()).toEqual([atA, atB].sort());
    expect(items.find((i) => i.encounterId === atB)!.branchName).toBe(branchBName);
    expect(items.find((i) => i.encounterId === atA)!.branchName).not.toBe(branchBName);
  });

  it('không tính lượt khám đã huỷ, bản ghi xoá mềm, số đo không có cân nặng/chiều cao/vòng đầu', async () => {
    const patientId = await createPatient(dobDaysAgo(200));
    const kept = await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 7_500 });
    await checkIn(receptionistToken, doctorUserId, patientId, { pulse: 110 }); // chỉ mạch
    const cancelled = await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 7_000 });
    const softDeleted = await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 7_200 });
    const detail = await http().get(`/api/v1/encounters/${cancelled}/consultation`).set(authed(doctorToken));
    const cancel = await http().post(`/api/v1/encounters/${cancelled}/cancel`).set(authed(doctorToken)).send({ cancelReason: 'Khách bỏ về (e2e)', version: detail.body.data?.encounter?.version ?? 1 });
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    await privileged.vitalSign.updateMany({ where: { encounterId: softDeleted }, data: { deletedAt: new Date(), deletedReason: 'e2e xoá mềm' } });
    const items = (await growth(doctorToken, patientId)).body.data.items as { encounterId: string }[];
    expect(items.map((i) => i.encounterId)).toEqual([kept]);
  });

  it('trẻ sinh non: tuổi hiệu chỉnh theo tuổi thai ở Tiền sử sinh, chuyển sang tuổi thực được', async () => {
    const dob = dobDaysAgo(150);
    const patientId = await createPatient(dob);
    await privileged.patientBirthHistory.create({ data: { tenantId: fixture.tenantA.id, patientId, gestationalAgeWeeks: 32, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 5_000 });

    const corrected = (await growth(doctorToken, patientId)).body.data;
    expect(corrected).toMatchObject({ gestationalAgeWeeks: 32, correctionApplicable: true, useCorrectedAge: true });
    expect(corrected.items[0].age).toMatchObject({ corrected: true, correctionDays: 56 });
    expect(corrected.items[0].age.effectiveDays).toBe(corrected.items[0].age.chronologicalDays - 56);

    const chrono = (await growth(doctorToken, patientId, '?useCorrectedAge=false')).body.data;
    expect(chrono).toMatchObject({ correctionApplicable: true, useCorrectedAge: false });
    expect(chrono.items[0].age).toMatchObject({ corrected: false, correctionDays: 0 });
    expect(chrono.items[0].results.WEIGHT_FOR_AGE.z).not.toBeCloseTo(corrected.items[0].results.WEIGHT_FOR_AGE.z, 3);
  });

  it('giới tính "khác" (không có bảng WHO): sex = null, không có số đo tính; tham số lạ bị từ chối', async () => {
    const patientId = await createPatient(dobDaysAgo(300), 'other');
    await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 8_000 });
    const res = await growth(doctorToken, patientId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ sex: null, items: [] });
    expect((await growth(doctorToken, patientId, '?useCorrectedAge=maybe')).status).toBe(400);
  });

  it('tính thử số đo chưa lưu: khớp hàm thuần, không ghi gì; thiếu số đo/sai dữ liệu → 400; giới tính khác → evaluation null', async () => {
    const dob = dobDaysAgo(90);
    const patientId = await createPatient(dob, 'male');
    const measuredOn = getVietnamDateString(new Date());
    const res = await preview(doctorToken, patientId, { weightGram: 5_800, heightMm: 600 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const expected = evaluateGrowthMeasurement({ sex: 'male', dob, measuredOn, weightGram: 5_800, heightMm: 600 });
    expect(res.body.data.evaluation.results).toEqual(JSON.parse(JSON.stringify(expected.results)));
    expect((await growth(doctorToken, patientId)).body.data.items).toEqual([]); // không ghi

    // Số đo không thể xảy ra: vẫn trả Z kèm cờ, KHÔNG chặn.
    const odd = await preview(doctorToken, patientId, { weightGram: 60_000 });
    expect(odd.status).toBe(200);
    expect(odd.body.data.evaluation.results.WEIGHT_FOR_AGE.implausible).toBe(true);

    expect((await preview(doctorToken, patientId, {})).status).toBe(400);
    expect((await preview(doctorToken, patientId, { weightGram: -5 })).status).toBe(400);
    expect((await preview(doctorToken, patientId, { weightGram: 5_000, measuredOn: '31/12/2026' })).status).toBe(400);

    const otherId = await createPatient(dobDaysAgo(90), 'other');
    expect((await preview(doctorToken, otherId, { weightGram: 5_000 })).body.data.evaluation).toBeNull();
  });

  it('đường tham chiếu: 5 đường theo tháng tuổi hoặc theo chiều dài; đầu vào sai bị từ chối', async () => {
    const get = (qs: string, token = doctorToken) => http().get(`/api/v1/growth/reference-curve?${qs}`).set(authed(token));
    const age = await get('indicator=WEIGHT_FOR_AGE&sex=male&kind=age&fromMonths=0&toMonths=24&stepMonths=1');
    expect(age.status, JSON.stringify(age.body)).toBe(200);
    expect(age.body.data.points).toHaveLength(25);
    expect(age.body.data.points[0].values).toHaveLength(5);
    expect(age.body.data.points[0].values[2]).toBeCloseTo(3.346, 2);

    const len = await get('indicator=WEIGHT_FOR_LENGTH_HEIGHT&sex=female&kind=length&fromCm=45&toCm=110&stepCm=1&lying=true');
    expect(len.status, JSON.stringify(len.body)).toBe(200);
    expect(len.body.data.points).toHaveLength(66);

    expect((await get('indicator=KHAC&sex=male&kind=age&fromMonths=0&toMonths=24&stepMonths=1')).status).toBe(400);
    expect((await get('indicator=WEIGHT_FOR_AGE&sex=male&kind=age&fromMonths=24&toMonths=0&stepMonths=1')).status).toBe(400);
    expect((await get('indicator=WEIGHT_FOR_AGE&sex=male&kind=age&fromMonths=0&toMonths=228&stepMonths=0.1')).status).toBe(400); // quá số điểm
    expect((await get('indicator=WEIGHT_FOR_AGE&sex=other&kind=age&fromMonths=0&toMonths=24&stepMonths=1')).status).toBe(400);
    expect((await get('indicator=WEIGHT_FOR_AGE&sex=male&kind=age&fromMonths=0&toMonths=24&stepMonths=1', receptionistToken)).status).toBe(403);
    expect((await http().get('/api/v1/growth/reference-curve?indicator=WEIGHT_FOR_AGE&sex=male&kind=age&fromMonths=0&toMonths=24&stepMonths=1')).status).toBe(401);
  });

  it('phân quyền: lễ tân (không có quyền xem lâm sàng) bị chặn ở cả hai đường, chưa đăng nhập 401; nhật ký xem KHÔNG chứa số đo', async () => {
    const patientId = await createPatient(dobDaysAgo(120));
    await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 6_543, heightMm: 612 });
    expect((await growth(receptionistToken, patientId)).status).toBe(403);
    expect((await preview(receptionistToken, patientId, { weightGram: 6_000 })).status).toBe(403);
    expect((await http().get(growthUrl(patientId))).status).toBe(401);
    expect((await growth(doctorToken, patientId)).status).toBe(200);
    const viewed = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityId: patientId } });
    expect(viewed.some((l) => l.action.includes('viewed'))).toBe(true);
    expect(JSON.stringify(viewed.map((l) => l.afterJson))).not.toMatch(/6543|6\.543|\b612\b/);
  });

  it('CÔ LẬP: công ty B không xem/tính thử được bệnh nhân của A (404, không rò rỉ); id lạ 404, id sai định dạng không phải 200', async () => {
    const patientId = await createPatient(dobDaysAgo(100));
    await checkIn(receptionistToken, doctorUserId, patientId, { weightGram: 6_000 });
    expect((await growth(tenantBAdminToken, patientId)).status).toBe(404);
    expect((await preview(tenantBAdminToken, patientId, { weightGram: 6_000 })).status).toBe(404);
    expect((await growth(doctorToken, randomUUID())).status).toBe(404);
    expect((await preview(doctorToken, randomUUID(), { weightGram: 6_000 })).status).toBe(404);
    expect((await http().get('/api/v1/growth/by-patient/khong-phai-uuid').set(authed(doctorToken))).status).not.toBe(200);
  });
});
