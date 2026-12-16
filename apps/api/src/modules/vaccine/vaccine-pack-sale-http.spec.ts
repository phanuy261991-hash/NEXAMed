import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { getVietnamDateString } from '@nexamed/core';
import type { ListVaccinePacksResponse, VaccinePackDetail } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — BÁN gói tiêm (`/api/v1/vaccine-packs`, docs/DECISIONS.md #341 lát 3b mục 5a): nháp khách mới (chưa tạo hồ sơ) → chốt tạo hồ sơ + hoá đơn chờ thu,
 * giá tính lại ở máy chủ (chiết khấu mẫu + hạ thêm trong mức tối đa), sửa gói chờ thu cập nhật hoá đơn, huỷ gói huỷ hoá đơn, gói đã thu không sửa được,
 * hai tab danh sách, cảnh báo trùng vắc-xin, quyền `vaccine_pack.sell`, khoá lạc quan, cô lập chi nhánh + công ty.
 */
describe('HTTP e2e — bán gói tiêm (/api/v1/vaccine-packs)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const PATH = '/api/v1/vaccine-packs';

  let branchA: string;
  let adminToken: string;
  let receptionistToken: string;
  let nurseToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  /** Vắc-xin A: 2 mũi (từ 2 tháng, cách 1 tháng), sản phẩm 400.000 đ. Vắc-xin B: 1 mũi, hai sản phẩm 300.000 / 500.000 đ. */
  let vaccineA: { id: string; drugId: string };
  let vaccineB: { id: string; cheapId: string; dearId: string };
  /** Gói mẫu: A1 + A2 (sản phẩm cố định) + B1 ("Chọn khi bán"), chiết khấu 10%, hạ thêm tối đa 5%. */
  let templateId: string;
  let inactiveTemplateId: string;

  const today = getVietnamDateString();

  async function createDrug(token: string, defaultSellPrice: number): Promise<string> {
    const res = await http()
      .post('/api/v1/drugs')
      .set(authed(token))
      .send({
        code: `VX-${randomUUID().slice(0, 8)}`,
        name: `Vắc-xin bán ${randomUUID().slice(0, 6)}`,
        itemType: 'VACCINE',
        baseUnitCode: 'LIEU',
        manufacturerCode: 'TEST_MANUFACTURER',
        defaultSellPrice,
        registrationNumber: 'QLVX-TEST-0001',
        countryOfOrigin: 'Bỉ',
        ingredients: [],
        units: [],
        isBatchManaged: true,
      });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  async function createVaccine(token: string, doseCount: number, prices: number[]): Promise<{ id: string; drugIds: string[] }> {
    const created = await http().post('/api/v1/vaccines').set(authed(token)).send({ name: `Vắc-xin bán ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const doses = Array.from({ length: doseCount }, (_, i) => ({ doseNo: i + 1, isBooster: false, minAge: { value: 2 + i, unit: 'MONTH' }, minInterval: i === 0 ? null : { value: 1, unit: 'MONTH' } }));
    const scheduled = await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(token)).send({ version: created.body.data.version, doses });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const drugIds: string[] = [];
    for (const price of prices) {
      const drugId = await createDrug(token, price);
      const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(token)).send({ drugId });
      expect(linked.status, JSON.stringify(linked.body)).toBe(200);
      drugIds.push(drugId);
    }
    return { id: created.body.data.id as string, drugIds };
  }

  async function createTemplate(token: string, isActive: boolean): Promise<string> {
    const res = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(token))
      .send({
        name: `Gói bán ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 10,
        fixedPrice: null,
        maxExtraDiscountPercent: 5,
        validityMonths: 12,
        isActive,
        items: [
          { vaccineId: vaccineA.id, doseNo: 1, defaultDrugId: vaccineA.drugId },
          { vaccineId: vaccineA.id, doseNo: 2, defaultDrugId: vaccineA.drugId },
          { vaccineId: vaccineB.id, doseNo: 1, defaultDrugId: null },
        ],
      });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  /** Bé 3 tháng tuổi có hồ sơ. */
  async function makePatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-VS-${n}`, fullName: `Bé bán gói ${n}`, dob: new Date(dob), gender: 'female', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  const fullItems = (bDrugId: string | null = 'cheap') => [
    { vaccineId: vaccineA.id, doseNo: 1, drugId: vaccineA.drugId, manualPlannedDate: null },
    { vaccineId: vaccineA.id, doseNo: 2, drugId: vaccineA.drugId, manualPlannedDate: null },
    { vaccineId: vaccineB.id, doseNo: 1, drugId: bDrugId === 'cheap' ? vaccineB.cheapId : bDrugId, manualPlannedDate: null },
  ];
  const newBuyer = () => ({ kind: 'NEW', fullName: `Bé khách mới ${randomUUID().slice(0, 6)}`, dob: new Date(Date.now() - 80 * 86_400_000).toISOString().slice(0, 10), gender: 'male', guardianName: 'Mẹ bé', phone: '0912345678' });

  const create = (body: object, token = receptionistToken) => http().post(PATH).set(authed(token)).send(body);
  const update = (id: string, body: object, token = receptionistToken) => http().put(`${PATH}/${id}`).set(authed(token)).send(body);
  const getPack = (id: string, token = receptionistToken) => http().get(`${PATH}/${id}`).set(authed(token));

  async function createOk(body: object): Promise<VaccinePackDetail> {
    const res = await create(body);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as VaccinePackDetail;
  }

  async function listTab(tab: 'pending' | 'sold_today', token = receptionistToken, q?: string): Promise<ListVaccinePacksResponse> {
    const res = await http().get(PATH).query({ tab, ...(q ? { q } : {}) }).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as ListVaccinePacksResponse;
  }

  const invoiceOf = (packId: string) =>
    privileged.invoiceLine.findFirst({ where: { tenantId: fixture.tenantA.id, sourceVaccinePackId: packId, deletedAt: null }, include: { invoice: true } }).then((l) => l?.invoice ?? null);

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

    fixture = await createTwoTenantFixture(privileged, 'Ban goi tiem e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZVS${Date.now() % 100000}`, name: 'Chi nhánh khác (bán gói)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: string, label: string, branches: string[]) => h.login(tenantId, (await h.createUser(tenantId, { name: role }, label, branches)).username);
    adminToken = await login(fixture.tenantA.id, 'clinic_admin', 'vs-admin', [branchA]);
    receptionistToken = await login(fixture.tenantA.id, 'receptionist', 'vs-recep', [branchA]);
    nurseToken = await login(fixture.tenantA.id, 'nurse', 'vs-nurse', [branchA]);
    otherBranchToken = await login(fixture.tenantA.id, 'clinic_admin', 'vs-admin-b2', [branchA2]);
    tenantBToken = await login(fixture.tenantB.id, 'clinic_admin', 'vs-admin-tb', []);

    const a = await createVaccine(adminToken, 2, [400_000]);
    vaccineA = { id: a.id, drugId: a.drugIds[0]! };
    const b = await createVaccine(adminToken, 1, [300_000, 500_000]);
    vaccineB = { id: b.id, cheapId: b.drugIds[0]!, dearId: b.drugIds[1]! };
    templateId = await createTemplate(adminToken, true);
    inactiveTemplateId = await createTemplate(adminToken, false);
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('lễ tân (không có quyền danh mục vắc-xin) lấy được gói mẫu (kèm cờ đang dùng) + vắc-xin kèm giá và khoảng cách mũi; điều dưỡng không có quyền bán → 403', async () => {
    const res = await http().get(`${PATH}/catalog`).set(authed(receptionistToken));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const templates = res.body.data.items as { id: string; isActive: boolean }[];
    expect(templates.find((t) => t.id === templateId)?.isActive).toBe(true);
    expect(templates.find((t) => t.id === inactiveTemplateId)?.isActive).toBe(false);
    const a = (res.body.data.vaccines as { id: string; doses: { doseNo: number; minInterval: unknown }[]; products: { unitPrice: number }[] }[]).find((v) => v.id === vaccineA.id)!;
    expect(a.doses[1]!.minInterval).toEqual({ value: 1, unit: 'MONTH' });
    expect(a.products[0]!.unitPrice).toBe(400_000);

    expect((await http().get(`${PATH}/catalog`).set(authed(nurseToken))).status).toBe(403);
    expect((await http().get(PATH).query({ tab: 'pending' }).set(authed(nurseToken))).status).toBe(403);
  });

  it('lưu nháp khách mới: CHƯA tạo hồ sơ, chưa có hoá đơn; giá tính ở máy chủ (theo mẫu −10%), lịch dự kiến tính từ ngày sinh', async () => {
    const patientsBefore = await privileged.patient.count({ where: { tenantId: fixture.tenantA.id } });
    const pack = await createOk({ templateId, buyer: newBuyer(), extraDiscountPercent: 0, items: fullItems(), confirm: false });
    expect(pack).toMatchObject({ status: 'DRAFT', isCustomized: false, subtotalAmount: 1_100_000, basePriceAmount: 990_000, totalAmount: 990_000, invoiceId: null });
    expect(pack.packNo).toBeTruthy();
    expect(pack.buyer).toMatchObject({ patientId: null, guardianName: 'Mẹ bé' });
    expect(pack.autoCancelOn).not.toBeNull();
    expect(pack.items.map((i) => i.plannedDate! >= today)).toEqual([true, true, true]);
    expect(pack.items[1]!.plannedDate! > pack.items[0]!.plannedDate!).toBe(true);
    expect(await privileged.patient.count({ where: { tenantId: fixture.tenantA.id } })).toBe(patientsBefore);
    expect(await invoiceOf(pack.id)).toBeNull();
  });

  it('nháp được để "Chọn khi bán"; chốt thì bắt buộc chọn sản phẩm (400, không ghi gì)', async () => {
    const draft = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId: await makePatient() }, extraDiscountPercent: 0, items: fullItems(null), confirm: false });
    expect(draft.items[2]).toMatchObject({ drugId: null, unitPrice: null });
    const res = await update(draft.id, { templateId, buyer: { kind: 'PATIENT', patientId: draft.buyer.patientId }, extraDiscountPercent: 0, items: fullItems(null), confirm: true, version: draft.version });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('Dòng 3');
    expect((await getPack(draft.id)).body.data.status).toBe('DRAFT');
  });

  it('chốt nháp khách mới → tạo hồ sơ (người giám hộ, SĐT), gói "Chờ thu", hoá đơn chờ thu đúng giá gói ở chi nhánh bán; hiện ở tab "Gói chờ thanh toán"', async () => {
    const buyer = newBuyer();
    const draft = await createOk({ templateId, buyer, extraDiscountPercent: 0, items: fullItems(), confirm: false });
    const res = await update(draft.id, { templateId, buyer, extraDiscountPercent: 5, items: fullItems(), confirm: true, version: draft.version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const pack = res.body.data as VaccinePackDetail;
    expect(pack).toMatchObject({ status: 'PENDING_PAYMENT', basePriceAmount: 990_000, extraDiscountPercent: 5, extraDiscountAmount: 49_500, totalAmount: 940_500 });
    expect(pack.buyer.patientId).not.toBeNull();
    expect(pack.buyer.patientCode).toBeTruthy();
    const patient = await privileged.patient.findUniqueOrThrow({ where: { id: pack.buyer.patientId! } });
    expect(patient).toMatchObject({ fullName: buyer.fullName, relativeFullName: 'Mẹ bé', phone: '0912345678' });

    const invoice = await invoiceOf(pack.id);
    expect(invoice).toMatchObject({ invoiceType: 'VACCINE_PACK', status: 'UNPAID', totalAmount: 940_500n, branchId: branchA, patientId: patient.id });
    expect(pack.invoiceNo).toBe(invoice!.invoiceNo);

    const list = await listTab('pending', receptionistToken, pack.packNo);
    expect(list.items.map((i) => i.id)).toEqual([pack.id]);
    expect(list.items[0]).toMatchObject({ status: 'PENDING_PAYMENT', itemCount: 3, totalAmount: 940_500 });
    const actions = (await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, entityType: 'vaccine_pack', entityId: pack.id } })).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['vaccine_pack.draft_saved', 'vaccine_pack.extra_discount', 'vaccine_pack.confirmed']));
  });

  it('hạ thêm vượt mức tối đa của gói mẫu → 400', async () => {
    const res = await create({ templateId, buyer: { kind: 'PATIENT', patientId: await makePatient() }, extraDiscountPercent: 6, items: fullItems(), confirm: false });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toContain('5%');
  });

  it('bỏ một mũi / đổi sản phẩm cố định → gói riêng, đánh dấu dòng khác mẫu; dòng "Chọn khi bán" chọn sản phẩm KHÔNG tính là khác mẫu', async () => {
    const patientId = await makePatient();
    const same = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems(vaccineB.dearId), confirm: false });
    expect(same.isCustomized).toBe(false);
    expect(same.items.map((i) => i.differsFromTemplate)).toEqual([false, false, false]);

    const custom = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems().slice(0, 2), confirm: false });
    expect(custom).toMatchObject({ isCustomized: true, pricingMode: 'SUM_MINUS_DISCOUNT', subtotalAmount: 800_000, totalAmount: 720_000 });
  });

  it('sửa gói "Chờ thu" → hoá đơn chờ thu cập nhật theo giá mới; phiên bản cũ → 409; gói chờ thu không đổi được người mua', async () => {
    const patientId = await makePatient();
    const pack = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems(), confirm: true });
    expect(pack.status).toBe('PENDING_PAYMENT');
    const res = await update(pack.id, { templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems(vaccineB.dearId), confirm: true, version: pack.version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'PENDING_PAYMENT', totalAmount: 1_170_000 });
    const invoice = await invoiceOf(pack.id);
    expect(invoice).toMatchObject({ status: 'UNPAID', totalAmount: 1_170_000n });

    const stale = await update(pack.id, { templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems(), confirm: true, version: pack.version });
    expect(stale.status).toBe(409);
    const otherBuyer = await update(pack.id, { templateId, buyer: { kind: 'PATIENT', patientId: await makePatient() }, extraDiscountPercent: 0, items: fullItems(), confirm: true, version: res.body.data.version });
    expect(otherBuyer.status).toBe(400);
  });

  it('huỷ gói "Chờ thu" (bắt buộc lý do) → gói "Đã huỷ" + hoá đơn chờ thu huỷ theo; rời tab chờ', async () => {
    const pack = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId: await makePatient() }, extraDiscountPercent: 0, items: fullItems(), confirm: true });
    const noReason = await http().post(`${PATH}/${pack.id}/cancel`).set(authed(receptionistToken)).send({ version: pack.version, reason: '  ' });
    expect(noReason.status).toBe(400);
    const res = await http().post(`${PATH}/${pack.id}/cancel`).set(authed(receptionistToken)).send({ version: pack.version, reason: 'Khách đổi ý' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'CANCELLED', cancelReason: 'Khách đổi ý' });
    expect((await invoiceOf(pack.id))?.status).toBe('CANCELLED');
    expect((await listTab('pending')).items.map((i) => i.id)).not.toContain(pack.id);
  });

  it('thu tiền ở Thu ngân → gói sang tab "Gói đã bán hôm nay"; gói đã thu không sửa/huỷ được ở màn bán (409)', async () => {
    const patientId = await makePatient();
    const pack = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems(), confirm: true });
    const invoice = (await http().get(`/api/v1/billing/pack-invoices/${pack.invoiceId}`).set(authed(adminToken))).body.data as { version: number };
    const paid = await http().post(`/api/v1/billing/pack-invoices/${pack.invoiceId}/pay`).set(authed(adminToken)).send({ method: 'CASH', version: invoice.version });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);

    const sold = await listTab('sold_today');
    expect(sold.items.map((i) => i.id)).toContain(pack.id);
    expect(sold.items.find((i) => i.id === pack.id)).toMatchObject({ status: 'PAID', invoiceNo: pack.invoiceNo });
    expect(sold.counts.soldToday).toBeGreaterThanOrEqual(1);
    expect((await listTab('pending')).items.map((i) => i.id)).not.toContain(pack.id);

    const version = (await getPack(pack.id)).body.data.version as number;
    expect((await update(pack.id, { templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems(), confirm: true, version })).status).toBe(409);
    expect((await http().post(`${PATH}/${pack.id}/cancel`).set(authed(receptionistToken)).send({ version, reason: 'Thử' })).status).toBe(409);
  });

  it('cảnh báo trùng: liệt kê vắc-xin trong gói khác còn hiệu lực của người mua (trừ gói đang sửa)', async () => {
    const patientId = await makePatient();
    const pack = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: fullItems(), confirm: true });
    const res = await http().get(`${PATH}/other-doses`).query({ patientId }).set(authed(receptionistToken));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.items).toEqual(
      expect.arrayContaining([
        { packId: pack.id, packNo: pack.packNo, name: pack.name, vaccineId: vaccineA.id, doseCount: 2 },
        { packId: pack.id, packNo: pack.packNo, name: pack.name, vaccineId: vaccineB.id, doseCount: 1 },
      ]),
    );
    const excluded = await http().get(`${PATH}/other-doses`).query({ patientId, excludePackId: pack.id }).set(authed(receptionistToken));
    expect(excluded.body.data.items).toEqual([]);
    expect(excluded.body.data.latestWeightGram).toBeNull();
  });

  it('gói mẫu đang tạm tắt không bán được; người mua đã gộp/không tồn tại → 400', async () => {
    const off = await create({ templateId: inactiveTemplateId, buyer: { kind: 'PATIENT', patientId: await makePatient() }, extraDiscountPercent: 0, items: fullItems(), confirm: false });
    expect(off.status).toBe(400);
    const ghost = await create({ templateId, buyer: { kind: 'PATIENT', patientId: randomUUID() }, extraDiscountPercent: 0, items: fullItems(), confirm: false });
    expect(ghost.status).toBe(400);
  });

  it('cô lập: chi nhánh khác cùng công ty và công ty khác không thấy / không sửa / không huỷ được gói (404), danh sách không lẫn', async () => {
    const pack = await createOk({ templateId, buyer: { kind: 'PATIENT', patientId: await makePatient() }, extraDiscountPercent: 0, items: fullItems(), confirm: true });
    for (const token of [otherBranchToken, tenantBToken]) {
      expect((await getPack(pack.id, token)).status).toBe(404);
      expect((await http().post(`${PATH}/${pack.id}/cancel`).set(authed(token)).send({ version: pack.version, reason: 'Thử' })).status).toBe(404);
      expect((await update(pack.id, { templateId, buyer: { kind: 'PATIENT', patientId: pack.buyer.patientId }, extraDiscountPercent: 0, items: fullItems(), confirm: true, version: pack.version }, token)).status).not.toBe(200);
    }
    expect((await listTab('pending', otherBranchToken)).items.map((i) => i.id)).not.toContain(pack.id);
    expect((await listTab('pending', tenantBToken)).items).toEqual([]);
    expect((await getPack(pack.id)).body.data.status).toBe('PENDING_PAYMENT');
  });
});
