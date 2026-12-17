import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { getVietnamDateString, vietnamDayStartUtc } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers, invoiceOwnerOf } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { InvoiceRepository } from '../billing/invoice.repository';

/**
 * HTTP e2e — tiền hoá đơn "Gói tiêm" trên Tổng quan và các báo cáo (docs/DECISIONS.md #341 lát 3b mục 2b). Gói đã chốt dựng bằng Prisma đặc quyền, hoá đơn tạo bằng
 * `InvoiceRepository.createVaccinePackInvoice`, thu/hoàn qua đúng API Thu ngân. Trọng tâm: Tổng quan chủ phòng khám có nhóm "Gói tiêm" trong thực thu và phiếu chưa thu, KHỚP
 * báo cáo Doanh thu (theo kỳ, theo dịch vụ, phiếu chưa thu), Báo cáo ngày, Toàn hệ thống; sổ quỹ tách dòng "Thu/Hoàn tiền gói tiêm"; nhóm ẩn khi công ty không dùng tiêm chủng;
 * cô lập chi nhánh + công ty.
 */
describe('HTTP e2e — tiền gói tiêm trên Tổng quan và báo cáo', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let branchA: string;
  let branchA2: string;
  let adminToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  let vaccineId: string;
  let drugId: string;
  let templateId: string;
  const packIds: Record<'paid' | 'unpaid' | 'otherBranch' | 'refunded', { invoiceId: string; invoiceNo: string }> = {} as never;

  const today = getVietnamDateString();
  const PACK = 560_000;
  const EXAM = 300_000;
  const actor = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  const RANGE = `from=${today}&to=${today}`;

  async function makePatient(): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-VR-${n}`, fullName: `Bé doanh thu gói ${n}`, dob: new Date('2026-03-30'), gender: 'female', phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...actor },
    });
    return patient.id;
  }

  /** Gói "Chờ thanh toán" 2 mũi, tổng 560.000 + hoá đơn gói chưa thu ở chi nhánh `branchId`. */
  async function makePackInvoice(branchId: string): Promise<{ invoiceId: string; invoiceNo: string }> {
    const patientId = await makePatient();
    const packNo = `GT-R${randomUUID().slice(0, 8)}`;
    const pack = await privileged.vaccinePack.create({
      data: {
        tenantId: fixture.tenantA.id,
        branchId,
        packNo,
        status: 'PENDING_PAYMENT',
        patientId,
        templateId,
        name: 'Gói viêm gan B',
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 0,
        maxExtraDiscountPercent: 0,
        subtotalAmount: BigInt(PACK),
        basePriceAmount: BigInt(PACK),
        totalAmount: BigInt(PACK),
        validityMonths: 12,
        confirmedAt: new Date(),
        confirmedBy: SYSTEM_TEST_ACTOR,
        ...actor,
      },
    });
    for (const doseNo of [1, 2]) {
      await privileged.vaccinePackItem.create({
        data: { tenantId: fixture.tenantA.id, packId: pack.id, vaccineId, doseNo, drugId, unitPrice: BigInt(PACK / 2), fromTemplate: false, plannedDate: new Date('2026-01-01'), sortOrder: doseNo, ...actor },
      });
    }
    const repository = app.get(InvoiceRepository);
    const invoice = await privileged.$transaction((tx) =>
      repository.createVaccinePackInvoice(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, { id: pack.id, branchId, patientId, packNo, name: pack.name, totalAmount: pack.totalAmount }),
    );
    return { invoiceId: invoice.id, invoiceNo: invoice.invoiceNo };
  }

  async function packAction(invoiceId: string, action: 'pay' | 'refund', token: string): Promise<void> {
    const current = await http().get(`/api/v1/billing/pack-invoices/${invoiceId}`).set(authed(token));
    expect(current.status, JSON.stringify(current.body)).toBe(200);
    const body = action === 'pay' ? { method: 'CASH', version: current.body.data.version } : { reason: 'Khách đổi ý', version: current.body.data.version };
    const res = await http().post(`/api/v1/billing/pack-invoices/${invoiceId}/${action}`).set(authed(token)).send(body);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  }

  /** Phiếu thu lượt khám một dòng "Khám bệnh" 300.000, đã thu đầu ngày hôm nay (cùng cách dựng của spec Tổng quan). */
  async function makePaidExamInvoice(): Promise<void> {
    const patientId = await makePatient();
    const department = await privileged.department.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, isDefault: true } });
    const checkedInAt = new Date(vietnamDayStartUtc(today).getTime() + 5 * 60_000);
    const encounter = await privileged.encounter.create({
      data: { tenantId: fixture.tenantA.id, branchId: branchA, patientId, departmentId: department.id, encounterNo: `LK-VR-${randomUUID().slice(0, 10)}`, status: 'COMPLETED', checkedInAt, insuranceSnapshot: { selfPay: true }, ...actor },
    });
    const invoice = await privileged.invoice.create({
      data: { tenantId: fixture.tenantA.id, encounterId: encounter.id, ...(await invoiceOwnerOf(privileged, fixture.tenantA.id, encounter.id)), invoiceNo: `PT-VR-${randomUUID().slice(0, 10)}`, status: 'PAID', totalAmount: BigInt(EXAM), ...actor },
    });
    const item = await privileged.encounterServiceItem.create({
      data: { tenantId: fixture.tenantA.id, encounterId: encounter.id, examTypeCode: 'KHAM', examTypeName: 'Khám nhi', examTypePrice: BigInt(EXAM), ...actor },
    });
    await privileged.invoiceLine.create({
      data: { tenantId: fixture.tenantA.id, invoiceId: invoice.id, sourceServiceItemId: item.id, examTypeCode: 'KHAM', examTypeName: 'Khám nhi', unitPrice: BigInt(EXAM), quantity: 1, lineTotal: BigInt(EXAM), ...actor },
    });
    await privileged.payment.create({ data: { tenantId: fixture.tenantA.id, invoiceId: invoice.id, method: 'CASH', type: 'PAYMENT', amount: BigInt(EXAM), paidAt: checkedInAt, ...actor } });
  }

  const get = async (token: string, path: string) => {
    const res = await http().get(`/api/v1/${path}`).set(authed(token));
    expect(res.status, `${path} ${JSON.stringify(res.body)}`).toBe(200);
    return res.body.data;
  };
  const groupMap = (groups: Array<{ group: string; amount: number }>) => Object.fromEntries(groups.map((g) => [g.group, g.amount]));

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

    fixture = await createTwoTenantFixture(privileged, 'Vaccine pack revenue e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZVR${Date.now() % 100000}`, name: 'Chi nhánh khác (doanh thu gói)', ...actor } })).id;

    const admin = await h.createUser(fixture.tenantA.id, { name: 'clinic_admin' }, 'vr-admin', [branchA]);
    const otherBranch = await h.createUser(fixture.tenantA.id, { name: 'clinic_admin' }, 'vr-admin-b2', [branchA2]);
    const tenantB = await h.createUser(fixture.tenantB.id, { name: 'clinic_admin' }, 'vr-admin-tb');
    adminToken = await h.login(fixture.tenantA.id, admin.username);
    otherBranchToken = await h.login(fixture.tenantA.id, otherBranch.username);
    tenantBToken = await h.login(fixture.tenantB.id, tenantB.username);

    const vaccine = await privileged.vaccine.create({ data: { tenantId: fixture.tenantA.id, name: `Viêm gan B doanh thu ${randomUUID().slice(0, 6)}`, source: 'CUSTOM', ...actor } });
    vaccineId = vaccine.id;
    drugId = (await privileged.drug.create({ data: { tenantId: fixture.tenantA.id, code: `VX-${randomUUID().slice(0, 8)}`, name: 'Engerix-B doanh thu', itemType: 'VACCINE', isBatchManaged: true, ...actor } })).id;
    templateId = (await privileged.vaccinePackTemplate.create({ data: { tenantId: fixture.tenantA.id, name: `Gói VGB doanh thu ${randomUUID().slice(0, 6)}`, fromAgeValue: 0, fromAgeUnit: 'MONTH', ...actor } })).id;

    // Chi nhánh A hôm nay: 1 phiếu khám đã thu 300.000; gói đã thu 560.000; gói chưa thu 560.000; gói thu rồi hoàn trong ngày (thực thu 0, không ghi nhận).
    // Chi nhánh A2 của cùng công ty: 1 gói đã thu — không được lọt vào số chi nhánh A.
    await makePaidExamInvoice();
    packIds.paid = await makePackInvoice(branchA);
    packIds.unpaid = await makePackInvoice(branchA);
    packIds.refunded = await makePackInvoice(branchA);
    packIds.otherBranch = await makePackInvoice(branchA2);
    await packAction(packIds.paid.invoiceId, 'pay', adminToken);
    await packAction(packIds.refunded.invoiceId, 'pay', adminToken);
    await packAction(packIds.refunded.invoiceId, 'refund', adminToken);
    await packAction(packIds.otherBranch.invoiceId, 'pay', otherBranchToken);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('Tổng quan chủ phòng khám: thực thu theo nhóm có "Gói tiêm" (thu − hoàn), tổng nhóm khớp thực thu; phiếu chưa thu gồm gói chưa thu', async () => {
    const d = await get(adminToken, 'reports/dashboard/owner');
    expect(d.collected.value).toBe(EXAM + PACK);
    expect(groupMap(d.collectedByGroup)).toEqual({ EXAM, PARACLINICAL: 0, DRUG: 0, PACKAGE: 0, VACCINE_PACK: PACK });
    expect(d.collectedByGroup.reduce((s: number, g: { amount: number }) => s + g.amount, 0)).toBe(d.collected.value);
    expect(d.pending).toMatchObject({ invoiceCount: 1, amount: PACK });
  });

  it('Doanh thu theo kỳ: "Gói tiêm" ghi nhận theo ngày thu, KHỚP Tổng quan; gói đã hoàn không ghi nhận, tiền hoàn trừ ở thực thu', async () => {
    const dashboard = await get(adminToken, 'reports/dashboard/owner');
    const d = await get(adminToken, `reports/revenue/by-period?${RANGE}&groupBy=day`);
    expect(d.totals.byGroup).toEqual({ EXAM, PARACLINICAL: 0, DRUG: 0, PACKAGE: 0, VACCINE_PACK: PACK });
    expect(d.totals).toMatchObject({ recognized: EXAM + PACK, refunded: PACK, net: EXAM + PACK });
    expect(d.totals.byGroup.VACCINE_PACK).toBe(groupMap(dashboard.collectedByGroup).VACCINE_PACK);
    expect(d.totals.net).toBe(dashboard.collected.value);
    expect(d.rows[0].byGroup.VACCINE_PACK).toBe(PACK);
  });

  it('Doanh thu theo dịch vụ có nhóm "Gói tiêm"; Phiếu chưa thu liệt kê hoá đơn gói chưa thu', async () => {
    const byService = await get(adminToken, `reports/revenue/by-service?${RANGE}`);
    expect(groupMap(byService.groups)).toMatchObject({ EXAM, VACCINE_PACK: PACK });
    const unpaid = await get(adminToken, `reports/revenue/unpaid?${RANGE}`);
    expect(unpaid.rows).toEqual([expect.objectContaining({ invoiceId: packIds.unpaid.invoiceId, invoiceType: 'VACCINE_PACK', amount: PACK, date: today, ageDays: 0 })]);
    expect(unpaid.totalAmount).toBe(PACK);
  });

  it('Báo cáo ngày: ghi nhận theo nhóm có "Gói tiêm", phiếu chưa thu gồm gói chưa thu', async () => {
    const d = await get(adminToken, 'reports/daily');
    expect(d.totals.recognized).toEqual({ total: EXAM + PACK, byGroup: { EXAM, PARACLINICAL: 0, DRUG: 0, PACKAGE: 0, VACCINE_PACK: PACK } });
    expect(d.totals.unpaid).toEqual({ invoiceCount: 1, amount: PACK });
  });

  it('Toàn hệ thống (mọi chi nhánh): cơ cấu theo nhóm cộng "Gói tiêm" của cả hai chi nhánh', async () => {
    const d = await get(adminToken, `reports/system/overview?${RANGE}&scope=all`);
    expect(groupMap(d.groups)).toMatchObject({ EXAM, VACCINE_PACK: 2 * PACK });
    expect(d.groupTotal).toBe(EXAM + 2 * PACK);
  });

  it('Sổ quỹ: dòng "Thu tiền gói tiêm"/"Hoàn tiền gói tiêm" riêng; báo cáo dòng tiền có nhóm "Thu tiền gói tiêm"', async () => {
    const accounts = await get(adminToken, 'cash-accounts');
    const cashAccountId = accounts.items.find((a: { type: string }) => a.type === 'CASH').id as string;
    const ledger = await get(adminToken, `cash-book/ledger?cashAccountId=${cashAccountId}&${RANGE}`);
    const packEntries = (ledger.entries as Array<{ entryType: string; description: string; referenceNo: string; amountSigned: number }>).filter((e) => e.entryType.startsWith('VACCINE_PACK'));
    expect(packEntries).toHaveLength(3);
    expect(packEntries.filter((e) => e.entryType === 'VACCINE_PACK_PAYMENT').every((e) => e.description === 'Thu tiền gói tiêm' && e.amountSigned === PACK)).toBe(true);
    expect(packEntries.find((e) => e.entryType === 'VACCINE_PACK_REFUND')).toMatchObject({ description: 'Hoàn tiền gói tiêm', referenceNo: packIds.refunded.invoiceNo, amountSigned: -PACK });

    const flow = await get(adminToken, `cash-book/cash-flow-report?${RANGE}`);
    expect(flow.byType.find((t: { key: string }) => t.key === 'VACCINE_PACK')).toMatchObject({ label: 'Thu tiền gói tiêm', totalIncome: 2 * PACK, totalExpense: PACK });
    expect(flow.byType.find((t: { key: string }) => t.key === 'INVOICE')).toMatchObject({ totalIncome: EXAM, totalExpense: 0 });
  });

  it('chi nhánh khác của cùng công ty chỉ thấy gói của mình', async () => {
    const d = await get(otherBranchToken, 'reports/dashboard/owner');
    expect(groupMap(d.collectedByGroup)).toEqual({ EXAM: 0, PARACLINICAL: 0, DRUG: 0, PACKAGE: 0, VACCINE_PACK: PACK });
    expect(d.pending).toMatchObject({ invoiceCount: 0, amount: 0 });
    const period = await get(otherBranchToken, `reports/revenue/by-period?${RANGE}`);
    expect(period.totals.byGroup.VACCINE_PACK).toBe(PACK);
    expect(period.totals.recognized).toBe(PACK);
  });

  it('công ty không dùng tiêm chủng và không có tiền gói: không có nhóm "Gói tiêm"; bật gói Tiêm chủng thì nhóm hiện với số 0', async () => {
    const before = await get(tenantBToken, 'reports/dashboard/owner');
    expect(before.collectedByGroup.map((g: { group: string }) => g.group)).toEqual(['EXAM', 'PARACLINICAL', 'DRUG', 'PACKAGE']);
    expect(Object.keys((await get(tenantBToken, `reports/revenue/by-period?${RANGE}`)).totals.byGroup)).not.toContain('VACCINE_PACK');
    expect(Object.keys((await get(tenantBToken, 'reports/daily')).totals.recognized.byGroup)).not.toContain('VACCINE_PACK');

    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    const after = await get(tenantBToken, 'reports/dashboard/owner');
    expect(groupMap(after.collectedByGroup)).toEqual({ EXAM: 0, PARACLINICAL: 0, DRUG: 0, PACKAGE: 0, VACCINE_PACK: 0, VACCINATION: 0 });
    expect((await get(tenantBToken, `reports/revenue/by-period?${RANGE}`)).totals.byGroup.VACCINE_PACK).toBe(0);
  });
});
