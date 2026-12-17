import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { addDaysToDateString, CLINIC_CONFIG_READER_PORT, getVietnamDateString, vietnamDayStartUtc } from '@nexamed/core';
import type { ChangeVaccinePackProductResponse, ClinicSettings, Invoice, ListPatientVaccinePacksResponse, PatientVaccinePack, VaccinePackDetail } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { PrismaService } from '../../infrastructure/persistence/prisma.service';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { InvoiceRepository } from '../billing/invoice.repository';
import { VaccinePackRepository } from './vaccine-pack.repository';
import { autoCancelForTenant, vaccinePackHoldBoundary, type VaccinePackAutoCancelDeps } from './vaccine-pack-auto-cancel';

/**
 * HTTP e2e — tự huỷ gói tiêm chưa thu + mục "Tiêm chủng" của Cấu hình phòng khám (docs/DECISIONS.md #341 mục 6): gói nháp / chờ thu và lần đổi sản phẩm chờ thu thêm
 * quá số ngày giữ thì huỷ từ 0 giờ ngày tự huỷ (hoá đơn / phiếu thu thêm huỷ theo, mũi giữ sản phẩm cũ); đổi số ngày áp ngay cho gói đang chờ; cấu hình theo công ty,
 * job xử lý mọi chi nhánh; gói đã thu / phiếu đã thu không đụng.
 */
