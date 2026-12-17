import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type { GetVaccinationOrderResponse, Invoice, VaccinePackDetail } from '@nexamed/shared';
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
 * HTTP e2e — Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a): lưu nháp (mũi trong gói / tiêm lẻ), ký tách khỏi hoàn tất khám (tiền tiêm lẻ vào Thu ngân lúc ký:
 * hoá đơn khám chưa thu → hoá đơn "Tiêm chủng" riêng), phiếu bổ sung, chặn hoàn tất khi nháp còn mũi, huỷ chỉ định (chưa thu / đã thu khoá), huỷ lượt khám nhả mũi,
 * điều kiện tiêm sớm, lý do tiêm lẻ, tạo gói nhanh (cần quyền bán gói), chặn "Đổi sản phẩm" mũi đã chỉ định, phân quyền, cô lập chi nhánh/công ty, công tắc gói tắt.
 */
describe('HTTP e2e — chỉ định tiêm (/api/v1/encounters/:id/vaccination-orders)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let branchA: string;
  let adminToken: string;
  let receptionistToken: string;
  let nurseToken: string;
  let doctorToken: string;
  let doctorId: string;
  let noSellDoctorToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  /** Viêm gan B: 3 mũi (mũi 2 cách mũi 1 ≥ 1 tháng), sản phẩm 280.000 đ. Cúm: 1 mũi, 320.000 đ. */
  let hb: { id: string; drugId: string };
  let flu: { id: string; drugId: string };
  let templateId: string;

  const url = (encounterId: string, suffix = '') => `/api/v1/encounters/${encounterId}/vaccination-orders${suffix}`;
  const get = async (encounterId: string, token = doctorToken): Promise<GetVaccinationOrderResponse> => {
    const res = await http().get(url(encounterId)).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as GetVaccinationOrderResponse;
  };
  const saveDraft = (encounterId: string, body: object, token = doctorToken) => http().put(url(encounterId, '/draft')).set(authed(token)).send(body);
  const sign = (encounterId: string, version: number, token = doctorToken) => http().post(url(encounterId, '/draft/sign')).set(authed(token)).send({ version });
  const draftOf = (d: GetVaccinationOrderResponse) => d.orders.find((o) => o.status === 'DRAFT');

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

  async function makePatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-CDT-${n}`, fullName: `Bé chỉ định tiêm ${n}`, dob: new Date(dob), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  /** Tiếp nhận (thanh toán sau → hoá đơn khám 0 đ... 50.000 đ chưa thu) + bác sĩ bắt đầu khám. */
  async function startEncounter(patientId: string, opts: { payExam?: boolean } = {}): Promise<string> {
    const checkIn = await http()
      .post('/api/v1/reception/direct')
      .set(authed(receptionistToken))
      .send({ patientId, doctorId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám trước tiêm', examTypePrice: 50_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', allowsDeferredPayment: !opts.payExam, checkedInAt: new Date().toISOString() });
    expect(checkIn.status, JSON.stringify(checkIn.body)).toBe(200);
    const encounterId = checkIn.body.data.id as string;
    if (opts.payExam) {
      const paid = await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    }
    const start = await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 });
    expect(start.status, JSON.stringify(start.body)).toBe(200);
    return encounterId;
  }

  async function invoiceOf(encounterId: string, invoiceId?: string): Promise<Invoice> {
    const res = await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionistToken)).query(invoiceId ? { invoiceId } : {});
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as Invoice;
  }

  /** Gói 2 mũi Viêm gan B (mũi 1 hôm nay, mũi 2 sau 1 tháng), đã thu hoặc chờ thu. */
  async function packFor(patientId: string, paid = true, sellerToken = receptionistToken, cashierToken = adminToken): Promise<VaccinePackDetail> {
    const items = [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, drugId: hb.drugId, manualPlannedDate: null }));
    const sold = await http().post('/api/v1/vaccine-packs').set(authed(sellerToken)).send({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items, confirm: true });
    expect(sold.status, JSON.stringify(sold.body)).toBe(200);
    const detail = sold.body.data as VaccinePackDetail;
    if (paid) {
      const inv = await http().get(`/api/v1/billing/pack-invoices/${detail.invoiceId}`).set(authed(cashierToken));
      const res = await http().post(`/api/v1/billing/pack-invoices/${detail.invoiceId}/pay`).set(authed(cashierToken)).send({ method: 'CASH', version: inv.body.data.version });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
    return detail;
  }

  async function completeEncounter(encounterId: string, withDiagnosis = true) {
    if (withDiagnosis) {
      const dx = await http().put(`/api/v1/encounters/${encounterId}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
      expect(dx.status, JSON.stringify(dx.body)).toBe(200);
    }
    const enc = await privileged.encounter.findUniqueOrThrow({ where: { id: encounterId } });
    return http().post(`/api/v1/encounters/${encounterId}/complete`).set(authed(doctorToken)).send({ version: enc.version });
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

    fixture = await createTwoTenantFixture(privileged, 'Chi dinh tiem e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZCD${Date.now() % 100000}`, name: 'Chi nhánh khác (chỉ định tiêm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: { name: string } | { id: string }, label: string, branches: string[]) => {
      const user = await h.createUser(tenantId, role, label, branches);
      return { id: user.id, token: await h.login(tenantId, user.username) };
    };
    adminToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'cdt-admin', [branchA])).token;
    receptionistToken = (await login(fixture.tenantA.id, { name: 'receptionist' }, 'cdt-recep', [branchA])).token;
    nurseToken = (await login(fixture.tenantA.id, { name: 'nurse' }, 'cdt-nurse', [branchA])).token;
    const doctor = await login(fixture.tenantA.id, { name: 'doctor' }, 'cdt-doctor', [branchA]);
    doctorToken = doctor.token;
    doctorId = doctor.id;
    const noSellRole = await h.createRoleWithPermissions(fixture.tenantA.id, `Chỉ định không bán gói ${randomUUID().slice(0, 4)}`, [
      ['clinical_order', 'read'],
      ['clinical_order', 'create'],
    ]);
    noSellDoctorToken = (await login(fixture.tenantA.id, { id: noSellRole }, 'cdt-nosell', [branchA])).token;
    otherBranchToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'cdt-admin-b2', [branchA2])).token;
    tenantBToken = (await login(fixture.tenantB.id, { name: 'clinic_admin' }, 'cdt-admin-tb', [])).token;

    expect((await http().patch('/api/v1/clinic-settings').set(authed(adminToken)).send({ deferredPaymentEnabled: true })).status).toBe(200);

    hb = await createVaccine(
      'Viêm gan B',
      [
        { doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null },
        { doseNo: 2, isBooster: false, minAge: { value: 1, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
        { doseNo: 3, isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
      ],
      280_000,
    );
    flu = await createVaccine('Cúm', [{ doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null }], 320_000);
    const template = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(adminToken))
      .send({
        name: `Gói chỉ định ${randomUUID().slice(0, 6)}`,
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
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('mũi gói: mũi 1 đến hạn tiêm được, mũi 2 chưa đủ khoảng cách (chặn, nêu ngày sớm nhất); cúm gợi ý mũi 1', async () => {
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const encounterId = await startEncounter(patientId);
    const data = await get(encounterId);
    const [d1, d2] = pack.items;
    expect(data.orders).toEqual([]);
    expect(data.packDoses.find((d) => d.packItemId === d1!.id)).toMatchObject({ scheduleTag: 'DUE', eligibleToday: true, eligibleFrom: null });
    const second = data.packDoses.find((d) => d.packItemId === d2!.id)!;
    expect(second).toMatchObject({ scheduleTag: 'EARLY', eligibleToday: false });
    expect(second.eligibleFrom).not.toBeNull();
    expect(data.catalog.find((v) => v.vaccineId === flu.id)).toMatchObject({ suggestedDoseNo: 1, products: [{ drugId: flu.drugId, unitPrice: 320_000 }] });

    const early = await saveDraft(encounterId, { version: null, items: [{ kind: 'PACK', packItemId: d2!.id }] });
    expect(early.status, JSON.stringify(early.body)).toBe(422);
    expect(early.body.error.message).toContain('sớm nhất');
  });

  it('nháp → chặn hoàn tất → ký KHÔNG cần chẩn đoán: tiền tiêm lẻ vào hoá đơn khám chưa thu; phiếu bổ sung; huỷ chỉ định; nháp rỗng tự bỏ khi hoàn tất', async () => {
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const d1 = pack.items[0]!;
    const encounterId = await startEncounter(patientId);

    // Tiêm lẻ Viêm gan B trong khi còn mũi gói đã thu → bắt buộc lý do.
    const noReason = await saveDraft(encounterId, { version: null, items: [{ kind: 'SINGLE', vaccineId: hb.id, drugId: hb.drugId, doseNo: 1 }] });
    expect(noReason.status, JSON.stringify(noReason.body)).toBe(422);

    const saved = await saveDraft(encounterId, { version: null, items: [{ kind: 'PACK', packItemId: d1.id, note: 'Tiêm đùi trái' }, { kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const draft = draftOf(saved.body.data as GetVaccinationOrderResponse)!;
    expect(draft.items.map((i) => [i.kind, i.unitPrice, i.scheduleTag])).toEqual([
      ['PACK', 0, 'DUE'],
      ['SINGLE', 320_000, 'EXTRA'],
    ]);
    expect(draft.orderNo).toMatch(/\S/);

    // Hoàn tất khám bị chặn khi nháp còn mũi.
    const blocked = await completeEncounter(encounterId);
    expect(blocked.status, JSON.stringify(blocked.body)).toBe(409);
    expect(blocked.body.error.code).toBe('VACCINATION_ORDER_DRAFT_PENDING');

    // Phiên bản cũ → 409; đúng phiên bản → ký.
    expect((await sign(encounterId, draft.version + 5)).status).toBe(409);
    const signed = await sign(encounterId, draft.version);
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    const afterSign = signed.body.data as GetVaccinationOrderResponse;
    const order = afterSign.orders.find((o) => o.status === 'SIGNED')!;
    expect(order.signedAt).not.toBeNull();
    const single = order.items.find((i) => i.kind === 'SINGLE')!;
    expect(single).toMatchObject({ unitPrice: 320_000, invoiceStatus: 'UNPAID' });

    const invoice = await invoiceOf(encounterId);
    expect(invoice.invoiceType).toBe('SERVICE');
    expect(invoice.totalAmount).toBe(50_000 + 320_000);
    const line = invoice.lines.find((l) => l.lineSource === 'VACCINATION')!;
    expect(line).toMatchObject({ lineTotal: 320_000, vaccinationOrderNo: order.orderNo });
    expect(afterSign.packDoses.some((d) => d.packItemId === d1.id)).toBe(false);

    // Phiếu bổ sung KHÔNG chỉ định lại vắc-xin đã có mũi trong phiếu đã ký (tránh tiêm trùng trong ngày).
    const dup = await saveDraft(encounterId, { version: null, items: [{ kind: 'SINGLE', vaccineId: hb.id, drugId: hb.drugId, doseNo: 1 }] });
    expect(dup.status, JSON.stringify(dup.body)).toBe(422);
    expect(dup.body.error.message).toContain(order.orderNo);

    // Huỷ chỉ định mũi lẻ chưa thu: gỡ dòng tiền.
    const cancelUrl = (orderId: string, itemId: string) => url(encounterId, `/${orderId}/items/${itemId}/cancel`);
    expect((await http().post(cancelUrl(order.id, single.id)).set(authed(doctorToken)).send({ version: order.version, reason: '  ' })).status).toBe(400);
    const cancelled = await http().post(cancelUrl(order.id, single.id)).set(authed(doctorToken)).send({ version: order.version, reason: 'Phụ huynh đổi ý' });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    expect((await invoiceOf(encounterId)).totalAmount).toBe(50_000);

    // Mũi đã huỷ thì phiếu bổ sung chỉ định lại được → phiếu mới, tiền vào cùng hoá đơn.
    const supplement = await saveDraft(encounterId, { version: null, items: [{ kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 }] });
    expect(supplement.status, JSON.stringify(supplement.body)).toBe(200);
    const supDraft = draftOf(supplement.body.data as GetVaccinationOrderResponse)!;
    expect(supDraft.id).not.toBe(order.id);
    const signed2 = await sign(encounterId, supDraft.version);
    expect(signed2.status, JSON.stringify(signed2.body)).toBe(200);
    expect((signed2.body.data as GetVaccinationOrderResponse).orders.filter((o) => o.status === 'SIGNED')).toHaveLength(2);
    expect((await invoiceOf(encounterId)).totalAmount).toBe(50_000 + 320_000);

    // Huỷ mũi gói: mũi về gói.
    const order1 = (signed2.body.data as GetVaccinationOrderResponse).orders.find((o) => o.id === order.id)!;
    const packItem = order1.items.find((i) => i.kind === 'PACK')!;
    const cancelledPack = await http().post(cancelUrl(order.id, packItem.id)).set(authed(doctorToken)).send({ version: order1.version, reason: 'Bé sốt' });
    expect(cancelledPack.status, JSON.stringify(cancelledPack.body)).toBe(200);
    expect((cancelledPack.body.data as GetVaccinationOrderResponse).packDoses.some((d) => d.packItemId === d1.id)).toBe(true);
    const twice = await http().post(cancelUrl(order.id, packItem.id)).set(authed(doctorToken)).send({ version: order1.version + 1, reason: 'lần hai' });
    expect(twice.status).toBe(409);

    // Nháp rỗng không chặn hoàn tất (tự bỏ).
    expect((await saveDraft(encounterId, { version: null, items: [] })).status).toBe(200);
    const done = await completeEncounter(encounterId);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect((await get(encounterId)).orders.some((o) => o.status === 'DRAFT')).toBe(false);
  });

  it('hoá đơn khám đã thu → mũi lẻ vào hoá đơn "Tiêm chủng" riêng; thu rồi thì khoá huỷ chỉ định', async () => {
    const patientId = await makePatient();
    const encounterId = await startEncounter(patientId, { payExam: true });
    const saved = await saveDraft(encounterId, { version: null, items: [{ kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const signed = await sign(encounterId, draftOf(saved.body.data as GetVaccinationOrderResponse)!.version);
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    const order = (signed.body.data as GetVaccinationOrderResponse).orders[0]!;

    const exam = await invoiceOf(encounterId);
    expect(exam.status).toBe('PAID');
    const vacc = exam.otherInvoices.find((i) => i.invoiceType === 'VACCINATION')!;
    expect(vacc).toMatchObject({ status: 'UNPAID', dueAmount: 320_000 });
    const vaccInvoice = await invoiceOf(encounterId, vacc.invoiceId);
    const paid = await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ invoiceId: vacc.invoiceId, method: 'CASH', version: vaccInvoice.version });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);

    const item = order.items[0]!;
    const locked = await http().post(url(encounterId, `/${order.id}/items/${item.id}/cancel`)).set(authed(doctorToken)).send({ version: order.version, reason: 'đổi ý' });
    expect(locked.status, JSON.stringify(locked.body)).toBe(409);
    expect(locked.body.error.code).toBe('VACCINATION_ORDER_LOCKED');
  });

  it('huỷ lượt khám: bỏ nháp, huỷ mũi đã ký chưa thu, mũi gói trở lại gói', async () => {
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const encounterId = await startEncounter(patientId);
    // Phiếu ký: mũi lẻ Cúm (có dòng tiền chưa thu); nháp bổ sung: mũi gói Viêm gan B.
    const saved = await saveDraft(encounterId, { version: null, items: [{ kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 }] });
    expect((await sign(encounterId, draftOf(saved.body.data as GetVaccinationOrderResponse)!.version)).status).toBe(200);
    const withDraft = await saveDraft(encounterId, { version: null, items: [{ kind: 'PACK', packItemId: pack.items[0]!.id }] });
    expect(withDraft.status, JSON.stringify(withDraft.body)).toBe(200);
    expect((withDraft.body.data as GetVaccinationOrderResponse).packDoses.some((d) => d.packItemId === pack.items[0]!.id)).toBe(true);

    const enc = await privileged.encounter.findUniqueOrThrow({ where: { id: encounterId } });
    const cancelled = await http().post(`/api/v1/encounters/${encounterId}/cancel`).set(authed(adminToken)).send({ version: enc.version, cancelReason: 'Khách về' });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);

    const after = await get(encounterId);
    expect(after.orders.some((o) => o.status === 'DRAFT')).toBe(false);
    expect(after.orders[0]!.items.every((i) => i.status === 'CANCELLED')).toBe(true);
    expect(after.packDoses.some((d) => d.packItemId === pack.items[0]!.id)).toBe(true);
  });

  it('mũi gói đã chỉ định không "Đổi sản phẩm" được', async () => {
    const patientId = await makePatient();
    const pack = await packFor(patientId);
    const encounterId = await startEncounter(patientId);
    const saved = await saveDraft(encounterId, { version: null, items: [{ kind: 'PACK', packItemId: pack.items[0]!.id }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const preview = await http().get(`/api/v1/vaccine-packs/${pack.id}/items/${pack.items[0]!.id}/change-preview`).set(authed(receptionistToken));
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    expect(preview.body.data.blockedReason).toContain('đã được bác sĩ chỉ định tiêm');
  });

  it('tạo gói nhanh: chốt gói chờ thanh toán + mũi hôm nay vào nháp (giữ mũi đang soạn); không có quyền bán gói → 403', async () => {
    const patientId = await makePatient();
    const encounterId = await startEncounter(patientId);
    const items = [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, drugId: hb.drugId, manualPlannedDate: null }));
    const order = { version: null, items: [{ kind: 'SINGLE', vaccineId: flu.id, drugId: flu.drugId, doseNo: 1 }], skipped: [] };
    const denied = await http().post(url(encounterId, '/quick-pack')).set(authed(noSellDoctorToken)).send({ templateId, extraDiscountPercent: 0, items, todayIndexes: [0], order });
    expect(denied.status, JSON.stringify(denied.body)).toBe(403);
    expect(await privileged.vaccinePack.count({ where: { tenantId: fixture.tenantA.id, patientId } })).toBe(0);

    const res = await http().post(url(encounterId, '/quick-pack')).set(authed(doctorToken)).send({ templateId, extraDiscountPercent: 0, items, todayIndexes: [0], order });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const draft = draftOf(res.body.data as GetVaccinationOrderResponse)!;
    expect(draft.items.map((i) => [i.kind, i.vaccineId, i.pack?.status ?? null])).toEqual([
      ['SINGLE', flu.id, null],
      ['PACK', hb.id, 'PENDING_PAYMENT'],
    ]);
    const packs = await privileged.vaccinePack.findMany({ where: { tenantId: fixture.tenantA.id, patientId } });
    expect(packs.map((p) => [p.status, p.branchId])).toEqual([['PENDING_PAYMENT', branchA]]);
  });

  it('phân quyền + cô lập: điều dưỡng xem được nhưng không soạn (403); chi nhánh khác / công ty khác → 404; tắt gói Tiêm chủng → 409', async () => {
    const patientId = await makePatient();
    const encounterId = await startEncounter(patientId);
    expect((await http().get(url(encounterId))).status).toBe(401);
    await get(encounterId, nurseToken);
    expect((await saveDraft(encounterId, { version: null, items: [] }, nurseToken)).status).toBe(403);
    expect((await http().post(url(encounterId, '/quick-pack')).set(authed(nurseToken)).send({})).status).toBe(403);

    expect((await http().get(url(encounterId)).set(authed(otherBranchToken))).status).toBe(404);
    expect((await saveDraft(encounterId, { version: null, items: [] }, otherBranchToken)).status).toBe(404);
    expect((await http().get(url(encounterId)).set(authed(tenantBToken))).status).toBe(404);
    expect((await saveDraft(encounterId, { version: null, items: [] }, tenantBToken)).status).toBe(404);

    // Gói bán ở chi nhánh khác không hiện, không chỉ định được.
    const otherPack = await packFor(patientId, true, otherBranchToken, otherBranchToken);
    expect((await get(encounterId)).packDoses).toEqual([]);
    const foreign = await saveDraft(encounterId, { version: null, items: [{ kind: 'PACK', packItemId: otherPack.items[0]!.id }] });
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(422);

    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, []));
    const off = await http().get(url(randomUUID())).set(authed(tenantBToken));
    expect(off.status, JSON.stringify(off.body)).toBe(409);
  });
});
