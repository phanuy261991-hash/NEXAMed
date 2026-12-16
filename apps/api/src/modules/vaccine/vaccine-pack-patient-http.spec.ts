import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { addDaysToDateString, addVaccineInterval, getVietnamDateString } from '@nexamed/core';
import type { ListPatientVaccinePacksResponse, PatientVaccinePack, RescheduleVaccinePackDosePreview, VaccinePackDetail } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — "Gói tiêm đã mua" ở hồ sơ bệnh nhân + "Đổi ngày" một mũi (docs/DECISIONS.md #341 lát 3b mục 5b, mockup I):
 * quyền `vaccine_pack.read` (điều dưỡng xem được, không đổi ngày), gói mọi chi nhánh nhưng che tiền chi nhánh không được gán, nháp/đã huỷ không hiện,
 * đổi ngày chặn ngày sớm hơn luật lịch + mũi sau tự lùi + bắt buộc lý do + khoá lạc quan + nhật ký, cô lập chi nhánh/công ty.
 */
describe('HTTP e2e — gói tiêm đã mua (/api/v1/vaccine-packs/patient, reschedule)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const PATH = '/api/v1/vaccine-packs';

  let adminToken: string;
  let receptionistToken: string;
  let nurseToken: string;
  let labToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  /** Vắc-xin 2 mũi: mũi 1 từ 2 tháng, mũi 2 từ 3 tháng và cách mũi 1 ≥ 1 tháng; sản phẩm 400.000 đ. */
  let vaccine: { id: string; drugId: string };
  let templateId: string;

  const today = getVietnamDateString();
  const plusDays = (date: string, days: number): string => addDaysToDateString(date, days)!;

  async function createVaccine(): Promise<{ id: string; drugId: string }> {
    const created = await http().post('/api/v1/vaccines').set(authed(adminToken)).send({ name: `Vắc-xin gói đã mua ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const doses = [
      { doseNo: 1, isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: null },
      { doseNo: 2, isBooster: false, minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
    ];
    const scheduled = await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(adminToken)).send({ version: created.body.data.version, doses });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const drug = await http()
      .post('/api/v1/drugs')
      .set(authed(adminToken))
      .send({
        code: `VX-${randomUUID().slice(0, 8)}`,
        name: `Vắc-xin gói đã mua ${randomUUID().slice(0, 6)}`,
        itemType: 'VACCINE',
        baseUnitCode: 'LIEU',
        manufacturerCode: 'TEST_MANUFACTURER',
        defaultSellPrice: 400_000,
        registrationNumber: 'QLVX-TEST-0002',
        countryOfOrigin: 'Bỉ',
        ingredients: [],
        units: [],
        isBatchManaged: true,
      });
    expect(drug.status, JSON.stringify(drug.body)).toBe(200);
    const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(adminToken)).send({ drugId: drug.body.data.id });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    return { id: created.body.data.id as string, drugId: drug.body.data.id as string };
  }

  /** Bé ~95 ngày tuổi (đủ tuổi mũi 1, chưa đủ 3 tháng cho mũi 2 nếu mũi 1 là hôm nay). */
  async function makePatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-VP-${n}`, fullName: `Bé gói đã mua ${n}`, dob: new Date(dob), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return patient.id;
  }

  const items = () => [
    { vaccineId: vaccine.id, doseNo: 1, drugId: vaccine.drugId, manualPlannedDate: null },
    { vaccineId: vaccine.id, doseNo: 2, drugId: vaccine.drugId, manualPlannedDate: null },
  ];

  async function sell(patientId: string, confirm: boolean): Promise<VaccinePackDetail> {
    const res = await http().post(PATH).set(authed(receptionistToken)).send({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: items(), confirm });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as VaccinePackDetail;
  }

  async function pay(pack: VaccinePackDetail): Promise<void> {
    const invoice = (await http().get(`/api/v1/billing/pack-invoices/${pack.invoiceId}`).set(authed(adminToken))).body.data as { version: number };
    const paid = await http().post(`/api/v1/billing/pack-invoices/${pack.invoiceId}/pay`).set(authed(adminToken)).send({ method: 'CASH', version: invoice.version });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
  }

  async function listOf(patientId: string, token: string): Promise<ListPatientVaccinePacksResponse> {
    const res = await http().get(`${PATH}/patient/${patientId}`).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as ListPatientVaccinePacksResponse;
  }

  async function paidPack(): Promise<{ patientId: string; pack: PatientVaccinePack }> {
    const patientId = await makePatient();
    await pay(await sell(patientId, true));
    const pack = (await listOf(patientId, receptionistToken)).items[0]!;
    expect(pack.status).toBe('PAID');
    return { patientId, pack };
  }

  const preview = (packId: string, itemId: string, plannedDate: string, token = receptionistToken) =>
    http().get(`${PATH}/${packId}/items/${itemId}/reschedule-preview`).query({ plannedDate }).set(authed(token));
  const reschedule = (packId: string, itemId: string, body: object, token = receptionistToken) => http().post(`${PATH}/${packId}/items/${itemId}/reschedule`).set(authed(token)).send(body);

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

    fixture = await createTwoTenantFixture(privileged, 'Goi tiem da mua e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    const branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZVP${Date.now() % 100000}`, name: 'Chi nhánh khác (gói đã mua)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: string, label: string, branches: string[]) => h.login(tenantId, (await h.createUser(tenantId, { name: role }, label, branches)).username);
    adminToken = await login(fixture.tenantA.id, 'clinic_admin', 'vp-admin', [branchA]);
    receptionistToken = await login(fixture.tenantA.id, 'receptionist', 'vp-recep', [branchA]);
    nurseToken = await login(fixture.tenantA.id, 'nurse', 'vp-nurse', [branchA]);
    labToken = await login(fixture.tenantA.id, 'lab_technician', 'vp-lab', [branchA]);
    otherBranchToken = await login(fixture.tenantA.id, 'clinic_admin', 'vp-admin-b2', [branchA2]);
    tenantBToken = await login(fixture.tenantB.id, 'clinic_admin', 'vp-admin-tb', []);

    vaccine = await createVaccine();
    const template = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(adminToken))
      .send({
        name: `Gói đã mua ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 10,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 12,
        isActive: true,
        items: [
          { vaccineId: vaccine.id, doseNo: 1, defaultDrugId: vaccine.drugId },
          { vaccineId: vaccine.id, doseNo: 2, defaultDrugId: vaccine.drugId },
        ],
      });
    expect(template.status, JSON.stringify(template.body)).toBe(200);
    templateId = template.body.data.id as string;
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('điều dưỡng (chỉ quyền xem) thấy gói chờ thu + đã thu, KHÔNG thấy nháp / gói đã huỷ; kỹ thuật viên xét nghiệm → 403', async () => {
    const patientId = await makePatient();
    const draft = await sell(patientId, false);
    const cancelled = await sell(patientId, true);
    expect((await http().post(`${PATH}/${cancelled.id}/cancel`).set(authed(receptionistToken)).send({ version: cancelled.version, reason: 'Khách đổi ý' })).status).toBe(200);
    const pending = await sell(patientId, true);
    const paid = await sell(patientId, true);
    await pay(paid);

    const list = await listOf(patientId, nurseToken);
    expect(list.items.map((p) => p.id).sort()).toEqual([pending.id, paid.id].sort());
    expect(list.items.map((p) => p.id)).not.toContain(draft.id);
    const paidPackRow = list.items.find((p) => p.id === paid.id)!;
    expect(paidPackRow).toMatchObject({ status: 'PAID', amountHidden: false, totalAmount: 720_000, invoiceNo: paid.invoiceNo });
    expect(paidPackRow.expiresOn).not.toBeNull();
    expect(paidPackRow.items.map((i) => i.plannedDate! >= today)).toEqual([true, true]);
    expect(list.multiBranch).toBe(true);

    expect((await http().get(`${PATH}/patient/${patientId}`).set(authed(labToken))).status).toBe(403);
    // Điều dưỡng không có quyền bán → không đổi ngày được.
    expect((await preview(paid.id, paidPackRow.items[0]!.id, today, nurseToken)).status).toBe(403);
  });

  it('chi nhánh khác cùng công ty THẤY gói (đi theo người bệnh) nhưng tiền bị che; công ty khác không thấy gì', async () => {
    const { patientId, pack } = await paidPack();
    const other = await listOf(patientId, otherBranchToken);
    const row = other.items.find((p) => p.id === pack.id)!;
    expect(row).toMatchObject({ amountHidden: true, totalAmount: 0, subtotalAmount: 0, invoiceId: null, invoiceNo: null, status: 'PAID' });
    expect(row.items.every((i) => i.unitPrice === null && (i.product === null || i.product.unitPrice === null))).toBe(true);
    expect(row.items.map((i) => i.plannedDate)).toEqual(pack.items.map((i) => i.plannedDate));

    expect((await listOf(patientId, tenantBToken)).items).toEqual([]);
  });

  it('đổi ngày mũi 1 muộn hơn → mũi 2 vi phạm khoảng cách 1 tháng tự lùi; bắt buộc lý do; ghi nhật ký kèm lý do; phiên bản cũ → 409', async () => {
    const { pack } = await paidPack();
    const [d1, d2] = pack.items;
    const newDate = plusDays(d1!.plannedDate!, 20);
    const shifted = addVaccineInterval(newDate, { value: 1, unit: 'MONTH' });
    expect(shifted > d2!.plannedDate!).toBe(true);

    const p = await preview(pack.id, d1!.id, newDate);
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    expect(p.body.data as RescheduleVaccinePackDosePreview).toEqual({
      blockedReason: null,
      changes: [
        expect.objectContaining({ itemId: d1!.id, doseNo: 1, doseCount: 2, from: d1!.plannedDate, to: newDate }),
        expect.objectContaining({ itemId: d2!.id, doseNo: 2, from: d2!.plannedDate, to: shifted }),
      ],
    });

    expect((await reschedule(pack.id, d1!.id, { plannedDate: newDate, reason: '   ', version: pack.version })).status).toBe(400);
    const res = await reschedule(pack.id, d1!.id, { plannedDate: newDate, reason: 'Bé sốt, hẹn lại', version: pack.version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const after = res.body.data as PatientVaccinePack;
    expect(after.items.map((i) => [i.plannedDate, i.plannedDateIsManual])).toEqual([
      [newDate, true],
      [shifted, false],
    ]);
    expect(after.version).toBe(pack.version + 1);

    const log = await privileged.auditLog.findFirst({ where: { tenantId: fixture.tenantA.id, entityId: pack.id, action: 'vaccine_pack.dose_rescheduled' } });
    expect(log?.afterJson).toMatchObject({ reason: 'Bé sốt, hẹn lại' });

    const stale = await reschedule(pack.id, d1!.id, { plannedDate: plusDays(newDate, 1), reason: 'Lần 2', version: pack.version });
    expect(stale.status).toBe(409);
  });

  it('ngày sớm hơn khoảng cách với mũi trước / trước hôm nay / sau hạn dùng → chặn (xem trước báo lý do, lưu → 400, không ghi)', async () => {
    const { pack } = await paidPack();
    const [d1, d2] = pack.items;
    const tooEarly = await preview(pack.id, d2!.id, plusDays(d1!.plannedDate!, 7));
    expect(tooEarly.body.data.blockedReason).toContain('sớm nhất ngày');
    expect(tooEarly.body.data.changes).toEqual([]);
    expect((await preview(pack.id, d1!.id, plusDays(today, -1))).body.data.blockedReason).toContain('sớm nhất ngày');
    const late = await preview(pack.id, d2!.id, plusDays(pack.expiresOn!, 1));
    expect(late.body.data.blockedReason).toContain('sau hạn dùng gói');

    const res = await reschedule(pack.id, d2!.id, { plannedDate: plusDays(d1!.plannedDate!, 7), reason: 'Thử', version: pack.version });
    expect(res.status).toBe(400);
    const unchanged = (await listOf((await privileged.vaccinePack.findUniqueOrThrow({ where: { id: pack.id } })).patientId!, receptionistToken)).items[0]!;
    expect(unchanged.items.map((i) => i.plannedDate)).toEqual(pack.items.map((i) => i.plannedDate));
  });

  it('gói chưa thu tiền không đổi ngày được (409); chi nhánh khác / công ty khác → 404', async () => {
    const patientId = await makePatient();
    const pending = await sell(patientId, true);
    expect((await reschedule(pending.id, pending.items[0]!.id, { plannedDate: today, reason: 'Thử', version: pending.version })).status).toBe(409);

    const { pack } = await paidPack();
    const d1 = pack.items[0]!;
    for (const token of [otherBranchToken, tenantBToken]) {
      expect((await preview(pack.id, d1.id, plusDays(d1.plannedDate!, 3), token)).status).toBe(404);
      expect((await reschedule(pack.id, d1.id, { plannedDate: plusDays(d1.plannedDate!, 3), reason: 'Thử', version: pack.version }, token)).status).toBe(404);
    }
    expect((await reschedule(pack.id, randomUUID(), { plannedDate: today, reason: 'Thử', version: pack.version })).status).toBe(404);
  });
});
