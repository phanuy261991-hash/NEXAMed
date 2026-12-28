import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import type { ListReturnableIssueLinesResponse } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';

const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };

/** Tìm phiếu xuất gốc cho phiếu nhập hoàn trả và quy tắc bắt buộc với thuốc phải kiểm soát (docs/DECISIONS.md #358). */
describe('HTTP e2e — phiếu xuất gốc của phiếu nhập hoàn trả', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantId: string;
  let branchA: string;
  let adminToken: string;
  let warehouseId: string;
  let emergency: string;
  const drug = { morphine: '', plain: '' };
  const lot: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function ok(res: request.Response) {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  }
  const refused = (res: request.Response) => [res.status, res.body.error?.code];
  const post = (url: string, body: object, token = adminToken) => http().post(`/api/v1/inventory${url}`).set(authed(token)).send(body);
  const search = (q = '', over: Record<string, string> = {}, token = adminToken) =>
    http().get('/api/v1/inventory/receipts/returnable-issue-lines').query({ warehouseId, ...(q ? { q } : {}), ...over }).set(authed(token));
  const find = async (q: string, over: Record<string, string> = {}) => ((await ok(await search(q, over))) as ListReturnableIssueLinesResponse).items;

  async function createUser(tid: string, roleId: string, department?: string) {
    const username = `pg-${randomUUID()}`;
    const user = await privileged.userAccount.create({ data: { tenantId: tid, username, passwordHash: await argon2.hash('Test@12345', { type: argon2.argon2id }), fullName: 'Người dùng e2e', departmentId: department, ...audit } });
    await privileged.userRole.create({ data: { tenantId: tid, userId: user.id, roleId, ...audit } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId: tid, username, password: 'Test@12345' });
    return login.body.data.accessToken as string;
  }
  const roleOf = async (tid: string, name: string) => (await privileged.role.findFirstOrThrow({ where: { tenantId: tid, name } })).id;

  const approveReceipt = (r: { id: string; version: number }) => post(`/receipts/${r.id}/approve`, { version: r.version });
  /** Phiếu nhập hoàn trả ở trạng thái Nháp. */
  const giveBack = (sourceIssueId: string | undefined, drugId: string, quantity: number, over: object = {}) =>
    post('/receipts', { warehouseId, receiptType: 'RETURN_FROM_USE', sourceIssueId, lines: [{ drugId, unitCode: 'VIEN', quantity, unitCost: 1000, batchNo: 'L-A', expiryDate: '2099-01-01', ...over }] });
  /** Phiếu xuất đã duyệt cho Khoa Cấp cứu. */
  async function allocate(lines: { drugId: string; batchId: string; quantity: number }[], over: object = {}) {
    const draft = await ok(await post('/issues/manual', { issueType: 'INTERNAL_ALLOCATION', warehouseId, departmentId: emergency, note: 'Cấp tủ trực', lines, ...over }));
    return ok(await post(`/issues/manual/${draft.id}/approve`, { version: draft.version }));
  }
  async function visit(fullName: string) {
    const patient = await privileged.patient.create({ data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName, dob: new Date('1963-01-01'), gender: 'male', phone: '0900000002', ...audit } });
    return privileged.encounter.create({ data: { tenantId, branchId: branchA, patientId: patient.id, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), departmentId: emergency, insuranceSnapshot: {}, ...audit } });
  }
  async function issueRow(data: object, drugId: string, batchId: string, quantity: number) {
    const issue = await privileged.stockIssue.create({ data: { tenantId, warehouseId, issueNo: `PXK-${randomUUID().slice(0, 8)}`, occurredAt: new Date(), ...data, ...audit } });
    await privileged.stockIssueLine.create({ data: { tenantId, issueId: issue.id, drugId, batchId, quantity, unitCost: 1000n, sellPrice: 5000n, lineAmount: 5000n * BigInt(quantity), ...audit } });
    return issue;
  }
  /** Phiếu phát thuốc cho người bệnh. */
  async function sell(fullName: string, drugId: string, batchId: string, quantity: number) {
    const rx = await privileged.prescription.create({ data: { tenantId, encounterId: (await visit(fullName)).id, ...audit } });
    return issueRow({ issueType: 'RETAIL_SALE', prescriptionId: rx.id }, drugId, batchId, quantity);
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
    fixture = await createTwoTenantFixture(privileged, 'PhieuGoc e2e');
    tenantId = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantId);
    adminToken = await createUser(tenantId, await roleOf(tenantId, 'clinic_admin'));
    emergency = (await ok(await http().post('/api/v1/departments').set(authed(adminToken)).send({ name: 'Khoa Cấp cứu e2e' }))).id;
    warehouseId = (await privileged.warehouse.findFirstOrThrow({ where: { tenantId, branchId: branchA, deletedAt: null } })).id;
    const make = async (name: string, data: object = {}) =>
      (await privileged.drug.create({ data: { tenantId, code: `T-${randomUUID().slice(0, 8)}`, name, activeIngredient: name, baseUnitCode: 'VIEN', isBatchManaged: true, defaultSellPrice: 5000n, ...data, ...audit } })).id;
    drug.morphine = await make('Morphin 10mg', { controlType: 'NARCOTIC' });
    drug.plain = await make('Đường glucose 5%');
    await privileged.drugUnit.create({ data: { tenantId, drugId: drug.plain, unitCode: 'VI', sortOrder: 0, factorToUnitBelow: 10, ...audit } });
    const opening = await ok(
      await post('/receipts', {
        warehouseId,
        receiptType: 'OPENING_BALANCE',
        lines: [drug.morphine, drug.plain].flatMap((drugId) => ['L-A', 'L-B'].map((batchNo) => ({ drugId, unitCode: 'VIEN', quantity: 1000, unitCost: 1000, batchNo, expiryDate: '2099-01-01', manufactureDate: '2026-01-01' }))),
      }),
    );
    await ok(await approveReceipt(opening));
    for (const b of await privileged.inventoryBatch.findMany({ where: { tenantId } })) lot[`${b.drugId}|${b.batchNo}`] = b.id;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  const lotOf = (drugId: string, batchNo: string) => lot[`${drugId}|${batchNo}`]!;
  const line = (drugId: string, batchNo: string, quantity: number) => ({ drugId, batchId: lotOf(drugId, batchNo), quantity });

  it('tìm theo tên thuốc không dấu, số lô, khoa, người bệnh, mã phiếu; đủ dữ liệu để điền sẵn', async () => {
    const issue = await allocate([line(drug.plain, 'L-A', 20), line(drug.plain, 'L-B', 5)]);
    const sold = await sell('Trần Thị Mỹ Hạnh', drug.plain, lotOf(drug.plain, 'L-A'), 7);
    const own = (items: { issueId: string; batchNo: string | null }[]) => items.filter((i) => i.issueId === issue.id).map((i) => i.batchNo);

    expect(own(await find('duong glucose'))).toEqual(['L-A', 'L-B']);
    expect(own(await find('khoa cap cuu L-b'))).toEqual(['L-B']);
    expect(own(await find(issue.issueNo.toLowerCase()))).toEqual(['L-A', 'L-B']);
    expect((await find('my hanh')).map((i) => i.issueId)).toEqual([sold.id]);
    expect(await find('khong co gi khop')).toEqual([]);
    // Ký tự đại diện của SQL là chữ thường, không khớp bừa.
    expect(await find('glu%ose')).toEqual([]);
    expect((await find('duong glucose'))[0]!.issueId).toBe(sold.id);
    expect((await find(issue.issueNo))[0]).toMatchObject({
      issueType: 'INTERNAL_ALLOCATION', departmentName: 'Khoa Cấp cứu e2e', patientName: null, drugId: drug.plain, isBatchManaged: true, baseUnitCode: 'VIEN',
      batchNo: 'L-A', expiryDate: '2099-01-01', manufactureDate: '2026-01-01', unitCost: 1000, issuedQuantity: 20, returnableQuantity: 20,
    });
  });

  it('còn trả được: trừ theo lô, quy đổi đơn vị, tính cả phiếu Nháp, bỏ phiếu đang sửa, trả hết thì ẩn', async () => {
    const issue = await allocate([line(drug.plain, 'L-A', 20), line(drug.plain, 'L-B', 20)]);
    const left = async (over = {}) => (await find(issue.issueNo, over)).map((i) => [i.batchNo, i.returnableQuantity]);
    const first = await ok(await giveBack(issue.id, drug.plain, 1, { unitCode: 'VI' }));
    expect(await left()).toEqual([['L-A', 10], ['L-B', 20]]);
    expect(await left({ excludeReceiptId: first.id })).toEqual([['L-A', 20], ['L-B', 20]]);
    // Lô gõ khác với lô đã xuất vẫn trừ vào tổng của thuốc.
    await ok(await giveBack(issue.id, drug.plain, 25, { batchNo: 'L-LA' }));
    expect(await left()).toEqual([['L-A', 5], ['L-B', 5]]);
    await ok(await giveBack(issue.id, drug.plain, 5, { batchNo: 'L-B' }));
    expect(await left()).toEqual([]);
    expect((await giveBack(issue.id, drug.plain, 1)).status).toBe(422);
  });

  it('phiếu Nháp, đã huỷ, xuất huỷ không hiện; báo khi còn nhiều kết quả', async () => {
    const q = async (no: string) => (await find(no)).length;
    const draft = await ok(await post('/issues/manual', { issueType: 'INTERNAL_ALLOCATION', warehouseId, departmentId: emergency, note: 'Nháp', lines: [line(drug.plain, 'L-A', 1)] }));
    const writeOff = await allocate([line(drug.plain, 'L-A', 1)], { issueType: 'WRITE_OFF', departmentId: undefined });
    const voided = await allocate([line(drug.plain, 'L-A', 1)]);
    expect(await q(voided.issueNo)).toBe(1);
    await ok(await post(`/issues/${voided.id}/void`, { version: voided.version, reason: 'Nhầm' }));
    expect([await q(draft.issueNo), await q(writeOff.issueNo), await q(voided.issueNo)]).toEqual([0, 0, 0]);

    await allocate([line(drug.plain, 'L-A', 1), line(drug.plain, 'L-B', 1)]);
    const page = await ok(await search('glucose', { limit: '1' }));
    expect([page.items.length, page.hasMore]).toEqual([1, true]);
  });

  it('thuốc gây nghiện: bắt buộc phiếu cấp cho khoa phòng hoặc dịch vụ; phiếu phát cho người bệnh không hiện và bị chặn', async () => {
    const issue = await allocate([line(drug.morphine, 'L-A', 20), line(drug.plain, 'L-A', 3)]);
    const sold = await sell('Lê Văn Ung', drug.morphine, lotOf(drug.morphine, 'L-A'), 10);
    expect((await find('morphin')).map((i) => i.issueId)).toEqual([issue.id]);

    const none = await giveBack(undefined, drug.morphine, 1);
    expect(refused(none)).toEqual([422, 'SOURCE_ISSUE_REQUIRED']);
    expect(none.body.error.message).toContain('Morphin 10mg');
    expect(refused(await giveBack(sold.id, drug.morphine, 1))).toEqual([422, 'CONTROLLED_DRUG_RESTOCK_NOT_ALLOWED']);
    const writeOff = await allocate([line(drug.morphine, 'L-A', 2)], { issueType: 'WRITE_OFF', departmentId: undefined });
    expect(refused(await giveBack(writeOff.id, drug.morphine, 1))).toEqual([422, 'SOURCE_ISSUE_REQUIRED']);
    // Thuốc thường vẫn để trống được (#195).
    const plain = await ok(await giveBack(undefined, drug.plain, 1));
    const swapped = await http().patch(`/api/v1/inventory/receipts/${plain.id}`).set(authed(adminToken)).send({ warehouseId, receiptType: 'RETURN_FROM_USE', version: plain.version, lines: [{ drugId: drug.morphine, unitCode: 'VIEN', quantity: 1, unitCost: 1000, batchNo: 'L-A', expiryDate: '2099-01-01' }] });
    expect(refused(swapped)).toEqual([422, 'SOURCE_ISSUE_REQUIRED']);

    const back = await ok(await giveBack(issue.id, drug.morphine, 5));
    const onHand = async () => (await privileged.stockBalance.aggregate({ where: { tenantId, drugId: drug.morphine }, _sum: { quantityOnHand: true } }))._sum.quantityOnHand!;
    const before = await onHand();
    await ok(await approveReceipt(back));
    expect(await onHand()).toBe(before + 5);
    expect((await find(`morphin ${issue.issueNo}`))[0]!.returnableQuantity).toBe(15);
  });

  it('dùng theo dịch vụ: hiện tên người bệnh và cho nhập lại', async () => {
    const encounter = await visit('Phạm Thị Dịch Vụ');
    const item = await privileged.encounterServiceItem.create({ data: { tenantId, encounterId: encounter.id, examTypeCode: 'KHAM', examTypeName: 'Tiểu phẫu', ...audit } });
    const issue = await issueRow({ issueType: 'SERVICE_CONSUMPTION', encounterId: encounter.id, encounterServiceItemId: item.id, performedBy: SYSTEM_TEST_ACTOR }, drug.morphine, lotOf(drug.morphine, 'L-B'), 2);
    expect((await find('dich vu'))[0]).toMatchObject({ issueId: issue.id, issueType: 'SERVICE_CONSUMPTION', patientName: 'Phạm Thị Dịch Vụ', returnableQuantity: 2 });
    await ok(await giveBack(issue.id, drug.morphine, 1, { batchNo: 'L-B' }));
  });

  it('bản Nháp lập từ trước khi có quy tắc: không duyệt được', async () => {
    const plain = await ok(await giveBack(undefined, drug.plain, 1));
    await privileged.stockReceiptLine.updateMany({ where: { receiptId: plain.id }, data: { drugId: drug.morphine } });
    expect(refused(await approveReceipt(plain))).toEqual([422, 'SOURCE_ISSUE_REQUIRED']);
  });

  it('phiếu xuất đã có hàng trả lại thì không huỷ được, bỏ phiếu nhập rồi thì được', async () => {
    const issue = await allocate([line(drug.plain, 'L-A', 10)]);
    const back = await ok(await giveBack(issue.id, drug.plain, 4));
    const cancel = () => post(`/issues/${issue.id}/void`, { version: issue.version, reason: 'Xuất nhầm' });
    const blocked = await cancel();
    expect(refused(blocked)).toEqual([409, 'STOCK_ISSUE_VOID_NOT_ALLOWED']);
    expect(blocked.body.error.message).toContain(back.receiptNo);
    await ok(await post(`/receipts/${back.id}/reject`, { version: back.version, reason: 'Lập nhầm' }));
    await ok(await cancel());
  });

  it('cách ly: công ty khác, chi nhánh khác, Khoa khác, không có quyền lập phiếu', async () => {
    const issue = await allocate([line(drug.plain, 'L-A', 1)]);
    expect((await search('', {}, await createUser(fixture.tenantB.id, await roleOf(fixture.tenantB.id, 'clinic_admin')))).status).toBe(404);
    expect((await search('', {}, await createUser(tenantId, await roleOf(tenantId, 'receptionist')))).status).toBe(403);
    expect((await http().get('/api/v1/inventory/receipts/returnable-issue-lines').query({ warehouseId })).status).toBe(401);

    const warehouse = (name: string, data: object) => privileged.warehouse.create({ data: { tenantId, code: `K-${randomUUID().slice(0, 6)}`, name, ...audit, ...data } as never });
    // Quyền lập phiếu theo Khoa: chỉ kho của Khoa mình.
    const permission = await privileged.permission.findFirstOrThrow({ where: { module: 'stock_receipt', action: 'create' } });
    const role = await privileged.role.create({ data: { tenantId, name: `Thủ kho khoa ${randomUUID().slice(0, 6)}`, ...audit } });
    await privileged.rolePermission.create({ data: { tenantId, roleId: role.id, permissionId: permission.id, dataScope: 'department', ...audit } });
    const own = await warehouse('Tủ trực cấp cứu', { branchId: branchA, departmentId: emergency });
    const keeper = await createUser(tenantId, role.id, emergency);
    expect((await search('', {}, keeper)).status).toBe(404);
    expect((await ok(await search('', { warehouseId: own.id }, keeper))).items).toEqual([]);
    expect((await search('', { warehouseId: own.id }, await createUser(tenantId, role.id))).status).toBe(404);

    // Chi nhánh thứ hai tạo sau cùng: có nó thì tài khoản mới phải chọn chi nhánh lúc đăng nhập.
    const branch2 = await privileged.branch.create({ data: { tenantId, code: `CN-${randomUUID().slice(0, 6)}`, name: 'Chi nhánh 2', ...audit } });
    const other = await warehouse('Kho chi nhánh 2', { branchId: branch2.id });
    expect((await search('', { warehouseId: other.id })).status).toBe(404);

    // Kho chuyển sang chi nhánh khác thì phiếu của kho đó cũng không đọc được.
    await privileged.warehouse.update({ where: { id: warehouseId }, data: { branchId: branch2.id } });
    try {
      expect((await search(issue.issueNo)).status).toBe(404);
    } finally {
      await privileged.warehouse.update({ where: { id: warehouseId }, data: { branchId: branchA } });
    }
  });
});
