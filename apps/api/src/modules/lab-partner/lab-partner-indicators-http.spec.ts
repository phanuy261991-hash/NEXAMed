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
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * HTTP e2e — "Nhập chỉ số từ PDF đối tác" (docs/DECISIONS.md #316). Bao phủ: bảng chỉ số của dịch vụ đã nhận kết quả (khoảng tham chiếu theo giới tính × tuổi, cờ ↑ ↓), lưu số (tuỳ chọn, từng phần, xoá bằng
 * để trống), số sai định dạng KHÔNG ghi gì, chỉ số lạ/trùng bị chặn, cột "Chỉ số" ở danh sách (Chỉ PDF / Nhập dở / Đã nhập), bác sĩ sửa số ngay lúc duyệt, đã duyệt thì chỉ đọc, kết quả đã duyệt hiện số ở tab kết quả của
 * bệnh nhân, nhật ký (không lộ giá trị), phân quyền, cô lập công ty B + chi nhánh khác, công tắc tắt → 409.
 */
describe('HTTP e2e — nhập chỉ số từ PDF đối tác (/api/v1/lab-partner-dispatch/items/:id/indicators)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let adminToken: string;
  let receptionistToken: string;
  let nurseToken: string;
  let nurseBToken: string; // điều dưỡng của chi nhánh khác cùng công ty
  let nurseUserId: string;
  let doctorToken: string;
  let doctorUserId: string;
  let tenantBAdminToken: string;

  let partner: { id: string; name: string };
  let cholId: string; // 3,9 – 5,2 mọi giới (từ 15 tuổi)
  let tgId: string; // 0,46 – 2,3
  let textId: string; // chỉ số dạng chữ
  let svcLipid: string; // gửi đối tác, 3 chỉ số
  let svcNoIndicator: string; // gửi đối tác, chưa khai chỉ số

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const lab = '/api/v1/paraclinical/lab';
  const QUEUE = '/api/v1/lab-partner-dispatch';
  const PDF = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
  const randomNationalId = (): string => '079' + Math.floor(100000000 + Math.random() * 899999999).toString();

  async function createUserWithRole(tenantId: string, roleName: string, extra: { branchId?: string } = {}) {
    const username = `e2e-lpi-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    if (extra.branchId) {
      await privileged.userBranch.create({ data: { tenantId, userId: user.id, branchId: extra.branchId, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    }
    const login = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  async function createIndicator(body: Record<string, unknown>): Promise<string> {
    const res = await http().post('/api/v1/lab-indicators').set(authed(adminToken)).send(body);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  async function createService(body: Record<string, unknown>): Promise<string> {
    const res = await http()
      .post('/api/v1/technical-services')
      .set(authed(adminToken))
      .send({ isPerformedInHouse: true, serviceKind: 'LAB', sentToPartner: true, partnerPrices: [{ supplierId: partner.id, amount: 100_000, isDefault: true }], prices: [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 220_000, effectiveFrom: '2020-01-01' }], ...body });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.id as string;
  }

  /** Tiếp nhận → khám → chỉ định → thu tiền → lấy mẫu → gửi đối tác → nhận PDF: trả id dòng chỉ định của từng dịch vụ (đã ở "Đã có kết quả", chờ duyệt). */
  async function receivedItems(serviceIds: string[]): Promise<{ encounterId: string; itemIds: string[] }> {
    const patientRes = await http()
      .post('/api/v1/patients')
      .set(authed(receptionistToken))
      .send({ fullName: 'Bệnh nhân e2e chỉ số PDF', dob: '1985-03-09', gender: 'female', phone: `09${Math.floor(10000000 + Math.random() * 89999999)}`, nationalId: randomNationalId() });
    const checkIn = await http()
      .post('/api/v1/reception/direct')
      .set(authed(receptionistToken))
      .send({
        patientId: patientRes.body.data.id,
        doctorId: doctorUserId,
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
        receptionTypeCode: 'RT_NEW',
        examFormCode: 'EF_NORMAL',
        allowsDeferredPayment: true,
        checkedInAt: new Date().toISOString(),
      });
    expect(checkIn.status, JSON.stringify(checkIn.body)).toBe(200);
    const encounterId = checkIn.body.data.id as string;
    expect((await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 })).status).toBe(200);
    const res = await http()
      .put(`/api/v1/encounters/${encounterId}/clinical-orders`)
      .set(authed(doctorToken))
      .send({ items: serviceIds.map((technicalServiceId) => ({ performance: 'IN_HOUSE', technicalServiceId, quantity: 1 })) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const placed = res.body.data.order as { id: string; items: { id: string; technicalServiceId: string }[] };
    const inv = await http().get(`/api/v1/billing/invoices/${encounterId}`).set(authed(receptionistToken));
    expect((await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: inv.body.data.version })).status).toBe(200);
    const open = await http().post(`${lab}/orders/${placed.id}/specimen-collection/open`).set(authed(nurseToken)).send();
    const tubes = open.body.data.state.tubes as { id: string }[];
    expect((await http().post(`${lab}/specimen-tubes/collect`).set(authed(nurseToken)).send({ tubes: tubes.map((t) => ({ tubeId: t.id, via: 'MANUAL' })) })).status).toBe(200);
    const itemIds = serviceIds.map((s) => placed.items.find((i) => i.technicalServiceId === s)!.id);
    expect((await http().post(QUEUE).set(authed(adminToken)).send({ supplierId: partner.id, itemIds })).status).toBe(200);
    const got = await http().post(`${QUEUE}/results`).set(authed(nurseToken)).field('data', JSON.stringify({ itemIds })).attach('file', PDF, 'kq.pdf');
    expect(got.status, JSON.stringify(got.body)).toBe(200);
    return { encounterId, itemIds };
  }

  const sheet = (token: string, itemId: string) => http().get(`${QUEUE}/items/${itemId}/indicators`).set(authed(token));
  const save = (token: string, itemId: string, values: { indicatorId: string; valueText: string | null }[]) => http().put(`${QUEUE}/items/${itemId}/indicators`).set(authed(token)).send({ values });
  const done = (token: string) => http().get(`${QUEUE}/done`).set(authed(token));
  const setToggle = async (token: string, value: boolean) => {
    expect((await http().patch('/api/v1/clinic-settings').set(authed(token)).send({ labPartnerEnabled: value })).status).toBe(200);
  };

  type SheetRow = { indicatorId: string; name: string; valueText: string | null; flag: string | null; referenceText: string };
  const rowsOf = (res: request.Response) => (res.body.data.indicators as SheetRow[]);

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

    fixture = await createTwoTenantFixture(privileged, 'Lab partner indicators e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    adminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    const nurse = await createUserWithRole(fixture.tenantA.id, 'nurse');
    nurseToken = nurse.token;
    nurseUserId = nurse.userId;
    const doctor = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorToken = doctor.token;
    doctorUserId = doctor.userId;
    tenantBAdminToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;

    await http().patch('/api/v1/clinic-settings').set(authed(adminToken)).send({ deferredPaymentEnabled: true });
    await setToggle(adminToken, true);

    const branchB = await http().post('/api/v1/branches').set(authed(adminToken)).send({ name: 'Chi nhánh B chỉ số PDF (e2e)', address: '1 Đường B', phone: '0283777002' });
    expect(branchB.status, JSON.stringify(branchB.body)).toBe(200);
    nurseBToken = (await createUserWithRole(fixture.tenantA.id, 'nurse', { branchId: branchB.body.data.id as string })).token;

    const created = await http().post('/api/v1/suppliers').set(authed(adminToken)).send({ name: 'Đối tác chỉ số PDF', isLabPartner: true });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    partner = { id: created.body.data.id as string, name: 'Đối tác chỉ số PDF' };

    cholId = await createIndicator({ name: 'Cholesterol toàn phần (PDF)', unit: 'mmol/L', valueType: 'NUMBER', decimals: 1, references: [{ sex: 'ANY', ageFromYears: 15, lowValue: 3.9, highValue: 5.2 }] });
    tgId = await createIndicator({ name: 'Triglycerid (PDF)', unit: 'mmol/L', valueType: 'NUMBER', decimals: 2, references: [{ sex: 'ANY', ageFromYears: 15, lowValue: 0.46, highValue: 2.3 }] });
    textId = await createIndicator({ name: 'Nhận định mỡ máu (PDF)', valueType: 'TEXT' });
    svcLipid = await createService({ name: 'Bộ mỡ máu (PDF e2e)', indicators: [{ indicatorId: cholId }, { indicatorId: tgId }, { indicatorId: textId }] });
    svcNoIndicator = await createService({ name: 'Xét nghiệm chưa khai chỉ số (PDF e2e)' });
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('bảng chỉ số: đủ chỉ số của danh mục theo thứ tự, khoảng tham chiếu theo giới tính × tuổi, chưa có số; dịch vụ chưa khai chỉ số trả bảng rỗng', async () => {
    const { itemIds } = await receivedItems([svcLipid, svcNoIndicator]);
    const res = await sheet(nurseToken, itemIds[0]!);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data).toMatchObject({ itemId: itemIds[0], serviceName: 'Bộ mỡ máu (PDF e2e)', editable: true, enteredByName: null, enteredAt: null });
    const rows = rowsOf(res);
    expect(rows.map((r) => r.name)).toEqual(['Cholesterol toàn phần (PDF)', 'Triglycerid (PDF)', 'Nhận định mỡ máu (PDF)']);
    expect(rows.every((r) => r.valueText === null && r.flag === null)).toBe(true);
    expect(rows[0]!.referenceText).toBe('3.9 - 5.2');

    const empty = await sheet(nurseToken, itemIds[1]!);
    expect(empty.status).toBe(200);
    expect(rowsOf(empty)).toEqual([]);
    expect(empty.body.data.editable).toBe(true);
    // Dịch vụ không có chỉ số: lưu danh sách rỗng được (không làm gì), lưu chỉ số lạ bị chặn.
    expect((await save(nurseToken, itemIds[1]!, [])).status).toBe(200);
    expect((await save(nurseToken, itemIds[1]!, [{ indicatorId: cholId, valueText: '5' }])).status).toBe(409);
  });

  it('lưu số từng phần: cờ ↑ ↓ theo khoảng tham chiếu, người nhập + giờ lưu, xoá bằng để trống, số sai định dạng KHÔNG ghi gì, chỉ số lạ/trùng bị chặn', async () => {
    const { itemIds } = await receivedItems([svcLipid]);
    const item = itemIds[0]!;
    const first = await save(nurseToken, item, [
      { indicatorId: cholId, valueText: '5,4' },
      { indicatorId: tgId, valueText: '2.2' },
    ]);
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(first.body.data).toEqual({ total: 3, filled: 2 });

    const view = await sheet(nurseToken, item);
    const byName = new Map(rowsOf(view).map((r) => [r.name, r]));
    expect(byName.get('Cholesterol toàn phần (PDF)')).toMatchObject({ valueText: '5,4', flag: 'HIGH' });
    expect(byName.get('Triglycerid (PDF)')).toMatchObject({ valueText: '2.2', flag: 'NORMAL' });
    expect(byName.get('Nhận định mỡ máu (PDF)')).toMatchObject({ valueText: null, flag: null });
    expect(view.body.data.enteredByName).toBe('User nurse');
    expect(typeof view.body.data.enteredAt).toBe('string');

    // Số sai định dạng: 422 và KHÔNG ghi gì (kể cả dòng hợp lệ đi kèm).
    const bad = await save(nurseToken, item, [
      { indicatorId: tgId, valueText: '9' },
      { indicatorId: cholId, valueText: '6,x' },
    ]);
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('PARACLINICAL_RESULT_INCOMPLETE');
    const after = new Map(rowsOf(await sheet(nurseToken, item)).map((r) => [r.name, r.valueText]));
    expect(after.get('Triglycerid (PDF)')).toBe('2.2');
    expect(after.get('Cholesterol toàn phần (PDF)')).toBe('5,4');

    // Chỉ gửi một dòng: các chỉ số khác giữ nguyên. Gửi trống/null = xoá giá trị chỉ số đó.
    expect((await save(nurseToken, item, [{ indicatorId: textId, valueText: 'Cholesterol cao nhẹ' }])).body.data).toEqual({ total: 3, filled: 3 });
    expect((await save(nurseToken, item, [{ indicatorId: cholId, valueText: '   ' }])).body.data).toEqual({ total: 3, filled: 2 });
    const cleared = new Map(rowsOf(await sheet(nurseToken, item)).map((r) => [r.name, r]));
    expect(cleared.get('Cholesterol toàn phần (PDF)')).toMatchObject({ valueText: null, flag: null });
    expect(cleared.get('Triglycerid (PDF)')!.valueText).toBe('2.2');

    // Chỉ số không thuộc dịch vụ hoặc bị trùng trong một lần gửi.
    expect((await save(nurseToken, item, [{ indicatorId: randomUUID(), valueText: '1' }])).status).toBe(409);
    expect((await save(nurseToken, item, [{ indicatorId: cholId, valueText: '1' }, { indicatorId: cholId, valueText: '2' }])).status).toBe(409);
    // Dữ liệu sai hình dạng → 400.
    expect((await http().put(`${QUEUE}/items/${item}/indicators`).set(authed(nurseToken)).send({ values: [{ indicatorId: 'khong-phai-uuid', valueText: '1' }] })).status).toBe(400);
    expect((await http().put(`${QUEUE}/items/${item}/indicators`).set(authed(nurseToken)).send({})).status).toBe(400);

    // Nhật ký: có dòng "đã nhập chỉ số", KHÔNG chứa giá trị chỉ số.
    const logs = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: 'lab_partner_dispatch.indicators_saved', actorId: nurseUserId } });
    expect(logs.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(logs.map((l) => l.afterJson))).not.toMatch(/5,4|2\.2|Cholesterol cao/);
  });

  it('danh sách "Đã có kết quả": cột Chỉ số — Chỉ PDF (chưa nhập hoặc dịch vụ không có chỉ số) / Nhập dở / Đã nhập đủ', async () => {
    const { itemIds } = await receivedItems([svcLipid, svcNoIndicator]);
    const summaryOf = async (itemId: string) => {
      const res = await done(adminToken);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      return (res.body.data.items as { itemId: string; indicators: { total: number; filled: number } }[]).find((r) => r.itemId === itemId)!.indicators;
    };
    expect(await summaryOf(itemIds[0]!)).toEqual({ total: 3, filled: 0 });
    expect(await summaryOf(itemIds[1]!)).toEqual({ total: 0, filled: 0 });
    await save(nurseToken, itemIds[0]!, [{ indicatorId: cholId, valueText: '4,5' }]);
    expect(await summaryOf(itemIds[0]!)).toEqual({ total: 3, filled: 1 });
    await save(nurseToken, itemIds[0]!, [{ indicatorId: tgId, valueText: '1,1' }, { indicatorId: textId, valueText: 'Bình thường' }]);
    expect(await summaryOf(itemIds[0]!)).toEqual({ total: 3, filled: 3 });
  });

  it('dịch vụ tầm soát cổ tử cung: duyệt phiếu đối tác bắt buộc phân loại, kết quả tự lên dòng thời gian của người bệnh', async () => {
    const svcHpv = await createService({ name: 'HPV gửi mẫu', resultType: 'NARRATIVE', screeningKind: 'HPV' });
    const { encounterId, itemIds } = await receivedItems([svcHpv]);
    const item = itemIds[0]!;
    const approve = (screening?: object) => http().post(`${QUEUE}/items/${item}/approve`).set(authed(doctorToken)).send({ values: [], screening });
    expect((await sheet(doctorToken, item)).body.data).toMatchObject({ screeningKind: 'HPV', screening: null });
    expect((await approve()).status).toBe(422);
    expect((await approve({ method: 'CYTOLOGY', outcome: 'NILM', hpvTypes: [] })).status).toBe(422);
    expect(await privileged.cervicalScreening.count({ where: { orderItemId: item } })).toBe(0);
    const positive = { method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'] };
    const done = await approve(positive);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    expect((await sheet(doctorToken, item)).body.data).toMatchObject({ editable: false, screening: positive });
    const { patientId } = await privileged.encounter.findFirstOrThrow({ where: { id: encounterId } });
    expect(await privileged.cervicalScreening.findMany({ where: { orderItemId: item, deletedAt: null } })).toEqual([expect.objectContaining({ patientId, method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'], confirmedAt: null })]);
  });

  it('bác sĩ sửa số ngay lúc duyệt (ký cả PDF lẫn số); đã duyệt thì chỉ đọc; số hiện ở tab kết quả của bệnh nhân với cờ bất thường', async () => {
    const { encounterId, itemIds } = await receivedItems([svcLipid]);
    const item = itemIds[0]!;
    await save(nurseToken, item, [{ indicatorId: cholId, valueText: '4,5' }, { indicatorId: tgId, valueText: '1,1' }]);

    // Bác sĩ thấy số lệch PDF → sửa và duyệt trong MỘT lần gọi.
    const approve = await http().post(`${QUEUE}/items/${item}/approve`).set(authed(doctorToken)).send({ conclusionText: 'Cholesterol cao nhẹ.', values: [{ indicatorId: cholId, valueText: '5,4' }] });
    expect(approve.status, JSON.stringify(approve.body)).toBe(200);

    const view = await sheet(doctorToken, item);
    expect(view.body.data.editable).toBe(false);
    const byName = new Map(rowsOf(view).map((r) => [r.name, r]));
    expect(byName.get('Cholesterol toàn phần (PDF)')).toMatchObject({ valueText: '5,4', flag: 'HIGH' });
    expect(byName.get('Triglycerid (PDF)')).toMatchObject({ valueText: '1,1', flag: 'NORMAL' });

    // Bản ký: không sửa trực tiếp được nữa.
    const locked = await save(nurseToken, item, [{ indicatorId: cholId, valueText: '3,9' }]);
    expect(locked.status).toBe(409);

    // Hồ sơ bệnh nhân: kết quả đã duyệt có chỉ số bất thường (cùng khuôn kết quả nội bộ).
    const patientId = (await privileged.encounter.findFirstOrThrow({ where: { id: encounterId } })).patientId;
    const results = await http().get(`/api/v1/paraclinical/lab/patients/${patientId}/results`).set(authed(doctorToken));
    expect(results.status, JSON.stringify(results.body)).toBe(200);
    const entry = (results.body.data.items as { itemId: string; partnerName: string | null; abnormals: { valueText: string; flag: string }[] }[]).find((r) => r.itemId === item)!;
    expect(entry.abnormals.map((a) => [a.valueText, a.flag])).toEqual([['5,4', 'HIGH']]);
    expect(entry.partnerName).toBe(partner.name); // dòng phụ "Đối tác …" ở danh sách

    // Diễn biến: điểm của kết quả đối tác mang tên đối tác (chú thích điểm trên biểu đồ).
    const base = `/api/v1/paraclinical/lab/patients/${patientId}`;
    const indicatorsRes = await http().get(`${base}/indicators`).set(authed(doctorToken));
    expect(indicatorsRes.status, JSON.stringify(indicatorsRes.body)).toBe(200);
    const chol = (indicatorsRes.body.data.items as { code: string; unit: string | null; name: string }[]).find((i) => i.name.startsWith('Cholesterol'))!;
    const trend = await http().get(`${base}/indicators/trend`).query({ code: chol.code, ...(chol.unit ? { unit: chol.unit } : {}) }).set(authed(doctorToken));
    expect(trend.status, JSON.stringify(trend.body)).toBe(200);
    expect((trend.body.data.points as { itemId: string; partnerName: string | null; valueText: string }[]).find((p) => p.itemId === item)).toMatchObject({ valueText: '5,4', partnerName: partner.name });
  });

  it('phân quyền: người không có quyền nhận kết quả không lưu được; chỉ xem cần lab_partner.read; chưa đăng nhập → 401', async () => {
    const { itemIds } = await receivedItems([svcLipid]);
    const item = itemIds[0]!;
    expect((await save(receptionistToken, item, [{ indicatorId: cholId, valueText: '5' }])).status).toBe(403);
    expect((await sheet(receptionistToken, item)).status).toBe(403);
    expect((await http().get(`${QUEUE}/items/${item}/indicators`)).status).toBe(401);
    expect((await http().put(`${QUEUE}/items/${item}/indicators`).send({ values: [] })).status).toBe(401);
    expect((await sheet(adminToken, item)).status).toBe(200);
  });

  it('cô lập: công ty B và chi nhánh khác cùng công ty không xem/lưu được (404); id lạ hoặc sai định dạng → 404/400; công tắc tắt → 409', async () => {
    const { itemIds } = await receivedItems([svcLipid]);
    const item = itemIds[0]!;
    await setToggle(tenantBAdminToken, true); // công tắc là của từng công ty
    expect((await sheet(tenantBAdminToken, item)).status).toBe(404);
    expect((await save(tenantBAdminToken, item, [{ indicatorId: cholId, valueText: '5' }])).status).toBe(404);
    expect((await sheet(nurseBToken, item)).status).toBe(404);
    expect((await save(nurseBToken, item, [{ indicatorId: cholId, valueText: '5' }])).status).toBe(404);
    expect((await http().post(`${QUEUE}/items/${item}/approve`).set(authed(tenantBAdminToken)).send({ values: [{ indicatorId: cholId, valueText: '5' }] })).status).toBe(404);
    expect((await sheet(adminToken, randomUUID())).status).toBe(404);
    expect((await http().get(`${QUEUE}/items/khong-phai-uuid/indicators`).set(authed(adminToken))).status).toBe(400);
    // Không có gì bị ghi từ các lần gọi bị chặn.
    expect(rowsOf(await sheet(adminToken, item)).every((r) => r.valueText === null)).toBe(true);

    await setToggle(adminToken, false);
    expect((await sheet(adminToken, item)).status).toBe(409);
    expect((await save(adminToken, item, [{ indicatorId: cholId, valueText: '5' }])).status).toBe(409);
    await setToggle(adminToken, true);
    expect((await sheet(adminToken, item)).status).toBe(200);
  });
});
