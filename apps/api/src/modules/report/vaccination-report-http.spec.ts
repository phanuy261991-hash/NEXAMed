import { randomUUID } from 'node:crypto';
import ExcelJS from 'exceljs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type { GetVaccinationAdministerResponse, GetVaccinationOrderResponse, Invoice, VaccinationDoseReport, VaccinationNotGivenReport, VaccinationPackReport, VaccinationRefundPreview, VaccinationRegisterResponse, VaccinePackDetail } from '@nexamed/shared';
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
 * HTTP e2e — trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344) trên dữ liệu tạo bằng luồng thật (bán gói → thu → chỉ định → tiêm/không tiêm → theo dõi → hoàn tiền → đính chính).
 * Trọng tâm: số liệu bốn báo cáo, mũi tiêm nơi khác và bản gốc đã đính chính không bị tính, tiền chờ hoàn khớp Thu ngân, phân trang + tìm số lô, Excel + nhật ký, phân quyền, gói tắt,
 * cô lập chi nhánh và công ty.
 */
describe('HTTP e2e — báo cáo Tiêm chủng (/api/v1/reports/vaccination)', () => {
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
  let branchOnlyViewer: string;
  let tenantB: string;
  let branchA: string;
  let branchA2: string;
  let warehouseId: string;
  let hb: { id: string; drugId: string; name: string };
  let flu: { id: string; drugId: string; name: string };
  let templateId: string;
  let packName: string;
  let baby: string;
  let adult: string;
  let batchNo: string;

  const BASE = '/api/v1/reports/vaccination';
  const vnDay = (offset = 0) => new Date(Date.now() + 7 * 3_600_000 + offset * 86_400_000).toISOString().slice(0, 10);
  // Kỳ rộng hai ngày để test không đỏ khi chạy sát nửa đêm giờ Việt Nam.
  const period = () => ({ from: vnDay(-1), to: vnDay(0) });
  const get = (path: string, query: object = {}, token = admin) => http().get(`${BASE}/${path}`).query({ ...period(), ...query }).set(authed(token));
  async function report<T>(path: string, query: object = {}, token = admin): Promise<T> {
    const res = await get(path, query, token);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as T;
  }
  const ok = <R extends { status: number; body: { data: unknown } }>(res: R): R => {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res;
  };
  const post = async (path: string, token: string, body: object) => ok(await http().post(`/api/v1/${path}`).set(authed(token)).send(body)).body.data;

  async function createVaccine(name: string, doseCount: number, price: number) {
    const full = `${name} ${randomUUID().slice(0, 6)}`;
    const v = await post('vaccines', admin, { name: full });
    const doses = Array.from({ length: doseCount }, (_, i) => ({ doseNo: i + 1, isBooster: false, minAge: { value: i, unit: 'MONTH' }, minInterval: i === 0 ? null : { value: 1, unit: 'MONTH' } }));
    ok(await http().put(`/api/v1/vaccines/${v.id}/doses`).set(authed(admin)).send({ version: v.version, doses }));
    const drug = await post('drugs', admin, { code: `VX-${randomUUID().slice(0, 8)}`, name: `${name} SP`, itemType: 'VACCINE', baseUnitCode: 'LIEU', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: price, registrationNumber: 'QLVX-TEST-0006', countryOfOrigin: 'Bỉ', ingredients: [], units: [], isBatchManaged: true });
    await post(`vaccines/${v.id}/products`, admin, { drugId: drug.id });
    const lot = `LO-${randomUUID().slice(0, 6)}`;
    const receipt = await post('inventory/receipts', admin, { warehouseId, receiptType: 'OPENING_BALANCE', lines: [{ drugId: drug.id, unitCode: 'LIEU', quantity: 20, unitCost: 100_000, batchNo: lot, expiryDate: '2099-01-31' }] });
    await post(`inventory/receipts/${receipt.id}/approve`, admin, { version: receipt.version });
    return { id: v.id as string, drugId: drug.id as string, name: full, lot };
  }

  async function makePatient(fullName: string, dob: string): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    return (
      await privileged.patient.create({
        data: { tenantId: fixture.tenantA.id, patientCode: `BN-BCT-${n}`, fullName, dob: new Date(dob), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, relativeFullName: 'Nguyễn Thị Mẹ', relativePhone: '0900000214', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
      })
    ).id;
  }

  async function sellPack(patientId: string): Promise<VaccinePackDetail> {
    const pack = (await post('vaccine-packs', receptionist, { templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, drugId: hb.drugId, manualPlannedDate: null })), confirm: true })) as VaccinePackDetail;
    const inv = ok(await http().get(`/api/v1/billing/pack-invoices/${pack.invoiceId}`).set(authed(admin))).body.data;
    await post(`billing/pack-invoices/${pack.invoiceId}/pay`, admin, { method: 'CASH', version: inv.version });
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

    fixture = await createTwoTenantFixture(privileged, 'Bao cao tiem chung e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZBT${Date.now() % 100000}`, name: 'Chi nhánh khác (báo cáo tiêm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: { name: string } | { id: string }, label: string, branches: string[]) => {
      const user = await h.createUser(tenantId, role, label, branches);
      return { id: user.id, token: await h.login(tenantId, user.username) };
    };
    admin = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'bct-admin', [branchA])).token;
    receptionist = (await login(fixture.tenantA.id, { name: 'receptionist' }, 'bct-recep', [branchA])).token;
    nurse = (await login(fixture.tenantA.id, { name: 'nurse' }, 'bct-nurse', [branchA])).token;
    const d = await login(fixture.tenantA.id, { name: 'doctor' }, 'bct-doctor', [branchA]);
    doctor = d.token;
    doctorId = d.id;
    otherBranch = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'bct-admin-b2', [branchA2])).token;
    tenantB = (await login(fixture.tenantB.id, { name: 'clinic_admin' }, 'bct-admin-tb', [])).token;
    const viewerRole = await h.createRoleWithPermissions(fixture.tenantA.id, 'chi-xem-bao-cao-tiem', [['vaccination_report', 'read']]);
    branchOnlyViewer = (await login(fixture.tenantA.id, { id: viewerRole }, 'bct-viewer', [branchA])).token;

    warehouseId = ok(await http().get('/api/v1/warehouses').set(authed(admin))).body.data.items[0].id;
    const roomId = (await post('rooms', admin, { name: `Phòng tiêm ${randomUUID().slice(0, 4)}`, roomKind: 'VACCINATION' })).id;
    const stationId = (await post('exam-stations', admin, { roomId, name: 'Bàn 1' })).id;
    await post('vaccination-queue/session', nurse, { roomId, stationId });

    const hbv = await createVaccine('Viêm gan B', 2, 300_000);
    hb = hbv;
    batchNo = hbv.lot;
    flu = await createVaccine('Cúm', 1, 320_000);
    packName = `Gói báo cáo ${randomUUID().slice(0, 6)}`;
    templateId = (
      await post('vaccine-pack-templates', admin, {
        name: packName,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 10,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 12,
        isActive: true,
        items: [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, defaultDrugId: hb.drugId })),
      })
    ).id;

    // Bé ~95 ngày: gói 2 mũi, mũi 1 đã tiêm + theo dõi phản ứng nhẹ, về sớm.
    baby = await makePatient('Trương Mỹ Ánh', vnDay(-95));
    const pack = await sellPack(baby);
    const o1 = await order(baby, [{ kind: 'PACK', packItemId: pack.items[0]!.id }]);
    const r1 = await administer(o1.encounterId, o1.itemIds[0]!);
    await post(`vaccination-watch/records/${r1}/complete`, nurse, { reaction: 'MILD', reactionNote: 'Sưng đỏ nhẹ', earlyLeaveReason: 'Có việc gấp' });

    // Người lớn: 1 mũi lẻ đã tiêm (còn đang theo dõi) + 1 mũi lẻ không tiêm do sốt (đã thu, chờ hoàn).
    adult = await makePatient('Đỗ Văn Lớn', '1991-05-11');
    const o2 = await order(adult, [
      { kind: 'SINGLE', vaccineId: hb.id, drugId: hb.drugId, doseNo: 1 },
      { kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 },
    ]);
    await administer(o2.encounterId, o2.itemIds[0]!);
    await post(`vaccination-queue/items/${o2.itemIds[1]!}/not-given`, nurse, { reason: 'FEVER', note: 'Đo 38,2°C' });
    // Mũi tiêm nơi khác: không được tính ở bất kỳ báo cáo nào.
    await post(`vaccination-records/patient/${adult}`, admin, { vaccineId: flu.id, doseNo: 1, administeredDate: vnDay(-1), place: 'BV Từ Dũ' });
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('Mũi đã tiêm: đếm theo vắc-xin, hình thức, tuổi lúc tiêm; không tính mũi nơi khác; lọc vắc-xin', async () => {
    const r = await report<VaccinationDoseReport>('doses');
    expect(r.branchCount).toBe(1);
    expect(r.summary).toMatchObject({ total: 2, pack: 1, single: 1, patients: 2, previousTotal: 0, changePercent: null, packPercent: 50, singlePercent: 50, dosesPerPatient: 1 });
    expect(r.byVaccine).toEqual([{ vaccineId: hb.id, vaccineName: hb.name, dose1: 2, dose2: 0, dose3: 0, dose4Plus: 0, pack: 1, single: 1, total: 2 }]);
    expect(r.byAge.map((a) => [a.group, a.patients, a.doses, a.percent])).toEqual([['UNDER_2M', 0, 0, 0], ['M2_TO_12M', 1, 1, 50], ['M12_TO_24M', 0, 0, 0], ['Y2_TO_5Y', 0, 0, 0], ['Y6_TO_17Y', 0, 0, 0], ['FROM_18Y', 1, 1, 50]]);
    expect((await report<VaccinationDoseReport>('doses', { vaccineId: flu.id })).summary.total).toBe(0);
    // Kỳ trước (không có mũi nào) và kỳ sau so với kỳ này.
    const later = ok(await http().get(`${BASE}/doses`).query({ from: vnDay(1), to: vnDay(2) }).set(authed(admin))).body.data as VaccinationDoseReport;
    expect(later.summary).toMatchObject({ total: 0, previousTotal: 2, changePercent: -100 });
  });

  it('ranh giới nhóm tuổi: đúng ngày tròn 2 tháng / 24 tháng / 6 tuổi / 18 tuổi thuộc nhóm trên', async () => {
    const rec = await privileged.vaccinationRecord.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, patientId: baby, source: 'CLINIC', deletedAt: null } });
    const day = new Date(rec.administeredAt.getTime() + 7 * 3_600_000);
    const groupFor = async (years: number, months: number, days: number) => {
      const dob = new Date(Date.UTC(day.getUTCFullYear() - years, day.getUTCMonth() - months, 1));
      // Lấy ngày trong tháng ≤ 28 để không vướng tháng ngắn: dời cả ngày tiêm về ngày 15.
      dob.setUTCDate(15 + days);
      await privileged.patient.update({ where: { id: baby }, data: { dob } });
      const at = new Date(Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), 15, 3));
      await privileged.vaccinationRecord.update({ where: { id: rec.id }, data: { administeredAt: at } });
      const d = at.toISOString().slice(0, 10);
      const res = ok(await http().get(`${BASE}/doses`).query({ from: d, to: d }).set(authed(admin))).body.data as VaccinationDoseReport;
      return res.byAge.filter((a) => a.patients > 0 && a.group !== 'FROM_18Y' || (years === 18 && a.patients > 0)).map((a) => a.group);
    };
    const original = await privileged.patient.findUniqueOrThrow({ where: { id: baby } });
    try {
      expect(await groupFor(0, 2, 0)).toContain('M2_TO_12M');
      expect(await groupFor(0, 2, 1)).toContain('UNDER_2M');
      expect(await groupFor(2, 0, 0)).toContain('Y2_TO_5Y');
      expect(await groupFor(2, 0, 1)).toContain('M12_TO_24M');
      expect(await groupFor(6, 0, 0)).toContain('Y6_TO_17Y');
      expect(await groupFor(6, 0, 1)).toContain('Y2_TO_5Y');
      expect(await groupFor(18, 0, 1)).toContain('Y6_TO_17Y');
    } finally {
      await privileged.patient.update({ where: { id: baby }, data: { dob: original.dob } });
      await privileged.vaccinationRecord.update({ where: { id: rec.id }, data: { administeredAt: rec.administeredAt } });
    }
  });

  it('Sổ tiêm: đủ cột, mới nhất trước, phân trang không trùng; tìm số lô / tên không dấu / mã; lọc hình thức; con trỏ hỏng → 400', async () => {
    const all = await report<VaccinationRegisterResponse>('register');
    expect(all.total).toBe(2);
    const babyRow = all.items.find((i) => i.patientId === baby)!;
    expect(babyRow).toMatchObject({ patientName: 'Trương Mỹ Ánh', vaccineName: hb.name, doseNo: 1, productName: 'Viêm gan B SP', batchNo, expiryDate: '2099-01-31', kind: 'PACK', reaction: 'MILD', branchName: expect.any(String), nurseName: expect.any(String) });
    expect(all.items.find((i) => i.patientId === adult)).toMatchObject({ kind: 'SINGLE', reaction: null });

    const p1 = await report<VaccinationRegisterResponse>('register', { limit: 1 });
    expect(p1.items).toHaveLength(1);
    const p2 = await report<VaccinationRegisterResponse>('register', { limit: 1, cursor: p1.nextCursor });
    expect(p2.nextCursor).toBeNull();
    expect([p1.items[0]!.recordId, p2.items[0]!.recordId]).toEqual(all.items.map((i) => i.recordId));
    expect(p1.items[0]!.administeredAt >= p2.items[0]!.administeredAt).toBe(true);

    expect((await report<VaccinationRegisterResponse>('register', { q: batchNo.toLowerCase() })).total).toBe(2);
    expect((await report<VaccinationRegisterResponse>('register', { q: 'truong my anh' })).items.map((i) => i.patientId)).toEqual([baby]);
    expect((await report<VaccinationRegisterResponse>('register', { q: babyRow.patientCode })).items.map((i) => i.patientId)).toEqual([baby]);
    expect((await report<VaccinationRegisterResponse>('register', { q: '%' })).total).toBe(0);
    expect((await report<VaccinationRegisterResponse>('register', { kind: 'SINGLE' })).items.map((i) => i.patientId)).toEqual([adult]);
    expect((await get('register', { cursor: 'hong' })).status).toBe(400);
    expect((await get('register', { kind: 'X' })).status).toBe(400);
  });

  it('Không tiêm và phản ứng: lý do, tiền chờ hoàn → đã hoàn khớp Thu ngân, tình trạng sau tiêm, về sớm', async () => {
    const r = await report<VaccinationNotGivenReport>('not-given');
    expect(r.summary).toMatchObject({ notGiven: 1, notGivenPercent: 33.3, pendingRefundAmount: 320_000, pendingRefundCount: 1, administered: 2, mild: 1, mildPercent: 50, severe: 0, earlyLeave: 1 });
    expect(r.reasons.find((x) => x.reason === 'FEVER')).toEqual({ reason: 'FEVER', pack: 0, single: 1, total: 1 });
    expect(r.reasons).toHaveLength(4);
    expect(r.reactions.map((x) => [x.reaction, x.doses])).toEqual([['NORMAL', 0], ['MILD', 1], ['SEVERE', 0], [null, 1]]);
    expect(r.notGivenItems).toHaveLength(1);
    expect(r.notGivenItems[0]).toMatchObject({ patientId: adult, vaccineName: flu.name, kind: 'SINGLE', reason: 'FEVER', note: 'Đo 38,2°C', money: 'PENDING', amount: 320_000 });
    expect(r.reactionItems).toHaveLength(1);
    expect(r.reactionItems[0]).toMatchObject({ patientId: baby, reaction: 'MILD', note: 'Sưng đỏ nhẹ', batchNo });

    // Hoàn ở Thu ngân → báo cáo chuyển "Đã hoàn" đúng số tiền.
    const item = await privileged.vaccinationOrderItem.findUniqueOrThrow({ where: { id: r.notGivenItems[0]!.orderItemId }, include: { order: true, invoiceLines: true } });
    const url = `/api/v1/billing/invoices/${item.order.encounterId}/vaccination-refund`;
    const invoiceId = item.invoiceLines[0]!.invoiceId;
    const preview = ok(await http().get(url).query({ invoiceId }).set(authed(receptionist))).body.data as VaccinationRefundPreview;
    expect(preview.lines.find((l) => l.refundable)!.amount).toBe(320_000);
    ok(await http().post(url).set(authed(receptionist)).send({ invoiceId, invoiceVersion: preview.invoiceVersion, orderItemIds: [item.id], method: 'CASH' }));
    const after = await report<VaccinationNotGivenReport>('not-given');
    expect(after.summary).toMatchObject({ notGiven: 1, pendingRefundAmount: 0, pendingRefundCount: 0 });
    expect(after.notGivenItems[0]).toMatchObject({ money: 'REFUNDED', amount: 320_000 });
  });

  it('mũi trong gói không tiêm → trả về gói và lại nằm trong danh sách cần gọi', async () => {
    const p = await makePatient('Lý Hoàng Nam', vnDay(-95));
    const pack = await sellPack(p);
    const o = await order(p, [{ kind: 'PACK', packItemId: pack.items[0]!.id }]);
    await post(`vaccination-queue/items/${o.itemIds[0]!}/not-given`, nurse, { reason: 'POSTPONED' });
    const r = await report<VaccinationNotGivenReport>('not-given', { vaccineId: hb.id });
    expect(r.notGivenItems.map((i) => [i.patientId, i.kind, i.money, i.amount])).toEqual([[p, 'PACK', 'RETURNED_TO_PACK', null]]);
    // Mũi đã trả về gói lại nằm trong danh sách cần gọi.
    const due = await report<VaccinationPackReport>('packs');
    expect(due.dueItems.some((d) => d.patientId === p && d.doseNo === 1)).toBe(true);
  });

  it('đính chính sổ tiêm: bản gốc không bị đếm hai lần, phản ứng theo bản mới', async () => {
    const old = await privileged.vaccinationRecord.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, patientId: baby, source: 'CLINIC', deletedAt: null } });
    await post(`vaccination-records/${old.id}/amend`, admin, { version: old.version, reason: 'Ghi nhầm phản ứng', clinic: { administeredAt: old.administeredAt.toISOString(), siteCode: 'ARM_LEFT', reaction: 'SEVERE', reactionNote: 'Nổi mề đay' } });
    expect((await report<VaccinationDoseReport>('doses')).summary.total).toBe(2);
    const rows = (await report<VaccinationRegisterResponse>('register')).items.filter((i) => i.patientId === baby);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ reaction: 'SEVERE' });
    expect(rows[0]!.recordId).not.toBe(old.id);
    expect((await report<VaccinationNotGivenReport>('not-given')).summary).toMatchObject({ mild: 0, severe: 1, severePercent: 50 });
  });

  it('Gói và mũi đến hạn: tiền thật đã thu, đã tiêm/còn lại, quá hạn/đến hạn, người nhà + điện thoại; gói đã hoàn, hết hạn không tính', async () => {
    const before = await report<VaccinationPackReport>('packs');
    const p = await makePatient('Võ Khải Hoàn', vnDay(-95));
    const pack = await sellPack(p);
    // 2 mũi × 300.000, giảm 10%.
    const r = await report<VaccinationPackReport>('packs');
    expect(r.summary.packs - before.summary.packs).toBe(1);
    expect(r.summary.amount - before.summary.amount).toBe(540_000);
    expect(r.packs).toHaveLength(1);
    expect(r.packs[0]).toMatchObject({ name: packName, packs: r.summary.packs, doses: r.summary.packs * 2, given: 1, remaining: r.summary.packs * 2 - 1 });

    await privileged.vaccinePackItem.update({ where: { id: pack.items[0]!.id }, data: { plannedDate: new Date(vnDay(-4)) } });
    await privileged.vaccinePackItem.update({ where: { id: pack.items[1]!.id }, data: { plannedDate: new Date(vnDay(30)) } });
    const mine = async (due = 'ALL') => (await report<VaccinationPackReport>('packs', { due })).dueItems.filter((d) => d.patientId === p);
    expect((await mine()).map((d) => [d.doseNo, d.daysLeft])).toEqual([[1, -4], [2, 30]]);
    expect((await mine())[0]).toMatchObject({ patientName: 'Võ Khải Hoàn', guardianName: 'Nguyễn Thị Mẹ', phone: '0900000214', packName, plannedDate: vnDay(-4), appointmentDate: null });
    expect((await mine('OVERDUE')).map((d) => d.doseNo)).toEqual([1]);
    expect((await mine('UPCOMING')).map((d) => d.doseNo)).toEqual([2]);
    const od = await report<VaccinationPackReport>('packs', { due: 'OVERDUE' });
    expect(od.dueTotal).toBe(od.summary.overdue);
    expect(od.dueItems).toHaveLength(od.dueTotal);
    // Quá 30 ngày tới → chưa cần gọi.
    await privileged.vaccinePackItem.update({ where: { id: pack.items[1]!.id }, data: { plannedDate: new Date(vnDay(31)) } });
    expect((await mine()).map((d) => d.doseNo)).toEqual([1]);

    await privileged.vaccinePack.update({ where: { id: pack.id }, data: { expiresOn: new Date(vnDay(-1)) } });
    expect(await mine()).toEqual([]);
    await privileged.vaccinePack.update({ where: { id: pack.id }, data: { expiresOn: new Date(vnDay(300)), status: 'REFUNDED' } });
    expect(await mine()).toEqual([]);
    expect((await report<VaccinationPackReport>('packs')).summary.packs).toBe(before.summary.packs);
    await privileged.vaccinePack.update({ where: { id: pack.id }, data: { status: 'PAID' } });
  });

  it('chi nhánh: chỉ thấy chi nhánh đang làm; gộp cần company_report.read; mũi có lịch hẹn thuộc nơi đã hẹn', async () => {
    for (const path of ['doses', 'register', 'not-given', 'packs']) {
      const r = await report<{ summary?: { total?: number; notGiven?: number; packs?: number }; total?: number; dueTotal?: number }>(path, {}, otherBranch);
      expect([r.summary?.total, r.summary?.notGiven, r.summary?.packs, r.total, r.dueTotal].filter((v) => v !== undefined && v !== 0)).toEqual([]);
      expect((await get(path, { scope: 'all' }, branchOnlyViewer)).status).toBe(403);
      expect((await get(path, { scope: 'pick', branchIds: randomUUID() })).status).toBe(404);
    }
    const all = await report<VaccinationDoseReport>('doses', { scope: 'all' }, otherBranch);
    expect(all.branchCount).toBe(2);
    expect(all.byBranch.map((b) => [b.branchId, b.total]).sort()).toEqual([[branchA, 2], [branchA2, 0]].sort());

    // Gói bán ở chi nhánh A2, mũi 1 đặt lịch ở chi nhánh A: tiền gói thuộc A2, việc gọi nhắc mũi 1 thuộc A.
    const p = await makePatient('Huỳnh Đăng Khoa', vnDay(-95));
    const pack = await sellPack(p);
    const appt = await privileged.appointment.create({
      data: { tenantId: fixture.tenantA.id, branchId: branchA, bookingCode: `BCT-${randomUUID().slice(0, 8)}`, patientId: p, fullName: 'Huỳnh Đăng Khoa', phone: '0900000283', scheduledAt: new Date(`${vnDay(2)}T00:00:00+07:00`), durationMinutes: 1440, isAllDay: true, source: 'vaccine_pack', status: 'SCHEDULED', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await privileged.vaccinePackItem.updateMany({ where: { packId: pack.id }, data: { plannedDate: new Date(vnDay(2)) } });
    await privileged.vaccinePackItem.update({ where: { id: pack.items[0]!.id }, data: { appointmentId: appt.id } });
    await privileged.vaccinePack.update({ where: { id: pack.id }, data: { branchId: branchA2 } });
    const doses = async (token: string) => (await report<VaccinationPackReport>('packs', {}, token)).dueItems.filter((d) => d.patientId === p).map((d) => [d.doseNo, d.appointmentDate]);
    expect(await doses(admin)).toEqual([[1, vnDay(2)]]);
    expect(await doses(otherBranch)).toEqual([[2, null]]);
    expect((await report<VaccinationPackReport>('packs', {}, otherBranch)).summary).toMatchObject({ packs: 1, amount: 540_000 });
  });

  it('công ty khác: mọi báo cáo rỗng, lọc bằng vắc-xin của công ty A cũng rỗng; danh sách vắc-xin không lẫn', async () => {
    expect((await report<VaccinationDoseReport>('doses', { scope: 'all', vaccineId: hb.id }, tenantB)).summary.total).toBe(0);
    expect((await report<VaccinationRegisterResponse>('register', { scope: 'all', q: batchNo }, tenantB)).total).toBe(0);
    expect((await report<VaccinationNotGivenReport>('not-given', { scope: 'all' }, tenantB)).summary.notGiven).toBe(0);
    expect((await report<VaccinationPackReport>('packs', { scope: 'all' }, tenantB))).toMatchObject({ dueTotal: 0, packs: [] });
    expect((await get('doses', { scope: 'pick', branchIds: branchA }, tenantB)).status).toBe(404);
    const ids = (t: string) => http().get(`${BASE}/vaccines`).set(authed(t));
    expect(ok(await ids(tenantB)).body.data.items.map((v: { id: string }) => v.id)).not.toContain(hb.id);
    expect(ok(await ids(branchOnlyViewer)).body.data.items.map((v: { id: string }) => v.id)).toEqual(expect.arrayContaining([hb.id, flu.id]));
  });

  it('phân quyền: chưa đăng nhập 401; lễ tân, bác sĩ, điều dưỡng 403; vai trò chỉ có quyền báo cáo xem được; ngày sai → 400', async () => {
    for (const path of ['vaccines', 'doses', 'doses/export', 'register', 'register/export', 'not-given', 'not-given/export', 'packs', 'packs/export']) {
      expect((await http().get(`${BASE}/${path}`).query(period())).status, path).toBe(401);
      for (const token of [receptionist, doctor, nurse]) expect((await get(path, {}, token)).status, path).toBe(403);
      expect((await get(path, {}, branchOnlyViewer)).status, path).toBe(200);
    }
    for (const q of [{ from: '2026-02-30', to: '2026-03-01' }, { from: '2026-03-02', to: '2026-03-01' }, { from: '2024-01-01', to: '2026-03-01' }]) {
      expect((await http().get(`${BASE}/doses`).query(q).set(authed(admin))).status).toBe(400);
    }
  });

  it('Excel: đúng sheet, số là SỐ, có điện thoại người nhà, ghi nhật ký không kèm từ khoá tìm', async () => {
    const q = new URLSearchParams(period()).toString();
    const load = async (path: string, extra = '') => {
      const res = await h.download(`${BASE}/${path}/export?${q}${extra}`, admin);
      expect(res.status).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as unknown as ArrayBuffer);
      return wb;
    };
    const cells = (ws: ExcelJS.Worksheet) => ws.getSheetValues().flat();
    const doses = await load('doses');
    expect(doses.worksheets.map((w) => w.name)).toEqual(['Mũi đã tiêm']);
    const row = doses.worksheets[0]!.getSheetValues().find((v) => Array.isArray(v) && v[1] === hb.name) as unknown[];
    expect(row.slice(2, 9)).toEqual([2, 0, 0, 0, 1, 1, 2]);
    const register = await load('register', '&q=truong');
    expect(cells(register.worksheets[0]!)).toEqual(expect.arrayContaining(['Trương Mỹ Ánh', batchNo, '31/01/2099', 'Trong gói']));
    expect(cells(register.worksheets[0]!)).not.toContain('Đỗ Văn Lớn');
    expect((await load('not-given')).worksheets.map((w) => w.name)).toEqual(['Tổng hợp', 'Danh sách không tiêm', 'Phản ứng sau tiêm']);
    const packs = await load('packs');
    expect(packs.worksheets.map((w) => w.name)).toEqual(['Gói bán trong kỳ', 'Mũi cần gọi nhắc']);
    expect(cells(packs.worksheets[1]!)).toEqual(expect.arrayContaining(['0900000214', 'Nguyễn Thị Mẹ']));

    const audits = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'vaccination_report.exported' } });
    expect(new Set(audits.map((a) => (a.afterJson as { report: string }).report))).toEqual(new Set(['doses', 'register', 'not_given', 'packs']));
    expect(JSON.stringify(audits.map((a) => a.afterJson))).not.toContain('truong');
  });

  it('gói Tiêm chủng tắt → 409 MODULE_NOT_ENABLED', async () => {
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, []));
    for (const path of ['vaccines', 'doses', 'register', 'not-given', 'packs', 'packs/export']) {
      const res = await get(path, {}, tenantB);
      expect(res.status, path).toBe(409);
      expect(res.body.error.code).toBe('MODULE_NOT_ENABLED');
    }
  });
});
