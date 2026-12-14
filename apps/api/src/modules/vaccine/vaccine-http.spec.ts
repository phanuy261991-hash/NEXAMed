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
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

interface DoseItem {
  id: string;
  doseNo: number;
  isBooster: boolean;
  minAge: { value: number; unit: string };
  recommendedAge: { value: number; unit: string } | null;
  minInterval: { value: number; unit: string } | null;
  note: string | null;
}
interface VaccineItem {
  id: string;
  name: string;
  disease: string | null;
  source: 'BYT' | 'CUSTOM';
  isActive: boolean;
  primaryDoseCount: number;
  boosterDoseCount: number;
  doses: DoseItem[];
  version: number;
}

const DPT_SCHEDULE = [
  { doseNo: 1, minAge: { value: 2, unit: 'MONTH' } },
  { doseNo: 2, minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } },
  { doseNo: 3, minAge: { value: 4, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' } },
  { doseNo: 4, isBooster: true, minAge: { value: 18, unit: 'MONTH' }, recommendedAge: { value: 18, unit: 'MONTH' }, minInterval: { value: 6, unit: 'MONTH' }, note: 'Nhắc lại' },
];

/**
 * HTTP e2e — Danh mục vắc-xin + lịch mũi (docs/DECISIONS.md #341, N4 lát 2a): gói "Tiêm chủng" tắt → 409, phân quyền đọc/quản lý, thêm/sửa/tên trùng,
 * khoá lạc quan, thay lịch mũi (xoá mềm lịch cũ, kiểm lịch sai), nhật ký, cô lập 2 công ty. Dữ liệu CHUNG cả công ty nên không có ca chi nhánh
 * (chi nhánh khác cùng công ty thấy cùng danh mục).
 */
describe('HTTP e2e — danh mục vắc-xin + lịch mũi', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  let adminA: string;
  let adminB: string;
  let doctorA: string;
  let nurseA: string;
  let receptionistA: string;

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const setPacks = (tenantId: string, enabled: Array<'vaccination'>) => privileged.$transaction((tx) => setTenantModulePacks(tx, tenantId, SYSTEM_TEST_ACTOR, enabled));

  async function createUser(tenantId: string, roleName: string): Promise<string> {
    const username = `e2e-vac-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: roleName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(login.status, JSON.stringify(login.body)).toBe(200);
    return login.body.data.accessToken as string;
  }
  async function list(token: string): Promise<VaccineItem[]> {
    const res = await http().get('/api/v1/vaccines').set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items as VaccineItem[];
  }
  async function create(token: string, name: string, disease?: string): Promise<VaccineItem> {
    const res = await http().post('/api/v1/vaccines').set(authed(token)).send({ name, disease });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as VaccineItem;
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

    fixture = await createTwoTenantFixture(privileged, 'Vacxin e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    adminA = await createUser(fixture.tenantA.id, 'clinic_admin');
    adminB = await createUser(fixture.tenantB.id, 'clinic_admin');
    doctorA = await createUser(fixture.tenantA.id, 'doctor');
    nurseA = await createUser(fixture.tenantA.id, 'nurse');
    receptionistA = await createUser(fixture.tenantA.id, 'receptionist');
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('chưa đăng nhập: 401', async () => {
    expect((await http().get('/api/v1/vaccines')).status).toBe(401);
  });

  it('gói "Tiêm chủng" TẮT: đọc và ghi đều 409 MODULE_NOT_ENABLED (kể cả quản trị), kèm thông điệp tiếng Việt nêu tên gói', async () => {
    const read = await http().get('/api/v1/vaccines').set(authed(adminA));
    expect(read.status, JSON.stringify(read.body)).toBe(409);
    expect(read.body.error.code).toBe('MODULE_NOT_ENABLED');
    expect(read.body.error.message).toContain('Tiêm chủng & vắc-xin');
    const write = await http().post('/api/v1/vaccines').set(authed(adminA)).send({ name: 'Viêm gan B' });
    expect(write.status).toBe(409);
    expect(write.body.error.code).toBe('MODULE_NOT_ENABLED');
    expect(await privileged.vaccine.count({ where: { tenantId: fixture.tenantA.id } })).toBe(0);
  });

  it('chỉ bật cho công ty A: công ty B vẫn bị 409 (gói theo công ty, không rò sang công ty khác)', async () => {
    await setPacks(fixture.tenantA.id, ['vaccination']);
    expect(await list(adminA)).toEqual([]);
    const res = await http().get('/api/v1/vaccines').set(authed(adminB));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('MODULE_NOT_ENABLED');
  });

  it('phân quyền: bác sĩ/điều dưỡng chỉ ĐỌC; lễ tân không có quyền (403); chỉ quản trị thêm/sửa', async () => {
    expect((await http().get('/api/v1/vaccines').set(authed(doctorA))).status).toBe(200);
    expect((await http().get('/api/v1/vaccines').set(authed(nurseA))).status).toBe(200);
    expect((await http().get('/api/v1/vaccines').set(authed(receptionistA))).status).toBe(403);
    for (const token of [doctorA, nurseA, receptionistA]) {
      expect((await http().post('/api/v1/vaccines').set(authed(token)).send({ name: 'Không được' })).status).toBe(403);
    }
    expect(await privileged.vaccine.count({ where: { tenantId: fixture.tenantA.id } })).toBe(0);
  });

  it('thêm vắc-xin: nguồn CUSTOM, chưa có lịch, tên trống bị từ chối', async () => {
    const created = await create(adminA, '  Viêm gan B  ', 'Viêm gan B');
    expect(created).toMatchObject({ name: 'Viêm gan B', disease: 'Viêm gan B', source: 'CUSTOM', isActive: true, primaryDoseCount: 0, boosterDoseCount: 0, doses: [], version: 1 });
    const blank = await http().post('/api/v1/vaccines').set(authed(adminA)).send({ name: '   ' });
    expect(blank.status).toBe(400);
  });

  it('tên trùng (không phân biệt hoa/thường) → 409 VACCINE_DUPLICATE_NAME; công ty B dùng lại tên đó được', async () => {
    const dup = await http().post('/api/v1/vaccines').set(authed(adminA)).send({ name: 'VIÊM GAN b' });
    expect(dup.status, JSON.stringify(dup.body)).toBe(409);
    expect(dup.body.error.code).toBe('VACCINE_DUPLICATE_NAME');
    await setPacks(fixture.tenantB.id, ['vaccination']);
    const inB = await create(adminB, 'Viêm gan B');
    expect(inB.name).toBe('Viêm gan B');
    expect((await list(adminA)).map((v) => v.name)).toEqual(['Viêm gan B']);
  });

  it('sửa: khoá lạc quan (phiên bản cũ → 409), đổi sang tên trùng → 409, tạm tắt/bật lại', async () => {
    const other = await create(adminA, 'Bại liệt');
    const upd = await http().patch(`/api/v1/vaccines/${other.id}`).set(authed(adminA)).send({ version: other.version, name: 'Bại liệt (IPV)', disease: 'Bại liệt', isActive: true });
    expect(upd.status, JSON.stringify(upd.body)).toBe(200);
    expect(upd.body.data).toMatchObject({ name: 'Bại liệt (IPV)', version: other.version + 1 });
    const stale = await http().patch(`/api/v1/vaccines/${other.id}`).set(authed(adminA)).send({ version: other.version, name: 'Khác', disease: null, isActive: true });
    expect(stale.status).toBe(409);
    const clash = await http().patch(`/api/v1/vaccines/${other.id}`).set(authed(adminA)).send({ version: other.version + 1, name: 'viêm gan b', disease: null, isActive: true });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe('VACCINE_DUPLICATE_NAME');
    const off = await http().patch(`/api/v1/vaccines/${other.id}`).set(authed(adminA)).send({ version: other.version + 1, name: 'Bại liệt (IPV)', disease: 'Bại liệt', isActive: false });
    expect(off.status).toBe(200);
    expect(off.body.data.isActive).toBe(false);
  });

  it('thay lịch mũi: đếm 3 cơ bản + 1 nhắc lại, thay lần hai xoá MỀM lịch cũ, phiên bản tăng', async () => {
    const dpt = await create(adminA, 'Bạch hầu – Ho gà – Uốn ván', 'Bạch hầu, ho gà, uốn ván');
    const put = await http().put(`/api/v1/vaccines/${dpt.id}/doses`).set(authed(adminA)).send({ version: dpt.version, doses: DPT_SCHEDULE });
    expect(put.status, JSON.stringify(put.body)).toBe(200);
    const item = put.body.data as VaccineItem;
    expect(item).toMatchObject({ primaryDoseCount: 3, boosterDoseCount: 1, version: dpt.version + 1 });
    expect(item.doses.map((d) => d.doseNo)).toEqual([1, 2, 3, 4]);
    expect(item.doses[1]).toMatchObject({ minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 4, unit: 'WEEK' }, isBooster: false, recommendedAge: null, note: null });
    expect(item.doses[3]).toMatchObject({ isBooster: true, recommendedAge: { value: 18, unit: 'MONTH' }, note: 'Nhắc lại' });

    // Thay bằng lịch ngắn hơn: dòng cũ không bị xoá cứng mà đánh dấu đã xoá.
    const again = await http().put(`/api/v1/vaccines/${dpt.id}/doses`).set(authed(adminA)).send({ version: item.version, doses: DPT_SCHEDULE.slice(0, 2) });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    expect(again.body.data).toMatchObject({ primaryDoseCount: 2, boosterDoseCount: 0 });
    const rows = await privileged.vaccineDose.findMany({ where: { vaccineId: dpt.id } });
    expect(rows).toHaveLength(6);
    expect(rows.filter((r) => r.deletedAt === null)).toHaveLength(2);
    expect(rows.filter((r) => r.deletedAt !== null).every((r) => r.deletedReason === 'Thay lịch mũi tiêm')).toBe(true);

    // Gửi mảng rỗng = xoá hết lịch.
    const cleared = await http().put(`/api/v1/vaccines/${dpt.id}/doses`).set(authed(adminA)).send({ version: again.body.data.version, doses: [] });
    expect(cleared.status).toBe(200);
    expect(cleared.body.data).toMatchObject({ doses: [], primaryDoseCount: 0 });
  });

  it('lịch sai bị từ chối với thông điệp cụ thể và KHÔNG đổi gì; phiên bản cũ → 409', async () => {
    const v = await create(adminA, 'Rota');
    const gap = await http().put(`/api/v1/vaccines/${v.id}/doses`).set(authed(adminA)).send({ version: v.version, doses: [{ doseNo: 2, minAge: { value: 2, unit: 'MONTH' } }] });
    expect(gap.status).toBe(400);
    expect(JSON.stringify(gap.body)).toContain('liên tục từ 1');
    const first = await http().put(`/api/v1/vaccines/${v.id}/doses`).set(authed(adminA)).send({ version: v.version, doses: [{ doseNo: 1, minAge: { value: 6, unit: 'WEEK' } }] });
    expect(first.status).toBe(400); // đơn vị tuần không hợp lệ cho TUỔI (chỉ ngày/tháng/năm)
    expect(await privileged.vaccineDose.count({ where: { vaccineId: v.id } })).toBe(0);
    expect((await privileged.vaccine.findUniqueOrThrow({ where: { tenantId_id: { tenantId: fixture.tenantA.id, id: v.id } } })).version).toBe(v.version);

    const ok = await http().put(`/api/v1/vaccines/${v.id}/doses`).set(authed(adminA)).send({ version: v.version, doses: [{ doseNo: 1, minAge: { value: 6, unit: 'MONTH' } }] });
    expect(ok.status).toBe(200);
    const stale = await http().put(`/api/v1/vaccines/${v.id}/doses`).set(authed(adminA)).send({ version: v.version, doses: [] });
    expect(stale.status).toBe(409);
    expect((await list(adminA)).find((x) => x.id === v.id)?.doses).toHaveLength(1);
  });

  it('CÔ LẬP công ty: B không thấy vắc-xin của A, sửa/thay lịch vắc-xin của A → 404, không đổi gì', async () => {
    const bNames = (await list(adminB)).map((v) => v.name);
    expect(bNames).toEqual(['Viêm gan B']);
    const aItem = (await list(adminA)).find((v) => v.name === 'Rota')!;
    const patch = await http().patch(`/api/v1/vaccines/${aItem.id}`).set(authed(adminB)).send({ version: aItem.version, name: 'Bị đổi', disease: null, isActive: false });
    expect(patch.status).toBe(404);
    const put = await http().put(`/api/v1/vaccines/${aItem.id}/doses`).set(authed(adminB)).send({ version: aItem.version, doses: [] });
    expect(put.status).toBe(404);
    const after = (await list(adminA)).find((v) => v.id === aItem.id)!;
    expect(after).toMatchObject({ name: 'Rota', isActive: true, version: aItem.version });
    expect(after.doses).toHaveLength(1);
  });

  it('chi nhánh khác cùng công ty thấy CÙNG danh mục (dữ liệu chung cả công ty, không có branch_id)', async () => {
    const columns = await privileged.$queryRaw<Array<{ table_name: string }>>`
      SELECT table_name FROM information_schema.columns WHERE column_name = 'branch_id' AND table_name IN ('vaccine', 'vaccine_dose')`;
    expect(columns).toEqual([]);
  });

  it('ghi nhật ký: thêm, sửa, thay lịch', async () => {
    const actions = (await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityType: 'vaccine' } })).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['vaccine.created', 'vaccine.updated', 'vaccine.schedule_replaced']));
  });

  it('gói TẮT lại sau khi đã có dữ liệu: ẩn (409) nhưng dữ liệu đã ghi vẫn còn nguyên', async () => {
    await setPacks(fixture.tenantA.id, []);
    expect((await http().get('/api/v1/vaccines').set(authed(adminA))).status).toBe(409);
    expect(await privileged.vaccine.count({ where: { tenantId: fixture.tenantA.id, deletedAt: null } })).toBeGreaterThanOrEqual(3);
    await setPacks(fixture.tenantA.id, ['vaccination']);
    expect((await list(adminA)).length).toBeGreaterThanOrEqual(3);
  });
});
