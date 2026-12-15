import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { addDaysToDateString, getVietnamDateString, vaccinePackExpiresOn } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { InvoiceRepository } from './invoice.repository';

/**
 * HTTP e2e — hoá đơn "Gói tiêm" (`/api/v1/billing/pack-invoices/:invoiceId`, docs/DECISIONS.md #341 lát 3b mục 2). Gói đã chốt dựng bằng Prisma đặc quyền (màn bán gói
 * làm ở mục 5), hoá đơn tạo bằng đúng `InvoiceRepository.createVaccinePackInvoice`. Trọng tâm: thu tiền mặt/ví kích hoạt gói (hạn dùng, ngày dự kiến từng mũi tính từ
 * ngày thu), huỷ thu đưa gói về "Chờ thanh toán", hoàn tiền, gói sai trạng thái lùi cả giao dịch, quy tắc ngày ở danh sách Thu ngân, cô lập chi nhánh + công ty.
 */
describe('HTTP e2e — hoá đơn Gói tiêm (/api/v1/billing/pack-invoices)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let branchA: string;
  let branchA2: string;
  let receptionistToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  let vaccineId: string;
  let drugId: string;
  let templateId: string;

  const today = getVietnamDateString();
  const actor = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };

  interface PackInvoice {
    id: string;
    version: number;
    status: string;
    invoiceType: string;
    encounterId: string | null;
    dueAmount: number;
    patientId: string;
    vaccinePack: { id: string; packNo: string; name: string } | null;
    lines: { lineSource: string; netAmount: number }[];
  }

  /** Gói "Chờ thanh toán" 2 mũi (VGB mũi 1 + 2, tổng 560.000) + hoá đơn gói chưa thu ở chi nhánh `branchId`. */
  async function makePack(branchId = branchA): Promise<{ packId: string; packNo: string; invoiceId: string; patientId: string }> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-PI-${n}`, fullName: `Bé gói ${n}`, dob: new Date('2026-03-30'), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...actor },
    });
    const packNo = `GT-E${randomUUID().slice(0, 8)}`;
    const pack = await privileged.vaccinePack.create({
      data: {
        tenantId: fixture.tenantA.id,
        branchId,
        packNo,
        status: 'PENDING_PAYMENT',
        patientId: patient.id,
        templateId,
        name: 'Gói viêm gan B',
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 0,
        maxExtraDiscountPercent: 0,
        subtotalAmount: 560_000n,
        basePriceAmount: 560_000n,
        totalAmount: 560_000n,
        validityMonths: 12,
        confirmedAt: new Date(),
        confirmedBy: SYSTEM_TEST_ACTOR,
        ...actor,
      },
    });
    for (const doseNo of [1, 2]) {
      await privileged.vaccinePackItem.create({
        data: { tenantId: fixture.tenantA.id, packId: pack.id, vaccineId, doseNo, drugId, unitPrice: 280_000n, fromTemplate: false, plannedDate: new Date('2026-01-01'), sortOrder: doseNo, ...actor },
      });
    }
    const repository = app.get(InvoiceRepository);
    const invoice = await privileged.$transaction((tx) =>
      repository.createVaccinePackInvoice(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, { id: pack.id, branchId, patientId: patient.id, packNo, name: pack.name, totalAmount: pack.totalAmount }),
    );
    return { packId: pack.id, packNo, invoiceId: invoice.id, patientId: patient.id };
  }

  const getInvoice = (invoiceId: string, token = receptionistToken) => http().get(`/api/v1/billing/pack-invoices/${invoiceId}`).set(authed(token));
  const post = (invoiceId: string, action: string, body: object, token = receptionistToken) => http().post(`/api/v1/billing/pack-invoices/${invoiceId}/${action}`).set(authed(token)).send(body);

  async function current(invoiceId: string): Promise<PackInvoice> {
    const res = await getInvoice(invoiceId);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as PackInvoice;
  }

  const packRow = (packId: string) => privileged.vaccinePack.findUniqueOrThrow({ where: { id: packId }, include: { items: { orderBy: { doseNo: 'asc' } } } });
  const dateOnly = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

  async function listIds(date: string, tab: 'UNPAID' | 'PAID' | 'ALL' = 'ALL', token = receptionistToken): Promise<string[]> {
    const res = await http().get('/api/v1/billing/invoices').query({ date, tab }).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body.data.items as { invoiceId: string }[]).map((i) => i.invoiceId);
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

    fixture = await createTwoTenantFixture(privileged, 'Pack invoice e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZPI${Date.now() % 100000}`, name: 'Chi nhánh khác (gói tiêm)', ...actor } })).id;

    const receptionist = await h.createUser(fixture.tenantA.id, { name: 'clinic_admin' }, 'pi-admin', [branchA]);
    const otherBranch = await h.createUser(fixture.tenantA.id, { name: 'clinic_admin' }, 'pi-admin-b2', [branchA2]);
    const tenantB = await h.createUser(fixture.tenantB.id, { name: 'clinic_admin' }, 'pi-admin-tb');
    receptionistToken = await h.login(fixture.tenantA.id, receptionist.username);
    otherBranchToken = await h.login(fixture.tenantA.id, otherBranch.username);
    tenantBToken = await h.login(fixture.tenantB.id, tenantB.username);

    const vaccine = await privileged.vaccine.create({ data: { tenantId: fixture.tenantA.id, name: `Viêm gan B e2e ${randomUUID().slice(0, 6)}`, source: 'CUSTOM', ...actor } });
    vaccineId = vaccine.id;
    await privileged.vaccineDose.create({ data: { tenantId: fixture.tenantA.id, vaccineId, doseNo: 1, minAgeValue: 0, minAgeUnit: 'DAY', ...actor } });
    await privileged.vaccineDose.create({ data: { tenantId: fixture.tenantA.id, vaccineId, doseNo: 2, minAgeValue: 1, minAgeUnit: 'MONTH', minIntervalValue: 1, minIntervalUnit: 'MONTH', ...actor } });
    drugId = (await privileged.drug.create({ data: { tenantId: fixture.tenantA.id, code: `VX-${randomUUID().slice(0, 8)}`, name: 'Engerix-B e2e', itemType: 'VACCINE', isBatchManaged: true, ...actor } })).id;
    templateId = (await privileged.vaccinePackTemplate.create({ data: { tenantId: fixture.tenantA.id, name: `Gói VGB e2e ${randomUUID().slice(0, 6)}`, fromAgeValue: 0, fromAgeUnit: 'MONTH', ...actor } })).id;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('xem hoá đơn gói: không lượt khám, một dòng "Gói tiêm" đúng giá gói', async () => {
    const p = await makePack();
    const invoice = await current(p.invoiceId);
    expect(invoice).toMatchObject({ invoiceType: 'VACCINE_PACK', status: 'UNPAID', encounterId: null, dueAmount: 560_000, patientId: p.patientId, vaccinePack: { id: p.packId, packNo: p.packNo } });
    expect(invoice.lines).toEqual([expect.objectContaining({ lineSource: 'VACCINE_PACK', netAmount: 560_000 })]);
  });

  it('thu tiền mặt → gói "Đã thanh toán", hạn dùng = ngày thu + 12 tháng, mũi 1 dự kiến hôm nay, mũi 2 sau đó; ghi nhật ký', async () => {
    const p = await makePack();
    const res = await post(p.invoiceId, 'pay', { method: 'CASH', version: (await current(p.invoiceId)).version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.status).toBe('PAID');

    const pack = await packRow(p.packId);
    expect(pack.status).toBe('PAID');
    expect(pack.paidAt).not.toBeNull();
    expect(dateOnly(pack.expiresOn)).toBe(vaccinePackExpiresOn(today, 12));
    expect(dateOnly(pack.items[0]!.plannedDate)).toBe(today);
    expect(dateOnly(pack.items[1]!.plannedDate)! > today).toBe(true);
    const audit = await privileged.auditLog.findFirst({ where: { tenantId: fixture.tenantA.id, entityType: 'vaccine_pack', entityId: p.packId, action: 'vaccine_pack.paid' } });
    expect(audit).not.toBeNull();
  });

  it('huỷ thu (bấm nhầm) → gói về "Chờ thanh toán", bỏ ngày thu + hạn dùng; thu lại được', async () => {
    const p = await makePack();
    await post(p.invoiceId, 'pay', { method: 'CASH', version: (await current(p.invoiceId)).version });
    const revert = await post(p.invoiceId, 'revert-payment', { reason: 'Bấm nhầm', version: (await current(p.invoiceId)).version });
    expect(revert.status, JSON.stringify(revert.body)).toBe(200);
    expect(revert.body.data.status).toBe('UNPAID');
    expect(await packRow(p.packId)).toMatchObject({ status: 'PENDING_PAYMENT', paidAt: null, expiresOn: null });

    const again = await post(p.invoiceId, 'pay', { method: 'CASH', version: (await current(p.invoiceId)).version });
    expect(again.status).toBe(200);
    expect((await packRow(p.packId)).status).toBe('PAID');
  });

  it('thu bằng ví → trừ ví; hoàn tiền → trả lại ví, hoá đơn + gói "Đã hoàn tiền"', async () => {
    const p = await makePack();
    const topUp = await http().post('/api/v1/wallet/topup').set(authed(receptionistToken)).send({ patientId: p.patientId, amount: 600_000, paymentMethodCode: 'CASH' });
    expect(topUp.status, JSON.stringify(topUp.body)).toBe(200);
    const balance = async () => (await http().get('/api/v1/wallet').query({ patientId: p.patientId }).set(authed(receptionistToken))).body.data.balance as number;

    const pay = await post(p.invoiceId, 'pay-with-wallet', { version: (await current(p.invoiceId)).version });
    expect(pay.status, JSON.stringify(pay.body)).toBe(200);
    expect(await balance()).toBe(40_000);
    expect((await packRow(p.packId)).status).toBe('PAID');

    const refund = await post(p.invoiceId, 'refund', { reason: 'Khách đổi ý', version: (await current(p.invoiceId)).version });
    expect(refund.status, JSON.stringify(refund.body)).toBe(200);
    expect(refund.body.data.status).toBe('REFUNDED');
    expect(await balance()).toBe(600_000);
    expect((await packRow(p.packId)).status).toBe('REFUNDED');
  });

  it('hoàn tiền khi chưa thu → từ chối, không đổi gì', async () => {
    const p = await makePack();
    const res = await post(p.invoiceId, 'refund', { reason: 'Thử', version: (await current(p.invoiceId)).version });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect((await current(p.invoiceId)).status).toBe('UNPAID');
    expect((await packRow(p.packId)).status).toBe('PENDING_PAYMENT');
  });

  it('gói không còn "Chờ thanh toán" → thu bị từ chối (409 VACCINE_PACK_STATE), hoá đơn vẫn chưa thu', async () => {
    const p = await makePack();
    await privileged.vaccinePack.update({ where: { id: p.packId }, data: { status: 'CANCELLED', cancelledAt: new Date(), cancelSource: 'AUTO', cancelReason: 'Quá hạn thanh toán' } });
    const res = await post(p.invoiceId, 'pay', { method: 'CASH', version: (await current(p.invoiceId)).version });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('VACCINE_PACK_STATE');
    expect((await current(p.invoiceId)).status).toBe('UNPAID');
    expect(await privileged.payment.count({ where: { invoiceId: p.invoiceId, deletedAt: null } })).toBe(0);
  });

  it('không có đường chiết khấu / hoàn từng dòng cho hoá đơn gói; id hoá đơn lượt khám hoặc id sai định dạng → 404', async () => {
    const p = await makePack();
    expect((await post(p.invoiceId, 'discount', { mode: 'NONE', version: 1 })).status).toBe(404);
    expect((await post(p.invoiceId, 'refund-items', { lines: [], reason: 'x', version: 1 })).status).toBe(404);
    expect((await getInvoice('khong-phai-uuid')).status).toBe(404);
    expect((await getInvoice(randomUUID())).status).toBe(404);
  });

  it('danh sách Thu ngân: gói chưa thu hiện mọi ngày từ ngày chốt; đã thu hiện theo ngày thu', async () => {
    const p = await makePack();
    const threeDaysAgo = new Date(Date.now() - 3 * 24 * 60 * 60_000);
    await privileged.invoice.update({ where: { id: p.invoiceId }, data: { createdAt: threeDaysAgo } });

    expect(await listIds(today, 'UNPAID')).toContain(p.invoiceId);
    expect(await listIds(addDaysToDateString(today, -2)!, 'UNPAID')).toContain(p.invoiceId);
    expect(await listIds(addDaysToDateString(today, -4)!)).not.toContain(p.invoiceId);

    await post(p.invoiceId, 'pay', { method: 'CASH', version: (await current(p.invoiceId)).version });
    expect(await listIds(today, 'PAID')).toContain(p.invoiceId);
    expect(await listIds(addDaysToDateString(today, -2)!)).not.toContain(p.invoiceId);

    const item = (await http().get('/api/v1/billing/invoices').query({ date: today, q: p.packNo }).set(authed(receptionistToken))).body.data.items[0];
    expect(item).toMatchObject({ invoiceId: p.invoiceId, invoiceType: 'VACCINE_PACK', encounterId: null, vaccinePackNo: p.packNo });
  });

  it('cô lập: chi nhánh khác cùng công ty và công ty B → 404 khi xem/thu, không thấy trong danh sách', async () => {
    const p = await makePack();
    for (const token of [otherBranchToken, tenantBToken]) {
      expect((await getInvoice(p.invoiceId, token)).status).toBe(404);
      expect((await post(p.invoiceId, 'pay', { method: 'CASH', version: 1 }, token)).status).toBe(404);
      expect(await listIds(today, 'ALL', token)).not.toContain(p.invoiceId);
    }
    expect((await current(p.invoiceId)).status).toBe('UNPAID');

    // Gói bán ở chi nhánh 2 → người chi nhánh 2 thấy, chi nhánh 1 không.
    const p2 = await makePack(branchA2);
    expect((await getInvoice(p2.invoiceId, otherBranchToken)).status).toBe(200);
    expect((await getInvoice(p2.invoiceId)).status).toBe(404);
  });
});