describe('HTTP e2e — tự huỷ gói tiêm chưa thu (#341 mục 6)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let deps: VaccinePackAutoCancelDeps;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const PATH = '/api/v1/vaccine-packs';
  const PACK_INVOICES = '/api/v1/billing/pack-invoices';
  const SETTINGS = '/api/v1/clinic-settings';

  let adminToken: string;
  let receptionistToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  let vaccine: { id: string; a: string; b: string };
  let templateId: string;
  let templateBId: string;
  let vaccineB: { id: string; a: string };

  /** Hôm nay (giờ Việt Nam) lùi `days` ngày, 10 giờ sáng. */
  const daysAgo = (days: number) => new Date(vietnamDayStartUtc(addDaysToDateString(getVietnamDateString(), -days)!).getTime() + 10 * 3_600_000);

  async function createDrug(token: string, price: number): Promise<string> {
    const drug = await http()
      .post('/api/v1/drugs')
      .set(authed(token))
      .send({
        code: `VX-${randomUUID().slice(0, 8)}`,
        name: `Vắc-xin tự huỷ ${price / 1000}k ${randomUUID().slice(0, 4)}`,
        itemType: 'VACCINE',
        baseUnitCode: 'LIEU',
        manufacturerCode: 'TEST_MANUFACTURER',
        defaultSellPrice: price,
        registrationNumber: 'QLVX-TEST-0006',
        countryOfOrigin: 'Bỉ',
        ingredients: [],
        units: [],
        isBatchManaged: true,
      });
    expect(drug.status, JSON.stringify(drug.body)).toBe(200);
    return drug.body.data.id as string;
  }

  async function createVaccineWithTemplate(token: string, prices: number[]): Promise<{ vaccineId: string; drugs: string[]; templateId: string }> {
    const created = await http().post('/api/v1/vaccines').set(authed(token)).send({ name: `Vắc-xin tự huỷ ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const doses = [{ doseNo: 1, isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: null }];
    expect((await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(token)).send({ version: created.body.data.version, doses })).status).toBe(200);
    const drugs: string[] = [];
    for (const price of prices) {
      const drugId = await createDrug(token, price);
      expect((await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(token)).send({ drugId })).status).toBe(200);
      drugs.push(drugId);
    }
    const template = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(token))
      .send({
        name: `Gói tự huỷ ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 0,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 12,
        isActive: true,
        items: [{ vaccineId: created.body.data.id, doseNo: 1, defaultDrugId: drugs[0] }],
      });
    expect(template.status, JSON.stringify(template.body)).toBe(200);
    return { vaccineId: created.body.data.id as string, drugs, templateId: template.body.data.id as string };
  }

  async function makePatient(tenantId: string): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId, patientCode: `BN-AC-${n}`, fullName: `Bé tự huỷ ${n}`, dob: new Date(dob), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  /** Bán một gói (chốt hoặc chỉ lưu nháp) cho bệnh nhân mới; trả gói + id bệnh nhân. */
  async function sell(opts: { confirm: boolean; token?: string; tenantId?: string; tpl?: string; vx?: { id: string; a: string } }): Promise<VaccinePackDetail & { patientId: string }> {
    const tenantId = opts.tenantId ?? fixture.tenantA.id;
    const vx = opts.vx ?? vaccine;
    const patientId = await makePatient(tenantId);
    const res = await http()
      .post(PATH)
      .set(authed(opts.token ?? receptionistToken))
      .send({ templateId: opts.tpl ?? templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: [{ vaccineId: vx.id, doseNo: 1, drugId: vx.a, manualPlannedDate: null }], confirm: opts.confirm });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { ...(res.body.data as VaccinePackDetail), patientId };
  }

  /** Lùi mốc tính hạn giữ của gói (nháp: lần lưu cuối; chờ thu: lúc chốt). */
  const backdate = async (packId: string, at: Date) => {
    const draft = (await privileged.vaccinePack.findUniqueOrThrow({ where: { id: packId } })).status === 'DRAFT';
    await privileged.vaccinePack.update({ where: { id: packId }, data: draft ? { updatedAt: at } : { confirmedAt: at, updatedAt: at } });
  };
  const packRow = (id: string) => privileged.vaccinePack.findUniqueOrThrow({ where: { id } });
  const invoiceStatus = async (id: string) => (await privileged.invoice.findUniqueOrThrow({ where: { id } })).status;

  const getInvoice = async (invoiceId: string): Promise<Invoice> => {
    const res = await http().get(`${PACK_INVOICES}/${invoiceId}`).set(authed(adminToken));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as Invoice;
  };
  const pay = async (invoiceId: string) => {
    const res = await http().post(`${PACK_INVOICES}/${invoiceId}/pay`).set(authed(adminToken)).send({ method: 'CASH', version: (await getInvoice(invoiceId)).version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  };
  const patientPacks = async (patientId: string): Promise<ListPatientVaccinePacksResponse> => {
    const res = await http().get(`${PATH}/patient/${patientId}`).set(authed(receptionistToken));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as ListPatientVaccinePacksResponse;
  };
  const setSettings = async (body: Partial<ClinicSettings>, token = adminToken) => http().patch(SETTINGS).set(authed(token)).send(body);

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
    deps = {
      prisma: app.get(PrismaService),
      unitOfWork: app.get(UnitOfWorkService),
      packs: app.get(VaccinePackRepository, { strict: false }),
      invoices: app.get(InvoiceRepository, { strict: false }),
      clinicConfig: app.get(CLINIC_CONFIG_READER_PORT, { strict: false }),
    };

    fixture = await createTwoTenantFixture(privileged, 'Tu huy goi tiem e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    const branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZAC${Date.now() % 100000}`, name: 'Chi nhánh khác (tự huỷ)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;
    const login = async (tenantId: string, role: string, label: string, branches: string[]) => h.login(tenantId, (await h.createUser(tenantId, { name: role }, label, branches)).username);
    adminToken = await login(fixture.tenantA.id, 'clinic_admin', 'ac-admin', [branchA]);
    receptionistToken = await login(fixture.tenantA.id, 'receptionist', 'ac-recep', [branchA]);
    otherBranchToken = await login(fixture.tenantA.id, 'clinic_admin', 'ac-admin-b2', [branchA2]);
    tenantBToken = await login(fixture.tenantB.id, 'clinic_admin', 'ac-admin-tb', []);

    const a = await createVaccineWithTemplate(adminToken, [400_000, 540_000]);
    vaccine = { id: a.vaccineId, a: a.drugs[0]!, b: a.drugs[1]! };
    templateId = a.templateId;
    const b = await createVaccineWithTemplate(tenantBToken, [300_000]);
    vaccineB = { id: b.vaccineId, a: b.drugs[0]! };
    templateBId = b.templateId;
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('mốc tự huỷ: chốt ngày D thì từ 0 giờ ngày D + số ngày giữ mới huỷ', () => {
    const confirmedAt = new Date('2026-12-17T03:00:00.000Z'); // 10:00 ngày 17/12 giờ VN
    expect(confirmedAt < vaccinePackHoldBoundary(new Date('2026-12-23T16:59:59.000Z'), 7)).toBe(false); // 23:59:59 ngày 23/12
    expect(confirmedAt < vaccinePackHoldBoundary(new Date('2026-12-23T17:00:00.000Z'), 7)).toBe(true); // 00:00 ngày 24/12
  });

  it('cấu hình Tiêm chủng: mặc định 7 / 7, sửa được 1–30 ngày, lễ tân không sửa được; hồ sơ trả "Sắp đến" + ngày tự huỷ theo số ngày đang cấu hình', async () => {
    const before = (await http().get(SETTINGS).set(authed(adminToken))).body.data as ClinicSettings;
    expect(before).toMatchObject({ vaccinePackHoldDays: 7, vaccineDoseSoonDays: 7 });
    expect((await setSettings({ vaccinePackHoldDays: 0 })).status).toBe(400);
    expect((await setSettings({ vaccineDoseSoonDays: 31 })).status).toBe(400);
    expect((await setSettings({ vaccinePackHoldDays: 3 }, receptionistToken)).status).toBe(403);

    const pack = await sell({ confirm: true });
    const today = getVietnamDateString();
    expect(pack.autoCancelOn).toBe(addDaysToDateString(today, 7));
    const saved = await setSettings({ vaccinePackHoldDays: 3, vaccineDoseSoonDays: 10 });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data).toMatchObject({ vaccinePackHoldDays: 3, vaccineDoseSoonDays: 10 });
    const list = await patientPacks(pack.patientId);
    expect(list.doseSoonDays).toBe(10);
    expect(list.items[0]!.autoCancelOn).toBe(addDaysToDateString(today, 3));
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'clinic_settings.updated' } })).toBeGreaterThan(0);
    // Công ty khác không bị ảnh hưởng.
    expect(((await http().get(SETTINGS).set(authed(tenantBToken))).body.data as ClinicSettings).vaccinePackHoldDays).toBe(7);
    expect((await setSettings({ vaccinePackHoldDays: 7, vaccineDoseSoonDays: 7 })).status).toBe(200);
  });

  it('tự huỷ gói chờ thu + nháp quá hạn (mọi chi nhánh của công ty): hoá đơn huỷ theo, nguồn AUTO, giữ lịch sử; gói chưa tới hạn và gói đã thu không đụng', async () => {
    const pending = await sell({ confirm: true });
    const draft = await sell({ confirm: false });
    const otherBranch = await sell({ confirm: true, token: otherBranchToken });
    const notYet = await sell({ confirm: true });
    const paid = await sell({ confirm: true });
    await pay(paid.invoiceId!);
    for (const p of [pending, draft, otherBranch, paid]) await backdate(p.id, daysAgo(7));
    await backdate(notYet.id, daysAgo(6));

    await autoCancelForTenant(deps, fixture.tenantA.id, new Date());

    for (const p of [pending, draft, otherBranch]) {
      expect(await packRow(p.id)).toMatchObject({ status: 'CANCELLED', cancelSource: 'AUTO', cancelledBy: null, cancelReason: 'Quá 7 ngày chưa thanh toán', deletedAt: null });
    }
    expect(await invoiceStatus(pending.invoiceId!)).toBe('CANCELLED');
    expect(await invoiceStatus(otherBranch.invoiceId!)).toBe('CANCELLED');
    expect((await packRow(notYet.id)).status).toBe('PENDING_PAYMENT');
    expect(await invoiceStatus(notYet.invoiceId!)).toBe('UNPAID');
    expect((await packRow(paid.id)).status).toBe('PAID');
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, entityId: pending.id, action: 'vaccine_pack.auto_cancelled' } })).toBe(1);

    // Chạy lại: không huỷ thêm gì, không ghi nhật ký lặp.
    await autoCancelForTenant(deps, fixture.tenantA.id, new Date());
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, entityId: pending.id, action: 'vaccine_pack.auto_cancelled' } })).toBe(1);

    // Giảm số ngày giữ còn 3 → gói chốt 6 ngày trước tới hạn ngay ở lần chạy kế tiếp.
    expect((await setSettings({ vaccinePackHoldDays: 3 })).status).toBe(200);
    await autoCancelForTenant(deps, fixture.tenantA.id, new Date());
    expect(await packRow(notYet.id)).toMatchObject({ status: 'CANCELLED', cancelReason: 'Quá 3 ngày chưa thanh toán' });
    expect((await setSettings({ vaccinePackHoldDays: 7 })).status).toBe(200);
  });

  it('cấu hình theo công ty: số ngày giữ của công ty A không áp cho công ty B', async () => {
    expect((await setSettings({ vaccinePackHoldDays: 3 })).status).toBe(200);
    const packB = await sell({ confirm: true, token: tenantBToken, tenantId: fixture.tenantB.id, tpl: templateBId, vx: vaccineB });
    await backdate(packB.id, daysAgo(4));
    await autoCancelForTenant(deps, fixture.tenantA.id, new Date());
    await autoCancelForTenant(deps, fixture.tenantB.id, new Date());
    expect((await packRow(packB.id)).status).toBe('PENDING_PAYMENT');
    expect((await setSettings({ vaccinePackHoldDays: 7 })).status).toBe(200);
  });

  it('lần đổi sản phẩm chờ thu thêm quá hạn: phiếu thu thêm huỷ, mũi giữ sản phẩm cũ; phiếu đã thu không đụng', async () => {
    const sold = await sell({ confirm: true });
    await pay(sold.invoiceId!);
    const pack = (await patientPacks(sold.patientId)).items[0]!;
    const changed = await http()
      .post(`${PATH}/${pack.id}/items/${pack.items[0]!.id}/change`)
      .set(authed(receptionistToken))
      .send({ version: pack.version, toDrugId: vaccine.b, includeLater: true, reason: 'Đổi hãng' });
    expect(changed.status, JSON.stringify(changed.body)).toBe(200);
    const { pack: pending, invoiceId } = changed.body.data as ChangeVaccinePackProductResponse;
    expect(pending.items[0]!.pendingChange?.autoCancelOn).toBe(addDaysToDateString(getVietnamDateString(), 7));

    await privileged.vaccinePackChange.updateMany({ where: { packId: pack.id }, data: { createdAt: daysAgo(7) } });
    await autoCancelForTenant(deps, fixture.tenantA.id, new Date());

    expect(await invoiceStatus(invoiceId!)).toBe('CANCELLED');
    expect((await privileged.vaccinePackChange.findMany({ where: { packId: pack.id } })).map((c) => [c.status, c.cancelSource, c.cancelledBy])).toEqual([['CANCELLED', 'AUTO', null]]);
    const after: PatientVaccinePack = (await patientPacks(sold.patientId)).items[0]!;
    expect(after.items.map((i) => [i.drugId, i.pendingChange])).toEqual([[vaccine.a, null]]);
    expect(after.version).toBe(pending.version + 1);
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, entityId: pack.id, action: 'vaccine_pack.product_change_auto_cancelled' } })).toBe(1);

    // Đổi lại rồi thu phiếu thu thêm: quá hạn vẫn không bị huỷ.
    const again = await http()
      .post(`${PATH}/${pack.id}/items/${pack.items[0]!.id}/change`)
      .set(authed(receptionistToken))
      .send({ version: after.version, toDrugId: vaccine.b, includeLater: true, reason: 'Đổi lại' });
    expect(again.status, JSON.stringify(again.body)).toBe(200);
    const againInvoice = (again.body.data as ChangeVaccinePackProductResponse).invoiceId!;
    await pay(againInvoice);
    await privileged.vaccinePackChange.updateMany({ where: { packId: pack.id }, data: { createdAt: daysAgo(30) } });
    await autoCancelForTenant(deps, fixture.tenantA.id, new Date());
    expect(await invoiceStatus(againInvoice)).toBe('PAID');
    expect((await patientPacks(sold.patientId)).items[0]!.items[0]!.drugId).toBe(vaccine.b);
  });
});
