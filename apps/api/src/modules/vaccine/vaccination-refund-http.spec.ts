import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type { GetVaccinationOrderResponse, Invoice, ListBillingInvoicesResponse, VaccinationRefundPreview } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — hoàn tiền mũi tiêm lẻ "Không tiêm" ở Thu ngân (docs/DECISIONS.md #341 lát 4d, mockup E): chỉ dòng "Không tiêm" đã thu mới hoàn, số tiền do máy chủ tính,
 * thu ngân chọn "Hoàn về" (phương thức đủ tiền / AUTO), hoàn MỘT PHẦN khi hoá đơn có nhiều mũi, ghi `payment` REFUND + nhật ký, nhãn "Chờ hoàn tiền" ở danh sách,
 * không hoàn hai lần, phân quyền (`invoice.cancel_service`), cô lập chi nhánh/công ty, công tắc gói tắt.
 */
describe('HTTP e2e — hoàn tiền mũi tiêm lẻ (/api/v1/billing/invoices/:encounterId/vaccination-refund)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let adminToken: string;
  let receptionistToken: string;
  let doctorToken: string;
  let doctorId: string;
  let nurseToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  let warehouseId: string;
  let roomId: string;
  let stationId: string;
  let hb: { id: string; drugId: string };
  let flu: { id: string; drugId: string };

  const refundUrl = (encounterId: string) => `/api/v1/billing/invoices/${encounterId}/vaccination-refund`;
  const preview = (encounterId: string, invoiceId: string, token = receptionistToken) => http().get(refundUrl(encounterId)).set(authed(token)).query({ invoiceId });
  const refund = (encounterId: string, body: object, token = receptionistToken) => http().post(refundUrl(encounterId)).set(authed(token)).send(body);
  const notGiven = (itemId: string, body: object) => http().post(`/api/v1/vaccination-queue/items/${itemId}/not-given`).set(authed(nurseToken)).send(body);

  async function createDrug(name: string, price: number): Promise<string> {
    const drug = await http()
      .post('/api/v1/drugs')
      .set(authed(adminToken))
      .send({ code: `VX-${randomUUID().slice(0, 8)}`, name, itemType: 'VACCINE', baseUnitCode: 'LIEU', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: price, registrationNumber: 'QLVX-TEST-0004', countryOfOrigin: 'Bỉ', ingredients: [], units: [], isBatchManaged: true });
    expect(drug.status, JSON.stringify(drug.body)).toBe(200);
    return drug.body.data.id as string;
  }

  async function createVaccine(name: string, price: number): Promise<{ id: string; drugId: string }> {
    const created = await http().post('/api/v1/vaccines').set(authed(adminToken)).send({ name: `${name} ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const scheduled = await http()
      .put(`/api/v1/vaccines/${created.body.data.id}/doses`)
      .set(authed(adminToken))
      .send({ version: created.body.data.version, doses: [{ doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null }] });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const drugId = await createDrug(`${name} SP ${randomUUID().slice(0, 4)}`, price);
    const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(adminToken)).send({ drugId });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    return { id: created.body.data.id as string, drugId };
  }

  async function stockIn(drugId: string, quantity: number) {
    const created = await http()
      .post('/api/v1/inventory/receipts')
      .set(authed(adminToken))
      .send({ warehouseId, receiptType: 'OPENING_BALANCE', lines: [{ drugId, unitCode: 'LIEU', quantity, unitCost: 150_000, batchNo: `RF-${randomUUID().slice(0, 6)}`, expiryDate: '2099-01-01' }] });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const approved = await http().post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(adminToken)).send({ version: created.body.data.version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  }

  async function makePatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-HT-${n}`, fullName: `Bé hoàn tiêm ${n}`, dob: new Date(dob), gender: 'female', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  async function startEncounter(patientId: string): Promise<string> {
    const checkIn = await http()
      .post('/api/v1/reception/direct')
      .set(authed(receptionistToken))
      .send({ patientId, doctorId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám trước tiêm', examTypePrice: 50_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', allowsDeferredPayment: false, checkedInAt: new Date().toISOString() });
    expect(checkIn.status, JSON.stringify(checkIn.body)).toBe(200);
    const encounterId = checkIn.body.data.id as string;
    const paid = await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    const start = await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 });
    expect(start.status, JSON.stringify(start.body)).toBe(200);
    return encounterId;
  }

  async function orderAndSign(encounterId: string, items: object[]): Promise<GetVaccinationOrderResponse['orders'][number]> {
    const saved = await http().put(`/api/v1/encounters/${encounterId}/vaccination-orders/draft`).set(authed(doctorToken)).send({ version: null, items });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const draft = (saved.body.data as GetVaccinationOrderResponse).orders.find((o) => o.status === 'DRAFT')!;
    const signed = await http().post(`/api/v1/encounters/${encounterId}/vaccination-orders/draft/sign`).set(authed(doctorToken)).send({ version: draft.version });
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    return (signed.body.data as GetVaccinationOrderResponse).orders.find((o) => o.id === draft.id)!;
  }

  /** Hoá đơn "Tiêm chủng" riêng của lượt khám, đã thu bằng `method` (mặc định tiền mặt). Trả id hoá đơn. */
  async function paidVaccinationInvoice(encounterId: string, method: 'CASH' | 'TRANSFER' = 'CASH'): Promise<string> {
    const exam = (await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionistToken))).body.data as Invoice;
    const vacc = exam.otherInvoices.find((i) => i.invoiceType === 'VACCINATION')!;
    const inv = (await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionistToken)).query({ invoiceId: vacc.invoiceId })).body.data as Invoice;
    const paid = await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ invoiceId: vacc.invoiceId, method, version: inv.version });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    return vacc.invoiceId;
  }

  const listItem = async (invoiceId: string) => {
    // Ngày theo giờ Việt Nam như API; ngày UTC lệch 1 ngày khi chạy lúc 0h–7h sáng.
    const day = new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 10);
    const res = await http().get('/api/v1/billing/invoices').set(authed(receptionistToken)).query({ date: day });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body.data as ListBillingInvoicesResponse).items.find((i) => i.invoiceId === invoiceId)!;
  };

  const detail = async (encounterId: string, invoiceId: string) => (await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionistToken)).query({ invoiceId })).body.data as Invoice;

  /** Lượt khám có mũi tiêm lẻ đã ký + đã thu; điều dưỡng đang trực bàn. */
  async function setupPaidSingles(kinds: ('flu' | 'hb')[], method: 'CASH' | 'TRANSFER' = 'CASH') {
    const patientId = await makePatient();
    const encounterId = await startEncounter(patientId);
    const order = await orderAndSign(
      encounterId,
      kinds.map((k) => (k === 'flu' ? { kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 } : { kind: 'SINGLE', vaccineId: hb.id, drugId: hb.drugId, doseNo: 1 })),
    );
    const invoiceId = await paidVaccinationInvoice(encounterId, method);
    return { patientId, encounterId, invoiceId, items: order.items };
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

    fixture = await createTwoTenantFixture(privileged, 'Hoan tien tiem e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    const branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZHT${Date.now() % 100000}`, name: 'Chi nhánh khác (hoàn tiền tiêm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: { name: string }, label: string, branches: string[]) => {
      const user = await h.createUser(tenantId, role, label, branches);
      return { id: user.id, token: await h.login(tenantId, user.username) };
    };
    adminToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'hft-admin', [branchA])).token;
    receptionistToken = (await login(fixture.tenantA.id, { name: 'receptionist' }, 'hft-recep', [branchA])).token;
    nurseToken = (await login(fixture.tenantA.id, { name: 'nurse' }, 'hft-nurse', [branchA])).token;
    const doctor = await login(fixture.tenantA.id, { name: 'doctor' }, 'hft-doctor', [branchA]);
    doctorToken = doctor.token;
    doctorId = doctor.id;
    otherBranchToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'hft-admin-b2', [branchA2])).token;
    tenantBToken = (await login(fixture.tenantB.id, { name: 'clinic_admin' }, 'hft-admin-tb', [])).token;

    warehouseId = (await http().get('/api/v1/warehouses').set(authed(adminToken))).body.data.items[0].id as string;
    const room = await http().post('/api/v1/rooms').set(authed(adminToken)).send({ name: `Phòng tiêm ${randomUUID().slice(0, 4)}`, roomKind: 'VACCINATION' });
    expect(room.status, JSON.stringify(room.body)).toBe(200);
    roomId = room.body.data.id as string;
    const station = await http().post('/api/v1/exam-stations').set(authed(adminToken)).send({ roomId, name: 'Bàn 1' });
    expect(station.status, JSON.stringify(station.body)).toBe(200);
    stationId = station.body.data.id as string;
    expect((await http().post('/api/v1/vaccination-queue/session').set(authed(nurseToken)).send({ roomId, stationId })).status).toBe(200);

    hb = await createVaccine('Viêm gan B', 280_000);
    flu = await createVaccine('Cúm', 320_000);
    await stockIn(hb.drugId, 10);
    await stockIn(flu.drugId, 10);
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('luồng đủ: chờ tiêm → chưa hoàn được; điều dưỡng ghi "Không tiêm được" → hoàn đủ về tiền mặt, ghi payment REFUND + nhật ký, không hoàn lần hai', async () => {
    const { encounterId, invoiceId, items } = await setupPaidSingles(['flu']);
    const item = items[0]!;

    // Còn chờ tiêm: preview báo rõ, hoàn → 409; danh sách chưa có nhãn.
    const before = (await preview(encounterId, invoiceId)).body.data as VaccinationRefundPreview;
    expect(before.lines).toHaveLength(1);
    expect(before.lines[0]).toMatchObject({ orderItemId: item.id, itemStatus: 'ORDERED', refundable: false, blockedReason: 'NOT_RECORDED' });
    const tooEarly = await refund(encounterId, { invoiceId, invoiceVersion: before.invoiceVersion, orderItemIds: [item.id], method: 'CASH' });
    expect(tooEarly.status, JSON.stringify(tooEarly.body)).toBe(409);
    expect(tooEarly.body.error.code).toBe('VACCINATION_REFUND_BLOCKED');
    expect((await listItem(invoiceId)).vaccinationRefundPending).toBe(false);

    const ng = await notGiven(item.id, { reason: 'FEVER', note: 'Sốt 38,2' });
    expect(ng.status, JSON.stringify(ng.body)).toBe(200);

    const after = (await preview(encounterId, invoiceId)).body.data as VaccinationRefundPreview;
    expect(after).toMatchObject({ invoiceStatus: 'PAID', paidAmount: 320_000, methods: [{ method: 'CASH', remaining: 320_000 }] });
    expect(after.lines[0]).toMatchObject({ itemStatus: 'NOT_GIVEN', notGivenReason: 'FEVER', refundable: true, amount: 320_000, blockedReason: null });
    expect((await listItem(invoiceId)).vaccinationRefundPending).toBe(true);
    expect((await detail(encounterId, invoiceId)).lines[0]!.vaccinationItemStatus).toBe('NOT_GIVEN');

    const done = await refund(encounterId, { invoiceId, invoiceVersion: after.invoiceVersion, orderItemIds: [item.id], method: 'CASH', reason: 'Hoãn tiêm vì trẻ sốt' });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const inv = done.body.data as Invoice;
    expect(inv).toMatchObject({ status: 'REFUNDED', refundedAmount: 320_000 });

    const refunds = await privileged.payment.findMany({ where: { tenantId: fixture.tenantA.id, invoiceId, type: 'REFUND' } });
    expect(refunds).toHaveLength(1);
    expect(refunds[0]).toMatchObject({ method: 'CASH', amount: 320_000n });
    expect(refunds[0]!.cashAccountId).not.toBeNull();
    expect(refunds[0]!.reason).toContain('Hoãn tiêm vì trẻ sốt');
    const audit = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'invoice.vaccination_refunded' } });
    expect(audit.some((a) => JSON.stringify(a.afterJson).includes(invoiceId))).toBe(true);
    expect((await listItem(invoiceId)).vaccinationRefundPending).toBe(false);

    // Hoàn lần hai (kể cả với phiên bản mới): hoá đơn đã đóng → 409, không ghi thêm tiền.
    const again = await refund(encounterId, { invoiceId, invoiceVersion: inv.version, orderItemIds: [item.id], method: 'CASH' });
    expect(again.status, JSON.stringify(again.body)).toBe(409);
    expect(await privileged.payment.count({ where: { tenantId: fixture.tenantA.id, invoiceId, type: 'REFUND' } })).toBe(1);
  });

  it('hoàn MỘT PHẦN: hoá đơn có 2 mũi, chỉ mũi "Không tiêm" được hoàn, hoá đơn vẫn Đã thu; mũi còn chờ bị chặn', async () => {
    const { encounterId, invoiceId, items } = await setupPaidSingles(['flu', 'hb']);
    const [fluItem, hbItem] = items;
    expect((await notGiven(fluItem!.id, { reason: 'REFUSED' })).status).toBe(200);

    const p = (await preview(encounterId, invoiceId)).body.data as VaccinationRefundPreview;
    expect(p.lines.find((l) => l.orderItemId === fluItem!.id)).toMatchObject({ refundable: true, amount: 320_000 });
    expect(p.lines.find((l) => l.orderItemId === hbItem!.id)).toMatchObject({ refundable: false, blockedReason: 'NOT_RECORDED' });
    expect((await listItem(invoiceId)).vaccinationRefundPending).toBe(true);

    // Chọn cả mũi chưa ghi "Không tiêm" → chặn cả giao dịch, chưa ghi gì.
    const bad = await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [fluItem!.id, hbItem!.id], method: 'AUTO' });
    expect(bad.status, JSON.stringify(bad.body)).toBe(409);
    expect(bad.body.error.code).toBe('VACCINATION_REFUND_BLOCKED');
    expect(await privileged.payment.count({ where: { tenantId: fixture.tenantA.id, invoiceId, type: 'REFUND' } })).toBe(0);

    const ok = await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [fluItem!.id], method: 'AUTO' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data).toMatchObject({ status: 'PAID', refundedAmount: 320_000 });
    const after = (await preview(encounterId, invoiceId)).body.data as VaccinationRefundPreview;
    expect(after.paidAmount).toBe(280_000);
    expect(after.lines.find((l) => l.orderItemId === fluItem!.id)).toMatchObject({ refundable: false, blockedReason: 'ALREADY_REFUNDED', amount: 0 });
    expect((await listItem(invoiceId)).vaccinationRefundPending).toBe(false);
  });

  it('"Hoàn về": phương thức chưa thu → 422 INVOICE_REFUND_METHOD_INSUFFICIENT; phiếu chuyển khoản hoàn về chuyển khoản; phiên bản cũ → 409', async () => {
    const { encounterId, invoiceId, items } = await setupPaidSingles(['flu'], 'TRANSFER');
    expect((await notGiven(items[0]!.id, { reason: 'POSTPONED' })).status).toBe(200);
    const p = (await preview(encounterId, invoiceId)).body.data as VaccinationRefundPreview;
    expect(p.methods).toEqual([{ method: 'TRANSFER', remaining: 320_000 }]);

    const wrong = await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [items[0]!.id], method: 'CASH' });
    expect(wrong.status, JSON.stringify(wrong.body)).toBe(422);
    expect(wrong.body.error.code).toBe('INVOICE_REFUND_METHOD_INSUFFICIENT');
    const stale = await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion + 5, orderItemIds: [items[0]!.id], method: 'TRANSFER' });
    expect(stale.status, JSON.stringify(stale.body)).toBe(409);
    expect(stale.body.error.code).toBe('CONCURRENT_MODIFICATION');
    expect(await privileged.payment.count({ where: { tenantId: fixture.tenantA.id, invoiceId, type: 'REFUND' } })).toBe(0);

    const ok = await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [items[0]!.id], method: 'TRANSFER' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    const refunds = await privileged.payment.findMany({ where: { tenantId: fixture.tenantA.id, invoiceId, type: 'REFUND' } });
    expect(refunds.map((r) => [r.method, r.amount])).toEqual([['TRANSFER', 320_000n]]);
  });

  it('mũi ĐÃ TIÊM không hoàn được; mũi không thuộc hoá đơn → 400; body sai → 400', async () => {
    const { encounterId, invoiceId, items } = await setupPaidSingles(['flu']);
    const info = await http().get(`/api/v1/vaccination-queue/items/${items[0]!.id}/administer`).set(authed(nurseToken));
    expect(info.status, JSON.stringify(info.body)).toBe(200);
    const given = await http()
      .post(`/api/v1/vaccination-queue/items/${items[0]!.id}/administer`)
      .set(authed(nurseToken))
      .send({ warehouseId, batchId: info.body.data.lots[0].batchId, administeredAt: new Date(Date.now() - 60_000).toISOString(), siteCode: 'ARM_LEFT' });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    const p = (await preview(encounterId, invoiceId)).body.data as VaccinationRefundPreview;
    expect(p.lines[0]).toMatchObject({ itemStatus: 'ADMINISTERED', refundable: false, blockedReason: 'ADMINISTERED' });
    const done = await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [items[0]!.id], method: 'CASH' });
    expect(done.status, JSON.stringify(done.body)).toBe(409);
    expect(done.body.error.code).toBe('VACCINATION_REFUND_BLOCKED');
    expect((await listItem(invoiceId)).vaccinationRefundPending).toBe(false);
    const stranger = await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [randomUUID()], method: 'CASH' });
    expect(stranger.status, JSON.stringify(stranger.body)).toBe(400);
    expect((await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [], method: 'CASH' })).status).toBe(400);
    expect((await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [items[0]!.id] })).status).toBe(400);
  });

  it('phân quyền: điều dưỡng / bác sĩ không có invoice.cancel_service → 403; lễ tân và quản trị làm được', async () => {
    const { encounterId, invoiceId, items } = await setupPaidSingles(['flu']);
    expect((await notGiven(items[0]!.id, { reason: 'REFUSED' })).status).toBe(200);
    for (const token of [nurseToken, doctorToken]) {
      expect((await preview(encounterId, invoiceId, token)).status).toBe(403);
      expect((await refund(encounterId, { invoiceId, invoiceVersion: 1, orderItemIds: [items[0]!.id], method: 'CASH' }, token)).status).toBe(403);
    }
    expect((await preview(encounterId, invoiceId, adminToken)).status).toBe(200);
    const p = (await preview(encounterId, invoiceId, receptionistToken)).body.data as VaccinationRefundPreview;
    expect((await refund(encounterId, { invoiceId, invoiceVersion: p.invoiceVersion, orderItemIds: [items[0]!.id], method: 'CASH' }, adminToken)).status).toBe(200);
  });

  it('cô lập: chi nhánh khác / công ty khác xem và hoàn đều 404, không ghi gì', async () => {
    const { encounterId, invoiceId, items } = await setupPaidSingles(['flu']);
    expect((await notGiven(items[0]!.id, { reason: 'REFUSED' })).status).toBe(200);
    for (const token of [otherBranchToken, tenantBToken]) {
      expect((await preview(encounterId, invoiceId, token)).status).toBe(404);
      expect((await refund(encounterId, { invoiceId, invoiceVersion: 1, orderItemIds: [items[0]!.id], method: 'CASH' }, token)).status).toBe(404);
    }
    expect(await privileged.payment.count({ where: { tenantId: fixture.tenantA.id, invoiceId, type: 'REFUND' } })).toBe(0);
  });

  it('gói Tiêm chủng tắt → 409 MODULE_NOT_ENABLED', async () => {
    const { encounterId, invoiceId } = await setupPaidSingles(['flu']);
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, []));
    try {
      const off = await preview(encounterId, invoiceId);
      expect(off.status, JSON.stringify(off.body)).toBe(409);
      expect(off.body.error.code).toBe('MODULE_NOT_ENABLED');
    } finally {
      await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
  });
});
