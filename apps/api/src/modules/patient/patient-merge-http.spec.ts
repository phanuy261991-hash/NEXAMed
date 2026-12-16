import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { invoiceOwnerOf } from '../../testing/e2e-helpers';
import { InvoiceRepository } from '../billing/invoice.repository';

/**
 * HTTP e2e cho `POST /api/v1/patients/merge` (S5-06, PAT-04) — gộp hồ sơ trùng. Trọng tâm: chuyển
 * đúng `encounter` sang hồ sơ đích, đặt `merged_into_id` ở hồ sơ nguồn (không xoá), chặn gộp lại
 * hồ sơ đã gộp, chỉ `clinic_admin` mới gộp được (permission `patient.merge` đã seed sẵn từ trước).
 * Lỗ hổng "ngừng cho tạo mới" (tạo encounter mới trên hồ sơ đã gộp) test riêng ở
 * `reception-http.spec.ts` (tái dùng fixture reception sẵn có, tránh dựng lại toàn bộ danh mục
 * Loại khám/Khoa chỉ để phục vụ 1 test case).
 */
describe('HTTP e2e — /api/v1/patients/merge', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let clinicAdminToken: string;
  let receptionistToken: string;
  let tenantBAdminToken: string;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });

    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return login.body.data.accessToken as string;
  }

  function authed(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  let patientCounter = 0;
  async function createPatient(token: string) {
    patientCounter += 1;
    const res = await request(app.getHttpServer())
      .post('/api/v1/patients')
      .set(authed(token))
      .send({
        fullName: `Bệnh nhân gộp ${patientCounter}`,
        dob: '1995-01-01',
        gender: 'other',
        phone: `090${String(1000000 + patientCounter).padStart(7, '0')}`,
        // Bắt buộc từ 18 tuổi (docs/DECISIONS.md #036) — mỗi hồ sơ 1 số CCCD giả riêng, tránh
        // PATIENT_DUPLICATE_NATIONAL_ID giữa các lần gọi trong cùng file test.
        nationalId: `079${String(100000000 + patientCounter).padStart(9, '0')}`,
      });
    if (res.status !== 200) {
      throw new Error(`createPatient thất bại: ${res.status} ${JSON.stringify(res.body)}`);
    }
    return res.body.data as { id: string; version: number };
  }

  async function createEncounterFor(tenantId: string, patientId: string) {
    const department = await privileged.department.findFirstOrThrow({ where: { tenantId, isDefault: true } });
    const seq = Math.floor(Math.random() * 1_000_000);
    return privileged.encounter.create({
      data: {
        tenantId,
        branchId: await getDefaultBranchId(privileged, tenantId),
        patientId,
        departmentId: department.id,
        encounterNo: `LK-MERGE-${seq}`,
        status: 'CHECKED_IN',
        checkedInAt: new Date(),
        insuranceSnapshot: { selfPay: true },
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
  }

  const actor = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  let packTemplateId: string;
  let secondBranchId: string;

  /** Gói đã bán (#341) ở `branchId`, trạng thái `status`; kèm hoá đơn "Gói tiêm" (không lượt khám) nếu gói đã chốt. Dựng bằng Prisma đặc quyền — màn bán gói chưa có. */
  async function makePack(tenantId: string, templateId: string, patientId: string, branchId: string, status: 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED') {
    const confirmed = { confirmedAt: new Date(), confirmedBy: SYSTEM_TEST_ACTOR };
    const byStatus = {
      PENDING_PAYMENT: confirmed,
      PAID: { ...confirmed, paidAt: new Date(), expiresOn: new Date('2027-12-31') },
      CANCELLED: { cancelledAt: new Date(), cancelSource: 'AUTO', cancelReason: 'Quá 7 ngày chưa thanh toán' },
    }[status];
    const pack = await privileged.vaccinePack.create({
      data: {
        tenantId,
        branchId,
        packNo: `GT-M${randomUUID().slice(0, 8)}`,
        status,
        patientId,
        templateId,
        name: 'Gói viêm gan B',
        pricingMode: 'SUM_MINUS_DISCOUNT',
        subtotalAmount: 560_000n,
        basePriceAmount: 560_000n,
        totalAmount: 560_000n,
        validityMonths: 12,
        ...byStatus,
        ...actor,
      },
    });
    if (status === 'CANCELLED') return { packId: pack.id, invoiceId: null };
    const invoice = await privileged.$transaction((tx) =>
      app.get(InvoiceRepository).createVaccinePackInvoice(tx, tenantId, SYSTEM_TEST_ACTOR, { id: pack.id, branchId, patientId, packNo: pack.packNo, name: pack.name, totalAmount: pack.totalAmount }),
    );
    return { packId: pack.id, invoiceId: invoice.id };
  }

  /** Ví tạm ứng dựng thẳng bằng Prisma đặc quyền — chỉ cần số dư/trạng thái; lịch sử giao dịch trỏ `wallet_id` nên tự đi theo ví. */
  function makeWallet(tenantId: string, patientId: string, balance: bigint, status: 'ACTIVE' | 'CLOSED' = 'ACTIVE') {
    return privileged.patientWallet.create({ data: { tenantId, patientId, balance, status, closedAt: status === 'CLOSED' ? new Date() : null, ...actor } });
  }

  function merge(token: string, sourceId: string, targetId: string) {
    return request(app.getHttpServer()).post('/api/v1/patients/merge').set(authed(token)).send({ sourceId, targetId });
  }

  async function mergeAudit(sourceId: string) {
    return (await privileged.auditLog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, entityId: sourceId, action: 'patient.merged' } })).afterJson;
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

    fixture = await createTwoTenantFixture(privileged, 'Patient merge e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    clinicAdminToken = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    receptionistToken = await createUserWithRole(fixture.tenantA.id, 'receptionist');
    tenantBAdminToken = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');

    packTemplateId = (await privileged.vaccinePackTemplate.create({ data: { tenantId: fixture.tenantA.id, name: `Gói VGB gộp ${randomUUID().slice(0, 6)}`, fromAgeValue: 0, fromAgeUnit: 'MONTH', ...actor } })).id;
    secondBranchId = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZPM${Date.now() % 100000}`, name: 'Chi nhánh khác (gộp hồ sơ)', ...actor } })).id;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer()).post('/api/v1/patients/merge').send({ sourceId: randomUUID(), targetId: randomUUID() });
    expect(res.status).toBe(401);
  });

  it('vai trò không có patient.merge (receptionist) → 403 PERMISSION_DENIED', async () => {
    const source = await createPatient(receptionistToken);
    const target = await createPatient(receptionistToken);

    const res = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(receptionistToken))
      .send({ sourceId: source.id, targetId: target.id });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('PERMISSION_DENIED');
  });

  it('tự gộp chính nó (sourceId === targetId) → 400 VALIDATION_ERROR', async () => {
    const patient = await createPatient(receptionistToken);

    const res = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(clinicAdminToken))
      .send({ sourceId: patient.id, targetId: patient.id });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('clinic_admin gộp hợp lệ → 200, chuyển đúng encounter sang đích, hồ sơ nguồn đặt mergedIntoId (không xoá)', async () => {
    const source = await createPatient(receptionistToken);
    const target = await createPatient(receptionistToken);
    const encounter = await createEncounterFor(fixture.tenantA.id, source.id);

    const res = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(clinicAdminToken))
      .send({ sourceId: source.id, targetId: target.id });

    expect(res.status).toBe(200);
    expect(res.body.data.sourceId).toBe(source.id);
    expect(res.body.data.targetId).toBe(target.id);
    expect(res.body.data.movedEncounterCount).toBe(1);

    const movedEncounter = await privileged.encounter.findUniqueOrThrow({ where: { id: encounter.id } });
    expect(movedEncounter.patientId).toBe(target.id);

    const sourceAfter = await privileged.patient.findUniqueOrThrow({ where: { id: source.id } });
    expect(sourceAfter.mergedIntoId).toBe(target.id);
    expect(sourceAfter.deletedAt).toBeNull();

    const auditRow = await privileged.auditLog.findFirst({ where: { tenantId: fixture.tenantA.id, entityId: source.id, action: 'patient.merged' } });
    expect(auditRow).not.toBeNull();
  });

  it('gói tiêm (#341): chuyển MỌI gói đã bán (2 chi nhánh, mọi trạng thái) + hoá đơn "Gói tiêm" sang đích; hoá đơn có lượt khám theo lượt khám; gói người khác và công ty B giữ nguyên', async () => {
    const tenantId = fixture.tenantA.id;
    const defaultBranchId = await getDefaultBranchId(privileged, tenantId);
    const source = await createPatient(receptionistToken);
    const target = await createPatient(receptionistToken);
    const bystander = await createPatient(receptionistToken);

    const encounter = await createEncounterFor(tenantId, source.id);
    const encounterInvoice = await privileged.invoice.create({
      data: { tenantId, encounterId: encounter.id, ...(await invoiceOwnerOf(privileged, tenantId, encounter.id)), invoiceNo: `PT-M${randomUUID().slice(0, 8)}`, totalAmount: 150_000n, ...actor },
    });
    const sourcePacks = [
      await makePack(tenantId, packTemplateId, source.id, defaultBranchId, 'PAID'),
      await makePack(tenantId, packTemplateId, source.id, secondBranchId, 'PENDING_PAYMENT'),
      await makePack(tenantId, packTemplateId, source.id, secondBranchId, 'CANCELLED'),
    ];
    const targetPack = await makePack(tenantId, packTemplateId, target.id, defaultBranchId, 'PAID');
    const bystanderPack = await makePack(tenantId, packTemplateId, bystander.id, defaultBranchId, 'PENDING_PAYMENT');

    // Công ty B: một gói + hoá đơn gói của bệnh nhân công ty B — gộp ở công ty A không được chạm tới.
    const tenantBPatient = await privileged.patient.create({
      data: { tenantId: fixture.tenantB.id, patientCode: `BN-MB-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân công ty B', dob: new Date('2020-01-01'), gender: 'male', phone: '0900000999', ...actor },
    });
    const tenantBTemplateId = (await privileged.vaccinePackTemplate.create({ data: { tenantId: fixture.tenantB.id, name: 'Gói công ty B', fromAgeValue: 0, fromAgeUnit: 'MONTH', ...actor } })).id;
    const tenantBPack = await makePack(fixture.tenantB.id, tenantBTemplateId, tenantBPatient.id, await getDefaultBranchId(privileged, fixture.tenantB.id), 'PAID');

    const res = await request(app.getHttpServer()).post('/api/v1/patients/merge').set(authed(clinicAdminToken)).send({ sourceId: source.id, targetId: target.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);

    const packOwner = async (packId: string) => (await privileged.vaccinePack.findUniqueOrThrow({ where: { id: packId } })).patientId;
    const invoiceOwner = async (invoiceId: string | null) => (await privileged.invoice.findUniqueOrThrow({ where: { id: invoiceId! } })).patientId;

    for (const p of sourcePacks) {
      expect(await packOwner(p.packId)).toBe(target.id);
      if (p.invoiceId) expect(await invoiceOwner(p.invoiceId)).toBe(target.id);
    }
    // Tiền vẫn thuộc chi nhánh đã bán/thu — gộp hồ sơ không đổi chi nhánh.
    expect((await privileged.invoice.findUniqueOrThrow({ where: { id: sourcePacks[1]!.invoiceId! } })).branchId).toBe(secondBranchId);
    expect(await invoiceOwner(encounterInvoice.id)).toBe(target.id);
    expect(await packOwner(targetPack.packId)).toBe(target.id);
    expect(await packOwner(bystanderPack.packId)).toBe(bystander.id);
    expect(await invoiceOwner(bystanderPack.invoiceId)).toBe(bystander.id);
    expect(await packOwner(tenantBPack.packId)).toBe(tenantBPatient.id);
    expect(await invoiceOwner(tenantBPack.invoiceId)).toBe(tenantBPatient.id);

    // Hồ sơ nguồn không còn gói/hoá đơn nào.
    expect(await privileged.vaccinePack.count({ where: { tenantId, patientId: source.id } })).toBe(0);
    expect(await privileged.invoice.count({ where: { tenantId, patientId: source.id } })).toBe(0);

    const auditRow = await privileged.auditLog.findFirstOrThrow({ where: { tenantId, entityId: source.id, action: 'patient.merged' } });
    expect(auditRow.afterJson).toMatchObject({ movedEncounterCount: 1, movedPackInvoiceCount: 2, movedVaccinePackCount: 3 });
  });

  describe('ví tạm ứng', () => {
    it('đích chưa có ví → chuyển nguyên ví nguồn (số dư giữ nguyên, tăng version để lượt nạp/trừ song song bị từ chối)', async () => {
      const source = await createPatient(receptionistToken);
      const target = await createPatient(receptionistToken);
      const wallet = await makeWallet(fixture.tenantA.id, source.id, 300_000n);

      const res = await merge(clinicAdminToken, source.id, target.id);
      expect(res.status, JSON.stringify(res.body)).toBe(200);

      const after = await privileged.patientWallet.findUniqueOrThrow({ where: { id: wallet.id } });
      expect(after.patientId).toBe(target.id);
      expect(after.balance).toBe(300_000n);
      expect(after.version).toBe(wallet.version + 1);
      // Lượt nạp/trừ đã đọc ví trước khi gộp (version cũ) không ghi được.
      const stale = await privileged.patientWallet.updateMany({ where: { id: wallet.id, version: wallet.version }, data: { balance: 0n } });
      expect(stale.count).toBe(0);
      expect(await privileged.patientWallet.count({ where: { tenantId: fixture.tenantA.id, patientId: source.id } })).toBe(0);
      expect(await mergeAudit(source.id)).toMatchObject({ wallet: { outcome: 'MOVED' } });
    });

    it('cả hai có ví, ví nguồn đã hết tiền (đã tất toán) → cho gộp, ví nguồn ở lại hồ sơ nguồn làm lịch sử, ví đích không đổi', async () => {
      const source = await createPatient(receptionistToken);
      const target = await createPatient(receptionistToken);
      const sourceWallet = await makeWallet(fixture.tenantA.id, source.id, 0n, 'CLOSED');
      const targetWallet = await makeWallet(fixture.tenantA.id, target.id, 120_000n);

      const res = await merge(clinicAdminToken, source.id, target.id);
      expect(res.status, JSON.stringify(res.body)).toBe(200);

      expect((await privileged.patientWallet.findUniqueOrThrow({ where: { id: sourceWallet.id } })).patientId).toBe(source.id);
      const targetAfter = await privileged.patientWallet.findUniqueOrThrow({ where: { id: targetWallet.id } });
      expect(targetAfter).toMatchObject({ patientId: target.id, balance: 120_000n, version: targetWallet.version });
      expect(await mergeAudit(source.id)).toMatchObject({ wallet: { outcome: 'KEPT_ON_SOURCE' } });
    });

    it.each([
      { targetStatus: 'ACTIVE' as const, targetBalance: 50_000n },
      { targetStatus: 'CLOSED' as const, targetBalance: 0n },
    ])('cả hai có ví, ví nguồn còn tiền, ví đích $targetStatus → chuyển số dư (dòng TRANSFER_OUT/IN, không phiếu quỹ), ví nguồn về 0 và khoá, ví đích mở lại nếu đang khoá (#343)', async ({ targetStatus, targetBalance }) => {
      const tenantId = fixture.tenantA.id;
      const source = await createPatient(receptionistToken);
      const target = await createPatient(receptionistToken);
      const encounter = await createEncounterFor(tenantId, source.id);
      const sourceWallet = await makeWallet(tenantId, source.id, 250_000n);
      const targetWallet = await makeWallet(tenantId, target.id, targetBalance, targetStatus);
      const vouchersBefore = await privileged.cashVoucher.count({ where: { tenantId } });

      const res = await merge(clinicAdminToken, source.id, target.id);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect((await privileged.encounter.findUniqueOrThrow({ where: { id: encounter.id } })).patientId).toBe(target.id);

      const sourceAfter = await privileged.patientWallet.findUniqueOrThrow({ where: { id: sourceWallet.id } });
      expect(sourceAfter).toMatchObject({ patientId: source.id, balance: 0n, status: 'CLOSED', version: sourceWallet.version + 1 });
      expect(sourceAfter.closedAt).not.toBeNull();
      const targetAfter = await privileged.patientWallet.findUniqueOrThrow({ where: { id: targetWallet.id } });
      expect(targetAfter).toMatchObject({ patientId: target.id, balance: targetBalance + 250_000n, status: 'ACTIVE', closedAt: null, version: targetWallet.version + 1 });

      const rows = await privileged.walletTransaction.findMany({ where: { tenantId, walletId: { in: [sourceWallet.id, targetWallet.id] } } });
      expect(rows).toHaveLength(2);
      expect(rows.find((r) => r.walletId === sourceWallet.id)).toMatchObject({ type: 'TRANSFER_OUT', amount: 250_000n, balanceAfter: 0n, transferWalletId: targetWallet.id, cashVoucherId: null });
      expect(rows.find((r) => r.walletId === targetWallet.id)).toMatchObject({ type: 'TRANSFER_IN', amount: 250_000n, balanceAfter: targetBalance + 250_000n, transferWalletId: sourceWallet.id, cashVoucherId: null });
      expect(await privileged.cashVoucher.count({ where: { tenantId } })).toBe(vouchersBefore);
      expect(await mergeAudit(source.id)).toMatchObject({ wallet: { outcome: 'TRANSFERRED', transferredAmount: '250000', targetReopened: targetStatus === 'CLOSED' } });

      // Sổ giao dịch + "Lịch sử thao tác ví" của hai hồ sơ ghi mã hồ sơ bên kia; ví đích đang khoá có thêm dòng "Mở lại ví" do gộp.
      const [sourceCode, targetCode] = await Promise.all(
        [source.id, target.id].map(async (id) => (await privileged.patient.findUniqueOrThrow({ where: { id } })).patientCode),
      );
      const targetTx = await request(app.getHttpServer()).get('/api/v1/wallet/transactions').query({ patientId: target.id }).set(authed(receptionistToken));
      expect(targetTx.body.data.items[0]).toMatchObject({ type: 'TRANSFER_IN', amount: 250_000, transferPatientCode: sourceCode });
      const sourceActivity = await request(app.getHttpServer()).get('/api/v1/wallet/activity').query({ patientId: source.id }).set(authed(receptionistToken));
      expect(sourceActivity.status).toBe(200);
      expect(sourceActivity.body.data.items).toEqual([expect.objectContaining({ action: 'MERGE_TRANSFER_OUT', amount: 250_000, counterpartPatientCode: targetCode, actorName: 'User clinic_admin' })]);
      const targetActivity = await request(app.getHttpServer()).get('/api/v1/wallet/activity').query({ patientId: target.id }).set(authed(receptionistToken));
      expect(targetActivity.body.data.items.map((a: { action: string }) => a.action)).toEqual(
        targetStatus === 'CLOSED' ? ['MERGE_TRANSFER_IN', 'REOPENED'] : ['MERGE_TRANSFER_IN'],
      );
      expect(targetActivity.body.data.items[0]).toMatchObject({ amount: 250_000, counterpartPatientCode: sourceCode });
      if (targetStatus === 'CLOSED') expect(targetActivity.body.data.items[1]).toMatchObject({ amount: null, reopenReason: 'MERGE' });
    });

    it('nguồn không có ví, đích có ví → gộp bình thường, ví đích không đổi', async () => {
      const source = await createPatient(receptionistToken);
      const target = await createPatient(receptionistToken);
      const targetWallet = await makeWallet(fixture.tenantA.id, target.id, 80_000n);

      const res = await merge(clinicAdminToken, source.id, target.id);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await privileged.patientWallet.findUniqueOrThrow({ where: { id: targetWallet.id } })).toMatchObject({ balance: 80_000n, version: targetWallet.version });
      expect(await mergeAudit(source.id)).toMatchObject({ wallet: { outcome: 'NONE' } });
    });
  });

  it('gộp lại hồ sơ NGUỒN đã bị gộp trước đó → 409 PATIENT_ALREADY_MERGED', async () => {
    const source = await createPatient(receptionistToken);
    const target = await createPatient(receptionistToken);
    const thirdParty = await createPatient(receptionistToken);

    const first = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(clinicAdminToken))
      .send({ sourceId: source.id, targetId: target.id });
    expect(first.status).toBe(200);

    const second = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(clinicAdminToken))
      .send({ sourceId: source.id, targetId: thirdParty.id });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('PATIENT_ALREADY_MERGED');
  });

  it('gộp lại hồ sơ ĐÍCH đã từng là nguồn của lần gộp khác → 409 PATIENT_ALREADY_MERGED', async () => {
    const source = await createPatient(receptionistToken);
    const target = await createPatient(receptionistToken);
    const anotherSource = await createPatient(receptionistToken);

    const first = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(clinicAdminToken))
      .send({ sourceId: source.id, targetId: target.id });
    expect(first.status).toBe(200);

    // `source` giờ đã mergedIntoId != null — dùng nó làm targetId ở lần gộp khác phải bị chặn.
    const second = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(clinicAdminToken))
      .send({ sourceId: anotherSource.id, targetId: source.id });

    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('PATIENT_ALREADY_MERGED');
  });

  it('cách ly tenant: tenant B gộp 2 hồ sơ của tenant A → 404, không thấy hồ sơ, gói tiêm và ví của tenant A giữ nguyên', async () => {
    const source = await createPatient(receptionistToken);
    const target = await createPatient(receptionistToken);
    const pack = await makePack(fixture.tenantA.id, packTemplateId, source.id, await getDefaultBranchId(privileged, fixture.tenantA.id), 'PENDING_PAYMENT');
    const wallet = await makeWallet(fixture.tenantA.id, source.id, 90_000n);

    const res = await request(app.getHttpServer())
      .post('/api/v1/patients/merge')
      .set(authed(tenantBAdminToken))
      .send({ sourceId: source.id, targetId: target.id });

    expect(res.status).toBe(404);
    expect((await privileged.vaccinePack.findUniqueOrThrow({ where: { id: pack.packId } })).patientId).toBe(source.id);
    expect((await privileged.invoice.findUniqueOrThrow({ where: { id: pack.invoiceId! } })).patientId).toBe(source.id);
    expect(await privileged.patientWallet.findUniqueOrThrow({ where: { id: wallet.id } })).toMatchObject({ patientId: source.id, version: wallet.version });
    // Lịch sử giao dịch/thao tác ví của công ty A không lộ sang công ty B.
    for (const path of ['/api/v1/wallet/transactions', '/api/v1/wallet/activity']) {
      const leak = await request(app.getHttpServer()).get(path).query({ patientId: source.id }).set(authed(tenantBAdminToken));
      expect(leak.status).toBe(200);
      expect(leak.body.data.items).toEqual([]);
    }
  });
});
