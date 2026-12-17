import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type { ChangeVaccinePackProductResponse, Invoice, ListPatientVaccinePacksResponse, PatientVaccinePack, VaccinePackChangePreview, VaccinePackDetail } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — "Đổi sản phẩm" một mũi của gói đã thu (docs/DECISIONS.md #341 lát 3b mục 5c, mockup I2/I3/I4): chênh = giá lẻ hôm nay − đơn giá đã chụp (không chiết khấu gói),
 * chênh dương → phiếu "Gói tiêm – thu thêm", sản phẩm mới chỉ áp khi thu xong; chênh ≤ 0 đổi ngay; "Huỷ đổi"; thu nhầm phiếu thu thêm → mũi về sản phẩm cũ;
 * hoàn cả gói hoàn kèm phiếu thu thêm đã thu + huỷ phiếu chưa thu; không hoàn riêng phiếu thu thêm; cô lập chi nhánh/công ty; che tiền chi nhánh không được gán.
 */
describe('HTTP e2e — đổi sản phẩm mũi trong gói tiêm (/api/v1/vaccine-packs/:id/items/:itemId/change)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const PATH = '/api/v1/vaccine-packs';
  const PACK_INVOICES = '/api/v1/billing/pack-invoices';

  let adminToken: string;
  let receptionistToken: string;
  let nurseToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  /** Vắc-xin 2 mũi; sản phẩm A 400.000 đ (bán trong gói), B 540.000 đ (đắt hơn), C 300.000 đ (rẻ hơn). */
  let vaccine: { id: string; a: string; b: string; c: string };
  let templateId: string;

  async function createDrug(price: number): Promise<string> {
    const drug = await http()
      .post('/api/v1/drugs')
      .set(authed(adminToken))
      .send({
        code: `VX-${randomUUID().slice(0, 8)}`,
        name: `Vắc-xin đổi SP ${price / 1000}k ${randomUUID().slice(0, 4)}`,
        itemType: 'VACCINE',
        baseUnitCode: 'LIEU',
        manufacturerCode: 'TEST_MANUFACTURER',
        defaultSellPrice: price,
        registrationNumber: 'QLVX-TEST-0003',
        countryOfOrigin: 'Bỉ',
        ingredients: [],
        units: [],
        isBatchManaged: true,
      });
    expect(drug.status, JSON.stringify(drug.body)).toBe(200);
    return drug.body.data.id as string;
  }

  async function createVaccine(): Promise<typeof vaccine> {
    const created = await http().post('/api/v1/vaccines').set(authed(adminToken)).send({ name: `Vắc-xin đổi SP ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const doses = [
      { doseNo: 1, isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: null },
      { doseNo: 2, isBooster: false, minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
    ];
    const scheduled = await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(adminToken)).send({ version: created.body.data.version, doses });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const [a, b, c] = [await createDrug(400_000), await createDrug(540_000), await createDrug(300_000)];
    for (const drugId of [a, b, c]) {
      const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(adminToken)).send({ drugId });
      expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    }
    return { id: created.body.data.id as string, a, b, c };
  }

  async function makePatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-VC-${n}`, fullName: `Bé đổi sản phẩm ${n}`, dob: new Date(dob), gender: 'female', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  const getInvoice = async (invoiceId: string): Promise<Invoice> => {
    const res = await http().get(`${PACK_INVOICES}/${invoiceId}`).set(authed(adminToken));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as Invoice;
  };
  const invoiceAction = async (invoiceId: string, action: string, body: object = {}) =>
    http().post(`${PACK_INVOICES}/${invoiceId}/${action}`).set(authed(adminToken)).send({ ...body, version: (await getInvoice(invoiceId)).version });
  const pay = async (invoiceId: string) => {
    const res = await invoiceAction(invoiceId, 'pay', { method: 'CASH' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  };

  async function packOf(patientId: string, token = receptionistToken): Promise<PatientVaccinePack> {
    const res = await http().get(`${PATH}/patient/${patientId}`).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body.data as ListPatientVaccinePacksResponse).items[0]!;
  }

  /** Gói 2 mũi sản phẩm A đã thu (giá gói −10%, đơn giá chụp 400.000 đ/mũi). */
  async function paidPack(): Promise<{ patientId: string; pack: PatientVaccinePack; packInvoiceId: string }> {
    const patientId = await makePatient();
    const items = [1, 2].map((doseNo) => ({ vaccineId: vaccine.id, doseNo, drugId: vaccine.a, manualPlannedDate: null }));
    const sold = await http().post(PATH).set(authed(receptionistToken)).send({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items, confirm: true });
    expect(sold.status, JSON.stringify(sold.body)).toBe(200);
    const detail = sold.body.data as VaccinePackDetail;
    await pay(detail.invoiceId!);
    return { patientId, pack: await packOf(patientId), packInvoiceId: detail.invoiceId! };
  }

  const preview = (pack: PatientVaccinePack, itemId: string, query: Record<string, string>, token = receptionistToken) =>
    http().get(`${PATH}/${pack.id}/items/${itemId}/change-preview`).query(query).set(authed(token));
  const change = (pack: PatientVaccinePack, itemId: string, body: object, token = receptionistToken) =>
    http().post(`${PATH}/${pack.id}/items/${itemId}/change`).set(authed(token)).send({ version: pack.version, ...body });
  const cancelChange = (pack: PatientVaccinePack, itemId: string, body: object, token = receptionistToken) =>
    http().post(`${PATH}/${pack.id}/items/${itemId}/cancel-change`).set(authed(token)).send({ version: pack.version, ...body });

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

    fixture = await createTwoTenantFixture(privileged, 'Doi san pham goi tiem e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    const branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZVC${Date.now() % 100000}`, name: 'Chi nhánh khác (đổi sản phẩm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: string, label: string, branches: string[]) => h.login(tenantId, (await h.createUser(tenantId, { name: role }, label, branches)).username);
    adminToken = await login(fixture.tenantA.id, 'clinic_admin', 'vc-admin', [branchA]);
    receptionistToken = await login(fixture.tenantA.id, 'receptionist', 'vc-recep', [branchA]);
    nurseToken = await login(fixture.tenantA.id, 'nurse', 'vc-nurse', [branchA]);
    otherBranchToken = await login(fixture.tenantA.id, 'clinic_admin', 'vc-admin-b2', [branchA2]);
    tenantBToken = await login(fixture.tenantB.id, 'clinic_admin', 'vc-admin-tb', []);

    vaccine = await createVaccine();
    const template = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(adminToken))
      .send({
        name: `Gói đổi SP ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 10,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 12,
        isActive: true,
        items: [1, 2].map((doseNo) => ({ vaccineId: vaccine.id, doseNo, defaultDrugId: vaccine.a })),
      });
    expect(template.status, JSON.stringify(template.body)).toBe(200);
    templateId = template.body.data.id as string;
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('xem trước: sản phẩm khác có giá + mũi sau đổi kèm; chọn B → chênh 140.000 đ/mũi theo giá lẻ (không chiết khấu gói)', async () => {
    const { pack } = await paidPack();
    const [d1, d2] = pack.items;
    const base = await preview(pack, d1!.id, {});
    expect(base.status, JSON.stringify(base.body)).toBe(200);
    const p = base.body.data as VaccinePackChangePreview;
    expect(p).toMatchObject({ blockedReason: null, doseNo: 1, doseCount: 2, currentUnitPrice: 400_000, lines: [], chargeAmount: 0, laterDoses: [{ doseNo: 2, doseCount: 2 }] });
    expect(p.products.map((x) => [x.drugId, x.unitPrice]).sort()).toEqual([[vaccine.b, 540_000], [vaccine.c, 300_000]].sort());

    const withB = (await preview(pack, d1!.id, { toDrugId: vaccine.b })).body.data as VaccinePackChangePreview;
    expect(withB.lines).toEqual([
      { itemId: d1!.id, doseNo: 1, doseCount: 2, fromUnitPrice: 400_000, toUnitPrice: 540_000, diffAmount: 140_000 },
      { itemId: d2!.id, doseNo: 2, doseCount: 2, fromUnitPrice: 400_000, toUnitPrice: 540_000, diffAmount: 140_000 },
    ]);
    expect(withB.chargeAmount).toBe(280_000);
    const onlyThis = (await preview(pack, d1!.id, { toDrugId: vaccine.b, includeLater: 'false' })).body.data as VaccinePackChangePreview;
    expect(onlyThis.chargeAmount).toBe(140_000);
  });

  it('đổi sang B: chờ thu thêm (mũi giữ A) → thu phiếu thu thêm → áp B; thu nhầm → về A; chặn huỷ thu phiếu gói và hoàn riêng phiếu thu thêm; hoàn cả gói hoàn kèm', async () => {
    const { patientId, pack, packInvoiceId } = await paidPack();
    const [d1] = pack.items;
    expect((await change(pack, d1!.id, { toDrugId: vaccine.b, includeLater: true, reason: '  ' })).status).toBe(400);
    const res = await change(pack, d1!.id, { toDrugId: vaccine.b, includeLater: true, reason: 'Khách muốn đổi hãng' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const { pack: pending, invoiceId } = res.body.data as ChangeVaccinePackProductResponse;
    expect(invoiceId).not.toBeNull();
    expect(pending.items.map((i) => i.drugId)).toEqual([vaccine.a, vaccine.a]);
    expect(pending.items.map((i) => i.pendingChange?.toProduct.drugId)).toEqual([vaccine.b, vaccine.b]);
    expect(pending.items.map((i) => i.pendingChange?.diffAmount)).toEqual([140_000, 140_000]);
    expect(pending.items[0]!.pendingChange?.invoiceId).toBe(invoiceId);
    expect(pending.topUpPendingAmount).toBe(280_000);

    const topUp = await getInvoice(invoiceId!);
    expect(topUp).toMatchObject({ invoiceType: 'VACCINE_PACK', status: 'UNPAID', packTopUp: true, dueAmount: 280_000 });
    expect(topUp.vaccinePack?.id).toBe(pack.id);
    expect(topUp.lines.map((l) => l.vaccinePackChange)).toEqual([
      { fromUnitPrice: 400_000, toUnitPrice: 540_000 },
      { fromUnitPrice: 400_000, toUnitPrice: 540_000 },
    ]);
    expect(topUp.otherInvoices.map((o) => [o.invoiceId, o.packTopUp])).toEqual([[packInvoiceId, false]]);
    expect((await getInvoice(packInvoiceId)).otherInvoices.map((o) => [o.invoiceId, o.packTopUp])).toEqual([[invoiceId, true]]);

    // Mũi đang chờ thu thêm → không đổi lần nữa.
    expect(((await preview(pending, d1!.id, {})).body.data as VaccinePackChangePreview).blockedReason).toContain('chờ thu thêm');
    expect((await change(pending, d1!.id, { toDrugId: vaccine.c, includeLater: false, reason: 'Thử' })).status).toBe(400);

    await pay(invoiceId!);
    const applied = await packOf(patientId);
    expect(applied.items.map((i) => [i.drugId, i.unitPrice, i.pendingChange])).toEqual([
      [vaccine.b, 540_000, null],
      [vaccine.b, 540_000, null],
    ]);
    expect(applied.items[0]!.lastChange?.fromProductName).toContain('400k');
    expect(applied).toMatchObject({ topUpPendingAmount: 0, topUpPaidAmount: 280_000 });
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, entityId: pack.id, action: 'vaccine_pack.product_changed' } })).toBe(1);

    // Thu nhầm phiếu thu thêm → mũi về A, chờ thu lại.
    expect((await invoiceAction(invoiceId!, 'revert-payment', { reason: 'Bấm nhầm' })).status).toBe(200);
    const reverted = await packOf(patientId);
    expect(reverted.items.map((i) => [i.drugId, i.unitPrice, i.pendingChange?.toProduct.drugId])).toEqual([
      [vaccine.a, 400_000, vaccine.b],
      [vaccine.a, 400_000, vaccine.b],
    ]);
    await pay(invoiceId!);

    // Gói đã có lần đổi → không "Đánh dấu chưa thu" phiếu gói; phiếu thu thêm không hoàn riêng.
    const revertPack = await invoiceAction(packInvoiceId, 'revert-payment', { reason: 'Thử' });
    expect(revertPack.status).toBe(409);
    expect(revertPack.body.error.code).toBe('VACCINE_PACK_CHANGE_LOCKED');
    expect((await invoiceAction(invoiceId!, 'refund', { reason: 'Thử' })).status).toBe(409);

    // Hoàn cả gói → phiếu thu thêm hoàn cùng lúc, lần đổi "Đã hoàn".
    const refund = await invoiceAction(packInvoiceId, 'refund', { reason: 'Khách chuyển nơi tiêm' });
    expect(refund.status, JSON.stringify(refund.body)).toBe(200);
    expect((await getInvoice(invoiceId!)).status).toBe('REFUNDED');
    const refundRows = await privileged.payment.findMany({ where: { tenantId: fixture.tenantA.id, invoiceId: { in: [packInvoiceId, invoiceId!] }, type: 'REFUND' } });
    expect(refundRows.reduce((sum, r) => sum + Number(r.amount), 0)).toBe(720_000 + 280_000);
    const changes = await privileged.vaccinePackChange.findMany({ where: { packId: pack.id } });
    expect(changes.map((c) => c.status)).toEqual(['REFUNDED', 'REFUNDED']);
    expect((await packOf(patientId)).status).toBe('REFUNDED');
  });

  it('đổi sang C rẻ hơn: đổi ngay, không phiếu thu thêm, đơn giá giữ 400.000 đ; chỉ mũi đang chọn khi bỏ "đổi cả các mũi sau"', async () => {
    const { pack } = await paidPack();
    const [d1, d2] = pack.items;
    const res = await change(pack, d1!.id, { toDrugId: vaccine.c, includeLater: false, reason: 'Hết hàng A' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const { pack: after, invoiceId } = res.body.data as ChangeVaccinePackProductResponse;
    expect(invoiceId).toBeNull();
    expect(after.items.map((i) => [i.id, i.drugId, i.unitPrice, i.pendingChange])).toEqual([
      [d1!.id, vaccine.c, 400_000, null],
      [d2!.id, vaccine.a, 400_000, null],
    ]);
    expect(after.items[0]!.lastChange).not.toBeNull();
    expect(after).toMatchObject({ topUpPendingAmount: 0, topUpPaidAmount: 0, version: pack.version + 1 });
    expect(await privileged.invoiceLine.count({ where: { sourceVaccinePackChange: { packId: pack.id } } })).toBe(0);
  });

  it('"Huỷ đổi": bắt buộc lý do, huỷ phiếu thu thêm + mọi mũi cùng phiếu; hoàn cả gói khi còn lần đổi chờ thu → huỷ phiếu thu thêm', async () => {
    const { patientId, pack, packInvoiceId } = await paidPack();
    const [d1, d2] = pack.items;
    const { pack: pending, invoiceId } = (await change(pack, d1!.id, { toDrugId: vaccine.b, includeLater: true, reason: 'Đổi hãng' })).body.data as ChangeVaccinePackProductResponse;
    expect((await cancelChange(pending, d2!.id, { reason: ' ' })).status).toBe(400);
    expect((await cancelChange(pending, d2!.id, { reason: 'Khách đổi ý', version: pack.version })).status).toBe(409);
    const res = await cancelChange(pending, d2!.id, { reason: 'Khách đổi ý' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const after = res.body.data as PatientVaccinePack;
    expect(after.items.map((i) => [i.drugId, i.pendingChange])).toEqual([
      [vaccine.a, null],
      [vaccine.a, null],
    ]);
    expect((await getInvoice(invoiceId!)).status).toBe('CANCELLED');
    expect((await privileged.vaccinePackChange.findMany({ where: { packId: pack.id } })).map((c) => [c.status, c.cancelSource])).toEqual([
      ['CANCELLED', 'MANUAL'],
      ['CANCELLED', 'MANUAL'],
    ]);
    expect((await cancelChange(after, d1!.id, { reason: 'Lần 2' })).status).toBe(400);

    // Đổi lại rồi hoàn cả gói khi phiếu thu thêm chưa thu → phiếu huỷ, lần đổi huỷ theo nguồn PACK_REFUND.
    const again = (await change(after, d1!.id, { toDrugId: vaccine.b, includeLater: false, reason: 'Đổi lại' })).body.data as ChangeVaccinePackProductResponse;
    expect((await invoiceAction(packInvoiceId, 'refund', { reason: 'Khách huỷ gói' })).status).toBe(200);
    expect((await getInvoice(again.invoiceId!)).status).toBe('CANCELLED');
    const last = await privileged.vaccinePackChange.findFirstOrThrow({ where: { packId: pack.id, status: { not: 'CANCELLED' } } }).catch(() => null);
    expect(last).toBeNull();
    expect((await privileged.vaccinePackChange.findMany({ where: { packId: pack.id, cancelSource: 'PACK_REFUND' } })).length).toBe(1);
    expect((await packOf(patientId)).status).toBe('REFUNDED');
  });

  it('phiên bản cũ → 409; điều dưỡng → 403; chi nhánh khác / công ty khác → 404; chi nhánh khác xem hồ sơ thì tiền chênh bị che', async () => {
    const { patientId, pack } = await paidPack();
    const d1 = pack.items[0]!;
    expect((await change({ ...pack, version: pack.version - 1 }, d1.id, { toDrugId: vaccine.b, includeLater: true, reason: 'Thử' })).status).toBe(409);
    expect((await preview(pack, d1.id, {}, nurseToken)).status).toBe(403);
    expect((await change(pack, d1.id, { toDrugId: vaccine.b, includeLater: true, reason: 'Thử' }, nurseToken)).status).toBe(403);
    for (const token of [otherBranchToken, tenantBToken]) {
      expect((await preview(pack, d1.id, {}, token)).status).toBe(404);
      expect((await change(pack, d1.id, { toDrugId: vaccine.b, includeLater: true, reason: 'Thử' }, token)).status).toBe(404);
      expect((await cancelChange(pack, d1.id, { reason: 'Thử' }, token)).status).toBe(404);
    }

    expect((await change(pack, d1.id, { toDrugId: vaccine.b, includeLater: true, reason: 'Đổi hãng' })).status).toBe(200);
    const hidden = await packOf(patientId, otherBranchToken);
    expect(hidden.amountHidden).toBe(true);
    expect(hidden.items[0]!.pendingChange).toMatchObject({ diffAmount: null, invoiceId: null, invoiceNo: null, toProduct: { drugId: vaccine.b, unitPrice: null } });
    expect(hidden).toMatchObject({ topUpPendingAmount: 0, topUpPaidAmount: 0 });
  });
});
