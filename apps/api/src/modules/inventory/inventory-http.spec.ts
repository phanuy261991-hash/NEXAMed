import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import ExcelJS from 'exceljs';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e cho "Phiếu nhập kho" — Kho Thuốc & Vật tư y tế Giai đoạn 2 (docs/DECISIONS.md #146, kế
 * hoạch kỹ thuật precious-humming-goblet.md). Bao phủ luồng Nháp → Duyệt/Từ chối/Huỷ, cộng tồn
 * đúng theo lô/bình quân gia quyền, cách ly tenant, permission.
 */
describe('HTTP e2e — /api/v1/inventory (Phiếu nhập kho GĐ2)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let clinicAdminToken: string;
  let receptionistToken: string;
  let tenantBAdminToken: string;
  let warehouseId: string;
  let tenantBWarehouseId: string;
  let supplierId: string;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-inv-${roleName}-${randomUUID()}`;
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

  /** `isBatchManaged` mặc định `true` (đúng mặc định của `drug`, xem `drug-http.spec.ts`). */
  async function createDrug(token: string, overrides: Partial<{ name: string; baseUnitCode: string; isBatchManaged: boolean; units: unknown[] }> = {}) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/drugs')
      .set(authed(token))
      .send({
        code: `DRG-${randomUUID().slice(0, 8)}`,
        name: overrides.name ?? 'Paracetamol 500mg',
        itemType: 'MEDICINE',
        baseUnitCode: overrides.baseUnitCode ?? 'VIEN',
        activeIngredient: 'Paracetamol',
        unit: 'Viên',
        concentration: '500mg',
        manufacturerCode: 'TEST_MANUFACTURER',
        defaultSellPrice: 5000,
        drugGroupCode: 'TEST_GROUP',
        routeCode: 'TEST_ROUTE',
        registrationNumber: 'VD-TEST-0001',
        dosageForm: 'Viên nén',
        countryOfOrigin: 'Việt Nam',
        ingredients: [{ activeIngredientCode: 'TEST_INGREDIENT', strengthValue: 500000, strengthUnitCode: 'MG' }],
        units: overrides.units ?? [],
        ...(overrides.isBatchManaged !== undefined ? { isBatchManaged: overrides.isBatchManaged } : {}),
      });
    expect(res.status).toBe(200);
    return res.body.data.id as string;
  }

  async function createReceipt(token: string, overrides: Record<string, unknown> = {}) {
    return request(app.getHttpServer())
      .post('/api/v1/inventory/receipts')
      .set(authed(token))
      .send({
        warehouseId,
        supplierId,
        receiptType: 'PURCHASE',
        lines: [],
        ...overrides,
      });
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

    fixture = await createTwoTenantFixture(privileged, 'Inventory e2e');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    clinicAdminToken = await createUserWithRole(fixture.tenantA.id, 'clinic_admin');
    receptionistToken = await createUserWithRole(fixture.tenantA.id, 'receptionist');
    tenantBAdminToken = await createUserWithRole(fixture.tenantB.id, 'clinic_admin');

    const warehousesRes = await request(app.getHttpServer()).get('/api/v1/warehouses').set(authed(clinicAdminToken));
    warehouseId = warehousesRes.body.data.items[0].id;
    const tenantBWarehousesRes = await request(app.getHttpServer()).get('/api/v1/warehouses').set(authed(tenantBAdminToken));
    tenantBWarehouseId = tenantBWarehousesRes.body.data.items[0].id;

    const supplierRes = await request(app.getHttpServer()).post('/api/v1/suppliers').set(authed(clinicAdminToken)).send({ name: 'Cty CP Dược phẩm Test' });
    supplierId = supplierRes.body.data.id;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/inventory/receipts');
    expect(res.status).toBe(401);
  });

  it('lễ tân (không có quyền stock_receipt) → 403', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/inventory/receipts').set(authed(receptionistToken));
    expect(res.status).toBe(403);
  });

  it('tạo phiếu Nháp — chưa đụng tồn kho', async () => {
    const drugId = await createDrug(clinicAdminToken, { name: 'Amoxicillin 500mg' });
    const res = await createReceipt(clinicAdminToken, {
      lines: [{ drugId, unitCode: 'VIEN', quantity: 100, unitCost: 500, batchNo: `LOT-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01' }],
    });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('DRAFT');
    expect(res.body.data.totalAmount).toBe(50000);
    expect(res.body.data.lines).toHaveLength(1);

    const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId });
    const row = balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
    expect(row).toBeUndefined();
  });

  it('sửa Nháp — thay đúng dòng hàng mới', async () => {
    const drugId = await createDrug(clinicAdminToken);
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 10, unitCost: 1000, batchNo: 'L1', expiryDate: '2027-01-01' }] });
    const id = created.body.data.id;

    const updated = await request(app.getHttpServer())
      .patch(`/api/v1/inventory/receipts/${id}`)
      .set(authed(clinicAdminToken))
      .send({ warehouseId, supplierId, receiptType: 'PURCHASE', version: created.body.data.version, lines: [{ drugId, unitCode: 'VIEN', quantity: 20, unitCost: 1500, batchNo: 'L2', expiryDate: '2027-02-01' }] });
    expect(updated.status).toBe(200);
    expect(updated.body.data.lines).toHaveLength(1);
    expect(updated.body.data.lines[0].quantity).toBe(20);
    expect(updated.body.data.totalAmount).toBe(30000);
  });

  it('Duyệt phiếu nhà cung cấp — tồn tăng đúng, thẻ kho ghi đúng, giá vốn theo lô', async () => {
    const drugId = await createDrug(clinicAdminToken, { name: 'Vitamin C 1000mg' });
    const batchNo = `LOT-${randomUUID().slice(0, 6)}`;
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 100, unitCost: 500, batchNo, expiryDate: '2027-06-01' }] });
    const id = created.body.data.id;

    const approved = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('POSTED');

    const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId });
    const row = balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
    expect(row.quantityOnHand).toBe(100);

    const batchesRes = await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/balances`).set(authed(clinicAdminToken));
    expect(batchesRes.body.data.totalQuantityOnHand).toBe(100);
    expect(batchesRes.body.data.items[0].batchNo).toBe(batchNo);
    expect(batchesRes.body.data.items[0].unitCost).toBe(500);

    // Bug thật (16/09/2026): frontend luôn gửi tường minh `belowMinOnly=false` (không bỏ trống) —
    // `z.coerce.boolean()` cũ coi chuỗi "false" là truthy, khiến mọi mặt hàng chưa cấu hình
    // `minStockAlert` biến mất khỏi "Tồn kho" dù checkbox lọc đang tắt. Test đúng shape request
    // thật của frontend (`inventory.queries.ts` `useStockBalancesQuery`), không phải bỏ trống param.
    const balanceExplicitFalse = await request(app.getHttpServer())
      .get('/api/v1/inventory/balances')
      .set(authed(clinicAdminToken))
      .query({ warehouseId, belowMinOnly: 'false' });
    const rowExplicitFalse = balanceExplicitFalse.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
    expect(rowExplicitFalse).toBeDefined();
    expect(rowExplicitFalse.quantityOnHand).toBe(100);

    // Lọc theo loại mặt hàng: đúng loại thì còn dòng, khác loại (vắc-xin) thì không còn.
    const byMedicine = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId, itemType: 'MEDICINE' });
    expect(byMedicine.body.data.items.some((i: { drugId: string }) => i.drugId === drugId)).toBe(true);
    const byVaccine = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId, itemType: 'VACCINE' });
    expect(byVaccine.status).toBe(200);
    expect(byVaccine.body.data.items.some((i: { drugId: string }) => i.drugId === drugId)).toBe(false);

    const ledgerRes = await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/ledger`).set(authed(clinicAdminToken));
    expect(ledgerRes.body.data.items).toHaveLength(1);
    expect(ledgerRes.body.data.items[0]).toMatchObject({ quantityChange: 100, runningBalance: 100, reason: 'RECEIPT_PURCHASE' });

    // Cache "giá nhập gần nhất" — chỉ cập nhật khi Duyệt PURCHASE (không có GET /drugs/:id riêng,
    // tra qua danh sách — đúng khuôn drug-http.spec.ts).
    const drugListRes = await request(app.getHttpServer()).get('/api/v1/drugs').set(authed(clinicAdminToken));
    const drugRow = drugListRes.body.data.items.find((d: { id: string }) => d.id === drugId);
    expect(drugRow.lastPurchaseUnitCost).toBe(500);
  });

  it('Duyệt phiếu tồn đầu kỳ — không cần Nhà cung cấp, bình quân gia quyền cho hàng không quản lý theo lô', async () => {
    const drugId = await createDrug(clinicAdminToken, { name: 'Bông băng y tế', isBatchManaged: false });
    const created = await createReceipt(clinicAdminToken, {
      receiptType: 'OPENING_BALANCE',
      supplierId: undefined,
      lines: [{ drugId, unitCode: 'VIEN', quantity: 200, unitCost: 1000 }],
    });
    expect(created.status).toBe(200);
    expect(created.body.data.supplierId).toBeNull();

    const approved = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });
    expect(approved.status).toBe(200);

    // Nhập bổ sung giá khác → bình quân gia quyền: (200×1000 + 100×1300)/300 = 1100.
    const second = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 100, unitCost: 1300 }] });
    await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${second.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: second.body.data.version });

    const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId });
    const row = balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
    expect(row.quantityOnHand).toBe(300);
  });

  it('KHOẢNG TRỐNG ĐÃ BIẾT — GỬI TRÙNG (#256): lập phiếu nhập NHÁP cùng nội dung hai lần → ra HAI phiếu nháp, hai mã (chưa nhập kho: tồn chỉ đổi khi Duyệt, và Duyệt đã chặn trùng ở ca ngay dưới)', async () => {
    const drugId = await createDrug(clinicAdminToken);
    const draft = () => createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 10, unitCost: 100, batchNo: 'DUP1', expiryDate: '2027-01-01' }] });
    const first = await draft();
    const second = await draft();
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(first.body.data.id).not.toBe(second.body.data.id);
    expect(first.body.data.receiptNo).not.toBe(second.body.data.receiptNo);
    expect(first.body.data.status).toBe('DRAFT');
    expect(second.body.data.status).toBe('DRAFT');
  });

  it('CÓ Idempotency-Key (#257): lập phiếu nhập nháp cùng khoá hai lần → chỉ MỘT phiếu nháp', async () => {
    const drugId = await createDrug(clinicAdminToken);
    const key = randomUUID();
    const draft = () =>
      request(app.getHttpServer())
        .post('/api/v1/inventory/receipts')
        .set(authed(clinicAdminToken))
        .set('Idempotency-Key', key)
        .send({ warehouseId, supplierId, receiptType: 'PURCHASE', lines: [{ drugId, unitCode: 'VIEN', quantity: 10, unitCost: 100, batchNo: 'DUPK', expiryDate: '2027-01-01' }] });

    const first = await draft();
    const second = await draft();
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.body.data.id).toBe(first.body.data.id);
    expect(await privileged.stockReceipt.count({ where: { tenantId: fixture.tenantA.id, receiptNo: first.body.data.receiptNo } })).toBe(1);
  });

  it('Duyệt trùng (2 request đồng thời) — chỉ 1 thành công', async () => {
    const drugId = await createDrug(clinicAdminToken);
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 10, unitCost: 100, batchNo: 'RACE1', expiryDate: '2027-01-01' }] });
    const id = created.body.data.id;
    const version = created.body.data.version;

    const [r1, r2] = await Promise.all([
      request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${id}/approve`).set(authed(clinicAdminToken)).send({ version }),
      request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${id}/approve`).set(authed(clinicAdminToken)).send({ version }),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);
  });

  it('Từ chối phiếu Nháp — bắt buộc lý do, không đụng tồn', async () => {
    const drugId = await createDrug(clinicAdminToken);
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'REJ1', expiryDate: '2027-01-01' }] });
    const id = created.body.data.id;

    const missingReason = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${id}/reject`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });
    expect(missingReason.status).toBe(400);

    const rejected = await request(app.getHttpServer())
      .post(`/api/v1/inventory/receipts/${id}/reject`)
      .set(authed(clinicAdminToken))
      .send({ version: created.body.data.version, reason: 'Giá vốn ghi sai so với hoá đơn giấy' });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.status).toBe('REJECTED');

    const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId });
    expect(balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId)).toBeUndefined();

    // Đã Từ chối → duyệt lại phải 409.
    const approveAfterReject = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${id}/approve`).set(authed(clinicAdminToken)).send({ version: rejected.body.data.version });
    expect(approveAfterReject.status).toBe(409);
    expect(approveAfterReject.body.error.code).toBe('STOCK_RECEIPT_NOT_DRAFT');
  });

  it('Huỷ phiếu đã Duyệt — trả lại đúng tồn, lý do bắt buộc', async () => {
    const drugId = await createDrug(clinicAdminToken);
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 40, unitCost: 200, batchNo: 'VOID1', expiryDate: '2027-01-01' }] });
    const approved = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });

    const missingReason = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/void`).set(authed(clinicAdminToken)).send({ version: approved.body.data.version });
    expect(missingReason.status).toBe(400);

    const voided = await request(app.getHttpServer())
      .post(`/api/v1/inventory/receipts/${created.body.data.id}/void`)
      .set(authed(clinicAdminToken))
      .send({ version: approved.body.data.version, reason: 'Nhập trùng phiếu' });
    expect(voided.status).toBe(200);
    expect(voided.body.data.voided).toBe(true);

    const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId });
    const row = balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
    expect(row === undefined || row.quantityOnHand === 0).toBe(true);

    const ledgerRes = await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/ledger`).set(authed(clinicAdminToken));
    expect(ledgerRes.body.data.items).toHaveLength(2);
    expect(ledgerRes.body.data.items[0]).toMatchObject({ quantityChange: -40, reason: 'RECEIPT_VOID', runningBalance: 0 });
  });

  it('Huỷ phiếu — chặn nếu tồn đã bị dùng bớt (giả lập tiêu thụ trực tiếp qua repository)', async () => {
    const drugId = await createDrug(clinicAdminToken, { isBatchManaged: false });
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 50, unitCost: 300 }] });
    const approved = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });
    expect(approved.status).toBe(200);

    // Mô phỏng GĐ3 (xuất kho) đã tiêu thụ bớt — chưa có endpoint thật ở GĐ2, ghi thẳng qua
    // privileged client (chỉ dùng cho TEST, không phải luồng nghiệp vụ thật).
    await privileged.stockBalance.updateMany({ where: { tenantId: fixture.tenantA.id, drugId, warehouseId, batchId: null }, data: { quantityOnHand: { decrement: 40 } } });

    const blocked = await request(app.getHttpServer())
      .post(`/api/v1/inventory/receipts/${created.body.data.id}/void`)
      .set(authed(clinicAdminToken))
      .send({ version: approved.body.data.version, reason: 'Thử huỷ khi tồn không đủ' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('STOCK_RECEIPT_VOID_NOT_ALLOWED');
  });

  it('Vật tư/thuốc quản lý theo lô — thiếu Số lô → 422', async () => {
    const drugId = await createDrug(clinicAdminToken, { isBatchManaged: true });
    const res = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100 }] });
    expect(res.status).toBe(422);
  });

  it('Loại phiếu chưa hỗ trợ (TRANSFER_IN) → 422', async () => {
    const drugId = await createDrug(clinicAdminToken);
    const res = await createReceipt(clinicAdminToken, { receiptType: 'TRANSFER_IN', supplierId: undefined, lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'X', expiryDate: '2027-01-01' }] });
    expect(res.status).toBe(422);
  });

  it('Cảnh báo hạn dùng — lô hết hạn xuất hiện đúng trạng thái EXPIRED', async () => {
    const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc test hạn dùng' });
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 10, unitCost: 100, batchNo: `EXP-${randomUUID().slice(0, 6)}`, expiryDate: '2020-01-01' }] });
    await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });

    const res = await request(app.getHttpServer()).get('/api/v1/inventory/expiry-warnings').set(authed(clinicAdminToken)).query({ warehouseId });
    expect(res.status).toBe(200);
    const item = res.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
    expect(item.status).toBe('EXPIRED');
    expect(res.body.data.expiredCount).toBeGreaterThanOrEqual(1);
  });

  it('Cảnh báo hạn dùng — tôn trọng ngưỡng expiryWarningDays đã cấu hình (2026-09-17)', async () => {
    // Lô hạn dùng còn 60 ngày — ngoài ngưỡng mặc định 30 ngày nên KHÔNG cảnh báo tới khi tenant tự
    // cấu hình ngưỡng lớn hơn (nối tenant_setting.expiry_warning_days, docs/CURRENT.md mục treo).
    const in60Days = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc test ngưỡng cảnh báo' });
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 10, unitCost: 100, batchNo: `WARN-${randomUUID().slice(0, 6)}`, expiryDate: in60Days }] });
    await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });

    const beforeRes = await request(app.getHttpServer()).get('/api/v1/inventory/expiry-warnings').set(authed(clinicAdminToken)).query({ warehouseId });
    expect(beforeRes.body.data.items.some((i: { drugId: string }) => i.drugId === drugId)).toBe(false);

    const batchesBefore = await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/balances`).set(authed(clinicAdminToken));
    expect(batchesBefore.body.data.items[0].expiryStatus).toBeNull();

    const patch = await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ expiryWarningDays: 90 });
    expect(patch.status).toBe(200);

    const afterRes = await request(app.getHttpServer()).get('/api/v1/inventory/expiry-warnings').set(authed(clinicAdminToken)).query({ warehouseId });
    const item = afterRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
    expect(item.status).toBe('EXPIRING_SOON');

    const batchesAfter = await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/balances`).set(authed(clinicAdminToken));
    expect(batchesAfter.body.data.items[0].expiryStatus).toBe('EXPIRING_SOON');

    await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ expiryWarningDays: 30 });
  });

  it('GET /inventory/balances/on-hand-summary — thuốc CHƯA TỪNG nhập kho trả về 0, không thiếu key (Kho Thuốc GĐ5, docs/DECISIONS.md #190)', async () => {
    // Bug thật phát hiện lúc verify Playwright: `sumOnHandByDrugIds()` (GROUP BY trên `stock_balance`)
    // trước đây chỉ trả về đúng những `drugId` ĐÃ TỪNG có dòng `stock_balance` — thuốc mới tạo, chưa
    // qua phiếu nhập nào, hoàn toàn vắng mặt khỏi kết quả (khác `0`), khiến badge tồn kho ở
    // `DrugPicker.tsx`/`PrescriptionPanel.tsx` (kiểm `onHand !== undefined`) ẩn hẳn thay vì hiện
    // đúng "Hết hàng".
    const neverStockedDrugId = await createDrug(clinicAdminToken, { name: 'Thuốc chưa từng nhập kho' });
    const stockedDrugId = await createDrug(clinicAdminToken, { name: 'Thuốc đã nhập kho' });
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId: stockedDrugId, unitCode: 'VIEN', quantity: 7, unitCost: 100, batchNo: `OHS-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01' }] });
    await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });

    const res = await request(app.getHttpServer())
      .get('/api/v1/inventory/balances/on-hand-summary')
      .set(authed(clinicAdminToken))
      .query({ drugIds: `${neverStockedDrugId},${stockedDrugId}` });
    expect(res.status).toBe(200);
    expect(res.body.data.onHandByDrugId[neverStockedDrugId]).toBe(0);
    expect(res.body.data.onHandByDrugId[stockedDrugId]).toBe(7);
  });

  it('quyền chỉ có stock_receipt.create không Duyệt/Từ chối/Huỷ được (403)', async () => {
    // Vai trò tuỳ biến: sao chép clinic_admin nhưng gỡ stock_receipt.approve — tạo qua API roles.
    const rolesRes = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(clinicAdminToken));
    const clinicAdminRole = rolesRes.body.data.items.find((r: { name: string }) => r.name === 'clinic_admin');
    const matrixRes = await request(app.getHttpServer()).get(`/api/v1/roles/${clinicAdminRole.id}/permissions`).set(authed(clinicAdminToken));

    const newRole = await request(app.getHttpServer()).post('/api/v1/roles').set(authed(clinicAdminToken)).send({ name: `Kho-viên e2e ${randomUUID().slice(0, 6)}` });
    const entries = (matrixRes.body.data.permissions as { permissionId: string; module: string; action: string; dataScope: string; supportedScopes: string[] }[])
      .filter((e) => e.dataScope !== 'none' && !(e.module === 'stock_receipt' && e.action === 'approve'))
      .map((e) => ({ permissionId: e.permissionId, dataScope: e.dataScope }));
    await request(app.getHttpServer()).put(`/api/v1/roles/${newRole.body.data.id}/permissions`).set(authed(clinicAdminToken)).send({ entries, version: newRole.body.data.version });

    const username = `e2e-inv-limited-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId: fixture.tenantA.id, username, passwordHash, fullName: 'Kho viên hạn chế', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await privileged.userRole.create({ data: { tenantId: fixture.tenantA.id, userId: user.id, roleId: newRole.body.data.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantA.id, username, password });
    const limitedToken = login.body.data.accessToken as string;

    const drugId = await createDrug(clinicAdminToken);
    const created = await createReceipt(limitedToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'PERM1', expiryDate: '2027-01-01' }] });
    expect(created.status).toBe(200);

    const approve = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(limitedToken)).send({ version: created.body.data.version });
    expect(approve.status).toBe(403);
  });

  it('cách ly tenant — tenant B không thấy phiếu/tồn/thẻ kho của tenant A', async () => {
    const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc tenant A' });
    const created = await createReceipt(clinicAdminToken, { lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'ISOL1', expiryDate: '2027-01-01' }] });
    await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });

    const getRes = await request(app.getHttpServer()).get(`/api/v1/inventory/receipts/${created.body.data.id}`).set(authed(tenantBAdminToken));
    expect(getRes.status).toBe(404);

    const ledgerRes = await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/ledger`).set(authed(tenantBAdminToken));
    expect(ledgerRes.status).toBe(200);
    expect(ledgerRes.body.data.items).toHaveLength(0);

    const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(tenantBAdminToken)).query({ warehouseId: tenantBWarehouseId });
    expect(balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId)).toBeUndefined();
  });

  /** Retrofit phân quyền theo Khoa/Phòng cho `stock_receipt` (docs/DECISIONS.md #173, đúng khuôn
   * `stock-count-http.spec.ts` — `StockCountService` là bản gốc của cơ chế này). */
  describe('Phân quyền theo Khoa/Phòng (retrofit #173)', () => {
    let deptAId: string;
    let deptAToken: string;
    let deptAUserId: string;
    let deptAWarehouseId: string;
    let otherWarehouseId: string;

    beforeAll(async () => {
      const deptARes = await request(app.getHttpServer()).post('/api/v1/departments').set(authed(clinicAdminToken)).send({ name: `Khoa Dược e2e ${randomUUID().slice(0, 6)}` });
      deptAId = deptARes.body.data.id as string;

      const whARes = await request(app.getHttpServer()).post('/api/v1/warehouses').set(authed(clinicAdminToken)).send({ name: `Kho Khoa A ${randomUUID().slice(0, 6)}`, departmentId: deptAId });
      deptAWarehouseId = whARes.body.data.id as string;
      // Kho KHÔNG thuộc Khoa Dược — dùng kho mặc định seed sẵn của tenant (không có departmentId).
      otherWarehouseId = warehouseId;

      // Vai trò tuỳ biến: sao chép ma trận clinic_admin nhưng ép CẢ 6 quyền stock_receipt.* về scope
      // `department` (đúng cách clinic_admin tự cấu hình qua "Vai trò & Phân quyền").
      const rolesRes = await request(app.getHttpServer()).get('/api/v1/roles').set(authed(clinicAdminToken));
      const clinicAdminRole = rolesRes.body.data.items.find((r: { name: string }) => r.name === 'clinic_admin');
      const matrixRes = await request(app.getHttpServer()).get(`/api/v1/roles/${clinicAdminRole.id}/permissions`).set(authed(clinicAdminToken));
      const newRole = await request(app.getHttpServer()).post('/api/v1/roles').set(authed(clinicAdminToken)).send({ name: `Kho Khoa e2e ${randomUUID().slice(0, 6)}` });
      const entries = (matrixRes.body.data.permissions as { permissionId: string; module: string; action: string; dataScope: string; supportedScopes: string[] }[])
        .filter((e) => e.dataScope !== 'none')
        .map((e) => ({ permissionId: e.permissionId, dataScope: e.module === 'stock_receipt' && e.supportedScopes.includes('department') ? 'department' : e.dataScope }));
      await request(app.getHttpServer()).put(`/api/v1/roles/${newRole.body.data.id}/permissions`).set(authed(clinicAdminToken)).send({ entries, version: newRole.body.data.version });

      const username = `e2e-inv-deptA-${randomUUID()}`;
      const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
      const user = await privileged.userAccount.create({
        data: { tenantId: fixture.tenantA.id, username, passwordHash, fullName: 'Kho viên Khoa A', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
      });
      await privileged.userRole.create({ data: { tenantId: fixture.tenantA.id, userId: user.id, roleId: newRole.body.data.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
      await privileged.userAccount.update({ where: { id: user.id }, data: { departmentId: deptAId } });

      const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId: fixture.tenantA.id, username, password });
      deptAToken = login.body.data.accessToken as string;
      deptAUserId = user.id;
    });

    it('tạo phiếu ở đúng kho của Khoa mình — thành công', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const res = await createReceipt(deptAToken, { warehouseId: deptAWarehouseId, lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'DEPT1', expiryDate: '2027-01-01' }] });
      expect(res.status).toBe(200);
    });

    it('tạo phiếu ở kho NGOÀI Khoa mình — 404 (không phải 403)', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const res = await createReceipt(deptAToken, { warehouseId: otherWarehouseId, lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'DEPT2', expiryDate: '2027-01-01' }] });
      expect(res.status).toBe(404);
    });

    it('xem/duyệt phiếu do clinic_admin (global) tạo ở kho NGOÀI Khoa mình — 404', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const created = await createReceipt(clinicAdminToken, { warehouseId: otherWarehouseId, lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'DEPT3', expiryDate: '2027-01-01' }] });
      expect(created.status).toBe(200);

      const getRes = await request(app.getHttpServer()).get(`/api/v1/inventory/receipts/${created.body.data.id}`).set(authed(deptAToken));
      expect(getRes.status).toBe(404);

      const approveRes = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(deptAToken)).send({ version: created.body.data.version });
      expect(approveRes.status).toBe(404);
    });

    it('danh sách chỉ trả phiếu thuộc kho của Khoa mình', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const ownReceipt = await createReceipt(deptAToken, { warehouseId: deptAWarehouseId, lines: [{ drugId, unitCode: 'VIEN', quantity: 1, unitCost: 100, batchNo: 'DEPT4', expiryDate: '2027-01-01' }] });
      const otherReceipt = await createReceipt(clinicAdminToken, { warehouseId: otherWarehouseId, lines: [{ drugId, unitCode: 'VIEN', quantity: 1, unitCost: 100, batchNo: 'DEPT5', expiryDate: '2027-01-01' }] });

      const listRes = await request(app.getHttpServer()).get('/api/v1/inventory/receipts').set(authed(deptAToken));
      const ids = (listRes.body.data.items as { id: string }[]).map((i) => i.id);
      expect(ids).toContain(ownReceipt.body.data.id);
      expect(ids).not.toContain(otherReceipt.body.data.id);
    });

    it('tự Duyệt được phiếu ở đúng Khoa mình — cộng đúng tồn', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc test Khoa A' });
      const created = await createReceipt(deptAToken, { warehouseId: deptAWarehouseId, lines: [{ drugId, unitCode: 'VIEN', quantity: 9, unitCost: 100, batchNo: 'DEPT6', expiryDate: '2027-01-01' }] });
      const approved = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(deptAToken)).send({ version: created.body.data.version });
      expect(approved.status).toBe(200);
      expect(approved.body.data.status).toBe('POSTED');

      const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId: deptAWarehouseId });
      const row = balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
      expect(row.quantityOnHand).toBe(9);
    });

    it('actor scope department nhưng CHƯA gán Khoa/Phòng → danh sách rỗng, không lỗi', async () => {
      await privileged.userAccount.update({ where: { id: deptAUserId }, data: { departmentId: null } });
      const listRes = await request(app.getHttpServer()).get('/api/v1/inventory/receipts').set(authed(deptAToken));
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.items).toEqual([]);
      // Khôi phục lại Khoa cho các test khác trong cùng file (nếu describe block chạy tuần tự sau đây).
      await privileged.userAccount.update({ where: { id: deptAUserId }, data: { departmentId: deptAId } });
    });
  });

  /** "Phiếu nhập kho mở rộng" (Kho Thuốc GĐ4, docs/DECISIONS.md #170) — loại phiếu `RETURN_FROM_USE`
   * (đúng khuôn PURCHASE/OPENING_BALANCE, không cột đặc thù) + Chiết khấu 2 mode `TOTAL`/`PER_LINE`,
   * chỉ áp cho `receiptType='PURCHASE'`. Xem handoff HANDOFF-KhoThuoc-GD4-Phan3-4-5-2026-09-23.md. */
  describe('Phiếu nhập kho mở rộng — RETURN_FROM_USE + Chiết khấu (docs/DECISIONS.md #170)', () => {
    it('tạo + duyệt + huỷ phiếu RETURN_FROM_USE — hồi quy listForSourceReceipt() đảo đúng tồn', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc hoàn trả từ sử dụng' });
      const created = await createReceipt(clinicAdminToken, {
        receiptType: 'RETURN_FROM_USE',
        supplierId: undefined,
        lines: [{ drugId, unitCode: 'VIEN', quantity: 20, unitCost: 400, batchNo: `RFU-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01' }],
      });
      expect(created.status).toBe(200);
      expect(created.body.data.supplierId).toBeNull();

      const approved = await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: created.body.data.version });
      expect(approved.status).toBe(200);

      const balanceRes = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId });
      expect(balanceRes.body.data.items.find((i: { drugId: string }) => i.drugId === drugId).quantityOnHand).toBe(20);

      const ledgerRes = await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/ledger`).set(authed(clinicAdminToken));
      expect(ledgerRes.body.data.items[0]).toMatchObject({ quantityChange: 20, reason: 'RECEIPT_RETURN_FROM_USE', runningBalance: 20 });

      // Hồi quy: TRƯỚC khi sửa `listForSourceReceipt()`, RECEIPT_RETURN_FROM_USE không nằm trong
      // danh sách reason được đảo ngược → huỷ phiếu ÂM THẦM không hoàn tồn (tồn vẫn giữ nguyên 20
      // thay vì về 0). Nếu bug tái diễn, dòng `expect(row.quantityOnHand).toBe(0)` bên dưới sẽ fail.
      const voided = await request(app.getHttpServer())
        .post(`/api/v1/inventory/receipts/${created.body.data.id}/void`)
        .set(authed(clinicAdminToken))
        .send({ version: approved.body.data.version, reason: 'Ghi nhầm phiếu hoàn trả' });
      expect(voided.status).toBe(200);

      const balanceAfterVoid = await request(app.getHttpServer()).get('/api/v1/inventory/balances').set(authed(clinicAdminToken)).query({ warehouseId });
      const row = balanceAfterVoid.body.data.items.find((i: { drugId: string }) => i.drugId === drugId);
      expect(row === undefined || row.quantityOnHand === 0).toBe(true);
    });

    it('Chiết khấu "Toàn phiếu" (TOTAL) — thành tiền tính đúng ở cả list và detail', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc chiết khấu toàn phiếu' });
      // Tổng tiền hàng = 100 × 1000 = 100_000 → chiết khấu 10% = 10_000 → thành tiền = 90_000.
      const created = await createReceipt(clinicAdminToken, {
        discountType: 'PERCENT',
        discountValue: 10,
        discountReason: 'Chiết khấu theo hợp đồng NCC',
        lines: [{ drugId, unitCode: 'VIEN', quantity: 100, unitCost: 1000, batchNo: `DISC1-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01' }],
      });
      expect(created.status).toBe(200);
      expect(created.body.data.totalAmount).toBe(100_000);
      expect(created.body.data.discountMode).toBe('TOTAL');
      expect(created.body.data.discountAmount).toBe(10_000);
      expect(created.body.data.netAmount).toBe(90_000);

      const detailRes = await request(app.getHttpServer()).get(`/api/v1/inventory/receipts/${created.body.data.id}`).set(authed(clinicAdminToken));
      expect(detailRes.body.data.discountAmount).toBe(10_000);
      expect(detailRes.body.data.netAmount).toBe(90_000);

      const listRes = await request(app.getHttpServer()).get('/api/v1/inventory/receipts').set(authed(clinicAdminToken)).query({ warehouseId });
      const listRow = listRes.body.data.items.find((i: { id: string }) => i.id === created.body.data.id);
      expect(listRow.discountType).toBe('PERCENT');
      expect(listRow.discountValue).toBe(10);
    });

    it('Chiết khấu "Từng dòng" (PER_LINE) — mỗi dòng chiết khấu riêng, tổng khớp', async () => {
      const drugA = await createDrug(clinicAdminToken, { name: 'Thuốc chiết khấu dòng A' });
      const drugB = await createDrug(clinicAdminToken, { name: 'Thuốc chiết khấu dòng B' });
      // Dòng A: 10 × 1000 = 10_000, chiết khấu AMOUNT 1_000 → còn 9_000.
      // Dòng B: 5 × 2000 = 10_000, chiết khấu PERCENT 20% = 2_000 → còn 8_000.
      // Tổng tiền hàng = 20_000, tổng chiết khấu = 3_000, thành tiền = 17_000.
      const created = await createReceipt(clinicAdminToken, {
        lines: [
          { drugId: drugA, unitCode: 'VIEN', quantity: 10, unitCost: 1000, batchNo: `DISC2A-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01', discountType: 'AMOUNT', discountValue: 1000 },
          { drugId: drugB, unitCode: 'VIEN', quantity: 5, unitCost: 2000, batchNo: `DISC2B-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01', discountType: 'PERCENT', discountValue: 20 },
        ],
      });
      expect(created.status).toBe(200);
      expect(created.body.data.totalAmount).toBe(20_000);
      expect(created.body.data.discountMode).toBe('PER_LINE');
      expect(created.body.data.discountAmount).toBe(3_000);
      expect(created.body.data.netAmount).toBe(17_000);

      const lineA = created.body.data.lines.find((l: { drugId: string }) => l.drugId === drugA);
      const lineB = created.body.data.lines.find((l: { drugId: string }) => l.drugId === drugB);
      expect(lineA.discountAmount).toBe(1000);
      expect(lineB.discountAmount).toBe(2000);
    });

    it('Chiết khấu trên loại phiếu KHÁC PURCHASE → 400', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const res = await createReceipt(clinicAdminToken, {
        receiptType: 'OPENING_BALANCE',
        supplierId: undefined,
        discountType: 'PERCENT',
        discountValue: 10,
        discountReason: 'Không hợp lệ',
        lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100 }],
      });
      expect(res.status).toBe(400);
    });

    it('Đặt cả chiết khấu Toàn phiếu VÀ Từng dòng cùng lúc → 400 (loại trừ nhau)', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const res = await createReceipt(clinicAdminToken, {
        discountType: 'PERCENT',
        discountValue: 10,
        discountReason: 'Toàn phiếu',
        lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: 'MIX1', expiryDate: '2027-01-01', discountType: 'AMOUNT', discountValue: 50 }],
      });
      expect(res.status).toBe(400);
    });
  });

  /** "Phiếu xuất gốc" TUỲ CHỌN cho `RETURN_FROM_USE` (docs/DECISIONS.md #195) — chủ dự án hỏi có bắt
   * chọn phiếu xuất/đơn thuốc gốc hay không, xác nhận muốn giữ KHÔNG BẮT BUỘC (sợ không tìm ra
   * phiếu xuất gốc thì không trả được hàng vào kho). Cùng khuôn lỏng `stock_issue.sourceReceiptId`
   * (RETURN_TO_SUPPLIER, #185) — chọn thì lưu để truy nguyên, không chọn vẫn lập phiếu bình thường. */
  describe('"Phiếu xuất gốc" TUỲ CHỌN cho RETURN_FROM_USE (docs/DECISIONS.md #195)', () => {
    let manualDeptId: string;

    beforeAll(async () => {
      const deptRes = await request(app.getHttpServer()).post('/api/v1/departments').set(authed(clinicAdminToken)).send({ name: `Khoa nhận trả hàng e2e ${randomUUID().slice(0, 6)}` });
      manualDeptId = deptRes.body.data.id as string;
    });

    /** Tạo + Duyệt 1 phiếu xuất `INTERNAL_ALLOCATION` (đúng khuôn `stock-issue-http.spec.ts`) để
     * dùng làm "Phiếu xuất gốc" hợp lệ — `drugId` phải có tồn sẵn (KHÔNG quản lý theo lô để đơn giản). */
    async function createPostedInternalAllocationIssue(drugId: string, quantity: number) {
      const created = await request(app.getHttpServer())
        .post('/api/v1/inventory/issues/manual')
        .set(authed(clinicAdminToken))
        .send({ issueType: 'INTERNAL_ALLOCATION', warehouseId, departmentId: manualDeptId, note: 'Cấp cho Khoa test hoàn trả', lines: [{ drugId, quantity }] });
      expect(created.status).toBe(200);
      const approved = await request(app.getHttpServer())
        .post(`/api/v1/inventory/issues/manual/${created.body.data.id}/approve`)
        .set(authed(clinicAdminToken))
        .send({ version: created.body.data.version });
      expect(approved.status).toBe(200);
      return approved.body.data.id as string;
    }

    it('KHÔNG chọn sourceIssueId — vẫn lập được phiếu trả hàng bình thường (không bắt buộc)', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc trả hàng không rõ nguồn' });
      const created = await createReceipt(clinicAdminToken, {
        receiptType: 'RETURN_FROM_USE',
        supplierId: undefined,
        lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 400, batchNo: `NOISSUE-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01' }],
      });
      expect(created.status).toBe(200);
      expect(created.body.data.sourceIssueId).toBeNull();
      expect(created.body.data.sourceIssueNo).toBeNull();
    });

    it('nhập lại vượt số đã xuất theo phiếu xuất gốc → 422 (cộng dồn cả các phiếu hoàn trả Nháp khác); thuốc không có trên phiếu xuất gốc → 422; không chọn phiếu gốc thì không đối chiếu', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc trả hàng có cận trên', isBatchManaged: false });
      const otherDrugId = await createDrug(clinicAdminToken, { name: 'Thuốc khác không thuộc phiếu gốc', isBatchManaged: false });
      const stockUp = await createReceipt(clinicAdminToken, { receiptType: 'OPENING_BALANCE', supplierId: undefined, lines: [{ drugId, unitCode: 'VIEN', quantity: 50, unitCost: 100 }] });
      await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${stockUp.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: stockUp.body.data.version });
      const issueId = await createPostedInternalAllocationIssue(drugId, 10);
      const ret = (quantity: number, id = drugId) =>
        createReceipt(clinicAdminToken, { receiptType: 'RETURN_FROM_USE', supplierId: undefined, sourceIssueId: issueId, lines: [{ drugId: id, unitCode: 'VIEN', quantity, unitCost: 100 }] });

      expect((await ret(11)).status).toBe(422); // vượt 10 ngay từ đầu
      expect((await ret(6)).status).toBe(200); // còn lại 4
      const over = await ret(5); // 6 (nháp trước) + 5 > 10
      expect(over.status).toBe(422);
      expect(over.body.error.message).toContain('còn nhập lại được 4');
      expect((await ret(4)).status).toBe(200); // đủ đúng 10
      expect((await ret(1)).status).toBe(422); // hết
      expect((await ret(1, otherDrugId)).status).toBe(422); // thuốc không có trên phiếu gốc

      // Không chọn phiếu xuất gốc → không đối chiếu được, vẫn lập bình thường (#195: không bắt buộc).
      const free = await createReceipt(clinicAdminToken, { receiptType: 'RETURN_FROM_USE', supplierId: undefined, lines: [{ drugId, unitCode: 'VIEN', quantity: 99, unitCost: 100 }] });
      expect(free.status).toBe(200);
    });

    it('chọn sourceIssueId hợp lệ (phiếu xuất ĐÃ DUYỆT) — lưu đúng, hiện đúng sourceIssueNo ở list và detail', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc trả hàng có nguồn', isBatchManaged: false });
      const stockUp = await createReceipt(clinicAdminToken, { receiptType: 'OPENING_BALANCE', supplierId: undefined, lines: [{ drugId, unitCode: 'VIEN', quantity: 50, unitCost: 100 }] });
      await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${stockUp.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: stockUp.body.data.version });

      const issueId = await createPostedInternalAllocationIssue(drugId, 10);

      const created = await createReceipt(clinicAdminToken, {
        receiptType: 'RETURN_FROM_USE',
        supplierId: undefined,
        sourceIssueId: issueId,
        lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100 }],
      });
      expect(created.status).toBe(200);
      expect(created.body.data.sourceIssueId).toBe(issueId);
      expect(created.body.data.sourceIssueNo).toMatch(/^PXK/);

      const detailRes = await request(app.getHttpServer()).get(`/api/v1/inventory/receipts/${created.body.data.id}`).set(authed(clinicAdminToken));
      expect(detailRes.body.data.sourceIssueId).toBe(issueId);
      expect(detailRes.body.data.sourceIssueNo).toBe(created.body.data.sourceIssueNo);

      const listRes = await request(app.getHttpServer()).get('/api/v1/inventory/receipts').set(authed(clinicAdminToken)).query({ warehouseId });
      const listRow = listRes.body.data.items.find((i: { id: string }) => i.id === created.body.data.id);
      expect(listRow.sourceIssueNo).toBe(created.body.data.sourceIssueNo);
    });

    it('sourceIssueId trên loại phiếu KHÁC RETURN_FROM_USE → 400 (Zod)', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const res = await createReceipt(clinicAdminToken, {
        receiptType: 'OPENING_BALANCE',
        supplierId: undefined,
        sourceIssueId: randomUUID(),
        lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100 }],
      });
      expect(res.status).toBe(400);
    });

    it('sourceIssueId không tồn tại → 422', async () => {
      const drugId = await createDrug(clinicAdminToken);
      const res = await createReceipt(clinicAdminToken, {
        receiptType: 'RETURN_FROM_USE',
        supplierId: undefined,
        sourceIssueId: randomUUID(),
        lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100, batchNo: `BADID-${randomUUID().slice(0, 6)}`, expiryDate: '2027-01-01' }],
      });
      expect(res.status).toBe(422);
    });

    it('sourceIssueId là phiếu xuất CÒN Nháp (chưa Duyệt) → 422', async () => {
      const drugId = await createDrug(clinicAdminToken, { isBatchManaged: false });
      const stockUp = await createReceipt(clinicAdminToken, { receiptType: 'OPENING_BALANCE', supplierId: undefined, lines: [{ drugId, unitCode: 'VIEN', quantity: 20, unitCost: 100 }] });
      await request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${stockUp.body.data.id}/approve`).set(authed(clinicAdminToken)).send({ version: stockUp.body.data.version });
      const draftIssue = await request(app.getHttpServer())
        .post('/api/v1/inventory/issues/manual')
        .set(authed(clinicAdminToken))
        .send({ issueType: 'INTERNAL_ALLOCATION', warehouseId, departmentId: manualDeptId, note: 'Chưa duyệt', lines: [{ drugId, quantity: 5 }] });
      expect(draftIssue.status).toBe(200);

      const res = await createReceipt(clinicAdminToken, {
        receiptType: 'RETURN_FROM_USE',
        supplierId: undefined,
        sourceIssueId: draftIssue.body.data.id,
        lines: [{ drugId, unitCode: 'VIEN', quantity: 5, unitCost: 100 }],
      });
      expect(res.status).toBe(422);
    });
  });

  describe('#297 GĐ2 — Ngày sản xuất của lô', () => {
    const approve = (id: string, version: number) =>
      request(app.getHttpServer()).post(`/api/v1/inventory/receipts/${id}/approve`).set(authed(clinicAdminToken)).send({ version });
    const batchesOf = async (drugId: string) =>
      (await request(app.getHttpServer()).get(`/api/v1/inventory/drugs/${drugId}/balances`).set(authed(clinicAdminToken))).body.data as {
        totalQuantityOnHand: number;
        items: { batchNo: string; manufactureDate: string | null; expiryDate: string | null; quantityOnHand: number }[];
      };
    const line = (drugId: string, batchNo: string, extra: Record<string, unknown> = {}) => ({ drugId, unitCode: 'VIEN', quantity: 10, unitCost: 100, batchNo, ...extra });

    it('lập phiếu có Ngày SX → phiếu trả đúng, Duyệt xong lô lưu Ngày SX, hiện ở Tồn theo lô và Cảnh báo hạn dùng', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc có ngày sản xuất' });
      const batchNo = `MF-${randomUUID().slice(0, 6)}`;
      const created = await createReceipt(clinicAdminToken, { lines: [line(drugId, batchNo, { manufactureDate: '2019-01-01', expiryDate: '2020-01-01' })] });
      expect(created.status).toBe(200);
      expect(created.body.data.lines[0].manufactureDate).toBe('2019-01-01');

      expect((await approve(created.body.data.id, created.body.data.version)).status).toBe(200);
      const batches = await batchesOf(drugId);
      expect(batches.items[0]).toMatchObject({ batchNo, manufactureDate: '2019-01-01', expiryDate: '2020-01-01' });

      const warnings = await request(app.getHttpServer()).get('/api/v1/inventory/expiry-warnings').set(authed(clinicAdminToken)).query({ warehouseId });
      expect(warnings.body.data.items.find((i: { drugId: string }) => i.drugId === drugId)).toMatchObject({ manufactureDate: '2019-01-01', expiryDate: '2020-01-01' });
    });

    it('không nhập Ngày SX → null ở mọi nơi (hành vi cũ không đổi)', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc không ngày sản xuất' });
      const created = await createReceipt(clinicAdminToken, { lines: [line(drugId, `NM-${randomUUID().slice(0, 6)}`, { expiryDate: '2027-01-01' })] });
      expect(created.body.data.lines[0].manufactureDate).toBeNull();
      await approve(created.body.data.id, created.body.data.version);
      expect((await batchesOf(drugId)).items[0]!.manufactureDate).toBeNull();
    });

    it('Ngày SX sau hôm nay, bằng hoặc sau hạn dùng → 422 từ lúc lập Nháp, kèm tên mặt hàng; trước hạn dùng hoặc không có hạn dùng thì lưu được', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc kiểm ngày sản xuất' });
      const tomorrow = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      const tryLine = (extra: Record<string, unknown>) => createReceipt(clinicAdminToken, { lines: [line(drugId, 'KT1', extra)] });

      const future = await tryLine({ manufactureDate: tomorrow, expiryDate: '2099-01-01' });
      expect(future.status).toBe(422);
      expect(future.body.error.message).toContain('Thuốc kiểm ngày sản xuất');
      expect(future.body.error.message).toContain('không được sau hôm nay');

      const equal = await tryLine({ manufactureDate: '2026-05-01', expiryDate: '2026-05-01' });
      expect(equal.status).toBe(422);
      expect(equal.body.error.message).toContain('phải trước hạn dùng');
      expect((await tryLine({ manufactureDate: '2026-05-02', expiryDate: '2026-05-01' })).status).toBe(422);

      expect((await tryLine({ manufactureDate: '2026-05-01', expiryDate: '2029-05-01' })).status).toBe(200);
      expect((await tryLine({ manufactureDate: '2026-05-01' })).status).toBe(200);
      // Sai định dạng ngày → 400 (Zod).
      expect((await tryLine({ manufactureDate: '01/05/2026' })).status).toBe(400);
    });

    it('nhập lại cùng số lô: cùng Ngày SX thì cộng tồn; khác Ngày SX thì CHẶN lúc Duyệt, báo rõ cả hai ngày, tồn không đổi', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc lô lệch ngày sản xuất' });
      const batchNo = `LD-${randomUUID().slice(0, 6)}`;
      const first = await createReceipt(clinicAdminToken, { lines: [line(drugId, batchNo, { manufactureDate: '2026-03-01', expiryDate: '2029-03-01' })] });
      await approve(first.body.data.id, first.body.data.version);

      const same = await createReceipt(clinicAdminToken, { lines: [line(drugId, batchNo, { manufactureDate: '2026-03-01', expiryDate: '2029-03-01' })] });
      expect((await approve(same.body.data.id, same.body.data.version)).status).toBe(200);
      expect((await batchesOf(drugId)).totalQuantityOnHand).toBe(20);

      const other = await createReceipt(clinicAdminToken, { lines: [line(drugId, batchNo, { manufactureDate: '2026-03-15', expiryDate: '2029-03-01' })] });
      expect(other.status).toBe(200); // lập Nháp được — chỉ chặn khi Duyệt (lúc đó mới biết lô đã có)
      const blocked = await approve(other.body.data.id, other.body.data.version);
      expect(blocked.status).toBe(422);
      expect(blocked.body.error.message).toContain(batchNo);
      expect(blocked.body.error.message).toContain('01/03/2026');
      expect(blocked.body.error.message).toContain('15/03/2026');
      const after = await batchesOf(drugId);
      expect(after.totalQuantityOnHand).toBe(20);
      expect(after.items[0]!.manufactureDate).toBe('2026-03-01');
      expect((await request(app.getHttpServer()).get(`/api/v1/inventory/receipts/${other.body.data.id}`).set(authed(clinicAdminToken))).body.data.status).toBe('DRAFT');
    });

    it('lô cũ CHƯA có Ngày SX mà dòng nhập có → điền vào; dòng nhập không có Ngày SX thì giữ nguyên ngày đã có', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc điền ngày sản xuất' });
      const batchNo = `FL-${randomUUID().slice(0, 6)}`;
      const first = await createReceipt(clinicAdminToken, { lines: [line(drugId, batchNo, { expiryDate: '2029-03-01' })] });
      await approve(first.body.data.id, first.body.data.version);
      expect((await batchesOf(drugId)).items[0]!.manufactureDate).toBeNull();

      const fill = await createReceipt(clinicAdminToken, { lines: [line(drugId, batchNo, { manufactureDate: '2026-04-01', expiryDate: '2029-03-01' })] });
      expect((await approve(fill.body.data.id, fill.body.data.version)).status).toBe(200);
      expect((await batchesOf(drugId)).items[0]!.manufactureDate).toBe('2026-04-01');

      const keep = await createReceipt(clinicAdminToken, { lines: [line(drugId, batchNo, { expiryDate: '2029-03-01' })] });
      expect((await approve(keep.body.data.id, keep.body.data.version)).status).toBe(200);
      const batches = await batchesOf(drugId);
      expect(batches.items[0]!.manufactureDate).toBe('2026-04-01');
      expect(batches.totalQuantityOnHand).toBe(30);
    });

    it('CSDL chặn cứng Ngày SX không trước hạn dùng (kể cả khi ghi thẳng, không qua máy chủ)', async () => {
      const drugId = await createDrug(clinicAdminToken, { name: 'Thuốc chốt chặn CSDL' });
      const created = await createReceipt(clinicAdminToken, { lines: [line(drugId, 'DB1', { expiryDate: '2029-03-01' })] });
      await expect(
        privileged.$executeRawUnsafe(`UPDATE stock_receipt_line SET manufacture_date = '2030-01-01' WHERE receipt_id = '${created.body.data.id}'`),
      ).rejects.toThrow();
    });

    it('xuất Excel Cảnh báo hạn dùng có cột "Ngày SX"', async () => {
      const res = await request(app.getHttpServer())
        .get('/api/v1/inventory/balances/export')
        .set(authed(clinicAdminToken))
        .query({ warehouseId })
        .buffer(true)
        .parse((r, cb) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => cb(null, Buffer.concat(chunks)));
        });
      expect(res.status).toBe(200);
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(res.body as unknown as ExcelJS.Buffer);
      const sheet = wb.getWorksheet('Cảnh báo hạn dùng')!;
      let headerRow: string[] = [];
      sheet.eachRow((row) => {
        const values = (row.values as unknown[]).slice(1).map((v) => String(v ?? ''));
        if (values.includes('Số lô') && values.includes('Hạn dùng')) headerRow = values;
      });
      expect(headerRow.indexOf('Ngày SX')).toBe(headerRow.indexOf('Kho') + 1);
      expect(headerRow.indexOf('Hạn dùng')).toBe(headerRow.indexOf('Ngày SX') + 1);
    });
  });
});
