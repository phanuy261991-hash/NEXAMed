import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type { GetVaccinationAdministerResponse, GetVaccinationOrderResponse, Invoice, ListVaccineEstimatesResponse, VaccineAvailability, VaccineEstimateDetail, VaccinePackDetail, VaccinePlan, VaccinePlanDetail } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';

/**
 * HTTP e2e — "Kế hoạch vắc-xin" (docs/DECISIONS.md #345): nhu cầu theo gói đã bán, tồn và hàng đang đặt; bảng dự toán; tạo đơn đặt hàng NCC; số còn bán được để cảnh báo; phân quyền, cô lập chi nhánh và công ty, gói tắt.
 * Các ca chạy NỐI TIẾP trên cùng dữ liệu (đơn đặt hàng tạo ở ca trước đổi số "đang đặt" của ca sau).
 */
describe('HTTP e2e — Kế hoạch vắc-xin (/api/v1/vaccine-plan)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let admin: string;
  let receptionist: string;
  let doctor: string;
  let doctorId: string;
  let nurse: string;
  let otherBranch: string;
  let viewer: string;
  let tenantB: string;
  let branchA: string;
  let branchA2: string;
  let warehouseId: string;
  let supplierId: string;
  let pcv: { id: string; drugId: string; name: string };
  let flu: { id: string; drugId: string; name: string };
  let templateId: string;
  let firstPack: VaccinePackDetail;

  const BASE = '/api/v1/vaccine-plan';
  const vnDay = (offset = 0) => new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
  const get = (path = '', query: object = {}, token = admin) => http().get(`${BASE}${path}`).query(query).set(authed(token));
  const send = (path: string, body: object, token = admin) => http().post(`${BASE}${path}`).set(authed(token)).send(body);
  const ok = <R extends { status: number; body: { data: unknown } }>(res: R): R => {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res;
  };
  const post = async (path: string, token: string, body: object) => ok(await http().post(`/api/v1/${path}`).set(authed(token)).send(body)).body.data;
  const plan = async (query: object = {}, token = admin) => ok(await get('', query, token)).body.data as VaccinePlan;
  const rowOf = async (drugId: string, query: object = {}, token = admin) => (await plan(query, token)).rows.find((r) => r.drugId === drugId);
  const available = async (drugId: string, token = admin) => (ok(await get('/availability/pack-sale', { drugIds: drugId }, token)).body.data as VaccineAvailability).items[0]!;

  async function receive(drugId: string, quantity: number, expiryDate = '2099-01-31'): Promise<string> {
    const lot = `LO-${randomUUID().slice(0, 6)}`;
    const receipt = await post('inventory/receipts', admin, { warehouseId, receiptType: 'PURCHASE', supplierId, lines: [{ drugId, unitCode: 'LIEU', quantity, unitCost: 100_000, batchNo: lot, expiryDate }] });
    await post(`inventory/receipts/${receipt.id}/approve`, admin, { version: receipt.version });
    return lot;
  }

  async function createVaccine(name: string, doseCount: number, stock: number) {
    const full = `${name} ${randomUUID().slice(0, 6)}`;
    const v = await post('vaccines', admin, { name: full });
    const doses = Array.from({ length: doseCount }, (_, i) => ({ doseNo: i + 1, isBooster: false, minAge: { value: i, unit: 'MONTH' }, minInterval: i === 0 ? null : { value: 1, unit: 'MONTH' } }));
    ok(await http().put(`/api/v1/vaccines/${v.id}/doses`).set(authed(admin)).send({ version: v.version, doses }));
    const drug = await post('drugs', admin, { code: `VX-${randomUUID().slice(0, 8)}`, name: `${name} SP`, itemType: 'VACCINE', baseUnitCode: 'LIEU', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: 300_000, registrationNumber: 'QLVX-TEST-0007', countryOfOrigin: 'Bỉ', ingredients: [], units: [{ unitCode: 'Hộp', sortOrder: 0, factorToUnitBelow: 10 }], isBatchManaged: true });
    await post(`vaccines/${v.id}/products`, admin, { drugId: drug.id });
    await receive(drug.id, stock);
    return { id: v.id as string, drugId: drug.id as string, name: full };
  }

  async function makePatient(fullName: string, dob: string): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    return (await privileged.patient.create({ data: { tenantId: fixture.tenantA.id, patientCode: `BN-KHVX-${n}`, fullName, dob: new Date(dob), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;
  }

  /** Bán gói 3 mũi rồi đặt ngày dự kiến của từng mũi cách hôm nay `offsets` ngày. */
  async function sellPack(patientId: string, offsets: [number, number, number], pay = true): Promise<VaccinePackDetail> {
    const pack = (await post('vaccine-packs', receptionist, { templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: [1, 2, 3].map((doseNo) => ({ vaccineId: pcv.id, doseNo, drugId: pcv.drugId, manualPlannedDate: null })), confirm: true })) as VaccinePackDetail;
    if (pay) {
      const inv = ok(await http().get(`/api/v1/billing/pack-invoices/${pack.invoiceId}`).set(authed(admin))).body.data;
      await post(`billing/pack-invoices/${pack.invoiceId}/pay`, admin, { method: 'CASH', version: inv.version });
    }
    for (const [i, offset] of offsets.entries()) await privileged.vaccinePackItem.updateMany({ where: { packId: pack.id, doseNo: i + 1 }, data: { plannedDate: new Date(vnDay(offset)) } });
    return pack;
  }

  /** Tiếp nhận → thu tiền khám → ký phiếu chỉ định → thu hoá đơn tiêm (nếu `payDoses` và có mũi lẻ). Trả id lượt khám + id các dòng chỉ định theo thứ tự. */
  async function order(patientId: string, items: object[], payDoses = true): Promise<{ encounterId: string; itemIds: string[]; invoiceId: string | null }> {
    const encounterId = (await post('reception/direct', receptionist, { patientId, doctorId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám trước tiêm', examTypePrice: 50_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', allowsDeferredPayment: false, checkedInAt: new Date().toISOString() })).id as string;
    await post(`billing/invoices/${encounterId}/pay`, receptionist, { method: 'CASH', version: 1 });
    await post(`encounters/${encounterId}/start`, doctor, { version: 1 });
    const saved = ok(await http().put(`/api/v1/encounters/${encounterId}/vaccination-orders/draft`).set(authed(doctor)).send({ version: null, items })).body.data as GetVaccinationOrderResponse;
    const draft = saved.orders.find((o) => o.status === 'DRAFT')!;
    const signed = (await post(`encounters/${encounterId}/vaccination-orders/draft/sign`, doctor, { version: draft.version })) as GetVaccinationOrderResponse;
    const itemIds = signed.orders.find((o) => o.id === draft.id)!.items.map((i) => i.id);
    const exam = ok(await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionist))).body.data as Invoice;
    const vacc = exam.otherInvoices.find((i) => i.invoiceType === 'VACCINATION');
    if (vacc && payDoses) {
      const inv = ok(await http().get(`/api/v1/billing/invoices/${encounterId}`).query({ invoiceId: vacc.invoiceId }).set(authed(receptionist))).body.data as Invoice;
      await post(`billing/invoices/${encounterId}/pay`, receptionist, { invoiceId: vacc.invoiceId, method: 'CASH', version: inv.version });
    }
    return { encounterId, itemIds, invoiceId: vacc?.invoiceId ?? null };
  }

  async function administer(encounterId: string, itemId: string): Promise<string> {
    await http().post(`/api/v1/vaccination-queue/encounters/${encounterId}/claim`).set(authed(nurse)).send({});
    const info = ok(await http().get(`/api/v1/vaccination-queue/items/${itemId}/administer`).set(authed(nurse))).body.data as GetVaccinationAdministerResponse;
    await post(`vaccination-queue/items/${itemId}/administer`, nurse, { warehouseId, batchId: info.lots[0]!.batchId, administeredAt: new Date(Date.now() - 60_000).toISOString(), siteCode: 'THIGH_LEFT' });
    return (await privileged.vaccinationRecord.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, orderItemId: itemId, deletedAt: null } })).id;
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

    fixture = await createTwoTenantFixture(privileged, 'Ke hoach vac xin e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZKH${Date.now() % 100000}`, name: 'Chi nhánh khác (kế hoạch)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: { name: string } | { id: string }, label: string, branches: string[]) => {
      const user = await h.createUser(tenantId, role, label, branches);
      return { id: user.id, token: await h.login(tenantId, user.username) };
    };
    admin = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'khvx-admin', [branchA])).token;
    receptionist = (await login(fixture.tenantA.id, { name: 'receptionist' }, 'khvx-recep', [branchA])).token;
    nurse = (await login(fixture.tenantA.id, { name: 'nurse' }, 'khvx-nurse', [branchA])).token;
    const d = await login(fixture.tenantA.id, { name: 'doctor' }, 'khvx-doctor', [branchA]);
    doctor = d.token;
    doctorId = d.id;
    otherBranch = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'khvx-admin-b2', [branchA2])).token;
    tenantB = (await login(fixture.tenantB.id, { name: 'clinic_admin' }, 'khvx-admin-tb', [])).token;
    const viewerRole = await h.createRoleWithPermissions(fixture.tenantA.id, 'chi-xem-ke-hoach-vac-xin', [['vaccine_plan', 'read']]);
    viewer = (await login(fixture.tenantA.id, { id: viewerRole }, 'khvx-viewer', [branchA])).token;

    warehouseId = ok(await http().get('/api/v1/warehouses').set(authed(admin))).body.data.items[0].id;
    supplierId = (await post('suppliers', admin, { name: `NCC vắc-xin ${randomUUID().slice(0, 6)}` })).id;
    const roomId = (await post('rooms', admin, { name: `Phòng tiêm ${randomUUID().slice(0, 4)}`, roomKind: 'VACCINATION' })).id;
    const stationId = (await post('exam-stations', admin, { roomId, name: 'Bàn 1' })).id;
    await post('vaccination-queue/session', nurse, { roomId, stationId });

    pcv = await createVaccine('Phế cầu', 3, 3);
    flu = await createVaccine('Cúm', 1, 20);
    // Lô đã hết hạn: còn trong kho nhưng không dùng được.
    const expired = await receive(pcv.drugId, 5);
    await privileged.inventoryBatch.updateMany({ where: { tenantId: fixture.tenantA.id, drugId: pcv.drugId, batchNo: expired }, data: { expiryDate: new Date(vnDay(-1)) } });
    templateId = (
      await post('vaccine-pack-templates', admin, {
        name: `Gói kế hoạch ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 0,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 24,
        isActive: true,
        items: [1, 2, 3].map((doseNo) => ({ vaccineId: pcv.id, doseNo, defaultDrugId: pcv.drugId })),
      })
    ).id;
    firstPack = await sellPack(await makePatient('Trần Bé Một', vnDay(-95)), [-5, 40, 70]);
    await sellPack(await makePatient('Trần Bé Hai', vnDay(-95)), [10, 45, 200]);
    await sellPack(await makePatient('Trần Chưa Trả', vnDay(-95)), [1, 2, 3], false);
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('nhu cầu: gói đã thu tiền (mũi quá hạn tính hôm nay), bỏ gói chưa thu, lô hết hạn, mũi ngoài kỳ', async () => {
    const p = await plan();
    expect(p).toMatchObject({ from: vnDay(), to: vnDay(89), branchId: branchA, isCurrentBranch: true });
    expect(p.rows[0]).toMatchObject({ drugId: pcv.drugId, vaccineName: pcv.name, stock: 3, incoming: 0, incomingDate: null, pack: 5, single: 0, reserve: 1, order: 3, runOutDate: vnDay(40), unitCost: 100_000, supplierId });
    expect(p.rows[1]).toMatchObject({ drugId: flu.drugId, stock: 20, pack: 0, order: 0, runOutDate: null });
    expect(p.summary).toEqual({ pack: 5, stock: 23, expiring: 0, incoming: 0, single: 0, reserve: 1, order: 3, orderVaccines: 1, amount: 300_000, unpricedVaccines: 0 });
    expect((await plan({ status: 'NEED' })).rows.map((r) => r.drugId)).toEqual([pcv.drugId]);
    expect(await plan({ status: 'ENOUGH' })).toMatchObject({ summary: { stock: 20, order: 0 }, rows: [{ drugId: flu.drugId }] });
    expect(await rowOf(pcv.drugId, { period: '1M', reserve: 0 })).toMatchObject({ pack: 2, reserve: 0, order: 0, runOutDate: null });
    expect(await rowOf(pcv.drugId, { period: 'CUSTOM', to: vnDay(200), reserve: 0 })).toMatchObject({ pack: 6, order: 3 });
  });

  it('chi tiết: từng khoảng 30 ngày, lô còn dùng, bệnh nhân đang được giữ theo ngày', async () => {
    const d = ok(await get(`/products/${pcv.drugId}`)).body.data as VaccinePlanDetail;
    expect(d.slices.map((s) => [s.opening, s.arriving, s.pack, s.single, s.closing, s.shortage])).toEqual([[3, 0, 2, 0, 1, 0], [1, 0, 2, 0, 0, 1], [0, 0, 1, 0, 0, 2]]);
    expect(d.lots).toEqual([expect.objectContaining({ quantity: 3, expiryDate: '2099-01-31' })]);
    expect(d.heldTotal).toBe(5);
    expect(d.held.map((x) => [x.patientName, x.doseNo, x.plannedDate, x.appointmentDate])).toEqual([['Trần Bé Một', 1, vnDay(-5), null], ['Trần Bé Hai', 1, vnDay(10), null], ['Trần Bé Một', 2, vnDay(40), null], ['Trần Bé Hai', 2, vnDay(45), null], ['Trần Bé Một', 3, vnDay(70), null]]);
    expect((await get(`/products/${randomUUID()}`)).status).toBe(404);
  });

  it('còn bán được: giữ mũi gói trong số ngày cấu hình và mũi lẻ đã ký chưa tiêm; đổi cấu hình là áp ngay', async () => {
    const res = ok(await get('/availability/pack-sale', { drugIds: `${pcv.drugId},${flu.drugId}` }, receptionist)).body.data as VaccineAvailability;
    expect(res).toMatchObject({ holdDays: 60, until: vnDay(60) });
    expect(res.items).toEqual([
      { drugId: pcv.drugId, stock: 3, held: 4, sellable: 0, freeLots: [], arrivalDate: null },
      { drugId: flu.drugId, stock: 20, held: 0, sellable: 20, freeLots: [{ expiryDate: '2099-01-31', quantity: 20 }], arrivalDate: null },
    ]);
    const setting = (days: number) => http().patch('/api/v1/clinic-settings').set(authed(admin)).send({ vaccineStockHoldDays: days });
    ok(await setting(20));
    expect(await available(pcv.drugId)).toMatchObject({ held: 2, sellable: 1 });
    for (const bad of [0, 181]) expect((await setting(bad)).status).toBe(400);
    ok(await setting(60));

    const adult = await makePatient('Đỗ Văn Lớn', '1991-05-11');
    const o = await order(adult, [{ kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 }]);
    expect(ok(await get('/availability/order', { drugIds: flu.drugId }, doctor)).body.data.items[0]).toMatchObject({ stock: 20, held: 1, sellable: 19 });
    await administer(o.encounterId, o.itemIds[0]!);
    expect(await available(flu.drugId)).toMatchObject({ stock: 19, held: 0, sellable: 19 });
    expect((await get('/availability/pack-sale', { drugIds: 'abc' })).status).toBe(400);
  });

  it('tiêm lẻ dự kiến theo 90 ngày qua, tắt được; mũi gói đã tiêm thôi giữ hàng', async () => {
    expect(await rowOf(flu.drugId)).toMatchObject({ stock: 19, single: 1, order: 0 });
    expect(await rowOf(flu.drugId, { single: 'NONE' })).toMatchObject({ single: 0 });
    await order(firstPack.buyer.patientId!, [{ kind: 'PACK', packItemId: firstPack.items[0]!.id }]).then(async (o) => {
      expect((await rowOf(pcv.drugId))!.pack).toBe(5);
      await administer(o.encounterId, o.itemIds[0]!);
    });
    expect(await rowOf(pcv.drugId)).toMatchObject({ stock: 2, pack: 4, single: 0, order: 3 });
  });

  let estimate: VaccineEstimateDetail;
  it('bảng dự toán: chụp số lúc lập, sửa số cần đặt, xung đột phiên bản → 409', async () => {
    estimate = ok(await send('/estimates', { period: '3M', drugIds: [pcv.drugId] })).body.data as VaccineEstimateDetail;
    expect(estimate).toMatchObject({ status: 'DRAFT', from: vnDay(), to: vnDay(89), orderQuantity: 3, amount: 300_000, branchId: branchA, isCurrentBranch: true, note: null });
    expect(estimate.estimateNo).toMatch(/^DT\d{6}$/);
    expect(estimate.name).toMatch(/^Dự toán vắc-xin 3 tháng, từ \d{2}\/\d{2}\/\d{4}$/);
    expect(estimate.slices).toHaveLength(3);
    expect(estimate.lines).toEqual([expect.objectContaining({ drugId: pcv.drugId, sliceNeeds: [1, 2, 1], reserve: 1, need: 5, supply: 2, orderQuantity: 3, unitCost: 100_000, amount: 300_000, supplierId })]);

    const put = (body: object, token = admin) => http().put(`${BASE}/estimates/${estimate.id}`).set(authed(token)).send(body);
    const body = { version: estimate.version, name: 'Dự toán quý', note: 'Đặt sớm', lines: [{ id: estimate.lines[0]!.id, orderQuantity: 8 }] };
    const saved = ok(await put(body)).body.data as VaccineEstimateDetail;
    expect(saved).toMatchObject({ name: 'Dự toán quý', note: 'Đặt sớm', orderQuantity: 8, amount: 800_000, version: estimate.version + 1 });
    expect((await put(body)).status).toBe(409);
    expect((await put({ ...body, version: saved.version, name: ' ' })).status).toBe(400);
    expect((await put({ ...body, version: saved.version, lines: [{ id: randomUUID(), orderQuantity: 1 }] })).status).toBe(422);
    estimate = saved;

    const all = ok(await send('/estimates', { period: '3M', single: 'NONE' })).body.data as VaccineEstimateDetail;
    expect(all.lines.map((l) => l.drugId)).toEqual([pcv.drugId]);
    const list = ok(await get('/estimates')).body.data as ListVaccineEstimatesResponse;
    expect(list.total).toBe(2);
    expect(list.items[1]).toMatchObject({ id: estimate.id, name: 'Dự toán quý', orderQuantity: 8 });
    expect((await send('/estimates', { period: '3M', drugIds: [randomUUID()] })).status).toBe(422);
    for (const bad of [{ period: 'CUSTOM' }, { period: 'CUSTOM', to: vnDay(-1) }, { period: 'CUSTOM', to: vnDay(400) }]) expect((await send('/estimates', bad)).status).toBe(400);
  });

  it('tạo đơn: một đơn lỗi thì không đơn nào được tạo; lưu nháp không khoá dự toán; gửi duyệt thì khoá', async () => {
    const orderOf = (drugId: string, over: object = {}) => ({ supplierId, warehouseId, expectedDate: vnDay(50), lines: [{ drugId, quantity: 8, unitCost: 90_000 }], ...over });
    const countOrders = () => privileged.purchaseOrder.count({ where: { tenantId: fixture.tenantA.id } });
    const broken = await send('/orders', { estimateId: estimate.id, submit: true, orders: [orderOf(pcv.drugId), orderOf(flu.drugId, { supplierId: randomUUID() })] });
    expect(broken.status).toBeGreaterThanOrEqual(400);
    expect(broken.status).toBeLessThan(500);
    expect(await countOrders()).toBe(0);
    expect((await send('/orders', { submit: true, orders: [orderOf(pcv.drugId), orderOf(pcv.drugId)] })).status).toBe(400);

    ok(await send('/orders', { estimateId: estimate.id, submit: false, orders: [orderOf(pcv.drugId)] }));
    expect(await rowOf(pcv.drugId)).toMatchObject({ incoming: 0, order: 3 });
    expect((ok(await get(`/estimates/${estimate.id}`)).body.data as VaccineEstimateDetail).status).toBe('DRAFT');

    const done = ok(await send('/orders', { estimateId: estimate.id, submit: true, orders: [orderOf(pcv.drugId), orderOf(flu.drugId)] })).body.data;
    expect(done.orders).toHaveLength(2);
    const saved = await privileged.purchaseOrder.findUniqueOrThrow({ where: { id: done.orders[0].id }, include: { lines: true } });
    expect(saved).toMatchObject({ supplierId, warehouseId, note: `Theo bảng dự toán ${estimate.estimateNo}` });
    expect(saved.status).not.toBe('DRAFT');
    expect(saved.lines).toEqual([expect.objectContaining({ drugId: pcv.drugId, unitCode: 'LIEU' })]);
    // Hàng về ngày 50: đủ số nhưng mũi ngày 45 vẫn thiếu hàng từ khi dùng hết 2 liều.
    expect(await rowOf(pcv.drugId)).toMatchObject({ incoming: 8, incomingDate: vnDay(50), order: 0 });
    expect((await available(pcv.drugId)).arrivalDate).toBe(vnDay(50));

    const locked = await http().put(`${BASE}/estimates/${estimate.id}`).set(authed(admin)).send({ version: estimate.version + 1, name: 'x', note: null, lines: [] });
    expect([locked.status, locked.body.error.code]).toEqual([409, 'VACCINE_ESTIMATE_LOCKED']);
    expect((await send('/orders', { estimateId: estimate.id, submit: true, orders: [orderOf(pcv.drugId)] })).status).toBe(409);
    expect((ok(await get('/estimates', { status: 'ORDERED' })).body.data as ListVaccineEstimatesResponse).items.map((e) => e.id)).toEqual([estimate.id]);
  });

  it('hàng đang đặt: đổi hộp ra liều, trừ phần đã nhận', async () => {
    const o = await post('inventory/purchase-orders', admin, { supplierId, warehouseId, lines: [{ drugId: flu.drugId, unitCode: 'Hộp', quantity: 3 }] });
    const before = (await rowOf(flu.drugId))!;
    expect(before.incoming).toBe(8);
    const act = async (action: string) => {
      const cur = ok(await http().get(`/api/v1/inventory/purchase-orders/${o.id}`).set(authed(admin))).body.data;
      return post(`inventory/purchase-orders/${o.id}/${action}`, admin, { version: cur.version });
    };
    await act('approve');
    const ordered = await act('order');
    expect((await rowOf(flu.drugId))!.incoming).toBe(38);
    const r = await post('inventory/receipts', admin, { warehouseId, supplierId, receiptType: 'PURCHASE', purchaseOrderId: o.id, lines: [{ drugId: flu.drugId, unitCode: 'Hộp', quantity: 1, unitCost: 900_000, batchNo: 'LO-HOP', expiryDate: '2099-01-31', purchaseOrderLineId: ordered.lines[0].id }] });
    await post(`inventory/receipts/${r.id}/approve`, admin, { version: r.version });
    expect(await rowOf(flu.drugId)).toMatchObject({ stock: before.stock + 10, incoming: 28 });
  });

  it('chi nhánh: chỉ tính chi nhánh đang làm; mũi có lịch thuộc nơi đã hẹn; xem chi nhánh khác cần company_report.read; không sửa được bảng của chi nhánh khác', async () => {
    expect((await plan({}, otherBranch)).rows).toEqual([]);
    expect(await available(pcv.drugId, otherBranch)).toMatchObject({ stock: 0, held: 0 });
    const appt = await privileged.appointment.create({
      data: { tenantId: fixture.tenantA.id, branchId: branchA2, bookingCode: `KHVX-${randomUUID().slice(0, 8)}`, patientId: firstPack.buyer.patientId!, fullName: 'Trần Bé Một', phone: '0900000283', scheduledAt: new Date(`${vnDay(40)}T00:00:00+07:00`), durationMinutes: 1440, isAllDay: true, source: 'vaccine_pack', status: 'SCHEDULED', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await privileged.vaccinePackItem.update({ where: { id: firstPack.items[1]!.id }, data: { appointmentId: appt.id } });
    expect((await rowOf(pcv.drugId))!.pack).toBe(3);
    expect(await rowOf(pcv.drugId, {}, otherBranch)).toMatchObject({ pack: 1, stock: 0, order: 2, runOutDate: vnDay() });
    expect((ok(await get(`/products/${pcv.drugId}`, {}, otherBranch)).body.data as VaccinePlanDetail).held).toEqual([expect.objectContaining({ appointmentDate: vnDay(40) })]);

    const cross = await plan({ branchId: branchA }, otherBranch);
    expect(cross).toMatchObject({ branchId: branchA, isCurrentBranch: false });
    expect(cross.rows.find((r) => r.drugId === pcv.drugId)!.pack).toBe(3);
    for (const path of ['', '/export', `/products/${pcv.drugId}`, '/estimates']) {
      expect((await get(path, { branchId: branchA2 }, viewer)).status, path).toBe(403);
      expect((await get(path, { branchId: randomUUID() })).status, path).toBe(404);
    }
    const mine = ok(await send('/estimates', { period: '3M' }, otherBranch)).body.data as VaccineEstimateDetail;
    expect((ok(await get('/estimates')).body.data as ListVaccineEstimatesResponse).items.map((e) => e.id)).not.toContain(mine.id);
    expect((ok(await get(`/estimates/${mine.id}`)).body.data as VaccineEstimateDetail).isCurrentBranch).toBe(false);
    expect((await get(`/estimates/${mine.id}`, {}, viewer)).status).toBe(404);
    expect((await http().put(`${BASE}/estimates/${mine.id}`).set(authed(admin)).send({ version: mine.version, name: 'x', note: null, lines: [] })).status).toBe(404);
    expect((await send('/orders', { estimateId: mine.id, submit: true, orders: [{ supplierId, warehouseId, expectedDate: null, lines: [{ drugId: pcv.drugId, quantity: 1, unitCost: null }] }] })).status).toBe(404);
  });

  it('công ty khác: không thấy gì của công ty A', async () => {
    expect((await plan({}, tenantB)).rows).toEqual([]);
    expect((await get('', { branchId: branchA }, tenantB)).status).toBe(404);
    expect((await get(`/products/${pcv.drugId}`, {}, tenantB)).status).toBe(404);
    expect((await get(`/estimates/${estimate.id}`, {}, tenantB)).status).toBe(404);
    expect((await get(`/estimates/${estimate.id}/export`, {}, tenantB)).status).toBe(404);
    expect((ok(await get('/estimates', {}, tenantB)).body.data as ListVaccineEstimatesResponse).items).toEqual([]);
    expect(await available(pcv.drugId, tenantB)).toMatchObject({ stock: 0, held: 0, arrivalDate: null });
    expect((await send('/estimates', { period: '3M', drugIds: [pcv.drugId] }, tenantB)).status).toBe(422);
    expect((await http().put(`${BASE}/estimates/${estimate.id}`).set(authed(tenantB)).send({ version: 1, name: 'x', note: null, lines: [] })).status).toBe(404);
  });

  it('phân quyền: 401 khi chưa đăng nhập; lễ tân, bác sĩ, điều dưỡng 403; quyền Xem không lập dự toán, không tạo đơn', async () => {
    for (const path of ['', '/export', `/products/${pcv.drugId}`, '/estimates', `/estimates/${estimate.id}`, `/estimates/${estimate.id}/export`]) {
      expect((await http().get(`${BASE}${path}`)).status, path).toBe(401);
      for (const token of [receptionist, doctor, nurse]) expect((await get(path, {}, token)).status, path).toBe(403);
      expect((await get(path, {}, viewer)).status, path).toBe(200);
    }
    expect((await send('/estimates', { period: '3M' }, viewer)).status).toBe(403);
    expect((await http().put(`${BASE}/estimates/${estimate.id}`).set(authed(viewer)).send({})).status).toBe(403);
    expect((await send('/orders', {}, viewer)).status).toBe(403);
    expect((await get('/availability/pack-sale', { drugIds: pcv.drugId }, nurse)).status).toBe(403);
    expect((await get('/availability/order', { drugIds: pcv.drugId }, receptionist)).status).toBe(403);
  });

  it('Excel khớp số màn hình; nhật ký có đủ thao tác, không chứa tên bệnh nhân', async () => {
    const load = async (path: string) => {
      const res = await h.download(`${BASE}${path}`, admin);
      expect(res.status).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as unknown as ArrayBuffer);
      return wb.worksheets[0]!;
    };
    const findRow = (ws: ExcelJS.Worksheet, name: string) => ws.getSheetValues().find((v) => Array.isArray(v) && v.includes(name)) as unknown[];
    const row = (await rowOf(pcv.drugId))!;
    expect(findRow(await load('/export'), pcv.name).slice(3, 6)).toEqual([row.stock, row.expiring, row.incoming]);
    const ws = await load(`/estimates/${estimate.id}/export`);
    expect(ws.name).toBe(estimate.estimateNo);
    expect(findRow(ws, pcv.name).slice(1)).toEqual([1, pcv.name, 'Phế cầu SP', 1, 2, 1, 1, 5, 2, 8, 100_000, 800_000]);

    const audits = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, OR: [{ action: { startsWith: 'vaccine_plan.' } }, { action: { startsWith: 'vaccine_estimate.' } }] } });
    expect(new Set(audits.map((a) => a.action))).toEqual(new Set(['vaccine_plan.exported', 'vaccine_estimate.created', 'vaccine_estimate.updated', 'vaccine_estimate.ordered', 'vaccine_estimate.exported']));
    expect(JSON.stringify(audits.map((a) => a.afterJson))).not.toContain('Trần');
  });

  it('lô hết hạn giữa kỳ: chỉ tính phần dùng kịp ở số cần đặt, chi tiết, dự toán và số còn bán được', async () => {
    const lateVaccine = await createVaccine('Sởi', 1, 1);
    await receive(lateVaccine.drugId, 9, vnDay(20));
    const row = (await rowOf(lateVaccine.drugId))!;
    expect(row).toMatchObject({ stock: 10, expiring: 9, pack: 0, order: 0 });
    const d = ok(await get(`/products/${lateVaccine.drugId}`)).body.data as VaccinePlanDetail;
    expect(d.expiring).toBe(9);
    expect(d.slices.map((s) => [s.opening, s.expiring, s.closing])).toEqual([[10, 9, 1], [1, 0, 1], [1, 0, 1]]);
    expect(await available(lateVaccine.drugId)).toMatchObject({ stock: 10, sellable: 10, freeLots: [{ expiryDate: vnDay(20), quantity: 9 }, { expiryDate: '2099-01-31', quantity: 1 }] });
    const e = ok(await http().post(`${BASE}/estimates`).set(authed(admin)).send({ period: '3M', single: 'NONE', reserve: 0, drugIds: [lateVaccine.drugId] })).body.data as VaccineEstimateDetail;
    expect(e.lines[0]).toMatchObject({ supply: 1, need: 0, orderQuantity: 0 });
  });

  it('gói Tiêm chủng tắt → 409 MODULE_NOT_ENABLED', async () => {
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, []));
    for (const path of ['', '/estimates', `/availability/pack-sale?drugIds=${pcv.drugId}`]) {
      const res = await get(path, {}, tenantB);
      expect([res.status, res.body.error?.code], path).toEqual([409, 'MODULE_NOT_ENABLED']);
    }
  });
});
