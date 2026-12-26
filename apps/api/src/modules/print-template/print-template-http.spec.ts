import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { buildDefaultPrintTemplateConfig, withDefaultPrintOptions, type PrintTemplate, type ResolvedPrintTemplate } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/** HTTP e2e "Quản lý mẫu in" (docs/DECISIONS.md #211). */
describe('HTTP e2e — /api/v1/print-templates', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let adminToken: string;
  let doctorToken: string;
  let receptionistToken: string;
  let tenantBAdminToken: string;

  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const API = '/api/v1/print-templates';

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-print-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }

  async function list(token: string): Promise<PrintTemplate[]> {
    const res = await request(app.getHttpServer()).get(API).set(authed(token));
    expect(res.status).toBe(200);
    return res.body.data.items;
  }

  async function resolved(token: string): Promise<ResolvedPrintTemplate[]> {
    const res = await request(app.getHttpServer()).get(`${API}/resolved`).set(authed(token));
    expect(res.status).toBe(200);
    return res.body.data.items;
  }

  const ofType = (items: PrintTemplate[], documentType: string) => items.filter((i) => i.documentType === documentType);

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

    fixture = await createTwoTenantFixture(privileged, 'Print template e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    adminToken = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    doctorToken = await createUserWithRole(fixture.tenantA.id, 'doctor');
    receptionistToken = await createUserWithRole(fixture.tenantA.id, 'receptionist');
    tenantBAdminToken = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không token → 401; bác sĩ/lễ tân không có clinic_config.read → 403 ở danh sách quản lý', async () => {
    expect((await request(app.getHttpServer()).get(API)).status).toBe(401);
    expect((await request(app.getHttpServer()).get(API).set(authed(doctorToken))).status).toBe(403);
    expect((await request(app.getHttpServer()).get(API).set(authed(receptionistToken))).status).toBe(403);
  });

  it('danh sách kèm DANH MỤC TĨNH (loại chứng từ, khổ giấy, cấu hình mặc định từng khổ) — web không import giá trị từ shared nên lấy qua API', async () => {
    const res = await request(app.getHttpServer()).get(API).set(authed(adminToken));
    const { catalog } = res.body.data;
    expect(catalog.documentTypes).toHaveLength(20);
    expect(catalog.papers.map((p: { paperSize: string }) => p.paperSize)).toEqual(['A4', 'A5', 'A5_LANDSCAPE', 'K80', 'LABEL_35X22', 'LABEL_50X30', 'LABEL_70X40', 'LABEL_60X40']);
    expect(catalog.papers.find((p: { paperSize: string }) => p.paperSize === 'K80')).toMatchObject({ widthMm: 80, heightMm: null });
    expect(catalog.defaultConfigs.A4).toEqual(buildDefaultPrintTemplateConfig('A4'));
    const k80Types = catalog.documentTypes.filter((d: { allowedPapers: string[] }) => d.allowedPapers.includes('K80')).map((d: { documentType: string }) => d.documentType).sort();
    expect(k80Types).toEqual(['CASHIER_SHIFT_RECEIPT', 'CASH_VOUCHER', 'INVOICE', 'WALLET_TOPUP_RECEIPT']);
  });

  it('"Tem mẫu xét nghiệm" (#220): chỉ 2 khổ tem, mặc định 35×22, có bộ tuỳ chọn nội dung tem riêng; khổ giấy văn bản bị từ chối', async () => {
    const res = await request(app.getHttpServer()).get(API).set(authed(adminToken));
    const label = res.body.data.catalog.documentTypes.find((d: { documentType: string }) => d.documentType === 'SPECIMEN_LABEL');
    expect(label).toMatchObject({ allowedPapers: ['LABEL_35X22', 'LABEL_50X30'], defaultPaper: 'LABEL_35X22' });
    const small = buildDefaultPrintTemplateConfig('LABEL_35X22');
    const large = buildDefaultPrintTemplateConfig('LABEL_50X30');
    expect(res.body.data.catalog.defaultConfigs.LABEL_35X22).toEqual(small);
    expect(small.label).toEqual({ showPatientCode: false, showGroup: true, showCapColor: false, showDate: true });
    expect(large.label).toEqual({ showPatientCode: true, showGroup: true, showCapColor: true, showDate: true });
    const labelItems = (res.body.data.items as { documentType: string; paperSize: string; isDefault: boolean }[]).filter((i) => i.documentType === 'SPECIMEN_LABEL');
    expect(labelItems).toEqual([expect.objectContaining({ paperSize: 'LABEL_35X22', isDefault: true })]);

    // Khổ giấy văn bản không hợp lệ với tem.
    const bad = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'SPECIMEN_LABEL', name: 'Tem A4', paperSize: 'A4' });
    expect(bad.status).toBeGreaterThanOrEqual(400);
    // Khổ tem không hợp lệ với chứng từ văn bản.
    const bad2 = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'INVOICE', name: 'Phiếu thu tem', paperSize: 'LABEL_35X22' });
    expect(bad2.status).toBeGreaterThanOrEqual(400);
  });

  it('chưa lưu gì → danh sách có đủ 19 chứng từ dùng bản DỰNG SẴN (id null, isBuiltin, mặc định), in được ngay', async () => {
    const items = await list(adminToken);
    expect(items).toHaveLength(20);
    expect(items.every((i) => i.id === null && i.isBuiltin && i.isDefault && i.version === null)).toBe(true);
    expect(ofType(items, 'PRESCRIPTION')[0]).toMatchObject({ paperSize: 'A4', name: 'Đơn thuốc A4' });
    expect(ofType(items, 'INVOICE')[0]!.paperSize).toBe('A5');
    // Phiếu thu có thêm khối "Số thẻ BHYT" (S2-04, #243, mặc định tắt) do máy chủ điền.
    expect(ofType(items, 'INVOICE')[0]!.config).toEqual(withDefaultPrintOptions('INVOICE', buildDefaultPrintTemplateConfig('A5')));
  });

  it('GET resolved: MỌI nhân viên đăng nhập đọc được (bác sĩ, lễ tân) → 19 mục; không token → 401', async () => {
    for (const token of [doctorToken, receptionistToken, adminToken]) {
      const items = await resolved(token);
      expect(items).toHaveLength(20);
      expect(items.find((i) => i.documentType === 'INVOICE')).toMatchObject({ paperSize: 'A5', widthMm: 148, heightMm: 210 });
    }
    expect((await request(app.getHttpServer()).get(`${API}/resolved`)).status).toBe(401);
  });

  it('GET resolved kèm "options": MỌI khổ giấy chứng từ in được (K80 chỉ chứng từ tiền), đúng 1 khổ isDefault, khổ chưa có bản mẫu kế thừa đầu trang/tiêu đề từ bản mặc định', async () => {
    const items = await resolved(adminToken);
    const invoice = items.find((i) => i.documentType === 'INVOICE')!;
    expect(invoice.options.map((o) => o.paperSize)).toEqual(['A4', 'A5', 'A5_LANDSCAPE', 'K80']);
    expect(invoice.options.filter((o) => o.isDefault).map((o) => o.paperSize)).toEqual(['A5']);
    expect(items.find((i) => i.documentType === 'PRESCRIPTION')!.options.map((o) => o.paperSize)).toEqual(['A4', 'A5', 'A5_LANDSCAPE']);
    const k80 = invoice.options.find((o) => o.paperSize === 'K80')!;
    expect(k80).toMatchObject({ widthMm: 80, heightMm: null });
    expect(k80.config.header.showLogo).toBe(false);
    expect(k80.config.footer.showSignature).toBe(false);
    expect(k80.config.margins.topMm).toBe(3);
  });

  it('Kết quả xét nghiệm và Kết quả CĐHA & Thăm dò chức năng là 2 mẫu in riêng; chỉ xét nghiệm có khối "Khuyến cáo" (mặc định BẬT), sửa/tắt được và lưu lại', async () => {
    const items = await list(adminToken);
    const lab = ofType(items, 'LAB_RESULT')[0]!;
    const imaging = ofType(items, 'IMAGING_RESULT')[0]!;
    expect(lab.name).toBe('Kết quả xét nghiệm A4');
    expect(imaging.name).toBe('Kết quả CĐHA & Thăm dò chức năng A4');
    expect(lab.config.notice).toMatchObject({ show: true, title: 'Khuyến cáo khách hàng' });
    expect(lab.config.notice!.text.split('\n')).toHaveLength(4);
    expect(imaging.config.notice).toBeUndefined();
    expect(ofType(items, 'PARACLINICAL_RESULT' as never)).toHaveLength(0);
    const catalog = (await request(app.getHttpServer()).get(API).set(authed(adminToken))).body.data.catalog;
    expect(catalog.documentTypes.find((d: { documentType: string }) => d.documentType === 'LAB_RESULT').notice).toMatchObject({ title: 'Khuyến cáo khách hàng' });
    expect(catalog.documentTypes.find((d: { documentType: string }) => d.documentType === 'IMAGING_RESULT').notice).toBeNull();

    // Sửa nội dung + đổi tiêu đề → lưu, lần đọc sau (và bản "resolved" dùng khi in) thấy đúng nội dung mới.
    const created = await request(app.getHttpServer())
      .post(API)
      .set(authed(adminToken))
      .send({ documentType: 'LAB_RESULT', name: 'Kết quả xét nghiệm A4', paperSize: 'A4', config: { ...lab.config, notice: { show: true, title: 'Lưu ý', text: '- Kết quả chỉ có giá trị với mẫu đã xét nghiệm.' } } });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const resolvedLab = (await resolved(doctorToken)).find((i) => i.documentType === 'LAB_RESULT')!;
    expect(resolvedLab.config.notice).toEqual({ show: true, title: 'Lưu ý', text: '- Kết quả chỉ có giá trị với mẫu đã xét nghiệm.' });

    // Tắt khối khuyến cáo.
    const off = await request(app.getHttpServer())
      .patch(`${API}/${created.body.data.id}`)
      .set(authed(adminToken))
      .send({ config: { ...created.body.data.config, notice: { show: false, title: 'Lưu ý', text: 'x' } }, version: created.body.data.version });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect((await resolved(doctorToken)).find((i) => i.documentType === 'LAB_RESULT')!.config.notice?.show).toBe(false);
  });

  it('thêm bản KHÁC khổ dựng sẵn: bản dựng sẵn được LƯU làm mặc định, bản mới không mặc định (không biến mất)', async () => {
    const res = await request(app.getHttpServer())
      .post(API)
      .set(authed(adminToken))
      .send({ documentType: 'PRESCRIPTION', name: 'Đơn thuốc A5 — kẹp sổ', paperSize: 'A5' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ documentType: 'PRESCRIPTION', paperSize: 'A5', isDefault: false, isBuiltin: false, version: 1 });

    const items = ofType(await list(adminToken), 'PRESCRIPTION');
    expect(items.map((i) => [i.paperSize, i.isDefault]).sort()).toEqual([
      ['A4', true],
      ['A5', false],
    ]);
    expect((await resolved(adminToken)).find((r) => r.documentType === 'PRESCRIPTION')!.paperSize).toBe('A4');
  });

  it('trùng khổ giấy cho cùng chứng từ → 409 PRINT_TEMPLATE_DUPLICATE_PAPER', async () => {
    const res = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'PRESCRIPTION', name: 'Lại A5', paperSize: 'A5' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PRINT_TEMPLATE_DUPLICATE_PAPER');
  });

  it('K80 chỉ cho chứng từ TIỀN: đơn thuốc/phiếu kho → 422 PRINT_TEMPLATE_PAPER_NOT_ALLOWED; phiếu thu → được', async () => {
    for (const documentType of ['PRESCRIPTION', 'STOCK_RECEIPT', 'MEDICAL_RECORD']) {
      const res = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType, name: 'K80', paperSize: 'K80' });
      expect(res.status, documentType).toBe(422);
      expect(res.body.error.code).toBe('PRINT_TEMPLATE_PAPER_NOT_ALLOWED');
    }
    const ok = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'INVOICE', name: 'Phiếu thu K80', paperSize: 'K80' });
    expect(ok.status).toBe(200);
    expect(ok.body.data.config).toEqual(withDefaultPrintOptions('INVOICE', buildDefaultPrintTemplateConfig('K80')));
    expect(ok.body.data.config.footer.showSignature).toBe(false);
    expect(ok.body.data.config.header.showLogo).toBe(false);
  });

  it('cấu hình sai (lề âm / >40 / 4 liên / tiêu đề quá dài) → 400', async () => {
    const base = buildDefaultPrintTemplateConfig('A4');
    const bad = [
      { ...base, margins: { ...base.margins, topMm: -1 } },
      { ...base, margins: { ...base.margins, leftMm: 41 } },
      { ...base, copies: { count: 4, labels: [] } },
      { ...base, title: { text: 'x'.repeat(61) } },
    ];
    for (const config of bad) {
      const res = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'STOCK_ISSUE', name: 'Lỗi', paperSize: 'A4', config });
      expect(res.status).toBe(400);
    }
  });

  it('bác sĩ/lễ tân (không clinic_config.update) không tạo/sửa/xoá/thiết lập nhanh được → 403', async () => {
    const body = { documentType: 'STOCK_COUNT', name: 'X', paperSize: 'A4' };
    for (const token of [doctorToken, receptionistToken]) {
      expect((await request(app.getHttpServer()).post(API).set(authed(token)).send(body)).status).toBe(403);
      expect((await request(app.getHttpServer()).patch(`${API}/${randomUUID()}`).set(authed(token)).send({ version: 1 })).status).toBe(403);
      expect((await request(app.getHttpServer()).delete(`${API}/${randomUUID()}`).set(authed(token)).send({ version: 1 })).status).toBe(403);
      expect((await request(app.getHttpServer()).post(`${API}/quick-setup`).set(authed(token)).send({})).status).toBe(403);
    }
  });

  it('sửa tên + cấu hình (2 liên, ghi chú): lưu đúng, tăng version; version cũ → 409 CONCURRENT_MODIFICATION', async () => {
    const a5 = ofType(await list(adminToken), 'PRESCRIPTION').find((i) => i.paperSize === 'A5')!;
    const config = { ...a5.config, copies: { count: 2, labels: ['Liên 1 — Lưu', 'Liên 2 — Khách hàng'] }, footer: { ...a5.config.footer, note: 'Tái khám theo lịch hẹn.' } };
    const res = await request(app.getHttpServer()).patch(`${API}/${a5.id}`).set(authed(adminToken)).send({ name: 'Đơn thuốc A5 — sửa', config, version: a5.version });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ name: 'Đơn thuốc A5 — sửa', version: 2 });
    expect(res.body.data.config.copies.count).toBe(2);
    expect(res.body.data.config.footer.note).toBe('Tái khám theo lịch hẹn.');

    const stale = await request(app.getHttpServer()).patch(`${API}/${a5.id}`).set(authed(adminToken)).send({ name: 'Cũ', version: a5.version });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONCURRENT_MODIFICATION');
  });

  it('2 yêu cầu sửa ĐỒNG THỜI cùng version → đúng 1 thành công, 1 bị 409 (không ghi trộn)', async () => {
    const a5 = ofType(await list(adminToken), 'PRESCRIPTION').find((i) => i.paperSize === 'A5')!;
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer()).patch(`${API}/${a5.id}`).set(authed(adminToken)).send({ name: 'Song song 1', version: a5.version }),
      request(app.getHttpServer()).patch(`${API}/${a5.id}`).set(authed(adminToken)).send({ name: 'Song song 2', version: a5.version }),
    ]);
    expect([r1.status, r2.status].sort()).toEqual([200, 409]);
  });

  it('đặt bản A5 làm MẶC ĐỊNH: bản A4 tự bỏ cờ (luôn đúng 1 mặc định), resolved đổi sang A5', async () => {
    const a5 = ofType(await list(adminToken), 'PRESCRIPTION').find((i) => i.paperSize === 'A5')!;
    const res = await request(app.getHttpServer()).patch(`${API}/${a5.id}`).set(authed(adminToken)).send({ isDefault: true, version: a5.version });
    expect(res.status).toBe(200);
    const items = ofType(await list(adminToken), 'PRESCRIPTION');
    expect(items.filter((i) => i.isDefault).map((i) => i.paperSize)).toEqual(['A5']);
    expect((await resolved(doctorToken)).find((r) => r.documentType === 'PRESCRIPTION')!.paperSize).toBe('A5');
    // DB: partial unique index luôn đúng 1 mặc định
    const defaults = await privileged.printTemplate.count({ where: { tenantId: fixture.tenantA.id, documentType: 'PRESCRIPTION', isDefault: true, deletedAt: null } });
    expect(defaults).toBe(1);
  });

  it('xoá bản đang là mặc định khi còn bản khác → 409 PRINT_TEMPLATE_DEFAULT_CANNOT_DELETE; xoá bản không mặc định → được', async () => {
    const items = ofType(await list(adminToken), 'PRESCRIPTION');
    const def = items.find((i) => i.isDefault)!;
    const other = items.find((i) => !i.isDefault)!;
    const blocked = await request(app.getHttpServer()).delete(`${API}/${def.id}`).set(authed(adminToken)).send({ version: def.version });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('PRINT_TEMPLATE_DEFAULT_CANNOT_DELETE');

    const ok = await request(app.getHttpServer()).delete(`${API}/${other.id}`).set(authed(adminToken)).send({ version: other.version });
    expect(ok.status).toBe(200);
    expect(ofType(await list(adminToken), 'PRESCRIPTION').map((i) => i.id)).toEqual([def.id]);

    // Xoá bản duy nhất (đang mặc định) → quay về bản dựng sẵn
    const last = ofType(await list(adminToken), 'PRESCRIPTION')[0]!;
    expect((await request(app.getHttpServer()).delete(`${API}/${last.id}`).set(authed(adminToken)).send({ version: last.version })).status).toBe(200);
    const back = ofType(await list(adminToken), 'PRESCRIPTION');
    expect(back).toHaveLength(1);
    expect(back[0]).toMatchObject({ id: null, isBuiltin: true, paperSize: 'A4' });
  });

  it('xoá với version cũ → 409; id không tồn tại → 404', async () => {
    const created = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'STOCK_COUNT', name: 'Kiểm kê A5', paperSize: 'A5' });
    const row = created.body.data as PrintTemplate;
    expect((await request(app.getHttpServer()).delete(`${API}/${row.id}`).set(authed(adminToken)).send({ version: 99 })).status).toBe(409);
    expect((await request(app.getHttpServer()).delete(`${API}/${randomUUID()}`).set(authed(adminToken)).send({ version: 1 })).status).toBe(404);
  });

  it('"Thiết lập nhanh" MONEY_A5_REST_A4: chứng từ tiền → A5, còn lại A4 (Bệnh án luôn A4), ghi đè đầu trang, đặt mặc định; chạy lại không lỗi', async () => {
    const header = { showLogo: true, showClinicName: true, showBranchName: true, showAddress: false, showPhone: true, showTaxCode: true, showDivider: false };
    const body = { paperPreset: 'MONEY_A5_REST_A4', header, documentTypes: ['INVOICE', 'WALLET_TOPUP_RECEIPT', 'PRESCRIPTION', 'MEDICAL_RECORD', 'STOCK_RECEIPT'] };
    const res = await request(app.getHttpServer()).post(`${API}/quick-setup`).set(authed(adminToken)).send(body);
    expect(res.status).toBe(200);
    expect(res.body.data.appliedCount).toBe(5);

    const r = await resolved(receptionistToken);
    const paper = (t: string) => r.find((x) => x.documentType === t)!.paperSize;
    expect(paper('INVOICE')).toBe('A5');
    expect(paper('WALLET_TOPUP_RECEIPT')).toBe('A5');
    expect(paper('PRESCRIPTION')).toBe('A4');
    expect(paper('MEDICAL_RECORD')).toBe('A4');
    expect(paper('STOCK_RECEIPT')).toBe('A4');
    expect(r.find((x) => x.documentType === 'INVOICE')!.config.header).toEqual(header);
    // Chứng từ KHÔNG chọn giữ nguyên
    expect(paper('CASH_VOUCHER')).toBe('A5');

    const again = await request(app.getHttpServer()).post(`${API}/quick-setup`).set(authed(adminToken)).send(body);
    expect(again.status).toBe(200);
    // Vẫn đúng 1 mặc định/chứng từ, không trùng khổ
    for (const documentType of ['INVOICE', 'PRESCRIPTION', 'MEDICAL_RECORD']) {
      const rows = await privileged.printTemplate.findMany({ where: { tenantId: fixture.tenantA.id, documentType: documentType as never, deletedAt: null } });
      expect(rows.filter((x) => x.isDefault)).toHaveLength(1);
      expect(new Set(rows.map((x) => x.paperSize)).size).toBe(rows.length);
    }
  });

  it('"Thiết lập nhanh" KEEP giữ khổ đang dùng (không đổi khổ), chỉ ghi đè đầu trang; ALL_A4 đưa phiếu thu về A4', async () => {
    const header = { showLogo: false, showClinicName: true, showAddress: true, showPhone: true, showTaxCode: false, showDivider: true };
    await request(app.getHttpServer()).post(`${API}/quick-setup`).set(authed(adminToken)).send({ paperPreset: 'KEEP', header, documentTypes: ['INVOICE'] });
    const keep = (await resolved(adminToken)).find((x) => x.documentType === 'INVOICE')!;
    expect(keep.paperSize).toBe('A5');
    expect(keep.config.header.showLogo).toBe(false);

    await request(app.getHttpServer()).post(`${API}/quick-setup`).set(authed(adminToken)).send({ paperPreset: 'ALL_A4', header, documentTypes: ['INVOICE'] });
    expect((await resolved(adminToken)).find((x) => x.documentType === 'INVOICE')!.paperSize).toBe('A4');
  });

  it('"Thiết lập nhanh" đổi sang khổ CHƯA có bản mẫu → bản mới KẾ THỪA tiêu đề, chữ ký, số liên của bản đang dùng (không quay về mặc định trơn); đầu trang theo bước thiết lập', async () => {
    const custom = {
      ...buildDefaultPrintTemplateConfig('A5'),
      title: { text: 'Phiếu thu chi riêng' },
      footer: { note: 'Ghi chú riêng', showSignature: false, showSignatureHint: false },
      copies: { count: 2, labels: ['Liên lưu', 'Liên bệnh nhân', ''] },
    };
    const created = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'CASH_VOUCHER', name: 'Phiếu thu chi A5', paperSize: 'A5', config: custom, isDefault: true });
    expect(created.status, JSON.stringify(created.body)).toBeLessThan(300);

    const header = { showLogo: false, showClinicName: true, showBranchName: true, showAddress: true, showPhone: false, showTaxCode: false, showDivider: true };
    const res = await request(app.getHttpServer()).post(`${API}/quick-setup`).set(authed(adminToken)).send({ paperPreset: 'ALL_A4', header, documentTypes: ['CASH_VOUCHER'] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);

    const now = (await resolved(adminToken)).find((x) => x.documentType === 'CASH_VOUCHER')!;
    expect(now.paperSize).toBe('A4');
    expect(now.config.title.text).toBe('Phiếu thu chi riêng');
    expect(now.config.footer).toEqual({ note: 'Ghi chú riêng', showSignature: false, showSignatureHint: false });
    expect(now.config.copies.count).toBe(2);
    expect(now.config.header).toEqual(header);
  });

  it('cấu hình lưu hỏng trong DB → rơi về mặc định theo khổ giấy (không làm vỡ in/danh sách)', async () => {
    const row = await privileged.printTemplate.create({
      data: {
        tenantId: fixture.tenantA.id,
        documentType: 'STOCK_TRANSFER',
        paperSize: 'A4',
        name: 'Hỏng',
        isDefault: true,
        configJson: { margins: 'sai' },
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
    const items = ofType(await list(adminToken), 'STOCK_TRANSFER');
    expect(items[0]!.id).toBe(row.id);
    expect(items[0]!.config).toEqual(buildDefaultPrintTemplateConfig('A4'));
    expect((await resolved(doctorToken)).find((r) => r.documentType === 'STOCK_TRANSFER')!.config).toEqual(buildDefaultPrintTemplateConfig('A4'));
  });

  it('cách ly tenant: tenant B không thấy bản mẫu của A (vẫn dựng sẵn), không sửa/xoá được id của A → 404', async () => {
    const itemsB = await list(tenantBAdminToken);
    expect(itemsB.every((i) => i.isBuiltin)).toBe(true);
    const a = await privileged.printTemplate.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, deletedAt: null } });
    expect((await request(app.getHttpServer()).patch(`${API}/${a.id}`).set(authed(tenantBAdminToken)).send({ name: 'Xâm nhập', version: a.version })).status).toBe(404);
    expect((await request(app.getHttpServer()).delete(`${API}/${a.id}`).set(authed(tenantBAdminToken)).send({ version: a.version })).status).toBe(404);
    const rB = await resolved(tenantBAdminToken);
    expect(rB.find((r) => r.documentType === 'INVOICE')!.paperSize).toBe('A5');
  });

  it('"Nhãn thuốc" (#267): 3 khổ tem, mặc định 70×40, bản dựng sẵn có khối medicineLabel (tắt hết) và KHÔNG mang khối tuỳ chọn tem ống nghiệm; khổ không hợp lệ bị từ chối', async () => {
    const res = await request(app.getHttpServer()).get(API).set(authed(adminToken));
    const info = res.body.data.catalog.documentTypes.find((d: { documentType: string }) => d.documentType === 'MEDICINE_LABEL');
    expect(info).toMatchObject({ group: 'Kho', allowedPapers: ['LABEL_50X30', 'LABEL_70X40', 'LABEL_60X40'], defaultPaper: 'LABEL_70X40' });

    const builtin = (res.body.data.items as PrintTemplate[]).find((i) => i.documentType === 'MEDICINE_LABEL')!;
    expect(builtin).toMatchObject({ paperSize: 'LABEL_70X40', isBuiltin: true, isDefault: true });
    expect(builtin.config.medicineLabel).toEqual({ showClinic: false, showDate: false, showLot: false });
    expect(builtin.config.label).toBeUndefined();

    // Tem ống nghiệm KHÔNG nhận medicineLabel (hai chứng từ dùng chung khổ 50×30 nhưng tuỳ chọn riêng).
    const specimen = (res.body.data.items as PrintTemplate[]).find((i) => i.documentType === 'SPECIMEN_LABEL')!;
    expect(specimen.config.medicineLabel).toBeUndefined();
    expect(specimen.config.label).toBeDefined();

    const asDoctor = (await resolved(doctorToken)).find((i) => i.documentType === 'MEDICINE_LABEL')!;
    expect(asDoctor).toMatchObject({ paperSize: 'LABEL_70X40', widthMm: 70, heightMm: 40 });
    expect(asDoctor.options.map((o) => o.paperSize)).toEqual(['LABEL_50X30', 'LABEL_70X40', 'LABEL_60X40']);

    const badPaper = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'MEDICINE_LABEL', name: 'Nhãn A4', paperSize: 'A4' });
    expect(badPaper.status).toBeGreaterThanOrEqual(400);
    const badType = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'INVOICE', name: 'Phiếu thu tem thuốc', paperSize: 'LABEL_70X40' });
    expect(badType.status).toBeGreaterThanOrEqual(400);
  });

  it('"Nhãn thuốc" (#267): bật Lô/HSD ở khổ 60×40 → lưu và đọc lại đúng, các khổ tem khác kế thừa tuỳ chọn', async () => {
    const config = { ...withDefaultPrintOptions('MEDICINE_LABEL', buildDefaultPrintTemplateConfig('LABEL_60X40')), medicineLabel: { showClinic: true, showDate: false, showLot: true } };
    const created = await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'MEDICINE_LABEL', name: 'Nhãn thuốc 60x40', paperSize: 'LABEL_60X40', config });
    expect(created.status).toBe(200);
    expect(created.body.data.config.medicineLabel).toEqual({ showClinic: true, showDate: false, showLot: true });

    const stored = (await list(adminToken)).filter((i) => i.documentType === 'MEDICINE_LABEL');
    expect(stored.map((i) => i.paperSize).sort()).toEqual(['LABEL_60X40', 'LABEL_70X40']);
    // Khổ 50×30 chưa có bản mẫu → kế thừa từ bản MẶC ĐỊNH (70×40, tắt hết), khổ 60×40 dùng đúng cấu hình đã lưu.
    const options = (await resolved(doctorToken)).find((i) => i.documentType === 'MEDICINE_LABEL')!.options;
    expect(options.find((o) => o.paperSize === 'LABEL_60X40')!.config.medicineLabel).toEqual({ showClinic: true, showDate: false, showLot: true });
    expect(options.find((o) => o.paperSize === 'LABEL_50X30')!.config.medicineLabel).toEqual({ showClinic: false, showDate: false, showLot: false });
  });

  it('Đơn thuốc (#356): bản mẫu cũ gửi công tắc của mục bắt buộc thì bị bỏ, thiếu khuyến cáo mua thuốc thì coi như bật 5 ngày; tắt được và lưu lại', async () => {
    const builtin = (await list(adminToken)).find((i) => i.documentType === 'PRESCRIPTION')!;
    const legacyInfo = { showPatientCode: true, showNationalId: false, nationalIdWhenMissing: 'dots', showAddress: false, showPhone: false, showWeight: true, showGuardian: false, showCourse: true, showQuantityInWords: false, showReceiverBox: true, padSmallQuantity: false };
    const legacy = await request(app.getHttpServer())
      .post(API)
      .set(authed(adminToken))
      .send({ documentType: 'PRESCRIPTION', name: 'Đơn thuốc A5 (bản cũ)', paperSize: 'A5', config: { ...builtin.config, prescriptionInfo: legacyInfo } });
    expect(legacy.status).toBe(200);
    expect(legacy.body.data.config.prescriptionInfo).toEqual({ showPatientCode: true, showWeight: true, showCourse: true, showReceiverBox: true, showPurchaseAdvice: true, purchaseWithinDays: 5 });

    const off = await request(app.getHttpServer())
      .patch(`${API}/${legacy.body.data.id}`)
      .set(authed(adminToken))
      .send({ version: legacy.body.data.version, config: { ...legacy.body.data.config, prescriptionInfo: { ...legacy.body.data.config.prescriptionInfo, showPurchaseAdvice: false } } });
    expect(off.status).toBe(200);
    expect(off.body.data.config.prescriptionInfo.showPurchaseAdvice).toBe(false);
  });

  it('Bệnh án (#272): khối "Bộ hồ sơ khi in một lượt khám" mặc định kèm hết, tắt được, lưu và đọc lại đúng ở cả danh sách lẫn resolved; chứng từ khác không có khối', async () => {
    const all = await list(adminToken);
    const builtin = all.find((i) => i.documentType === 'MEDICAL_RECORD')!;
    expect(builtin.config.recordBundle).toEqual({ includeParaclinical: true, includePrescriptions: true, includeDeclined: true });
    expect(all.filter((i) => i.documentType !== 'MEDICAL_RECORD').every((i) => i.config.recordBundle === undefined)).toBe(true);

    // Cấu hình lưu từ bản cũ (chưa có khối) vẫn đọc được và coi như kèm hết.
    const legacyConfig: Record<string, unknown> = { ...builtin.config };
    delete legacyConfig.recordBundle;
    // Các test trước ("Thiết lập nhanh") có thể đã lưu sẵn bản Bệnh án A4: có thì sửa bản đó, chưa thì tạo mới.
    const created = builtin.id
      ? await request(app.getHttpServer()).patch(`${API}/${builtin.id}`).set(authed(adminToken)).send({ version: builtin.version, config: legacyConfig })
      : await request(app.getHttpServer()).post(API).set(authed(adminToken)).send({ documentType: 'MEDICAL_RECORD', name: 'Bệnh án A4 (bản cũ)', paperSize: 'A4', config: legacyConfig });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    expect(created.body.data.config.recordBundle).toEqual({ includeParaclinical: true, includePrescriptions: true, includeDeclined: true });

    const off = await request(app.getHttpServer())
      .patch(`${API}/${created.body.data.id}`)
      .set(authed(adminToken))
      .send({ version: created.body.data.version, config: { ...created.body.data.config, recordBundle: { includeParaclinical: false, includePrescriptions: true } } });
    expect(off.status, JSON.stringify(off.body)).toBe(200);
    expect(off.body.data.config.recordBundle).toEqual({ includeParaclinical: false, includePrescriptions: true });

    const resolved = await request(app.getHttpServer()).get(`${API}/resolved`).set(authed(adminToken));
    expect(resolved.status).toBe(200);
    const record = (resolved.body.data.items as { documentType: string; config: PrintTemplate['config'] }[]).find((i) => i.documentType === 'MEDICAL_RECORD')!;
    expect(record.config.recordBundle).toEqual({ includeParaclinical: false, includePrescriptions: true });

    const bad = await request(app.getHttpServer())
      .patch(`${API}/${created.body.data.id}`)
      .set(authed(adminToken))
      .send({ version: off.body.data.version, config: { ...off.body.data.config, recordBundle: { includeParaclinical: 'x' } } });
    expect(bad.status).toBe(400);
  });

  it('ghi audit log cho tạo/sửa/xoá/thiết lập nhanh', async () => {
    const audit = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityType: 'print_template' } });
    const actions = new Set(audit.map((a) => a.action));
    for (const action of ['print_template.created', 'print_template.updated', 'print_template.deleted', 'print_template.quick_setup']) {
      expect(actions.has(action), action).toBe(true);
    }
  });
});
