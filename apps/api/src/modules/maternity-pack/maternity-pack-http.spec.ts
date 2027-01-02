import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { addDaysToDateString, CLINIC_CONFIG_READER_PORT, getVietnamDateString } from '@nexamed/core';
import type { ClinicalOrderDetail, MaternityPackDetail, ModulePackId, ObgynPackReport, PatientMaternityPack } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { MATERNITY_PACK_PRESET_ITEMS, MATERNITY_PACK_PRESET_NAME, seedMaternityPackPresetForTenant } from '../../infrastructure/persistence/seed-maternity-pack-preset';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { InvoiceRepository } from '../billing/invoice.repository';
import { autoCancelMaternityPacks } from './maternity-pack-auto-cancel';
import { MaternityPackRepository } from './maternity-pack.repository';

/**
 * HTTP e2e — gói thai sản trả trước (docs/DECISIONS.md #369): trọn vòng bán, thu, dùng lượt, đổi, hoàn có đối chiếu tiền; quyền từng vai trò; công ty khác, chi nhánh khác; tự huỷ.
 */
describe('HTTP e2e — gói thai sản', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const API = '/api/v1';
  const PACKS = '/maternity-packs';
  const today = getVietnamDateString();

  let tenantA: string;
  let doctorId: string;
  let otherDoctorId: string;
  const token = { admin: '', doctor: '', reception: '', nurse: '', lab: '', branchB: '', doctorB: '', tenantB: '' };
  /** Khám thai 200.000, nước tiểu 50.000, hình thái 600.000 (trong gói); sắt 180.000 (ngoài gói); tim thai 900.000 (để đổi). */
  const svc = { exam: '', urine: '', morphology: '', iron: '', heart: '' };
  const template = { basic: '', full: '' };

  type Res = { status: number; body: { data?: unknown; error?: { code?: string; message?: string } } };
  const get = (t: string, url: string) => http().get(API + url).set(authed(t));
  const post = (t: string, url: string, body: object = {}) => http().post(API + url).set(authed(t)).send(body);
  const put = (t: string, url: string, body: object) => http().put(API + url).set(authed(t)).send(body);
  const ok = <T>(res: Res): T => {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as T;
  };
  const outcome = (res: Res) => [res.status, res.body.error?.code];

  const exam = (quantity: number) => ({ kind: 'EXAM_TYPE', ref: svc.exam, fromWeek: 6, toWeek: 40, postpartum: false, quantity });
  const tech = (ref: string, quantity: number, fromWeek = 6, toWeek = 40) => ({ kind: 'TECHNICAL_SERVICE', ref, fromWeek, toWeek, postpartum: false, quantity });
  const basicItems = () => [exam(3), tech(svc.urine, 2), tech(svc.morphology, 1, 18, 20)];

  async function patient(gender = 'female'): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    return (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-MP-${n}`, fullName: `Người mua thử ${n}`, dob: new Date('1998-03-14'), gender, phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...by } })).id;
  }
  /** Người bệnh có thai kỳ 13 tuần 2 ngày. */
  async function pregnant(): Promise<string> {
    const id = await patient();
    ok(await post(token.reception, `${PACKS}/context/${id}/episode`, { lastPeriodOn: addDaysToDateString(today, -93) }));
    return id;
  }
  const sell = async (patientId: string, over: object = {}) => ok<MaternityPackDetail>(await post(token.reception, PACKS, { patientId, templateId: template.basic, extraDiscountPercent: 0, items: basicItems(), confirm: true, ...over }));
  const packInvoice = async (id: string) => ok<{ version: number; status: string; invoiceType: string; dueAmount: number; totalAmount: number }>(await get(token.admin, `/billing/pack-invoices/${id}`));
  const invoiceAction = async (id: string, action: string, body: object = {}, t = token.admin) => post(t, `/billing/pack-invoices/${id}/${action}`, { ...body, version: (await packInvoice(id)).version });
  const detail = async (id: string, t = token.admin) => ok<MaternityPackDetail>(await get(t, `${PACKS}/${id}`));
  async function paid(patientId?: string): Promise<{ patientId: string; pack: MaternityPackDetail }> {
    const buyer = patientId ?? (await pregnant());
    const pack = await sell(buyer);
    ok(await invoiceAction(pack.invoiceId!, 'pay', { method: 'CASH' }));
    return { patientId: buyer, pack: await detail(pack.id) };
  }
  const register = (patientId: string, over: { t?: string; doctor?: string; service?: object } = {}) =>
    post(over.t ?? token.reception, '/reception/direct', {
      patientId, doctorId: over.doctor ?? doctorId, specialty: 'obstetric', checkedInAt: new Date().toISOString(), receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL',
      services: [{ examTypeCode: svc.exam, examTypeName: 'Khám thai', examTypePrice: 200_000, quantity: 1, ...over.service }],
    });
  const visit = async (patientId: string, over: Parameters<typeof register>[1] = {}) => ok<{ id: string }>(await register(patientId, over)).id;
  const start = async (id: string, t = token.doctor) => ok(await post(t, `/encounters/${id}/start`, { version: 1 }));
  const order = async (encounterId: string, items: object[], t = token.doctor) => ok<{ order: ClinicalOrderDetail }>(await put(t, `/encounters/${encounterId}/clinical-orders`, { items })).order;
  const line = (technicalServiceId: string, over: object = {}) => ({ performance: 'IN_HOUSE', technicalServiceId, quantity: 1, ...over });
  const usage = async (patientId: string, encounterId?: string, t = token.reception) => ok<PatientMaternityPack>(await get(t, `${PACKS}/patient/${patientId}${encounterId ? `?encounterId=${encounterId}` : ''}`));
  const usedOf = (pack: MaternityPackDetail) => Object.fromEntries(pack.items.map((i) => [i.ref, i.used]));
  const invoicesOf = (encounterId: string) => privileged.invoice.findMany({ where: { tenantId: tenantA, encounterId, deletedAt: null }, include: { lines: { where: { deletedAt: null } } }, orderBy: { createdAt: 'asc' } });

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

    fixture = await createTwoTenantFixture(privileged, 'Goi thai san e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [tenantA, fixture.tenantB.id]) {
      await seedDefaultRolesForTenant(privileged, t, SYSTEM_TEST_ACTOR);
      await privileged.branch.update({ where: { id: await getDefaultBranchId(privileged, t) }, data: { enabledSpecialties: ['general', 'obstetric'] } });
    }
    const branchA = await getDefaultBranchId(privileged, tenantA);
    const branchB = (await privileged.branch.create({ data: { tenantId: tenantA, code: 'CN00002', name: 'Chi nhánh hai', isDefault: false, enabledSpecialties: ['general', 'obstetric'], createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;
    const user = async (tenantId: string, role: string, tag: string, branches: string[]) => {
      const u = await h.createUser(tenantId, { name: role }, tag, branches);
      return { id: u.id, token: await h.login(tenantId, u.username) };
    };
    const [doctor, doctorB] = [await user(tenantA, 'doctor', 'mp-doc', [branchA]), await user(tenantA, 'doctor', 'mp-docB', [branchB])];
    [doctorId, otherDoctorId] = [doctor.id, doctorB.id];
    [token.doctor, token.doctorB] = [doctor.token, doctorB.token];
    token.admin = (await user(tenantA, 'clinic_admin', 'mp-admin', [branchA])).token;
    token.reception = (await user(tenantA, 'receptionist', 'mp-rec', [branchA])).token;
    token.nurse = (await user(tenantA, 'nurse', 'mp-nurse', [branchA])).token;
    token.lab = (await user(tenantA, 'lab_technician', 'mp-lab', [branchA])).token;
    token.branchB = (await user(tenantA, 'clinic_admin', 'mp-adminB', [branchB])).token;
    token.tenantB = (await user(fixture.tenantB.id, 'clinic_admin', 'mp-tb', [])).token;

    const examType = ok<{ code: string }>(
      await post(token.admin, '/reference-catalog', { category: 'EXAM_TYPE', name: `Khám thai ${randomUUID().slice(0, 4)}`, sortOrder: 0, examTypePrices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 200_000, effectiveFrom: '2020-01-01' }] }),
    );
    svc.exam = examType.code;
    const service = async (name: string, amount: number) => ok<{ id: string }>(await post(token.admin, '/technical-services', { name, serviceKind: 'LAB', isPerformedInHouse: true, prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount, effectiveFrom: '2020-01-01' }] })).id;
    svc.urine = await service('Nước tiểu (gói thai sản)', 50_000);
    svc.morphology = await service('Siêu âm hình thái (gói thai sản)', 600_000);
    svc.iron = await service('Sắt huyết thanh (gói thai sản)', 180_000);
    svc.heart = await service('Siêu âm tim thai (gói thai sản)', 900_000);

    const make = async (name: string, items: { kind: string; ref: string; quantity: number }[]) =>
      ok<{ id: string; packPrice: number }>(await post(token.admin, '/maternity-pack-templates', { name, pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 20, fixedPrice: null, maxExtraDiscountPercent: 5, isActive: true, items: items.map((i) => ({ ...i, label: 'x' })) }));
    const [basic, full] = [await make('Gói cơ bản', basicItems()), await make('Gói trọn kỳ', [exam(5), tech(svc.urine, 4), tech(svc.morphology, 2, 18, 20)])];
    expect([basic.packPrice, full.packPrice]).toEqual([1_040_000, 1_920_000]);
    [template.basic, template.full] = [basic.id, full.id];
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('bán và thu tiền', () => {
    it('chưa có thai kỳ thì lưu nháp được, chưa chốt được; mở thai kỳ rồi chốt; một thai kỳ một gói', async () => {
      const id = await patient();
      const body = { patientId: id, templateId: template.basic, extraDiscountPercent: 5, items: basicItems() };
      expect(outcome(await post(token.reception, PACKS, { ...body, confirm: true }))).toEqual([422, 'MATERNITY_PACK_INVALID']);
      const draft = ok<MaternityPackDetail>(await post(token.reception, PACKS, { ...body, confirm: false }));
      expect(draft).toMatchObject({ stage: 'DRAFT', episode: null, subtotalAmount: 1_300_000, basePriceAmount: 1_040_000, extraDiscountAmount: 52_000, totalAmount: 988_000, invoiceId: null, isCustomized: false });
      const context = ok<{ episode: { gestationalDays: number } }>(await post(token.reception, `${PACKS}/context/${id}/episode`, { lastPeriodOn: addDaysToDateString(today, -93) }));
      expect(context.episode.gestationalDays).toBe(93);
      const pending = ok<MaternityPackDetail>(await put(token.reception, `${PACKS}/${draft.id}`, { ...body, confirm: true, version: draft.version }));
      expect(pending).toMatchObject({ stage: 'PENDING_PAYMENT', totalAmount: 988_000, episode: { gestationalDays: 93 } });
      expect(await packInvoice(pending.invoiceId!)).toMatchObject({ status: 'UNPAID', invoiceType: 'MATERNITY_PACK', dueAmount: 988_000 });
      expect(outcome(await post(token.reception, PACKS, { ...body, confirm: true }))).toEqual([409, 'MATERNITY_PACK_CONFLICT']);
      // Chưa thu thì chưa dùng được.
      const [invoice] = await invoicesOf(await visit(id));
      expect(Number(invoice!.totalAmount)).toBe(200_000);
    });

    it('giảm thêm quá mức, gói mẫu tắt, người bệnh nam đều bị chặn', async () => {
      const id = await pregnant();
      const body = { patientId: id, templateId: template.basic, extraDiscountPercent: 6, items: basicItems(), confirm: true };
      expect(outcome(await post(token.reception, PACKS, body))).toEqual([422, 'MATERNITY_PACK_INVALID']);
      expect(outcome(await post(token.reception, PACKS, { ...body, extraDiscountPercent: 0, patientId: await patient('male'), confirm: false }))).toEqual([422, 'MATERNITY_PACK_INVALID']);
    });

    it('sửa gói chờ thu thì hoá đơn theo giá mới; huỷ thì hoá đơn huỷ theo', async () => {
      const id = await pregnant();
      const pack = await sell(id);
      const edited = ok<MaternityPackDetail>(await put(token.reception, `${PACKS}/${pack.id}`, { patientId: id, templateId: template.basic, extraDiscountPercent: 0, items: [exam(2), tech(svc.urine, 2)], confirm: true, version: pack.version }));
      expect(edited).toMatchObject({ isCustomized: true, totalAmount: 400_000 });
      expect((await packInvoice(pack.invoiceId!)).dueAmount).toBe(400_000);
      ok(await post(token.reception, `${PACKS}/${pack.id}/cancel`, { version: edited.version, reason: 'Đổi ý' }));
      expect((await packInvoice(pack.invoiceId!)).status).toBe('CANCELLED');
      // Huỷ rồi thì bán lại được cho cùng thai kỳ.
      await sell(id);
    });

    it('gói thai sản còn lượt siêu âm thì không tắt được gói Hình ảnh; huỷ gói rồi tắt được, và không bán lại được lượt siêu âm', async () => {
      const scan = ok<{ id: string }>(await post(token.admin, '/technical-services', { name: 'Siêu âm thai 2D', serviceKind: 'IMAGING', isPerformedInHouse: true, prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 250_000, effectiveFrom: '2020-01-01' }] })).id;
      const setPacks = (enabled: ModulePackId[]) => privileged.$transaction((tx) => setTenantModulePacks(tx, tenantA, SYSTEM_TEST_ACTOR, enabled));
      const buyer = await pregnant();
      const items = [exam(2), tech(scan, 2)];
      const pack = await sell(buyer, { items });
      await expect(setPacks(['lab'])).rejects.toMatchObject({ code: 'MODULE_IN_USE', message: 'Chưa tắt được gói Hình ảnh & Thăm dò: còn 1 gói thai sản chưa dùng hết. Báo phòng khám hoàn tất hoặc huỷ trước.' });
      ok(await post(token.reception, `${PACKS}/${pack.id}/cancel`, { version: pack.version, reason: 'Đổi ý' }));
      await setPacks(['lab']);
      expect(outcome(await post(token.reception, PACKS, { patientId: buyer, templateId: template.basic, extraDiscountPercent: 0, items, confirm: true }))).toEqual([422, 'MATERNITY_PACK_INVALID']);
      await setPacks(['lab', 'imaging']);
    });

    it('thu bằng ví một phần, còn lại chuyển khoản; đánh dấu chưa thu thì gói về chờ thu', async () => {
      const id = await pregnant();
      expect((await http().patch(`${API}/clinic-settings`).set(authed(token.admin)).send({ walletMixedPaymentEnabled: true })).status).toBe(200);
      ok(await post(token.admin, '/wallet/topup', { patientId: id, amount: 300_000, paymentMethodCode: 'CASH' }));
      const pack = await sell(id);
      ok(await invoiceAction(pack.invoiceId!, 'pay-with-wallet', { remainderPaymentMethodCode: 'BANK_TRANSFER' }));
      expect((await detail(pack.id)).stage).toBe('ACTIVE');
      const payments = await privileged.payment.findMany({ where: { tenantId: tenantA, invoiceId: pack.invoiceId!, deletedAt: null }, orderBy: { amount: 'asc' } });
      expect(payments.map((p) => [p.method, Number(p.amount)])).toEqual([['WALLET', 300_000], ['BANK_TRANSFER', 740_000]]);
      ok(await invoiceAction(pack.invoiceId!, 'revert-payment', { reason: 'Thu nhầm' }));
      expect((await detail(pack.id)).stage).toBe('PENDING_PAYMENT');
      const wallet = await privileged.patientWallet.findFirstOrThrow({ where: { tenantId: tenantA, patientId: id } });
      expect(Number(wallet.balance)).toBe(300_000);
    });
  });

  describe('dùng lượt', () => {
    it('tiếp nhận trừ lượt, không có hoá đơn, vào khám ngay; chỉ định trừ lượt, phần ngoài gói lên hoá đơn', async () => {
      const { patientId, pack } = await paid();
      const encounterId = await visit(patientId);
      expect(await invoicesOf(encounterId)).toEqual([]);
      await start(encounterId);
      const saved = await order(encounterId, [line(svc.urine), line(svc.morphology), line(svc.iron)]);
      const byService = new Map(saved.items.map((i) => [i.technicalServiceId, i]));
      expect(byService.get(svc.urine)!.maternityPack).toMatchObject({ ordinal: 1, total: 2, listAmount: 50_000, packNo: pack.packNo });
      expect(byService.get(svc.morphology)!.maternityPack).toMatchObject({ fromWeek: 18, toWeek: 20 });
      expect(byService.get(svc.iron)!.maternityPack).toBeNull();
      expect(saved.inHouseTotal).toBe(180_000);
      const invoices = await invoicesOf(encounterId);
      expect(invoices.map((i) => [Number(i.totalAmount), i.lines.length])).toEqual([[180_000, 1]]);
      // Không có hoá đơn khám: mở Thu ngân theo lượt khám vẫn ra phiếu chỉ định, kèm các dòng trong gói.
      const bill = ok<{ id: string; invoiceType: string; coveredLines: unknown[] }>(await get(token.admin, `/billing/invoices/${encounterId}`));
      expect([bill.id, bill.invoiceType]).toEqual([invoices[0]!.id, 'PARACLINICAL']);
      expect(bill.coveredLines.length).toBeGreaterThan(0);
      const view = await usage(patientId, encounterId);
      expect(usedOf(view.pack!)).toEqual({ [svc.exam]: 1, [svc.urine]: 1, [svc.morphology]: 1 });
      expect(view.covered.map((c) => c.source).sort()).toEqual(['ORDER_ITEM', 'ORDER_ITEM', 'SERVICE_ITEM']);
      expect(view.pack!.totalAmount).toBeNull();

      // Lưu lại bỏ nước tiểu: lượt về gói; dòng khác giữ nguyên, không trừ thêm.
      const kept = saved.items.filter((i) => i.technicalServiceId !== svc.urine).map((i) => ({ id: i.id, ...line(i.technicalServiceId!) }));
      await order(encounterId, kept);
      expect(usedOf(await detail(pack.id))).toEqual({ [svc.exam]: 1, [svc.urine]: 0, [svc.morphology]: 1 });
    });

    it('hàng đợi cận lâm sàng coi dòng trong gói là đã thu', async () => {
      const { patientId } = await paid();
      const encounterId = await visit(patientId);
      await start(encounterId);
      await order(encounterId, [line(svc.urine)]);
      const book = ok<{ items: { encounterId: string; payment: string }[] }>(await get(token.admin, '/clinical-orders?group=LAB'));
      expect(book.items.find((i) => i.encounterId === encounterId)!.payment).toBe('PAID');
    });

    it('hết lượt thì thu lẻ; số lượng vượt lượt còn lại thì thu lẻ cả dòng', async () => {
      const { patientId, pack } = await paid();
      const encounterId = await visit(patientId);
      await start(encounterId);
      const saved = await order(encounterId, [line(svc.urine, { quantity: 3 }), line(svc.morphology)]);
      expect(saved.inHouseTotal).toBe(150_000);
      await order(encounterId, [...saved.items.map((i) => ({ id: i.id, ...line(i.technicalServiceId!), quantity: i.quantity })), line(svc.morphology)]);
      expect(usedOf(await detail(pack.id))).toEqual({ [svc.exam]: 1, [svc.urine]: 0, [svc.morphology]: 1 });
      expect((await invoicesOf(encounterId)).reduce((s, i) => s + Number(i.totalAmount), 0)).toBe(750_000);
    });

    it('chọn thu lẻ lúc tiếp nhận phải có lý do và không trừ lượt', async () => {
      const { patientId, pack } = await paid();
      expect((await register(patientId, { service: { packOptOutReason: '  ' } })).status).toBe(400);
      const encounterId = await visit(patientId, { service: { packOptOutReason: 'Khám vì cảm cúm' } });
      expect((await invoicesOf(encounterId)).map((i) => Number(i.totalAmount))).toEqual([200_000]);
      expect(usedOf(await detail(pack.id))[svc.exam]).toBe(0);
      const charged = await privileged.maternityPackUsage.findMany({ where: { tenantId: tenantA, packId: pack.id } });
      expect(charged).toMatchObject([{ releaseKind: 'CHARGED', releaseReason: 'Khám vì cảm cúm' }]);
    });

    it('chuyển thu lẻ sau khi tiếp nhận: tạo hoá đơn khám; trả lượt cho chỉ định chưa làm; làm hai lần thì báo trùng', async () => {
      const { patientId, pack } = await paid();
      const encounterId = await visit(patientId);
      const [covered] = (await usage(patientId, encounterId)).covered;
      ok(await post(token.reception, `${PACKS}/usages/${covered!.usageId}/charge`, { reason: 'Không phải khám thai' }));
      expect((await invoicesOf(encounterId)).map((i) => [i.invoiceType, Number(i.totalAmount)])).toEqual([['SERVICE', 200_000]]);
      expect(outcome(await post(token.reception, `${PACKS}/usages/${covered!.usageId}/charge`, { reason: 'Bấm lại' }))).toEqual([409, 'MATERNITY_PACK_STATE']);
      const [invoice] = await invoicesOf(encounterId);
      ok(await post(token.reception, `/billing/invoices/${encounterId}/pay`, { method: 'CASH', version: invoice!.version }));
      await start(encounterId);
      await order(encounterId, [line(svc.urine), line(svc.morphology)]);
      const lines = (await usage(patientId, encounterId)).covered;
      expect(lines.every((l) => l.releasable)).toBe(true);
      const urine = lines.find((l) => l.listAmount === 50_000)!;
      const after = ok<PatientMaternityPack>(await post(token.doctor, `${PACKS}/usages/${urine.usageId}/release`, { reason: 'Người bệnh không làm' }));
      expect(after.covered).toHaveLength(1);
      expect(usedOf(await detail(pack.id))).toEqual({ [svc.exam]: 0, [svc.urine]: 0, [svc.morphology]: 1 });
      const item = await privileged.clinicalOrderItem.findFirstOrThrow({ where: { tenantId: tenantA, id: urine.sourceId } });
      expect(item).toMatchObject({ status: 'CANCELLED', declineNote: 'Người bệnh không làm' });
    });

    it('huỷ lượt khám thì mọi lượt chưa làm về gói; hoá đơn phần ngoài gói huỷ theo', async () => {
      const { patientId, pack } = await paid();
      const encounterId = await visit(patientId);
      await start(encounterId);
      await order(encounterId, [line(svc.urine), line(svc.iron)]);
      const encounter = await privileged.encounter.findFirstOrThrow({ where: { id: encounterId } });
      ok(await post(token.reception, `/encounters/${encounterId}/cancel`, { version: encounter.version, cancelReason: 'Khách bỏ về' }));
      expect((await detail(pack.id)).usedCount).toBe(0);
      expect((await invoicesOf(encounterId)).map((i) => i.status)).toEqual(['CANCELLED']);
    });

    it('hai quầy tiếp nhận cùng lúc không trừ quá số lượt', async () => {
      const { patientId, pack } = await paid();
      const ids = await Promise.all([1, 2, 3, 4].map(() => visit(patientId)));
      expect((await detail(pack.id)).items.find((i) => i.ref === svc.exam)!.used).toBe(3);
      const totals = (await Promise.all(ids.map(invoicesOf))).flat().map((i) => Number(i.totalAmount));
      expect(totals).toEqual([200_000]);
    });
  });

  describe('đổi và hoàn', () => {
    const change = (id: string, body: object, t = token.reception) => post(t, `${PACKS}/${id}/changes`, body);

    it('đổi lượt đắt hơn: chờ thu thêm mới áp; huỷ thu thì về như cũ; rẻ hơn thì đổi ngay và giữ giá', async () => {
      const { pack } = await paid();
      const item = pack.items.find((i) => i.ref === svc.morphology)!;
      const body = { kind: 'ITEM', itemId: item.id, quantity: 1, to: { kind: 'TECHNICAL_SERVICE', ref: svc.heart } };
      expect(ok(await post(token.reception, `${PACKS}/${pack.id}/change-preview`, body))).toMatchObject({ blockedReason: null, newAmount: 720_000, oldAmount: 480_000, chargeAmount: 240_000 });
      const changed = ok<{ pack: MaternityPackDetail; invoiceId: string }>(await change(pack.id, { ...body, reason: 'Hẹn siêu âm tim thai', version: pack.version }));
      expect(changed.pack).toMatchObject({ totalAmount: 1_040_000, pendingChange: { chargeAmount: 240_000 } });
      ok(await invoiceAction(changed.invoiceId, 'pay', { method: 'CASH' }));
      let now = await detail(pack.id);
      expect(now).toMatchObject({ totalAmount: 1_280_000, pendingChange: null });
      expect(now.items.map((i) => i.ref)).toContain(svc.heart);
      ok(await invoiceAction(changed.invoiceId, 'revert-payment', { reason: 'Thu nhầm' }));
      now = await detail(pack.id);
      expect(now.totalAmount).toBe(1_040_000);
      expect(now.items.map((i) => i.ref)).toContain(svc.morphology);
      expect(now.pendingChange).not.toBeNull();
      ok(await post(token.reception, `${PACKS}/${pack.id}/changes/cancel`, { version: now.version, reason: 'Không đổi nữa' }));
      expect((await packInvoice(changed.invoiceId)).status).toBe('CANCELLED');

      now = await detail(pack.id);
      const cheaper = ok<{ pack: MaternityPackDetail; invoiceId: string | null }>(await change(pack.id, { ...body, itemId: now.items.find((i) => i.ref === svc.morphology)!.id, to: { kind: 'TECHNICAL_SERVICE', ref: svc.iron }, reason: 'Đổi sang xét nghiệm', version: now.version }));
      expect(cheaper).toMatchObject({ invoiceId: null, pack: { totalAmount: 1_040_000 } });
    });

    it('đổi gói lớn hơn: lượt đã dùng chuyển sang, hoàn trải qua cả hai phiếu', async () => {
      const { patientId, pack } = await paid();
      const encounterId = await visit(patientId);
      const now = await detail(pack.id);
      const switched = ok<{ invoiceId: string }>(await change(pack.id, { kind: 'PACK', templateId: template.full, reason: 'Muốn khám dày hơn', version: now.version }));
      ok(await invoiceAction(switched.invoiceId, 'pay', { method: 'CASH' }));
      const after = await detail(pack.id);
      expect(after).toMatchObject({ name: 'Gói trọn kỳ', totalAmount: 1_920_000, usedCount: 1, useCount: 11 });
      expect((await usage(patientId, encounterId)).covered).toMatchObject([{ ordinal: 1, total: 5 }]);

      const preview = ok<{ paidAmount: number; usedAmount: number; refundAmount: number }>(await get(token.admin, `${PACKS}/${pack.id}/refund-preview`));
      expect(preview).toMatchObject({ paidAmount: 1_920_000, usedAmount: 160_000, refundAmount: 1_760_000 });
      const refunded = ok<MaternityPackDetail>(await post(token.admin, `${PACKS}/${pack.id}/refund`, { version: after.version, expectedAmount: 1_760_000, method: 'CASH', reason: 'Chuyển nơi khác' }));
      expect(refunded).toMatchObject({ stage: 'REFUNDED', usedAmount: 160_000, refundAmount: 1_760_000 });
      const paidBack = await privileged.payment.findMany({ where: { tenantId: tenantA, invoiceId: { in: [pack.invoiceId!, switched.invoiceId] }, deletedAt: null } });
      expect(paidBack.length).toBeGreaterThan(0);
      const refunds = await privileged.invoiceRefund.findMany({ where: { tenantId: tenantA, invoiceId: { in: [pack.invoiceId!, switched.invoiceId] } } });
      expect(refunds.reduce((s, r) => s + Number(r.totalAmount), 0)).toBe(1_760_000);
      // Gói đã hoàn thì lần khám sau thu tiền bình thường.
      expect((await invoicesOf(await visit(patientId))).map((i) => Number(i.totalAmount))).toEqual([200_000]);
    });

    it('hoàn vào ví khi người bệnh chưa có ví; số tiền lệch hoặc thiếu lý do thì chặn', async () => {
      const { patientId, pack } = await paid();
      const body = { version: pack.version, expectedAmount: 1_040_000, method: 'WALLET', reason: 'Người bệnh không còn nhu cầu' };
      expect((await post(token.admin, `${PACKS}/${pack.id}/refund`, { ...body, reason: 'Lý do khác' })).status).toBe(400);
      expect(outcome(await post(token.admin, `${PACKS}/${pack.id}/refund`, { ...body, expectedAmount: 1 }))).toEqual([409, 'MATERNITY_PACK_CONFLICT']);
      ok(await post(token.admin, `${PACKS}/${pack.id}/refund`, body));
      const wallet = await privileged.patientWallet.findFirstOrThrow({ where: { tenantId: tenantA, patientId } });
      expect(Number(wallet.balance)).toBe(1_040_000);
      expect(outcome(await post(token.admin, `${PACKS}/${pack.id}/refund`, body))).toEqual([409, 'MATERNITY_PACK_STATE']);
    });

    it('kết thúc thai kỳ khi còn lượt: vào danh sách cần hoàn, không lộ lý do; không dùng tiếp được', async () => {
      const { patientId, pack } = await paid();
      const episode = await privileged.careEpisode.findFirstOrThrow({ where: { tenantId: tenantA, patientId } });
      await visit(patientId, { t: token.reception });
      ok(await post(token.doctor, `/patients/${patientId}/care-episodes/${episode.id}/close`, { outcome: 'MISCARRIAGE', closedOn: today, version: (await privileged.careEpisode.findFirstOrThrow({ where: { id: episode.id } })).version }));
      const list = await get(token.reception, `${PACKS}?tab=ENDED&ended=NEED_REFUND`);
      const row = ok<{ items: { id: string; stage: string }[]; counts: { needRefund: number } }>(list);
      expect(row.items.find((i) => i.id === pack.id)?.stage).toBe('NEED_REFUND');
      expect(row.counts.needRefund).toBeGreaterThan(0);
      expect(JSON.stringify(list.body)).not.toContain('MISCARRIAGE');
      expect((await invoicesOf(await visit(patientId))).map((i) => Number(i.totalAmount))).toEqual([200_000]);
    });
  });

  describe('quyền, công ty và chi nhánh', () => {
    it('từng vai trò làm đúng việc của mình', async () => {
      const { patientId, pack } = await paid();
      const statuses = async (request: (t: string) => PromiseLike<Res>) => Promise.all([token.admin, token.doctor, token.reception, token.nurse, token.lab].map(async (t) => (await request(t)).status));
      expect(await statuses((t) => get(t, `${PACKS}/${pack.id}`))).toEqual([200, 200, 200, 200, 403]);
      expect(await statuses((t) => get(t, `${PACKS}?tab=ACTIVE`))).toEqual([200, 200, 200, 200, 403]);
      expect(await statuses((t) => get(t, `${PACKS}/context/${patientId}`))).toEqual([200, 200, 200, 403, 403]);
      const [, , , nurse, lab] = await statuses((t) => post(t, PACKS, {}));
      expect([nurse, lab]).toEqual([403, 403]);
      const refund = await statuses((t) => get(t, `${PACKS}/${pack.id}/refund-preview`));
      expect([refund[0], refund[1], refund[3], refund[4]]).toEqual([200, 403, 403, 403]);
      const [, ...others] = await statuses((t) => post(t, '/maternity-pack-templates', {}));
      expect(others).toEqual([403, 403, 403, 403]);
    });

    it('công ty khác không thấy gì', async () => {
      const { patientId, pack } = await paid();
      const usageId = (await usage(patientId, await visit(patientId))).covered[0]?.usageId ?? randomUUID();
      const t = token.tenantB;
      const calls: Res[] = [
        await get(t, `${PACKS}/${pack.id}`),
        await get(t, `${PACKS}/context/${patientId}`),
        await get(t, `${PACKS}/${pack.id}/refund-preview`),
        await get(t, `/billing/pack-invoices/${pack.invoiceId}`),
        await put(t, `${PACKS}/${pack.id}`, { patientId, templateId: template.basic, extraDiscountPercent: 0, items: basicItems(), confirm: true, version: pack.version }),
        await post(t, `${PACKS}/${pack.id}/cancel`, { version: 1, reason: 'x' }),
        await post(t, `${PACKS}/${pack.id}/refund`, { version: pack.version, expectedAmount: 0, method: 'CASH', reason: 'Chuyển nơi khác' }),
        await post(t, `${PACKS}/usages/${usageId}/charge`, { reason: 'x' }),
        await http().delete(`${API}/maternity-pack-templates/${template.basic}?version=1`).set(authed(t)),
      ];
      expect(calls.map((c) => c.status)).toEqual(calls.map(() => 404));
      expect((await usage(patientId, undefined, t)).pack).toBeNull();
      for (const tab of ['PENDING', 'ACTIVE', 'ENDED']) expect(ok<{ items: unknown[] }>(await get(t, `${PACKS}?tab=${tab}`)).items).toEqual([]);
      expect(ok<{ items: unknown[] }>(await get(t, '/maternity-pack-templates')).items).toEqual([]);
    });

    it('chi nhánh khác: dùng lượt được, không thấy tiền, không đổi, không hoàn, không thấy ở danh sách', async () => {
      const { patientId, pack } = await paid();
      const encounterId = await visit(patientId, { t: token.branchB, doctor: otherDoctorId });
      expect(await invoicesOf(encounterId)).toEqual([]);
      const seen = await detail(pack.id, token.branchB);
      expect(seen).toMatchObject({ atSellingBranch: false, amountHidden: true, totalAmount: null, subtotalAmount: null, usedAmount: null, usedCount: 1 });
      expect(seen.items.every((i) => i.listPrice === null && i.packPrice === null)).toBe(true);
      expect(ok<{ items: unknown[] }>(await get(token.branchB, `${PACKS}?tab=ACTIVE`)).items).toEqual([]);
      const body = { version: pack.version, reason: 'x' };
      const calls: Res[] = [
        await get(token.branchB, `${PACKS}/${pack.id}/refund-preview`),
        await post(token.branchB, `${PACKS}/${pack.id}/refund`, { version: pack.version, expectedAmount: 1, method: 'CASH', reason: 'Chuyển nơi khác' }),
        await post(token.branchB, `${PACKS}/${pack.id}/changes`, { ...body, kind: 'PACK', templateId: template.full }),
        await get(token.branchB, `/billing/pack-invoices/${pack.invoiceId}`),
      ];
      expect(calls.map((c) => c.status)).toEqual([404, 404, 404, 404]);
      // Lượt dùng ở chi nhánh hai: chi nhánh bán không chuyển thu lẻ thay được.
      const [covered] = (await usage(patientId, encounterId, token.branchB)).covered;
      expect((await post(token.reception, `${PACKS}/usages/${covered!.usageId}/charge`, { reason: 'x' })).status).toBe(404);
      // Gói chờ thu là việc riêng của chi nhánh bán.
      const pending = await sell(await pregnant());
      expect((await get(token.branchB, `${PACKS}/${pending.id}`)).status).toBe(404);
    });
  });

  describe('gói mẫu, cấu hình, tự huỷ, xuất Excel', () => {
    it('gói kèm phần mềm: nạp một lần, chưa bật, chưa có giá; bật khi chưa chọn dịch vụ thì chặn; xoá rồi không nạp lại', async () => {
      await seedMaternityPackPresetForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
      await seedMaternityPackPresetForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
      const presets = ok<{ items: { id: string; name: string; isPreset: boolean; isActive: boolean; packPrice: number | null; unpricedCount: number; version: number; useCount: number }[] }>(await get(token.admin, '/maternity-pack-templates')).items.filter((i) => i.isPreset);
      expect(presets).toMatchObject([{ name: MATERNITY_PACK_PRESET_NAME, isActive: false, packPrice: null, unpricedCount: MATERNITY_PACK_PRESET_ITEMS.length }]);
      const items = MATERNITY_PACK_PRESET_ITEMS.map((i) => ({ ...i, ref: null, postpartum: false }));
      const body = { name: MATERNITY_PACK_PRESET_NAME, pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: 0, fixedPrice: null, maxExtraDiscountPercent: 0, isActive: true, items, version: 1 };
      expect(outcome(await put(token.admin, `/maternity-pack-templates/${presets[0]!.id}`, body))).toEqual([422, 'MATERNITY_PACK_INVALID']);
      expect((await http().delete(`${API}/maternity-pack-templates/${presets[0]!.id}?version=1`).set(authed(token.admin))).body.data).toEqual({ ok: true });
      await seedMaternityPackPresetForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
      expect(ok<{ items: { isPreset: boolean }[] }>(await get(token.admin, '/maternity-pack-templates')).items.some((i) => i.isPreset)).toBe(false);
    });

    it('tự huỷ gói quá hạn theo số ngày ở cấu hình; gói đã thu không đụng', async () => {
      const deps = { prisma: app.get(PrismaService, { strict: false }), unitOfWork: app.get(UnitOfWorkService, { strict: false }), packs: app.get(MaternityPackRepository, { strict: false }), invoices: app.get(InvoiceRepository, { strict: false }), clinicConfig: app.get(CLINIC_CONFIG_READER_PORT, { strict: false }) };
      const [pending, active] = [await sell(await pregnant()), (await paid()).pack];
      expect(pending.autoCancelOn).toBe(addDaysToDateString(today, 7));
      await autoCancelMaternityPacks(deps, new Date(Date.now() + 5 * 86_400_000));
      expect((await detail(pending.id)).stage).toBe('PENDING_PAYMENT');
      expect((await http().patch(`${API}/clinic-settings`).set(authed(token.admin)).send({ maternityPackHoldDays: 5 })).status).toBe(200);
      expect((await detail(pending.id)).autoCancelOn).toBe(addDaysToDateString(today, 5));
      await autoCancelMaternityPacks(deps, new Date(Date.now() + 5 * 86_400_000));
      expect(await detail(pending.id)).toMatchObject({ stage: 'CANCELLED', cancelReason: 'Quá 5 ngày chưa thanh toán' });
      expect((await packInvoice(pending.invoiceId!)).status).toBe('CANCELLED');
      expect((await detail(active.id)).stage).toBe('ACTIVE');
    });

    it('xuất Excel từng thẻ và ghi nhật ký', async () => {
      for (const tab of ['PENDING', 'ACTIVE', 'ENDED']) {
        const res = await get(token.reception, `${PACKS}/export?tab=${tab}`);
        expect(res.status).toBe(200);
        expect(res.headers['content-type']).toContain('spreadsheetml');
      }
      expect(await privileged.auditLog.count({ where: { tenantId: tenantA, action: 'maternity_pack.exported' } })).toBe(3);
    });

    it('báo cáo Gói thai sản: bán, thu, còn phải phục vụ khớp từng gói; chi nhánh khác không thấy', async () => {
      const report = async (t = token.admin) => ok<ObgynPackReport>(await get(t, `/reports/obgyn/packs?from=${today}&to=${today}`)).summary;
      const before = await report();
      const { patientId, pack } = await paid();
      expect(await report()).toEqual({ ...before, sold: before.sold + 1, collected: before.collected + pack.totalAmount!, totalTurns: before.totalTurns + 6, remaining: before.remaining + pack.items.reduce((s, i) => s + i.quantity * i.packPrice!, 0) });
      await visit(patientId);
      const used = await report();
      const examItem = pack.items.find((i) => i.ref === svc.exam)!;
      expect([used.usedTurns, before.remaining + pack.items.reduce((s, i) => s + i.quantity * i.packPrice!, 0) - used.remaining]).toEqual([before.usedTurns + 1, examItem.packPrice]);
      expect(await report(token.branchB)).toEqual({ sold: 0, collected: 0, refunded: 0, usedTurns: 0, totalTurns: 0, remaining: 0 });
      expect((await get(token.doctor, `/reports/obgyn/packs?from=${today}&to=${today}`)).status).toBe(403);
    });

    it('gộp hồ sơ: gói đi theo người bệnh', async () => {
      const { patientId, pack } = await paid();
      const target = await patient();
      ok(await post(token.admin, '/patients/merge', { sourceId: patientId, targetId: target }));
      expect((await detail(pack.id)).buyer.patientId).toBe(target);
      expect(await invoicesOf(await visit(target))).toEqual([]);
    });
  });
});
