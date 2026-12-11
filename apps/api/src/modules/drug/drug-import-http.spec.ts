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
import { buildDrugExportWorkbook } from './drug-import.workbook';
import { ITEM_COLUMNS, type ImportRecord } from './drug-import.columns';

/** Số cột (1-based) của một khoá trong sheet "Thuốc & Vật tư" — không cứng số để thêm cột không làm vỡ test. */
const col = (key: string): number => ITEM_COLUMNS.findIndex((c) => c.key === key) + 1;

/**
 * HTTP e2e "Nhập/Xuất Excel Thuốc & Vật tư" (docs/DECISIONS.md #210) — file Excel dựng THẬT bằng exceljs (cùng
 * bộ dựng với file xuất), đi qua toàn bộ stack (multer → đọc file → đối chiếu danh mục → Zod `createDrugRequestSchema`).
 */
describe('HTTP e2e — /api/v1/drugs/import-template|export|import', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  /** Gắn vào mọi TÊN danh mục dùng chung do test tạo → dọn được sau cùng (bảng toàn hệ thống, không tenant). */
  const tag = randomUUID().slice(0, 8);

  let clinicAdminToken: string;
  let doctorToken: string;
  let receptionistToken: string;
  let noManageToken: string;
  let tenantBAdminToken: string;

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function loginNewUser(tenantId: string, roleId: string) {
    const username = `e2e-drugimp-${randomUUID()}`;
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

  /** Vai trò tuỳ biến CHỈ có `drug.create` + `drug.read` (không `reference_catalog.manage`). */
  async function createNoManageUser(tenantId: string) {
    const role = await privileged.role.create({ data: { tenantId, name: `no-manage-${tag}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    for (const action of ['create', 'read']) {
      const permission = await privileged.permission.findFirstOrThrow({ where: { module: 'drug', action } });
      await privileged.rolePermission.create({
        data: { tenantId, roleId: role.id, permissionId: permission.id, dataScope: 'global', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
      });
    }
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

  async function loadWorkbook(buffer: Buffer): Promise<ExcelJS.Workbook> {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as ExcelJS.Buffer);
    return wb;
  }

  const medicine = (code: string, overrides: ImportRecord = {}): ImportRecord => ({
    code,
    name: `Thuốc ${code}`,
    itemType: 'Thuốc',
    baseUnit: `Viên-${tag}`,
    price: 1500,
    manufacturer: `Hãng-${tag}`,
    drugGroup: `Nhóm-${tag}`,
    route: `Uống-${tag}`,
    registrationNumber: 'VD-1',
    dosageForm: `Viên nén-${tag}`,
    country: `Việt Nam-${tag}`,
    ...overrides,
  });
  const supply = (code: string, overrides: ImportRecord = {}): ImportRecord => ({
    code,
    name: `Vật tư ${code}`,
    itemType: 'Vật tư',
    baseUnit: `Cái-${tag}`,
    price: 1200,
    manufacturer: `Hãng-${tag}`,
    supplyGroup: `Phân nhóm-${tag}`,
    registrationNumber: 'VTYT-1',
    ...overrides,
  });
  const ingredient = (code: string, name = `Hoạt chất-${tag}`, strength: string | number = 500, unit = `mg-${tag}`): ImportRecord => ({
    code,
    ingredient: name,
    strength,
    strengthUnit: unit,
  });

  const xlsx = (items: ImportRecord[], ingredients: ImportRecord[] = [], units: ImportRecord[] = [], dosePresets: ImportRecord[] = [], doseRules: ImportRecord[] = []) => buildDrugExportWorkbook(items, ingredients, units, dosePresets, doseRules);

  /** Gửi file tới `import/<path>`. Mặc định (`'create-all'`) mô phỏng người dùng chọn "Tạo mới" cho MỌI tên chưa khớp ở bước Ghép tên (#306 GĐ3); truyền JSON/`null` để tự quyết lựa chọn. */
  async function upload(path: 'inspect' | 'preview' | 'commit', token: string, file: Buffer | null, mappings: 'create-all' | string | null = 'create-all') {
    const send = (to: string, m: string | null) => {
      const req = request(app.getHttpServer()).post(`/api/v1/drugs/import/${to}`).set(authed(token));
      if (m) req.field('mappings', m);
      return file ? req.attach('file', file, { filename: 'thuoc.xlsx' }) : req;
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

    fixture = await createTwoTenantFixture(privileged, 'Drug import e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    clinicAdminToken = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    doctorToken = await createUserWithRole(fixture.tenantA.id, 'doctor');
    receptionistToken = await createUserWithRole(fixture.tenantA.id, 'receptionist');
    noManageToken = await createNoManageUser(fixture.tenantA.id);
    tenantBAdminToken = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');
  });

  afterAll(async () => {
    await fixture.cleanup();
    // Danh mục dùng chung do test tạo qua nhập Excel (bảng toàn hệ thống) — dọn theo `tag`.
    await privileged.referenceCatalog.deleteMany({ where: { name: { contains: tag } } });
    await privileged.$disconnect();
    await app.close();
  });

  describe('file mẫu', () => {
    it('clinic_admin tải file mẫu → xlsx 7 sheet, sheet 1 có đúng 3 dòng ví dụ mã VD-, sheet Hoạt chất/Quy đổi/Liều mẫu/Quy tắc liều có dữ liệu mẫu', async () => {
      const res = await download('/api/v1/drugs/import-template', clinicAdminToken);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('spreadsheetml.sheet');
      expect(res.headers['content-disposition']).toContain('mau-nhap-thuoc-vat-tu.xlsx');

      const wb = await loadWorkbook(res.body as Buffer);
      expect(wb.worksheets.map((w) => w.name)).toEqual(['Thuốc & Vật tư', 'Hoạt chất', 'Quy đổi đơn vị', 'Liều mẫu', 'Quy tắc liều', 'Hướng dẫn', 'Danh mục hiện có']);
      const items = wb.getWorksheet('Thuốc & Vật tư')!;
      expect(String(items.getCell(1, 1).value)).toBe('Mã *');
      const codes = [2, 3, 4].map((r) => String(items.getCell(r, 1).value));
      expect(codes).toEqual(['VD-THUOC-01', 'VD-THUOC-02', 'VD-VATTU-01']);
      expect(wb.getWorksheet('Hoạt chất')!.rowCount).toBe(4);
      expect(wb.getWorksheet('Quy đổi đơn vị')!.rowCount).toBe(4);
      expect(wb.getWorksheet('Liều mẫu')!.rowCount).toBe(3);
      // Sheet có ô chọn sẵn ở ~2.000 dòng nên rowCount không phản ánh số dòng dữ liệu: đếm theo mã thuốc ở cột đầu.
      const ruleCodes = [2, 3, 4].map((r) => String(wb.getWorksheet('Quy tắc liều')!.getCell(r, 1).value ?? ''));
      expect(ruleCodes).toEqual(['VD-THUOC-01', 'VD-THUOC-01', '']);
      expect(wb.getWorksheet('Hướng dẫn')!.rowCount).toBeGreaterThan(20);
    });

    it('file mẫu tải về rồi nhập lại NGUYÊN VẸN → mọi dòng ví dụ bị bỏ qua (13 dòng), không lỗi, không nhập gì', async () => {
      const template = (await download('/api/v1/drugs/import-template', clinicAdminToken)).body as Buffer;
      const res = await upload('preview', clinicAdminToken, template);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ validRows: [], duplicateRows: [], errorRows: [], newCatalogItems: [], exampleRowCount: 13 });
    });

    it('bỏ tiền tố VD- khỏi file mẫu → 3 mặt hàng mẫu ĐỀU hợp lệ (mẫu luôn nhập lại được)', async () => {
      const template = (await download('/api/v1/drugs/import-template', clinicAdminToken)).body as Buffer;
      const wb = await loadWorkbook(template);
      for (const name of ['Thuốc & Vật tư', 'Hoạt chất', 'Quy đổi đơn vị', 'Liều mẫu', 'Quy tắc liều']) {
        const sheet = wb.getWorksheet(name)!;
        for (let r = 2; r <= sheet.rowCount; r++) {
          const cell = sheet.getCell(r, 1);
          if (typeof cell.value === 'string' && cell.value.startsWith('VD-')) cell.value = cell.value.replace('VD-', `OK${tag}-`);
        }
      }
      const file = Buffer.from(await wb.xlsx.writeBuffer());
      const res = await upload('preview', clinicAdminToken, file);
      expect(res.status).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows.map((r: { code: string }) => r.code)).toEqual([`OK${tag}-THUOC-01`, `OK${tag}-THUOC-02`, `OK${tag}-VATTU-01`]);
      expect(res.body.data.validRows[0]).toMatchObject({ doseRuleCount: 2, itemType: 'MEDICINE' });
      expect(res.body.data.validRows[1]).toMatchObject({ ingredientCount: 2, unitCount: 2, itemType: 'MEDICINE', doseRuleCount: 0 });
      expect(res.body.data.exampleRowCount).toBe(0);
    });

    it('inspect (bước 1): liệt kê 5 sheet đi kèm (không chọn), mọi cột của sheet chính nhận diện, không thiếu cột; bác sĩ → 403, không token → 401', async () => {
      const template = (await download('/api/v1/drugs/import-template', clinicAdminToken)).body as Buffer;
      const res = await upload('inspect', clinicAdminToken, template);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const d = res.body.data;
      expect(d.selectable).toBe(false);
      expect(d.sheets.map((x: { name: string }) => x.name)).toEqual(['Thuốc & Vật tư', 'Hoạt chất', 'Quy đổi đơn vị', 'Liều mẫu', 'Quy tắc liều']);
      expect(d.sheets.every((x: { usable: boolean }) => x.usable)).toBe(true);
      expect(d.sheet).toBe('Thuốc & Vật tư');
      expect(d.missing).toEqual([]);
      expect(d.columns.every((c: { target: string | null }) => c.target !== null)).toBe(true);
      expect((await upload('inspect', doctorToken, template)).status).toBe(403);
      expect((await request(app.getHttpServer()).post('/api/v1/drugs/import/inspect')).status).toBe(401);
    });

    it('bác sĩ/lễ tân (không có drug.create) tải file mẫu → 403; không token → 401', async () => {
      expect((await download('/api/v1/drugs/import-template', doctorToken)).status).toBe(403);
      expect((await download('/api/v1/drugs/import-template', receptionistToken)).status).toBe(403);
      expect((await request(app.getHttpServer()).get('/api/v1/drugs/import-template')).status).toBe(401);
    });
  });

  describe('xem trước (preview) — chỉ đọc', () => {
    it('3 nhóm: hợp lệ + danh mục sẽ tạo mới; KHÔNG ghi mặt hàng/danh mục nào', async () => {
      const code = `PV${tag}`;
      const res = await upload('preview', clinicAdminToken, await xlsx([medicine(code)], [ingredient(code)]));
      expect(res.status).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows).toHaveLength(1);
      expect(res.body.data.validRows[0]).toMatchObject({ code, itemType: 'MEDICINE', ingredientCount: 1, unitCount: 0 });
      const created = res.body.data.newCatalogItems as { category: string; name: string }[];
      expect(created.map((c) => c.category).sort()).toEqual(
        ['ACTIVE_INGREDIENT', 'COUNTRY_OF_ORIGIN', 'DOSAGE_FORM', 'DRUG_GROUP', 'DRUG_ROUTE', 'MANUFACTURER', 'UNIT', 'UNIT'],
      );
      // Chưa ghi gì.
      expect(await privileged.drug.count({ where: { tenantId: fixture.tenantA.id, code } })).toBe(0);
      expect(await privileged.referenceCatalog.count({ where: { name: { contains: `Hãng-${tag}` } } })).toBe(0);
    });

    it('báo đúng lỗi từng dòng (sheet + số dòng + lý do), mặt hàng lỗi KHÔNG nằm trong nhóm hợp lệ và KHÔNG sinh danh mục mới', async () => {
      const items = [
        medicine(`E1${tag}`, { name: '' }), // thiếu tên
        medicine(`E2${tag}`, { itemType: 'Hoá chất' }), // loại sai
        medicine(`E3${tag}`, { price: 1500.5 }), // giá lẻ
        medicine(`E4${tag}`, { manufacturer: `Hãng-DUY-NHAT-LOI-${tag}` }), // thuốc không có hoạt chất
        medicine(`E5${tag}`), // lặp mã (dòng sau)
        medicine(`E5${tag}`),
        supply(`E6${tag}`), // vật tư có hoạt chất (dòng con)
        medicine(`E7${tag}`), // giá bậc quy đổi điền thiếu
        medicine(`E8${tag}`), // đơn vị lớn trùng đơn vị cơ sở
        medicine(`E9${tag}`, { isBatchManaged: 'có lẽ' }),
        medicine(`OK${tag}`),
      ];
      const ingredients = [
        ingredient(`E1${tag}`),
        ingredient(`E2${tag}`),
        ingredient(`E3${tag}`),
        ingredient(`E5${tag}`),
        ingredient(`E6${tag}`),
        ingredient(`E7${tag}`),
        ingredient(`E8${tag}`),
        ingredient(`E9${tag}`),
        ingredient(`OK${tag}`),
        ingredient(`KHONG-CO-${tag}`), // mồ côi
        ingredient(`OK${tag}`, `Hoạt chất-${tag}`, 'abc'), // hàm lượng sai (cùng mã hợp lệ → cũng làm OK lỗi)
      ];
      const units = [
        { code: `E7${tag}`, unit: `Vỉ-${tag}`, factor: 10, price: 5000 },
        { code: `E7${tag}`, unit: `Hộp-${tag}`, factor: 10, price: '' },
        { code: `E8${tag}`, unit: `Viên-${tag}`, factor: 10, price: '' },
      ];
      const res = await upload('preview', clinicAdminToken, await xlsx(items, ingredients, units));
      expect(res.status).toBe(200);
      const reasons = (res.body.data.errorRows as { sheet: string; rowNumber: number; code: string; reason: string }[]).map((e) => `${e.code.replace(tag, '')}|${e.sheet}|${e.reason}`);
      expect(reasons).toEqual(expect.arrayContaining([
        expect.stringContaining('E1|Thuốc & Vật tư|Thiếu Tên.'),
        expect.stringContaining('E2|Thuốc & Vật tư|Loại phải là'),
        expect.stringContaining('E3|Thuốc & Vật tư|Giá bán phải là số nguyên'),
        expect.stringContaining('E5|Thuốc & Vật tư|Mã bị lặp trong file'),
        expect.stringContaining('E6|Hoạt chất|Vật tư y tế không có hoạt chất'),
        expect.stringContaining('E7|Quy đổi đơn vị|Giá bán các bậc quy đổi'),
        expect.stringContaining('E8|Quy đổi đơn vị|Đơn vị lớn hơn không được trùng đơn vị cơ sở'),
        expect.stringContaining('E9|Thuốc & Vật tư|"Quản lý theo lô" phải là Có hoặc Không'),
        expect.stringContaining('KHONG-CO-|Hoạt chất|Mã thuốc không có ở sheet'),
        expect.stringContaining('OK|Hoạt chất|Hàm lượng phải là số không âm'),
      ]));
      // E4: thuốc không có hoạt chất → lỗi từ schema chung.
      expect(reasons.some((r) => r.startsWith('E4|') && r.includes('ít nhất một Hoạt chất'))).toBe(true);
      // Lần xuất hiện ĐẦU của mã lặp vẫn hợp lệ; chỉ dòng lặp sau là lỗi.
      expect(res.body.data.validRows.map((r: { code: string }) => r.code)).toEqual([`E5${tag}`]);
      // Danh mục chỉ dùng bởi mặt hàng LỖI không bị liệt kê để tạo mới.
      const names = (res.body.data.newCatalogItems as { name: string }[]).map((n) => n.name);
      expect(names.some((n) => n.includes('DUY-NHAT-LOI'))).toBe(false);
    });

    it('sai tiêu đề cột / không phải xlsx / thiếu file → 400', async () => {
      const wb = new ExcelJS.Workbook();
      const sheet = wb.addWorksheet('Thuốc & Vật tư');
      sheet.addRow(['Cột lạ', 'Tên']);
      const badHeader = Buffer.from(await wb.xlsx.writeBuffer());
      const r1 = await upload('preview', clinicAdminToken, badHeader);
      expect(r1.status).toBe(400);
      expect(r1.body.error.message).toContain('file không đúng mẫu');
      expect((await upload('preview', clinicAdminToken, Buffer.from('không phải excel'))).status).toBe(400);
      expect((await upload('preview', clinicAdminToken, null)).status).toBe(400);
    });

    it('quá 2.000 mặt hàng → 400, nêu rõ giới hạn', async () => {
      const many = Array.from({ length: 2001 }, (_, i) => supply(`BIG${i}`));
      const res = await upload('preview', clinicAdminToken, await xlsx(many));
      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('2.000');
    });

    it('vai trò có drug.create nhưng KHÔNG có reference_catalog.manage: tên danh mục chưa có → lỗi dòng, không tạo gì', async () => {
      const code = `NM${tag}`;
      const res = await upload('preview', noManageToken, await xlsx([medicine(code)], [ingredient(code)]));
      expect(res.status).toBe(200);
      expect(res.body.data.validRows).toEqual([]);
      expect(res.body.data.newCatalogItems).toEqual([]);
      expect((res.body.data.errorRows as { reason: string }[]).some((e) => e.reason.includes('không có quyền tạo mới danh mục dùng chung'))).toBe(true);
    });

    it('bác sĩ (drug.read, không drug.create) → 403 ở preview và commit', async () => {
      const file = await xlsx([supply(`DR${tag}`)]);
      expect((await upload('preview', doctorToken, file)).status).toBe(403);
      expect((await upload('commit', doctorToken, file)).status).toBe(403);
    });
  });

  describe('nhập thật (commit) + xuất lại', () => {
    const baseCode = `IM${tag}`;

    it('commit: tạo mặt hàng đủ hoạt chất/quy đổi/giá bậc + danh mục mới; gõ tắt; vật tư không giá bậc', async () => {
      const med = medicine(`${baseCode}-M`, { shortcutCode: `S${tag}`.toLowerCase(), controlType: 'Gây nghiện', isPrescriptionOnly: 'Không', barcode: '893', minStockAlert: 10, maxStockAlert: 100 });
      const sup = supply(`${baseCode}-V`);
      const file = await xlsx(
        [med, sup],
        [ingredient(`${baseCode}-M`, `Hoạt chất-${tag}`, '62,5'), ingredient(`${baseCode}-M`, `Hoạt chất 2-${tag}`, 500)],
        [
          { code: `${baseCode}-M`, unit: `Vỉ-${tag}`, factor: 10, price: 12000 },
          { code: `${baseCode}-M`, unit: `Hộp-${tag}`, factor: 5, price: 60000 },
          { code: `${baseCode}-V`, unit: `Hộp-${tag}`, factor: 100, price: '' },
        ],
      );
      const res = await upload('commit', clinicAdminToken, file);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ createdCount: 2, duplicateCount: 0, errorCount: 0 });
      expect(res.body.data.newCatalogItemCount).toBeGreaterThanOrEqual(8);

      const list = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: baseCode }).set(authed(clinicAdminToken));
      const items = list.body.data.items as {
        code: string; itemType: string; controlType: string; isPrescriptionOnly: boolean; barcode: string | null; shortcutCode: string | null; unitPricingEnabled: boolean;
        defaultSellPrice: number; minStockAlert: number; baseUnitCode: string; manufacturerCode: string;
        ingredients: { strengthValue: number }[]; units: { unitCode: string; sortOrder: number; factorToUnitBelow: number; sellPrice: number | null }[];
      }[];
      const m = items.find((i) => i.code === `${baseCode}-M`)!;
      const v = items.find((i) => i.code === `${baseCode}-V`)!;
      expect(m).toMatchObject({ itemType: 'MEDICINE', controlType: 'NARCOTIC', isPrescriptionOnly: false, barcode: '893', shortcutCode: `s${tag}`, unitPricingEnabled: true, defaultSellPrice: 1500, minStockAlert: 10 });
      expect(m.ingredients.map((i) => i.strengthValue).sort((a, b) => a - b)).toEqual([62500, 500000]);
      expect(m.units.map((u) => [u.sortOrder, u.factorToUnitBelow, u.sellPrice])).toEqual([[0, 10, 12000], [1, 5, 60000]]);
      expect(v).toMatchObject({ itemType: 'SUPPLY', unitPricingEnabled: false, barcode: null, controlType: 'NORMAL' });
      expect(v.units).toHaveLength(1);
      expect(v.units[0]!.sellPrice).toBeNull();
      // Mã danh mục là mã THẬT do hệ thống sinh (không phải mã tạm), đúng danh mục.
      expect(m.baseUnitCode).toMatch(/^DV/);
      expect(m.manufacturerCode).toMatch(/^HS/);
      // Mã danh mục ngắn (DV00007...) lặp lại giữa các công ty — PHẢI lọc theo công ty, nếu không bắt nhầm đơn vị của công ty khác khi các spec chạy song song.
      const unitRow = await privileged.referenceCatalog.findFirst({ where: { tenantId: fixture.tenantA.id, category: 'UNIT', code: m.baseUnitCode } });
      expect(unitRow?.name).toBe(`Viên-${tag}`);
      // audit
      const audit = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: { in: ['drug.imported', 'drug.created'] } } });
      expect(audit.some((a) => a.action === 'drug.imported')).toBe(true);
      expect(audit.filter((a) => a.action === 'drug.created').length).toBeGreaterThanOrEqual(2);
    });

    it('nhập lại CÙNG file → cả 2 vào "Đã có sẵn", không tạo thêm gì (idempotent, không ghi đè)', async () => {
      const before = await privileged.referenceCatalog.count({ where: { name: { contains: tag } } });
      const file = await xlsx([medicine(`${baseCode}-M`, { name: 'TÊN KHÁC — không được ghi đè' }), supply(`${baseCode}-V`)], [ingredient(`${baseCode}-M`)]);
      const preview = await upload('preview', clinicAdminToken, file);
      expect(preview.body.data.duplicateRows.map((r: { code: string }) => r.code).sort()).toEqual([`${baseCode}-M`, `${baseCode}-V`]);
      expect(preview.body.data.validRows).toEqual([]);
      expect(preview.body.data.errorRows).toEqual([]);
      const commit = await upload('commit', clinicAdminToken, file);
      expect(commit.body.data).toMatchObject({ createdCount: 0, duplicateCount: 2, errorCount: 0, newCatalogItemCount: 0 });
      expect(await privileged.referenceCatalog.count({ where: { name: { contains: tag } } })).toBe(before);
      const m = await privileged.drug.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, code: `${baseCode}-M` } });
      expect(m.name).not.toContain('KHÁC');
    });

    it('gõ tắt trùng mặt hàng đã có trong hệ thống hoặc trùng trong file → lỗi dòng', async () => {
      const file = await xlsx([
        medicine(`SC1${tag}`, { shortcutCode: `S${tag}` }), // trùng IM...-M đã nhập (không phân biệt hoa thường)
        medicine(`SC2${tag}`, { shortcutCode: `n${tag}` }),
        medicine(`SC3${tag}`, { shortcutCode: `N${tag}` }), // trùng SC2 trong file
      ], [ingredient(`SC1${tag}`), ingredient(`SC2${tag}`), ingredient(`SC3${tag}`)]);
      const res = await upload('preview', clinicAdminToken, file);
      const reasons = (res.body.data.errorRows as { code: string; reason: string }[]).map((e) => `${e.code.replace(tag, '')}|${e.reason}`);
      expect(reasons.some((r) => r.startsWith('SC1|') && r.includes('đã được mặt hàng khác trong hệ thống dùng'))).toBe(true);
      expect(reasons.some((r) => r.startsWith('SC3|') && r.includes('trùng với mặt hàng ở dòng'))).toBe(true);
      expect(res.body.data.validRows.map((r: { code: string }) => r.code)).toEqual([`SC2${tag}`]);
    });

    it('commit file lẫn hợp lệ + lỗi → CHỈ nhập dòng hợp lệ; danh mục mới chỉ của mặt hàng hợp lệ', async () => {
      const file = await xlsx(
        [medicine(`MX1${tag}`), medicine(`MX2${tag}`, { price: 'x', manufacturer: `Hãng-CHI-LOI-${tag}` })],
        [ingredient(`MX1${tag}`), ingredient(`MX2${tag}`)],
      );
      const res = await upload('commit', clinicAdminToken, file);
      expect(res.body.data).toMatchObject({ createdCount: 1, errorCount: 1 });
      expect(await privileged.drug.count({ where: { tenantId: fixture.tenantA.id, code: `MX1${tag}` } })).toBe(1);
      expect(await privileged.drug.count({ where: { tenantId: fixture.tenantA.id, code: `MX2${tag}` } })).toBe(0);
      expect(await privileged.referenceCatalog.count({ where: { name: `Hãng-CHI-LOI-${tag}` } })).toBe(0);
    });

    it('nhập 300 mặt hàng trong 1 lần (1 transaction) thành công', async () => {
      const items = Array.from({ length: 300 }, (_, i) => supply(`BULK${tag}-${i}`));
      const res = await upload('commit', clinicAdminToken, await xlsx(items));
      expect(res.status).toBe(200);
      expect(res.body.data.createdCount).toBe(300);
      expect(await privileged.drug.count({ where: { tenantId: fixture.tenantA.id, code: { startsWith: `BULK${tag}-` } } })).toBe(300);
    }, 120_000);

    it('cách ly tenant: tenant B nhập CÙNG mã không bị coi là trùng với tenant A; danh mục RIÊNG theo tenant nên B phải tạo bản danh mục của chính mình (#230)', async () => {
      const code = `${baseCode}-M`;
      const file = await xlsx([medicine(code)], [ingredient(code)]);
      const res = await upload('preview', tenantBAdminToken, file);
      expect(res.body.data.duplicateRows).toEqual([]);
      expect(res.body.data.validRows.map((r: { code: string }) => r.code)).toEqual([code]);
      // Danh mục riêng theo tenant (#230): tên tenant A đã tạo KHÔNG hiện ở tenant B → B đòi tạo mới đủ bản của mình.
      expect(res.body.data.newCatalogItems).toHaveLength(8);
      const commit = await upload('commit', tenantBAdminToken, file);
      expect(commit.body.data.createdCount).toBe(1);
      expect(await privileged.drug.count({ where: { tenantId: fixture.tenantA.id, code } })).toBe(1);
      expect(await privileged.drug.count({ where: { tenantId: fixture.tenantB.id, code } })).toBe(1);
    });

    it('xuất Excel: đủ 3 sheet, tên danh mục (không phải mã), hàm lượng/giá bậc đúng, ghi audit; tenant B không thấy mặt hàng tenant A; nhập lại file xuất → toàn bộ "Đã có sẵn"', async () => {
      const res = await download('/api/v1/drugs/export', doctorToken); // drug.read là đủ
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('danh-muc-thuoc-vat-tu.xlsx');
      const wb = await loadWorkbook(res.body as Buffer);
      const sheet = wb.getWorksheet('Thuốc & Vật tư')!;
      expect(String(sheet.getCell(1, ITEM_COLUMNS.length + 1).value)).toBe('Trạng thái');
      let medRow = 0;
      sheet.eachRow((row, n) => {
        if (String(row.getCell(1).value) === `${baseCode}-M`) medRow = n;
      });
      expect(medRow).toBeGreaterThan(1);
      expect(String(sheet.getCell(medRow, 4).value)).toBe(`Viên-${tag}`); // Đơn vị cơ sở = TÊN
      expect(String(sheet.getCell(medRow, 3).value)).toBe('Thuốc');
      expect(String(sheet.getCell(medRow, col('controlType')).value)).toBe('Gây nghiện');
      expect(String(sheet.getCell(medRow, ITEM_COLUMNS.length + 1).value)).toBe('Đang dùng');
      const ing: number[] = [];
      wb.getWorksheet('Hoạt chất')!.eachRow((row) => {
        if (String(row.getCell(1).value) === `${baseCode}-M`) ing.push(Number(row.getCell(3).value));
      });
      expect(ing.sort((a, b) => a - b)).toEqual([62.5, 500]);
      const audit = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'drug.exported' } });
      expect(audit.length).toBeGreaterThanOrEqual(1);

      // Nhập lại đúng file vừa xuất → mọi mặt hàng đều là "Đã có sẵn".
      const again = await upload('preview', clinicAdminToken, res.body as Buffer);
      expect(again.status).toBe(200);
      expect(again.body.data.validRows).toEqual([]);
      expect(again.body.data.errorRows).toEqual([]);
      expect(again.body.data.duplicateRows.length).toBeGreaterThanOrEqual(2);

      // Tenant B chỉ xuất được mặt hàng của chính mình.
      const b = await download('/api/v1/drugs/export', tenantBAdminToken);
      const wbB = await loadWorkbook(b.body as Buffer);
      const codesB: string[] = [];
      wbB.getWorksheet('Thuốc & Vật tư')!.eachRow((row, n) => {
        if (n > 1) codesB.push(String(row.getCell(1).value));
      });
      expect(codesB).toEqual([`${baseCode}-M`]);
    });

    it('chuỗi quy đổi có tổng vượt 1.000.000 đơn vị cơ sở → lỗi dòng (luật chuỗi đơn vị #275 áp cho cả nhập Excel), mặt hàng không vào nhóm hợp lệ', async () => {
      const code = `CAP${tag}`;
      const file = await xlsx(
        [medicine(code)],
        [ingredient(code)],
        [
          { code, unit: `Vỉ-${tag}`, factor: 2000, price: '' },
          { code, unit: `Hộp-${tag}`, factor: 2000, price: '' },
        ],
      );
      const res = await upload('preview', clinicAdminToken, file);
      expect(res.status).toBe(200);
      expect(res.body.data.validRows).toEqual([]);
      const reasons = (res.body.data.errorRows as { code: string; reason: string }[]).filter((e) => e.code === code).map((e) => e.reason);
      expect(reasons).toContain('Tổng quy đổi ra đơn vị nhỏ nhất không được vượt 1.000.000.');
    });

    it('xuất công ty A rồi nhập sang công ty B: chuỗi quy đổi giữ đúng thứ tự bậc và hệ số (vòng xuất → nhập không đảo bậc)', async () => {
      const code = `RT${tag}`;
      const created = await upload(
        'commit',
        clinicAdminToken,
        await xlsx(
          [medicine(code)],
          [ingredient(code)],
          [
            { code, unit: `Vỉ-${tag}`, factor: 10, price: 12000 },
            { code, unit: `Hộp-${tag}`, factor: 5, price: 60000 },
          ],
        ),
      );
      expect(created.body.data.createdCount).toBe(1);

      const exported = await download('/api/v1/drugs/export', clinicAdminToken);
      expect(exported.status).toBe(200);
      const commitB = await upload('commit', tenantBAdminToken, exported.body as Buffer);
      expect(commitB.status).toBe(200);

      const inB = await privileged.drug.findFirstOrThrow({ where: { tenantId: fixture.tenantB.id, code }, include: { units: { where: { deletedAt: null }, orderBy: { sortOrder: 'asc' } } } });
      expect(inB.units.map((u) => [u.sortOrder, u.factorToUnitBelow, u.sellPrice === null ? null : Number(u.sellPrice)])).toEqual([[0, 10, 12000], [1, 5, 60000]]);
      // Tên đơn vị (không phải mã) khớp: bậc 0 là Vỉ, bậc 1 là Hộp ở danh mục của công ty B.
      const names = await Promise.all(inB.units.map((u) => privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantB.id, category: 'UNIT', code: u.unitCode } })));
      expect(names.map((n) => n.name)).toEqual([`Vỉ-${tag}`, `Hộp-${tag}`]);
    });

    it('lễ tân (có drug.read) xuất được; không token → 401', async () => {
      expect((await download('/api/v1/drugs/export', receptionistToken)).status).toBe(200);
      expect((await request(app.getHttpServer()).get('/api/v1/drugs/export')).status).toBe(401);
    });
  });

  describe('#297 — Vật tư y tế: Phân nhóm, Tính chất, Số đăng ký, Chỉ dùng nội bộ', () => {
    const reasonsOf = (body: { errorRows: { code: string; reason: string }[] }, code: string): string[] => body.errorRows.filter((e) => e.code === code).map((e) => e.reason);

    it('vật tư thiếu Phân nhóm VTYT hoặc Số đăng ký → lỗi từng dòng, không vào nhóm hợp lệ', async () => {
      const noGroup = `SG1${tag}`;
      const noReg = `SG2${tag}`;
      const res = await upload('preview', clinicAdminToken, await xlsx([supply(noGroup, { supplyGroup: '' }), supply(noReg, { registrationNumber: '' })]));
      expect(res.status).toBe(200);
      expect(res.body.data.validRows).toEqual([]);
      expect(reasonsOf(res.body.data, noGroup)).toContain('Thiếu Phân nhóm VTYT.');
      expect(reasonsOf(res.body.data, noReg).some((r) => r.includes('số đăng ký'))).toBe(true);
    });

    it('thuốc thiếu Số đăng ký vẫn báo lỗi như trước (Số đăng ký bắt buộc cả hai loại)', async () => {
      const code = `SG3${tag}`;
      const res = await upload('preview', clinicAdminToken, await xlsx([medicine(code, { registrationNumber: '' })], [ingredient(code)]));
      expect(res.body.data.validRows).toEqual([]);
      expect(reasonsOf(res.body.data, code).some((r) => r.includes('Số đăng ký'))).toBe(true);
    });

    it('"Tính chất sử dụng" sai chữ và "Chỉ dùng nội bộ" sai chữ → lỗi dòng', async () => {
      const a = `SG4${tag}`;
      const b = `SG5${tag}`;
      const res = await upload('preview', clinicAdminToken, await xlsx([supply(a, { supplyUsageNature: 'Dùng 2 lần' }), supply(b, { internalUseOnly: 'có lẽ' })]));
      expect(reasonsOf(res.body.data, a)).toContain('"Tính chất sử dụng" phải là Dùng 1 lần hoặc Tái sử dụng.');
      expect(reasonsOf(res.body.data, b)).toContain('"Chỉ dùng nội bộ" phải là Có hoặc Không.');
    });

    it('thiếu Giá bán: lỗi khi bán bình thường, được phép khi "Chỉ dùng nội bộ" = Có (cả thuốc lẫn vật tư)', async () => {
      const sell = `NB1${tag}`;
      const internalSupply = `NB2${tag}`;
      const internalMed = `NB3${tag}`;
      const res = await upload(
        'preview',
        clinicAdminToken,
        await xlsx([supply(sell, { price: '' }), supply(internalSupply, { price: '', internalUseOnly: 'Có' }), medicine(internalMed, { price: '', internalUseOnly: 'Có' })], [ingredient(internalMed)]),
      );
      expect(reasonsOf(res.body.data, sell).some((r) => r.startsWith('Thiếu Giá bán'))).toBe(true);
      expect(res.body.data.validRows.map((r: { code: string }) => r.code).sort()).toEqual([internalSupply, internalMed].sort());
    });

    it('commit vật tư đầy đủ: lưu Phân nhóm (danh mục SUPPLY_GROUP), Tính chất, nước SX, bảo quản, vị trí, mã vạch, số ĐK, cờ nội bộ; giá để trống', async () => {
      const full = `FV${tag}`;
      const internal = `FI${tag}`;
      const file = await xlsx([
        supply(full, { supplyGroup: `Nhóm mới-${tag}`, supplyUsageNature: 'Tái sử dụng', country: `Đức-${tag}`, storageCondition: `Khô ráo-${tag}`, storageLocation: `Tủ C-${tag}`, barcode: '8936001234567', nationalCode: 'N01.01.010' }),
        supply(internal, { supplyGroup: `Nhóm mới-${tag}`, price: '', internalUseOnly: 'Có', supplyUsageNature: 'Dùng 1 lần' }),
      ]);
      const preview = await upload('preview', clinicAdminToken, file);
      expect(preview.body.data.errorRows).toEqual([]);
      expect((preview.body.data.newCatalogItems as { category: string }[]).some((n) => n.category === 'SUPPLY_GROUP')).toBe(true);

      const res = await upload('commit', clinicAdminToken, file);
      expect(res.body.data).toMatchObject({ createdCount: 2, errorCount: 0 });
      const f = await privileged.drug.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, code: full } });
      const i = await privileged.drug.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, code: internal } });
      expect(f).toMatchObject({ itemType: 'SUPPLY', supplyUsageNature: 'REUSABLE', internalUseOnly: false, registrationNumber: 'VTYT-1', barcode: '8936001234567', nationalCode: 'N01.01.010' });
      expect(Number(f.defaultSellPrice)).toBe(1200);
      expect(i).toMatchObject({ supplyUsageNature: 'SINGLE_USE', internalUseOnly: true });
      expect(i.defaultSellPrice).toBeNull();
      const group = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category: 'SUPPLY_GROUP', code: f.drugGroupCode! } });
      expect(group.name).toBe(`Nhóm mới-${tag}`);
      for (const [category, code, name] of [
        ['COUNTRY_OF_ORIGIN', f.countryOfOrigin, `Đức-${tag}`],
        ['STORAGE_CONDITION', f.storageConditions, `Khô ráo-${tag}`],
        ['STORAGE_LOCATION', f.storageLocation, `Tủ C-${tag}`],
      ] as const) {
        const row = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category, code: code! } });
        expect(row.name).toBe(name);
      }
    });

    it('vật tư để trống "Tính chất sử dụng" → giữ "chưa phân loại" (không tự điền Dùng 1 lần, #297 bổ sung 4); thuốc không có tính chất', async () => {
      const blank = `TC1${tag}`;
      const med = `TC2${tag}`;
      const res = await upload('commit', clinicAdminToken, await xlsx([supply(blank), medicine(med)], [ingredient(med)]));
      expect(res.body.data).toMatchObject({ createdCount: 2, errorCount: 0 });
      const s = await privileged.drug.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, code: blank } });
      const m = await privileged.drug.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, code: med } });
      expect(s.supplyUsageNature).toBeNull();
      expect(m.supplyUsageNature).toBeNull();
    });

    it('xuất Excel ghi Phân nhóm VTYT (tên) / Tính chất / Chỉ dùng nội bộ đúng cột, thuốc để trống cột vật tư; nhập file xuất sang công ty B giữ nguyên các trường', async () => {
      const exported = await download('/api/v1/drugs/export', clinicAdminToken);
      const sheet = (await loadWorkbook(exported.body as Buffer)).getWorksheet('Thuốc & Vật tư')!;
      let row = 0;
      sheet.eachRow((r, n) => {
        if (String(r.getCell(1).value) === `FI${tag}`) row = n;
      });
      expect(row).toBeGreaterThan(1);
      expect(String(sheet.getCell(row, col('supplyGroup')).value)).toBe(`Nhóm mới-${tag}`);
      expect(String(sheet.getCell(row, col('supplyUsageNature')).value)).toBe('Dùng 1 lần');
      expect(String(sheet.getCell(row, col('internalUseOnly')).value)).toBe('Có');
      expect(String(sheet.getCell(row, col('drugGroup')).value ?? '')).toBe('');

      const commitB = await upload('commit', tenantBAdminToken, exported.body as Buffer);
      expect(commitB.status).toBe(200);
      const inB = await privileged.drug.findFirstOrThrow({ where: { tenantId: fixture.tenantB.id, code: `FI${tag}` } });
      expect(inB).toMatchObject({ itemType: 'SUPPLY', internalUseOnly: true, supplyUsageNature: 'SINGLE_USE' });
      const groupB = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantB.id, category: 'SUPPLY_GROUP', code: inB.drugGroupCode! } });
      expect(groupB.name).toBe(`Nhóm mới-${tag}`);
    });
  });

  describe('#267 — Cho phép chia nhỏ + Cách kê liều (file mẫu Thuốc & Vật tư)', () => {
    const code = `DS${tag}`;

    it('commit đọc 4 cột mới: Không chia nhỏ, Khi cần, đơn vị liều ml + 60 ml/đơn vị; để trống → chia nhỏ được + Theo buổi, không đơn vị liều', async () => {
      const file = await xlsx(
        [medicine(`${code}-A`, { isSplittable: 'Không', doseMode: 'Khi cần', doseUnit: `ml-${tag}`, dosePerBaseUnit: 60 }), medicine(`${code}-B`)],
        [ingredient(`${code}-A`), ingredient(`${code}-B`)],
      );
      const res = await upload('commit', clinicAdminToken, file);
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ createdCount: 2, errorCount: 0 });

      const list = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: code }).set(authed(clinicAdminToken));
      const items = list.body.data.items as { code: string; isSplittable: boolean; doseMode: string; doseUnitCode: string | null; dosePerBaseUnit: number | null }[];
      const a = items.find((i) => i.code === `${code}-A`)!;
      const b = items.find((i) => i.code === `${code}-B`)!;
      expect(a).toMatchObject({ isSplittable: false, doseMode: 'AS_NEEDED', dosePerBaseUnit: 60 });
      expect(a.doseUnitCode).toBeTruthy();
      expect(b).toMatchObject({ isSplittable: true, doseMode: 'SCHEDULED', doseUnitCode: null, dosePerBaseUnit: null });
    });

    it('file xuất có đủ 4 cột với đúng giá trị (nhập lại được)', async () => {
      const exported = await download('/api/v1/drugs/export', clinicAdminToken);
      expect(exported.status).toBe(200);
      const wb = await loadWorkbook(exported.body as Buffer);
      const sheet = wb.getWorksheet('Thuốc & Vật tư')!;
      const head: Record<string, number> = {};
      sheet.getRow(1).eachCell((cell, col) => {
        head[String(cell.value).replace(/\s*[*(].*$/, '').trim()] = col;
      });
      let row: ExcelJS.Row | undefined;
      sheet.eachRow((r, n) => {
        if (n > 1 && String(r.getCell(1).value) === `${code}-A`) row = r;
      });
      expect(row).toBeDefined();
      expect(String(row!.getCell(head['Cho phép chia nhỏ']!).value)).toBe('Không');
      expect(String(row!.getCell(head['Cách kê liều']!).value)).toBe('Khi cần');
      expect(String(row!.getCell(head['Đơn vị liều']!).value)).toBe(`ml-${tag}`);
      expect(Number(row!.getCell(head['Mỗi đơn vị cơ sở chứa']!).value)).toBe(60);
    });

    it('báo đúng cột khi giá trị sai: chia nhỏ, cách kê liều, dung tích chữ, đơn vị liều thiếu dung tích, dung tích không bội của ¼', async () => {
      const items = [
        medicine(`${code}-E1`, { isSplittable: 'có lẽ' }),
        medicine(`${code}-E2`, { doseMode: 'Mỗi ngày' }),
        medicine(`${code}-E3`, { dosePerBaseUnit: 'abc' }),
        medicine(`${code}-E4`, { doseUnit: `ml-${tag}` }),
        medicine(`${code}-E5`, { doseUnit: `ml-${tag}`, dosePerBaseUnit: 2.3 }),
      ];
      const res = await upload('preview', clinicAdminToken, await xlsx(items, items.map((i) => ingredient(String(i.code)))));
      expect(res.status).toBe(200);
      const errors = res.body.data.errorRows as { code: string; column?: string; reason: string }[];
      const forCode = (suffix: string) => errors.filter((e) => e.code === `${code}-${suffix}`);
      expect(forCode('E1').some((e) => e.column === 'Cho phép chia nhỏ' && e.reason.includes('Có hoặc Không'))).toBe(true);
      expect(forCode('E2').some((e) => e.column === 'Cách kê liều' && e.reason.includes('Theo buổi hoặc Khi cần'))).toBe(true);
      expect(forCode('E3').some((e) => e.column === 'Mỗi đơn vị cơ sở chứa')).toBe(true);
      expect(forCode('E4').length).toBeGreaterThan(0);
      expect(forCode('E5').some((e) => e.reason.includes('¼'))).toBe(true);
      expect(res.body.data.validRows).toEqual([]);
    });
  });

  describe('#306 GĐ7 — sheet "Liều mẫu"', () => {
    const code = `LM${tag}`;
    const preset = (c: string, name: string, morning: string | number = '', noon: string | number = '', afternoon: string | number = '', evening: string | number = ''): ImportRecord => ({ code: c, name, morning, noon, afternoon, evening });

    it('commit: lưu nhóm liều (thứ tự theo file, số thập phân dấu phẩy, ô trống = 0); thuốc không có dòng liều mẫu → không có nhóm nào', async () => {
      const file = await xlsx(
        [medicine(`${code}-A`), medicine(`${code}-B`)],
        [ingredient(`${code}-A`), ingredient(`${code}-B`)],
        [],
        [preset(`${code}-A`, 'Người lớn', 1, '', '', 1), preset(`${code}-A`, 'Trẻ em', '0,5', '', '', '0,5'), preset(`${code}-A`, 'Trẻ nhỏ', 0.25, 0.25, 0.25, 0.25)],
      );
      const res = await upload('commit', clinicAdminToken, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ createdCount: 2, errorCount: 0 });

      const list = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: code }).set(authed(clinicAdminToken));
      const items = list.body.data.items as { code: string; dosePresets: { name: string; doseMorning: number; doseNoon: number; doseAfternoon: number; doseEvening: number }[] }[];
      const a = items.find((i) => i.code === `${code}-A`)!;
      const b = items.find((i) => i.code === `${code}-B`)!;
      expect(a.dosePresets.map((p) => [p.name, p.doseMorning, p.doseNoon, p.doseAfternoon, p.doseEvening])).toEqual([
        ['Người lớn', 1, 0, 0, 1],
        ['Trẻ em', 0.5, 0, 0, 0.5],
        ['Trẻ nhỏ', 0.25, 0.25, 0.25, 0.25],
      ]);
      expect(b.dosePresets).toEqual([]);
    });

    it('file xuất có sheet "Liều mẫu" đúng giá trị; nhập lại file xuất → toàn bộ "Đã có sẵn"; nhập sang công ty B giữ nguyên nhóm liều', async () => {
      const exported = await download('/api/v1/drugs/export', clinicAdminToken);
      const wb = await loadWorkbook(exported.body as Buffer);
      expect(wb.worksheets.map((w) => w.name)).toEqual(['Thuốc & Vật tư', 'Hoạt chất', 'Quy đổi đơn vị', 'Liều mẫu', 'Quy tắc liều']);
      const rows: string[][] = [];
      wb.getWorksheet('Liều mẫu')!.eachRow((r, n) => {
        if (n > 1 && String(r.getCell(1).value).startsWith(`${code}-A`)) rows.push([2, 3, 4, 5, 6].map((c) => String(r.getCell(c).value ?? '')));
      });
      expect(rows).toEqual([['Người lớn', '1', '', '', '1'], ['Trẻ em', '0.5', '', '', '0.5'], ['Trẻ nhỏ', '0.25', '0.25', '0.25', '0.25']]);

      const again = await upload('preview', clinicAdminToken, exported.body as Buffer);
      expect(again.body.data.errorRows).toEqual([]);
      expect(again.body.data.validRows).toEqual([]);

      const asB = await upload('commit', tenantBAdminToken, exported.body as Buffer);
      expect(asB.status, JSON.stringify(asB.body)).toBe(200);
      const listB = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: code }).set(authed(tenantBAdminToken));
      const aB = (listB.body.data.items as { code: string; dosePresets: { name: string }[] }[]).find((i) => i.code === `${code}-A`)!;
      expect(aB.dosePresets.map((p) => p.name)).toEqual(['Người lớn', 'Trẻ em', 'Trẻ nhỏ']);
      // Công ty A không bị ảnh hưởng.
      const listA = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: code }).set(authed(clinicAdminToken));
      expect((listA.body.data.items as { code: string; dosePresets: unknown[] }[]).find((i) => i.code === `${code}-A`)!.dosePresets).toHaveLength(3);
    });

    it('báo đúng sheet/cột/dòng khi sai: liều không bội của ¼, chữ, toàn 0, tên trống, tên lặp, vật tư, mã không có, quá 8 nhóm', async () => {
      const m = `${code}-E`;
      const nine = Array.from({ length: 9 }, (_, i) => preset(m, `Nhóm ${i + 1}`, 1));
      const file = await xlsx(
        [medicine(m), medicine(`${m}2`), supply(`${m}S`)],
        [ingredient(m), ingredient(`${m}2`)],
        [],
        [
          preset(`${m}2`, 'A', 0.3),
          preset(`${m}2`, 'B', 'abc'),
          preset(`${m}2`, 'C', 0, 0, 0, 0),
          preset(`${m}2`, '', 1),
          preset(`${m}2`, 'D', 1),
          preset(`${m}2`, 'd', 1),
          preset(`${m}S`, 'Vật tư', 1),
          preset(`${code}-KHONG-CO`, 'X', 1),
          ...nine,
        ],
      );
      const res = await upload('preview', clinicAdminToken, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const errors = res.body.data.errorRows as { sheet: string; rowNumber: number; code: string; column?: string; reason: string }[];
      const on = (c: string) => errors.filter((e) => e.sheet === 'Liều mẫu' && e.code === c);
      expect(on(`${m}2`).map((e) => [e.rowNumber, e.column])).toEqual(
        expect.arrayContaining([
          [2, 'Sáng'], // 0,3 không phải bội của ¼
          [3, 'Sáng'], // chữ
          [4, 'Sáng'], // toàn 0 → lỗi gắn cột đầu
          [5, 'Tên nhóm'], // tên trống
          [7, 'Tên nhóm'], // "d" lặp "D"
        ]),
      );
      expect(on(`${m}2`).find((e) => e.rowNumber === 2)!.reason).toContain('¼');
      expect(on(`${m}2`).find((e) => e.rowNumber === 7)!.reason).toContain('bị lặp');
      expect(on(`${m}S`)[0]!.reason).toContain('Vật tư y tế không có liều mẫu');
      expect(errors.find((e) => e.code === `${code}-KHONG-CO` && e.sheet === 'Liều mẫu')!.reason).toContain('Mã thuốc không có');
      expect(on(m).some((e) => e.reason.includes('tối đa 8 nhóm'))).toBe(true);
      expect(res.body.data.validRows).toEqual([]);
    });

    it('vai trò chỉ xem (bác sĩ) vẫn bị chặn như cũ; mặt hàng đã có sẵn: dòng Liều mẫu của nó bị bỏ qua, không ghi đè', async () => {
      expect((await upload('preview', doctorToken, await xlsx([medicine(`${code}-A`)], [ingredient(`${code}-A`)]))).status).toBe(403);
      const res = await upload('commit', clinicAdminToken, await xlsx([medicine(`${code}-A`)], [ingredient(`${code}-A`)], [], [preset(`${code}-A`, 'Nhóm mới', 2)]));
      expect(res.body.data).toMatchObject({ createdCount: 0, duplicateCount: 1 });
      const list = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: code }).set(authed(clinicAdminToken));
      const a = (list.body.data.items as { code: string; dosePresets: { name: string }[] }[]).find((i) => i.code === `${code}-A`)!;
      expect(a.dosePresets.map((p) => p.name)).toEqual(['Người lớn', 'Trẻ em', 'Trẻ nhỏ']);
    });
  });

  describe('#336 — Excel quy tắc liều: sheet "Quy tắc liều" + 3 cột kiểm soát liều ở sheet "Thuốc & Vật tư"', () => {
    const code = `QT${tag}`;
    const STRENGTH = { doseStrengthMg: 500, doseStrengthPer: 1 };
    const [N, E1, E2, E3, E4, E5] = ['N', 'E1', 'E2', 'E3', 'E4', 'E5'].map((s) => `${code}-${s}`) as [string, string, string, string, string, string];

    /** Quy tắc mặc định "Trẻ nhỏ": từ 1 tháng đến dưới 12 tuổi, mg/kg/lần 10–15. */
    const rule = (c: string, label: string, overrides: ImportRecord = {}): ImportRecord => ({
      code: c, label, ageFrom: 1, ageFromUnit: 'tháng', ageTo: 12, ageToUnit: 'tuổi', kind: 'mg/kg/lần', doseLow: 10, doseHigh: 15, ...overrides,
    });
    const newborn = (c: string): ImportRecord => ({ code: c, label: 'Sơ sinh', ageTo: 1, ageToUnit: 'tháng', kind: 'Không dùng' });
    const preset = (c: string, name: string, morning: number): ImportRecord => ({ code: c, name, morning, noon: '', afternoon: '', evening: '' });

    type RuleRow = {
      label: string;
      ageFrom: { value: number; unit: string } | null;
      ageTo: { value: number; unit: string } | null;
      kind: string;
      doseLow: number | null;
      doseHigh: number | null;
      dosesPerDayMax: number | null;
      minIntervalHours: number | null;
      maxPerDay: number | null;
    };
    type DrugRow = { id: string; code: string; doseStrengthMg: number | null; doseStrengthPer: number | null; doseStep: number; dosePresets: { name: string; doseMorning: number }[]; doseRules: RuleRow[] };
    const readDrugs = async (token: string): Promise<Map<string, DrugRow>> => {
      const res = await request(app.getHttpServer()).get('/api/v1/drugs').query({ q: code }).set(authed(token));
      return new Map((res.body.data.items as DrugRow[]).map((d) => [d.code, d]));
    };
    const labels = (d: DrugRow | undefined): string[] => (d?.doseRules ?? []).map((r) => r.label);

    it('thuốc MỚI: hàm lượng + bước 0,1 + 2 quy tắc + liều mẫu 4,1 → preview đếm đúng, commit lưu đủ, đọc lại qua GET /drugs', async () => {
      const file = await xlsx(
        [medicine(N, { ...STRENGTH, doseStep: '0,1' })],
        [ingredient(N)],
        [],
        [preset(N, 'Siro', 4.1)],
        [rule(N, 'Trẻ nhỏ', { minIntervalHours: 4, dosesPerDayMax: 4, maxPerDay: 60 }), newborn(N)],
      );
      const preview = await upload('preview', clinicAdminToken, file);
      expect(preview.status, JSON.stringify(preview.body)).toBe(200);
      expect(preview.body.data.errorRows).toEqual([]);
      expect(preview.body.data.validRows).toMatchObject([{ code: N, doseRuleCount: 2 }]);
      expect(preview.body.data.doseUpdateRows).toEqual([]);

      const res = await upload('commit', clinicAdminToken, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ createdCount: 1, errorCount: 0, doseUpdatedCount: 0 });

      const d = (await readDrugs(clinicAdminToken)).get(N)!;
      expect([d.doseStrengthMg, d.doseStrengthPer, d.doseStep]).toEqual([500, 1, 0.1]);
      expect(d.dosePresets.map((p) => [p.name, p.doseMorning])).toEqual([['Siro', 4.1]]);
      expect(labels(d)).toEqual(['Trẻ nhỏ', 'Sơ sinh']);
      expect(d.doseRules[0]).toMatchObject({
        ageFrom: { value: 1, unit: 'MONTH' }, ageTo: { value: 12, unit: 'YEAR' }, kind: 'PER_KG_PER_DOSE', doseLow: 10, doseHigh: 15, minIntervalHours: 4, dosesPerDayMax: 4, maxPerDay: 60,
      });
      expect(d.doseRules[1]).toMatchObject({ ageFrom: null, ageTo: { value: 1, unit: 'MONTH' }, kind: 'CONTRAINDICATED' });
    });

    it('thuốc ĐÃ CÓ: ô trống giữ nguyên; có dòng quy tắc thì thay CẢ BỘ; chỉ bước / chỉ hàm lượng thì giữ quy tắc cũ; preview + commit đếm đúng', async () => {
      const seed = await xlsx(
        [E1, E2, E3, E4].map((c) => medicine(c, STRENGTH)).concat(medicine(E5)),
        [E1, E2, E3, E4, E5].map((c) => ingredient(c)),
        [],
        [],
        [E1, E2, E3, E4].map((c) => rule(c, 'Cũ')),
      );
      expect((await upload('commit', clinicAdminToken, seed)).body.data).toMatchObject({ createdCount: 5, errorCount: 0 });

      const again = await xlsx(
        [
          medicine(E1), // mọi ô kiểm soát liều trống, không dòng quy tắc → không đổi gì
          medicine(E2), // có dòng quy tắc → thay cả bộ, hàm lượng cũ giữ nguyên
          medicine(E3, { doseStep: '½' }), // chỉ đổi bước
          medicine(E4, { doseStrengthMg: 250, doseStrengthPer: 5 }), // chỉ đổi hàm lượng
          medicine(E5),
        ],
        [E1, E2, E3, E4, E5].map((c) => ingredient(c)),
        [],
        [],
        [
          rule(E2, 'Mới A', { ageFrom: '', ageFromUnit: '', ageTo: 2, ageToUnit: 'tuổi' }),
          rule(E2, 'Mới B', { ageFrom: 2, ageFromUnit: 'tuổi', kind: 'mg/kg/ngày', doseLow: 30, doseHigh: 50 }),
        ],
      );
      const preview = await upload('preview', clinicAdminToken, again);
      expect(preview.status, JSON.stringify(preview.body)).toBe(200);
      expect(preview.body.data.errorRows).toEqual([]);
      expect(preview.body.data.validRows).toEqual([]);
      expect(preview.body.data.duplicateRows).toHaveLength(5);
      expect((preview.body.data.doseUpdateRows as { code: string; doseRuleCount: number }[]).map((r) => [r.code, r.doseRuleCount])).toEqual([[E2, 2], [E3, 0], [E4, 0]]);

      const res = await upload('commit', clinicAdminToken, again);
      expect(res.body.data).toMatchObject({ createdCount: 0, duplicateCount: 5, doseUpdatedCount: 3, errorCount: 0 });

      const drugs = await readDrugs(clinicAdminToken);
      expect(labels(drugs.get(E1))).toEqual(['Cũ']);
      expect(drugs.get(E1)).toMatchObject({ doseStrengthMg: 500, doseStep: 0.25 });
      expect(labels(drugs.get(E2))).toEqual(['Mới A', 'Mới B']);
      expect(drugs.get(E2)).toMatchObject({ doseStrengthMg: 500, doseStrengthPer: 1 });
      expect(drugs.get(E3)).toMatchObject({ doseStep: 0.5, doseStrengthMg: 500 });
      expect(labels(drugs.get(E3))).toEqual(['Cũ']);
      expect(drugs.get(E4)).toMatchObject({ doseStrengthMg: 250, doseStrengthPer: 5, doseStep: 0.25 });
      expect(labels(drugs.get(E4))).toEqual(['Cũ']);

      // Nhật ký: chỉ thuốc thật sự được cập nhật mới có `drug.dose_control_imported` (E1 không đổi gì thì không có).
      const changedIds = [E2, E3, E4].map((c) => drugs.get(c)!.id);
      const logs = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'drug.dose_control_imported', entityId: { in: [...changedIds, drugs.get(E1)!.id] } } });
      expect(logs.map((l) => l.entityId).sort()).toEqual([...changedIds].sort());
    });

    it('xuất Excel có đủ 3 cột + sheet "Quy tắc liều"; nhập lại file xuất không lỗi; nhập sang công ty B giữ nguyên; công ty B cập nhật KHÔNG đụng công ty A', async () => {
      const exported = (await download('/api/v1/drugs/export', clinicAdminToken)).body as Buffer;
      const wb = await loadWorkbook(exported);
      let itemRow: ExcelJS.Row | undefined;
      wb.getWorksheet('Thuốc & Vật tư')!.eachRow((r, n) => {
        if (n > 1 && String(r.getCell(col('code')).value) === N) itemRow = r;
      });
      expect([col('doseStrengthMg'), col('doseStrengthPer'), col('doseStep')].map((c) => String(itemRow!.getCell(c).value))).toEqual(['500', '1', '0,1']);
      const rulesByCode = new Map<string, string[]>();
      wb.getWorksheet('Quy tắc liều')!.eachRow((r, n) => {
        const c = String(r.getCell(1).value ?? '');
        if (n > 1 && c.startsWith(`${code}-`)) rulesByCode.set(c, [...(rulesByCode.get(c) ?? []), String(r.getCell(2).value ?? '')]);
      });
      expect(rulesByCode.get(N)).toEqual(['Trẻ nhỏ', 'Sơ sinh']);
      expect(rulesByCode.get(E1)).toEqual(['Cũ']);
      expect(rulesByCode.get(E2)).toEqual(['Mới A', 'Mới B']);

      // Nhập lại file xuất vào chính công ty A: không lỗi, không tạo mới; thuốc có quy tắc được coi là "cập nhật" (thay bằng đúng bộ đang có).
      const again = await upload('preview', clinicAdminToken, exported);
      expect(again.body.data.errorRows).toEqual([]);
      expect(again.body.data.validRows).toEqual([]);
      expect((again.body.data.doseUpdateRows as { code: string }[]).map((r) => r.code)).toEqual(expect.arrayContaining([N, E1, E2]));

      const asB = await upload('commit', tenantBAdminToken, exported);
      expect(asB.status, JSON.stringify(asB.body)).toBe(200);
      expect(asB.body.data.errorCount).toBe(0);
      const inB = (await readDrugs(tenantBAdminToken)).get(N)!;
      expect([inB.doseStrengthMg, inB.doseStrengthPer, inB.doseStep]).toEqual([500, 1, 0.1]);
      expect(labels(inB)).toEqual(['Trẻ nhỏ', 'Sơ sinh']);
      expect(inB.dosePresets.map((p) => p.name)).toEqual(['Siro']);

      // Công ty B đổi quy tắc của thuốc cùng mã → chỉ công ty B đổi.
      const updateB = await upload('commit', tenantBAdminToken, await xlsx([medicine(N)], [ingredient(N)], [], [], [rule(N, 'Chỉ ở B')]));
      expect(updateB.body.data).toMatchObject({ createdCount: 0, doseUpdatedCount: 1 });
      expect(labels((await readDrugs(tenantBAdminToken)).get(N))).toEqual(['Chỉ ở B']);
      expect(labels((await readDrugs(clinicAdminToken)).get(N))).toEqual(['Trẻ nhỏ', 'Sơ sinh']);
    });

    it('báo đúng sheet/cột/dòng khi sai: chồng khoảng tuổi (nêu hai nhóm), thiếu hàm lượng, đơn vị tuổi lạ, thiếu số tuổi, kiểu liều lạ, vật tư, > 12 quy tắc, mã có sẵn nhưng thiếu ở sheet 1, mã không có', async () => {
      const [OV, NS, BD, SP, MN, SB] = ['OV', 'NS', 'BD', 'SP', 'MN', 'SB'].map((s) => `${code}-${s}`) as [string, string, string, string, string, string];
      const thirteen = Array.from({ length: 13 }, (_, i) => rule(MN, `Nhóm ${i + 1}`));
      const file = await xlsx(
        [
          medicine(OV, STRENGTH),
          medicine(NS),
          medicine(BD, STRENGTH),
          supply(SP),
          medicine(MN, STRENGTH),
          medicine(SB, { doseStrengthMg: 500, doseStep: 'abc' }),
          medicine(E5), // đã có, chưa khai hàm lượng
          medicine(E2), // đã có
        ],
        [OV, NS, BD, MN, SB, E5, E2].map((c) => ingredient(c)),
        [],
        [],
        [
          rule(OV, 'Nhóm A', { ageTo: 5 }), // dòng 2
          rule(OV, 'Nhóm B', { ageFrom: 3, ageFromUnit: 'tuổi' }), // dòng 3: 3–12 tuổi chồng 1 tháng–5 tuổi
          rule(NS, 'Không có hàm lượng'), // dòng 4
          rule(BD, 'Đơn vị lạ', { ageFromUnit: 'giờ' }), // dòng 5
          rule(BD, 'Thiếu số', { ageFrom: '' }), // dòng 6
          rule(BD, 'Kiểu lạ', { kind: 'abc' }), // dòng 7
          rule(SP, 'Vật tư'), // dòng 8
          rule(N, 'Chỉ có dòng quy tắc'), // dòng 9: mã đã có trong hệ thống nhưng không có ở sheet 1
          rule(`${code}-KHONG-CO`, 'X'), // dòng 10
          rule(E5, 'Chưa có hàm lượng'), // dòng 11
          rule(E2, 'Chồng A', { ageFrom: '', ageFromUnit: '', ageTo: 5 }), // dòng 12
          rule(E2, 'Chồng B', { ageFrom: 3, ageFromUnit: 'tuổi' }), // dòng 13
          ...thirteen, // dòng 14–26
        ],
      );
      const res = await upload('preview', clinicAdminToken, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const errors = res.body.data.errorRows as { sheet: string; rowNumber: number; code: string; column?: string; reason: string }[];
      const onRules = (c: string) => errors.filter((e) => e.sheet === 'Quy tắc liều' && e.code === c);

      expect(onRules(OV).map((e) => e.rowNumber)).toEqual([2]);
      expect(onRules(OV)[0]!.reason).toMatch(/Nhóm A.*Nhóm B/);
      expect(onRules(NS).map((e) => e.rowNumber)).toEqual([4]);
      expect(onRules(NS)[0]!.reason).toContain('hàm lượng');
      expect(onRules(BD).map((e) => [e.rowNumber, e.column])).toEqual([[5, 'Đơn vị tuổi từ'], [6, 'Tuổi từ'], [7, 'Kiểu liều']]);
      expect(onRules(BD)[1]!.reason).toContain('Thiếu số tuổi');
      expect(onRules(SP)[0]!.reason).toContain('Vật tư y tế không có quy tắc liều');
      expect(onRules(N)[0]!.reason).toContain('đã có trong hệ thống');
      expect(onRules(`${code}-KHONG-CO`)[0]!.reason).toContain('Mã thuốc không có');
      expect(onRules(E5)[0]!.reason).toContain('hàm lượng');
      expect(onRules(E2).map((e) => e.rowNumber)).toEqual([12]);
      expect(onRules(E2)[0]!.reason).toMatch(/Chồng A.*Chồng B/);
      expect(onRules(MN).map((e) => [e.rowNumber, e.reason.includes('tối đa 12')])).toEqual([[26, true]]);
      const onItems = errors.filter((e) => e.sheet === 'Thuốc & Vật tư' && e.code === SB).map((e) => e.column);
      expect(onItems).toEqual(expect.arrayContaining(['Hàm lượng trong mỗi', 'Bước liều']));

      // Mặt hàng lỗi không được nhập/cập nhật gì.
      expect(res.body.data.validRows).toEqual([]);
      expect(res.body.data.doseUpdateRows).toEqual([]);
    });

    it('liều mẫu kiểm theo Bước liều của thuốc: 4,1 chỉ hợp lệ khi bước 0,1; lưới ¼ luôn hợp lệ (kể cả ở bước 0,1); bước ½ không nhận 0,3', async () => {
      const [S1, S2, S3, S4] = ['S1', 'S2', 'S3', 'S4'].map((s) => `${code}-${s}`) as [string, string, string, string];
      const file = await xlsx(
        [medicine(S1, { doseStep: '0,1' }), medicine(S2), medicine(S3, { doseStep: '½' }), medicine(S4, { doseStep: '0,1' })],
        [S1, S2, S3, S4].map((c) => ingredient(c)),
        [],
        [preset(S1, 'Siro', 4.1), preset(S2, 'Siro', 4.1), preset(S3, 'Lẻ', 0.3), preset(S4, 'Phần tư', 0.25)],
      );
      const res = await upload('preview', clinicAdminToken, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect((res.body.data.validRows as { code: string }[]).map((r) => r.code)).toEqual([S1, S4]);
      const errors = res.body.data.errorRows as { sheet: string; code: string; column?: string }[];
      expect(errors.filter((e) => e.sheet === 'Liều mẫu').map((e) => [e.code, e.column])).toEqual([[S2, 'Sáng'], [S3, 'Sáng']]);
    });

    it('thiếu quyền sửa thuốc (chỉ có drug.create): cập nhật thuốc CÓ SẴN bị báo lỗi và không ghi gì; thuốc có sẵn không kèm dữ liệu liều và thuốc MỚI kèm quy tắc vẫn nhập được', async () => {
      const fresh = `${code}-Q`;
      const file = await xlsx(
        [medicine(E1, { doseStep: '½' }), medicine(E3), medicine(fresh, STRENGTH)],
        [E1, E3, fresh].map((c) => ingredient(c)),
        [],
        [],
        [rule(fresh, 'Mới hoàn toàn'), rule(E3, 'Thay thế')],
      );
      const preview = await upload('preview', noManageToken, file);
      expect(preview.status, JSON.stringify(preview.body)).toBe(200);
      const errors = preview.body.data.errorRows as { sheet: string; code: string; reason: string }[];
      // E1 (đổi bước) và E3 (có dòng quy tắc) bị chặn, mỗi thuốc đúng một lỗi, nêu rõ quyền sửa thuốc.
      expect(errors.map((e) => e.code).sort()).toEqual([E1, E3].sort());
      expect(errors.every((e) => e.reason.includes('quyền sửa thuốc'))).toBe(true);
      expect(preview.body.data.doseUpdateRows).toEqual([]);
      expect((preview.body.data.validRows as { code: string }[]).map((r) => r.code)).toEqual([fresh]);

      const res = await upload('commit', noManageToken, file);
      expect(res.body.data).toMatchObject({ createdCount: 1, doseUpdatedCount: 0 });
      const drugs = await readDrugs(clinicAdminToken);
      expect(labels(drugs.get(fresh))).toEqual(['Mới hoàn toàn']);
      expect(drugs.get(E1)?.doseStep).toBe(0.25); // không đổi
      expect(labels(drugs.get(E3))).toEqual(['Cũ']); // không đổi

      // Thuốc có sẵn mà file không mang dữ liệu liều → như cũ: "Đã có sẵn", không lỗi.
      const same = await upload('preview', noManageToken, await xlsx([medicine(E1)], [ingredient(E1)]));
      expect(same.body.data.errorRows).toEqual([]);
      expect(same.body.data.duplicateRows).toHaveLength(1);
    });

    it('vai trò chỉ xem (bác sĩ) vẫn 403 khi gửi file có quy tắc liều; file chỉ có dòng ví dụ VD- không sinh cập nhật nào', async () => {
      const file = await xlsx([medicine(`${code}-X`, STRENGTH)], [ingredient(`${code}-X`)], [], [], [rule(`${code}-X`, 'A')]);
      expect((await upload('preview', doctorToken, file)).status).toBe(403);
      expect((await upload('commit', doctorToken, file)).status).toBe(403);
      const template = (await download('/api/v1/drugs/import-template', clinicAdminToken)).body as Buffer;
      const res = await upload('preview', clinicAdminToken, template);
      expect(res.body.data.doseUpdateRows).toEqual([]);
    });
  });
});
