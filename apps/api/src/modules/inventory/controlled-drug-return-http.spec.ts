import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import ExcelJS from 'exceljs';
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
const ID_NO = '079063000123';
const PRICE = 5000;

/** Thuốc “N”, “H” người bệnh nộp lại (Thông tư 26/2025, Đợt 3 lát 6): không vượt số đã cấp, không vào tồn kho, giấy tờ mã hoá, phân quyền, cô lập. */
describe('HTTP e2e — nhận lại thuốc N, H', () => {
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
  const drug = { narcotic: '', sleep: '', plain: '' };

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
    const username = `nl-${roleName}-${randomUUID()}`;
    const user = await privileged.userAccount.create({ data: { tenantId: tid, username, passwordHash: await argon2.hash('Test@12345', { type: argon2.argon2id }), fullName: `User ${roleName}`, licenseNo: '001', ...audit } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId: tid, name: roleName } });
    await privileged.userRole.create({ data: { tenantId: tid, userId: user.id, roleId: role.id, ...audit } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId: tid, username, password: 'Test@12345' });
    return { id: user.id, token: login.body.data.accessToken as string };
  }

  const rxLine = (drugId: string, durationDays: number, doseEvening = 1) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays });

  /** Đơn đã ký của người bệnh ung thư; đợt 1 bắt đầu hôm nay. */
  async function signed(items: object[], term: object = { treatmentTermN: 'LONG_TERM' }) {
    const patient = await privileged.patient.create({ data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân e2e', dob: new Date('1963-01-01'), gender: 'male', phone: '0900000002', addressJson: { street: '15 Lý Thường Kiệt' }, ...audit } });
    const encounter = await privileged.encounter.create({
      data: { tenantId, branchId: branchA, patientId: patient.id, doctorId, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), departmentId, insuranceSnapshot: {}, ...audit },
    });
    await privileged.diagnosis.create({ data: { tenantId, encounterId: encounter.id, icd10Code: 'C34.9', type: 'PRIMARY', ...audit } });
    const base = `/encounters/${encounter.id}/prescription`;
    await ok(await put(`${base}-items`, { items }));
    await ok(await put(`${base}/narcotic-commitment`, { signerType: 'PATIENT', signerName: 'Trần Văn Nam', signerIdNo: '079063000000', signedDate: today(), signedCopyReceived: true }));
    const draft = await ok(await put(`${base}/required-info`, term));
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
    fixture = await createTwoTenantFixture(privileged, 'NhanLai e2e');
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
    drug.sleep = await make('Diazepam 5mg', { controlType: 'PSYCHOTROPIC', isPrescriptionOnly: false, packagingSpec: 'Hộp 10 vỉ x 10 viên' });
    drug.plain = await make('Paracetamol 500mg');
    warehouseId = (await privileged.warehouse.findFirstOrThrow({ where: { tenantId, branchId: branchA, deletedAt: null } })).id;
    await receive(warehouseId, [drug.narcotic, drug.sleep, drug.plain]);
    await ok(await put('/clinic-settings/narcotic-prescription', { enabled: true, addUserIds: [doctorId], removeUserIds: [] }, adminToken));
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  const BASE = '/inventory/controlled-returns';
  type Lot = { drugId: string; batchId: string | null; dispensedQuantity: number; returnableQuantity: number };
  const returnable = async (prescriptionId: string): Promise<{ lines: Lot[]; prescriptionCode: string }> => ok(await get(`${BASE}/prescriptions/${prescriptionId}`));
  const pick = async (prescriptionId: string, drugId = drug.narcotic) => (await returnable(prescriptionId)).lines.find((l) => l.drugId === drugId)!;
  const giveBack = (prescriptionId: string, lots: { lot: Lot; quantity: number }[], over: object = {}, token = adminToken) =>
    post(
      BASE,
      {
        prescriptionId,
        reason: 'UNUSED',
        returnerType: 'REPRESENTATIVE',
        returnerName: 'Trần Thị Mai',
        returnerIdNo: ID_NO,
        returnerAddress: '15 Lý Thường Kiệt',
        receivedAt: new Date().toISOString(),
        receivedPlace: 'Quầy thuốc',
        lines: lots.map(({ lot, quantity }) => ({ drugId: lot.drugId, batchId: lot.batchId, quantity, conditionNote: 'Vỉ còn nguyên' })),
        ...over,
      },
      token,
    );
  /** Đơn 15 ngày đã phát đợt 1 (20 viên) và đợt 2 (10 viên) cùng một lô. */
  async function dispensed() {
    const visit = await signed([rxLine(drug.narcotic, 15)]);
    await ok(await dispense(visit.rx.id, 1));
    const second = await ok(await dispense(visit.rx.id, 2, { offScheduleReason: 'Đi xa' }));
    return { ...visit, second };
  }
  const stock = () => privileged.stockBalance.aggregate({ where: { tenantId }, _sum: { quantityOnHand: true } }).then((r) => r._sum.quantityOnHand);

  it('gộp các lần cấp cùng lô, nhận lại một phần, không đổi tồn kho, giấy tờ mã hoá và không vào nhật ký', async () => {
    const { rx, patientCode } = await dispensed();
    const lot = await pick(rx.id);
    expect(lot).toMatchObject({ dispensedQuantity: 30, returnableQuantity: 30 });
    const before = await stock();
    const created = await ok(await giveBack(rx.id, [{ lot, quantity: 14 }]));
    expect(created).toMatchObject({ patientCode, returnerName: 'Trần Thị Mai', returnerIdNo: ID_NO, returnerType: 'REPRESENTATIVE', receivedPlace: 'Quầy thuốc', status: 'PENDING_DESTRUCTION', version: 1 });
    expect(created.returnNo).toMatch(/^NL\d{9}$/);
    expect(created.prescriptionCode).toBe((await returnable(rx.id)).prescriptionCode);
    // Chia vào hai lần cấp nhưng vẫn là một dòng.
    expect(created.lines).toMatchObject([{ controlType: 'NARCOTIC', quantity: 14, conditionNote: 'Vỉ còn nguyên' }]);
    const rows = await privileged.controlledDrugReturnLine.findMany({ where: { returnId: created.id }, orderBy: { quantity: 'desc' } });
    expect(rows.map((r) => r.quantity)).toEqual([10, 4]);
    expect(await stock()).toBe(before);
    expect(await pick(rx.id)).toMatchObject({ dispensedQuantity: 30, returnableQuantity: 16 });

    const saved = await privileged.controlledDrugReturn.findUniqueOrThrow({ where: { id: created.id } });
    expect(Buffer.from(saved.returnerIdNoEnc).toString('utf8')).not.toContain(ID_NO);
    expect((await ok(await get(`${BASE}/${created.id}`))).returnerIdNo).toBe(ID_NO);
    const logs = JSON.stringify(await privileged.auditLog.findMany({ where: { tenantId, entityId: created.id } }), (_, v) => (typeof v === 'bigint' ? String(v) : v));
    expect(logs).toContain('controlled_drug_return.created');
    expect(logs).toContain('controlled_drug_return.viewed');
    expect(logs).not.toContain(ID_NO);
    expect(logs).not.toContain('Trần Thị Mai');
  });

  it('không nhận quá số đã cấp, thuốc ngoài đơn, giờ sai, dữ liệu thiếu', async () => {
    const { rx } = await dispensed();
    const lot = await pick(rx.id);
    const over = await giveBack(rx.id, [{ lot, quantity: 31 }]);
    expect([over.status, over.body.error.code]).toEqual([422, 'CONTROLLED_DRUG_RETURN_EXCEEDS_DISPENSED']);
    expect(over.body.error.message).toContain('30');
    expect((await giveBack(rx.id, [{ lot: { ...lot, drugId: drug.plain }, quantity: 1 }])).status).toBe(422);
    expect((await giveBack(rx.id, [{ lot: { ...lot, batchId: randomUUID() }, quantity: 1 }])).status).toBe(422);
    expect((await giveBack(rx.id, [{ lot, quantity: 1 }], { receivedAt: new Date(Date.now() + 3_600_000).toISOString() })).status).toBe(400);
    expect((await giveBack(rx.id, [{ lot, quantity: 1 }], { receivedAt: new Date(Date.now() - 86_400_000).toISOString() })).status).toBe(422);
    for (const bad of [{ returnerIdNo: '12' }, { returnerName: ' ' }, { reason: 'OTHER' }, { lines: [] }, { lines: [{ drugId: lot.drugId, batchId: lot.batchId, quantity: 1, conditionNote: '' }] }]) {
      expect((await giveBack(rx.id, [{ lot, quantity: 1 }], bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect((await giveBack(rx.id, [{ lot, quantity: 1 }, { lot, quantity: 2 }])).status).toBe(400);
    expect(await privileged.controlledDrugReturn.count({ where: { tenantId, prescriptionId: rx.id } })).toBe(0);
  });

  it('hai quầy nhận cùng lúc: tổng không vượt số đã cấp', async () => {
    const { rx } = await dispensed();
    const lot = await pick(rx.id);
    const results = await Promise.all([20, 20, 20].map((quantity) => giveBack(rx.id, [{ lot, quantity }])));
    expect(results.map((r) => r.status).sort()).toEqual([200, 422, 422]);
    expect(await pick(rx.id)).toMatchObject({ returnableQuantity: 10 });
  });

  it('đơn thường kèm thuốc hướng thần: chỉ hiện thuốc phải nhận lại; nộp hết thì đơn rời ô chọn', async () => {
    const { rx, patientCode } = await signed([rxLine(drug.sleep, 5), rxLine(drug.plain, 5)], { treatmentTermH: 'LONG_TERM' });
    const search = async () => (await ok(await get(`${BASE}/prescriptions?q=${patientCode}`))).items;
    expect(await search()).toEqual([]);
    const status = await statusOf(rx.id);
    await ok(await issue(rx.id, status.lines.map((l: { prescriptionItemId: string; drugId: string; suggestedBatches: { batchId: string }[] }) => ({ prescriptionItemId: l.prescriptionItemId, drugId: l.drugId, batchId: l.suggestedBatches[0]!.batchId, quantity: 10 }))));
    const [option] = await search();
    expect(option).toMatchObject({ prescriptionId: rx.id, patientName: 'Bệnh nhân e2e' });
    expect((await ok(await get(`${BASE}/prescriptions?q=${option.prescriptionCode}`))).items).toHaveLength(1);
    const { lines } = await returnable(rx.id);
    expect(lines).toMatchObject([{ drugId: drug.sleep, controlType: 'PSYCHOTROPIC', packagingSpec: 'Hộp 10 vỉ x 10 viên', returnableQuantity: 10 }]);
    await ok(await giveBack(rx.id, [{ lot: lines[0]!, quantity: 10 }], { reason: 'DECEASED' }));
    expect(await search()).toEqual([]);
  });

  it('đính chính đơn sau khi cấp: vẫn nhận lại được thuốc của bản trước', async () => {
    const { rx, encounterId } = await dispensed();
    const amended = await ok(await post(`/encounters/${encounterId}/prescription/amend`, { amendmentReason: 'Đổi lời dặn', version: rx.version, items: [{ ...rxLine(drug.narcotic, 15), instruction: 'Uống sau ăn' }], treatmentTermN: 'LONG_TERM' }, doctorToken));
    expect(amended.id).not.toBe(rx.id);
    for (const id of [rx.id, amended.id]) expect(await pick(id), id).toMatchObject({ returnableQuantity: 30 });
    const created = await ok(await giveBack(rx.id, [{ lot: await pick(rx.id), quantity: 30 }]));
    expect(created.prescriptionId).toBe(amended.id);
  });

  it('đã nộp lại thì không huỷ được phiếu xuất của đúng lần cấp đó', async () => {
    const { rx, second } = await dispensed();
    const created = await ok(await giveBack(rx.id, [{ lot: await pick(rx.id), quantity: 2 }]));
    const before = await stock();
    const refused = await post(`/inventory/issues/${second.id}/void`, { reason: 'Phát nhầm', version: second.version });
    expect([refused.status, refused.body.error.code]).toEqual([409, 'STOCK_ISSUE_VOID_NOT_ALLOWED']);
    expect(refused.body.error.message).toContain(created.returnNo);
    expect(await stock()).toBe(before);
  });

  it('hoàn tiền không nhập lại kho được, kể cả lập phiếu nhập hoàn trả tay; thuốc thường vẫn được', async () => {
    const { rx, encounterId, second } = await dispensed();
    const before = await stock();
    const loadInvoice = () => privileged.invoice.findFirstOrThrow({ where: { tenantId, encounterId }, include: { lines: { where: { deletedAt: null, sourceStockIssueLineId: { not: null } } } } });
    const unpaid = await loadInvoice();
    await ok(await post(`/billing/invoices/${encounterId}/pay`, { method: 'CASH', version: unpaid.version, invoiceId: unpaid.id }));
    const refund = async (quantity: number, restock: boolean) => {
      const invoice = await loadInvoice();
      const line = invoice.lines.find((l) => l.quantity === 20)!;
      return post(`/billing/invoices/${encounterId}/refund-items`, { invoiceId: invoice.id, reason: 'Trả thuốc', version: invoice.version, lines: [{ invoiceLineId: line.id, quantity, restock }] });
    };
    const detail = await ok(await get(`/billing/invoices/${encounterId}?invoiceId=${unpaid.id}`));
    expect(detail.lines.filter((l: { lineSource: string }) => l.lineSource === 'DRUG').every((l: { restockable: boolean }) => l.restockable === false)).toBe(true);
    const refused = await refund(5, true);
    expect([refused.status, refused.body.error.code]).toEqual([422, 'CONTROLLED_DRUG_RESTOCK_NOT_ALLOWED']);
    await ok(await refund(5, false));
    // Hoàn tiền rồi vẫn nộp lại đủ số đã cấp.
    expect(await pick(rx.id)).toMatchObject({ dispensedQuantity: 30, returnableQuantity: 30 });
    const manual = await post('/inventory/receipts', { warehouseId, receiptType: 'RETURN_FROM_USE', sourceIssueId: second.id, lines: [{ drugId: drug.narcotic, unitCode: 'VIEN', quantity: 1, unitCost: 1000, batchNo: 'L-TAY', expiryDate: '2099-01-01' }] });
    expect([manual.status, manual.body.error.code]).toEqual([422, 'CONTROLLED_DRUG_RESTOCK_NOT_ALLOWED']);
    expect(await stock()).toBe(before);
  });

  it('danh sách: tìm, lọc ngày, trạng thái, sang trang; ghi đã huỷ một lần; Excel', async () => {
    const { rx, patientCode } = await dispensed();
    const lot = await pick(rx.id);
    // Không lùi giờ nhận: máy chủ so theo phút, lùi 1 giây ở đầu phút sẽ rơi về trước lần cấp thuốc.
    const first = await ok(await giveBack(rx.id, [{ lot, quantity: 1 }]));
    const last = await ok(await giveBack(rx.id, [{ lot, quantity: 2 }]));
    const list = async (query: string) => ok(await get(`${BASE}?${query}`));
    const numbers = async (query: string) => (await list(query)).items.map((i: { returnNo: string }) => i.returnNo);
    expect(await numbers(`q=${patientCode}`)).toEqual([last.returnNo, first.returnNo]);
    expect(await numbers(`q=${first.returnNo}`)).toEqual([first.returnNo]);
    expect(await numbers(`q=${first.prescriptionCode}`)).toHaveLength(2);
    expect(await numbers(`q=${encodeURIComponent('benh nhan')}`)).toContain(first.returnNo);
    expect(await numbers(`q=${patientCode}&from=${today()}&to=${today()}`)).toHaveLength(2);
    expect(await numbers(`q=${patientCode}&to=${plus(-1)}`)).toEqual([]);
    const page1 = await list(`q=${patientCode}&limit=1`);
    expect((await list(`q=${patientCode}&limit=1&cursor=${page1.nextCursor}`)).items[0].returnNo).toBe(first.returnNo);
    // Danh sách không có số giấy tờ.
    expect(JSON.stringify(page1)).not.toContain(ID_NO);

    expect((await post(`${BASE}/${first.id}/destroy`, { version: 9 })).status).toBe(409);
    const destroyed = await ok(await post(`${BASE}/${first.id}/destroy`, { version: first.version, note: 'BB huỷ 01' }));
    expect(destroyed).toMatchObject({ status: 'DESTROYED', destroyedByName: 'User clinic_admin', destructionNote: 'BB huỷ 01', version: 2 });
    const again = await post(`${BASE}/${first.id}/destroy`, { version: 2 });
    expect([again.status, again.body.error.code]).toEqual([409, 'CONTROLLED_DRUG_RETURN_ALREADY_DESTROYED']);
    expect(await numbers(`q=${patientCode}&status=PENDING_DESTRUCTION`)).toEqual([last.returnNo]);
    // Đã huỷ thì số đã nộp vẫn tính.
    expect(await pick(rx.id)).toMatchObject({ returnableQuantity: 27 });

    const file = await get(`${BASE}/export?q=${patientCode}`).buffer(true).parse((res, done) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
    expect(file.status).toBe(200);
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(file.body);
    const cells = JSON.stringify(workbook.worksheets[0]!.getSheetValues());
    for (const text of [first.returnNo, last.returnNo, 'Đã huỷ', 'Chờ huỷ', 'BB huỷ 01', 'Gây nghiện']) expect(cells).toContain(text);
    expect(cells).not.toContain(ID_NO);
    const exported = await privileged.auditLog.findFirstOrThrow({ where: { tenantId, action: 'controlled_drug_return.exported' } });
    expect(JSON.stringify(exported.afterJson)).not.toContain(patientCode);
  });

  it('từng vai trò: xem và nhận lại theo quyền, ghi đã huỷ chỉ Quản trị', async () => {
    const { rx } = await dispensed();
    const created = await ok(await giveBack(rx.id, [{ lot: await pick(rx.id), quantity: 1 }]));
    const allowed: Record<string, string[]> = { read: [], create: [], destroy: [] };
    for (const role of await privileged.role.findMany({ where: { tenantId, deletedAt: null } })) {
      const { token } = await createUser(tenantId, role.name);
      const reads = [BASE, `${BASE}/${created.id}`, `${BASE}/export`];
      const readStatus = new Set(await Promise.all(reads.map(async (url) => (await get(url, token)).status)));
      expect(readStatus.size, role.name).toBe(1);
      if (readStatus.has(200)) allowed.read!.push(role.name);
      const picker = (await get(`${BASE}/prescriptions/${rx.id}`, token)).status;
      // Thân rỗng: có quyền thì tới bước kiểm dữ liệu (400), không quyền thì 403.
      const make = (await post(BASE, {}, token)).status;
      expect([picker, make], role.name).toEqual(picker === 200 ? [200, 400] : [403, 403]);
      if (picker === 200) allowed.create!.push(role.name);
      if ((await post(`${BASE}/${created.id}/destroy`, {}, token)).status === 400) allowed.destroy!.push(role.name);
    }
    for (const list of Object.values(allowed)) list.sort();
    expect(allowed).toEqual({ read: ['clinic_admin', 'doctor', 'nurse'], create: ['clinic_admin', 'doctor', 'nurse'], destroy: ['clinic_admin'] });
    expect((await http().get(`/api/v1${BASE}`)).status).toBe(401);
  });

  // Để cuối: tạo thêm chi nhánh thì tài khoản đăng nhập sau đó phải chọn chi nhánh.
  it('cô lập: công ty khác và chi nhánh khác không thấy, không ghi được', async () => {
    const { rx, encounterId } = await dispensed();
    const lot = await pick(rx.id);
    const created = await ok(await giveBack(rx.id, [{ lot, quantity: 1 }]));
    const expectHidden = async (token: string) => {
      expect((await ok(await get(`${BASE}?q=${created.returnNo}`, token))).items).toEqual([]);
      expect((await ok(await get(`${BASE}/prescriptions?q=${created.patientCode}`, token))).items).toEqual([]);
      expect((await get(`${BASE}/${created.id}`, token)).status).toBe(404);
      expect((await get(`${BASE}/prescriptions/${rx.id}`, token)).status).toBe(404);
      expect((await giveBack(rx.id, [{ lot, quantity: 1 }], {}, token)).status).toBe(404);
      expect((await post(`${BASE}/${created.id}/destroy`, { version: created.version }, token)).status).toBe(404);
    };
    await expectHidden((await createUser(fixture.tenantB.id, 'clinic_admin')).token);

    const branch2 = await privileged.branch.create({ data: { tenantId, code: `CN-${randomUUID().slice(0, 6)}`, name: 'Chi nhánh 2', ...audit } });
    await privileged.encounter.update({ where: { id: encounterId }, data: { branchId: branch2.id } });
    await privileged.controlledDrugReturn.update({ where: { id: created.id }, data: { branchId: branch2.id } });
    await expectHidden(adminToken);
    expect(await privileged.controlledDrugReturn.count({ where: { tenantId, prescriptionId: rx.id } })).toBe(1);
  });
});
