import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
 * HTTP e2e cho `/api/v1/roles*` (ADM-07 — vai trò tuỳ biến + ma trận phân quyền). Cùng khuôn
 * `reference-catalog-http.spec.ts`/`user-account-http.spec.ts`. Trọng tâm riêng: 5 vai trò hệ
 * thống bất biến tên (`RoleImmutableError`), ẩn vai trò còn tài khoản gán bị chặn
 * (`RoleInUseError`), ma trận luôn trả đủ toàn bộ danh mục permission kể cả quyền chưa cấp.
 */
describe('HTTP e2e — /api/v1/roles', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const adminPassword = 'Admin@12345';

  let clinicAdminToken: string;
  let doctorToken: string;
  let systemAdminToken: string;
  let tenantBAdminToken: string;

  async function createUserWithRole(tenantId: string, roleName: string, password = adminPassword) {
    const username = `e2e-role-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({
      data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  function authed(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  /** Đăng nhập thành công cũng tăng `version` của `user_account` — đọc version hiện tại thay vì đoán. */
  async function currentUserVersion(token: string, id: string): Promise<number> {
    const res = await request(app.getHttpServer()).get(`/api/v1/users/${id}`).set(authed(token));
    return res.body.data.version as number;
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

    fixture = await createTwoTenantFixture(privileged, 'Role e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    doctorToken = (await createUserWithRole(fixture.tenantA.id, 'doctor')).token;
    systemAdminToken = (await createUserWithRole(fixture.tenantA.id, 'system_admin')).token;
    tenantBAdminToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/roles');
    expect(res.status).toBe(401);
  });

  it('vai trò không có role_permission.read (doctor) → 403 PERMISSION_DENIED', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(doctorToken));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('system_admin (chỉ có role_permission.read) xem được DANH SÁCH vai trò nhưng không xem/sửa được MA TRẬN (#260)', async () => {
    const list = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(systemAdminToken));
    expect(list.status).toBe(200);
    const roleId = list.body.data.items[0].id as string;
    expect((await request(app.getHttpServer()).get(`/api/v1/roles/${roleId}/permissions`).set(authed(systemAdminToken))).status).toBe(403);
    expect((await request(app.getHttpServer()).put(`/api/v1/roles/${roleId}/permissions`).set(authed(systemAdminToken)).send({ version: 1, permissions: [] })).status).toBe(403);
    expect((await request(app.getHttpServer()).post('/api/v1/roles').set(authed(systemAdminToken)).send({ name: 'x' })).status).toBe(403);
  });

  it('GET /roles → đủ 7 vai trò mặc định, isSystemDefault đúng', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(clinicAdminToken));
    expect(res.status).toBe(200);
    const names = res.body.data.items.map((r: { name: string }) => r.name).sort();
    expect(names).toEqual(['clinic_admin', 'doctor', 'imaging_technician', 'lab_technician', 'nurse', 'receptionist', 'system_admin']);
    expect(res.body.data.items.every((r: { isSystemDefault: boolean }) => r.isSystemDefault)).toBe(true);
  });

  it('cách ly tenant: GET /roles tenant B không thấy vai trò của tenant A (không lẫn 7+7)', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(tenantBAdminToken));
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(7);
  });

  it('đổi tên vai trò hệ thống → 422 ROLE_IMMUTABLE', async () => {
    const list = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(clinicAdminToken));
    const doctorRole = list.body.data.items.find((r: { name: string }) => r.name === 'doctor');

    const res = await request(app.getHttpServer())
      .patch(`/api/v1/roles/${doctorRole.id}`)
      .set(authed(clinicAdminToken))
      .send({ name: 'Bác sĩ chính', version: doctorRole.version });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('ROLE_IMMUTABLE');
  });

  it('ẩn vai trò hệ thống → 422 ROLE_IMMUTABLE', async () => {
    const list = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(clinicAdminToken));
    const nurseRole = list.body.data.items.find((r: { name: string }) => r.name === 'nurse');

    const res = await request(app.getHttpServer())
      .post(`/api/v1/roles/${nurseRole.id}/hide`)
      .set(authed(clinicAdminToken))
      .send({ version: nurseRole.version });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('ROLE_IMMUTABLE');
  });

  it('GET /roles/:id/permissions của vai trò mặc định → đủ toàn bộ danh mục, scope đúng ma trận seed', async () => {
    const list = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(clinicAdminToken));
    const doctorRole = list.body.data.items.find((r: { name: string }) => r.name === 'doctor');

    const res = await request(app.getHttpServer()).get(`/api/v1/roles/${doctorRole.id}/permissions`).set(authed(clinicAdminToken));
    expect(res.status).toBe(200);
    expect(res.body.data.role.name).toBe('doctor');
    // Ma trận trả ĐỦ toàn bộ danh mục permission (>=25), không chỉ những dòng doctor đã được cấp.
    expect(res.body.data.permissions.length).toBeGreaterThanOrEqual(25);

    const patientRead = res.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'read');
    expect(patientRead.dataScope).toBe('global');
    // doctor chưa từng được cấp patient.merge — quyền chưa cấp vẫn xuất hiện, scope 'none'.
    const patientMerge = res.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'merge');
    expect(patientMerge.dataScope).toBe('none');
  });

  describe('vai trò tuỳ biến', () => {
    let customRoleId: string;
    let customRoleVersion: number;
    const roleName = `Lễ tân trưởng ${randomUUID().slice(0, 8)}`;

    // Lưu ma trận cũng tăng `role.version` (docs/DECISIONS.md #207) → làm mới version trước mỗi test (trừ test tạo vai trò đầu tiên).
    beforeEach(async () => {
      if (!customRoleId) return;
      const res = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
      if (res.status === 200) customRoleVersion = res.body.data.role.version;
    });

    it('tạo vai trò tuỳ biến → 200, isSystemDefault=false, ma trận toàn "none"', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/roles').set(authed(clinicAdminToken)).send({ name: roleName });
      expect(res.status).toBe(200);
      expect(res.body.data.isSystemDefault).toBe(false);
      customRoleId = res.body.data.id;
      customRoleVersion = res.body.data.version;

      const matrix = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
      expect(matrix.body.data.permissions.every((p: { dataScope: string }) => p.dataScope === 'none')).toBe(true);
    });

    it('trùng tên vai trò trong cùng tenant → 409 ROLE_DUPLICATE_NAME', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/roles').set(authed(clinicAdminToken)).send({ name: roleName });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('ROLE_DUPLICATE_NAME');
    });

    it('cùng tên vai trò khác tenant vẫn tạo được (unique theo tenant)', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/roles').set(authed(tenantBAdminToken)).send({ name: roleName });
      expect(res.status).toBe(200);
    });

    it('PUT ma trận → cấp một số quyền, GET lại đúng, quyền không gửi vẫn "none"', async () => {
      const catalog = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
      const patientRead = catalog.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'read');
      const patientCreate = catalog.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'create');

      const res = await request(app.getHttpServer())
        .put(`/api/v1/roles/${customRoleId}/permissions`)
        .set(authed(clinicAdminToken))
        .send({
          version: catalog.body.data.role.version,
          entries: [
            { permissionId: patientRead.permissionId, dataScope: 'global' },
            { permissionId: patientCreate.permissionId, dataScope: 'global' },
          ],
        });
      expect(res.status).toBe(200);

      const readBack = res.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'read');
      const createBack = res.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'create');
      const updateBack = res.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'update');
      expect(readBack.dataScope).toBe('global');
      expect(createBack.dataScope).toBe('global');
      expect(updateBack.dataScope).toBe('none');
    });

    it('phạm vi không có tác dụng (#355): bảng chỉ trả mức có tác dụng, lưu mức khác → 400; dữ liệu cũ hiện và chạy như "Toàn bộ"', async () => {
      const url = `/api/v1/roles/${customRoleId}/permissions`;
      type Entry = { permissionId: string; module: string; action: string; dataScope: string; supportedScopes: string[] };
      const load = async () => (await request(app.getHttpServer()).get(url).set(authed(clinicAdminToken))).body.data as { role: { version: number }; permissions: Entry[] };
      const pick = (list: Entry[], module: string, action: string) => list.find((p) => p.module === module && p.action === action);
      const before = await load();
      const patientCreate = pick(before.permissions, 'patient', 'create')!;
      expect(patientCreate.supportedScopes).toEqual(['none', 'global']);
      expect(pick(before.permissions, 'cash_voucher', 'read')!.supportedScopes).toEqual(['none', 'personal', 'global']);
      expect(pick(before.permissions, 'stock_count', 'read')!.supportedScopes).toEqual(['none', 'department', 'global']);
      expect(pick(before.permissions, 'clinical_note', 'update')).toBeUndefined();

      const rejected = await request(app.getHttpServer())
        .put(url)
        .set(authed(clinicAdminToken))
        .send({ version: before.role.version, entries: [{ permissionId: patientCreate.permissionId, dataScope: 'personal' }] });
      expect(rejected.status).toBe(400);
      expect(rejected.body.error.code).toBe('DATA_SCOPE_NOT_ALLOWED');

      // Dòng lưu từ trước khi có quy tắc này.
      const where = { tenantId: fixture.tenantA.id, roleId: customRoleId, permissionId: patientCreate.permissionId };
      await privileged.rolePermission.updateMany({ where, data: { dataScope: 'personal' } });
      expect(pick((await load()).permissions, 'patient', 'create')!.dataScope).toBe('global');
      await privileged.rolePermission.updateMany({ where, data: { dataScope: 'global' } });
    });

    it('PUT ma trận đổi một quyền đã cấp về "none" → xoá mềm dòng đó, GET lại đúng "none"', async () => {
      const catalog = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
      const patientRead = catalog.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'read');
      expect(patientRead.dataScope).toBe('global');

      const res = await request(app.getHttpServer())
        .put(`/api/v1/roles/${customRoleId}/permissions`)
        .set(authed(clinicAdminToken))
        .send({ version: catalog.body.data.role.version, entries: [{ permissionId: patientRead.permissionId, dataScope: 'none' }] });
      expect(res.status).toBe(200);

      const back = res.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'read');
      expect(back.dataScope).toBe('none');
    });

    it('GET/PUT ma trận trả `companions` (quyền đi kèm gợi ý, docs/DECISIONS.md #208) — quyền có phụ thuộc có danh sách, quyền khác rỗng', async () => {
      const res = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
      const perm = (m: string, a: string) => res.body.data.permissions.find((p: { module: string; action: string }) => p.module === m && p.action === a);
      expect([...perm('stock_receipt', 'create').companions].sort()).toEqual(['cash_account.read', 'drug.read', 'reference_catalog.read', 'supplier.read']);
      expect(perm('patient', 'read').companions).toEqual([]);
      // Mọi companion trả về đều là quyền có thật trong danh mục (không gợi ý quyền không tồn tại).
      const keys = new Set(res.body.data.permissions.map((p: { module: string; action: string }) => `${p.module}.${p.action}`));
      for (const p of res.body.data.permissions as { companions: string[] }[]) for (const c of p.companions) expect(keys.has(c)).toBe(true);

      const put = await request(app.getHttpServer())
        .put(`/api/v1/roles/${customRoleId}/permissions`)
        .set(authed(clinicAdminToken))
        .send({ version: res.body.data.role.version, entries: [] });
      expect(put.status).toBe(200);
      expect(put.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'stock_receipt' && p.action === 'create').companions.length).toBe(4);
    });

    it('cấp LẠI một quyền từng thu hồi (cấp → thu hồi → cấp lại) → 200, hiệu lực đúng — không vỡ unique (docs/DECISIONS.md #207)', async () => {
      const read = async () => {
        const res = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
        return { version: res.body.data.role.version as number, perm: res.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'read') };
      };
      const put = async (dataScope: string) => {
        const { version, perm } = await read();
        return request(app.getHttpServer())
          .put(`/api/v1/roles/${customRoleId}/permissions`)
          .set(authed(clinicAdminToken))
          .send({ version, entries: [{ permissionId: perm.permissionId, dataScope }] });
      };
      expect((await put('global')).status).toBe(200);
      expect((await put('none')).status).toBe(200);
      const again = await put('global');
      expect(again.status).toBe(200);
      expect((await read()).perm.dataScope).toBe('global');
    });

    it('khoá lạc quan ma trận (docs/DECISIONS.md #207): lưu với version cũ → 409, ma trận không bị ghi đè; mỗi lần lưu tăng role.version; thiếu version → 400', async () => {
      const before = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
      const version = before.body.data.role.version as number;
      const patientUpdate = before.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'update');
      expect(patientUpdate.dataScope).toBe('none');

      // Người A lưu trước → role.version tăng 1.
      const first = await request(app.getHttpServer())
        .put(`/api/v1/roles/${customRoleId}/permissions`)
        .set(authed(clinicAdminToken))
        .send({ version, entries: [{ permissionId: patientUpdate.permissionId, dataScope: 'global' }] });
      expect(first.status).toBe(200);
      expect(first.body.data.role.version).toBe(version + 1);

      // Người B còn cầm version cũ, muốn ghi đè về "none" → 409, KHÔNG ghi.
      const stale = await request(app.getHttpServer())
        .put(`/api/v1/roles/${customRoleId}/permissions`)
        .set(authed(clinicAdminToken))
        .send({ version, entries: [{ permissionId: patientUpdate.permissionId, dataScope: 'none' }] });
      expect(stale.status).toBe(409);
      expect(stale.body.error.code).toBe('CONCURRENT_MODIFICATION');
      const after = await request(app.getHttpServer()).get(`/api/v1/roles/${customRoleId}/permissions`).set(authed(clinicAdminToken));
      expect(after.body.data.permissions.find((p: { module: string; action: string }) => p.module === 'patient' && p.action === 'update').dataScope).toBe('global');

      // Đổi tên bằng version cũ (trước lần lưu ma trận của A) cũng bị 409 — vai trò đã bị cập nhật.
      const staleRename = await request(app.getHttpServer())
        .patch(`/api/v1/roles/${customRoleId}`)
        .set(authed(clinicAdminToken))
        .send({ name: `Đổi tên cũ ${randomUUID().slice(0, 6)}`, version });
      expect(staleRename.status).toBe(409);

      const noVersion = await request(app.getHttpServer())
        .put(`/api/v1/roles/${customRoleId}/permissions`)
        .set(authed(clinicAdminToken))
        .send({ entries: [{ permissionId: patientUpdate.permissionId, dataScope: 'none' }] });
      expect(noVersion.status).toBe(400);
    });

    it('gán vai trò tuỳ biến này cho một tài khoản rồi ẩn → 409 ROLE_IN_USE', async () => {
      const staff = await createUserWithRole(fixture.tenantA.id, 'receptionist');
      const receptionistRole = await privileged.role.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, name: 'receptionist' } });

      const assign = await request(app.getHttpServer())
        .patch(`/api/v1/users/${staff.userId}`)
        .set(authed(clinicAdminToken))
        .send({ roleIds: [customRoleId], version: await currentUserVersion(clinicAdminToken, staff.userId) });
      expect(assign.status).toBe(200);

      const hide = await request(app.getHttpServer())
        .post(`/api/v1/roles/${customRoleId}/hide`)
        .set(authed(clinicAdminToken))
        .send({ version: customRoleVersion });
      expect(hide.status).toBe(409);
      expect(hide.body.error.code).toBe('ROLE_IN_USE');

      // Gỡ vai trò khỏi tài khoản để không chặn các test ẩn/đổi tên còn lại bên dưới.
      const unassign = await request(app.getHttpServer())
        .patch(`/api/v1/users/${staff.userId}`)
        .set(authed(clinicAdminToken))
        .send({ roleIds: [receptionistRole.id], version: await currentUserVersion(clinicAdminToken, staff.userId) });
      expect(unassign.status).toBe(200);
    });

    it('đổi tên vai trò tuỳ biến → 200, version tăng', async () => {
      const newName = `${roleName} (đổi tên)`;
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/roles/${customRoleId}`)
        .set(authed(clinicAdminToken))
        .send({ name: newName, version: customRoleVersion });
      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe(newName);
      customRoleVersion = res.body.data.version;
    });

    it('đổi tên với version cũ → 409 CONCURRENT_MODIFICATION', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/roles/${customRoleId}`)
        .set(authed(clinicAdminToken))
        .send({ name: 'Tên khác', version: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONCURRENT_MODIFICATION');
    });

    it('cách ly tenant: tenant B không sửa/ẩn được vai trò tuỳ biến của tenant A → 404', async () => {
      const patch = await request(app.getHttpServer())
        .patch(`/api/v1/roles/${customRoleId}`)
        .set(authed(tenantBAdminToken))
        .send({ name: 'Chiếm quyền', version: customRoleVersion });
      expect(patch.status).toBe(404);

      const hide = await request(app.getHttpServer())
        .post(`/api/v1/roles/${customRoleId}/hide`)
        .set(authed(tenantBAdminToken))
        .send({ version: customRoleVersion });
      expect(hide.status).toBe(404);
    });

    it('ẩn vai trò tuỳ biến không còn ai gán → 200; GET /roles không còn thấy nữa', async () => {
      const res = await request(app.getHttpServer())
        .post(`/api/v1/roles/${customRoleId}/hide`)
        .set(authed(clinicAdminToken))
        .send({ version: customRoleVersion });
      expect(res.status).toBe(200);

      const list = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(clinicAdminToken));
      expect(list.body.data.items.some((r: { id: string }) => r.id === customRoleId)).toBe(false);
    });

    it('tạo lại đúng tên vai trò đã ẩn trước đó không lỗi (partial unique index đúng như kỳ vọng)', async () => {
      const res = await request(app.getHttpServer()).post('/api/v1/roles').set(authed(clinicAdminToken)).send({ name: roleName });
      expect(res.status).toBe(200);
    });
  });
});