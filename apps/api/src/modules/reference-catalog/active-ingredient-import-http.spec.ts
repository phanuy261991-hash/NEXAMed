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
import { seedActiveIngredientCatalogForTenant } from '../../infrastructure/persistence/seed-active-ingredients';
import { addDataSheet, workbookToBuffer } from '../../common/excel-import/excel-import-workbook';
import { INGREDIENT_COLUMNS, ingredientColumnHeaderText } from './active-ingredient-import.workbook';

interface RowError {
  sheet: string;
  rowNumber: number;
  name: string;
  reason: string;
  column?: string;
  value?: string;
}
interface CatalogItem {
  code: string;
  name: string;
  atcCode: string | null;
  crossAllergyGroupCode: string | null;
  altNames: string[];
  isActive: boolean;
}

/**
 * HTTP e2e "Nhập Excel Hoạt chất" (docs/DECISIONS.md #338) — file Excel dựng THẬT bằng exceljs, đi qua API như người dùng. Trọng tâm: lỗi từng dòng nêu rõ cột + cách sửa, hoạt chất đã có
 * (trùng tên hoặc tên khác, kể cả đã ẩn) bị bỏ qua không ghi đè, commit là "hoặc nhập đủ hoặc không nhập gì", cô lập tenant, quyền `reference_catalog.manage`.
 */
