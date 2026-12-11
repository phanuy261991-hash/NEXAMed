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
import { seedActiveIngredientCatalogForTenant } from '../../infrastructure/persistence/seed-active-ingredients';
import { seedDrugInteractionsForTenant } from '../../infrastructure/persistence/seed-drug-interactions';
import { DRUG_INTERACTION_BYT_SEED } from '../../infrastructure/persistence/data/drug-interactions-qd5948.data';

interface Side {
  label: string;
  names: string[];
  groupCodes: string[];
}
interface Item {
  id: string;
  tier: 'BYT' | 'CLINIC';
  a: Side;
  b: Side;
  severity: 'CONTRAINDICATED' | 'CAUTION';
  isActive: boolean;
  disabledReason: string | null;
  version: number;
}

/**
 * HTTP e2e — Tương tác thuốc hai tầng (docs/DECISIONS.md #338): nạp bộ Bộ Y tế, cặp phòng khám thêm/sửa/xoá mềm, cặp Bộ Y tế chỉ tạm tắt/bật lại kèm lý do,
 * khoá lạc quan, phân quyền đọc/quản lý, nâng cấp seed giữ cờ tắt, cô lập 2 công ty (dữ liệu chung cả công ty nên không có chi nhánh).
 */
describe('HTTP e2e — tương tác thuốc hai tầng', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let adminA: string;
  let adminB: string;
  let doctorA: string;
  let bytId: string;
  let bytVersion: number;

  async function createUser(tenantId: string, roleName: string): Promise<string> {
    const username = `e2e-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: roleName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());
  async function list(token: string): Promise<Item[]> {
    const res = await http().get('/api/v1/drug-interactions').set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items as Item[];
  }
  const clinicBody = (over: Record<string, unknown> = {}) => ({
    a: { label: 'Warfarin', names: ['Warfarin'], groupCodes: [] },
    b: { label: 'Nhóm Penicillin', names: [], groupCodes: ['BETA_LACTAM_PENICILLIN'] },
    severity: 'CAUTION',
    mechanism: 'Cơ chế thử',
    ...over,
  });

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

    fixture = await createTwoTenantFixture(privileged, 'TuongTacThuoc e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await seedActiveIngredientCatalogForTenant(privileged, t.id, SYSTEM_TEST_ACTOR); // nạp luôn 108 nhóm dị ứng chéo
      await seedDrugInteractionsForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    }
    adminA = await createUser(fixture.tenantA.id, 'clinic_admin');
    adminB = await createUser(fixture.tenantB.id, 'clinic_admin');
    doctorA = await createUser(fixture.tenantA.id, 'doctor');
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('công ty mới được nạp đủ cặp Bộ Y tế, mọi cặp Chống chỉ định và đang bật', async () => {
    const items = await list(adminA);
    expect(items).toHaveLength(DRUG_INTERACTION_BYT_SEED.length);
    expect(items.every((i) => i.tier === 'BYT' && i.severity === 'CONTRAINDICATED' && i.isActive)).toBe(true);
    bytId = items[0]!.id;
    bytVersion = items[0]!.version;
  });

  it('bác sĩ xem được danh mục nhưng không thêm/sửa/tắt được; người chưa đăng nhập bị chặn', async () => {
    expect((await list(doctorA)).length).toBeGreaterThan(0);
    const create = await http().post('/api/v1/drug-interactions').set(authed(doctorA)).send(clinicBody());
    expect(create.status).toBe(403);
    const disable = await http().post(`/api/v1/drug-interactions/${bytId}/disable`).set(authed(doctorA)).send({ version: bytVersion, reason: 'Thử' });
    expect(disable.status).toBe(403);
    expect((await http().get('/api/v1/drug-interactions')).status).toBe(401);
  });

  it('thêm cặp phòng khám: chọn cả hoạt chất lẫn nhóm dị ứng chéo; thiếu một bên, nhóm lạ bị từ chối', async () => {
    const ok = await http().post('/api/v1/drug-interactions').set(authed(adminA)).send(clinicBody());
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data).toMatchObject({ tier: 'CLINIC', severity: 'CAUTION', isActive: true, version: 1 });
    expect(ok.body.data.b.groupCodes).toEqual(['BETA_LACTAM_PENICILLIN']);

    const emptySide = await http().post('/api/v1/drug-interactions').set(authed(adminA)).send(clinicBody({ b: { label: 'Trống', names: [], groupCodes: [] } }));
    expect(emptySide.status).toBe(400);

    const unknownGroup = await http().post('/api/v1/drug-interactions').set(authed(adminA)).send(clinicBody({ b: { label: 'Lạ', names: [], groupCodes: ['KHONG_CO_NHOM_NAY'] } }));
    expect(unknownGroup.status).toBe(422);
    expect(unknownGroup.body.error?.code ?? unknownGroup.body.code).toBe('DRUG_INTERACTION_UNKNOWN_GROUP');
  });

  it('sửa cặp phòng khám tăng version; version cũ bị 409; xoá mềm rồi không còn trong danh sách', async () => {
    const created = await http().post('/api/v1/drug-interactions').set(authed(adminA)).send(clinicBody({ a: { label: 'Aspirin', names: ['Aspirin'], groupCodes: [] } }));
    const item = created.body.data as Item;

    const patched = await http().patch(`/api/v1/drug-interactions/${item.id}`).set(authed(adminA)).send({ ...clinicBody({ severity: 'CONTRAINDICATED' }), version: item.version });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect(patched.body.data).toMatchObject({ severity: 'CONTRAINDICATED', version: item.version + 1 });

    const stale = await http().patch(`/api/v1/drug-interactions/${item.id}`).set(authed(adminA)).send({ ...clinicBody(), version: item.version });
    expect(stale.status).toBe(409);

    const staleDelete = await http().delete(`/api/v1/drug-interactions/${item.id}?version=${item.version}`).set(authed(adminA));
    expect(staleDelete.status).toBe(409);
    const del = await http().delete(`/api/v1/drug-interactions/${item.id}?version=${item.version + 1}`).set(authed(adminA));
    expect(del.status).toBe(200);
    expect((await list(adminA)).some((i) => i.id === item.id)).toBe(false);
    const row = await privileged.drugInteraction.findFirstOrThrow({ where: { id: item.id } });
    expect(row.deletedAt).not.toBeNull(); // xoá mềm, không xoá cứng
  });

  it('cặp Bộ Y tế không sửa/xoá được; cặp phòng khám không tạm tắt được', async () => {
    const patch = await http().patch(`/api/v1/drug-interactions/${bytId}`).set(authed(adminA)).send({ ...clinicBody(), version: bytVersion });
    expect(patch.status).toBe(422);
    expect(patch.body.error?.code ?? patch.body.code).toBe('DRUG_INTERACTION_BYT_READ_ONLY');
    const del = await http().delete(`/api/v1/drug-interactions/${bytId}?version=${bytVersion}`).set(authed(adminA));
    expect(del.status).toBe(422);

    const clinic = (await list(adminA)).find((i) => i.tier === 'CLINIC')!;
    const disable = await http().post(`/api/v1/drug-interactions/${clinic.id}/disable`).set(authed(adminA)).send({ version: clinic.version, reason: 'Thử' });
    expect(disable.status).toBe(422);
    expect(disable.body.error?.code ?? disable.body.code).toBe('DRUG_INTERACTION_NOT_BYT');
  });

  it('tạm tắt cặp Bộ Y tế bắt buộc có lý do; bật lại xoá dấu vết tắt; có ghi nhật ký', async () => {
    const noReason = await http().post(`/api/v1/drug-interactions/${bytId}/disable`).set(authed(adminA)).send({ version: bytVersion, reason: '   ' });
    expect(noReason.status).toBe(400);

    const off = await http().post(`/api/v1/drug-interactions/${bytId}/disable`).set(authed(adminA)).send({ version: bytVersion, reason: 'Phòng khám không dùng cả hai thuốc này' });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect(off.body.data).toMatchObject({ isActive: false, disabledReason: 'Phòng khám không dùng cả hai thuốc này', version: bytVersion + 1 });
    expect(off.body.data.disabledAt).toEqual(expect.any(String));

    const staleOn = await http().post(`/api/v1/drug-interactions/${bytId}/enable?version=${bytVersion}`).set(authed(adminA));
    expect(staleOn.status).toBe(409);
    const on = await http().post(`/api/v1/drug-interactions/${bytId}/enable?version=${bytVersion + 1}`).set(authed(adminA));
    expect(on.status).toBe(200);
    expect(on.body.data).toMatchObject({ isActive: true, disabledReason: null, disabledAt: null });
    bytVersion += 2;

    const logs = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityType: 'drug_interaction', entityId: bytId }, orderBy: { occurredAt: 'asc' } });
    expect(logs.map((l) => l.action)).toEqual(['drug_interaction.disabled', 'drug_interaction.enabled']);
  });

  it('nâng cấp phiên bản nguồn cập nhật nội dung nhưng GIỮ cờ tạm tắt và lý do của phòng khám', async () => {
    const target = (await list(adminA)).find((i) => i.tier === 'BYT' && i.id !== bytId)!;
    const off = await http().post(`/api/v1/drug-interactions/${target.id}/disable`).set(authed(adminA)).send({ version: target.version, reason: 'Giữ qua nâng cấp' });
    expect(off.status).toBe(200);
    // Giả lập bản cũ: đổi phiên bản nguồn + làm hỏng nhãn, rồi chạy lại seed như khi nâng cấp phần mềm.
    await privileged.drugInteraction.update({ where: { id: target.id }, data: { sourceVersion: 'cu', sideALabel: 'NHAN CU' } });
    await seedDrugInteractionsForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    const after = (await list(adminA)).find((i) => i.id === target.id)!;
    expect(after.a.label).toBe(target.a.label); // nội dung được cập nhật lại theo nguồn
    expect(after.isActive).toBe(false); // cờ tắt còn nguyên
    expect(after.disabledReason).toBe('Giữ qua nâng cấp');
    expect((await list(adminA)).filter((i) => i.tier === 'BYT')).toHaveLength(DRUG_INTERACTION_BYT_SEED.length); // không nhân đôi
  });

  it('cô lập công ty: không thấy, không sửa, không tắt cặp của công ty khác (404)', async () => {
    const aClinic = (await list(adminA)).find((i) => i.tier === 'CLINIC')!;
    const bItems = await list(adminB);
    expect(bItems.some((i) => i.id === aClinic.id)).toBe(false);
    expect(bItems.some((i) => i.tier === 'CLINIC')).toBe(false);
    expect(bItems.every((i) => i.isActive)).toBe(true); // tắt ở công ty A không lan sang B

    const patch = await http().patch(`/api/v1/drug-interactions/${aClinic.id}`).set(authed(adminB)).send({ ...clinicBody(), version: aClinic.version });
    expect(patch.status).toBe(404);
    const del = await http().delete(`/api/v1/drug-interactions/${aClinic.id}?version=${aClinic.version}`).set(authed(adminB));
    expect(del.status).toBe(404);
    const aByt = (await list(adminA)).find((i) => i.tier === 'BYT')!;
    const disable = await http().post(`/api/v1/drug-interactions/${aByt.id}/disable`).set(authed(adminB)).send({ version: aByt.version, reason: 'Thử' });
    expect(disable.status).toBe(404);
  });
});
