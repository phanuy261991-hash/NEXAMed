import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import ExcelJS from 'exceljs';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e cho "Đăng ký ca làm việc" (Giai đoạn 2 của #101, `/api/v1/work-shift-assignments`) —
 * MỌI nhân viên tự đăng ký (scope personal), clinic_admin xem/sửa/xoá toàn bộ (scope global).
 */
describe('HTTP e2e — /api/v1/work-shift-assignments', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let clinicAdminToken: string;
  let doctorAToken: string;
  let doctorAUserId: string;
  let doctorBToken: string;
  let doctorBUserId: string;
  let tenantBAdminToken: string;
  let shiftMorningId: string;
  let shiftAfternoonId: string;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({
      data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id, token: login.body.data.accessToken as string };
  }

  /** `created_at` do DB gán theo giờ THẬT, còn `Date` của app đã ghim (xem beforeAll) — kéo về cùng 'hôm nay' đã ghim để 'ca đăng ký TRONG hôm nay' (canEdit/tự xoá) đúng như lúc viết test. */
  async function alignCreatedAtToPinnedToday(id: string) {
    await privileged.workShiftAssignment.update({ where: { id }, data: { createdAt: new Date() } });
  }

  function authed(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  beforeAll(async () => {
    // Ghim đồng hồ (chỉ `Date`) về GIỮA THÁNG 8/2026: mọi test dùng ngày cố định trong tháng 9 = "tháng sau" — nhân
    // viên chỉ tự đăng ký tháng sau (#225); 'Khoá bảng ca' (#110) so ngày hôm nay với tháng của ca (không ghim thì sang
    // tháng 10 là cả tháng 9 bị khoá); 'ngày đã qua không sửa được' (#224) cần mọi ngày test >= hôm nay. Riêng describe
    // "ngày đã qua" ở cuối file đẩy đồng hồ lên giữa tháng 9.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-08-15T03:00:00Z') });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.use(cookieParser());
    app.useGlobalInterceptors(new ResponseInterceptor());
    app.useGlobalFilters(new DomainExceptionFilter());
    await app.init();

    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();

    fixture = await createTwoTenantFixture(privileged, 'WorkShiftAssignment e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    const admin = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    clinicAdminToken = admin.token;
    const dA = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorAToken = dA.token;
    doctorAUserId = dA.userId;
    const dB = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorBToken = dB.token;
    doctorBUserId = dB.userId;
    const tenantBAdmin = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');
    tenantBAdminToken = tenantBAdmin.token;

    const morning = await request(app.getHttpServer())
      .post('/api/v1/work-shifts')
      .set(authed(clinicAdminToken))
      .send({ name: 'Ca Sáng', startTime: '07:00', endTime: '11:00', color: 'blue' });
    shiftMorningId = morning.body.data.id;
    const afternoon = await request(app.getHttpServer())
      .post('/api/v1/work-shifts')
      .set(authed(clinicAdminToken))
      .send({ name: 'Ca Chiều', startTime: '13:00', endTime: '17:00', color: 'teal' });
    shiftAfternoonId = afternoon.body.data.id;
  });

  afterAll(async () => {
    vi.useRealTimers();
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/work-shift-assignments').query({ from: '2026-09-01', to: '2026-09-30' });
    expect(res.status).toBe(401);
  });

  it('bác sĩ (scope personal) tự đăng ký ca cho chính mình → 200, canEdit=true (đúng hôm nay)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments')
      .set(authed(doctorAToken))
      .send({ workShiftId: shiftMorningId, workDate: '2026-09-10' });
    expect(res.status).toBe(200);
    expect(res.body.data.userId).toBe(doctorAUserId);
    expect(res.body.data.workDate).toBe('2026-09-10');
    expect(res.body.data.workShiftName).toBe('Ca Sáng');

    await alignCreatedAtToPinnedToday(res.body.data.id as string);
    const list = await request(app.getHttpServer())
      .get('/api/v1/work-shift-assignments')
      .query({ from: '2026-09-01', to: '2026-09-30' })
      .set(authed(doctorAToken));
    expect((list.body.data.items as { id: string; canEdit: boolean }[]).find((i) => i.id === res.body.data.id)?.canEdit).toBe(true);
  });

  it('bác sĩ gửi kèm userId của người khác (scope personal) — vẫn bị ép tạo cho chính mình', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments')
      .set(authed(doctorAToken))
      .send({ workShiftId: shiftAfternoonId, workDate: '2026-09-10', userId: doctorBUserId });
    expect(res.status).toBe(200);
    expect(res.body.data.userId).toBe(doctorAUserId);
  });

  it('đăng ký trùng đúng 1 ca/ngày → 409 WORK_SHIFT_ASSIGNMENT_DUPLICATE', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments')
      .set(authed(doctorAToken))
      .send({ workShiftId: shiftMorningId, workDate: '2026-09-10' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_DUPLICATE');
  });

  it('GET (scope personal) chỉ thấy ca của chính mình, không thấy của bác sĩ khác', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments')
      .set(authed(doctorBToken))
      .send({ workShiftId: shiftMorningId, workDate: '2026-09-10' });

    const list = await request(app.getHttpServer())
      .get('/api/v1/work-shift-assignments')
      .query({ from: '2026-09-01', to: '2026-09-30' })
      .set(authed(doctorAToken));
    expect(list.status).toBe(200);
    expect(list.body.data.items.every((i: { userId: string }) => i.userId === doctorAUserId)).toBe(true);
    expect(list.body.data.items.length).toBe(2);
  });

  it('bulk-apply nhiều ngày cùng 1 ca — bỏ qua ngày đã có sẵn', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments/bulk')
      .set(authed(doctorAToken))
      .send({ workShiftId: shiftMorningId, workDates: ['2026-09-10', '2026-09-11', '2026-09-12'] });
    expect(res.status).toBe(200);
    // 2026-09-10 đã có sẵn (test trước) → bỏ qua; 11 và 12 mới → tạo.
    expect(res.body.data.createdCount).toBe(2);
    expect(res.body.data.skippedCount).toBe(1);
  });

  it('sao chép tuần — chỉ điền vào ngày còn trống ở đích, bỏ qua ngày đã có sẵn', async () => {
    const first = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments/copy')
      .set(authed(doctorAToken))
      .send({ mode: 'week', fromWeekStart: '2026-09-07', toWeekStart: '2026-09-14' });
    expect(first.status).toBe(200);
    // Nguồn tuần 07-13/09 của doctorA có 4 dòng đã đăng ký (10/09: Sáng+Chiều, 11/09: Sáng, 12/09:
    // Sáng) → cả 4 copy sang tuần sau (14-20/09), đích trống hoàn toàn.
    expect(first.body.data.createdCount).toBe(4);
    expect(first.body.data.skippedCount).toBe(0);

    const second = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments/copy')
      .set(authed(doctorAToken))
      .send({ mode: 'week', fromWeekStart: '2026-09-07', toWeekStart: '2026-09-14' });
    expect(second.status).toBe(200);
    expect(second.body.data.createdCount).toBe(0);
    expect(second.body.data.skippedCount).toBe(4);
  });

  it('tự xoá ca đăng ký TRONG hôm nay → 200; xoá lại (đã bị xoá, coi như không tồn tại) → 404', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments')
      .set(authed(doctorAToken))
      .send({ workShiftId: shiftAfternoonId, workDate: '2026-09-20' });
    const id = created.body.data.id as string;
    await alignCreatedAtToPinnedToday(id);

    const removed = await request(app.getHttpServer())
      .delete(`/api/v1/work-shift-assignments/${id}`)
      .set(authed(doctorAToken))
      .send({ version: 1 });
    expect(removed.status).toBe(200);

    // Đã soft-delete xong (deletedAt khác null) — `findById()` lọc `deletedAt: null` nên bản ghi
    // "không còn tồn tại" theo đúng ngữ nghĩa mọi entity soft-delete khác trong hệ thống, không
    // phải xung đột version thật (đó là kịch bản 2 request THẬT SỰ đồng thời, khác test tuần tự này).
    const again = await request(app.getHttpServer())
      .delete(`/api/v1/work-shift-assignments/${id}`)
      .set(authed(doctorAToken))
      .send({ version: 1 });
    expect(again.status).toBe(404);
  });

  it('ca do QUẢN LÝ xếp: nhân viên không tự xoá được → 409 WORK_SHIFT_ASSIGNMENT_LOCKED; clinic_admin (global) xoá được', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments')
      .set(authed(clinicAdminToken))
      .send({ workShiftId: shiftMorningId, workDate: '2026-09-21', userId: doctorAUserId });
    expect(created.status).toBe(200);
    const id = created.body.data.id as string;

    const list = await request(app.getHttpServer())
      .get('/api/v1/work-shift-assignments')
      .query({ from: '2026-09-01', to: '2026-09-30' })
      .set(authed(doctorAToken));
    expect((list.body.data.items as { id: string; canEdit: boolean }[]).find((i) => i.id === id)?.canEdit).toBe(false);

    const selfDelete = await request(app.getHttpServer())
      .delete(`/api/v1/work-shift-assignments/${id}`)
      .set(authed(doctorAToken))
      .send({ version: 1 });
    expect(selfDelete.status).toBe(409);
    expect(selfDelete.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_LOCKED');

    const adminDelete = await request(app.getHttpServer())
      .delete(`/api/v1/work-shift-assignments/${id}`)
      .set(authed(clinicAdminToken))
      .send({ version: 1 });
    expect(adminDelete.status).toBe(200);
  });

  it('clinic_admin (scope global) GET không lọc userId thấy ca của NHIỀU bác sĩ; canEdit luôn true', async () => {
    const list = await request(app.getHttpServer())
      .get('/api/v1/work-shift-assignments')
      .query({ from: '2026-09-01', to: '2026-09-30' })
      .set(authed(clinicAdminToken));
    expect(list.status).toBe(200);
    const userIds = new Set(list.body.data.items.map((i: { userId: string }) => i.userId));
    expect(userIds.has(doctorAUserId)).toBe(true);
    expect(userIds.has(doctorBUserId)).toBe(true);
    expect(list.body.data.items.every((i: { canEdit: boolean }) => i.canEdit === true)).toBe(true);
  });

  it('cách ly tenant: tenant B không thấy ca tenant A; xoá ca tenant A → 404', async () => {
    const created = await request(app.getHttpServer())
      .post('/api/v1/work-shift-assignments')
      .set(authed(doctorAToken))
      .send({ workShiftId: shiftMorningId, workDate: '2026-09-25' });
    const id = created.body.data.id as string;

    const list = await request(app.getHttpServer())
      .get('/api/v1/work-shift-assignments')
      .query({ from: '2026-09-01', to: '2026-09-30' })
      .set(authed(tenantBAdminToken));
    expect(list.body.data.items.some((i: { id: string }) => i.id === id)).toBe(false);

    const del = await request(app.getHttpServer())
      .delete(`/api/v1/work-shift-assignments/${id}`)
      .set(authed(tenantBAdminToken))
      .send({ version: 1 });
    expect(del.status).toBe(404);
  });

  describe('"Cấu hình chung" — allowStaffSelfScheduleEnabled tắt', () => {
    it('tắt công tắc → bác sĩ (scope personal) create/bulkCreate/copy/remove đều 403 WORK_SHIFT_ASSIGNMENT_SELF_SCHEDULE_DISABLED; list() vẫn xem được; clinic_admin (scope global) không bị ảnh hưởng', async () => {
      await request(app.getHttpServer())
        .patch('/api/v1/clinic-settings')
        .set(authed(clinicAdminToken))
        .send({ allowStaffSelfScheduleEnabled: false });

      const create = await request(app.getHttpServer())
        .post('/api/v1/work-shift-assignments')
        .set(authed(doctorAToken))
        .send({ workShiftId: shiftMorningId, workDate: '2026-09-26' });
      expect(create.status).toBe(403);
      expect(create.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_SELF_SCHEDULE_DISABLED');

      const bulk = await request(app.getHttpServer())
        .post('/api/v1/work-shift-assignments/bulk')
        .set(authed(doctorAToken))
        .send({ workShiftId: shiftMorningId, workDates: ['2026-09-26', '2026-09-27'] });
      expect(bulk.status).toBe(403);
      expect(bulk.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_SELF_SCHEDULE_DISABLED');

      const copy = await request(app.getHttpServer())
        .post('/api/v1/work-shift-assignments/copy')
        .set(authed(doctorAToken))
        .send({ mode: 'week', fromWeekStart: '2026-09-07', toWeekStart: '2026-09-28' });
      expect(copy.status).toBe(403);
      expect(copy.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_SELF_SCHEDULE_DISABLED');

      // Ca đã đăng ký từ trước (lúc công tắc còn bật) — tự xoá cũng bị chặn ngay cả khi vẫn trong
      // đúng ngày đăng ký (khoá vì cấu hình, không phải vì hết hạn ngày).
      const existing = await privileged.workShiftAssignment.findFirstOrThrow({ where: { userId: doctorAUserId, deletedAt: null } });
      const remove = await request(app.getHttpServer())
        .delete(`/api/v1/work-shift-assignments/${existing.id}`)
        .set(authed(doctorAToken))
        .send({ version: existing.version });
      expect(remove.status).toBe(403);
      expect(remove.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_SELF_SCHEDULE_DISABLED');

      const list = await request(app.getHttpServer())
        .get('/api/v1/work-shift-assignments')
        .query({ from: '2026-09-01', to: '2026-09-30' })
        .set(authed(doctorAToken));
      expect(list.status).toBe(200);

      const adminCreate = await request(app.getHttpServer())
        .post('/api/v1/work-shift-assignments')
        .set(authed(clinicAdminToken))
        .send({ workShiftId: shiftMorningId, workDate: '2026-09-26', userId: doctorBUserId });
      expect(adminCreate.status).toBe(200);

      await request(app.getHttpServer())
        .patch('/api/v1/clinic-settings')
        .set(authed(clinicAdminToken))
        .send({ allowStaffSelfScheduleEnabled: true });
    });
  });

  describe('Xuất Excel (GET /work-shift-assignments/export)', () => {
    it('clinic_admin (scope global) → 200, content-type .xlsx, GHI AUDIT LOG (S6-03)', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/work-shift-assignments/export')
        .query({ month: '2026-09' })
        .set(authed(clinicAdminToken));
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml');
      expect(res.headers['content-disposition']).toContain('.xlsx');

      const auditRow = await privileged.auditLog.findFirst({
        where: { tenantId: fixture.tenantA.id, action: 'work_shift_assignment.exported', entityId: fixture.tenantA.id },
        orderBy: { occurredAt: 'desc' },
      });
      expect(auditRow).not.toBeNull();
      expect((auditRow?.afterJson as { month?: string })?.month).toBe('2026-09');
    });

    it('bác sĩ (scope personal, không phải global) → 403', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/work-shift-assignments/export')
        .query({ month: '2026-09' })
        .set(authed(doctorAToken));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('PERMISSION_SCOPE_DENIED'); // mã chuẩn (#260) để giao diện hiện màn "Không có quyền"
    });
  });

  describe('File mẫu nhập Excel (GET /work-shift-assignments/import-template)', () => {
    async function downloadTemplate(month: string): Promise<Buffer> {
      const res = await request(app.getHttpServer())
        .get('/api/v1/work-shift-assignments/import-template')
        .query({ month })
        .set(authed(clinicAdminToken))
        .buffer(true)
        .parse((r, callback) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => callback(null, Buffer.concat(chunks)));
        });
      expect(res.status).toBe(200);
      return res.body as Buffer;
    }

    it('nhập lại NGUYÊN file mẫu: dòng ví dụ (mã nhân viên VD-…) tự bỏ qua — không ô hợp lệ, không trùng, không lỗi', async () => {
      const template = await downloadTemplate('2026-12');
      const res = await request(app.getHttpServer())
        .post('/api/v1/work-shift-assignments/import/preview')
        .set(authed(clinicAdminToken))
        .field('month', '2026-12')
        .attach('file', template, { filename: 'mau.xlsx' });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ month: '2026-12', validRows: [], errorRows: [], suspectGroups: [], exampleRowCount: 1 });
      expect(res.body.data.mapping.pendingCount).toBe(0);
    });

    it('ví dụ và hướng dẫn dùng mã ca dạng thật (CA00001), không còn mã giả WO-…', async () => {
      const template = await downloadTemplate('2026-12');
      // .xlsx nén ZIP nên không đọc thẳng được chữ — mở bằng exceljs để kiểm nội dung.
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(template as unknown as ExcelJS.Buffer);
      const all: string[] = [];
      wb.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => all.push(String(cell.text)))));
      const content = all.join(' | ');
      expect(content).toContain('CA00001');
      expect(content).not.toContain('WO-');
    });
  });

  describe('GET /work-shift-assignments/business-hours (tự-phục vụ — "Lịch làm việc của tôi" lưới theo tuần)', () => {
    it('401 khi không có token', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/work-shift-assignments/business-hours');
      expect(res.status).toBe(401);
    });

    it('bác sĩ đọc được dù không có clinic_config.read/appointment.read → 200, mặc định null (chưa cấu hình)', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/work-shift-assignments/business-hours').set(authed(doctorAToken));
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveProperty('businessHours');
    });

    it('cấu hình xong (kể cả ngày đóng cửa = null) → phản ánh đúng, kể cả cho bác sĩ không có quyền cấu hình', async () => {
      const businessHours = {
        monday: { open: '08:00', close: '17:00' },
        tuesday: { open: '08:00', close: '17:00' },
        wednesday: { open: '08:00', close: '17:00' },
        thursday: { open: '08:00', close: '17:00' },
        friday: { open: '08:00', close: '17:00' },
        saturday: null,
        sunday: null,
      };
      await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ businessHours });

      const res = await request(app.getHttpServer()).get('/api/v1/work-shift-assignments/business-hours').set(authed(doctorAToken));
      expect(res.status).toBe(200);
      expect(res.body.data.businessHours).toEqual(businessHours);
    });

    it('cách ly tenant: tenant B đọc cấu hình của CHÍNH MÌNH, không lẫn businessHours tenant A vừa đặt', async () => {
      const res = await request(app.getHttpServer()).get('/api/v1/work-shift-assignments/business-hours').set(authed(tenantBAdminToken));
      expect(res.status).toBe(200);
      expect(res.body.data.businessHours).toBeNull();
    });
  });

  describe('ngày đã qua không đăng ký/sửa/xoá được (chốt 2026-10-09, #224)', () => {
    let pastAdminToken: string;
    let staffToken: string;
    let staffUserId: string;

    beforeAll(async () => {
      // Giữa tháng 9: ngày 8–12/9 là "đã qua" nhưng tháng CHƯA khoá. Đẩy đồng hồ xong mới tạo người dùng/đăng nhập
      // (access token sống 15 phút theo đồng hồ giả — token tạo trước đó sẽ hết hạn).
      vi.setSystemTime(new Date('2026-09-15T03:00:00Z'));
      pastAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
      const staff = await createUserWithRole(fixture.tenantA.id, 'doctor');
      staffToken = staff.token;
      staffUserId = staff.userId;
    });
    afterAll(() => {
      vi.setSystemTime(new Date('2026-08-15T03:00:00Z'));
    });

    const api = () => request(app.getHttpServer());

    it('nhân viên (personal) đăng ký ngày đã qua → 409 PAST_DATE; bulk có 1 ngày đã qua → 409; tháng hiện tại → 409 MONTH_NOT_OPEN', async () => {
      const create = await api().post('/api/v1/work-shift-assignments').set(authed(staffToken)).send({ workShiftId: shiftAfternoonId, workDate: '2026-09-10' });
      expect(create.status).toBe(409);
      expect(create.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_PAST_DATE');

      const bulk = await api()
        .post('/api/v1/work-shift-assignments/bulk')
        .set(authed(staffToken))
        .send({ workShiftId: shiftAfternoonId, workDates: ['2026-09-14', '2026-09-16'] });
      expect(bulk.status).toBe(409);
      expect(bulk.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_PAST_DATE');

      // Hôm nay (15/9) thuộc THÁNG HIỆN TẠI → nhân viên không tự đăng ký (tháng này do quản lý xếp).
      const thisMonth = await api().post('/api/v1/work-shift-assignments').set(authed(staffToken)).send({ workShiftId: shiftAfternoonId, workDate: '2026-09-15' });
      expect(thisMonth.status).toBe(409);
      expect(thisMonth.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_MONTH_NOT_OPEN');
    });

    it('người có quyền mở khoá (clinic_admin) đăng ký được ngày đã qua; nhân viên không xoá được dù đăng ký trong hôm nay, canEdit=false; admin xoá được', async () => {
      const adminCreate = await api()
        .post('/api/v1/work-shift-assignments')
        .set(authed(pastAdminToken))
        .send({ workShiftId: shiftMorningId, workDate: '2026-09-10', userId: staffUserId });
      expect(adminCreate.status).toBe(200);
      const id = adminCreate.body.data.id as string;
      await alignCreatedAtToPinnedToday(id);

      const list = await api()
        .get('/api/v1/work-shift-assignments')
        .query({ from: '2026-09-01', to: '2026-09-30' })
        .set(authed(staffToken));
      expect((list.body.data.items as { id: string; canEdit: boolean }[]).find((i) => i.id === id)?.canEdit).toBe(false);

      const selfDelete = await api().delete(`/api/v1/work-shift-assignments/${id}`).set(authed(staffToken)).send({ version: 1 });
      expect(selfDelete.status).toBe(409);
      expect(selfDelete.body.error.code).toBe('WORK_SHIFT_ASSIGNMENT_PAST_DATE');

      const adminDelete = await api().delete(`/api/v1/work-shift-assignments/${id}`).set(authed(pastAdminToken)).send({ version: 1 });
      expect(adminDelete.status).toBe(200);
    });

    it('sao chép vào tuần đã qua → bỏ qua (không lỗi) với nhân viên, chỉ người có quyền mở khoá ghi được', async () => {
      // Quản lý xếp cho nhân viên ca 15/9 (tuần 14–20/9) → nhân viên sao chép NGƯỢC về tuần 7–13/9 (đã qua).
      const seeded = await api()
        .post('/api/v1/work-shift-assignments')
        .set(authed(pastAdminToken))
        .send({ workShiftId: shiftMorningId, workDate: '2026-09-15', userId: staffUserId });
      expect(seeded.status).toBe(200);
      const copy = await api()
        .post('/api/v1/work-shift-assignments/copy')
        .set(authed(staffToken))
        .send({ mode: 'week', fromWeekStart: '2026-09-14', toWeekStart: '2026-09-07' });
      expect(copy.status).toBe(200);
      expect(copy.body.data.createdCount).toBe(0);
      expect(copy.body.data.skippedCount).toBe(1);
    });
  });
});
