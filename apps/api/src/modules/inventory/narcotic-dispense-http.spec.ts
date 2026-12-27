import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { addDaysToDateString, getVietnamDateString } from '@nexamed/core';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';

const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
const today = () => getVietnamDateString(new Date());
const plus = (days: number) => addDaysToDateString(today(), days)!;
const at = (days: number) => `${plus(days)}T03:00:00.000Z`;
const ID_NO = '079063000123';
const PRICE = 5000;

/** Quầy thuốc phát đơn “N” theo đợt (Thông tư 26/2025, Đợt 3 lát 5): đúng đợt, đúng số lượng, người nhận, lý do phát ngoài ngày. */
describe('HTTP e2e — phát thuốc đơn N theo đợt', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantId: string;
  let branchA: string;
  let departmentId: string;
  let doctorId: string;
  let doctorToken: string;
  let adminToken: string;
  let warehouseId: string;
  let secondWarehouseId: string;
  const drug = { narcotic: '', plain: '' };

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  async function ok(res: request.Response) {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  }
  const post = (url: string, body: object, token = adminToken) => http().post(`/api/v1${url}`).set(authed(token)).send(body);
  const put = (url: string, body: object, token = doctorToken) => http().put(`/api/v1${url}`).set(authed(token)).send(body);
  const get = (url: string, token = adminToken) => http().get(`/api/v1${url}`).set(authed(token));

  async function createUser(tid: string, roleName: string) {
    const username = `pn-${roleName}-${randomUUID()}`;
    const user = await privileged.userAccount.create({ data: { tenantId: tid, username, passwordHash: await argon2.hash('Test@12345', { type: argon2.argon2id }), fullName: `User ${roleName}`, licenseNo: '001', ...audit } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId: tid, name: roleName } });
    await privileged.userRole.create({ data: { tenantId: tid, userId: user.id, roleId: role.id, ...audit } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId: tid, username, password: 'Test@12345' });
    return { id: user.id, token: login.body.data.accessToken as string };
  }

  const rxLine = (drugId: string, durationDays: number, doseEvening = 1) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays });

  /** Đơn đã ký của người bệnh ung thư; đợt 1 bắt đầu hôm nay. */
  async function signed(items: object[]) {
    const patient = await privileged.patient.create({ data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân e2e', dob: new Date('1963-01-01'), gender: 'male', phone: '0900000002', addressJson: { street: '15 Lý Thường Kiệt' }, ...audit } });
    const encounter = await privileged.encounter.create({
      data: { tenantId, branchId: branchA, patientId: patient.id, doctorId, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), departmentId, insuranceSnapshot: {}, ...audit },
    });
    await privileged.diagnosis.create({ data: { tenantId, encounterId: encounter.id, icd10Code: 'C34.9', type: 'PRIMARY', ...audit } });
    const base = `/encounters/${encounter.id}/prescription`;
    await ok(await put(`${base}-items`, { items }));
    await ok(await put(`${base}/narcotic-commitment`, { signerType: 'PATIENT', signerName: 'Trần Văn Nam', signerIdNo: '079063000000', signedDate: today(), signedCopyReceived: true }));
    const draft = await ok(await put(`${base}/required-info`, { treatmentTermN: 'LONG_TERM' }));
    const rx = await ok(await post(`${base}/sign`, { version: draft.version }, doctorToken));
    return { encounterId: encounter.id, patientCode: patient.patientCode, rx };
  }

  const statusOf = async (prescriptionId: string, token = adminToken) => ok(await get(`/inventory/prescriptions/${prescriptionId}/dispense-status?warehouseId=${warehouseId}`, token));
  type Line = { prescriptionItemId: string | null; drugId: string; batchId: string | null; quantity: number };
  /** Dòng phát đúng số lượng của một đợt, lấy lô gợi ý đầu tiên. */
  async function courseLines(prescriptionId: string, no: number): Promise<Line[]> {
    const status = await statusOf(prescriptionId);
    return status.narcoticCourses.find((c: { no: number }) => c.no === no).lines.map((l: { prescriptionItemId: string; quantity: number }) => {
      const stock = status.lines.find((s: { prescriptionItemId: string }) => s.prescriptionItemId === l.prescriptionItemId);
      return { prescriptionItemId: l.prescriptionItemId, drugId: stock.drugId, batchId: stock.suggestedBatches[0].batchId, quantity: l.quantity };
    });
  }
  const recipient = (courseNo: number, over: object = {}) => ({ courseNo, recipientName: 'Trần Thị Lan', recipientIdNo: ID_NO, recipientRelation: 'Vợ', ...over });
  const issue = (prescriptionId: string, lines: Line[], narcotic?: object, over: object = {}, token = adminToken) => post('/inventory/issues', { prescriptionId, warehouseId, lines, ...(narcotic ? { narcotic } : {}), ...over }, token);
  const dispense = async (prescriptionId: string, no: number, over: object = {}, body: object = {}) => issue(prescriptionId, await courseLines(prescriptionId, no), recipient(no, over), body);

  async function receive(warehouse: string, drugIds: string[]) {
    const receipt = await ok(await post('/inventory/receipts', { warehouseId: warehouse, receiptType: 'OPENING_BALANCE', lines: drugIds.map((drugId) => ({ drugId, unitCode: 'VIEN', quantity: 1000, unitCost: 1000, batchNo: `L-${randomUUID().slice(0, 6)}`, expiryDate: '2099-01-01' })) }));
    await ok(await post(`/inventory/receipts/${receipt.id}/approve`, { version: receipt.version }));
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
    fixture = await createTwoTenantFixture(privileged, 'PhatN e2e');
    tenantId = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantId);
    departmentId = (await privileged.department.findFirstOrThrow({ where: { tenantId, deletedAt: null } })).id;
    ({ id: doctorId, token: doctorToken } = await createUser(tenantId, 'doctor'));
    adminToken = (await createUser(tenantId, 'clinic_admin')).token;
    const make = async (name: string, data: object = {}) =>
      (await privileged.drug.create({ data: { tenantId, code: `T-${randomUUID().slice(0, 8)}`, name, activeIngredient: name, baseUnitCode: 'VIEN', isBatchManaged: true, defaultSellPrice: BigInt(PRICE), ...data, ...audit } })).id;
    drug.narcotic = await make('Morphin 10mg', { controlType: 'NARCOTIC', isPrescriptionOnly: false });
    drug.plain = await make('Paracetamol 500mg');
    warehouseId = (await privileged.warehouse.findFirstOrThrow({ where: { tenantId, branchId: branchA, deletedAt: null } })).id;
    secondWarehouseId = (await privileged.warehouse.create({ data: { tenantId, branchId: branchA, code: `K2-${randomUUID().slice(0, 6)}`, name: 'Kho 2', ...audit } })).id;
    await receive(warehouseId, [drug.narcotic, drug.plain]);
    await receive(secondWarehouseId, [drug.narcotic]);
    await ok(await put('/clinic-settings/narcotic-prescription', { enabled: true, addUserIds: [doctorId], removeUserIds: [] }, adminToken));
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('phát lần lượt từng đợt, đúng số lượng, tính tiền theo số phát thật; ngoài ngày phải có lý do', async () => {
    const { rx, encounterId, patientCode } = await signed([rxLine(drug.narcotic, 30), rxLine(drug.plain, 10)]);
    const before = await statusOf(rx.id);
    expect(before.narcoticCourses.map((c: { no: number; pickupTiming: string; issue: unknown; lines: { quantity: number; unitCode: string }[] }) => [c.no, c.pickupTiming, c.issue, c.lines[0]!.quantity, c.lines[0]!.unitCode])).toEqual([
      [1, 'ON_TIME', null, 20, 'VIEN'],
      [2, 'EARLY', null, 20, 'VIEN'],
      [3, 'EARLY', null, 20, 'VIEN'],
    ]);

    const lines = await courseLines(rx.id, 1);
    // Không gửi đợt: chặn cả khi gửi như hàng mua ngoài đơn.
    expect((await issue(rx.id, lines)).status).toBe(400);
    expect((await issue(rx.id, [{ ...lines[0]!, prescriptionItemId: null }])).status).toBe(400);
    // Thiếu người nhận, số giấy tờ sai, đợt không có.
    for (const over of [{ recipientName: ' ' }, { recipientIdNo: '12 34' }, { recipientIdNo: '' }, { courseNo: 4 }]) expect((await issue(rx.id, lines, recipient(1, over))).status, JSON.stringify(over)).toBe(400);
    // Sai số lượng, kèm hàng khác.
    expect((await issue(rx.id, [{ ...lines[0]!, quantity: 19 }], recipient(1))).status).toBe(422);
    const plainLine = before.lines.find((l: { drugId: string }) => l.drugId === drug.plain);
    const plain: Line = { prescriptionItemId: plainLine.prescriptionItemId, drugId: drug.plain, batchId: plainLine.suggestedBatches[0].batchId, quantity: 20 };
    expect((await issue(rx.id, [...lines, plain], recipient(1))).status).toBe(422);
    // Chưa phát đợt 1 thì chưa phát được đợt 2.
    const skipped = await dispense(rx.id, 2, { offScheduleReason: 'Đi xa' });
    expect([skipped.status, skipped.body.error.message]).toEqual([409, 'Chưa phát đợt 1. Các đợt phát lần lượt.']);
    expect(await privileged.stockIssue.count({ where: { tenantId, prescriptionId: rx.id } })).toBe(0);

    const first = await ok(await dispense(rx.id, 1, { offScheduleReason: 'thừa' }));
    expect(first.totalAmount).toBe(20 * PRICE);
    expect(first.narcotic).toEqual({ courseNo: 1, recipientName: 'Trần Thị Lan', recipientIdNo: ID_NO, recipientRelation: 'Vợ', offScheduleReason: null });
    expect(first.attachedInvoice).not.toBeNull();
    expect(first.prescriptionDocuments.map((d: { kind: string }) => d.kind)).toEqual(['N']);
    const twice = await issue(rx.id, lines, recipient(1));
    expect([twice.status, twice.body.error.message]).toEqual([409, `Đợt 1 đã phát ở phiếu ${first.issueNo}.`]);

    // Phần thuốc thường phát như trước, không cần người nhận.
    expect((await ok(await issue(rx.id, [plain]))).narcotic).toBeNull();

    const queue = async () => (await ok(await get(`/inventory/dispense-queue?q=${patientCode}`))).items;
    expect(await queue()).toMatchObject([{ totalPrescribedQuantity: 80, totalDispensedQuantity: 40, nextNarcoticCourse: { no: 2, pickupFrom: plus(7), pickupTo: plus(9) } }]);

    // Đợt 2: hôm nay là sớm.
    const early = await dispense(rx.id, 2);
    expect([early.status, early.body.error.message]).toEqual([422, 'Hôm nay ngoài ngày được lĩnh của đợt 2. Phải ghi lý do.']);
    expect((await dispense(rx.id, 2, { offScheduleReason: '  ' })).status).toBe(422);
    expect((await ok(await dispense(rx.id, 2, { offScheduleReason: 'Nghỉ Tết Dương lịch' }))).narcotic.offScheduleReason).toBe('Nghỉ Tết Dương lịch');
    // Đợt 3: đúng ngày thì không cần lý do, muộn thì cần.
    expect((await dispense(rx.id, 3, {}, { occurredAt: at(20) })).status).toBe(422);
    const third = await ok(await dispense(rx.id, 3, {}, { occurredAt: at(19) }));
    expect(third.narcotic.offScheduleReason).toBeNull();
    expect(await queue()).toEqual([]);
    const after = await statusOf(rx.id);
    expect(after.narcoticCourses.map((c: { issue: { issueNo: string } }) => c.issue.issueNo)).toHaveLength(3);
    expect(after.lines.map((l: { remainingQuantity: number }) => l.remainingQuantity)).toEqual([0, 0]);

    // Thẻ kho và tiền đúng bằng số đã phát.
    const issues = await privileged.stockIssue.findMany({ where: { tenantId, prescriptionId: rx.id }, include: { lines: true } });
    expect(issues.reduce((s, i) => s + Number(i.totalAmount), 0)).toBe(80 * PRICE);
    const invoiced = await privileged.invoiceLine.findMany({ where: { tenantId, deletedAt: null, invoice: { encounterId }, sourceStockIssueLineId: { not: null } } });
    expect(invoiced.reduce((s, l) => s + Number(l.lineTotal), 0)).toBe(80 * PRICE);
    const ledger = await privileged.stockLedger.aggregate({ where: { tenantId, sourceIssueId: { in: issues.map((i) => i.id) } }, _sum: { quantityChange: true } });
    expect(ledger._sum.quantityChange).toBe(-80);
  });

  it('số giấy tờ người nhận mã hoá khi lưu, không vào nhật ký; mở phiếu có ghi nhật ký xem', async () => {
    const { rx } = await signed([rxLine(drug.narcotic, 5)]);
    const created = await ok(await dispense(rx.id, 1));
    const row = await privileged.stockIssue.findUniqueOrThrow({ where: { id: created.id } });
    expect(Buffer.from(row.recipientIdNoEnc!).toString('latin1')).not.toContain(ID_NO);
    expect((await ok(await get(`/inventory/issues/${created.id}`))).narcotic.recipientIdNo).toBe(ID_NO);
    const logs = await privileged.auditLog.findMany({ where: { tenantId, entityId: created.id } });
    expect(logs.find((l) => l.action === 'stock_issue.created')!.afterJson).toMatchObject({ narcoticCourseNo: 1, offSchedule: false });
    expect(logs.some((l) => l.action.includes('view'))).toBe(true);
    expect(JSON.stringify(logs)).not.toMatch(new RegExp(`${ID_NO}|Trần Thị Lan`));
    // Danh sách phiếu và trạng thái đơn không trả số giấy tờ.
    for (const url of ['/inventory/issues?issueType=RETAIL_SALE&limit=100', `/inventory/prescriptions/${rx.id}/dispense-status`]) expect(JSON.stringify(await ok(await get(url)))).not.toContain(ID_NO);
  });

  it('huỷ phiếu phát nhầm thì phát lại được đợt đó', async () => {
    const { rx } = await signed([rxLine(drug.narcotic, 20)]);
    const first = await ok(await dispense(rx.id, 1));
    await ok(await post(`/inventory/issues/${first.id}/void`, { version: first.version, reason: 'Phát nhầm' }));
    expect((await statusOf(rx.id)).narcoticCourses.map((c: { issue: unknown }) => c.issue)).toEqual([null, null]);
    expect((await ok(await get(`/inventory/issues/${first.id}`))).narcotic.recipientName).toBe('Trần Thị Lan'); // phiếu huỷ vẫn giữ người nhận
    const again = await ok(await dispense(rx.id, 1));
    expect((await statusOf(rx.id)).narcoticCourses[0].issue).toEqual({ id: again.id, issueNo: again.issueNo });
  });

  it('đính chính sau khi phát đợt 1: đợt 1 vẫn là đã phát, đợt 2 theo liều mới', async () => {
    const { rx, encounterId, patientCode } = await signed([rxLine(drug.narcotic, 20)]);
    const first = await ok(await dispense(rx.id, 1));
    const amended = await ok(await post(`/encounters/${encounterId}/prescription/amend`, { version: rx.version, amendmentReason: 'Tăng liều', items: [rxLine(drug.narcotic, 20, 2)] }, doctorToken));
    expect((await get(`/inventory/prescriptions/${rx.id}/dispense-status`)).status).toBe(404);
    const status = await statusOf(amended.id);
    expect(status.narcoticCourses.map((c: { issue: { id: string } | null; lines: { quantity: number }[] }) => [c.issue?.id ?? null, c.lines[0]!.quantity])).toEqual([[first.id, 20], [null, 30]]);
    const [queued] = (await ok(await get(`/inventory/dispense-queue?q=${patientCode}`))).items;
    expect(queued.nextNarcoticCourse.no).toBe(2);
    const second = await ok(await dispense(amended.id, 2, { offScheduleReason: 'Đổi liều' }));
    expect(second.totalAmount).toBe(30 * PRICE);
    expect((await ok(await get(`/inventory/dispense-queue?q=${patientCode}`))).items).toEqual([]);
  });

  it('hai quầy phát cùng một đợt từ hai kho: chỉ một phiếu', async () => {
    const { rx } = await signed([rxLine(drug.narcotic, 10)]);
    const [line] = await courseLines(rx.id, 1);
    const other = await ok(await get(`/inventory/prescriptions/${rx.id}/dispense-status?warehouseId=${secondWarehouseId}`));
    const results = await Promise.all([
      issue(rx.id, [line!], recipient(1)),
      issue(rx.id, [{ ...line!, batchId: other.lines[0].suggestedBatches[0].batchId }], recipient(1), { warehouseId: secondWarehouseId }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await privileged.stockIssue.count({ where: { tenantId, prescriptionId: rx.id } })).toBe(1);
  });

  it('nhãn thuốc theo số lượng của đợt', async () => {
    const { rx } = await signed([rxLine(drug.narcotic, 15)]);
    await ok(await dispense(rx.id, 1));
    const second = await ok(await dispense(rx.id, 2, { offScheduleReason: 'Đi xa' }));
    expect((await ok(await get(`/inventory/issues/${second.id}/medicine-labels`))).items).toMatchObject([{ quantity: 10, durationDays: 5 }]);
  });

  it('đơn không có thuốc N: không có đợt, gửi kèm đợt thì báo sai', async () => {
    const { rx } = await signed([rxLine(drug.plain, 5)]);
    const status = await statusOf(rx.id);
    expect(status.narcoticCourses).toEqual([]);
    const [stock] = status.lines;
    const line: Line = { prescriptionItemId: stock.prescriptionItemId, drugId: drug.plain, batchId: stock.suggestedBatches[0].batchId, quantity: 10 };
    expect((await issue(rx.id, [line], recipient(1))).status).toBe(400);
    await ok(await issue(rx.id, [line]));
  });

  it('từng vai trò: chỉ vai trò có quyền tạo phiếu xuất mới phát được', async () => {
    const { rx } = await signed([rxLine(drug.narcotic, 5)]);
    const lines = await courseLines(rx.id, 1);
    const roles = await privileged.role.findMany({ where: { tenantId, deletedAt: null }, include: { rolePermissions: { where: { deletedAt: null }, include: { permission: true } } } });
    const allowed: string[] = [];
    for (const role of roles) {
      const has = (action: string) => role.rolePermissions.some((p) => p.permission.module === 'stock_issue' && p.permission.action === action);
      const { token } = await createUser(tenantId, role.name);
      expect((await get(`/inventory/prescriptions/${rx.id}/dispense-status`, token)).status, role.name).toBe(has('read') ? 200 : 403);
      // Đợt không có thật: có quyền thì tới bước kiểm đợt (400), không quyền thì 403.
      expect((await issue(rx.id, lines, recipient(3), {}, token)).status, role.name).toBe(has('create') ? 400 : 403);
      if (has('create')) allowed.push(role.name);
    }
    expect(allowed).toContain('nurse');
    expect(allowed).not.toContain('receptionist');
    expect((await http().post('/api/v1/inventory/issues').send({})).status).toBe(401);
  });

  // Để cuối: tạo thêm chi nhánh thì tài khoản đăng nhập sau đó phải chọn chi nhánh.
  it('cô lập: công ty khác và chi nhánh khác đều 404', async () => {
    const { rx, encounterId } = await signed([rxLine(drug.narcotic, 5)]);
    const lines = await courseLines(rx.id, 1);
    const adminB = (await createUser(fixture.tenantB.id, 'clinic_admin')).token;
    expect((await get(`/inventory/prescriptions/${rx.id}/dispense-status`, adminB)).status).toBe(404);
    expect((await issue(rx.id, lines, recipient(1), {}, adminB)).status).toBe(404);

    const branch2 = await privileged.branch.create({ data: { tenantId, code: `CN-${randomUUID().slice(0, 6)}`, name: 'Chi nhánh 2', ...audit } });
    await privileged.encounter.update({ where: { id: encounterId }, data: { branchId: branch2.id } });
    expect((await get(`/inventory/prescriptions/${rx.id}/dispense-status`)).status).toBe(404);
    expect((await issue(rx.id, lines, recipient(1))).status).toBe(404);
    expect(await privileged.stockIssue.count({ where: { tenantId, prescriptionId: rx.id } })).toBe(0);
  });
});
