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
 * HTTP e2e — Nhập Excel "Lịch làm việc nhân viên" nhiều bước (docs/DECISIONS.md #306 GĐ6): đọc bảng ngang theo TÊN cột, nhân viên theo mã hoặc họ tên, ghép ký hiệu ca có nhớ,
 * xử lý ngày đã có ca (giữ / thay / cộng thêm). Đồng hồ ghim giữa tháng 8/2026 nên tháng 9/2026 là "tương lai" (không bị chặn ngày đã qua).
 */
describe('HTTP e2e — nhập Excel lịch làm việc (GĐ6)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  const MONTH = '2026-09';
  const BASE = '/api/v1/work-shift-assignments';

  let adminToken: string;
  let doctorToken: string;
  let tenantBAdminToken: string;
  let morningId: string;
  let afternoonId: string;
  let anId: string;
  let binhId: string;
  const tag = randomUUID().slice(0, 6).toUpperCase();
  const codeAn = `NVA${tag}`;
  const codeBinh = `NVB${tag}`;

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  async function createUser(tenantId: string, roleName: string, extra: { fullName?: string; employeeCode?: string } = {}) {
    const username = `e2e-imp-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: extra.fullName ?? `User ${roleName}`, employeeCode: extra.employeeCode, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id, token: login.body.data.accessToken as string };
  }

  /** Bảng lịch tháng 9/2026 (30 ngày): dòng 1 ghi chú, dòng 2 tiêu đề, rồi mỗi nhân viên một dòng; `days` = { ngày: ô }. */
  async function buildSchedule(people: { code?: string; name?: string; days: Record<number, string> }[], opts: { sheet?: string; header?: string[]; extraCol?: boolean } = {}): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(opts.sheet ?? 'Tháng 9-2026');
    ws.addRow(['LỊCH LÀM VIỆC']);
    const dayHeaders = Array.from({ length: 30 }, (_, i) => `${i + 1} (T${(i % 7) + 2})`);
    ws.addRow(opts.header ?? ['Họ tên', 'Mã nhân viên', ...dayHeaders, ...(opts.extraCol ? ['Tổng công'] : [])]);
    for (const p of people) ws.addRow([p.name ?? '', p.code ?? '', ...Array.from({ length: 30 }, (_, i) => p.days[i + 1] ?? ''), ...(opts.extraCol ? [''] : [])]);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  type Fields = { month?: string; defaultMonth?: string; sheet?: string; mappings?: unknown; decisions?: unknown };
  function send(path: string, buffer: Buffer, fields: Fields, token = adminToken) {
    const req = http().post(`${BASE}/${path}`).set(authed(token));
    if (fields.month) req.field('month', fields.month);
    if (fields.defaultMonth) req.field('defaultMonth', fields.defaultMonth);
    if (fields.sheet) req.field('sheet', fields.sheet);
    if (fields.mappings) req.field('mappings', JSON.stringify(fields.mappings));
    if (fields.decisions) req.field('decisions', JSON.stringify(fields.decisions));
    return req.attach('file', buffer, 'lich.xlsx');
  }
  const preview = (buffer: Buffer, fields: Fields = { month: MONTH }, token = adminToken) => send('import/preview', buffer, fields, token);
  const commit = (buffer: Buffer, fields: Fields = { month: MONTH }, token = adminToken) => send('import/commit', buffer, fields, token);

  const activeAssignments = (userId: string, date: string) =>
    privileged.workShiftAssignment.findMany({ where: { tenantId: fixture.tenantA.id, userId, workDate: new Date(date), deletedAt: null }, include: { workShift: true } });
  async function seedAssignment(userId: string, shiftId: string, date: string) {
    const res = await http().post(BASE).set(authed(adminToken)).send({ workShiftId: shiftId, workDate: date, userId });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  beforeAll(async () => {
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
    fixture = await createTwoTenantFixture(privileged, 'WorkScheduleImport e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    adminToken = (await createUser(fixture.tenantA.id, 'clinic_admin')).token;
    doctorToken = (await createUser(fixture.tenantA.id, 'doctor')).token;
    tenantBAdminToken = (await createUser(fixture.tenantB.id, 'clinic_admin')).token;
    anId = (await createUser(fixture.tenantA.id, 'nurse', { fullName: 'Nguyễn Văn An', employeeCode: codeAn })).userId;
    binhId = (await createUser(fixture.tenantA.id, 'nurse', { fullName: 'Trần Thị Bình', employeeCode: codeBinh })).userId;

    const morning = await http().post('/api/v1/work-shifts').set(authed(adminToken)).send({ name: 'Ca Sáng', startTime: '07:00', endTime: '11:00', color: 'blue' });
    morningId = morning.body.data.id;
    const afternoon = await http().post('/api/v1/work-shifts').set(authed(adminToken)).send({ name: 'Ca Chiều', startTime: '13:00', endTime: '17:00', color: 'teal' });
    afternoonId = afternoon.body.data.id;
  });

  afterAll(async () => {
    vi.useRealTimers();
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('inspect: sheet, cột, đoán tháng', () => {
    it('liệt kê sheet có bảng lịch (bỏ sheet mẫu), nhận cột theo TÊN dù đảo thứ tự, cột lạ bị bỏ qua, đoán tháng từ tên sheet', async () => {
      const buffer = await buildSchedule([{ code: codeAn, days: { 1: 'Ca Sáng' } }], { extraCol: true });
      const res = await send('import/inspect', buffer, { defaultMonth: '2026-12' });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ selectable: true, sheet: 'Tháng 9-2026', missing: [], hints: { month: '2026-09' } });
      expect(res.body.data.sheets).toEqual([{ name: 'Tháng 9-2026', rowCount: 1, usable: true }]);
      const cols = res.body.data.columns as { header: string; target: string | null }[];
      expect(cols.find((c) => c.header === 'Họ tên')?.target).toContain('Nhân viên');
      expect(cols.find((c) => c.header === 'Mã nhân viên')?.target).toContain('Nhân viên');
      expect(cols.find((c) => c.header.startsWith('1 (T2)'))?.target).toContain('30 cột ngày');
      expect(cols.find((c) => c.header === 'Tổng công')?.target).toBeNull();
    });

    it('không đoán được từ file → dùng tháng đang xem; người dùng đã chọn tháng → giữ nguyên; sheet không phải bảng lịch → không dùng được', async () => {
      const buffer = await buildSchedule([{ code: codeAn, days: { 1: 'S' } }], { sheet: 'Sheet1' });
      expect((await send('import/inspect', buffer, { defaultMonth: '2026-12' })).body.data.hints).toEqual({ month: '2026-12' });
      expect((await send('import/inspect', buffer, { defaultMonth: '2026-12', month: '2027-01' })).body.data.hints).toEqual({ month: '2027-01' });

      const wb = new ExcelJS.Workbook();
      wb.addWorksheet('Ghi chú').addRow(['Không phải bảng lịch']);
      const res = await send('import/inspect', Buffer.from(await wb.xlsx.writeBuffer()), {});
      expect(res.body.data).toMatchObject({ sheet: 'Ghi chú', missing: ['Mã nhân viên hoặc Họ tên', 'Các cột ngày (1, 2, 3...)'] });
      expect(res.body.data.sheets[0]).toMatchObject({ usable: false });
    });

    it('không file → 400; không token → 401; bác sĩ (không phải global) → 403', async () => {
      expect((await http().post(`${BASE}/import/inspect`).set(authed(adminToken))).status).toBe(400);
      expect((await http().post(`${BASE}/import/inspect`)).status).toBe(401);
      const buffer = await buildSchedule([]);
      expect((await send('import/inspect', buffer, {}, doctorToken)).status).toBe(403);
    });
  });

  describe('xem trước: nhân viên theo mã/tên, ký hiệu ca, lỗi từng ô', () => {
    it('mã nhân viên + họ tên đúng + tên ca đúng → ô hợp lệ; không có ghi gì; dòng ví dụ bỏ qua', async () => {
      const buffer = await buildSchedule([
        { code: codeAn, days: { 3: 'Ca Sáng', 4: 'ca chieu' } },
        { name: 'Trần Thị Bình', days: { 3: 'Ca Chiều, Ca Sáng' } },
        { code: 'VD-NV0001', name: 'VD-Mẫu', days: { 1: 'Ca Sáng' } },
      ]);
      const res = await preview(buffer);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const rows = res.body.data.validRows as { rowNumber: number; employeeName: string; workDate: string; workShiftName: string }[];
      expect(rows.map((r) => [r.rowNumber, r.employeeName, r.workDate, r.workShiftName])).toEqual([
        [3, 'Nguyễn Văn An', '2026-09-03', 'Ca Sáng'],
        [3, 'Nguyễn Văn An', '2026-09-04', 'Ca Chiều'],
        [4, 'Trần Thị Bình', '2026-09-03', 'Ca Chiều'],
        [4, 'Trần Thị Bình', '2026-09-03', 'Ca Sáng'],
      ]);
      expect(res.body.data).toMatchObject({ month: MONTH, errorRows: [], suspectGroups: [], exampleRowCount: 1 });
      expect(res.body.data.mapping).toMatchObject({ pendingCount: 0, canCreate: false, canSkip: true, rowLabel: 'Số ô', items: [] });
      expect(await activeAssignments(anId, '2026-09-03')).toHaveLength(0);
    });

    it('ký hiệu ca lạ (S, T) và tên nhân viên lạ vào bước Ghép tên với số ô; ô lỗi nói rõ địa chỉ ô; ngày 31 ở tháng 30 ngày; mã nhân viên không có', async () => {
      const buffer = await buildSchedule([
        { code: codeAn, days: { 5: 'S', 6: 'S', 7: 'T' } },
        { name: 'BS Phong', days: { 5: 'Ca Sáng', 6: 'Ca Sáng' } },
        { code: 'KHONG-CO', days: { 5: 'Ca Sáng' } },
        { name: '', code: '', days: { 5: 'Ca Sáng' } },
      ]);
      const res = await preview(buffer);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const mapping = res.body.data.mapping;
      expect(mapping.pendingCount).toBe(3);
      expect(mapping.items.map((i: { category: string; name: string; rowCount: number }) => [i.category, i.name, i.rowCount])).toEqual([
        ['WORK_SHIFT', 'S', 2],
        ['WORK_SHIFT', 'T', 1],
        ['STAFF', 'BS Phong', 2],
      ]);
      expect(mapping.items[0]).toMatchObject({ categoryLabel: 'Ký hiệu ca trong ô lịch', choice: null, remembered: false });
      expect(mapping.options.WORK_SHIFT.map((o: { name: string }) => o.name).sort()).toEqual([expect.stringMatching(/^Ca Chiều \(/), expect.stringMatching(/^Ca Sáng \(/)]);
      expect(mapping.options.STAFF.map((o: { name: string }) => o.name)).toContain(`Nguyễn Văn An (${codeAn})`);
      const reasons = (res.body.data.errorRows as { rowNumber: number; column?: string; value?: string; reason: string }[]).map((e) => [e.rowNumber, e.column, e.value, e.reason]);
      expect(reasons).toEqual(
        expect.arrayContaining([
          [3, expect.stringContaining('(ngày 5)'), 'S', expect.stringMatching(/^ô G3: ký hiệu "S" không khớp ca nào/)],
          [4, expect.stringContaining('A'), 'BS Phong', expect.stringContaining('chưa có trong danh mục')],
          [5, expect.stringContaining('B'), 'KHONG-CO', expect.stringContaining('không tồn tại, đã nghỉ việc hoặc không thuộc chi nhánh này')],
          [6, expect.any(String), '', expect.stringContaining('thiếu Mã nhân viên và Họ tên')],
        ]),
      );
    });

    it('chọn ca/nhân viên ở bước Ghép tên → thành ô hợp lệ; chọn "Bỏ các dòng này" → bỏ, không phải lỗi; id không có → vẫn chưa ghép', async () => {
      const buffer = await buildSchedule([
        { code: codeAn, days: { 5: 'S', 7: 'T' } },
        { name: 'BS Phong', days: { 5: 'Ca Sáng' } },
      ]);
      const mappings = { 'WORK_SHIFT|s': { action: 'MAP', code: morningId }, 'WORK_SHIFT|t': { action: 'SKIP' }, 'STAFF|bs phong': { action: 'MAP', code: binhId } };
      const res = await preview(buffer, { month: MONTH, mappings });
      expect(res.body.data.mapping.pendingCount).toBe(0);
      expect(res.body.data.errorRows).toEqual([]);
      expect((res.body.data.validRows as { employeeName: string; workDate: string; workShiftName: string }[]).map((r) => [r.employeeName, r.workDate, r.workShiftName])).toEqual([
        ['Nguyễn Văn An', '2026-09-05', 'Ca Sáng'],
        ['Trần Thị Bình', '2026-09-05', 'Ca Sáng'],
      ]);
      expect(res.body.data.mapping.items.find((i: { name: string }) => i.name === 'T').choice).toEqual({ action: 'SKIP' });

      const bogus = await preview(buffer, { month: MONTH, mappings: { ...mappings, 'WORK_SHIFT|s': { action: 'MAP', code: randomUUID() } } });
      expect(bogus.body.data.mapping.pendingCount).toBe(1);
    });

    it('ô lặp cùng nhân viên + ngày + ca → ô sau báo lỗi; thiếu tháng → 400', async () => {
      const buffer = await buildSchedule([
        { code: codeAn, days: { 9: 'Ca Sáng, Ca Sáng' } },
        { code: codeAn, days: { 9: 'Ca Sáng' } },
      ]);
      const res = await preview(buffer);
      expect(res.body.data.validRows).toHaveLength(1);
      expect(res.body.data.errorRows.map((e: { reason: string }) => e.reason)).toEqual([expect.stringContaining('trùng ô'), expect.stringContaining('trùng ô')]);
      expect((await preview(buffer, {})).status).toBe(400);
    });

    it('nhập lại NGUYÊN file mẫu: dòng ví dụ tự bỏ qua; file mẫu có sheet Danh mục ca và đoán đúng tháng', async () => {
      const res = await http()
        .get(`${BASE}/import-template`)
        .query({ month: '2026-12' })
        .set(authed(adminToken))
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(res.status).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as unknown as ExcelJS.Buffer);
      expect(wb.worksheets.map((w) => w.name)).toEqual(['Lịch làm việc', 'Danh mục ca', 'Hướng dẫn']);
      const shiftNames: string[] = [];
      wb.getWorksheet('Danh mục ca')!.eachRow((row) => shiftNames.push(String(row.getCell(2).value)));
      expect(shiftNames).toEqual(expect.arrayContaining(['Tên ca', 'Ca Sáng', 'Ca Chiều']));

      const inspected = await send('import/inspect', res.body as Buffer, { defaultMonth: '2026-08' });
      expect(inspected.body.data).toMatchObject({ sheet: 'Lịch làm việc', hints: { month: '2026-12' } });
      const previewed = await preview(res.body as Buffer, { month: '2026-12' });
      expect(previewed.body.data).toMatchObject({ validRows: [], errorRows: [], suspectGroups: [], exampleRowCount: 1 });
      expect(previewed.body.data.mapping.pendingCount).toBe(0);
    });
  });

  describe('ngày nhân viên đã có ca: giữ / thay / cộng thêm', () => {
    it('trùng ca y hệt → nhóm chỉ có "Giữ"; khác ca → 3 lựa chọn, mặc định giữ lịch đang có; ngày chưa có ca vẫn là ô hợp lệ', async () => {
      await seedAssignment(anId, afternoonId, '2026-09-10');
      await seedAssignment(binhId, morningId, '2026-09-10');
      const buffer = await buildSchedule([
        { code: codeAn, days: { 10: 'Ca Sáng', 11: 'Ca Sáng' } },
        { code: codeBinh, days: { 10: 'Ca Sáng' } },
      ]);
      const res = await preview(buffer);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.validRows.map((r: { employeeName: string; workDate: string }) => [r.employeeName, r.workDate])).toEqual([['Nguyễn Văn An', '2026-09-11']]);
      const groups = res.body.data.suspectGroups as { key: string; title: string; defaultOptionId: string; items: { label: string; title: string; existing: boolean }[]; options: { id: string; createRows: number[] }[] }[];
      expect(groups).toHaveLength(2);
      const anGroup = groups.find((g) => g.key === `${anId}|2026-09-10`)!;
      expect(anGroup.title).toBe('Nhân viên Nguyễn Văn An · ngày 10/09 đã có ca');
      expect(anGroup.defaultOptionId).toBe('keep');
      expect(anGroup.options.map((o) => o.id)).toEqual(['keep', 'replace', 'add']);
      expect(anGroup.options.map((o) => o.createRows.length)).toEqual([0, 1, 1]);
      expect(anGroup.items.map((i) => [i.existing, i.title])).toEqual([[true, 'Ca Chiều'], [false, 'Ca Sáng']]);
      const sameGroup = groups.find((g) => g.key === `${binhId}|2026-09-10`)!;
      expect(sameGroup.options.map((o) => o.id)).toEqual(['keep']);
    });

    it('commit mặc định (giữ): ô hợp lệ được ghi, ngày trùng không đổi', async () => {
      const buffer = await buildSchedule([{ code: codeAn, days: { 10: 'Ca Sáng', 11: 'Ca Sáng' } }]);
      const res = await commit(buffer);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual({ createdCount: 1, replacedCount: 0, keptCount: 1, errorCount: 0 });
      expect((await activeAssignments(anId, '2026-09-10')).map((a) => a.workShift.name)).toEqual(['Ca Chiều']);
      expect((await activeAssignments(anId, '2026-09-11')).map((a) => a.workShift.name)).toEqual(['Ca Sáng']);
    });

    it('thay bằng ca trong file: ca cũ bị xoá mềm kèm lý do + nhật ký, ca mới được tạo; thao tác lặp lại không nhân đôi', async () => {
      const buffer = await buildSchedule([{ code: codeAn, days: { 10: 'Ca Sáng' } }]);
      const decisions = { [`${anId}|2026-09-10`]: 'replace' };
      const preview1 = await preview(buffer, { month: MONTH, decisions });
      expect(preview1.body.data.suspectGroups).toHaveLength(1);
      const res = await commit(buffer, { month: MONTH, decisions });
      expect(res.body.data).toEqual({ createdCount: 1, replacedCount: 1, keptCount: 0, errorCount: 0 });
      expect((await activeAssignments(anId, '2026-09-10')).map((a) => a.workShift.name)).toEqual(['Ca Sáng']);
      const deleted = await privileged.workShiftAssignment.findMany({ where: { tenantId: fixture.tenantA.id, userId: anId, workDate: new Date('2026-09-10'), deletedAt: { not: null } } });
      expect(deleted.map((d) => d.deletedReason)).toEqual(['Nhập Excel: thay bằng lịch trong file']);
      const audits = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: { in: ['work_shift_assignment.imported', 'work_shift_assignment.deleted'] }, entityType: 'work_shift_assignment' } });
      expect(audits.some((a) => a.action === 'work_shift_assignment.imported' && (a.afterJson as { replacedCount?: number }).replacedCount === 1)).toBe(true);
      expect(audits.some((a) => a.action === 'work_shift_assignment.deleted' && a.entityId === deleted[0]!.id)).toBe(true);

      // Chạy lại cùng file: lịch giờ GIỐNG hệt → chỉ còn lựa chọn "giữ", không tạo thêm.
      const again = await commit(buffer, { month: MONTH, decisions });
      expect(again.body.data).toEqual({ createdCount: 0, replacedCount: 0, keptCount: 1, errorCount: 0 });
      expect(await activeAssignments(anId, '2026-09-10')).toHaveLength(1);
    });

    it('cộng thêm: giữ ca đang có và thêm ca trong file (làm cả hai ca)', async () => {
      await seedAssignment(binhId, morningId, '2026-09-12');
      const buffer = await buildSchedule([{ code: codeBinh, days: { 12: 'Ca Chiều' } }]);
      const res = await commit(buffer, { month: MONTH, decisions: { [`${binhId}|2026-09-12`]: 'add' } });
      expect(res.body.data).toEqual({ createdCount: 1, replacedCount: 0, keptCount: 0, errorCount: 0 });
      expect((await activeAssignments(binhId, '2026-09-12')).map((a) => a.workShift.name).sort()).toEqual(['Ca Chiều', 'Ca Sáng']);
    });

    it('lựa chọn lạ/khoá không tồn tại → coi như giữ lịch đang có (không ghi đè ngầm)', async () => {
      await seedAssignment(anId, afternoonId, '2026-09-13');
      const buffer = await buildSchedule([{ code: codeAn, days: { 13: 'Ca Sáng' } }]);
      const res = await commit(buffer, { month: MONTH, decisions: { [`${anId}|2026-09-13`]: 'xoa-het', 'khoa-la': 'replace' } });
      expect(res.body.data).toEqual({ createdCount: 0, replacedCount: 0, keptCount: 1, errorCount: 0 });
      expect((await activeAssignments(anId, '2026-09-13')).map((a) => a.workShift.name)).toEqual(['Ca Chiều']);
    });
  });

  describe('xác nhận (commit): nhớ ghép tên, quyền, cô lập công ty', () => {
    it('còn tên chưa ghép → 400; ghép xong thì ghi và NHỚ lựa chọn cho tháng sau (ca + nhân viên), "Bỏ dòng" không được nhớ', async () => {
      const buffer = await buildSchedule([
        { code: codeAn, days: { 20: 'SANG', 21: 'OFF' } },
        { name: 'Chị Bình', days: { 20: 'SANG' } },
      ]);
      expect((await commit(buffer)).status).toBe(400);
      const mappings = { 'WORK_SHIFT|sang': { action: 'MAP', code: morningId }, 'WORK_SHIFT|off': { action: 'SKIP' }, 'STAFF|chi binh': { action: 'MAP', code: binhId } };
      const res = await commit(buffer, { month: MONTH, mappings });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual({ createdCount: 2, replacedCount: 0, keptCount: 0, errorCount: 0 });
      expect((await activeAssignments(anId, '2026-09-20')).map((a) => a.workShift.name)).toEqual(['Ca Sáng']);
      expect((await activeAssignments(binhId, '2026-09-20')).map((a) => a.workShift.name)).toEqual(['Ca Sáng']);

      const aliases = await privileged.importAlias.findMany({ where: { tenantId: { in: [fixture.tenantA.id, fixture.tenantB.id] }, domain: { in: ['work_shift_symbol', 'work_staff_name'] }, deletedAt: null } });
      expect(aliases.map((a) => [a.tenantId, a.domain, a.aliasKey, a.targetRef]).sort()).toEqual(
        [
          [fixture.tenantA.id, 'work_shift_symbol', 'WORK_SHIFT|sang', morningId],
          [fixture.tenantA.id, 'work_staff_name', 'STAFF|chi binh', binhId],
        ].sort(),
      );

      // Tháng sau: ký hiệu và tên đã nhớ tự ghép; "OFF" chưa được nhớ nên vẫn hỏi.
      const next = await buildSchedule([{ name: 'Chị Bình', days: { 3: 'SANG', 4: 'OFF' } }]);
      const again = await preview(next, { month: '2026-10' });
      expect(again.body.data.mapping.items.map((i: { name: string; remembered: boolean; choice: unknown }) => [i.name, i.remembered, i.choice])).toEqual([
        ['OFF', false, null],
        ['SANG', true, { action: 'MAP', code: morningId }],
        ['Chị Bình', true, { action: 'MAP', code: binhId }],
      ]);
      expect(again.body.data.mapping.pendingCount).toBe(1);
    });

    it('bác sĩ (không phải global) → 403; không token → 401', async () => {
      const buffer = await buildSchedule([{ code: codeAn, days: { 1: 'Ca Sáng' } }]);
      expect((await preview(buffer, { month: MONTH }, doctorToken)).status).toBe(403);
      expect((await commit(buffer, { month: MONTH }, doctorToken)).status).toBe(403);
      expect((await http().post(`${BASE}/import/commit`).attach('file', buffer, 'x.xlsx')).status).toBe(401);
    });

    it('cô lập công ty: công ty B không thấy nhân viên/ca của A, không ghép được id của A, không dùng được lựa chọn đã nhớ của A', async () => {
      const buffer = await buildSchedule([{ code: codeAn, days: { 5: 'Ca Sáng' } }, { name: 'Chị Bình', days: { 5: 'SANG' } }]);
      const asB = await preview(buffer, { month: MONTH }, tenantBAdminToken);
      expect(asB.status).toBe(200);
      expect(asB.body.data.validRows).toEqual([]);
      expect(asB.body.data.errorRows.map((e: { reason: string }) => e.reason)).toEqual(expect.arrayContaining([expect.stringContaining('không tồn tại, đã nghỉ việc hoặc không thuộc chi nhánh này')]));
      expect(asB.body.data.mapping.items.every((i: { remembered: boolean }) => !i.remembered)).toBe(true);
      expect(asB.body.data.mapping.options.WORK_SHIFT ?? []).toEqual([]);
      expect((asB.body.data.mapping.options.STAFF ?? []).map((o: { code: string }) => o.code)).not.toContain(binhId);

      const tryMap = await preview(buffer, { month: MONTH, mappings: { 'WORK_SHIFT|sang': { action: 'MAP', code: morningId }, 'STAFF|chi binh': { action: 'MAP', code: binhId } } }, tenantBAdminToken);
      expect(tryMap.body.data.validRows).toEqual([]);
      expect((await commit(buffer, { month: MONTH, mappings: { 'WORK_SHIFT|sang': { action: 'MAP', code: morningId }, 'STAFF|chi binh': { action: 'MAP', code: binhId } } }, tenantBAdminToken)).status).toBe(400);
      expect(await privileged.workShiftAssignment.count({ where: { tenantId: fixture.tenantB.id } })).toBe(0);
    });
  });
});
