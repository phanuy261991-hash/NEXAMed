import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
 * HTTP e2e "Nhập Excel Bệnh nhân" (docs/DECISIONS.md #308) — file Excel dựng THẬT bằng exceljs, đi qua API như người dùng. Trọng tâm: mọi lỗi dòng nêu rõ sheet + dòng + CỘT + GIÁ TRỊ + cách sửa; nghi trùng
 * (đã có hồ sơ / trùng trong file) do người nhập chọn, KHÔNG tự xoá hay gộp; CCCD đã thuộc hồ sơ khác thì không thể tạo thêm; cô lập công ty; nhật ký không chứa họ tên/CCCD/số điện thoại.
 */
describe('HTTP e2e — /api/v1/patients/import-template|import', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  /** Gắn vào mọi TÊN do test tạo → dọn được danh mục dùng chung sau cùng. */
  const tag = randomUUID().slice(0, 8);
  let seq = 0;
  /** CCCD 12 số duy nhất trong cả lần chạy (mỗi công ty có ràng buộc duy nhất riêng). */
  const nid = () => `079${String(++seq).padStart(9, '0')}`;

  let adminToken: string;
  let readOnlyToken: string;
  let tenantBAdminToken: string;

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function loginNewUser(tenantId: string, roleId: string) {
    const username = `e2e-ptimp-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: 'User import', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }

  async function createUserWithRole(tenantId: string, roleName: string) {
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    return loginNewUser(tenantId, role.id);
  }

  /** Vai trò tuỳ biến CHỈ có `patient.read` (không `patient.create`). */
  async function createReadOnlyUser(tenantId: string) {
    const role = await privileged.role.create({ data: { tenantId, name: `read-only-${tag}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const permission = await privileged.permission.findFirstOrThrow({ where: { module: 'patient', action: 'read' } });
    await privileged.rolePermission.create({ data: { tenantId, roleId: role.id, permissionId: permission.id, dataScope: 'global', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    return loginNewUser(tenantId, role.id);
  }

  async function download(path: string, token: string) {
    return request(app.getHttpServer())
      .get(path)
      .set(authed(token))
      .buffer(true)
      .parse((res, callback) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => callback(null, Buffer.concat(chunks)));
      });
  }

  type CellValue = string | number | Date | null;
  const HEAD = ['Họ và tên', 'Ngày sinh', 'Giới tính', 'Số điện thoại', 'CCCD/CMND', 'Mã hồ sơ cũ', 'Địa chỉ', 'Dân tộc'];

  /** Dựng file xlsx: `rows` theo đúng thứ tự `head`; `prefixRows` là dòng ghi chú phía trên tiêu đề. */
  async function xlsx(rows: CellValue[][], opts: { head?: string[]; sheet?: string; prefixRows?: CellValue[][]; extraSheets?: string[] } = {}): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet(opts.sheet ?? 'Bệnh nhân');
    for (const p of opts.prefixRows ?? []) sheet.addRow(p);
    sheet.addRow(opts.head ?? HEAD);
    for (const r of rows) sheet.addRow(r);
    for (const extra of opts.extraSheets ?? []) wb.addWorksheet(extra).addRow(['x']);
    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** Một dòng bệnh nhân hợp lệ (người lớn có CCCD). Ghi đè từng ô theo chỉ số cột của `HEAD`. */
  const adult = (name: string, over: Partial<Record<keyof typeof COL, CellValue>> = {}): CellValue[] => {
    const base: Record<keyof typeof COL, CellValue> = { name, dob: '12/03/1985', gender: 'Nam', phone: '0912 345 678', nid: nid(), legacy: null, address: null, ethnicity: null };
    const merged = { ...base, ...over };
    return (Object.keys(COL) as (keyof typeof COL)[]).map((k) => merged[k]);
  };
  const child = (name: string, over: Partial<Record<keyof typeof COL, CellValue>> = {}): CellValue[] => adult(name, { dob: '20/11/2018', nid: null, ...over });
  const COL = { name: 0, dob: 1, gender: 2, phone: 3, nid: 4, legacy: 5, address: 6, ethnicity: 7 } as const;

  async function upload(
    path: 'inspect' | 'preview' | 'commit',
    token: string,
    file: Buffer | null,
    opts: { sheet?: string; mappings?: 'create-all' | string | null; decisions?: Record<string, string> } = {},
  ) {
    const send = (to: string, mappings: string | null) => {
      const req = request(app.getHttpServer()).post(`/api/v1/patients/import/${to}`).set(authed(token));
      if (opts.sheet) req.field('sheet', opts.sheet);
      if (mappings) req.field('mappings', mappings);
      if (opts.decisions) req.field('decisions', JSON.stringify(opts.decisions));
      return file ? req.attach('file', file, { filename: 'benh-nhan.xlsx' }) : req;
    };
    const mappings = opts.mappings === undefined ? 'create-all' : opts.mappings;
    if (mappings !== 'create-all' || path === 'inspect' || !file) return send(path, mappings === 'create-all' ? null : mappings);
    // Mô phỏng người dùng chọn "Tạo mới" cho MỌI tên chưa khớp ở bước Ghép tên.
    const probe = await send('preview', null);
    const items: { key: string }[] = probe.status === 200 ? (probe.body.data.mapping?.items ?? []) : [];
    return send(path, items.length > 0 ? JSON.stringify(Object.fromEntries(items.map((i) => [i.key, { action: 'CREATE' }]))) : null);
  }

  const countPatients = (tenantId: string) => privileged.patient.count({ where: { tenantId } });

  async function createPatientViaApi(token: string, body: Record<string, unknown>) {
    const res = await request(app.getHttpServer()).post('/api/v1/patients').set(authed(token)).send(body);
    expect(res.status).toBe(200);
    return res.body.data as { id: string; patientCode: string };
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

    fixture = await createTwoTenantFixture(privileged, 'Patient import e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    adminToken = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    readOnlyToken = await createReadOnlyUser(fixture.tenantA.id);
    tenantBAdminToken = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.referenceCatalog.deleteMany({ where: { name: { contains: tag } } });
    await privileged.$disconnect();
    await app.close();
  });

  describe('file mẫu', () => {
    it('tải file mẫu → sheet nhập + Hướng dẫn + Danh mục hiện có, 3 dòng ví dụ tên VD-', async () => {
      const res = await download('/api/v1/patients/import-template', adminToken);
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('mau-nhap-benh-nhan.xlsx');
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as unknown as ExcelJS.Buffer);
      expect(wb.worksheets.map((s) => s.name)).toEqual(['Bệnh nhân', 'Hướng dẫn', 'Danh mục hiện có']);
      const sheet = wb.getWorksheet('Bệnh nhân')!;
      expect(String(sheet.getCell(1, 1).value)).toBe('Họ và tên *');
      expect(String(sheet.getCell(1, 5).value)).toBe('CCCD/CMND');
      const names: string[] = [];
      sheet.eachRow((row, n) => {
        if (n > 1) names.push(String(row.getCell(1).value));
      });
      expect(names).toHaveLength(3);
      expect(names.every((n) => n.startsWith('VD-'))).toBe(true);
    });

    it('nhập lại NGUYÊN file mẫu → mọi dòng ví dụ bị bỏ qua, không lỗi, không ghi gì', async () => {
      const before = await countPatients(fixture.tenantA.id);
      const template = await download('/api/v1/patients/import-template', adminToken);
      const res = await upload('preview', adminToken, template.body as Buffer);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ validRows: [], suspectGroups: [], errorRows: [], exampleRowCount: 3 });
      expect(await countPatients(fixture.tenantA.id)).toBe(before);
    });

    it('bỏ tiền tố VD- khỏi file mẫu → 3 hồ sơ mẫu ĐỀU hợp lệ (mẫu luôn nhập lại được)', async () => {
      const template = await download('/api/v1/patients/import-template', adminToken);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(template.body as unknown as ExcelJS.Buffer);
      const sheet = wb.getWorksheet('Bệnh nhân')!;
      sheet.eachRow((row, n) => {
        if (n > 1) row.getCell(1).value = String(row.getCell(1).value).replace('VD-', `Mẫu ${tag} `);
      });
      const res = await upload('preview', adminToken, Buffer.from(await wb.xlsx.writeBuffer()));
      expect(res.status).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows).toHaveLength(3);
    });
  });

  describe('nhận diện cột (bước 1)', () => {
    it('tên cột gọi khác (Phái, Điện thoại, Nơi ở, Mã BN, Họ và tên KH) và dòng ghi chú phía trên vẫn nhận; cột lạ → bỏ qua', async () => {
      const file = await xlsx([[`Lê ${tag}`, '05/07/1992', 'Nữ', '0988111222', nid(), 'BN-1', '45 Trần Hưng Đạo', 'Ghi chú']], {
        head: ['Họ và tên KH', 'Ngày sinh', 'Phái', 'Điện thoại', 'CCCD', 'Mã BN', 'Nơi ở', 'Ghi chú nội bộ'],
        prefixRows: [['SỔ BỆNH NHÂN 2025'], ['In ngày 01/01/2026']],
      });
      const res = await upload('inspect', adminToken, file);
      expect(res.status).toBe(200);
      const byHeader = Object.fromEntries((res.body.data.columns as { header: string; target: string | null }[]).map((c) => [c.header, c.target]));
      expect(byHeader).toMatchObject({
        'Họ và tên KH': 'Họ và tên',
        Phái: 'Giới tính',
        'Điện thoại': 'Số điện thoại',
        CCCD: 'CCCD/CMND',
        'Mã BN': 'Mã hồ sơ cũ',
        'Nơi ở': 'Địa chỉ',
        'Ghi chú nội bộ': null,
      });
      expect(res.body.data.missing).toEqual([]);
    });

    it('thiếu cột bắt buộc → nêu đúng tên cột; sheet không dùng được ghi lý do', async () => {
      const file = await xlsx([], { head: ['Họ và tên', 'Ngày sinh', 'Giới tính'], extraSheets: ['Ghi chú'] });
      const res = await upload('inspect', adminToken, file);
      expect(res.status).toBe(200);
      expect(res.body.data.missing).toEqual(['Số điện thoại']);
      const note = (res.body.data.sheets as { name: string; usable: boolean; note?: string }[]).find((s) => s.name === 'Ghi chú');
      expect(note).toMatchObject({ usable: false });
      expect(note!.note).toContain('không nhập được');
    });
  });

  describe('xem trước — báo lỗi để người dùng sửa file', () => {
    it('MỖI lỗi dòng nêu rõ sheet + dòng + họ tên + CỘT + GIÁ TRỊ + cách sửa; dòng lỗi không vào nhóm hợp lệ; KHÔNG ghi gì', async () => {
      const before = await countPatients(fixture.tenantA.id);
      const file = await xlsx([
        adult(`Hợp lệ ${tag}`),
        adult(`Ngày ma ${tag}`, { dob: '31/02/1990' }),
        adult(`SĐT ngắn ${tag}`, { phone: '0912 34' }),
        adult(`Giới lạ ${tag}`, { gender: 'Không rõ' }),
        adult('', { name: null }),
        adult(`CCCD sai ${tag}`, { nid: '0790851234' }),
        adult(`Tương lai ${tag}`, { dob: '12/05/2031' }),
        adult(`Thiếu CCCD ${tag}`, { nid: null }),
        adult(`Năm sinh ${tag}`, { dob: '1985' }),
      ]);
      const res = await upload('preview', adminToken, file);
      expect(res.status).toBe(200);
      const d = res.body.data;
      expect(d.validRows.map((r: { fullName: string }) => r.fullName)).toEqual([`Hợp lệ ${tag}`]);
      const errors = d.errorRows as { sheet: string; rowNumber: number; name: string; column: string; value: string; reason: string }[];
      const by = (row: number) => errors.find((e) => e.rowNumber === row)!;
      expect(by(3)).toMatchObject({ sheet: 'Bệnh nhân', column: 'Ngày sinh', value: '31/02/1990' });
      expect(by(3).reason).toContain('dd/mm/yyyy');
      expect(by(4)).toMatchObject({ column: 'Số điện thoại', value: '0912 34' });
      expect(by(5)).toMatchObject({ column: 'Giới tính', value: 'Không rõ' });
      expect(by(5).reason).toContain('Nam, Nữ hoặc Khác');
      expect(by(6)).toMatchObject({ column: 'Họ và tên', value: '', name: '(trống)' });
      expect(by(7)).toMatchObject({ column: 'CCCD/CMND', value: '0790851234' });
      expect(by(7).reason).toContain('12 chữ số');
      expect(by(8)).toMatchObject({ column: 'Ngày sinh', value: '12/05/2031' });
      expect(by(8).reason).toContain('tương lai');
      // Người lớn không có CCCD: dùng ĐÚNG luật của form thêm hồ sơ tay.
      expect(by(9)).toMatchObject({ column: 'CCCD/CMND' });
      expect(by(9).reason).toContain('18 tuổi');
      expect(by(10)).toMatchObject({ column: 'Ngày sinh', value: '1985' });
      expect(await countPatients(fixture.tenantA.id)).toBe(before);
    });

    it('ngày sinh đọc được từ ô ngày thật của Excel, chuỗi d/m/yyyy và số thứ tự ngày; số điện thoại kiểu số mất số 0 đầu được thêm lại', async () => {
      const file = await xlsx([
        adult(`Ô ngày ${tag}`, { dob: new Date(Date.UTC(1985, 2, 12)), phone: 912345678 }),
        adult(`Chuỗi ngắn ${tag}`, { dob: '2/3/1985', phone: '+84 912 345 679' }),
        adult(`Số ngày ${tag}`, { dob: 31118 }),
      ]);
      const res = await upload('preview', adminToken, file);
      expect(res.status).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      const rows = res.body.data.validRows as { fullName: string; dob: string; phone: string }[];
      expect(rows.find((r) => r.fullName.startsWith('Ô ngày'))).toMatchObject({ dob: '1985-03-12', phone: '0912345678' });
      expect(rows.find((r) => r.fullName.startsWith('Chuỗi ngắn'))).toMatchObject({ dob: '1985-03-02', phone: '0912345679' });
      expect(rows.find((r) => r.fullName.startsWith('Số ngày'))).toMatchObject({ dob: '1985-03-12' });
    });

    it('lỗi mức FILE báo 400 tiếng Việt: không phải xlsx / thiếu file / quá 2.000 bệnh nhân', async () => {
      const notXlsx = await request(app.getHttpServer()).post('/api/v1/patients/import/preview').set(authed(adminToken)).attach('file', Buffer.from('khong phai excel'), { filename: 'a.xlsx' });
      expect(notXlsx.status).toBe(400);
      expect(JSON.stringify(notXlsx.body)).toContain('.xlsx');
      const missing = await request(app.getHttpServer()).post('/api/v1/patients/import/preview').set(authed(adminToken));
      expect(missing.status).toBe(400);
      const many = await xlsx(Array.from({ length: 2001 }, (_, i) => child(`Em bé ${tag} ${i}`)));
      const tooMany = await upload('preview', adminToken, many);
      expect(tooMany.status).toBe(400);
      expect(JSON.stringify(tooMany.body)).toContain('2.000');
    });
  });

  describe('ghi (commit)', () => {
    it('ghi các hồ sơ hợp lệ: mã mới do hệ thống cấp, mã cũ lưu ở legacy_code, CCCD được mã hoá, địa chỉ lưu đúng; dòng lỗi không nhập; bảng đối chiếu mã', async () => {
      const bad = adult(`Lỗi ${tag}`, { phone: 'abc' });
      const file = await xlsx([
        adult(`Nguyễn Văn ${tag} A`, { legacy: `BN-${tag}-1`, address: '12 Lê Lợi' }),
        child(`Trần Bảo ${tag} B`, { legacy: `BN-${tag}-2` }),
        bad,
      ]);
      const before = await countPatients(fixture.tenantA.id);
      const res = await upload('commit', adminToken, file);
      expect(res.status).toBe(200);
      const d = res.body.data;
      expect(d).toMatchObject({ createdCount: 2, duplicateCount: 0, skippedByChoiceCount: 0, errorCount: 1 });
      expect(d.codeMap).toHaveLength(2);
      expect(d.firstPatientCode).toBe(d.codeMap[0].patientCode);
      expect(d.lastPatientCode).toBe(d.codeMap[1].patientCode);
      expect(await countPatients(fixture.tenantA.id)).toBe(before + 2);

      const a = await privileged.patient.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, legacyCode: `BN-${tag}-1` } });
      expect(a).toMatchObject({ fullName: `Nguyễn Văn ${tag} A`, gender: 'male', phone: '0912345678' });
      expect(a.patientCode).toBe(d.codeMap[0].patientCode);
      expect(a.patientCode).not.toBe(a.legacyCode);
      expect(a.nationalIdEnc).not.toBeNull();
      expect(a.nationalIdHash).not.toBeNull();
      expect(a.dob.toISOString().slice(0, 10)).toBe('1985-03-12');
      expect(a.addressJson).toEqual({ street: '12 Lê Lợi' });
      const b = await privileged.patient.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, legacyCode: `BN-${tag}-2` } });
      expect(b.nationalIdEnc).toBeNull();
    });

    it('nhật ký: 1 dòng patient.imported (chỉ số liệu, KHÔNG họ tên/CCCD/số điện thoại) + patient.created cho từng hồ sơ', async () => {
      const name = `Nhật ký ${tag}`;
      const phone = '0933 777 888';
      const idNo = nid();
      const res = await upload('commit', adminToken, await xlsx([adult(name, { phone, nid: idNo })]));
      expect(res.status).toBe(200);
      const imported = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'patient.imported' }, orderBy: { occurredAt: 'desc' }, take: 1 });
      expect(imported).toHaveLength(1);
      const text = JSON.stringify(imported[0]);
      expect(text).toContain('createdCount');
      expect(text).not.toContain(name);
      expect(text).not.toContain('0933');
      expect(text).not.toContain(idNo);
      const patient = await privileged.patient.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, fullName: name } });
      expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'patient.created', entityId: patient.id } })).toBe(1);
    });

    it('Mã hồ sơ cũ tìm kiếm được ở danh sách và hiện trong chi tiết hồ sơ', async () => {
      const legacy = `LG${tag}`;
      const res = await upload('commit', adminToken, await xlsx([child(`Tra mã cũ ${tag}`, { legacy })]));
      expect(res.status).toBe(200);
      const list = await request(app.getHttpServer()).get(`/api/v1/patients?q=${encodeURIComponent(legacy.toLowerCase())}`).set(authed(adminToken));
      expect(list.status).toBe(200);
      expect(list.body.data.items).toHaveLength(1);
      const detail = await request(app.getHttpServer()).get(`/api/v1/patients/${list.body.data.items[0].id}`).set(authed(adminToken));
      expect(detail.body.data.legacyCode).toBe(legacy);
    });

    it('gõ % vào ô tìm không khớp mọi hồ sơ (ký tự đại diện được thoát)', async () => {
      const list = await request(app.getHttpServer()).get('/api/v1/patients?q=%25').set(authed(adminToken));
      expect(list.status).toBe(200);
      for (const p of list.body.data.items as { fullName: string; patientCode: string; phone: string }[]) {
        expect(`${p.fullName}${p.patientCode}${p.phone}`.toLowerCase()).toContain('%');
      }
    });
  });

  describe('nghi trùng — người nhập chọn, hệ thống không tự xoá hay gộp', () => {
    it('đã có hồ sơ cùng họ tên + ngày sinh: nhóm EXISTING, mặc định BỎ QUA; chọn "create" thì tạo thêm', async () => {
      const name = `Trùng sẵn ${tag}`;
      const existing = await createPatientViaApi(adminToken, { fullName: name, dob: '1985-03-12', gender: 'male', phone: '0912345678', nationalId: nid() });
      const file = await xlsx([adult(name), adult(`Khác hẳn ${tag}`)]);

      const preview = await upload('preview', adminToken, file);
      expect(preview.status).toBe(200);
      const groups = preview.body.data.suspectGroups as { key: string; title: string; items: { label: string; existing: boolean }[]; options: { id: string }[]; defaultOptionId: string }[];
      expect(groups).toHaveLength(1);
      expect(groups[0]!.title).toContain('cùng họ tên, ngày sinh, số điện thoại');
      expect(groups[0]!.items.map((i) => i.label)).toEqual(['Dòng 2 trong file', `Hồ sơ có sẵn ${existing.patientCode}`]);
      expect(groups[0]!.options.map((o) => o.id)).toEqual(['skip', 'create']);
      expect(groups[0]!.defaultOptionId).toBe('skip');
      expect(preview.body.data.validRows.map((r: { fullName: string }) => r.fullName)).toEqual([`Khác hẳn ${tag}`]);

      const before = await countPatients(fixture.tenantA.id);
      const skipped = await upload('commit', adminToken, file);
      expect(skipped.body.data).toMatchObject({ createdCount: 1, duplicateCount: 1, skippedByChoiceCount: 0 });
      expect(await countPatients(fixture.tenantA.id)).toBe(before + 1);

      const created = await upload('commit', adminToken, file, { decisions: { [groups[0]!.key]: 'create' } });
      expect(created.status).toBe(200);
      // Lần này dòng "Khác hẳn" đã có hồ sơ (vừa nhập ở lượt trước) nên cũng thành nghi trùng → bỏ qua; chỉ dòng "Trùng sẵn" được tạo theo lựa chọn.
      expect(created.body.data.createdCount).toBe(1);
      expect(await privileged.patient.count({ where: { tenantId: fixture.tenantA.id, fullName: name } })).toBe(2);
    });

    it('cùng số CCCD với hồ sơ đã có: chỉ có phương án bỏ qua (không thể tạo hồ sơ thứ hai); chọn "create" → 400', async () => {
      const idNo = nid();
      await createPatientViaApi(adminToken, { fullName: `Chủ CCCD ${tag}`, dob: '1970-01-01', gender: 'female', phone: '0900000001', nationalId: idNo });
      const file = await xlsx([adult(`Tên khác ${tag}`, { nid: idNo, dob: '02/02/1990' })]);
      const preview = await upload('preview', adminToken, file);
      const group = preview.body.data.suspectGroups[0];
      expect(group.title).toContain('cùng số CCCD/CMND');
      expect(group.options.map((o: { id: string }) => o.id)).toEqual(['skip']);
      const bad = await upload('commit', adminToken, file, { decisions: { [group.key]: 'create' } });
      expect(bad.status).toBe(400);
      expect(JSON.stringify(bad.body)).toContain('không còn hợp lệ');
      const ok = await upload('commit', adminToken, file);
      expect(ok.body.data).toMatchObject({ createdCount: 0, duplicateCount: 1 });
    });

    it('cùng Mã hồ sơ cũ với hồ sơ đã nhập trước: nghi trùng, mặc định bỏ qua', async () => {
      const legacy = `DUP${tag}`;
      await upload('commit', adminToken, await xlsx([child(`Lần một ${tag}`, { legacy })]));
      const preview = await upload('preview', adminToken, await xlsx([child(`Lần hai ${tag}`, { legacy, dob: '01/01/2019' })]));
      expect(preview.body.data.suspectGroups).toHaveLength(1);
      expect(preview.body.data.suspectGroups[0].title).toContain('cùng Mã hồ sơ cũ');
    });

    it('hai dòng trong file giống nhau: nhóm IN_FILE, mặc định nhập cả hai; chọn "only:<dòng>" thì bỏ dòng kia và đếm vào "bỏ qua theo lựa chọn"', async () => {
      const name = `Song trùng ${tag}`;
      const file = await xlsx([child(name, { phone: '0988111222' }), child(name, { phone: '0988111223' }), child(`Đơn lẻ ${tag}`)]);
      const preview = await upload('preview', adminToken, file);
      const groups = preview.body.data.suspectGroups;
      expect(groups).toHaveLength(1);
      expect(groups[0].title).toBe('Hai dòng trong file giống nhau: cùng họ tên, ngày sinh');
      expect(groups[0].options.map((o: { id: string }) => o.id)).toEqual(['all', 'only:2', 'only:3']);
      expect(groups[0].defaultOptionId).toBe('all');
      expect(preview.body.data.validRows).toHaveLength(1);

      const before = await countPatients(fixture.tenantA.id);
      const only = await upload('commit', adminToken, file, { decisions: { [groups[0].key]: 'only:3' } });
      expect(only.body.data).toMatchObject({ createdCount: 2, skippedByChoiceCount: 1, duplicateCount: 0 });
      expect(await countPatients(fixture.tenantA.id)).toBe(before + 2);
      expect((await privileged.patient.findMany({ where: { tenantId: fixture.tenantA.id, fullName: name } })).map((p) => p.phone)).toEqual(['0988111223']);
    });

    it('hai dòng cùng CCCD trong file: dòng sau báo lỗi cột CCCD, không thành nhóm nghi trùng', async () => {
      const idNo = nid();
      const preview = await upload('preview', adminToken, await xlsx([adult(`Người một ${tag}`, { nid: idNo }), adult(`Người hai ${tag}`, { nid: idNo })]));
      expect(preview.body.data.validRows).toHaveLength(1);
      expect(preview.body.data.suspectGroups).toEqual([]);
      expect(preview.body.data.errorRows[0]).toMatchObject({ rowNumber: 3, column: 'CCCD/CMND', value: idNo });
      expect(preview.body.data.errorRows[0].reason).toContain('dòng 2');
    });

    it('khoá nhóm không còn trong file thì bỏ qua; JSON lựa chọn hỏng → 400 tiếng Việt', async () => {
      const file = await xlsx([child(`Một mình ${tag}`)]);
      const stale = await upload('preview', adminToken, file, { decisions: { 'file:999': 'all' } });
      expect(stale.status).toBe(200);
      const broken = await request(app.getHttpServer()).post('/api/v1/patients/import/preview').set(authed(adminToken)).field('decisions', '{hỏng').attach('file', file, { filename: 'a.xlsx' });
      expect(broken.status).toBe(400);
      expect(JSON.stringify(broken.body)).toContain('nghi trùng');
    });
  });

  describe('cô lập công ty', () => {
    it('hồ sơ trùng tên + ngày sinh + CCCD + mã cũ của công ty B KHÔNG làm nghi trùng ở công ty A (và ngược lại); không đọc/ghi chéo', async () => {
      const name = `Hai công ty ${tag}`;
      const idNo = nid();
      const legacy = `ISO${tag}`;
      await createPatientViaApi(tenantBAdminToken, { fullName: name, dob: '1985-03-12', gender: 'male', phone: '0912345678', nationalId: idNo });
      const bBefore = await countPatients(fixture.tenantB.id);

      const file = await xlsx([adult(name, { nid: idNo, legacy })]);
      const preview = await upload('preview', adminToken, file);
      expect(preview.body.data.suspectGroups).toEqual([]);
      expect(preview.body.data.validRows).toHaveLength(1);
      const commit = await upload('commit', adminToken, file);
      expect(commit.body.data.createdCount).toBe(1);
      // Công ty B không có thêm hồ sơ nào và không thấy hồ sơ của A.
      expect(await countPatients(fixture.tenantB.id)).toBe(bBefore);
      expect(await privileged.patient.count({ where: { tenantId: fixture.tenantB.id, legacyCode: legacy } })).toBe(0);
      const listB = await request(app.getHttpServer()).get(`/api/v1/patients?q=${legacy}`).set(authed(tenantBAdminToken));
      expect(listB.body.data.items).toEqual([]);

      // Bên B nhập lại đúng file đó: chỉ thấy hồ sơ của B là nghi trùng (cùng CCCD), không lộ mã hồ sơ của A.
      const previewB = await upload('preview', tenantBAdminToken, file);
      expect(previewB.body.data.suspectGroups).toHaveLength(1);
      const aPatient = await privileged.patient.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, legacyCode: legacy } });
      expect(JSON.stringify(previewB.body)).not.toContain(aPatient.id);
    });
  });

  describe('ghép tên danh mục (Dân tộc) và quyền', () => {
    it('tên dân tộc chưa có → bước Ghép tên; chọn "Tạo mới" thì tạo mục và gắn mã cho hồ sơ; lần sau tên đó khớp thẳng', async () => {
      const ethnic = `Dân tộc ${tag}`;
      const file = await xlsx([child(`Có dân tộc ${tag}`, { ethnicity: ethnic })]);
      const probe = await upload('preview', adminToken, file, { mappings: null });
      expect(probe.status).toBe(200);
      expect(probe.body.data.mapping.pendingCount).toBe(1);
      expect(probe.body.data.mapping.items[0]).toMatchObject({ categoryLabel: 'Dân tộc', name: ethnic });
      expect(probe.body.data.errorRows[0]).toMatchObject({ column: 'Dân tộc' });

      const created = await upload('commit', adminToken, file);
      expect(created.body.data.createdCount).toBe(1);
      expect(created.body.data.newCatalogItemCount).toBe(1);
      const entry = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category: 'ETHNICITY', name: ethnic } });
      const patient = await privileged.patient.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, fullName: `Có dân tộc ${tag}` } });
      expect(patient.ethnicity).toBe(entry.code);

      const again = await upload('preview', adminToken, await xlsx([child(`Dân tộc lần hai ${tag}`, { ethnicity: ethnic })]), { mappings: null });
      expect(again.body.data.mapping.pendingCount).toBe(0);
      expect(again.body.data.errorRows).toEqual([]);
    });

    it('vai trò chỉ đọc hồ sơ (không patient.create) → 403 ở file mẫu, inspect, preview, commit; không token → 401', async () => {
      const file = await xlsx([child(`Không quyền ${tag}`)]);
      expect((await download('/api/v1/patients/import-template', readOnlyToken)).status).toBe(403);
      for (const step of ['inspect', 'preview', 'commit'] as const) {
        expect((await upload(step, readOnlyToken, file, { mappings: null })).status).toBe(403);
      }
      expect((await request(app.getHttpServer()).post('/api/v1/patients/import/preview').attach('file', file, { filename: 'a.xlsx' })).status).toBe(401);
      expect(await privileged.patient.count({ where: { tenantId: fixture.tenantA.id, fullName: `Không quyền ${tag}` } })).toBe(0);
    });
  });

  describe('công tắc "Bắt buộc CCCD từ 18 tuổi" (#313) — form tay, Tiếp nhận và nhập Excel cùng một luật', () => {
    const settings = (token: string, enabled: boolean) => request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(token)).send({ adultNationalIdRequired: enabled });
    const status = (token?: string) => {
      const req = request(app.getHttpServer()).get('/api/v1/clinic-settings/adult-national-id-required');
      return token ? req.set(authed(token)) : req;
    };
    const manual = (token: string, name: string, extra: Record<string, unknown> = {}) =>
      request(app.getHttpServer()).post('/api/v1/patients').set(authed(token)).send({ fullName: name, dob: '1985-03-12', gender: 'male', phone: '0912345671', ...extra });

    it('mặc định BẬT: trạng thái đọc được bởi mọi người đã đăng nhập (kể cả vai trò chỉ đọc), 401 khi không token; thêm tay người lớn thiếu CCCD → 400; nhập Excel báo lỗi', async () => {
      expect((await status(readOnlyToken)).body.data).toEqual({ enabled: true });
      expect((await status()).status).toBe(401);
      const res = await manual(adminToken, `Tay BẬT ${tag}`);
      expect(res.status).toBe(400);
      const preview = await upload('preview', adminToken, await xlsx([adult(`Excel BẬT ${tag}`, { nid: null })]));
      expect(preview.body.data.validRows).toEqual([]);
      expect(preview.body.data.errorRows[0]).toMatchObject({ column: 'CCCD/CMND' });
    });

    it('TẮT: thêm tay và nhập Excel người từ 18 tuổi KHÔNG có CCCD đều được; CCCD có ghi mà sai vẫn báo lỗi; công ty B (còn BẬT) không bị ảnh hưởng; bật lại thì chặn lại', async () => {
      expect((await settings(adminToken, false)).status).toBe(200);
      try {
        expect((await status(readOnlyToken)).body.data).toEqual({ enabled: false });
        const ok = await manual(adminToken, `Tay TẮT ${tag}`);
        expect(ok.status, JSON.stringify(ok.body)).toBe(200);
        expect(ok.body.data.nationalId ?? null).toBeNull();
        expect((await manual(adminToken, `Tay sai ${tag}`, { nationalId: '123' })).status).toBe(400);

        const file = await xlsx([adult(`Excel TẮT ${tag}`, { nid: null, legacy: `BN-${tag}-T` }), adult(`Excel sai ${tag}`, { nid: '123' })]);
        const res = await upload('commit', adminToken, file);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.data).toMatchObject({ createdCount: 1, errorCount: 1 });
        const created = await privileged.patient.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, legacyCode: `BN-${tag}-T` } });
        expect(created.nationalIdEnc).toBeNull();
        expect(created.nationalIdHash).toBeNull();

        // Công ty B giữ mặc định BẬT.
        expect((await status(tenantBAdminToken)).body.data).toEqual({ enabled: true });
        expect((await manual(tenantBAdminToken, `Tay B ${tag}`)).status).toBe(400);
      } finally {
        expect((await settings(adminToken, true)).status).toBe(200);
      }
      expect((await manual(adminToken, `Tay lại BẬT ${tag}`)).status).toBe(400);
      expect((await status(adminToken)).body.data).toEqual({ enabled: true });
    });

    it('chỉ người có quyền cấu hình đổi được công tắc: vai trò chỉ đọc → 403', async () => {
      expect((await settings(readOnlyToken, false)).status).toBe(403);
      expect((await status(readOnlyToken)).body.data).toEqual({ enabled: true });
    });
  });
});
