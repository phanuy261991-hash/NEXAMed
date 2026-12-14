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
import { invoiceOwnerOf } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e cho module `billing` (Thu ngân cơ bản, Sprint 5/6, BIL-01→04) — phiếu thu tự động tạo
 * lúc tiếp nhận (`POST /reception/check-in|direct`), đánh dấu đã thu/chưa thu, lưu tạm, in, tổng
 * kết cuối ngày. Cùng khuôn `reception-http.spec.ts`/`prescription-http.spec.ts`.
 */
describe('HTTP e2e — /api/v1/billing/invoices', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let receptionistToken: string;
  let doctorAUserId: string;
  let doctorAToken: string;
  let tenantBReceptionistToken: string;
  let clinicAdminToken: string;
  let tenantBClinicAdminToken: string;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-billing-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  function authed(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  function randomNationalId(): string {
    return '079' + Math.floor(100000000 + Math.random() * 899999999).toString();
  }

  function isoAt(hour: number, minute: number, day = 25) {
    return new Date(Date.UTC(2026, 7, day, hour, minute, 0)).toISOString();
  }

  /** "Tiếp nhận bệnh nhân" trực tiếp (không qua lịch hẹn) — đơn giản hơn check-in cho test billing thuần. */
  async function registerDirect(token: string, doctorId: string, services: Record<string, unknown>[], checkedInAt = isoAt(8, 0)) {
    const patientRes = await request(app.getHttpServer())
      .post('/api/v1/patients')
      .set(authed(token))
      .send({ fullName: 'Bệnh nhân e2e billing', dob: '1990-01-01', gender: 'female', phone: '0933444555', nationalId: randomNationalId() });
    const patientId = patientRes.body.data.id as string;

    const res = await request(app.getHttpServer())
      .post('/api/v1/reception/direct')
      .set(authed(token))
      .send({ patientId, doctorId, checkedInAt, services, receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL' });
    return { ...(res.body.data as { id: string; encounterNo: string }), patientId };
  }

  /** Nạp ví tạm ứng cho bệnh nhân (Ví tạm ứng) — dùng chung cho test pay-with-wallet/auto-deduct/refund/revert. */
  async function topUpWallet(token: string, patientId: string, amount: number) {
    return request(app.getHttpServer())
      .post('/api/v1/wallet/topup')
      .set(authed(token))
      .send({ patientId, amount, paymentMethodCode: 'CASH' });
  }

  function pricedServices() {
    return [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }];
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

    fixture = await createTwoTenantFixture(privileged, 'Billing e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    const doctorA = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorAToken = doctorA.token;
    doctorAUserId = doctorA.userId;
    tenantBReceptionistToken = (await createUserWithRole(fixture.tenantB.id, 'receptionist')).token;
    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    // Cách ly tenant cho refund() phải test bằng vai trò CÓ đúng permission `invoice.refund`
    // (clinic_admin) ở tenant B — receptionist tenant B không có quyền này nên sẽ 403 trước khi
    // kịp chạm tới bước tra `encounterId` (PermissionGuard chặn theo data_scope trước data thật).
    tenantBClinicAdminToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;
  });

  /** #085 — huỷ lượt khám qua endpoint `encounter` (cross-module), dùng chung trong test hoàn tiền. */
  async function cancelEncounter(encounterId: string, version: number, reason = 'Khách bỏ về') {
    return request(app.getHttpServer())
      .post(`/api/v1/encounters/${encounterId}/cancel`)
      .set(authed(receptionistToken))
      .send({ cancelReason: reason, version });
  }

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('Tự động tạo phiếu thu lúc tiếp nhận (BIL-01)', () => {
    it('dịch vụ có giá → tự sinh phiếu thu UNPAID, tổng đúng, GET thấy đủ dòng', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('UNPAID');
      expect(res.body.data.totalAmount).toBe(150_000);
      expect(res.body.data.invoiceNo).toMatch(/^PT/);
      expect(res.body.data.lines).toHaveLength(1);
      expect(res.body.data.lines[0]).toMatchObject({ examTypeCode: 'KT', unitPrice: 150_000, quantity: 1, lineTotal: 150_000 });
      expect(res.body.data.paymentMethod).toBeNull();
      expect(res.body.data.printedAt).toBeNull();
    });

    it('nhiều dòng có giá → SUM đúng tổng (docs/DECISIONS.md #080)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, [
        { examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 },
        { examTypeCode: 'SA', examTypeName: 'Siêu âm ổ bụng', examTypePrice: 300_000, quantity: 1 },
      ]);

      const res = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));
      expect(res.body.data.totalAmount).toBe(450_000);
      expect(res.body.data.lines).toHaveLength(2);
    });

    it('dịch vụ CHƯA cấu hình giá (không examTypePrice) → không tạo phiếu thu, GET trả null', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, [{ examTypeCode: 'XN', examTypeName: 'Xét nghiệm chưa có giá', quantity: 1 }]);

      const res = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));
      expect(res.status).toBe(200);
      expect(res.body.data).toBeNull();
    });

    it('dòng có giá LẪN dòng chưa có giá → chỉ tính dòng có giá, bỏ qua dòng kia', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, [
        { examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 },
        { examTypeCode: 'XN', examTypeName: 'Xét nghiệm chưa có giá', quantity: 1 },
      ]);

      const res = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));
      expect(res.body.data.totalAmount).toBe(150_000);
      expect(res.body.data.lines).toHaveLength(1);
      expect(res.body.data.lines[0].examTypeCode).toBe('KT');
    });
  });

  describe('POST /api/v1/billing/invoices/:encounterId/pay (BIL-03)', () => {
    it('thu tiền hợp lệ → 200, status PAID, phương thức lưu đúng', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(receptionistToken))
        .send({ method: 'CASH', version: 1 });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('PAID');
      expect(res.body.data.paymentMethod).toBe('CASH');
      expect(res.body.data.paidAt).not.toBeNull();
      expect(res.body.data.version).toBe(2);
    });

    it('thu tiền lần 2 (đã PAID) → 409 INVOICE_ALREADY_PAID', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(receptionistToken))
        .send({ method: 'CASH', version: 2 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_ALREADY_PAID');
    });

    it('version cũ (chưa đổi) → 409 CONCURRENT_MODIFICATION', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(receptionistToken))
        .send({ method: 'CASH', version: 99 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONCURRENT_MODIFICATION');
    });

    it('lượt khám không có phiếu thu (chưa có dịch vụ có giá) → 404', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, [{ examTypeCode: 'XN', examTypeName: 'Chưa có giá', quantity: 1 }]);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(receptionistToken))
        .send({ method: 'CASH', version: 1 });
      expect(res.status).toBe(404);
    });

    it('bác sĩ (không có invoice.update) → 403 breakGlassAvailable', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(doctorAToken))
        .send({ method: 'CASH', version: 1 });
      expect(res.status).toBe(403);
      expect(res.body.error.details?.breakGlassAvailable ?? res.body.error.breakGlassAvailable).toBe(true);
    });

    it('tenant B thu tiền phiếu thu của tenant A → 404 (cách ly tenant)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(tenantBReceptionistToken))
        .send({ method: 'CASH', version: 1 });
      expect(res.status).toBe(404);
    });

    it('#085 — phiếu đã CANCELLED (lượt khám huỷ khi chưa thu) → 409 INVOICE_CLOSED, không thu được nữa', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await cancelEncounter(encounter.id, 1);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(receptionistToken))
        .send({ method: 'CASH', version: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_CLOSED');
    });
  });

  describe('Ví tạm ứng — POST .../pay-with-wallet và .../topup-and-pay-with-wallet', () => {
    it('ví đủ tiền → pay-with-wallet trừ đúng số dư, tạo đúng 1 dòng payment method=WALLET', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await topUpWallet(receptionistToken, encounter.patientId, 500_000);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay-with-wallet`)
        .set(authed(receptionistToken))
        .send({ version: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('PAID');
      expect(res.body.data.payments).toEqual([{ method: 'WALLET', amount: 150_000 }]);

      const wallet = await request(app.getHttpServer()).get('/api/v1/wallet').set(authed(receptionistToken)).query({ patientId: encounter.patientId });
      expect(wallet.body.data.balance).toBe(350_000);
    });

    it('ví không đủ, chưa bật trả hỗn hợp → 409 WALLET_INSUFFICIENT_BALANCE kèm details.shortfall', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await topUpWallet(receptionistToken, encounter.patientId, 50_000);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay-with-wallet`)
        .set(authed(receptionistToken))
        .send({ version: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('WALLET_INSUFFICIENT_BALANCE');
      expect(res.body.error.details).toMatchObject({ balance: 50_000, due: 150_000, shortfall: 100_000 });
    });

    it('chưa từng có ví (chưa nạp lần nào) → 409 WALLET_INSUFFICIENT_BALANCE (balance=0)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay-with-wallet`)
        .set(authed(receptionistToken))
        .send({ version: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('WALLET_INSUFFICIENT_BALANCE');
      expect(res.body.error.details.balance).toBe(0);
    });

    it('topup-and-pay-with-wallet — nạp đúng phần thiếu rồi trừ ngay trong 1 lượt, số dư về 0', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await topUpWallet(receptionistToken, encounter.patientId, 50_000);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/topup-and-pay-with-wallet`)
        .set(authed(receptionistToken))
        .send({ topUpAmount: 100_000, topUpPaymentMethodCode: 'CASH', version: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('PAID');
      expect(res.body.data.payments).toEqual([{ method: 'WALLET', amount: 150_000 }]);

      const wallet = await request(app.getHttpServer()).get('/api/v1/wallet').set(authed(receptionistToken)).query({ patientId: encounter.patientId });
      expect(wallet.body.data.balance).toBe(0);
      expect(wallet.body.data.totalToppedUp).toBe(150_000);
    });

    it('trả hỗn hợp — TẮT (mặc định): ví thiếu + kèm remainderPaymentMethodCode vẫn 409 (không tự ý dùng)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await topUpWallet(receptionistToken, encounter.patientId, 50_000);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay-with-wallet`)
        .set(authed(receptionistToken))
        .send({ version: 1, remainderPaymentMethodCode: 'CASH' });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('WALLET_INSUFFICIENT_BALANCE');
    });

    it('trả hỗn hợp — BẬT: trừ hết ví + thu phần còn lại bằng CASH, tạo đúng 2 dòng payment', async () => {
      await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ walletMixedPaymentEnabled: true });
      try {
        const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
        await topUpWallet(receptionistToken, encounter.patientId, 50_000);

        const res = await request(app.getHttpServer())
          .post(`/api/v1/billing/invoices/${encounter.id}/pay-with-wallet`)
          .set(authed(receptionistToken))
          .send({ version: 1, remainderPaymentMethodCode: 'CASH' });
        expect(res.status).toBe(200);
        expect(res.body.data.status).toBe('PAID');
        expect(res.body.data.payments).toEqual(
          expect.arrayContaining([
            { method: 'WALLET', amount: 50_000 },
            { method: 'CASH', amount: 100_000 },
          ]),
        );
        expect(res.body.data.payments).toHaveLength(2);

        const wallet = await request(app.getHttpServer()).get('/api/v1/wallet').set(authed(receptionistToken)).query({ patientId: encounter.patientId });
        expect(wallet.body.data.balance).toBe(0);
      } finally {
        await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ walletMixedPaymentEnabled: false });
      }
    });

    it('huỷ lượt khám đã trả bằng ví rồi hoàn tiền → số dư ví cộng lại đúng phần đã trừ', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await topUpWallet(receptionistToken, encounter.patientId, 500_000);
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay-with-wallet`).set(authed(receptionistToken)).send({ version: 1 });
      await cancelEncounter(encounter.id, 1);

      const refundRes = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Khách bỏ về', version: 2 });
      expect(refundRes.status).toBe(200);
      expect(refundRes.body.data.status).toBe('REFUNDED');

      const wallet = await request(app.getHttpServer()).get('/api/v1/wallet').set(authed(receptionistToken)).query({ patientId: encounter.patientId });
      expect(wallet.body.data.balance).toBe(500_000);
    });

    it('"Đánh dấu chưa thu" (revert-payment) phiếu đã trừ ví → cộng lại đúng số dư', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await topUpWallet(receptionistToken, encounter.patientId, 500_000);
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay-with-wallet`).set(authed(receptionistToken)).send({ version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/revert-payment`)
        .set(authed(receptionistToken))
        .send({ reason: 'Đánh dấu nhầm', version: 2 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('UNPAID');

      const wallet = await request(app.getHttpServer()).get('/api/v1/wallet').set(authed(receptionistToken)).query({ patientId: encounter.patientId });
      expect(wallet.body.data.balance).toBe(500_000);
    });

    it('lễ tân (không có patient_wallet.topup theo cấu hình mặc định VẪN có — kiểm bác sĩ thay) → 403 cho topup-and-pay-with-wallet', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/topup-and-pay-with-wallet`)
        .set(authed(doctorAToken))
        .send({ topUpAmount: 100_000, topUpPaymentMethodCode: 'CASH', version: 1 });
      expect(res.status).toBe(403);
    });
  });

  describe('POST /api/v1/billing/invoices/:encounterId/revert-payment', () => {
    it('đánh dấu chưa thu hợp lệ → 200, status quay lại UNPAID', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/revert-payment`)
        .set(authed(receptionistToken))
        .send({ reason: 'Đánh dấu nhầm', version: 2 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('UNPAID');
      expect(res.body.data.paymentMethod).toBeNull();
    });

    it('chưa từng thu (còn UNPAID) → 409 INVOICE_NOT_PAID', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/revert-payment`)
        .set(authed(receptionistToken))
        .send({ reason: 'Nhầm', version: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_NOT_PAID');
    });

    it('thiếu lý do → 400', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/revert-payment`)
        .set(authed(receptionistToken))
        .send({ reason: '', version: 2 });
      expect(res.status).toBe(400);
    });

    it('#085 — phiếu đã REFUNDED (hoàn tiền xong) → 409 INVOICE_CLOSED, không "đánh dấu chưa thu" được nữa', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      await cancelEncounter(encounter.id, 1);
      await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Hoàn tiền test', version: 2 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/revert-payment`)
        .set(authed(receptionistToken))
        .send({ reason: 'Nhầm', version: 3 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_CLOSED');
    });
  });

  describe('POST /api/v1/billing/invoices/:encounterId/refund (#085 — hoàn tiền cho lượt khám đã huỷ)', () => {
    it('đủ điều kiện (PAID + lượt khám đã huỷ), clinic_admin → 200, status REFUNDED, ghi lại refundedAt/refundReason', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      const cancelRes = await cancelEncounter(encounter.id, 1);
      expect(cancelRes.status).toBe(200);

      // Trước khi hoàn — GET xác nhận needsRefund=true, encounterCancelled=true, vẫn PAID.
      const before = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(clinicAdminToken));
      expect(before.body.data.status).toBe('PAID');
      expect(before.body.data.encounterCancelled).toBe(true);
      expect(before.body.data.needsRefund).toBe(true);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Khách bỏ về, hoàn lại tiền', version: 2 });

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('REFUNDED');
      expect(res.body.data.needsRefund).toBe(false);
      expect(res.body.data.refundedAt).not.toBeNull();
      expect(res.body.data.refundReason).toBe('Khách bỏ về, hoàn lại tiền');
      // Vết thu tiền gốc vẫn còn nguyên — chỉ thêm dòng REFUND đối ứng, không xoá dòng PAYMENT.
      expect(res.body.data.paymentMethod).toBe('CASH');
    });

    it('lễ tân (không có invoice.refund, chỉ có invoice.update) → 403', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      await cancelEncounter(encounter.id, 1);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(receptionistToken))
        .send({ reason: 'Thử hoàn', version: 2 });
      expect(res.status).toBe(403);
    });

    it('lượt khám CHƯA huỷ (vẫn PAID bình thường) → 409 INVOICE_NOT_REFUNDABLE, chặn hoàn nhầm', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Không nên hoàn được', version: 2 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_NOT_REFUNDABLE');
    });

    it('phiếu CHƯA thu (huỷ khi UNPAID → tự CANCELLED) → 409 INVOICE_NOT_REFUNDABLE (không có gì để hoàn)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await cancelEncounter(encounter.id, 1);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Không có gì để hoàn', version: 1 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_NOT_REFUNDABLE');
    });

    it('hoàn 2 lần (đã REFUNDED) → 409 INVOICE_NOT_REFUNDABLE', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      await cancelEncounter(encounter.id, 1);
      await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Lần 1', version: 2 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Lần 2', version: 3 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_NOT_REFUNDABLE');
    });

    it('version cũ → 409 CONCURRENT_MODIFICATION', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      await cancelEncounter(encounter.id, 1);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Sai version', version: 99 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONCURRENT_MODIFICATION');
    });

    it('thiếu lý do → 400', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      await cancelEncounter(encounter.id, 1);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: '', version: 2 });
      expect(res.status).toBe(400);
    });

    it('tenant B (clinic_admin, CÓ đúng quyền invoice.refund) hoàn tiền phiếu thu của tenant A → 404 (cách ly tenant, không phải 403)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });
      await cancelEncounter(encounter.id, 1);

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(tenantBClinicAdminToken))
        .send({ reason: 'x', version: 2 });
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/v1/billing/invoices/:encounterId/save-draft ("Lưu tạm", F8)', () => {
    it('lưu tạm phương thức + tiền khách đưa → 200, không đổi status', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/save-draft`)
        .set(authed(receptionistToken))
        .send({ pendingPaymentMethod: 'CASH', pendingCashReceivedAmount: 200_000, version: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('UNPAID');
      expect(res.body.data.pendingPaymentMethod).toBe('CASH');
      expect(res.body.data.pendingCashReceivedAmount).toBe(200_000);
    });

    it('thu tiền xong thì tự xoá draft đang lưu tạm', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/save-draft`)
        .set(authed(receptionistToken))
        .send({ pendingPaymentMethod: 'CASH', pendingCashReceivedAmount: 200_000, version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(receptionistToken))
        .send({ method: 'CASH', version: 2 });
      expect(res.status).toBe(200);
      expect(res.body.data.pendingPaymentMethod).toBeNull();
      expect(res.body.data.pendingCashReceivedAmount).toBeNull();
    });
  });

  describe('POST /api/v1/billing/invoices/:encounterId/print (BIL-02)', () => {
    it('in phiếu → 200, set printedAt; gọi lại lần 2 (idempotent) không đổi thời điểm in đầu', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const first = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print`).set(authed(receptionistToken));
      expect(first.status).toBe(200);
      expect(first.body.data.printedAt).not.toBeNull();
      const firstPrintedAt = first.body.data.printedAt as string;

      const second = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print`).set(authed(receptionistToken));
      expect(second.status).toBe(200);
      expect(second.body.data.printedAt).toBe(firstPrintedAt);
    });
  });

  /**
   * #202 — thao tác GHI trên hoá đơn THUỐC riêng qua `invoiceId`. Trước đây mọi thao tác ghi tự lấy hoá
   * đơn KHÁM (SERVICE) dù web gửi `version` của hoá đơn đang xem: hoá đơn thuốc không thu được tiền, và
   * khi 2 hoá đơn TRÙNG `version` (cả hai đều 1 — đúng như dựng ở đây) thì thu tiền thuốc lại đánh dấu
   * nhầm hoá đơn khám là đã thu. Các test dưới đây khoá cả hai hướng.
   */
  describe('Hoá đơn THUỐC riêng — thao tác ghi theo invoiceId (#202)', () => {
    async function makeDrugInvoice(encounterId: string, totalAmount = 40_000) {
      return privileged.invoice.create({
        data: {
          tenantId: fixture.tenantA.id,
          encounterId,
          ...(await invoiceOwnerOf(privileged, fixture.tenantA.id, encounterId)),
          invoiceNo: `PT-DRG-${randomUUID().slice(0, 8)}`,
          invoiceType: 'DRUG',
          status: 'UNPAID',
          totalAmount: BigInt(totalAmount),
          createdBy: SYSTEM_TEST_ACTOR,
          updatedBy: SYSTEM_TEST_ACTOR,
        },
      });
    }

    async function statusOf(invoiceId: string) {
      return (await privileged.invoice.findUniqueOrThrow({ where: { id: invoiceId } })).status;
    }

    async function serviceInvoiceOf(encounterId: string) {
      return privileged.invoice.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, encounterId, invoiceType: 'SERVICE' } });
    }

    const post = (path: string, token: string, body: Record<string, unknown> = {}) =>
      request(app.getHttpServer()).post(`/api/v1/billing/invoices/${path}`).set(authed(token)).send(body);

    it('thu tiền theo invoiceId: hoá đơn THUỐC thành PAID, hoá đơn KHÁM giữ nguyên UNPAID (2 hoá đơn cùng version=1)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const service = await serviceInvoiceOf(encounter.id);
      expect(service.version).toBe(drug.version); // đúng điều kiện gây ghi nhầm trước #202

      const res = await post(`${encounter.id}/pay`, receptionistToken, { invoiceId: drug.id, method: 'CASH', version: drug.version });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(drug.id);
      expect(res.body.data.invoiceType).toBe('DRUG');
      expect(res.body.data.status).toBe('PAID');

      expect(await statusOf(drug.id)).toBe('PAID');
      expect(await statusOf(service.id)).toBe('UNPAID');
      const drugPayments = await privileged.payment.findMany({ where: { invoiceId: drug.id, deletedAt: null } });
      expect(drugPayments.map((p) => Number(p.amount))).toEqual([40_000]);
      expect(await privileged.payment.count({ where: { invoiceId: service.id } })).toBe(0);
    });

    it('KHÔNG truyền invoiceId → vẫn thu hoá đơn KHÁM như cũ (tương thích ngược), hoá đơn thuốc không bị đụng', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const service = await serviceInvoiceOf(encounter.id);

      const res = await post(`${encounter.id}/pay`, receptionistToken, { method: 'CASH', version: service.version });
      expect(res.status).toBe(200);
      expect(res.body.data.invoiceType).toBe('SERVICE');
      expect(await statusOf(service.id)).toBe('PAID');
      expect(await statusOf(drug.id)).toBe('UNPAID');
    });

    it('invoiceId thuộc lượt khám KHÁC → 404, không hoá đơn nào bị đổi', async () => {
      const first = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const second = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drugOfFirst = await makeDrugInvoice(first.id);
      const serviceOfSecond = await serviceInvoiceOf(second.id);

      const res = await post(`${second.id}/pay`, receptionistToken, { invoiceId: drugOfFirst.id, method: 'CASH', version: 1 });
      expect(res.status).toBe(404);
      expect(await statusOf(drugOfFirst.id)).toBe('UNPAID');
      expect(await statusOf(serviceOfSecond.id)).toBe('UNPAID');
    });

    it('cách ly tenant: tenant B truyền invoiceId của tenant A → 404', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const res = await post(`${encounter.id}/pay`, tenantBReceptionistToken, { invoiceId: drug.id, method: 'CASH', version: 1 });
      expect(res.status).toBe(404);
      expect(await statusOf(drug.id)).toBe('UNPAID');
    });

    it('trừ ví tạm ứng theo invoiceId: chỉ hoá đơn THUỐC thành PAID (dòng WALLET), ví trừ đúng, hoá đơn khám không đụng', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const service = await serviceInvoiceOf(encounter.id);
      await topUpWallet(receptionistToken, encounter.patientId, 500_000);

      const res = await post(`${encounter.id}/pay-with-wallet`, receptionistToken, { invoiceId: drug.id, version: drug.version });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(drug.id);
      expect(res.body.data.payments).toEqual([{ method: 'WALLET', amount: 40_000 }]);
      expect(await statusOf(service.id)).toBe('UNPAID');

      const wallet = await request(app.getHttpServer()).get('/api/v1/wallet').set(authed(receptionistToken)).query({ patientId: encounter.patientId });
      expect(wallet.body.data.balance).toBe(460_000);
    });

    it('đánh dấu chưa thu theo invoiceId: hoá đơn THUỐC về UNPAID, hoá đơn khám đã thu vẫn PAID', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const service = await serviceInvoiceOf(encounter.id);
      await post(`${encounter.id}/pay`, receptionistToken, { method: 'CASH', version: service.version }); // khám: PAID
      const paid = await post(`${encounter.id}/pay`, receptionistToken, { invoiceId: drug.id, method: 'CASH', version: drug.version });
      expect(paid.status).toBe(200);

      const res = await post(`${encounter.id}/revert-payment`, receptionistToken, { invoiceId: drug.id, reason: 'Bấm nhầm', version: paid.body.data.version });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(drug.id);
      expect(await statusOf(drug.id)).toBe('UNPAID');
      expect(await statusOf(service.id)).toBe('PAID');
    });

    it('lưu tạm theo invoiceId: chỉ hoá đơn THUỐC nhận phương thức nháp', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const service = await serviceInvoiceOf(encounter.id);

      const res = await post(`${encounter.id}/save-draft`, receptionistToken, {
        invoiceId: drug.id,
        pendingPaymentMethod: 'BANK_TRANSFER',
        pendingCashReceivedAmount: null,
        version: drug.version,
      });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(drug.id);
      expect(res.body.data.pendingPaymentMethod).toBe('BANK_TRANSFER');
      expect((await serviceInvoiceOf(encounter.id)).pendingPaymentMethod).toBeNull();
      expect(service.pendingPaymentMethod).toBeNull();
    });

    it('chiết khấu theo invoiceId: chỉ hoá đơn THUỐC được chiết khấu (10% của 40.000 = 4.000)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);

      const res = await post(`${encounter.id}/discount`, receptionistToken, {
        mode: 'TOTAL',
        invoiceId: drug.id,
        discountType: 'PERCENT',
        discountValue: 10,
        reason: 'Khách quen',
        version: drug.version,
      });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(drug.id);
      expect(res.body.data.discountAmount).toBe(4_000);
      expect(res.body.data.dueAmount).toBe(36_000);

      const service = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));
      expect(service.body.data.discountAmount).toBe(0);
    });

    it('in theo invoiceId: chỉ hoá đơn THUỐC được đánh dấu đã in', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const service = await serviceInvoiceOf(encounter.id);

      const res = await post(`${encounter.id}/print`, receptionistToken, { invoiceId: drug.id });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(drug.id);
      expect(res.body.data.printedAt).not.toBeNull();
      expect((await privileged.invoice.findUniqueOrThrow({ where: { id: service.id } })).printedAt).toBeNull();
    });

    it('in KHÔNG kèm body (client cũ) vẫn 200 và in hoá đơn khám', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const res = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print`).set(authed(receptionistToken));
      expect(res.status).toBe(200);
      expect(res.body.data.invoiceType).toBe('SERVICE');
    });

    it('hoàn tiền theo invoiceId: hoá đơn THUỐC đã thu của lượt khám đã huỷ → REFUNDED', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const drug = await makeDrugInvoice(encounter.id);
      const paid = await post(`${encounter.id}/pay`, receptionistToken, { invoiceId: drug.id, method: 'CASH', version: drug.version });
      expect(paid.status).toBe(200);
      expect((await cancelEncounter(encounter.id, 1)).status).toBe(200);

      const res = await post(`${encounter.id}/refund`, clinicAdminToken, { invoiceId: drug.id, reason: 'Khách trả thuốc', version: paid.body.data.version });
      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(drug.id);
      expect(res.body.data.status).toBe('REFUNDED');
      expect(await statusOf(drug.id)).toBe('REFUNDED');
    });
  });

  describe('POST /api/v1/billing/invoices/:encounterId/print-combined (Phiếu thu tổng hợp)', () => {
    /** Hoá đơn thuốc tối thiểu (không dòng) — đủ để kiểm gộp/thứ tự/tổng; luồng thật tạo qua Phiếu xuất kho. */
    async function createDrugInvoice(encounterId: string, status: 'UNPAID' | 'PAID' | 'CANCELLED' | 'REFUNDED', totalAmount: number) {
      return privileged.invoice.create({
        data: {
          tenantId: fixture.tenantA.id,
          encounterId,
          ...(await invoiceOwnerOf(privileged, fixture.tenantA.id, encounterId)),
          invoiceNo: `PT-COMB-${randomUUID().slice(0, 8)}`,
          invoiceType: 'DRUG',
          status,
          totalAmount: BigInt(totalAmount),
          createdBy: SYSTEM_TEST_ACTOR,
          updatedBy: SYSTEM_TEST_ACTOR,
        },
      });
    }

    it('gộp phiếu khám + phiếu thuốc chưa huỷ: SERVICE đứng đầu, phiếu CANCELLED bị loại, tổng đúng, đánh dấu đã in cho MỌI phiếu trong bản in', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const paidDrug = await createDrugInvoice(encounter.id, 'PAID', 66_900);
      const cancelledDrug = await createDrugInvoice(encounter.id, 'CANCELLED', 999_000);

      const res = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print-combined`).set(authed(receptionistToken));
      expect(res.status).toBe(200);

      const invoices = res.body.data.invoices as { id: string; invoiceType: string; printedAt: string | null; otherInvoices: unknown[] }[];
      expect(invoices).toHaveLength(2);
      expect(invoices.map((i) => i.invoiceType)).toEqual(['SERVICE', 'DRUG']);
      expect(invoices.map((i) => i.id)).not.toContain(cancelledDrug.id);
      expect(invoices.every((i) => i.printedAt !== null)).toBe(true);
      expect(invoices.every((i) => i.otherInvoices.length === 0)).toBe(true);

      expect(res.body.data.totals).toEqual({
        invoiceCount: 2,
        grossAmount: 150_000 + 66_900,
        discountAmount: 0,
        paidAmount: 66_900,
        refundedAmount: 0,
        unpaidAmount: 150_000,
      });

      // DB: phiếu trong bản in đã có printedAt, phiếu CANCELLED KHÔNG bị đánh dấu.
      const cancelledRow = await privileged.invoice.findUniqueOrThrow({ where: { id: cancelledDrug.id } });
      expect(cancelledRow.printedAt).toBeNull();
      const paidRow = await privileged.invoice.findUniqueOrThrow({ where: { id: paidDrug.id } });
      expect(paidRow.printedAt).not.toBeNull();

      // Audit: 1 dòng `invoice.printed` (combined) cho từng phiếu trong bản in.
      const audits = await privileged.auditLog.findMany({
        where: { tenantId: fixture.tenantA.id, action: 'invoice.printed', entityId: { in: invoices.map((i) => i.id) } },
      });
      expect(audits).toHaveLength(2);
      expect(audits.every((a) => (a.afterJson as { combined?: boolean } | null)?.combined === true)).toBe(true);
    });

    it('chiết khấu + hoàn tiền được phản ánh đúng trong tổng (đã thu tính theo số tiền SAU chiết khấu; REFUNDED vẫn nằm trong đã thu)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await privileged.invoice.updateMany({
        where: { tenantId: fixture.tenantA.id, encounterId: encounter.id, invoiceType: 'SERVICE' },
        data: { status: 'PAID', discountType: 'PERCENT', discountValue: 10n },
      });
      await createDrugInvoice(encounter.id, 'REFUNDED', 40_000);

      const res = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print-combined`).set(authed(receptionistToken));
      expect(res.status).toBe(200);
      expect(res.body.data.totals).toEqual({
        invoiceCount: 2,
        grossAmount: 190_000,
        discountAmount: 15_000,
        paidAmount: 135_000 + 40_000,
        refundedAmount: 40_000,
        unpaidAmount: 0,
      });
    });

    it('lượt khám chỉ có 1 phiếu → vẫn 200 với đúng 1 phiếu', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const res = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print-combined`).set(authed(receptionistToken));
      expect(res.status).toBe(200);
      expect(res.body.data.invoices).toHaveLength(1);
      expect(res.body.data.totals.invoiceCount).toBe(1);
    });

    it('gọi lại lần 2 (idempotent) không đổi thời điểm in đầu tiên của từng phiếu', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await createDrugInvoice(encounter.id, 'UNPAID', 10_000);
      const first = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print-combined`).set(authed(receptionistToken));
      const second = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print-combined`).set(authed(receptionistToken));
      const firstTimes = (first.body.data.invoices as { printedAt: string }[]).map((i) => i.printedAt);
      const secondTimes = (second.body.data.invoices as { printedAt: string }[]).map((i) => i.printedAt);
      expect(secondTimes).toEqual(firstTimes);
    });

    it('không có token → 401', async () => {
      const res = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${randomUUID()}/print-combined`);
      expect(res.status).toBe(401);
    });

    it('lượt khám không tồn tại → 404', async () => {
      const res = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${randomUUID()}/print-combined`).set(authed(receptionistToken));
      expect(res.status).toBe(404);
    });

    it('cách ly tenant: tenant B in gộp lượt khám của tenant A → 404, phiếu của A không bị đánh dấu đã in', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const res = await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/print-combined`).set(authed(tenantBReceptionistToken));
      expect(res.status).toBe(404);
      const row = await privileged.invoice.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, encounterId: encounter.id } });
      expect(row.printedAt).toBeNull();
    });
  });

  describe('GET /api/v1/billing/invoices (Danh sách + tổng kết cuối ngày, BIL-04)', () => {
    it('trả đúng danh sách trong ngày + tổng đã thu/chưa thu', async () => {
      const day = isoAt(9, 0, 26);
      const paid = await registerDirect(receptionistToken, doctorAUserId, pricedServices(), day);
      const unpaid = await registerDirect(receptionistToken, doctorAUserId, [{ examTypeCode: 'SA', examTypeName: 'Siêu âm', examTypePrice: 300_000, quantity: 1 }], day);
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${paid.id}/pay`).set(authed(receptionistToken)).send({ method: 'BANK_TRANSFER', version: 1 });

      const res = await request(app.getHttpServer()).get('/api/v1/billing/invoices').set(authed(receptionistToken)).query({ date: '2026-08-26' });

      expect(res.status).toBe(200);
      const items = res.body.data.items as Array<{ encounterId: string; status: string; totalAmount: number }>;
      const paidItem = items.find((i) => i.encounterId === paid.id);
      const unpaidItem = items.find((i) => i.encounterId === unpaid.id);
      expect(paidItem).toMatchObject({ status: 'PAID', totalAmount: 150_000 });
      expect(unpaidItem).toMatchObject({ status: 'UNPAID', totalAmount: 300_000 });
      expect(res.body.data.paidCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.paidTotalAmount).toBeGreaterThanOrEqual(150_000);
      expect(res.body.data.unpaidCount).toBeGreaterThanOrEqual(1);
      expect(res.body.data.unpaidTotalAmount).toBeGreaterThanOrEqual(300_000);
    });

    it('tenant B không thấy phiếu thu của tenant A', async () => {
      const day = isoAt(10, 0, 27);
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices(), day);

      const res = await request(app.getHttpServer()).get('/api/v1/billing/invoices').set(authed(tenantBReceptionistToken)).query({ date: '2026-08-27' });
      expect(res.status).toBe(200);
      const items = res.body.data.items as Array<{ encounterId: string }>;
      expect(items.find((i) => i.encounterId === encounter.id)).toBeUndefined();
    });
  });

  describe('POST /api/v1/billing/invoices/:encounterId/discount — Chiết khấu', () => {
    function twoLineServices() {
      return [
        { examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 200_000, quantity: 1 },
        { examTypeCode: 'SA', examTypeName: 'Siêu âm ổ bụng', examTypePrice: 250_000, quantity: 1 },
      ];
    }

    it('mode TOTAL + PERCENT → dueAmount đúng, thu tiền thu đúng dueAmount (không phải totalAmount)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices()); // totalAmount 150.000

      const discountRes = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 10, reason: 'Khuyến mãi khai trương', version: 1 });
      expect(discountRes.status).toBe(200);
      expect(discountRes.body.data).toMatchObject({ discountMode: 'TOTAL', totalAmount: 150_000, discountAmount: 15_000, dueAmount: 135_000 });
      expect(discountRes.body.data.version).toBe(2);

      const payRes = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/pay`)
        .set(authed(receptionistToken))
        .send({ method: 'CASH', version: 2 });
      expect(payRes.status).toBe(200);
      expect(payRes.body.data.payments).toEqual([{ method: 'CASH', amount: 135_000 }]);
    });

    it('mode TOTAL + AMOUNT → chiết khấu đúng số tiền nhập', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'AMOUNT', discountValue: 50_000, reason: 'Giảm giá nhân viên', version: 1 });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ discountAmount: 50_000, dueAmount: 100_000 });
    });

    it('mode PER_LINE — chỉ 1 trong 2 dòng chiết khấu, tổng đúng SUM từng dòng', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, twoLineServices()); // 200.000 + 250.000 = 450.000
      const invoice = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));
      const lineKT = invoice.body.data.lines.find((l: { examTypeCode: string }) => l.examTypeCode === 'KT');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({
          mode: 'PER_LINE',
          lines: [
            { lineId: lineKT.id, discountType: 'PERCENT', discountValue: 10 }, // -20.000
            { lineId: invoice.body.data.lines.find((l: { examTypeCode: string }) => l.examTypeCode === 'SA').id, discountType: null, discountValue: null },
          ],
          reason: 'Chiết khấu 1 dịch vụ',
          version: 1,
        });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ discountMode: 'PER_LINE', totalAmount: 450_000, discountAmount: 20_000, dueAmount: 430_000 });
      const updatedLineKT = res.body.data.lines.find((l: { examTypeCode: string }) => l.examTypeCode === 'KT');
      expect(updatedLineKT).toMatchObject({ discountType: 'PERCENT', discountValue: 10, discountAmount: 20_000 });
      const updatedLineSA = res.body.data.lines.find((l: { examTypeCode: string }) => l.examTypeCode === 'SA');
      expect(updatedLineSA).toMatchObject({ discountType: null, discountAmount: 0 });
    });

    it('dòng có discountType nhưng discountValue null (trạng thái dở dang, không phải lỗi input) → 200, coi như KHÔNG chiết khấu, không sập 500', async () => {
      // Bug thật phát hiện lúc kiểm tay: FE có thể gửi 1 dòng "đã chọn %/Tiền nhưng chưa gõ số" —
      // trước khi vá, InvoiceRepository.applyDiscount() gọi BigInt(null) ném TypeError không bắt
      // được, sập 500 INTERNAL_ERROR thay vì xử lý êm đẹp.
      const encounter = await registerDirect(receptionistToken, doctorAUserId, twoLineServices());
      const invoice = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));
      const lineKT = invoice.body.data.lines.find((l: { examTypeCode: string }) => l.examTypeCode === 'KT');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({
          mode: 'PER_LINE',
          lines: [{ lineId: lineKT.id, discountType: 'PERCENT', discountValue: null }],
          reason: 'Dở dang chưa gõ số',
          version: 1,
        });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ discountMode: 'NONE', discountAmount: 0, dueAmount: 450_000 });
    });

    it('chuyển từ TOTAL sang PER_LINE → xoá sạch chiết khấu TOTAL cũ', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, twoLineServices());
      await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 20, reason: 'Thử TOTAL trước', version: 1 });

      const invoice = await request(app.getHttpServer()).get(`/api/v1/billing/invoices/${encounter.id}`).set(authed(receptionistToken));
      const lineKT = invoice.body.data.lines.find((l: { examTypeCode: string }) => l.examTypeCode === 'KT');

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'PER_LINE', lines: [{ lineId: lineKT.id, discountType: 'AMOUNT', discountValue: 30_000 }], reason: 'Đổi sang từng dịch vụ', version: 2 });

      expect(res.status).toBe(200);
      expect(res.body.data.discountMode).toBe('PER_LINE');
      expect(res.body.data.discountType).toBeNull();
      expect(res.body.data.discountValue).toBeNull();
      expect(res.body.data.discountAmount).toBe(30_000);
    });

    it('mode NONE → xoá chiết khấu, dueAmount về đúng totalAmount', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 10, reason: 'Áp trước', version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'NONE', reason: 'Huỷ chiết khấu do nhập nhầm', version: 2 });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({ discountMode: 'NONE', discountAmount: 0, dueAmount: 150_000 });
    });

    it('thiếu reason → 400', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 10, reason: '', version: 1 });
      expect(res.status).toBe(400);
    });

    it('% vượt quá 100 → 400', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 150, reason: 'Nhập sai', version: 1 });
      expect(res.status).toBe(400);
    });

    it('phiếu đã PAID → 409 INVOICE_DISCOUNT_NOT_ALLOWED', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 });

      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 10, reason: 'Thử sau khi đã thu', version: 2 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVOICE_DISCOUNT_NOT_ALLOWED');
    });

    it('version cũ → 409 CONCURRENT_MODIFICATION', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 10, reason: 'Version sai', version: 99 });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('CONCURRENT_MODIFICATION');
    });

    it('tenant B chiết khấu phiếu tenant A → 404 (cách ly tenant)', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices());
      const res = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(tenantBReceptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 10, reason: 'Tenant B', version: 1 });
      expect(res.status).toBe(404);
    });

    it('tổng kết cuối ngày (GET /billing?date=) phản ánh đúng dueAmount sau chiết khấu', async () => {
      const day = isoAt(11, 0, 28);
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices(), day); // 150.000
      await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'AMOUNT', discountValue: 50_000, reason: 'Giảm giá', version: 1 });
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 2 });

      const res = await request(app.getHttpServer()).get('/api/v1/billing/invoices').set(authed(receptionistToken)).query({ date: '2026-08-28' });
      expect(res.status).toBe(200);
      const item = res.body.data.items.find((i: { encounterId: string }) => i.encounterId === encounter.id);
      expect(item).toMatchObject({ totalAmount: 150_000, discountAmount: 50_000, dueAmount: 100_000 });
      expect(res.body.data.paidTotalAmount).toBeGreaterThanOrEqual(100_000);
      // Không được cộng nhầm totalAmount gross (150.000) — nếu bug thì test dưới sẽ fail vì tổng
      // sẽ vượt quá tổng dueAmount thật của mọi phiếu PAID trong ngày.
    });

    it('hoàn tiền phiếu đã chiết khấu → hoàn đúng số THẬT đã thu (net), không phải totalAmount gross', async () => {
      const encounter = await registerDirect(receptionistToken, doctorAUserId, pricedServices()); // 150.000
      await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/discount`)
        .set(authed(receptionistToken))
        .send({ mode: 'TOTAL', discountType: 'PERCENT', discountValue: 20, reason: 'Giảm giá', version: 1 }); // due 120.000
      await request(app.getHttpServer()).post(`/api/v1/billing/invoices/${encounter.id}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 2 });

      const cancelled = await cancelEncounter(encounter.id, 1);
      expect(cancelled.status).toBe(200);

      const refundRes = await request(app.getHttpServer())
        .post(`/api/v1/billing/invoices/${encounter.id}/refund`)
        .set(authed(clinicAdminToken))
        .send({ reason: 'Hoàn tiền do huỷ', version: 3 });
      expect(refundRes.status).toBe(200);
      expect(refundRes.body.data.status).toBe('REFUNDED');
      expect(refundRes.body.data.payments).toEqual([{ method: 'CASH', amount: 120_000 }]);
    });
  });
});
