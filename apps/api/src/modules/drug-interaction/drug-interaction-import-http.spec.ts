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
import { seedDrugInteractionsForTenant } from '../../infrastructure/persistence/seed-drug-interactions';
import { buildInteractionExportWorkbook } from './drug-interaction-import.workbook';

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
  management: string | null;
}
interface RowError {
  sheet: string;
  rowNumber: number;
  name: string;
  reason: string;
  column?: string;
  value?: string;
}

/**
 * HTTP e2e "Nhập/Xuất Excel Tương tác thuốc" (docs/DECISIONS.md #338) — file Excel dựng THẬT bằng exceljs, đi qua API như người dùng. Trọng tâm: mọi lỗi dòng nêu rõ cột + cách sửa,
 * cặp đã có (kể cả cặp Bộ Y tế, cặp đã tắt) bị bỏ qua không ghi đè, commit là "hoặc nhập đủ hoặc không nhập gì", xuất → nhập lại toàn "Đã có sẵn", cô lập tenant, quyền.
 */
describe('HTTP e2e — /api/v1/drug-interactions/import-template|export|import', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';
  /** Gắn vào mọi TÊN hoạt chất do test tạo. */
  const tag = randomUUID().slice(0, 8);
  const ing = (n: number) => `Hoạt chất ${n} ${tag}`;

  let adminA: string;
  let adminB: string;
  let doctorA: string;
  let groupName: string;
  let groupCode: string;

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const http = () => request(app.getHttpServer());

  async function createUser(tenantId: string, roleName: string): Promise<string> {
    const username = `e2e-ddiimp-${randomUUID()}`;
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

  const xlsx = (rows: ImportRecord[]) => buildInteractionExportWorkbook(rows);
  const row = (a: string, b: string, severity = 'Thận trọng', overrides: ImportRecord = {}): ImportRecord => ({ a, b, severity, management: '', ...overrides });

  function upload(path: 'inspect' | 'preview' | 'commit', token: string, file: Buffer | null, sheet?: string) {
    const req = http().post(`/api/v1/drug-interactions/import/${path}`).set(authed(token));
    if (sheet) req.field('sheet', sheet);
    return file ? req.attach('file', file, { filename: 'tuong-tac.xlsx' }) : req;
  }

  async function listItems(token: string): Promise<Item[]> {
    const res = await http().get('/api/v1/drug-interactions').set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items as Item[];
  }
  const clinicCount = (tenantId: string) => privileged.drugInteraction.count({ where: { tenantId, tier: 'CLINIC', deletedAt: null } });

  async function addIngredient(tenantId: string, name: string, altNames: string[] = []): Promise<void> {
    const code = `HC${randomUUID().replace(/-/g, '').slice(0, 10)}`;
    await privileged.referenceCatalog.create({ data: { tenantId, category: 'ACTIVE_INGREDIENT', code, name, altNames, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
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

    fixture = await createTwoTenantFixture(privileged, 'TuongTacThuoc import e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await seedActiveIngredientCatalogForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await seedDrugInteractionsForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
    }
    // Hoạt chất riêng của test CHỈ ở công ty A (B không có → dòng dùng tên này ở B phải báo lỗi).
    for (let n = 1; n <= 8; n++) await addIngredient(fixture.tenantA.id, ing(n), n === 3 ? [`Tên khác ${tag}`] : []);
    const group = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category: 'CROSS_ALLERGY_GROUP', deletedAt: null }, orderBy: { code: 'asc' } });
    groupName = group.name;
    groupCode = group.code;

    adminA = await createUser(fixture.tenantA.id, 'clinic_admin');
    adminB = await createUser(fixture.tenantB.id, 'clinic_admin');
    doctorA = await createUser(fixture.tenantA.id, 'doctor');
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('file mẫu', () => {
    it('clinic_admin tải file mẫu → sheet nhập + Hướng dẫn + Danh mục hiện có (có hoạt chất và nhóm "(nhóm)"), dòng ví dụ bắt đầu bằng VD-', async () => {
      const res = await download('/api/v1/drug-interactions/import-template', adminA);
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('mau-nhap-tuong-tac-thuoc.xlsx');
      const wb = await loadWorkbook(res.body as Buffer);
      expect(wb.worksheets.map((s) => s.name)).toEqual(['Tương tác thuốc', 'Hướng dẫn', 'Danh mục hiện có']);
      const sheet = wb.getWorksheet('Tương tác thuốc')!;
      expect([1, 2, 3, 4].map((c) => String(sheet.getCell(1, c).value))).toEqual(['Bên thứ nhất *', 'Bên thứ hai *', 'Mức *', 'Khuyến cáo']);
      const firstCol: string[] = [];
      sheet.eachRow((r, n) => {
        if (n > 1) firstCol.push(String(r.getCell(1).value));
      });
      expect(firstCol).toHaveLength(2);
      expect(firstCol.every((v) => v.startsWith('VD-'))).toBe(true);
      const catalog = wb.getWorksheet('Danh mục hiện có')!;
      const ingredients: string[] = [];
      const groups: string[] = [];
      catalog.eachRow((r, n) => {
        if (n > 1) {
          ingredients.push(String(r.getCell(1).value ?? ''));
          groups.push(String(r.getCell(2).value ?? ''));
        }
      });
      expect(ingredients).toContain(ing(1));
      expect(groups).toContain(`${groupName} (nhóm)`);
    });

    it('nhập lại file mẫu NGUYÊN VẸN → mọi dòng ví dụ bị bỏ qua, không lỗi, không nhập gì', async () => {
      const template = await download('/api/v1/drug-interactions/import-template', adminA);
      const res = await upload('preview', adminA, template.body as Buffer);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toMatchObject({ validRows: [], duplicateRows: [], errorRows: [], newCatalogItems: [], exampleRowCount: 2 });
    });

    it('inspect: chỉ liệt kê sheet nhập, mọi cột nhận diện, không thiếu cột', async () => {
      const template = (await download('/api/v1/drug-interactions/import-template', adminA)).body as Buffer;
      const res = await upload('inspect', adminA, template);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const d = res.body.data;
      expect(d.sheets.map((s: { name: string }) => s.name)).toEqual(['Tương tác thuốc']);
      expect(d.missing).toEqual([]);
      expect(d.columns.every((c: { target: string | null }) => c.target !== null)).toBe(true);
    });

    it('bác sĩ (chỉ có drug_interaction.read) → 403 ở file mẫu, inspect, preview, commit; không token → 401', async () => {
      const file = await xlsx([row(ing(1), ing(2))]);
      expect((await download('/api/v1/drug-interactions/import-template', doctorA)).status).toBe(403);
      for (const step of ['inspect', 'preview', 'commit'] as const) expect((await upload(step, doctorA, file)).status).toBe(403);
      expect((await http().get('/api/v1/drug-interactions/import-template')).status).toBe(401);
      expect((await http().post('/api/v1/drug-interactions/import/preview')).status).toBe(401);
      expect(await clinicCount(fixture.tenantA.id)).toBe(0);
    });
  });

  describe('xem trước (preview)', () => {
    it('dòng hợp lệ (hoạt chất, nhóm, nhiều mục ngăn ";", tên khác, bỏ dấu/hoa thường) → validRows; KHÔNG ghi gì', async () => {
      const res = await upload(
        'preview',
        adminA,
        await xlsx([
          row(ing(1), ing(2), 'Chống chỉ định'),
          row(`${ing(3).toUpperCase()}; ${ing(4)}`, `${groupName} (nhóm)`, 'thận trọng'),
          row(`Tên khác ${tag}`, ing(5), 'Thận trọng', { management: 'Theo dõi huyết áp.' }),
        ]),
      );
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      // Bảng "Hợp lệ" hiện TÊN CHÍNH đã khớp danh mục; chữ gõ chỉ kèm theo khi khác tên chính.
      expect(res.body.data.validRows.map((r: { a: string; b: string; aInput?: string; bInput?: string; severity: string }) => [r.a, r.b, r.aInput ?? null, r.bInput ?? null, r.severity])).toEqual([
        [ing(1), ing(2), null, null, 'CONTRAINDICATED'],
        [`${ing(3)}, ${ing(4)}`, groupName, `${ing(3).toUpperCase()}; ${ing(4)}`, null, 'CAUTION'],
        [ing(3), ing(5), `Tên khác ${tag}`, null, 'CAUTION'],
      ]);
      expect(res.body.data.newCatalogItems).toEqual([]);
      expect(await clinicCount(fixture.tenantA.id)).toBe(0);
    });

    it('MỖI lỗi dòng nêu rõ sheet + số dòng + cặp + TÊN CỘT + cách sửa; dòng lỗi không vào nhóm hợp lệ', async () => {
      const manyItems = Array.from({ length: 31 }, (_, i) => `Mục ${i} ${tag}`).join('; ');
      const rows: ImportRecord[] = [
        row(`Không có ${tag}`, ing(2)), // 2: hoạt chất lạ bên A
        row(ing(1), `Lạ ${tag} (nhóm)`), // 3: nhóm lạ bên B
        row(ing(1), ing(2), 'Rất nặng'), // 4: mức sai
        row(ing(1), ing(2), ''), // 5: thiếu mức
        row('', ing(2)), // 6: thiếu bên A
        row(ing(1), ing(1)), // 7: hai bên giống nhau
        row(ing(1), ing(2), 'Thận trọng', { management: 'K'.repeat(2001) }), // 8: khuyến cáo quá dài
        row(manyItems, ing(2)), // 9: quá 30 mục
        row(ing(6), ing(7)), // 10: hợp lệ
        row(ing(7), ing(6)), // 11: lặp (đảo thứ tự) với dòng 10
      ];
      const res = await upload('preview', adminA, await xlsx(rows));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const errors = res.body.data.errorRows as RowError[];
      const at = (rowNumber: number) => errors.filter((e) => e.rowNumber === rowNumber);
      expect(errors.every((e) => e.sheet === 'Tương tác thuốc')).toBe(true);
      expect(at(2)[0]).toMatchObject({ column: 'Bên thứ nhất', value: `Không có ${tag}`, reason: expect.stringContaining('không có hoạt chất hoặc nhóm') });
      expect(at(3)[0]).toMatchObject({ column: 'Bên thứ hai', reason: expect.stringContaining('(nhóm)') });
      expect(at(4)[0]).toMatchObject({ column: 'Mức', value: 'Rất nặng', reason: expect.stringContaining('phải là "Chống chỉ định" hoặc "Thận trọng"') });
      expect(at(5)[0]).toMatchObject({ column: 'Mức', reason: expect.stringContaining('bắt buộc') });
      expect(at(6)[0]).toMatchObject({ column: 'Bên thứ nhất', reason: expect.stringContaining('bắt buộc') });
      expect(at(7)[0]).toMatchObject({ column: 'Bên thứ hai', reason: expect.stringContaining('khác nhau') });
      expect(at(8)[0]).toMatchObject({ column: 'Khuyến cáo', reason: expect.stringContaining('tối đa 2.000') });
      expect(at(9)[0]).toMatchObject({ column: 'Bên thứ nhất', reason: expect.stringContaining('tối đa 30 mục') });
      expect(at(11)[0]).toMatchObject({ column: 'Bên thứ nhất', reason: expect.stringContaining('lặp trong file (cùng hai bên với dòng 10') });
      expect(res.body.data.validRows.map((r: { rowNumber: number }) => r.rowNumber)).toEqual([10]);
    });

    it('cặp Bộ Y tế đã có (gõ lại bằng tên, đảo thứ tự hai bên) → "Đã có sẵn", không phải hợp lệ', async () => {
      const byt = (await listItems(adminA)).find((i) => i.tier === 'BYT' && i.a.names.length > 0 && i.b.names.length > 0 && i.a.groupCodes.length === 0 && i.b.groupCodes.length === 0);
      expect(byt, 'seed Bộ Y tế phải có ít nhất một cặp chỉ gồm hoạt chất').toBeDefined();
      const res = await upload('preview', adminA, await xlsx([row(byt!.b.names.join('; '), byt!.a.names.join('; '), 'Thận trọng')]));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows).toEqual([]);
      expect(res.body.data.duplicateRows).toHaveLength(1);
      expect(res.body.data.duplicateRows[0]).toMatchObject({ a: byt!.a.label, b: byt!.b.label, matchedTier: 'BYT', matchedActive: true });
    });

    it('tên gõ sai nhẹ → báo lỗi kèm "Gần giống" tên chính trong danh mục (chỉ gợi ý, không tự thay); tên lạ hoàn toàn thì không gợi ý', async () => {
      // Tên lạ viết cố định: `tag` ngẫu nhiên từng chứa tình cờ một tên viết tắt có thật ('b4b4bddb' chứa BDD) làm CI đỏ.
      const typo = ing(1).slice(0, -1);
      const groupTypo = `${groupName.slice(0, -1)} (nhóm)`;
      const res = await upload('preview', adminA, await xlsx([row(typo, ing(2)), row(ing(1), groupTypo), row('Zzzzzz wwwww qqqqq', ing(2))]));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.validRows).toEqual([]);
      const errors = res.body.data.errorRows as RowError[];
      const reasonAt = (n: number) => errors.find((e) => e.rowNumber === n)!.reason;
      expect(reasonAt(2)).toContain(`Gần giống: "${typo}" → `);
      expect(reasonAt(2)).toContain(`"${ing(1)}"`);
      expect(reasonAt(3)).toContain(`"${groupName} (nhóm)"`);
      expect(reasonAt(4)).not.toContain('Gần giống');
      expect(await clinicCount(fixture.tenantA.id)).toBe(0);
    });

    it('lỗi mức FILE báo 400 tiếng Việt: không phải xlsx, thiếu file, thiếu cột bắt buộc, quá 2.000 cặp', async () => {
      const notExcel = await upload('preview', adminA, Buffer.from('không phải excel'));
      expect(notExcel.status).toBe(400);
      expect(JSON.stringify(notExcel.body)).toMatch(/[ạăâêôơưđ]/i);
      expect((await upload('preview', adminA, null)).status).toBe(400);

      const wb = new ExcelJS.Workbook();
      wb.addWorksheet('Tương tác thuốc').addRow(['Bên thứ nhất', 'Mức']);
      const missing = await upload('preview', adminA, Buffer.from(await wb.xlsx.writeBuffer()));
      expect(missing.status).toBe(400);
      expect(JSON.stringify(missing.body)).toContain('Bên thứ hai');

      const big = await upload('preview', adminA, await xlsx(Array.from({ length: 2001 }, (_, i) => row(`${ing(1)} ${i}`, ing(2)))));
      expect(big.status).toBe(400);
      expect(JSON.stringify(big.body)).toContain('2.000');
    });
  });

  describe('nhập (commit)', () => {
    it('commit: tạo cặp tầng phòng khám đúng mức + khuyến cáo, ghi nhật ký tạo từng cặp + nhật ký nhập; cặp hiện ra ở danh sách', async () => {
      const file = await xlsx([row(ing(1), ing(2), 'Chống chỉ định', { management: 'Không dùng chung.' }), row(`${ing(3)}; ${ing(4)}`, `${groupName} (nhóm)`, 'Thận trọng')]);
      const res = await upload('commit', adminA, file);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual({ createdCount: 2, duplicateCount: 0, errorCount: 0, newCatalogItemCount: 0 });

      const clinic = (await listItems(adminA)).filter((i) => i.tier === 'CLINIC');
      expect(clinic).toHaveLength(2);
      const first = clinic.find((i) => i.a.names[0] === ing(1))!;
      expect(first).toMatchObject({ severity: 'CONTRAINDICATED', isActive: true, management: 'Không dùng chung.', b: { names: [ing(2)], groupCodes: [] } });
      const second = clinic.find((i) => i.a.names.includes(ing(3)))!;
      expect(second).toMatchObject({ severity: 'CAUTION', a: { names: [ing(3), ing(4)] }, b: { names: [], groupCodes: [groupCode] } });

      const audits = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: { in: ['drug_interaction.created', 'drug_interaction.imported'] }, occurredAt: { gte: new Date(Date.now() - 60_000) } } });
      expect(audits.filter((a) => a.action === 'drug_interaction.created')).toHaveLength(2);
      expect(audits.filter((a) => a.action === 'drug_interaction.imported')).toHaveLength(1);
    });

    it('nhập lại CÙNG file (kể cả đảo hai bên) → "Đã có sẵn", không tạo thêm, không ghi đè mức/khuyến cáo đã có', async () => {
      const before = await clinicCount(fixture.tenantA.id);
      const swapped = await xlsx([row(ing(2), ing(1), 'Thận trọng', { management: 'Đổi' }), row(`${groupName} (nhóm)`, `${ing(4)}; ${ing(3)}`, 'Chống chỉ định')]);
      const preview = await upload('preview', adminA, swapped);
      expect(preview.body.data.duplicateRows).toHaveLength(2);
      expect(preview.body.data.validRows).toEqual([]);
      const res = await upload('commit', adminA, swapped);
      expect(res.body.data).toEqual({ createdCount: 0, duplicateCount: 2, errorCount: 0, newCatalogItemCount: 0 });
      expect(await clinicCount(fixture.tenantA.id)).toBe(before);
      const kept = (await listItems(adminA)).find((i) => i.tier === 'CLINIC' && i.a.names[0] === ing(1))!;
      expect(kept).toMatchObject({ severity: 'CONTRAINDICATED', management: 'Không dùng chung.' });
    });

    it('cặp phòng khám đã bị TẠM TẮT/xoá mềm vẫn không nhập trùng: cặp đã tắt vào "Đã có sẵn"', async () => {
      await upload('commit', adminA, await xlsx([row(ing(5), ing(6))]));
      const created = (await listItems(adminA)).find((i) => i.tier === 'CLINIC' && i.a.names[0] === ing(5))!;
      await privileged.drugInteraction.update({ where: { id: created.id }, data: { isActive: false, disabledReason: 'Thử', disabledAt: new Date(), disabledBy: SYSTEM_TEST_ACTOR } });
      const res = await upload('preview', adminA, await xlsx([row(ing(6), ing(5))]));
      expect(res.body.data.duplicateRows).toHaveLength(1);
      expect(res.body.data.duplicateRows[0]).toMatchObject({ matchedTier: 'CLINIC', matchedActive: false });
      expect(res.body.data.validRows).toEqual([]);
    });

    it('commit file lẫn hợp lệ + lỗi → CHỈ nhập dòng hợp lệ, báo số dòng lỗi', async () => {
      const before = await clinicCount(fixture.tenantA.id);
      const res = await upload('commit', adminA, await xlsx([row(ing(7), ing(8)), row(`Lạ ${tag}`, ing(8)), row(ing(8), ing(8))]));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data).toEqual({ createdCount: 1, duplicateCount: 0, errorCount: 2, newCatalogItemCount: 0 });
      expect(await clinicCount(fixture.tenantA.id)).toBe(before + 1);
    });

    it('commit trong MỘT transaction: tạo nhiều cặp một lần thành công; file lỗi mức file (không phải xlsx) không ghi gì', async () => {
      const before = await clinicCount(fixture.tenantA.id);
      const names = Array.from({ length: 120 }, (_, i) => `${ing(1)} lô ${i}`);
      for (const n of names) await addIngredient(fixture.tenantA.id, n);
      const res = await upload('commit', adminA, await xlsx(names.map((n) => row(n, ing(2)))));
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.createdCount).toBe(120);
      expect(await clinicCount(fixture.tenantA.id)).toBe(before + 120);

      const bad = await upload('commit', adminA, Buffer.from('hỏng'));
      expect(bad.status).toBe(400);
      expect(await clinicCount(fixture.tenantA.id)).toBe(before + 120);
    });

    it('cách ly tenant: tên hoạt chất chỉ có ở A bị B báo lỗi; commit của B không tạo gì ở A; cặp A tạo ra không hiện ở B', async () => {
      const aBefore = await clinicCount(fixture.tenantA.id);
      const file = await xlsx([row(ing(1), ing(2))]);
      const b = await upload('preview', adminB, file);
      expect(b.status, JSON.stringify(b.body)).toBe(200);
      expect(b.body.data.validRows).toEqual([]);
      expect(b.body.data.errorRows[0]).toMatchObject({ column: 'Bên thứ nhất' });
      const bCommit = await upload('commit', adminB, file);
      expect(bCommit.body.data.createdCount).toBe(0);
      expect(await clinicCount(fixture.tenantB.id)).toBe(0);
      expect(await clinicCount(fixture.tenantA.id)).toBe(aBefore);
      expect((await listItems(adminB)).filter((i) => i.tier === 'CLINIC')).toEqual([]);
    });
  });

  describe('xuất Excel', () => {
    it('xuất đủ cặp (Bộ Y tế + phòng khám, cả cặp đã tắt) kèm cột Nguồn/Trạng thái, ghi nhật ký; bác sĩ xuất được, không token 401', async () => {
      const items = await listItems(adminA);
      const res = await download('/api/v1/drug-interactions/export', adminA);
      expect(res.status).toBe(200);
      expect(res.headers['content-disposition']).toContain('danh-muc-tuong-tac-thuoc.xlsx');
      const wb = await loadWorkbook(res.body as Buffer);
      const sheet = wb.getWorksheet('Tương tác thuốc')!;
      expect(String(sheet.getCell(1, 5).value)).toBe('Nguồn');
      expect(String(sheet.getCell(1, 6).value)).toBe('Trạng thái');
      let dataRows = 0;
      const sources = new Set<string>();
      const statuses = new Set<string>();
      sheet.eachRow((r, n) => {
        if (n > 1 && String(r.getCell(1).value ?? '') !== '') {
          dataRows++;
          sources.add(String(r.getCell(5).value));
          statuses.add(String(r.getCell(6).value));
        }
      });
      expect(dataRows).toBe(items.length);
      expect([...sources].sort()).toEqual(['Bộ Y tế', 'Phòng khám tự thêm']);
      expect([...statuses].sort()).toEqual(['Đang dùng', 'Đã tắt']);

      expect((await download('/api/v1/drug-interactions/export', doctorA)).status).toBe(200);
      expect((await http().get('/api/v1/drug-interactions/export')).status).toBe(401);
      expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'drug_interaction.exported' } })).toBeGreaterThanOrEqual(2);
    });

    it('nhập lại FILE XUẤT nguyên vẹn → không lỗi, không cặp hợp lệ mới, toàn bộ vào "Đã có sẵn"', async () => {
      const total = (await listItems(adminA)).length;
      const exported = (await download('/api/v1/drug-interactions/export', adminA)).body as Buffer;
      const res = await upload('preview', adminA, exported);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(res.body.data.errorRows).toEqual([]);
      expect(res.body.data.validRows).toEqual([]);
      expect(res.body.data.duplicateRows).toHaveLength(total);
    });

    it('công ty B xuất chỉ thấy cặp của B (không lẫn cặp phòng khám của A)', async () => {
      const wb = await loadWorkbook((await download('/api/v1/drug-interactions/export', adminB)).body as Buffer);
      const sheet = wb.getWorksheet('Tương tác thuốc')!;
      let clinicRows = 0;
      sheet.eachRow((r, n) => {
        if (n > 1 && String(r.getCell(5).value) === 'Phòng khám tự thêm') clinicRows++;
      });
      expect(clinicRows).toBe(0);
    });
  });
});
