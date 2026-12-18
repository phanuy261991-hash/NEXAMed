import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type {
  GetVaccinationAdministerResponse,
  GetVaccinationOrderResponse,
  GetVaccinationQueueResponse,
  GetVaccinationStationsResponse,
  Invoice,
  VaccinationQueueRow,
  VaccinePackDetail,
} from '@nexamed/shared';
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
 * HTTP e2e — Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b): chọn phòng/bàn trực (một bàn một người), mũi vào hàng đợi khi đã ký + đã thu, "Gọi vào"
 * nhận ca về bàn (bàn khác bị chặn, trả lại hàng đợi), ghi mũi tiêm trừ đúng lô (FEFO, đổi lô bắt buộc lý do, giờ tiêm trong hôm nay) + phiếu xuất "Xuất tiêm chủng" +
 * sổ tiêm, không tiêm được (mũi gói về gói), chặn hoàn gói đã tiêm, phân quyền, cô lập chi nhánh/công ty, công tắc gói tắt.
 */
describe('HTTP e2e — hàng đợi tiêm (/api/v1/vaccination-queue)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let adminToken: string;
  let receptionistToken: string;
  let doctorToken: string;
  let doctorId: string;
  let nurse1: { id: string; token: string };
  let nurse2: { id: string; token: string };
  let otherBranchToken: string;
  let tenantBToken: string;
  let warehouseId: string;
  let roomId: string;
  let station1: string;
  let station2: string;
  let hb: { id: string; drugId: string };
  let flu: { id: string; drugId: string };
  let templateId: string;
  const LOT_EARLY = `HB-E-${randomUUID().slice(0, 6)}`;
  const LOT_LATE = `HB-L-${randomUUID().slice(0, 6)}`;

  const Q = '/api/v1/vaccination-queue';
  const queue = async (token = nurse1.token): Promise<GetVaccinationQueueResponse> => {
    const res = await http().get(Q).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as GetVaccinationQueueResponse;
  };
  const rowOf = (q: GetVaccinationQueueResponse, encounterId: string): { group: 'waiting' | 'inProgress' | 'done'; row: VaccinationQueueRow } | null => {
    for (const group of ['waiting', 'inProgress', 'done'] as const) {
      const row = q[group].find((r) => r.encounterId === encounterId);
      if (row) return { group, row };
    }
    return null;
  };
  const startSession = (token: string, stationId: string, room = roomId) => http().post(`${Q}/session`).set(authed(token)).send({ roomId: room, stationId });
  const claim = (encounterId: string, token = nurse1.token) => http().post(`${Q}/encounters/${encounterId}/claim`).set(authed(token)).send({});
  const release = (encounterId: string, token = nurse1.token) => http().post(`${Q}/encounters/${encounterId}/release`).set(authed(token)).send({});
  const administerInfo = (itemId: string, token = nurse1.token) => http().get(`${Q}/items/${itemId}/administer`).set(authed(token));
  const administer = (itemId: string, body: object, token = nurse1.token) => http().post(`${Q}/items/${itemId}/administer`).set(authed(token)).send(body);
  const notGiven = (itemId: string, body: object, token = nurse1.token) => http().post(`${Q}/items/${itemId}/not-given`).set(authed(token)).send(body);

  async function createDrug(name: string, price: number): Promise<string> {
    const drug = await http()
      .post('/api/v1/drugs')
      .set(authed(adminToken))
      .send({ code: `VX-${randomUUID().slice(0, 8)}`, name, itemType: 'VACCINE', baseUnitCode: 'LIEU', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: price, registrationNumber: 'QLVX-TEST-0004', countryOfOrigin: 'Bỉ', ingredients: [], units: [], isBatchManaged: true });
    expect(drug.status, JSON.stringify(drug.body)).toBe(200);
    return drug.body.data.id as string;
  }

  async function createVaccine(name: string, doses: object[], price: number): Promise<{ id: string; drugId: string }> {
    const created = await http().post('/api/v1/vaccines').set(authed(adminToken)).send({ name: `${name} ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const scheduled = await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(adminToken)).send({ version: created.body.data.version, doses });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const drugId = await createDrug(`${name} SP ${randomUUID().slice(0, 4)}`, price);
    const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(adminToken)).send({ drugId });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    return { id: created.body.data.id as string, drugId };
  }

  async function stockIn(drugId: string, quantity: number, batchNo: string, expiryDate: string) {
    const created = await http()
      .post('/api/v1/inventory/receipts')
      .set(authed(adminToken))
      .send({ warehouseId, receiptType: 'OPENING_BALANCE', lines: [{ drugId, unitCode: 'LIEU', quantity, unitCost: 150_000, batchNo, expiryDate }] });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const approved = await http().post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(adminToken)).send({ version: created.body.data.version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  }

  const lotQty = async (batchNo: string): Promise<number> => {
    const batch = await privileged.inventoryBatch.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, batchNo } });
    const bal = await privileged.stockBalance.findFirst({ where: { tenantId: fixture.tenantA.id, batchId: batch.id } });
    return bal?.quantityOnHand ?? 0;
  };

  async function makePatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-HDT-${n}`, fullName: `Bé hàng đợi tiêm ${n}`, dob: new Date(dob), gender: 'female', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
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

  async function packFor(patientId: string): Promise<VaccinePackDetail> {
    const items = [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, drugId: hb.drugId, manualPlannedDate: null }));
    const sold = await http().post('/api/v1/vaccine-packs').set(authed(receptionistToken)).send({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items, confirm: true });
    expect(sold.status, JSON.stringify(sold.body)).toBe(200);
    const detail = sold.body.data as VaccinePackDetail;
    const inv = await http().get(`/api/v1/billing/pack-invoices/${detail.invoiceId}`).set(authed(adminToken));
    const res = await http().post(`/api/v1/billing/pack-invoices/${detail.invoiceId}/pay`).set(authed(adminToken)).send({ method: 'CASH', version: inv.body.data.version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return detail;
  }

  /** Bác sĩ chỉ định + ký; trả mũi đã ký theo thứ tự gửi lên. */
  async function orderAndSign(encounterId: string, items: object[]): Promise<GetVaccinationOrderResponse['orders'][number]> {
    const saved = await http().put(`/api/v1/encounters/${encounterId}/vaccination-orders/draft`).set(authed(doctorToken)).send({ version: null, items });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const draft = (saved.body.data as GetVaccinationOrderResponse).orders.find((o) => o.status === 'DRAFT')!;
    const signed = await http().post(`/api/v1/encounters/${encounterId}/vaccination-orders/draft/sign`).set(authed(doctorToken)).send({ version: draft.version });
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    return (signed.body.data as GetVaccinationOrderResponse).orders.find((o) => o.id === draft.id)!;
  }

  async function payVaccinationInvoice(encounterId: string) {
    const exam = (await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionistToken))).body.data as Invoice;
    const vacc = exam.otherInvoices.find((i) => i.invoiceType === 'VACCINATION')!;
    const inv = (await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionistToken)).query({ invoiceId: vacc.invoiceId })).body.data as Invoice;
    const paid = await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ invoiceId: vacc.invoiceId, method: 'CASH', version: inv.version });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
  }

  const nowIso = () => new Date(Date.now() - 60_000).toISOString();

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

    fixture = await createTwoTenantFixture(privileged, 'Hang doi tiem e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    const branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZHD${Date.now() % 100000}`, name: 'Chi nhánh khác (hàng đợi tiêm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: { name: string } | { id: string }, label: string, branches: string[]) => {
      const user = await h.createUser(tenantId, role, label, branches);
      return { id: user.id, token: await h.login(tenantId, user.username) };
    };
    adminToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'hdt-admin', [branchA])).token;
    receptionistToken = (await login(fixture.tenantA.id, { name: 'receptionist' }, 'hdt-recep', [branchA])).token;
    nurse1 = await login(fixture.tenantA.id, { name: 'nurse' }, 'hdt-nurse1', [branchA]);
    nurse2 = await login(fixture.tenantA.id, { name: 'nurse' }, 'hdt-nurse2', [branchA]);
    const doctor = await login(fixture.tenantA.id, { name: 'doctor' }, 'hdt-doctor', [branchA]);
    doctorToken = doctor.token;
    doctorId = doctor.id;
    otherBranchToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'hdt-admin-b2', [branchA2])).token;
    tenantBToken = (await login(fixture.tenantB.id, { name: 'clinic_admin' }, 'hdt-admin-tb', [])).token;

    warehouseId = (await http().get('/api/v1/warehouses').set(authed(adminToken))).body.data.items[0].id as string;
    const room = await http().post('/api/v1/rooms').set(authed(adminToken)).send({ name: `Phòng tiêm ${randomUUID().slice(0, 4)}`, roomKind: 'VACCINATION' });
    expect(room.status, JSON.stringify(room.body)).toBe(200);
    expect(room.body.data.roomKind).toBe('VACCINATION');
    roomId = room.body.data.id as string;
    const mkStation = async (name: string) => {
      const res = await http().post('/api/v1/exam-stations').set(authed(adminToken)).send({ roomId, name });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return res.body.data.id as string;
    };
    station1 = await mkStation('Bàn 1');
    station2 = await mkStation('Bàn 2');

    hb = await createVaccine(
      'Viêm gan B',
      [
        { doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null },
        { doseNo: 2, isBooster: false, minAge: { value: 1, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
      ],
      280_000,
    );
    flu = await createVaccine('Cúm', [{ doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null }], 320_000);
    const template = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(adminToken))
      .send({
        name: `Gói hàng đợi ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 0,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 12,
        isActive: true,
        items: [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, defaultDrugId: hb.drugId })),
      });
    expect(template.status, JSON.stringify(template.body)).toBe(200);
    templateId = template.body.data.id as string;

    await stockIn(hb.drugId, 3, LOT_EARLY, '2098-06-01');
    await stockIn(hb.drugId, 5, LOT_LATE, '2099-01-01');
    await stockIn(flu.drugId, 2, `FLU-${randomUUID().slice(0, 6)}`, '2099-01-01');
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('chọn phòng/bàn: một bàn một người, đổi bàn được, bàn đã có người hiện tên; phòng tiêm không có ở chi nhánh/công ty khác', async () => {
    const before = (await http().get(`${Q}/stations`).set(authed(nurse1.token))).body.data as GetVaccinationStationsResponse;
    expect(before.session).toBeNull();
    expect(before.rooms.find((r) => r.id === roomId)?.stations.map((s) => s.id)).toEqual([station1, station2]);

    expect((await startSession(nurse2.token, station1)).status).toBe(200);
    const taken = await startSession(nurse1.token, station1);
    expect(taken.status, JSON.stringify(taken.body)).toBe(409);
    expect(taken.body.error.code).toBe('VACCINATION_QUEUE_CONFLICT');
    // nurse2 đổi sang bàn 2 → bàn 1 trống cho nurse1.
    expect((await startSession(nurse2.token, station2)).status).toBe(200);
    const mine = await startSession(nurse1.token, station1);
    expect(mine.status, JSON.stringify(mine.body)).toBe(200);
    const data = mine.body.data as GetVaccinationStationsResponse;
    expect(data.session).toMatchObject({ roomId, stationId: station1, stationName: 'Bàn 1' });
    expect(data.rooms.find((r) => r.id === roomId)?.stations.find((s) => s.id === station2)?.occupiedByName).toBeTruthy();
    expect(data.lastChoice).toEqual({ roomId, stationId: station1 });

    // Chi nhánh khác / công ty khác: không thấy phòng, chọn bàn → 404.
    for (const token of [otherBranchToken, tenantBToken]) {
      const st = (await http().get(`${Q}/stations`).set(authed(token))).body.data as GetVaccinationStationsResponse;
      expect(st.rooms.some((r) => r.id === roomId)).toBe(false);
      expect((await startSession(token, station2)).status).toBe(404);
    }
  });

  it('hàng đợi → gọi vào → ghi mũi tiêm: chỉ mũi đã thu, bàn khác bị chặn, FEFO + lý do đổi lô, trừ đúng lô, sổ tiêm, chặn hoàn gói', async () => {
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const encounterId = await startEncounter(patientId);
    const order = await orderAndSign(encounterId, [
      { kind: 'PACK', packItemId: pack.items[0]!.id },
      { kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 },
    ]);
    const packItem = order.items.find((i) => i.kind === 'PACK')!;
    const fluItem = order.items.find((i) => i.kind === 'SINGLE')!;

    // Mũi gói đã thu → vào hàng đợi; mũi lẻ chưa thu → "Chờ thu".
    let found = rowOf(await queue(), encounterId)!;
    expect(found.group).toBe('waiting');
    expect(found.row.ticketNo).toMatch(/^T\d{2}$/);
    expect(found.row.doses.map((d) => [d.kind, d.status])).toEqual([
      ['PACK', 'READY'],
      ['SINGLE', 'WAITING_PAYMENT'],
    ]);
    expect((await administerInfo(fluItem.id)).status).toBe(409);

    // nurse2 gọi vào → nurse1 thấy "Đang tiêm" ở bàn khác, không gọi / tiêm được.
    expect((await claim(encounterId, nurse2.token)).status).toBe(200);
    found = rowOf(await queue(), encounterId)!;
    expect(found.group).toBe('inProgress');
    expect(found.row.claim).toMatchObject({ stationName: 'Bàn 2', mine: false });
    const busy = await claim(encounterId);
    expect(busy.status).toBe(409);
    expect(busy.body.error.message).toContain('Bàn 2');
    expect((await administerInfo(packItem.id)).status).toBe(409);
    // Trả lại hàng đợi → nurse1 nhận.
    expect((await release(encounterId, nurse2.token)).status).toBe(200);
    expect(rowOf(await queue(), encounterId)!.group).toBe('waiting');
    const claimed = await claim(encounterId);
    expect(claimed.status, JSON.stringify(claimed.body)).toBe(200);
    expect(rowOf(claimed.body.data as GetVaccinationQueueResponse, encounterId)!.row.claim).toMatchObject({ stationName: 'Bàn 1', mine: true });

    // Hộp ghi mũi tiêm: lô của đúng sản phẩm, FEFO.
    const info = await administerInfo(packItem.id);
    expect(info.status, JSON.stringify(info.body)).toBe(200);
    const dlg = info.body.data as GetVaccinationAdministerResponse;
    expect(dlg.lots.map((l) => l.batchNo)).toEqual([LOT_EARLY, LOT_LATE]);
    expect(dlg.warehouseId).toBe(warehouseId);
    expect(dlg.dose).toMatchObject({ kind: 'PACK', doseNo: 1, doseCount: 2, pack: { position: 1, itemCount: 2 } });
    expect(dlg.session).toMatchObject({ stationId: station1 });
    expect(dlg.order.orderNo).toBe(order.orderNo);
    const early = dlg.lots[0]!;
    const late = dlg.lots[1]!;

    const base = { warehouseId, administeredAt: nowIso(), siteCode: 'THIGH_LEFT' };
    const noReason = await administer(packItem.id, { ...base, batchId: late.batchId });
    expect(noReason.status, JSON.stringify(noReason.body)).toBe(422);
    expect(noReason.body.error.code).toBe('VACCINATION_ADMINISTER_INVALID');
    const future = await administer(packItem.id, { ...base, batchId: early.batchId, administeredAt: new Date(Date.now() + 3_600_000).toISOString() });
    expect(future.status).toBe(422);
    expect((await administer(packItem.id, { ...base, batchId: early.batchId, siteCode: 'OTHER' })).status).toBe(400);
    expect(await lotQty(LOT_EARLY)).toBe(3);

    const done = await administer(packItem.id, { ...base, batchId: early.batchId });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect(rowOf(done.body.data as GetVaccinationQueueResponse, encounterId)!.row.doses.find((d) => d.itemId === packItem.id)).toMatchObject({ status: 'ADMINISTERED' });
    expect(await lotQty(LOT_EARLY)).toBe(2);
    expect(await lotQty(LOT_LATE)).toBe(5);

    const record = await privileged.vaccinationRecord.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, orderItemId: packItem.id } });
    expect(record).toMatchObject({ source: 'CLINIC', batchNo: LOT_EARLY, siteCode: 'THIGH_LEFT', administeredBy: nurse1.id, signedBy: nurse1.id, stationId: station1, lotChangeReason: null, patientId });
    const issue = await privileged.stockIssue.findUniqueOrThrow({ where: { id: record.stockIssueId! }, include: { lines: true } });
    expect(issue).toMatchObject({ issueType: 'VACCINATION', status: 'POSTED', vaccinationOrderItemId: packItem.id, encounterId, performedBy: nurse1.id });
    expect(issue.lines.map((l) => l.quantity)).toEqual([1]);
    expect(await privileged.stockLedger.count({ where: { tenantId: fixture.tenantA.id, sourceIssueId: issue.id, reason: 'ISSUE_VACCINATION' } })).toBe(1);
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, entityId: record.id, action: 'vaccination.administered' } })).toBe(1);

    // Ghi lại lần hai → 409; phiếu xuất tiêm chủng không huỷ ở danh sách phiếu xuất.
    expect((await administer(packItem.id, { ...base, batchId: early.batchId })).status).toBe(409);
    const voidIssue = await http().post(`/api/v1/inventory/issues/${issue.id}/void`).set(authed(adminToken)).send({ version: issue.version, reason: 'Thử huỷ' });
    expect(voidIssue.status).toBe(409);

    // Màn khám thấy mũi "Đã tiêm".
    const orderView = (await http().get(`/api/v1/encounters/${encounterId}/vaccination-orders`).set(authed(doctorToken))).body.data as GetVaccinationOrderResponse;
    const viewed = orderView.orders[0]!.items.find((i) => i.id === packItem.id)!;
    expect(viewed.status).toBe('ADMINISTERED');
    expect(viewed.administeredAt).not.toBeNull();

    // Gói đã tiêm mũi → không hoàn / đánh dấu chưa thu cả gói.
    const packInvoice = await http().get(`/api/v1/billing/pack-invoices/${pack.invoiceId}`).set(authed(adminToken));
    const refund = await http().post(`/api/v1/billing/pack-invoices/${pack.invoiceId}/refund`).set(authed(adminToken)).send({ reason: 'Thử hoàn', version: packInvoice.body.data.version });
    expect(refund.status, JSON.stringify(refund.body)).toBe(409);
    expect(refund.body.error.code).toBe('VACCINE_PACK_CHANGE_LOCKED');

    // Thu tiền mũi lẻ → vào lại "Chờ tiêm" (chưa bàn nào nhận); ghi lô khác lô gợi ý có lý do.
    await payVaccinationInvoice(encounterId);
    found = rowOf(await queue(), encounterId)!;
    expect(found.group).toBe('waiting');
    const fluInfo = (await administerInfo(fluItem.id)).body.data as GetVaccinationAdministerResponse;
    expect(fluInfo.lots).toHaveLength(1);
    const fluDone = await administer(fluItem.id, { ...base, batchId: fluInfo.lots[0]!.batchId, siteCode: 'ARM_RIGHT' });
    expect(fluDone.status, JSON.stringify(fluDone.body)).toBe(200);
    expect(rowOf(fluDone.body.data as GetVaccinationQueueResponse, encounterId)!.group).toBe('done');
  });

  it('đổi lô có lý do; không tiêm được: mũi gói trở về gói, mũi lẻ đã thu thành "không tiêm"', async () => {
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const encounterId = await startEncounter(patientId);
    const order = await orderAndSign(encounterId, [
      { kind: 'PACK', packItemId: pack.items[0]!.id },
      { kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 },
    ]);
    await payVaccinationInvoice(encounterId);
    const packItem = order.items.find((i) => i.kind === 'PACK')!;
    const fluItem = order.items.find((i) => i.kind === 'SINGLE')!;

    expect((await notGiven(fluItem.id, { reason: 'OTHER' })).status).toBe(400);
    const ng = await notGiven(fluItem.id, { reason: 'FEVER', note: 'Sốt 38,5' });
    expect(ng.status, JSON.stringify(ng.body)).toBe(200);
    expect(rowOf(ng.body.data as GetVaccinationQueueResponse, encounterId)!.row.doses.find((d) => d.itemId === fluItem.id)).toMatchObject({ status: 'NOT_GIVEN', notGivenReason: 'FEVER' });
    expect((await notGiven(fluItem.id, { reason: 'FEVER' })).status).toBe(409);

    const ngPack = await notGiven(packItem.id, { reason: 'POSTPONED' });
    expect(ngPack.status, JSON.stringify(ngPack.body)).toBe(200);
    expect(rowOf(ngPack.body.data as GetVaccinationQueueResponse, encounterId)!.group).toBe('done');
    // Mũi gói về gói: chỉ định lại được ở phiếu bổ sung, rồi tiêm bằng lô khác lô gợi ý (có lý do).
    const view = (await http().get(`/api/v1/encounters/${encounterId}/vaccination-orders`).set(authed(doctorToken))).body.data as GetVaccinationOrderResponse;
    expect(view.packDoses.some((d) => d.packItemId === pack.items[0]!.id)).toBe(true);
    const again = await orderAndSign(encounterId, [{ kind: 'PACK', packItemId: pack.items[0]!.id }]);
    const againItem = again.items[0]!;
    const info = (await administerInfo(againItem.id)).body.data as GetVaccinationAdministerResponse;
    const lateLot = info.lots.find((l) => l.batchNo === LOT_LATE)!;
    const lateBefore = await lotQty(LOT_LATE);
    const res = await administer(againItem.id, { warehouseId, batchId: lateLot.batchId, lotChangeReason: 'Lô gợi ý để riêng cho gói khác', administeredAt: nowIso(), siteCode: 'OTHER', siteNote: 'Bắp tay trên' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await lotQty(LOT_LATE)).toBe(lateBefore - 1);
    const record = await privileged.vaccinationRecord.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, orderItemId: againItem.id } });
    expect(record).toMatchObject({ batchNo: LOT_LATE, lotChangeReason: 'Lô gợi ý để riêng cho gói khác', siteCode: 'OTHER', siteNote: 'Bắp tay trên' });
  });

  it('phân quyền: lễ tân / bác sĩ không có quyền Thực hiện tiêm → 403; chưa chọn bàn → 409', async () => {
    for (const token of [receptionistToken, doctorToken]) {
      expect((await http().get(Q).set(authed(token))).status).toBe(403);
      expect((await http().get(`${Q}/stations`).set(authed(token))).status).toBe(403);
    }
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const encounterId = await startEncounter(patientId);
    const order = await orderAndSign(encounterId, [{ kind: 'PACK', packItemId: pack.items[0]!.id }]);
    const adminClaim = await claim(encounterId, adminToken);
    expect(adminClaim.status).toBe(409);
    expect(adminClaim.body.error.message).toContain('chưa chọn phòng');
    expect((await administer(order.items[0]!.id, { warehouseId, batchId: randomUUID(), administeredAt: nowIso(), siteCode: 'ORAL' }, receptionistToken)).status).toBe(403);
  });

  it('cô lập: chi nhánh khác / công ty khác không thấy và không thao tác được mũi của chi nhánh A (404)', async () => {
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const encounterId = await startEncounter(patientId);
    const order = await orderAndSign(encounterId, [{ kind: 'PACK', packItemId: pack.items[0]!.id }]);
    const itemId = order.items[0]!.id;
    expect(rowOf(await queue(), encounterId)).not.toBeNull();
    for (const token of [otherBranchToken, tenantBToken]) {
      expect(rowOf(await queue(token), encounterId)).toBeNull();
      expect((await claim(encounterId, token)).status).toBe(404);
      expect((await release(encounterId, token)).status).toBe(404);
      expect((await administerInfo(itemId, token)).status).toBe(404);
      expect((await administer(itemId, { warehouseId, batchId: randomUUID(), administeredAt: nowIso(), siteCode: 'ORAL' }, token)).status).toBe(404);
      expect((await notGiven(itemId, { reason: 'REFUSED' }, token)).status).toBe(404);
    }
    // Kho của chi nhánh A không chọn được ở chi nhánh khác: mũi vẫn chưa tiêm.
    expect(rowOf(await queue(), encounterId)!.row.doses[0]!.status).toBe('READY');
  });

  it('gói Tiêm chủng tắt → 409 MODULE_NOT_ENABLED; tạo phòng tiêm khi tắt gói → 409', async () => {
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, []));
    const off = await http().get(Q).set(authed(tenantBToken));
    expect(off.status).toBe(409);
    expect(off.body.error.code).toBe('MODULE_NOT_ENABLED');
    const room = await http().post('/api/v1/rooms').set(authed(tenantBToken)).send({ name: 'Phòng tiêm thử', roomKind: 'VACCINATION' });
    expect(room.status).toBe(409);
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, ['vaccination']));
  });
});