describe('HTTP e2e — /api/v1/reference-catalog/active-ingredient/import-template|import', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  const tag = randomUUID().slice(0, 8);
  const name = (n: number | string) => `Hoạt chất mới ${n} ${tag}`;
  const base = '/api/v1/reference-catalog/active-ingredient';

  let adminA: string;
  let adminB: string;
  let doctorA: string;
  let groupName: string;
  let groupCode: string;
  /** Hoạt chất đã seed sẵn ở công ty A (để thử "đã có sẵn"). */
  let seeded: { name: string; altName: string | null };

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  async function createUser(tenantId: string, roleName: string): Promise<string> {
    const username = `e2e-ingimp-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash, fullName: roleName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }

  async function download(path: string, token: string) {
    return http()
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

  /** File nhập dựng đúng cột của file mẫu (không dòng ví dụ). */
  async function xlsx(rows: ImportRecord[]): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    addDataSheet(wb, 'Hoạt chất', INGREDIENT_COLUMNS, rows, { example: false, headerText: ingredientColumnHeaderText });
    return workbookToBuffer(wb);
  }
  const row = (n: string, overrides: ImportRecord = {}): ImportRecord => ({ name: n, atc: '', group: '', altNames: '', bytCode: '', fullName: '', ...overrides });

  function upload(path: 'inspect' | 'preview' | 'commit', token: string, file: Buffer | null, sheet?: string) {
    const req = http().post(`${base}/import/${path}`).set(authed(token));
    if (sheet) req.field('sheet', sheet);
    return file ? req.attach('file', file, { filename: 'hoat-chat.xlsx' }) : req;
  }

  const countOf = (tenantId: string, where: Record<string, unknown> = {}) => privileged.referenceCatalog.count({ where: { tenantId, category: 'ACTIVE_INGREDIENT', deletedAt: null, ...where } });
  const byTag = (tenantId: string) => countOf(tenantId, { name: { contains: tag } });
  async function listCatalog(token: string): Promise<CatalogItem[]> {
    const res = await http().get('/api/v1/reference-catalog/ACTIVE_INGREDIENT?includeInactive=true').set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items as CatalogItem[];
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

    fixture = await createTwoTenantFixture(privileged, 'HoatChat import e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await seedActiveIngredientCatalogForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    }
    const group = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category: 'CROSS_ALLERGY_GROUP', deletedAt: null }, orderBy: { code: 'asc' } });
    groupName = group.name;
    groupCode = group.code;
    const withAlt = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category: 'ACTIVE_INGREDIENT', deletedAt: null, altNames: { isEmpty: false } }, orderBy: { code: 'asc' } });
    seeded = { name: withAlt.name, altName: withAlt.altNames[0] ?? null };

    adminA = await createUser(fixture.tenantA.id, 'clinic_admin');
    adminB = await createUser(fixture.tenantB.id, 'clinic_admin');
    doctorA = await createUser(fixture.tenantA.id, 'doctor');
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('file mẫu và quyền', () => {
    it('clinic_admin tải file mẫu → sheet nhập + Hướng dẫn + Danh mục hiện có (có nhóm dị ứng chéo), dòng ví dụ bắt đầu bằng VD-', async () => {
      const res = await download(`${base}/import-template`, adminA);
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('mau-nhap-hoat-chat.xlsx');
      const wb = await loadWorkbook(res.body as Buffer);
      expect(wb.worksheets.map((s) => s.name)).toEqual(['Hoạt chất', 'Hướng dẫn', 'Danh mục hiện có']);
      const sheet = wb.getWorksheet('Hoạt chất')!;
      expect([1, 2, 3, 4, 5, 6].map((c) => String(sheet.getCell(1, c).value))).toEqual(['Tên hoạt chất *', 'Mã ATC', 'Nhóm dị ứng chéo', 'Tên khác', 'Mã BYT', 'Tên đầy đủ chuẩn']);
      const names: string[] = [];
      sheet.eachRow((r, n) => {
        if (n > 1) names.push(String(r.getCell(1).value));
      });
      expect(names).toHaveLength(2);
      expect(names.every((n) => n.startsWith('VD-'))).toBe(true);
      const groups: string[] = [];
      wb.getWorksheet('Danh mục hiện có')!.eachRow((r, n) => {
        if (n > 1) groups.push(String(r.getCell(1).value ?? ''));
      });
      expect(groups).toContain(groupName);
    });

    it('nhập lại file mẫu NGUYÊN VẸN → dòng ví dụ bị bỏ qua, không lỗi, không nhập gì', async () => {
      const template = await download(`${base}/import-template`, adminA);
      const res = await upload('preview', adminA, template.body as Buffer);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ validRows: [], duplicateRows: [], errorRows: [], newCatalogItems: [], exampleRowCount: 2 });
    });

    it('inspect: chỉ liệt kê sheet nhập, mọi cột nhận diện, không thiếu cột', async () => {
      const template = (await download(`${base}/import-template`, adminA)).body as Buffer;
      const res = await upload('inspect', adminA, template);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.sheets.map((s: { name: string }) => s.name)).toEqual(['Hoạt chất']);
      expect(res.body.data.missing).toEqual([]);
      expect(res.body.data.columns.every((c: { target: string | null }) => c.target !== null)).toBe(true);
    });

    it('bác sĩ (chỉ có reference_catalog.read) → 403 ở file mẫu, inspect, preview, commit; không token → 401; không ghi gì', async () => {
      const file = await xlsx([row(name('Q'))]);
      expect((await download(`${base}/import-template`, doctorA)).status).toBe(403);
      for (const step of ['inspect', 'preview', 'commit'] as const) expect((await upload(step, doctorA, file)).status).toBe(403);
      expect((await http().get(`${base}/import-template`)).status).toBe(401);
      expect((await http().post(`${base}/import/preview`)).status).toBe(401);
      expect(await byTag(fixture.tenantA.id)).toBe(0);
    });
  });

  describe('xem trước (preview)', () => {
    it('dòng hợp lệ (ATC chữ thường, nhóm gõ khác hoa/thường/dấu, tên khác ngăn ";" hoặc ",") → validRows; KHÔNG ghi gì', async () => {
      const res = await upload(
        'preview',
        adminA,
        await xlsx([row(name(1), { atc: 'j01ca04', group: groupName.toUpperCase(), altNames: `Alias A ${tag}; Alias B ${tag}, Alias C ${tag}` }), row(name(2))]),
      );
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows.map((r: { name: string; atcCode: string | null; groupName: string | null }) => [r.name, r.atcCode, r.groupName])).toEqual([
        [name(1), 'J01CA04', groupName],
        [name(2), null, null],
      ]);
      expect(res.body.data.newCatalogItems).toEqual([]);
      expect(await byTag(fixture.tenantA.id)).toBe(0);
    });

    it('MỖI lỗi dòng nêu rõ sheet + số dòng + tên + TÊN CỘT + cách sửa; dòng lỗi không vào nhóm hợp lệ, không tự tạo nhóm', async () => {
      const rows: ImportRecord[] = [
        row('', { atc: 'J01CA04' }), // 2: thiếu tên (dòng có dữ liệu khác nên không bị coi là dòng trống)
        row('N'.repeat(201)), // 3: tên quá dài
        row(name(3), { atc: 'ABC' }), // 4: ATC sai
        row(name(4), { group: `Nhóm không có ${tag}` }), // 5: nhóm lạ
        row(name(5), { altNames: Array.from({ length: 21 }, (_, i) => `T${i} ${tag}`).join('; ') }), // 6: quá 20 tên khác
        row(name(6), { altNames: 'X'.repeat(121) }), // 7: tên khác quá dài
        row(name(7), { altNames: seeded.name }), // 8: tên khác trùng hoạt chất đã có
        row(name(8)), // 9: hợp lệ
        row(name(8).toUpperCase()), // 10: lặp trong file (khác hoa thường)
      ];
      const res = await upload('preview', adminA, await xlsx(rows));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const errors = res.body.data.errorRows as RowError[];
      const at = (rowNumber: number) => errors.filter((e) => e.rowNumber === rowNumber);
      expect(errors.every((e) => e.sheet === 'Hoạt chất')).toBe(true);
      expect(at(2)[0]).toMatchObject({ name: '(trống)', column: 'Tên hoạt chất', reason: expect.stringContaining('bắt buộc') });
      expect(at(3)[0]).toMatchObject({ column: 'Tên hoạt chất', reason: expect.stringContaining('tối đa 200 ký tự (hiện 201)') });
      expect(at(4)[0]).toMatchObject({ name: name(3), column: 'Mã ATC', value: 'ABC', reason: expect.stringContaining('7 ký tự') });
      expect(at(5)[0]).toMatchObject({ column: 'Nhóm dị ứng chéo', value: `Nhóm không có ${tag}`, reason: expect.stringContaining('không tự tạo') });
      expect(at(6)[0]).toMatchObject({ column: 'Tên khác', reason: expect.stringContaining('tối đa 20 tên khác') });
      expect(at(7)[0]).toMatchObject({ column: 'Tên khác', reason: expect.stringContaining('tối đa 120 ký tự') });
      expect(at(8)[0]).toMatchObject({ column: 'Tên khác', value: seeded.name, reason: expect.stringContaining('trùng một hoạt chất đã có') });
      expect(at(10)[0]).toMatchObject({ column: 'Tên hoạt chất', reason: expect.stringContaining('lặp trong file (cùng tên với dòng 9') });
      expect(res.body.data.validRows.map((r: { rowNumber: number }) => r.rowNumber)).toEqual([9]);
      expect(await byTag(fixture.tenantA.id)).toBe(0);
    });

    it('hoạt chất đã có (trùng tên, trùng "tên khác", khác hoa/thường/dấu) → "Đã có sẵn", không phải hợp lệ', async () => {
      const rows = [row(seeded.name.toUpperCase()), ...(seeded.altName ? [row(seeded.altName)] : [])];
      const res = await upload('preview', adminA, await xlsx(rows));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows).toEqual([]);
      expect(res.body.data.duplicateRows).toHaveLength(rows.length);
      // Dòng "Đã có sẵn" hiện tên chính của mục đang có (kể cả khi trùng theo "tên khác").
      expect(res.body.data.duplicateRows.every((r: { matchedName: string; matchedActive: boolean }) => r.matchedName === seeded.name && r.matchedActive === true)).toBe(true);
    });

    it('lỗi mức FILE báo 400 tiếng Việt: không phải xlsx, thiếu file, thiếu cột bắt buộc, quá 2.000 hoạt chất', async () => {
      const notExcel = await upload('preview', adminA, Buffer.from('không phải excel'));
      expect(notExcel.status).toBe(400);
      expect(JSON.stringify(notExcel.body)).toMatch(/[ạăâêôơưđ]/i);
      expect((await upload('preview', adminA, null)).status).toBe(400);

      const wb = new ExcelJS.Workbook();
      wb.addWorksheet('Hoạt chất').addRow(['Mã ATC', 'Tên khác']);
      const missing = await upload('preview', adminA, Buffer.from(await wb.xlsx.writeBuffer()));
      expect(missing.status).toBe(400);
      expect(JSON.stringify(missing.body)).toContain('Tên hoạt chất');

      const big = await upload('preview', adminA, await xlsx(Array.from({ length: 2001 }, (_, i) => row(name(`lô ${i}`)))));
      expect(big.status).toBe(400);
      expect(JSON.stringify(big.body)).toContain('2.000');
    });
  });

  describe('nhập (commit)', () => {
    it('commit: tạo hoạt chất đủ ATC/nhóm/tên khác/mã BYT, mã HC… tự cấp, hiện ở danh mục; ghi nhật ký tạo từng mục + nhật ký nhập', async () => {
      const file = await xlsx([
        row(name(1), { atc: 'J01CA04', group: groupName, altNames: `Alias A ${tag}; Alias B ${tag}`, bytCode: 'B123', fullName: `Tên đầy đủ ${tag}` }),
        row(name(2)),
      ]);
      const res = await upload('commit', adminA, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual({ createdCount: 2, duplicateCount: 0, errorCount: 0, newCatalogItemCount: 0 });

      const items = await listCatalog(adminA);
      const first = items.find((i) => i.name === name(1))!;
      expect(first).toMatchObject({ atcCode: 'J01CA04', crossAllergyGroupCode: groupCode, altNames: [`Alias A ${tag}`, `Alias B ${tag}`], isActive: true });
      expect(first.code).toMatch(/^HC/);
      const second = items.find((i) => i.name === name(2))!;
      expect(second).toMatchObject({ atcCode: null, crossAllergyGroupCode: null, altNames: [] });
      expect(second.code).not.toBe(first.code);
      const stored = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, name: name(1) } });
      expect(stored).toMatchObject({ bytCode: 'B123', fullName: `Tên đầy đủ ${tag}` });

      const since = { gte: new Date(Date.now() - 120_000) };
      const created = await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'reference_catalog.created', occurredAt: since, entityId: { in: [stored.id, (await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, name: name(2) } })).id] } } });
      expect(created).toBe(2);
      const imported = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'active_ingredient.imported', occurredAt: since } });
      expect(imported).toHaveLength(1);
      expect(imported[0]!.afterJson).toMatchObject({ createdCount: 2 });
    });

    it('nhập lại CÙNG file (kể cả khác hoa/thường/dấu) → "Đã có sẵn", không tạo thêm, không ghi đè ATC/nhóm đã có', async () => {
      const before = await byTag(fixture.tenantA.id);
      const file = await xlsx([row(name(1).toUpperCase(), { atc: 'N02BA01', group: '' }), row(name(2))]);
      const preview = await upload('preview', adminA, file);
      expect(preview.body.data.duplicateRows).toHaveLength(2);
      expect(preview.body.data.validRows).toEqual([]);
      const res = await upload('commit', adminA, file);
      expect(res.body.data).toEqual({ createdCount: 0, duplicateCount: 2, errorCount: 0, newCatalogItemCount: 0 });
      expect(await byTag(fixture.tenantA.id)).toBe(before);
      const kept = (await listCatalog(adminA)).find((i) => i.name === name(1))!;
      expect(kept).toMatchObject({ atcCode: 'J01CA04', crossAllergyGroupCode: groupCode });
    });

    it('hoạt chất đã bị ẨN vẫn không nhập trùng; tên trùng một "tên khác" của mục đã có cũng là "Đã có sẵn"', async () => {
      await upload('commit', adminA, await xlsx([row(name(3), { altNames: `Alias Z ${tag}` })]));
      await privileged.referenceCatalog.updateMany({ where: { tenantId: fixture.tenantA.id, name: name(3) }, data: { isActive: false } });
      const res = await upload('preview', adminA, await xlsx([row(name(3)), row(`Alias Z ${tag}`)]));
      expect(res.body.data.duplicateRows).toHaveLength(2);
      expect(res.body.data.duplicateRows.map((r: { matchedName: string; matchedActive: boolean }) => [r.matchedName, r.matchedActive])).toEqual([
        [name(3), false],
        [name(3), false],
      ]);
      expect(res.body.data.validRows).toEqual([]);
      expect(res.body.data.errorRows).toEqual([]);
    });

    it('tên nhóm dị ứng chéo gõ sai nhẹ → báo lỗi kèm "Gần giống" tên nhóm có trong danh mục; tên lạ hoàn toàn thì không gợi ý', async () => {
      const res = await upload('preview', adminA, await xlsx([row(name('G1'), { group: groupName.slice(0, -1) }), row(name('G2'), { group: `Zzzzzz qqqqq ${tag}` })]));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const errors = res.body.data.errorRows as RowError[];
      expect(errors.find((e) => e.rowNumber === 2)!.reason).toContain(`Gần giống: "${groupName}"`);
      expect(errors.find((e) => e.rowNumber === 3)!.reason).not.toContain('Gần giống');
      expect(res.body.data.validRows).toEqual([]);
    });

    it('commit file lẫn hợp lệ + đã có + lỗi → CHỈ nhập dòng hợp lệ, báo đủ số dòng', async () => {
      const before = await byTag(fixture.tenantA.id);
      const res = await upload('commit', adminA, await xlsx([row(name(4)), row(name(1)), row(name(5), { atc: 'sai' })]));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual({ createdCount: 1, duplicateCount: 1, errorCount: 1, newCatalogItemCount: 0 });
      expect(await byTag(fixture.tenantA.id)).toBe(before + 1);
    });

    it('nhập 300 hoạt chất trong 1 lần (1 transaction) thành công, mã không trùng; file hỏng không ghi gì', async () => {
      const before = await byTag(fixture.tenantA.id);
      const res = await upload('commit', adminA, await xlsx(Array.from({ length: 300 }, (_, i) => row(name(`lô ${i}`)))));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.createdCount).toBe(300);
      expect(await byTag(fixture.tenantA.id)).toBe(before + 300);
      const codes = (await privileged.referenceCatalog.findMany({ where: { tenantId: fixture.tenantA.id, category: 'ACTIVE_INGREDIENT', name: { contains: tag } }, select: { code: true } })).map((c) => c.code);
      expect(new Set(codes).size).toBe(codes.length);

      expect((await upload('commit', adminA, Buffer.from('hỏng'))).status).toBe(400);
      expect(await byTag(fixture.tenantA.id)).toBe(before + 300);
    });

    it('cách ly tenant: B nhập CÙNG tên không bị coi là trùng với A; nhóm của A không dùng được ở B; commit của B không đổi gì ở A', async () => {
      const aBefore = await byTag(fixture.tenantA.id);
      const file = await xlsx([row(name(1))]);
      const preview = await upload('preview', adminB, file);
      expect(preview.status, JSON.stringify(preview.body)).toBe(200);
      expect(preview.body.data.duplicateRows).toEqual([]);
      expect(preview.body.data.validRows.map((r: { name: string }) => r.name)).toEqual([name(1)]);
      const res = await upload('commit', adminB, file);
      expect(res.body.data.createdCount).toBe(1);
      expect(await byTag(fixture.tenantB.id)).toBe(1);
      expect(await byTag(fixture.tenantA.id)).toBe(aBefore);

      const groupOfA = await xlsx([row(name(9), { group: `Nhóm riêng của A ${tag}` })]);
      await privileged.referenceCatalog.create({
        data: { tenantId: fixture.tenantA.id, category: 'CROSS_ALLERGY_GROUP', code: `NG${tag}`.slice(0, 12), name: `Nhóm riêng của A ${tag}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
      });
      const b = await upload('preview', adminB, groupOfA);
      expect(b.body.data.validRows).toEqual([]);
      expect(b.body.data.errorRows[0]).toMatchObject({ column: 'Nhóm dị ứng chéo' });
      const a = await upload('preview', adminA, groupOfA);
      expect(a.body.data.validRows).toHaveLength(1);
    });
  });
});
