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
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e cho "Loại phòng khám theo chi nhánh" (gói Nhi khoa GĐ N0, docs/DECISIONS.md #329): đổi loại ở `PATCH /branches/:id`, nhật ký kiểm toán có giá trị
 * cũ → mới, chuyên khoa được ĐÓNG DẤU vào lượt khám lúc tiếp nhận (đổi loại sau chỉ áp cho lượt mới), cô lập tenant B và chi nhánh khác.
 */
describe('HTTP e2e — Loại phòng khám theo chi nhánh (branch.enabled_specialties → encounter.specialty)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let branchA: string;
  let branchB: string;
  let adminToken: string;
  let receptionistAToken: string;
  let receptionistBToken: string;
  let tenantBAdminToken: string;
  let doctorId: string;
  let tenantBBranch: string;

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createUser(tenantId: string, roleName: string, label: string) {
    const username = `e2e-sp-${label}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${label}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    return { id: user.id, username };
  }

  async function login(tenantId: string, username: string): Promise<string> {
    const res = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.accessToken as string;
  }

  async function assign(tenantId: string, userId: string, ...branchIds: string[]) {
    for (const branchId of branchIds) {
      await privileged.userBranch.create({ data: { tenantId, userId, branchId, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    }
  }

  async function createPatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const patient = await privileged.patient.create({
      data: {
        tenantId: fixture.tenantA.id,
        patientCode: `BN-SP-${n}`,
        fullName: `Bệnh nhân loại phòng khám ${n}`,
        dob: new Date('2025-01-01'),
        gender: 'other',
        phone: `09${String(n).padStart(8, '0').slice(-8)}`,
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
    return patient.id;
  }

  /** Tiếp nhận trực tiếp bằng token của chi nhánh tương ứng; trả id lượt khám. */
  async function receive(token: string): Promise<string> {
    const patientId = await createPatient();
    const res = await http()
      .post('/api/v1/reception/direct')
      .set(authed(token))
      .send({
        patientId,
        doctorId,
        checkedInAt: new Date().toISOString(),
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
        receptionTypeCode: 'RT_NEW',
        examFormCode: 'EF_NORMAL',
      });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  async function specialtyOf(encounterId: string): Promise<string> {
    return (await privileged.encounter.findUniqueOrThrow({ where: { id: encounterId } })).specialty;
  }

  const patchBranch = (token: string, id: string, body: Record<string, unknown>) => http().patch(`/api/v1/branches/${id}`).set(authed(token)).send(body);

  async function currentVersion(id: string): Promise<number> {
    return (await privileged.branch.findUniqueOrThrow({ where: { id } })).version;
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

    fixture = await createTwoTenantFixture(privileged, 'Specialty e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    tenantBBranch = await getDefaultBranchId(privileged, fixture.tenantB.id);

    const admin = await createUser(fixture.tenantA.id, 'clinic_admin', 'admin');
    const tenantBAdmin = await createUser(fixture.tenantB.id, 'clinic_admin', 'adminB');
    adminToken = await login(fixture.tenantA.id, admin.username);
    tenantBAdminToken = await login(fixture.tenantB.id, tenantBAdmin.username);

    // Chi nhánh thứ 2 của công ty A, tạo qua API đúng đường thật (mặc định phải là Đa khoa).
    const created = await http().post('/api/v1/branches').set(authed(adminToken)).send({ name: 'Chi nhánh Nhi e2e' });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    branchB = created.body.data.id as string;

    // Lễ tân + bác sĩ gán sau khi đã có 2 chi nhánh: lễ tân A chỉ ở chi nhánh A, lễ tân B chỉ ở chi nhánh B, bác sĩ làm ở cả hai.
    const recA = await createUser(fixture.tenantA.id, 'receptionist', 'recA');
    const recB = await createUser(fixture.tenantA.id, 'receptionist', 'recB');
    const doctor = await createUser(fixture.tenantA.id, 'doctor', 'doc');
    await assign(fixture.tenantA.id, recA.id, branchA);
    await assign(fixture.tenantA.id, recB.id, branchB);
    await assign(fixture.tenantA.id, doctor.id, branchA, branchB);
    doctorId = doctor.id;
    receptionistAToken = await login(fixture.tenantA.id, recA.username);
    receptionistBToken = await login(fixture.tenantA.id, recB.username);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('mặc định: chi nhánh có sẵn và chi nhánh mới tạo đều là Đa khoa; danh sách và /auth/me trả đúng', async () => {
    const list = await http().get('/api/v1/branches').set(authed(adminToken));
    expect(list.status).toBe(200);
    const byId = new Map<string, { enabledSpecialties: string[] }>(list.body.data.items.map((b: { id: string; enabledSpecialties: string[] }) => [b.id, b]));
    expect(byId.get(branchA)?.enabledSpecialties).toEqual(['general']);
    expect(byId.get(branchB)?.enabledSpecialties).toEqual(['general']);

    const me = await http().get('/api/v1/auth/me').set(authed(receptionistBToken));
    expect(me.status).toBe(200);
    expect(me.body.data.branches).toHaveLength(1);
    expect(me.body.data.branches[0]).toMatchObject({ id: branchB, enabledSpecialties: ['general'] });
  });

  it('mặc định ở CSDL: cột có giá trị {general} và CHẶN danh sách rỗng', async () => {
    const row = await privileged.branch.findUniqueOrThrow({ where: { id: branchA } });
    expect(row.enabledSpecialties).toEqual(['general']);
    await expect(privileged.$executeRaw`UPDATE branch SET enabled_specialties = '{}' WHERE id = ${branchA}::uuid`).rejects.toThrow();
  });

  it('đổi sang Nhi khoa: 200, danh sách + /auth/me cập nhật, KHÔNG đổi chi nhánh còn lại', async () => {
    const res = await patchBranch(adminToken, branchB, { enabledSpecialties: ['pediatric'], version: await currentVersion(branchB) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.enabledSpecialties).toEqual(['pediatric']);

    const meB = await http().get('/api/v1/auth/me').set(authed(receptionistBToken));
    expect(meB.body.data.branches[0].enabledSpecialties).toEqual(['pediatric']);
    const meA = await http().get('/api/v1/auth/me').set(authed(receptionistAToken));
    expect(meA.body.data.branches[0]).toMatchObject({ id: branchA, enabledSpecialties: ['general'] });
  });

  it('nhật ký kiểm toán: một dòng "branch.specialty_changed" có giá trị cũ → mới; lưu lại đúng giá trị cũ KHÔNG ghi thêm', async () => {
    const rows = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'branch.specialty_changed', entityId: branchB } });
    expect(rows).toHaveLength(1);
    expect(rows[0]!.beforeJson).toEqual({ enabledSpecialties: ['general'] });
    expect(rows[0]!.afterJson).toEqual({ enabledSpecialties: ['pediatric'] });

    const same = await patchBranch(adminToken, branchB, { enabledSpecialties: ['pediatric'], version: await currentVersion(branchB) });
    expect(same.status).toBe(200);
    const after = await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'branch.specialty_changed', entityId: branchB } });
    expect(after).toBe(1);
  });

  it('đóng dấu: lượt khám tiếp nhận ở chi nhánh Nhi → "pediatric", ở chi nhánh Đa khoa → "general"', async () => {
    const encB = await receive(receptionistBToken);
    const encA = await receive(receptionistAToken);
    expect(await specialtyOf(encB)).toBe('pediatric');
    expect(await specialtyOf(encA)).toBe('general');
  });

  it('đổi loại CHỈ áp cho lượt mới: lượt đã tạo giữ nguyên "pediatric", lượt tạo sau khi đổi về Đa khoa là "general"', async () => {
    const before = await receive(receptionistBToken);
    expect(await specialtyOf(before)).toBe('pediatric');

    const res = await patchBranch(adminToken, branchB, { enabledSpecialties: ['general'], version: await currentVersion(branchB) });
    expect(res.status).toBe(200);
    const after = await receive(receptionistBToken);

    expect(await specialtyOf(before)).toBe('pediatric');
    expect(await specialtyOf(after)).toBe('general');

    // Trả về Nhi cho các ca bên dưới.
    await patchBranch(adminToken, branchB, { enabledSpecialties: ['pediatric'], version: await currentVersion(branchB) });
  });

  it('dữ liệu không hợp lệ → 400, chi nhánh KHÔNG đổi: rỗng, mã lạ, trùng lặp', async () => {
    for (const bad of [[], ['dental'], ['pediatric', 'pediatric']]) {
      const res = await patchBranch(adminToken, branchB, { enabledSpecialties: bad, version: await currentVersion(branchB) });
      expect(res.status, JSON.stringify(bad)).toBe(400);
    }
    const row = await privileged.branch.findUniqueOrThrow({ where: { id: branchB } });
    expect(row.enabledSpecialties).toEqual(['pediatric']);
  });

  it('khoá lạc quan: gửi version cũ → 409, chi nhánh không đổi', async () => {
    const stale = (await currentVersion(branchB)) - 1;
    const res = await patchBranch(adminToken, branchB, { enabledSpecialties: ['general'], version: stale });
    expect(res.status).toBe(409);
    expect((await privileged.branch.findUniqueOrThrow({ where: { id: branchB } })).enabledSpecialties).toEqual(['pediatric']);
  });

  it('phân quyền: lễ tân KHÔNG đổi được loại phòng khám (403)', async () => {
    const res = await patchBranch(receptionistAToken, branchA, { enabledSpecialties: ['pediatric'], version: await currentVersion(branchA) });
    expect(res.status).toBe(403);
    expect((await privileged.branch.findUniqueOrThrow({ where: { id: branchA } })).enabledSpecialties).toEqual(['general']);
  });

  it('cô lập công ty: quản trị công ty B đổi chi nhánh của công ty A → 404 và không đổi; danh sách công ty B không có chi nhánh A', async () => {
    const res = await patchBranch(tenantBAdminToken, branchB, { enabledSpecialties: ['general'], version: await currentVersion(branchB) });
    expect(res.status).toBe(404);
    expect((await privileged.branch.findUniqueOrThrow({ where: { id: branchB } })).enabledSpecialties).toEqual(['pediatric']);

    const list = await http().get('/api/v1/branches').set(authed(tenantBAdminToken));
    const ids = list.body.data.items.map((b: { id: string }) => b.id);
    expect(ids).toEqual([tenantBBranch]);
    expect(list.body.data.items[0].enabledSpecialties).toEqual(['general']);
  });

  it('cô lập chi nhánh: lễ tân chi nhánh A không đổi được loại của chi nhánh B và lượt khám của A không bị đóng dấu theo B', async () => {
    const encA = await receive(receptionistAToken);
    expect(await specialtyOf(encA)).toBe('general');
    const encB = await receive(receptionistBToken);
    expect(await specialtyOf(encB)).toBe('pediatric');
  });
});
