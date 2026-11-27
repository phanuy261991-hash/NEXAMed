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
import type { ImportRecord } from '../../common/excel-import/excel-import';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { buildServiceExportWorkbook } from './technical-service-import.workbook';

/**
 * HTTP e2e "Nhập/Xuất Excel Dịch vụ kỹ thuật" (docs/DECISIONS.md #276) — file Excel dựng THẬT bằng exceljs, đi qua API như người dùng. Trọng tâm: MỌI lỗi khi
 * tải file lên phải nói rõ sheet + dòng + TÊN CỘT + cách sửa (xem preview), lỗi mức file (sai mẫu/không phải xlsx/quá lớn/rỗng) báo 400 tiếng Việt, và commit
 * là "hoặc nhập đủ hoặc không nhập gì".
 */
describe('HTTP e2e — /api/v1/technical-services/import-template|export|import', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  /** Gắn vào mọi TÊN do test tạo → dọn được danh mục dùng chung sau cùng. */
  const tag = randomUUID().slice(0, 8);

  let clinicAdminToken: string;
  let doctorToken: string;
  let noManageToken: string;
  let tenantBAdminToken: string;
  let departmentName: string;
  let priceTypeCodeA: string;

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function loginNewUser(tenantId: string, roleId: string) {
    const username = `e2e-tsimp-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: 'User import', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }

  async function createUserWithRole(tenantId: string, roleName: string) {
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    return loginNewUser(tenantId, role.id);
  }

  /** Vai trò tuỳ biến CHỈ có `technical_service.create` + `.read` (không `reference_catalog.manage`). */
  async function createNoManageUser(tenantId: string) {
    const role = await privileged.role.create({ data: { tenantId, name: `no-manage-${tag}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    for (const action of ['create', 'read']) {
      const permission = await privileged.permission.findFirstOrThrow({ where: { module: 'technical_service', action } });
      await privileged.rolePermission.create({
        data: { tenantId, roleId: role.id, permissionId: permission.id, dataScope: 'global', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
      });
    }
    return loginNewUser(tenantId, role.id);
  }

  async function addPriceType(tenantId: string, name: string): Promise<string> {
    const code = `PT${tag}`.slice(0, 12);
    await privileged.referenceCatalog.create({
      data: { tenantId, category: 'PRICE_TYPE', code, name, isDefault: true, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return code;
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

  async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    return wb;
  }

  /** Dòng hợp lệ mẫu (xét nghiệm làm tại phòng khám, có giá) — ghi đè từng trường để tạo dòng lỗi. */
  const lab = (name: string, overrides: ImportRecord = {}): ImportRecord => ({
    kind: 'Xét nghiệm',
    name,
    category: `Huyết học-${tag}`,
    specimen: `Máu-${tag}`,
    inHouse: 'Có',
    turnaround: 60,
    resultType: 'Theo chỉ số',
    unit: `Lần-${tag}`,
    price: 80000,
    ...overrides,
  });
  const imaging = (name: string, overrides: ImportRecord = {}): ImportRecord => ({
    kind: 'Chẩn đoán hình ảnh',
    name,
    category: `Siêu âm-${tag}`,
    inHouse: 'Có',
    unit: `Lần-${tag}`,
    price: 150000,
    ...overrides,
  });
  const outside = (name: string, overrides: ImportRecord = {}): ImportRecord => ({ kind: 'Xét nghiệm', name, inHouse: 'Không', ...overrides });

  const xlsx = (rows: ImportRecord[]) => buildServiceExportWorkbook(rows);

  /** Gửi file tới `import/<path>`. Mặc định (`'create-all'`) mô phỏng người dùng chọn "Tạo mới" cho MỌI tên chưa khớp ở bước Ghép tên (#306 GĐ3); truyền JSON/`null` để tự quyết lựa chọn. */
  async function upload(path: 'inspect' | 'preview' | 'commit', token: string, file: Buffer | null, sheet?: string, mappings: 'create-all' | string | null = 'create-all') {
    const send = (to: string, m: string | null) => {
      const req = request(app.getHttpServer()).post(`/api/v1/technical-services/import/${to}`).set(authed(token));
      if (sheet) req.field('sheet', sheet);
      if (m) req.field('mappings', m);
      return file ? req.attach('file', file, { filename: 'dich-vu.xlsx' }) : req;
    };
    if (mappings !== 'create-all' || path === 'inspect' || !file) return send(path, mappings === 'create-all' ? null : mappings);
    const probe = await send('preview', null);
    const items: { key: string }[] = probe.status === 200 ? (probe.body.data.mapping?.items ?? []) : [];
    return send(path, items.length > 0 ? JSON.stringify(Object.fromEntries(items.map((i) => [i.key, { action: 'CREATE' }]))) : null);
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

    fixture = await createTwoTenantFixture(privileged, 'TechService import e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    clinicAdminToken = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    doctorToken = await createUserWithRole(fixture.tenantA.id, 'doctor');
    noManageToken = await createNoManageUser(fixture.tenantA.id);
    tenantBAdminToken = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');

    departmentName = `Khoa Xét nghiệm ${tag}`;
    await privileged.department.create({ data: { tenantId: fixture.tenantA.id, name: departmentName, isActive: true, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    priceTypeCodeA = await addPriceType(fixture.tenantA.id, `Thường-${tag}`);
    await addPriceType(fixture.tenantB.id, `Thường-${tag}`);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.referenceCatalog.deleteMany({ where: { name: { contains: tag } } });
    await privileged.$disconnect();
    await app.close();
  });

  describe('file mẫu', () => {
    it('clinic_admin tải file mẫu → sheet nhập + Hướng dẫn + Danh mục hiện có (có Khoa/Phòng), 3 dòng ví dụ tên VD-', async () => {
      const res = await download('/api/v1/technical-services/import-template', clinicAdminToken);
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('mau-nhap-dich-vu-ky-thuat.xlsx');
      const wb = await loadWorkbook(res.body as Buffer);
      expect(wb.worksheets.map((s) => s.name)).toEqual(['Dịch vụ kỹ thuật', 'Hướng dẫn', 'Danh mục hiện có']);
      const sheet = wb.getWorksheet('Dịch vụ kỹ thuật')!;
      expect(String(sheet.getCell(1, 1).value)).toBe('Loại *');
      expect(String(sheet.getCell(1, 9).value)).toBe('Thời gian trả kết quả (phút)');
      expect(String(sheet.getCell(1, 12).value)).toBe('Giá bán *(tại phòng khám)');
      const names: string[] = [];
      sheet.eachRow((row, n) => {
        if (n > 1) names.push(String(row.getCell(2).value));
      });
      expect(names).toHaveLength(3);
      expect(names.every((n) => n.startsWith('VD-'))).toBe(true);
      const catalog = wb.getWorksheet('Danh mục hiện có')!;
      expect(String(catalog.getCell(1, 4).value)).toContain('Khoa/Phòng');
      const deptNames: string[] = [];
      catalog.eachRow((row, n) => {
        if (n > 1) deptNames.push(String(row.getCell(4).value));
      });
      expect(deptNames).toContain(departmentName);
    });

    it('file mẫu tải về rồi nhập lại NGUYÊN VẸN → mọi dòng ví dụ bị bỏ qua, không lỗi, không nhập gì', async () => {
      const template = await download('/api/v1/technical-services/import-template', clinicAdminToken);
      const res = await upload('preview', clinicAdminToken, template.body as Buffer);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ validRows: [], duplicateRows: [], errorRows: [], newCatalogItems: [], exampleRowCount: 3 });
    });

    it('bỏ tiền tố VD- khỏi file mẫu → 3 dịch vụ mẫu ĐỀU hợp lệ (mẫu luôn nhập lại được)', async () => {
      const template = await download('/api/v1/technical-services/import-template', clinicAdminToken);
      const wb = await loadWorkbook(template.body as Buffer);
      const sheet = wb.getWorksheet('Dịch vụ kỹ thuật')!;
      for (let r = 2; r <= 4; r++) sheet.getCell(r, 2).value = String(sheet.getCell(r, 2).value).replace('VD-', `${tag}-`);
      const res = await upload('preview', clinicAdminToken, Buffer.from(await wb.xlsx.writeBuffer()));
      expect(res.status).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows).toHaveLength(3);
    });

    describe('inspect (bước 1: sheet + nhận diện cột)', () => {
      const twoSheets = async (serviceName = `INS-${tag}`) => {
        const wb = new ExcelJS.Workbook();
        const data = wb.addWorksheet('Dữ liệu');
        data.addRow(['Sổ dịch vụ năm 2026']);
        data.addRow(['Giá bán', 'Tên', 'Loại', 'Đơn vị tính', 'Ghi chú nội bộ']);
        data.addRow([80000, serviceName, 'Xét nghiệm', 'Lần', 'x']);
        wb.addWorksheet('Ghi chú').addRow(['Không phải dữ liệu']);
        return Buffer.from(await wb.xlsx.writeBuffer());
      };

      it('file mẫu: chọn được sheet, không liệt kê Hướng dẫn/Danh mục, mọi cột nhận diện, không thiếu cột', async () => {
        const template = (await download('/api/v1/technical-services/import-template', clinicAdminToken)).body as Buffer;
        const res = await upload('inspect', clinicAdminToken, template);
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        const d = res.body.data;
        expect(d.selectable).toBe(true);
        expect(d.sheets.map((x: { name: string }) => x.name)).toEqual(['Dịch vụ kỹ thuật']);
        expect(d.sheet).toBe('Dịch vụ kỹ thuật');
        expect(d.missing).toEqual([]);
        expect(d.columns).toEqual(expect.arrayContaining([{ header: 'Loại', target: 'Loại', required: true }, { header: 'Tên', target: 'Tên', required: true }]));
        expect(d.columns.every((c: { target: string | null }) => c.target !== null)).toBe(true);
      });

      it('file nhiều sheet, cột đảo thứ tự, có dòng ghi chú: liệt kê từng sheet kèm số dòng, sheet không dùng được có lý do, cột lạ báo "bỏ qua"', async () => {
        const res = await upload('inspect', clinicAdminToken, await twoSheets());
        const d = res.body.data;
        expect(d.sheets).toEqual([
          { name: 'Dữ liệu', rowCount: 1, usable: true },
          expect.objectContaining({ name: 'Ghi chú', rowCount: 0, usable: false, note: expect.stringContaining('Không thấy dòng tiêu đề') }),
        ]);
        expect(d.sheet).toBe('Dữ liệu');
        expect(d.columns).toEqual(expect.arrayContaining([{ header: 'Giá bán', target: 'Giá bán', required: false }, { header: 'Ghi chú nội bộ', target: null, required: false }]));
      });

      it('thiếu cột bắt buộc: sheet không dùng được, nêu đúng cột thiếu', async () => {
        const wb = new ExcelJS.Workbook();
        wb.addWorksheet('Dữ liệu').addRow(['Tên', 'Giá bán']);
        const res = await upload('inspect', clinicAdminToken, Buffer.from(await wb.xlsx.writeBuffer()));
        expect(res.body.data.missing).toEqual(['Loại']);
        expect(res.body.data.sheets[0]).toMatchObject({ usable: false, note: 'Thiếu cột bắt buộc: Loại.' });
      });

      it('xem trước đọc ĐÚNG sheet được chọn (tham số sheet) và báo số dòng thật trong file', async () => {
        const res = await upload('preview', clinicAdminToken, await twoSheets(), 'Dữ liệu');
        expect(res.status, JSON.stringify(res.body)).toBe(200);
        expect(res.body.data.validRows.map((r: { name: string; rowNumber: number }) => [r.name, r.rowNumber])).toEqual([[`INS-${tag}`, 3]]);
      });

      it('cách ly công ty: A nhập xong sheet đã chọn thì A thấy "đã có sẵn", B xem trước cùng file vẫn thấy dịch vụ MỚI và không thấy gì của A', async () => {
        // Tên riêng (không chứa `tag`) để không làm lệch các ca khác đếm dịch vụ theo `tag`.
        const isoName = `ISO-${randomUUID()}`;
        const file = await twoSheets(isoName);
        const committed = await upload('commit', clinicAdminToken, file, 'Dữ liệu');
        expect(committed.status, JSON.stringify(committed.body)).toBe(200);
        expect(committed.body.data.createdCount).toBe(1);

        const a = await upload('preview', clinicAdminToken, file, 'Dữ liệu');
        expect(a.body.data.duplicateRows).toHaveLength(1);
        const b = await upload('preview', tenantBAdminToken, file, 'Dữ liệu');
        expect(b.status, JSON.stringify(b.body)).toBe(200);
        expect(b.body.data.duplicateRows).toHaveLength(0);
        expect(b.body.data.validRows.map((r: { name: string }) => r.name)).toEqual([isoName]);
        expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantB.id, name: isoName } })).toBe(0);
      });

      it('lỗi từng dòng có cột + giá trị gốc ở ô lỗi', async () => {
        const res = await upload('preview', clinicAdminToken, await xlsx([lab(`BADK ${tag}`, { kind: 'Siêu âm' })]));
        expect(res.body.data.errorRows[0]).toMatchObject({ column: 'Loại', value: 'Siêu âm' });
      });

      it('không phải xlsx → 400 tiếng Việt; bác sĩ (không có quyền) → 403; không token → 401', async () => {
        expect((await upload('inspect', clinicAdminToken, Buffer.from('không phải excel'))).status).toBe(400);
        expect((await upload('inspect', doctorToken, await twoSheets())).status).toBe(403);
        expect((await request(app.getHttpServer()).post('/api/v1/technical-services/import/inspect')).status).toBe(401);
      });
    });

    it('bác sĩ (không có technical_service.create) → 403 ở file mẫu, preview, commit; không token → 401', async () => {
      expect((await download('/api/v1/technical-services/import-template', doctorToken)).status).toBe(403);
      expect((await upload('preview', doctorToken, await xlsx([lab(`X${tag}`)]))).status).toBe(403);
      expect((await upload('commit', doctorToken, await xlsx([lab(`X${tag}`)]))).status).toBe(403);
      expect((await request(app.getHttpServer()).get('/api/v1/technical-services/import-template')).status).toBe(401);
    });
  });

  describe('xem trước (preview) — báo lỗi để người dùng sửa file', () => {
    it('3 nhóm: hợp lệ + danh mục sẽ tạo mới; KHÔNG ghi dịch vụ/danh mục nào', async () => {
      const before = await privileged.referenceCatalog.count({ where: { name: { contains: tag } } });
      const res = await upload('preview', clinicAdminToken, await xlsx([lab(`CTM ${tag}`), imaging(`Siêu âm bụng ${tag}`, { department: departmentName }), outside(`Gen ${tag}`)]));
      expect(res.status).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows.map((r: { name: string; serviceKind: string; price: number | null }) => [r.name, r.serviceKind, r.price])).toEqual([
        [`CTM ${tag}`, 'LAB', 80000],
        [`Siêu âm bụng ${tag}`, 'IMAGING', 150000],
        [`Gen ${tag}`, 'LAB', null],
      ]);
      const created = (res.body.data.newCatalogItems as { category: string; name: string }[]).map((n) => `${n.category}|${n.name}`);
      expect(created).toEqual(expect.arrayContaining([`TECH_SERVICE_CATEGORY|Huyết học-${tag}`, `SPECIMEN_TYPE|Máu-${tag}`, `UNIT|Lần-${tag}`]));
      expect(await privileged.referenceCatalog.count({ where: { name: { contains: tag } } })).toBe(before);
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: { contains: tag } } })).toBe(0);
    });

    it('MỖI lỗi dòng nêu rõ sheet + số dòng + tên dịch vụ + TÊN CỘT + cách sửa; dòng lỗi không vào nhóm hợp lệ, không sinh danh mục mới', async () => {
      const longName = 'N'.repeat(201);
      const rows: ImportRecord[] = [
        lab(`E01 ${tag}`, { kind: 'Siêu âm' }), // loại lạ
        lab(`E02 ${tag}`, { kind: '' }), // thiếu loại
        lab('', { name: '' }), // thiếu tên
        lab(longName), // tên quá dài
        imaging(`E05 ${tag}`, { specimen: `Máu-${tag}` }), // loại mẫu cho CĐHA
        lab(`E06 ${tag}`, { department: `Khoa không có ${tag}` }), // khoa lạ
        lab(`E07 ${tag}`, { inHouse: 'có lẽ' }), // Có/Không sai
        lab(`E08 ${tag}`, { turnaround: 0 }), // thời gian trả sai
        lab(`E09 ${tag}`, { resultType: 'Hình ảnh' }), // kiểu kết quả lạ
        lab(`E10 ${tag}`, { price: '' }), // thiếu giá
        lab(`E11 ${tag}`, { unit: '' }), // thiếu đơn vị
        outside(`E12 ${tag}`, { price: 5000, unit: `Lần-${tag}` }), // ra ngoài mà có giá
        lab(`E13 ${tag}`, { price: 1500.5 }), // giá lẻ
        lab(`E14 ${tag}`, { shortName: 'S'.repeat(101) }), // tên viết tắt dài
        lab(`E15 ${tag}`, { nationalCode: 'M'.repeat(51) }), // mã BYT dài
        lab(`E16 ${tag}`, { category: `Nhóm CHỈ-DÙNG-Ở-DÒNG-LỖI-${tag}` }), // lỗi + danh mục mới chỉ dòng lỗi dùng
        lab(`OK ${tag}`),
        lab(`OK ${tag}`), // lặp trong file
      ];
      const res = await upload('preview', clinicAdminToken, await xlsx(rows));
      expect(res.status).toBe(200);
      const errors = res.body.data.errorRows as { sheet: string; rowNumber: number; name: string; reason: string; column?: string; value?: string }[];
      const reasonOf = (namePart: string) => errors.filter((e) => e.name.includes(namePart)).map((e) => `Cột "${e.column}": ${e.reason}`).join(' | ');

      expect(reasonOf('E01')).toContain('Cột "Loại": phải là Xét nghiệm, Chẩn đoán hình ảnh hoặc Thăm dò chức năng');
      expect(reasonOf('E02')).toContain('Cột "Loại": bắt buộc');
      expect(errors.find((e) => e.name === '(trống)')).toMatchObject({ column: 'Tên', reason: expect.stringContaining('bắt buộc') });
      expect(errors.some((e) => e.column === 'Tên' && e.reason.includes('tối đa 200 ký tự (hiện 201)'))).toBe(true);
      expect(reasonOf('E05')).toContain('Cột "Loại mẫu": chỉ dùng cho Xét nghiệm');
      expect(reasonOf('E06')).toContain('Cột "Khoa/Phòng thực hiện": không có khoa/phòng');
      expect(reasonOf('E07')).toContain('Cột "Làm tại phòng khám": phải là Có hoặc Không');
      expect(reasonOf('E08')).toContain('Cột "Thời gian trả kết quả": phải là số nguyên dương');
      expect(reasonOf('E09')).toContain('Cột "Kiểu kết quả": phải là Theo chỉ số');
      expect(reasonOf('E10')).toContain('Cột "Giá bán": bắt buộc khi làm tại phòng khám');
      expect(reasonOf('E11')).toContain('Cột "Đơn vị tính": bắt buộc khi làm tại phòng khám');
      expect(reasonOf('E12')).toContain('Cột "Giá bán": dịch vụ chỉ định ra ngoài');
      expect(reasonOf('E13')).toContain('Cột "Giá bán": phải là số nguyên không âm');
      expect(reasonOf('E14')).toContain('Cột "Tên viết tắt": tối đa 100 ký tự');
      expect(reasonOf('E15')).toContain('Cột "Mã BYT": tối đa 50 ký tự');
      // Mỗi lỗi ghi đúng tên sheet và số dòng (dòng 1 là tiêu đề → dòng dữ liệu đầu là 2).
      expect(errors.find((e) => e.name.includes('E01'))).toMatchObject({ sheet: 'Dịch vụ kỹ thuật', rowNumber: 2 });
      expect(errors.find((e) => e.name.includes('E10'))?.rowNumber).toBe(11);
      // Lần xuất hiện ĐẦU của tên lặp vẫn hợp lệ; chỉ dòng lặp sau là lỗi.
      expect(res.body.data.validRows.map((r: { name: string }) => r.name)).toEqual([`E16 ${tag}`, `OK ${tag}`]);
      expect(errors.some((e) => e.name === `OK ${tag}` && e.rowNumber === 19 && e.reason.includes('dịch vụ bị lặp trong file (cùng Loại + Tên với dòng 18)'))).toBe(true);
    });

    it('lỗi mức FILE báo 400 tiếng Việt: sai tiêu đề cột / không phải xlsx / thiếu file / quá 2.000 dịch vụ', async () => {
      const wb = new ExcelJS.Workbook();
      wb.addWorksheet('Dịch vụ kỹ thuật').addRow(['Cột lạ', 'Tên']);
      const wrongHeader = await upload('preview', clinicAdminToken, Buffer.from(await wb.xlsx.writeBuffer()));
      expect(wrongHeader.status).toBe(400);
      expect(wrongHeader.body.error.message).toContain('không đúng mẫu');
      expect(wrongHeader.body.error.message).toContain('Loại');

      const notExcel = await upload('preview', clinicAdminToken, Buffer.from('đây không phải file excel'));
      expect(notExcel.status).toBe(400);
      expect(notExcel.body.error.message).toContain('Không đọc được file');

      const noFile = await upload('preview', clinicAdminToken, null);
      expect(noFile.status).toBe(400);
      expect(noFile.body.error.message).toContain('Thiếu file');

      const tooMany = Array.from({ length: 2001 }, (_, i) => outside(`Quá nhiều ${tag}-${i}`));
      const big = await upload('preview', clinicAdminToken, await xlsx(tooMany));
      expect(big.status).toBe(400);
      expect(big.body.error.message).toContain('tối đa 2.000 dịch vụ');
    }, 120_000);

    it('file chỉ có dòng tiêu đề (không có dòng dữ liệu) → preview rỗng hợp lệ để giao diện báo "file không có dòng nào"', async () => {
      const res = await upload('preview', clinicAdminToken, await xlsx([]));
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ validRows: [], duplicateRows: [], errorRows: [], newCatalogItems: [], exampleRowCount: 0 });
    });

    it('vai trò có technical_service.create nhưng KHÔNG có reference_catalog.manage: tên danh mục chưa có → lỗi dòng nêu rõ cột, không tạo gì', async () => {
      const res = await upload('preview', noManageToken, await xlsx([lab(`NM ${tag}`, { category: `Nhóm mới NM-${tag}` })]));
      expect(res.status).toBe(200);
      expect(res.body.data.validRows).toEqual([]);
      expect(res.body.data.errorRows[0]).toMatchObject({ column: 'Nhóm dịch vụ', value: expect.stringContaining('Nhóm mới') });
      expect(res.body.data.errorRows[0].reason).toContain('không có quyền tạo mới danh mục dùng chung');
      expect(res.body.data.newCatalogItems).toEqual([]);
    });

    it('phòng khám chưa có Loại giá nào: dòng có giá báo lỗi cột Giá bán, dòng ra ngoài vẫn hợp lệ', async () => {
      await privileged.referenceCatalog.deleteMany({ where: { tenantId: fixture.tenantB.id, category: 'PRICE_TYPE' } });
      const res = await upload('preview', tenantBAdminToken, await xlsx([lab(`NP ${tag}`), outside(`NP2 ${tag}`)]));
      expect(res.status).toBe(200);
      expect(res.body.data.validRows.map((r: { name: string }) => r.name)).toEqual([`NP2 ${tag}`]);
      expect(res.body.data.errorRows[0].reason).toContain('chưa có Loại giá dịch vụ nào');
      await addPriceType(fixture.tenantB.id, `Thường-${tag}`);
    });
  });

  describe('nhập thật (commit) + xuất lại', () => {
    it('commit: tạo dịch vụ đủ mã tự sinh theo loại, đơn giá gốc (Loại giá mặc định, hôm nay), khoa, mặc định kiểu kết quả; dịch vụ ra ngoài không có giá; danh mục mới', async () => {
      const file = await xlsx([
        lab(`Công thức máu ${tag}`, { shortName: 'CTM', nationalCode: '123.45', department: departmentName }),
        imaging(`Siêu âm bụng ${tag}`),
        { kind: 'Thăm dò chức năng', name: `Điện tim ${tag}`, inHouse: '', unit: `Lần-${tag}`, price: 70000, resultType: 'Cả hai' },
        outside(`Xét nghiệm gen ${tag}`, { category: `Sinh học PT-${tag}` }),
      ]);
      const res = await upload('commit', clinicAdminToken, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ createdCount: 4, duplicateCount: 0, errorCount: 0 });
      expect(res.body.data.newCatalogItemCount).toBeGreaterThanOrEqual(5);

      const list = await request(app.getHttpServer()).get('/api/v1/technical-services').query({ search: tag }).set(authed(clinicAdminToken));
      const items = list.body.data.items as {
        code: string; name: string; shortName: string | null; nationalCode: string | null; serviceKind: string; isPerformedInHouse: boolean; resultType: string;
        departmentName: string | null; turnaroundMinutes: number | null; categoryCode: string | null; specimenTypeCode: string | null; currentPrices: { priceTypeCode: string; unitCode: string; amount: number }[];
      }[];
      const byName = (part: string) => items.find((i) => i.name.includes(part))!;
      const ctm = byName('Công thức máu');
      expect(ctm).toMatchObject({ shortName: 'CTM', nationalCode: '123.45', serviceKind: 'LAB', isPerformedInHouse: true, resultType: 'INDICATORS', departmentName, turnaroundMinutes: 60 });
      expect(ctm.code).toMatch(/^XN/);
      expect(ctm.currentPrices).toEqual([{ priceTypeCode: priceTypeCodeA, unitCode: expect.stringMatching(/^DV/), amount: 80000 }]);
      expect(byName('Siêu âm bụng')).toMatchObject({ serviceKind: 'IMAGING', resultType: 'NARRATIVE', specimenTypeCode: null });
      expect(byName('Siêu âm bụng').code).toMatch(/^CD/);
      const ecg = byName('Điện tim');
      expect(ecg).toMatchObject({ serviceKind: 'FUNCTIONAL', isPerformedInHouse: true, resultType: 'BOTH' });
      expect(ecg.code).toMatch(/^TD/);
      expect(byName('Xét nghiệm gen')).toMatchObject({ isPerformedInHouse: false, currentPrices: [] });

      // Mã danh mục là mã THẬT do hệ thống sinh, đúng danh mục, đúng công ty.
      const unitRow = await privileged.referenceCatalog.findFirst({ where: { tenantId: fixture.tenantA.id, category: 'UNIT', code: ctm.currentPrices[0]!.unitCode } });
      expect(unitRow?.name).toBe(`Lần-${tag}`);
      const categoryRow = await privileged.referenceCatalog.findFirst({ where: { tenantId: fixture.tenantA.id, category: 'TECH_SERVICE_CATEGORY', code: ctm.categoryCode! } });
      expect(categoryRow?.name).toBe(`Huyết học-${tag}`);

      const audit = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: { in: ['technical_service.imported', 'technical_service.created'] } } });
      expect(audit.some((a) => a.action === 'technical_service.imported')).toBe(true);
      expect(audit.filter((a) => a.action === 'technical_service.created').length).toBeGreaterThanOrEqual(4);
    });

    it('nhập lại CÙNG file (kể cả tên khác hoa/thường/dấu) → "Đã có sẵn", không tạo thêm gì, không ghi đè', async () => {
      const beforeCatalog = await privileged.referenceCatalog.count({ where: { name: { contains: tag } } });
      const beforeServices = await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: { contains: tag } } });
      const file = await xlsx([lab(`CONG THUC MAU ${tag}`, { shortName: 'KHÁC — không được ghi đè', price: 1 }), imaging(`Siêu âm bụng ${tag}`)]);
      const preview = await upload('preview', clinicAdminToken, file);
      expect(preview.body.data.duplicateRows.map((r: { name: string }) => r.name)).toEqual([`CONG THUC MAU ${tag}`, `Siêu âm bụng ${tag}`]);
      expect(preview.body.data.validRows).toEqual([]);
      expect(preview.body.data.errorRows).toEqual([]);
      const commit = await upload('commit', clinicAdminToken, file);
      expect(commit.body.data).toMatchObject({ createdCount: 0, duplicateCount: 2, errorCount: 0, newCatalogItemCount: 0 });
      expect(await privileged.referenceCatalog.count({ where: { name: { contains: tag } } })).toBe(beforeCatalog);
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: { contains: tag } } })).toBe(beforeServices);
      const ctm = await privileged.technicalService.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, name: `Công thức máu ${tag}` } });
      expect(ctm.shortName).toBe('CTM');
    });

    it('cùng TÊN nhưng khác LOẠI không bị coi là trùng (khoá nhận diện = Loại + Tên)', async () => {
      const res = await upload('preview', clinicAdminToken, await xlsx([imaging(`Công thức máu ${tag}`)]));
      expect(res.body.data.duplicateRows).toEqual([]);
      expect(res.body.data.validRows).toHaveLength(1);
    });

    it('commit file lẫn hợp lệ + lỗi → CHỈ nhập dòng hợp lệ; danh mục mới chỉ của dịch vụ hợp lệ', async () => {
      const before = await privileged.referenceCatalog.count({ where: { name: { contains: `LOI-${tag}` } } });
      const file = await xlsx([lab(`Mix OK ${tag}`), lab(`Mix lỗi ${tag}`, { price: 'abc', category: `Nhóm LOI-${tag}` })]);
      const res = await upload('commit', clinicAdminToken, file);
      expect(res.body.data).toMatchObject({ createdCount: 1, errorCount: 1 });
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: `Mix OK ${tag}` } })).toBe(1);
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: `Mix lỗi ${tag}` } })).toBe(0);
      expect(await privileged.referenceCatalog.count({ where: { name: { contains: `LOI-${tag}` } } })).toBe(before);
    });

    it('nhập 300 dịch vụ trong 1 lần (1 transaction) thành công', async () => {
      const rows = Array.from({ length: 300 }, (_, i) => outside(`Bulk ${tag}-${i}`));
      const res = await upload('commit', clinicAdminToken, await xlsx(rows));
      expect(res.status).toBe(200);
      expect(res.body.data.createdCount).toBe(300);
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: { startsWith: `Bulk ${tag}-` } } })).toBe(300);
    }, 120_000);

    it('cách ly tenant: tenant B nhập CÙNG tên không bị coi là trùng với tenant A', async () => {
      const file = await xlsx([imaging(`Siêu âm bụng ${tag}`)]);
      const preview = await upload('preview', tenantBAdminToken, file);
      expect(preview.body.data.duplicateRows).toEqual([]);
      expect(preview.body.data.validRows.map((r: { name: string }) => r.name)).toEqual([`Siêu âm bụng ${tag}`]);
    });

    it('xuất Excel: đủ cột theo TÊN danh mục (không phải mã), giá đang hiệu lực, trạng thái, ghi audit; nhập lại file xuất → toàn bộ "Đã có sẵn"; bác sĩ xuất được, không token 401', async () => {
      const res = await download('/api/v1/technical-services/export', doctorToken); // technical_service.read là đủ
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('danh-muc-dich-vu-ky-thuat.xlsx');
      const wb = await loadWorkbook(res.body as Buffer);
      const sheet = wb.getWorksheet('Dịch vụ kỹ thuật')!;
      expect(String(sheet.getCell(1, 13).value)).toBe('Trạng thái');
      let row = 0;
      sheet.eachRow((r, n) => {
        if (String(r.getCell(2).value) === `Công thức máu ${tag}`) row = n;
      });
      expect(row).toBeGreaterThan(1);
      expect(String(sheet.getCell(row, 1).value)).toBe('Xét nghiệm');
      expect(String(sheet.getCell(row, 5).value)).toBe(`Huyết học-${tag}`);
      expect(String(sheet.getCell(row, 6).value)).toBe(`Máu-${tag}`);
      expect(String(sheet.getCell(row, 8).value)).toBe(departmentName);
      expect(String(sheet.getCell(row, 11).value)).toBe(`Lần-${tag}`);
      expect(Number(sheet.getCell(row, 12).value)).toBe(80000);
      expect(String(sheet.getCell(row, 13).value)).toBe('Đang dùng');
      expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'technical_service.exported' } })).toBeGreaterThanOrEqual(1);

      const again = await upload('preview', clinicAdminToken, res.body as Buffer);
      expect(again.status).toBe(200);
      expect(again.body.data.validRows).toEqual([]);
      expect(again.body.data.errorRows).toEqual([]);
      expect(again.body.data.duplicateRows.length).toBeGreaterThanOrEqual(4);

      expect((await request(app.getHttpServer()).get('/api/v1/technical-services/export')).status).toBe(401);
    });

    it('xuất công ty A rồi nhập sang công ty B: dịch vụ, nhóm/mẫu/đơn vị theo TÊN và giá sang đủ (khoa không có ở B thì dòng đó báo lỗi cột Khoa/Phòng)', async () => {
      const exported = await download('/api/v1/technical-services/export', clinicAdminToken);
      const res = await upload('commit', tenantBAdminToken, exported.body as Buffer);
      expect(res.status).toBe(200);
      const inB = await privileged.technicalService.findFirstOrThrow({ where: { tenantId: fixture.tenantB.id, name: `Siêu âm bụng ${tag}` }, include: { prices: { where: { deletedAt: null } } } });
      expect(inB.prices.map((p) => Number(p.amount))).toEqual([150000]);
      // "Công thức máu" của A gắn khoa chỉ có ở A → ở B bị từ chối đúng cột, các dòng còn lại vẫn nhập.
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantB.id, name: `Công thức máu ${tag}` } })).toBe(0);
      expect(res.body.data.errorCount).toBeGreaterThanOrEqual(1);
    }, 120_000);
  });

  describe('ghép tên có nhớ (bước 2, #306 GĐ3)', () => {
    let unitCode: string;
    let groupA: { code: string; name: string };
    let groupB: { code: string; name: string };

    async function addCatalog(tenantId: string, category: 'TECH_SERVICE_CATEGORY' | 'UNIT', code: string, name: string) {
      await privileged.referenceCatalog.create({ data: { tenantId, category, code, name, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
      return { code, name };
    }

    const fileWith = (names: string[], category: string) => xlsx(names.map((n) => imaging(n, { category, unit: `Lượt-${tag}` })));
    const choose = (key: string, code: string) => JSON.stringify({ [key]: { action: 'MAP', code } });

    beforeAll(async () => {
      unitCode = (await addCatalog(fixture.tenantA.id, 'UNIT', `LG3${tag}`.slice(0, 12), `Lượt-${tag}`)).code;
      groupA = await addCatalog(fixture.tenantA.id, 'TECH_SERVICE_CATEGORY', `GA${tag}`.slice(0, 12), `Nhóm A-${tag}`);
      groupB = await addCatalog(fixture.tenantA.id, 'TECH_SERVICE_CATEGORY', `GB${tag}`.slice(0, 12), `Nhóm B-${tag}`);
      await addCatalog(fixture.tenantB.id, 'UNIT', `LG3${tag}`.slice(0, 12), `Lượt-${tag}`);
    });

    it('tên chưa khớp danh mục: KHÔNG tự tạo, dòng báo lỗi nhắc bước Ghép tên; tên vào danh sách kèm số dòng và các mục để chọn', async () => {
      const file = await fileWith([`G3a1 ${tag}`, `G3a2 ${tag}`], `Siêu âm tim-${tag}`);
      const res = await upload('preview', clinicAdminToken, file, undefined, null);
      expect(res.status).toBe(200);
      const { mapping, validRows, errorRows } = res.body.data;
      expect(validRows).toEqual([]);
      expect(errorRows).toHaveLength(2);
      expect(errorRows[0].reason).toContain('Ghép tên');
      expect(mapping.pendingCount).toBe(1);
      expect(mapping.canCreate).toBe(true);
      expect(mapping.items).toHaveLength(1);
      expect(mapping.items[0]).toMatchObject({ category: 'TECH_SERVICE_CATEGORY', name: `Siêu âm tim-${tag}`, rowCount: 2, choice: null, remembered: false });
      expect((mapping.options.TECH_SERVICE_CATEGORY as { code: string }[]).map((o) => o.code)).toEqual(expect.arrayContaining([groupA.code, groupB.code]));
      expect(await privileged.referenceCatalog.count({ where: { tenantId: fixture.tenantA.id, name: `Siêu âm tim-${tag}` } })).toBe(0);

      const commit = await upload('commit', clinicAdminToken, file, undefined, null);
      expect(commit.status).toBe(200);
      expect(commit.body.data).toMatchObject({ createdCount: 0, errorCount: 2, newCatalogItemCount: 0 });
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: { in: [`G3a1 ${tag}`, `G3a2 ${tag}`] } } })).toBe(0);
    });

    it('chọn MỘT MỤC CÓ SẴN: dùng đúng mã đó, không tạo danh mục; commit NHỚ lựa chọn; lần nhập sau tự ghép và báo "đã nhớ"', async () => {
      const name = `Siêu âm mạch-${tag}`;
      const file = await fileWith([`G3b1 ${tag}`, `G3b2 ${tag}`], name);
      const key = (await upload('preview', clinicAdminToken, file, undefined, null)).body.data.mapping.items[0].key as string;

      const preview = await upload('preview', clinicAdminToken, file, undefined, choose(key, groupA.code));
      expect(preview.body.data.errorRows).toEqual([]);
      expect(preview.body.data.validRows).toHaveLength(2);
      expect(preview.body.data.newCatalogItems).toEqual([]);
      expect(preview.body.data.mapping).toMatchObject({ pendingCount: 0 });
      expect(preview.body.data.mapping.items[0]).toMatchObject({ choice: { action: 'MAP', code: groupA.code }, remembered: false });
      expect(await privileged.importAlias.count({ where: { tenantId: fixture.tenantA.id } })).toBe(0); // xem trước KHÔNG nhớ gì

      const commit = await upload('commit', clinicAdminToken, file, undefined, choose(key, groupA.code));
      expect(commit.body.data).toMatchObject({ createdCount: 2, errorCount: 0, newCatalogItemCount: 0 });
      const created = await privileged.technicalService.findMany({ where: { tenantId: fixture.tenantA.id, name: { in: [`G3b1 ${tag}`, `G3b2 ${tag}`] } } });
      expect(created.map((s) => s.categoryCode)).toEqual([groupA.code, groupA.code]);
      const aliases = await privileged.importAlias.findMany({ where: { tenantId: fixture.tenantA.id } });
      expect(aliases).toHaveLength(1);
      expect(aliases[0]).toMatchObject({ domain: 'catalog', aliasKey: key, aliasLabel: name, targetRef: groupA.code, version: 1 });

      // Lần nhập sau: file KHÁC, cùng tên danh mục, KHÔNG gửi lựa chọn → tự ghép theo trí nhớ.
      const next = await upload('preview', clinicAdminToken, await fileWith([`G3b3 ${tag}`], name), undefined, null);
      expect(next.body.data.errorRows).toEqual([]);
      expect(next.body.data.validRows).toHaveLength(1);
      expect(next.body.data.mapping).toMatchObject({ pendingCount: 0 });
      expect(next.body.data.mapping.items[0]).toMatchObject({ choice: { action: 'MAP', code: groupA.code }, remembered: true });
      expect((await upload('commit', clinicAdminToken, await fileWith([`G3b3 ${tag}`], name), undefined, null)).body.data.createdCount).toBe(1);
      expect(await privileged.importAlias.count({ where: { tenantId: fixture.tenantA.id } })).toBe(1); // không thêm dòng trùng
    });

    it('đổi lựa chọn đã nhớ sang mục khác: cập nhật đúng một dòng (version tăng), lần sau dùng mục mới', async () => {
      const name = `Siêu âm vú-${tag}`;
      const key = (await upload('preview', clinicAdminToken, await fileWith([`G3c1 ${tag}`], name), undefined, null)).body.data.mapping.items[0].key as string;
      await upload('commit', clinicAdminToken, await fileWith([`G3c1 ${tag}`], name), undefined, choose(key, groupA.code));
      const second = await upload('commit', clinicAdminToken, await fileWith([`G3c2 ${tag}`], name), undefined, choose(key, groupB.code));
      expect(second.body.data.createdCount).toBe(1);
      const alias = await privileged.importAlias.findMany({ where: { tenantId: fixture.tenantA.id, aliasKey: key } });
      expect(alias).toHaveLength(1);
      expect(alias[0]).toMatchObject({ targetRef: groupB.code, version: 2 });
      const next = await upload('preview', clinicAdminToken, await fileWith([`G3c3 ${tag}`], name), undefined, null);
      expect(next.body.data.mapping.items[0]).toMatchObject({ choice: { action: 'MAP', code: groupB.code }, remembered: true });
    });

    it('mục đã nhớ bị ẩn khỏi danh mục → không dùng nữa, tên quay lại danh sách cần ghép; mã chọn không có trong danh mục → vẫn chưa ghép, không nhớ gì', async () => {
      const name = `Siêu âm gan-${tag}`;
      const hidden = await addCatalog(fixture.tenantA.id, 'TECH_SERVICE_CATEGORY', `GH${tag}`.slice(0, 12), `Nhóm ẩn-${tag}`);
      const key = (await upload('preview', clinicAdminToken, await fileWith([`G3d1 ${tag}`], name), undefined, null)).body.data.mapping.items[0].key as string;
      await upload('commit', clinicAdminToken, await fileWith([`G3d1 ${tag}`], name), undefined, choose(key, hidden.code));
      await privileged.referenceCatalog.updateMany({ where: { tenantId: fixture.tenantA.id, code: hidden.code }, data: { isActive: false } });
      const after = await upload('preview', clinicAdminToken, await fileWith([`G3d2 ${tag}`], name), undefined, null);
      expect(after.body.data.validRows).toEqual([]);
      expect(after.body.data.mapping.pendingCount).toBe(1);
      expect((after.body.data.mapping.options.TECH_SERVICE_CATEGORY as { code: string }[]).map((o) => o.code)).not.toContain(hidden.code);

      const before = await privileged.importAlias.count({ where: { tenantId: fixture.tenantA.id } });
      const bogus = await upload('commit', clinicAdminToken, await fileWith([`G3d3 ${tag}`], name), undefined, choose(key, 'KHONG-CO-MA-NAY'));
      expect(bogus.body.data).toMatchObject({ createdCount: 0, errorCount: 1 });
      expect(await privileged.importAlias.count({ where: { tenantId: fixture.tenantA.id } })).toBe(before);
    });

    it('CÁCH LY TENANT: công ty B không thấy lựa chọn đã nhớ của A, không dùng được mã danh mục của A, và không để lại dòng nhớ nào', async () => {
      const name = `Siêu âm giáp-${tag}`;
      const fileA = await fileWith([`G3e1 ${tag}`], name);
      const key = (await upload('preview', clinicAdminToken, fileA, undefined, null)).body.data.mapping.items[0].key as string;
      await upload('commit', clinicAdminToken, fileA, undefined, choose(key, groupA.code));

      const fileB = await fileWith([`G3e2 ${tag}`], name);
      const previewB = await upload('preview', tenantBAdminToken, fileB, undefined, null);
      expect(previewB.body.data.validRows).toEqual([]);
      expect(previewB.body.data.mapping.pendingCount).toBe(1);
      expect(previewB.body.data.mapping.items[0]).toMatchObject({ choice: null, remembered: false });
      const namesInB = (previewB.body.data.mapping.options.TECH_SERVICE_CATEGORY as { name: string }[]).map((o) => o.name);
      expect(namesInB).not.toContain(groupA.name); // B chỉ thấy danh mục của chính B, không thấy nhóm của A
      expect(namesInB).not.toContain(groupB.name);

      const commitB = await upload('commit', tenantBAdminToken, fileB, undefined, choose(key, groupA.code)); // mã của A không tồn tại ở B
      expect(commitB.body.data).toMatchObject({ createdCount: 0, errorCount: 1 });
      expect(await privileged.importAlias.count({ where: { tenantId: fixture.tenantB.id } })).toBe(0);
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantB.id, name: `G3e2 ${tag}` } })).toBe(0);
    });

    it('người KHÔNG có quyền tạo danh mục vẫn ghép được với mục có sẵn (và được nhớ); báo canCreate=false; chọn "Tạo mới" thì lỗi nêu rõ thiếu quyền', async () => {
      const name = `Siêu âm thận-${tag}`;
      const file = await fileWith([`G3f1 ${tag}`], name);
      const first = await upload('preview', noManageToken, file, undefined, null);
      expect(first.body.data.mapping.canCreate).toBe(false);
      const key = first.body.data.mapping.items[0].key as string;

      const create = await upload('preview', noManageToken, file, undefined, JSON.stringify({ [key]: { action: 'CREATE' } }));
      expect(create.body.data.errorRows[0].reason).toContain('không có quyền tạo mới danh mục dùng chung');

      const commit = await upload('commit', noManageToken, file, undefined, choose(key, groupA.code));
      expect(commit.body.data).toMatchObject({ createdCount: 1, errorCount: 0 });
      expect(await privileged.importAlias.count({ where: { tenantId: fixture.tenantA.id, aliasKey: key } })).toBe(1);
    });

    it('lựa chọn gửi sai dạng → 400 tiếng Việt, không ghi gì', async () => {
      const file = await fileWith([`G3g1 ${tag}`], groupA.name);
      for (const bad of ['{khong phai json', JSON.stringify({ k: { action: 'XOA' } }), JSON.stringify({ k: { action: 'MAP' } })]) {
        const res = await upload('commit', clinicAdminToken, file, undefined, bad);
        expect(res.status).toBe(400);
        expect(res.body.error.message).toContain('ghép tên');
      }
      expect(await privileged.technicalService.count({ where: { tenantId: fixture.tenantA.id, name: `G3g1 ${tag}` } })).toBe(0);
    });

    it('tên KHỚP danh mục sẵn (kể cả khác hoa/thường/dấu) vẫn tự ghép, không vào danh sách Ghép tên; unitCode dùng đúng mã', async () => {
      const res = await upload('commit', clinicAdminToken, await fileWith([`G3h1 ${tag}`], groupA.name.toUpperCase()), undefined, null);
      expect(res.body.data).toMatchObject({ createdCount: 1, errorCount: 0 });
      const svc = await privileged.technicalService.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, name: `G3h1 ${tag}` }, include: { prices: { where: { deletedAt: null } } } });
      expect(svc.categoryCode).toBe(groupA.code);
      expect(svc.prices[0]?.unitCode).toBe(unitCode);
    });
  });
});
