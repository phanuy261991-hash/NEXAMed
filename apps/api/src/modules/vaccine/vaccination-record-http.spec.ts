import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type {
  CompleteVaccinationObservationResponse,
  GetVaccinationAdministerResponse,
  GetVaccinationBookResponse,
  GetVaccinationOrderResponse,
  GetVaccinationWatchResponse,
  VaccinePackDetail,
} from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — Theo dõi sau tiêm + sổ tiêm ở hồ sơ (docs/DECISIONS.md #341 lát 4c): số phút theo dõi theo cấu hình chụp vào dòng sổ, màn Theo dõi lọc phòng đang trực, hoàn
 * thành (về trước giờ bắt buộc lý do) + số phiếu xác nhận + in lại, dặn dò chung + riêng vắc-xin, sổ tiêm (mũi kế tiếp), mũi tiêm nơi khác, đính chính theo nguồn, gộp hồ
 * sơ, phân quyền, cô lập chi nhánh/công ty, công tắc gói tắt.
 */
describe('HTTP e2e — theo dõi sau tiêm + sổ tiêm (/api/v1/vaccination-watch, /api/v1/vaccination-records)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;

  let adminToken: string;
  let receptionistToken: string;
  let doctorToken: string;
  let doctorId: string;
  let nurse: { id: string; token: string };
  let otherBranchToken: string;
  let tenantBToken: string;
  let warehouseId: string;
  let roomId: string;
  let room2Id: string;
  let hb: { id: string; drugId: string };
  let mmr: { id: string; drugId: string };
  let templateId: string;

  const W = '/api/v1/vaccination-watch';
  const R = '/api/v1/vaccination-records';
  const watch = async (token = nurse.token, roomId?: string): Promise<GetVaccinationWatchResponse> => {
    const res = await http().get(W).query(roomId ? { roomId } : {}).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as GetVaccinationWatchResponse;
  };
  const complete = (recordId: string, body: object, token = nurse.token) => http().post(`${W}/records/${recordId}/complete`).set(authed(token)).send(body);
  const book = async (patientId: string, token = adminToken): Promise<GetVaccinationBookResponse> => {
    const res = await http().get(`${R}/patient/${patientId}`).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as GetVaccinationBookResponse;
  };
  const addExternal = (patientId: string, body: object, token = adminToken) => http().post(`${R}/patient/${patientId}`).set(authed(token)).send(body);
  const amend = (recordId: string, body: object, token = adminToken) => http().post(`${R}/${recordId}/amend`).set(authed(token)).send(body);
  const setSettings = (body: object) => http().patch('/api/v1/clinic-settings').set(authed(adminToken)).send(body);

  async function createVaccine(name: string, doses: object[]): Promise<{ id: string; drugId: string }> {
    const created = await http().post('/api/v1/vaccines').set(authed(adminToken)).send({ name: `${name} ${randomUUID().slice(0, 6)}`, postVaccinationAdvice: `Dặn riêng ${name}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    expect(created.body.data.postVaccinationAdvice).toBe(`Dặn riêng ${name}`);
    const scheduled = await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(adminToken)).send({ version: created.body.data.version, doses });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const drug = await http()
      .post('/api/v1/drugs')
      .set(authed(adminToken))
      .send({ code: `VX-${randomUUID().slice(0, 8)}`, name: `${name} SP`, itemType: 'VACCINE', baseUnitCode: 'LIEU', manufacturerCode: 'TEST_MANUFACTURER', defaultSellPrice: 300_000, registrationNumber: 'QLVX-TEST-0005', countryOfOrigin: 'Bỉ', ingredients: [], units: [], isBatchManaged: true });
    expect(drug.status, JSON.stringify(drug.body)).toBe(200);
    const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(adminToken)).send({ drugId: drug.body.data.id });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    return { id: created.body.data.id as string, drugId: drug.body.data.id as string };
  }

  async function stockIn(drugId: string, quantity: number) {
    const created = await http()
      .post('/api/v1/inventory/receipts')
      .set(authed(adminToken))
      .send({ warehouseId, receiptType: 'OPENING_BALANCE', lines: [{ drugId, unitCode: 'LIEU', quantity, unitCost: 150_000, batchNo: `LOT-${randomUUID().slice(0, 6)}`, expiryDate: '2099-01-01' }] });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const approved = await http().post(`/api/v1/inventory/receipts/${created.body.data.id}/approve`).set(authed(adminToken)).send({ version: created.body.data.version });
    expect(approved.status, JSON.stringify(approved.body)).toBe(200);
  }

  async function makePatient(daysOld = 95): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - daysOld * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: {
        tenantId: fixture.tenantA.id,
        patientCode: `BN-STC-${n}`,
        fullName: `Bé sổ tiêm ${n}`,
        dob: new Date(dob),
        gender: 'male',
        phone: `09${String(n).padStart(8, '0').slice(-8)}`,
        relativeFullName: 'Nguyễn Thị Mẹ',
        relativeRelationship: 'Mẹ',
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
    return patient.id;
  }

  /** Bán gói + khám + ký chỉ định + gọi vào + ghi mũi 1 ở phòng tiêm đang trực; trả id dòng sổ. */
  async function administerDose(patientId: string): Promise<string> {
    const sold = await http()
      .post('/api/v1/vaccine-packs')
      .set(authed(receptionistToken))
      .send({ templateId, buyer: { kind: 'PATIENT', patientId }, extraDiscountPercent: 0, items: [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, drugId: hb.drugId, manualPlannedDate: null })), confirm: true });
    expect(sold.status, JSON.stringify(sold.body)).toBe(200);
    const pack = sold.body.data as VaccinePackDetail;
    const inv = await http().get(`/api/v1/billing/pack-invoices/${pack.invoiceId}`).set(authed(adminToken));
    expect((await http().post(`/api/v1/billing/pack-invoices/${pack.invoiceId}/pay`).set(authed(adminToken)).send({ method: 'CASH', version: inv.body.data.version })).status).toBe(200);

    const checkIn = await http()
      .post('/api/v1/reception/direct')
      .set(authed(receptionistToken))
      .send({ patientId, doctorId, services: [{ examTypeCode: 'KT', examTypeName: 'Khám trước tiêm', examTypePrice: 50_000, quantity: 1 }], receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL', allowsDeferredPayment: false, checkedInAt: new Date().toISOString() });
    expect(checkIn.status, JSON.stringify(checkIn.body)).toBe(200);
    const encounterId = checkIn.body.data.id as string;
    expect((await http().post(`/api/v1/billing/invoices/${encounterId}/pay`).set(authed(receptionistToken)).send({ method: 'CASH', version: 1 })).status).toBe(200);
    expect((await http().post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorToken)).send({ version: 1 })).status).toBe(200);

    const saved = await http().put(`/api/v1/encounters/${encounterId}/vaccination-orders/draft`).set(authed(doctorToken)).send({ version: null, items: [{ kind: 'PACK', packItemId: pack.items[0]!.id }] });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const draft = (saved.body.data as GetVaccinationOrderResponse).orders.find((o) => o.status === 'DRAFT')!;
    const signed = await http().post(`/api/v1/encounters/${encounterId}/vaccination-orders/draft/sign`).set(authed(doctorToken)).send({ version: draft.version });
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    const itemId = (signed.body.data as GetVaccinationOrderResponse).orders.find((o) => o.id === draft.id)!.items[0]!.id;

    expect((await http().post(`/api/v1/vaccination-queue/encounters/${encounterId}/claim`).set(authed(nurse.token)).send({})).status).toBe(200);
    const info = (await http().get(`/api/v1/vaccination-queue/items/${itemId}/administer`).set(authed(nurse.token))).body.data as GetVaccinationAdministerResponse;
    const done = await http()
      .post(`/api/v1/vaccination-queue/items/${itemId}/administer`)
      .set(authed(nurse.token))
      .send({ warehouseId, batchId: info.lots[0]!.batchId, administeredAt: new Date(Date.now() - 60_000).toISOString(), siteCode: 'THIGH_LEFT' });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    return (await privileged.vaccinationRecord.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, orderItemId: itemId, deletedAt: null } })).id;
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

    fixture = await createTwoTenantFixture(privileged, 'So tiem e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    const branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZST${Date.now() % 100000}`, name: 'Chi nhánh khác (sổ tiêm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: { name: string }, label: string, branches: string[]) => {
      const user = await h.createUser(tenantId, role, label, branches);
      return { id: user.id, token: await h.login(tenantId, user.username) };
    };
    adminToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'stc-admin', [branchA])).token;
    receptionistToken = (await login(fixture.tenantA.id, { name: 'receptionist' }, 'stc-recep', [branchA])).token;
    nurse = await login(fixture.tenantA.id, { name: 'nurse' }, 'stc-nurse', [branchA]);
    const doctor = await login(fixture.tenantA.id, { name: 'doctor' }, 'stc-doctor', [branchA]);
    doctorToken = doctor.token;
    doctorId = doctor.id;
    otherBranchToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'stc-admin-b2', [branchA2])).token;
    tenantBToken = (await login(fixture.tenantB.id, { name: 'clinic_admin' }, 'stc-admin-tb', [])).token;

    warehouseId = (await http().get('/api/v1/warehouses').set(authed(adminToken))).body.data.items[0].id as string;
    const mkRoom = async (name: string) => {
      const room = await http().post('/api/v1/rooms').set(authed(adminToken)).send({ name, roomKind: 'VACCINATION' });
      expect(room.status, JSON.stringify(room.body)).toBe(200);
      return room.body.data.id as string;
    };
    roomId = await mkRoom(`Phòng tiêm A ${randomUUID().slice(0, 4)}`);
    room2Id = await mkRoom(`Phòng tiêm B ${randomUUID().slice(0, 4)}`);
    const station = await http().post('/api/v1/exam-stations').set(authed(adminToken)).send({ roomId, name: 'Bàn 1' });
    expect(station.status, JSON.stringify(station.body)).toBe(200);
    expect((await http().post('/api/v1/vaccination-queue/session').set(authed(nurse.token)).send({ roomId, stationId: station.body.data.id })).status).toBe(200);

    hb = await createVaccine('Viêm gan B', [
      { doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null },
      { doseNo: 2, isBooster: false, minAge: { value: 1, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
    ]);
    mmr = await createVaccine('Sởi', [
      { doseNo: 1, isBooster: false, minAge: { value: 9, unit: 'MONTH' }, minInterval: null },
      { doseNo: 2, isBooster: false, minAge: { value: 15, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
    ]);
    const template = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(adminToken))
      .send({
        name: `Gói sổ tiêm ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 0,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 12,
        isActive: true,
        items: [1, 2].map((doseNo) => ({ vaccineId: hb.id, doseNo, defaultDrugId: hb.drugId })),
      });
    expect(template.status, JSON.stringify(template.body)).toBe(200);
    templateId = template.body.data.id as string;
    await stockIn(hb.drugId, 10);
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('cấu hình: số phút theo dõi 15–120 + dặn dò chung; mũi ghi sau đó chụp đúng số phút', async () => {
    expect((await setSettings({ vaccineObservationMinutes: 10 })).status).toBe(400);
    const saved = await setSettings({ vaccineObservationMinutes: 20, vaccinePostAdvice: 'Theo dõi nhiệt độ 24 giờ.' });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data).toMatchObject({ vaccineObservationMinutes: 20, vaccinePostAdvice: 'Theo dõi nhiệt độ 24 giờ.' });
    const recordId = await administerDose(await makePatient());
    expect((await privileged.vaccinationRecord.findUniqueOrThrow({ where: { id: recordId } })).observationMinutes).toBe(20);
    expect((await setSettings({ vaccineObservationMinutes: 30 })).status).toBe(200);
  });

  it('màn Theo dõi: mặc định phòng đang trực, lọc phòng khác / tất cả; hoàn thành (về trước giờ bắt buộc lý do) + phiếu xác nhận + in lại', async () => {
    const patientId = await makePatient();
    const recordId = await administerDose(patientId);

    const mine = await watch();
    expect(mine.roomId).toBe(roomId);
    const row = mine.rows.find((r) => r.recordId === recordId)!;
    expect(row).toMatchObject({ kind: 'PACK', doseNo: 1, doseCount: 2, observationMinutes: 30, stationName: 'Bàn 1' });
    expect(row.patient.id).toBe(patientId);
    expect((await watch(nurse.token, room2Id)).rows.some((r) => r.recordId === recordId)).toBe(false);
    const all = await watch(nurse.token, 'ALL');
    expect(all.roomId).toBeNull();
    expect(all.rows.some((r) => r.recordId === recordId)).toBe(true);
    // Người chưa trực (quản trị) xem mặc định cả chi nhánh.
    expect((await watch(adminToken)).roomId).toBeNull();

    // Chưa đủ 30 phút: thiếu lý do → 422; phản ứng thiếu mô tả → 400.
    const early = await complete(recordId, { reaction: 'NORMAL' });
    expect(early.status, JSON.stringify(early.body)).toBe(422);
    expect(early.body.error.code).toBe('VACCINATION_RECORD_INVALID');
    expect((await complete(recordId, { reaction: 'MILD', earlyLeaveReason: 'Gia đình có việc' })).status).toBe(400);
    const done = await complete(recordId, { reaction: 'MILD', reactionNote: 'Sưng đỏ 1 cm', earlyLeaveReason: 'Gia đình có việc gấp' });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const body = done.body.data as CompleteVaccinationObservationResponse;
    expect(body.watch.rows.some((r) => r.recordId === recordId)).toBe(false);
    expect(body.confirmation.observation).toMatchObject({ reaction: 'MILD', reactionNote: 'Sưng đỏ 1 cm', earlyLeaveReason: 'Gia đình có việc gấp' });
    expect(body.confirmation.observation.confirmNo).toMatch(/^XN-\d{6}$/);
    expect(body.confirmation).toMatchObject({ batchNo: expect.any(String), siteCode: 'THIGH_LEFT', observationMinutes: 30, doseNo: 1, doseCount: 2 });
    expect(body.confirmation.advice).toEqual(['Theo dõi nhiệt độ 24 giờ.', 'Dặn riêng Viêm gan B']);
    expect((await complete(recordId, { reaction: 'NORMAL', earlyLeaveReason: 'x' })).status).toBe(409);
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'vaccination.observation_completed', entityId: body.confirmation.observation.id } })).toBe(1);

    // In lại từ sổ (quyền xem bệnh nhân, mọi chi nhánh của công ty); công ty khác → 404.
    const reprint = await http().get(`${R}/${recordId}/confirmation`).set(authed(receptionistToken));
    expect(reprint.status, JSON.stringify(reprint.body)).toBe(200);
    expect(reprint.body.data.observation.confirmNo).toBe(body.confirmation.observation.confirmNo);
    expect((await http().get(`${R}/${recordId}/confirmation`).set(authed(otherBranchToken))).status).toBe(200);
    expect((await http().get(`${R}/${recordId}/confirmation`).set(authed(tenantBToken))).status).toBe(404);
  });

  it('sổ tiêm: mũi tại phòng khám + mũi nơi khác, người giám hộ, mũi kế tiếp; ghi mũi nơi khác kiểm lịch/ngày', async () => {
    const patientId = await makePatient(300);
    const recordId = await administerDose(patientId);
    let b = await book(patientId);
    expect(b.patient.guardianName).toBe('Nguyễn Thị Mẹ — Mẹ');
    expect(b.records).toHaveLength(1);
    expect(b.records[0]).toMatchObject({ id: recordId, source: 'CLINIC', kind: 'PACK', observation: null, amendableHere: true, history: [] });
    expect(b.vaccines.map((v) => v.id)).toEqual(expect.arrayContaining([hb.id, mmr.id]));
    // Viêm gan B mũi 2 cách mũi 1 một tháng → Chưa đến; Sởi mũi 1 (9 tháng) đã đến tuổi (bé ~10 tháng) → Đến hạn.
    expect(b.nextDoses.find((d) => d.vaccineId === hb.id)).toMatchObject({ doseNo: 2, basis: 'INTERVAL', status: 'LATER', previousDoseNo: 1 });
    expect(b.nextDoses.find((d) => d.vaccineId === mmr.id)).toMatchObject({ doseNo: 1, basis: 'MIN_AGE', status: 'DUE' });

    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    expect((await addExternal(patientId, { vaccineId: mmr.id, doseNo: 3, administeredDate: today, place: 'BV Từ Dũ' })).status).toBe(422);
    expect((await addExternal(patientId, { vaccineId: mmr.id, doseNo: 1, administeredDate: tomorrow, place: 'BV Từ Dũ' })).status).toBe(422);
    expect((await addExternal(patientId, { vaccineId: mmr.id, doseNo: 1, administeredDate: '2020-01-01', place: 'BV Từ Dũ' })).status).toBe(422);
    expect((await addExternal(patientId, { vaccineId: mmr.id, doseNo: 1, administeredDate: today, place: '' })).status).toBe(400);
    const added = await addExternal(patientId, { vaccineId: mmr.id, doseNo: 1, administeredDate: today, place: 'BV Từ Dũ', note: 'Theo sổ giấy' }, nurse.token);
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    b = added.body.data as GetVaccinationBookResponse;
    const ext = b.records.find((r) => r.source === 'EXTERNAL')!;
    expect(ext).toMatchObject({ vaccineId: mmr.id, doseNo: 1, externalPlace: 'BV Từ Dũ', note: 'Theo sổ giấy', product: null, batchNo: null, branchName: null, amendableHere: true });
    expect(b.nextDoses.find((d) => d.vaccineId === mmr.id)).toMatchObject({ doseNo: 2, status: 'LATER' });
    const row = await privileged.vaccinationRecord.findUniqueOrThrow({ where: { id: ext.id } });
    expect(row).toMatchObject({ branchId: null, encounterId: null, drugId: null, batchId: null, stockIssueId: null, signedBy: nurse.id, observationMinutes: null });
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'vaccination.external_recorded', entityId: ext.id } })).toBe(1);
  });

  it('đính chính: mũi nơi khác sửa mọi ô; mũi tại phòng khám chỉ giờ/vị trí/tình trạng, cùng ngày, đúng chi nhánh; lệch phiên bản → 409; lịch sử', async () => {
    const patientId = await makePatient(300);
    const recordId = await administerDose(patientId);
    const added = await addExternal(patientId, { vaccineId: mmr.id, doseNo: 1, administeredDate: new Date().toISOString().slice(0, 10), place: 'BV Từ Dũ' });
    const ext = (added.body.data as GetVaccinationBookResponse).records.find((r) => r.source === 'EXTERNAL')!;

    // Nơi khác: gửi phần phòng khám → 422; thiếu lý do → 400.
    expect((await amend(ext.id, { version: ext.version, reason: 'Sai', clinic: { administeredAt: new Date().toISOString(), siteCode: 'ORAL' } })).status).toBe(422);
    expect((await amend(ext.id, { version: ext.version, reason: '', external: { vaccineId: hb.id, doseNo: 2, administeredDate: '2026-12-01', place: 'X' } })).status).toBe(400);
    const extDate = new Date(Date.now() - 20 * 86_400_000).toISOString().slice(0, 10);
    const amended = await amend(ext.id, { version: ext.version, reason: 'Ghi nhầm vắc-xin', external: { vaccineId: hb.id, doseNo: 2, administeredDate: extDate, place: 'TT Y tế Quận 1' } });
    expect(amended.status, JSON.stringify(amended.body)).toBe(200);
    const after = (amended.body.data as GetVaccinationBookResponse).records.find((r) => r.source === 'EXTERNAL')!;
    expect(after).toMatchObject({ vaccineId: hb.id, doseNo: 2, externalPlace: 'TT Y tế Quận 1' });
    expect(after.id).not.toBe(ext.id);
    expect(after.history).toEqual([expect.objectContaining({ reason: 'Ghi nhầm vắc-xin' })]);
    expect(await privileged.vaccinationRecord.findUniqueOrThrow({ where: { id: ext.id } })).toMatchObject({ deletedReason: 'Đính chính' });
    // Bản cũ đã bị đính chính → 404; phiên bản cũ của bản mới → 409.
    expect((await amend(ext.id, { version: ext.version, reason: 'Lần nữa', external: { vaccineId: hb.id, doseNo: 2, administeredDate: extDate, place: 'Y' } })).status).toBe(404);
    expect((await amend(after.id, { version: after.version + 1, reason: 'Lần nữa', external: { vaccineId: hb.id, doseNo: 2, administeredDate: extDate, place: 'Y' } })).status).toBe(409);

    // Tại phòng khám: đổi tình trạng khi chưa hoàn thành theo dõi → 409; giờ sang ngày khác → 422; chi nhánh khác → 409.
    const clinic = (await book(patientId)).records.find((r) => r.id === recordId)!;
    const sameDay = new Date(new Date(clinic.administeredAt).getTime() - 5 * 60_000).toISOString();
    expect((await amend(recordId, { version: clinic.version, reason: 'Sai', clinic: { administeredAt: sameDay, siteCode: 'ARM_LEFT', reaction: 'NORMAL' } })).status).toBe(409);
    expect((await amend(recordId, { version: clinic.version, reason: 'Sai', clinic: { administeredAt: new Date(Date.now() - 3 * 86_400_000).toISOString(), siteCode: 'ARM_LEFT' } })).status).toBe(422);
    const otherBranch = await amend(recordId, { version: clinic.version, reason: 'Sai', clinic: { administeredAt: sameDay, siteCode: 'ARM_LEFT' } }, otherBranchToken);
    expect(otherBranch.status, JSON.stringify(otherBranch.body)).toBe(409);
    expect((await book(patientId, otherBranchToken)).records.find((r) => r.id === recordId)!.amendableHere).toBe(false);

    const done = await complete(recordId, { reaction: 'NORMAL', earlyLeaveReason: 'Về sớm' });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const confirmNo = (done.body.data as CompleteVaccinationObservationResponse).confirmation.observation.confirmNo;
    const withObs = (await book(patientId)).records.find((r) => r.id === recordId)!;
    const fixed = await amend(recordId, { version: withObs.version, reason: 'Ghi nhầm vị trí và phản ứng', clinic: { administeredAt: sameDay, siteCode: 'ARM_LEFT', reaction: 'SEVERE', reactionNote: 'Sốt 39 độ, đã xử trí' } }, doctorToken);
    expect(fixed.status, JSON.stringify(fixed.body)).toBe(200);
    const newRow = (fixed.body.data as GetVaccinationBookResponse).records.find((r) => r.source === 'CLINIC')!;
    expect(newRow).toMatchObject({ siteCode: 'ARM_LEFT', administeredAt: sameDay, observation: { confirmNo, reaction: 'SEVERE', reactionNote: 'Sốt 39 độ, đã xử trí', earlyLeaveReason: 'Về sớm' } });
    expect(newRow.batchNo).toBe(withObs.batchNo);
    expect(newRow.history).toHaveLength(1);
    // Mũi chỉ định vẫn trỏ đúng một dòng sổ còn hiệu lực; in lại phiếu theo bản mới.
    expect(await privileged.vaccinationRecord.count({ where: { tenantId: fixture.tenantA.id, patientId, source: 'CLINIC', deletedAt: null } })).toBe(1);
    const reprint = await http().get(`${R}/${newRow.id}/confirmation`).set(authed(adminToken));
    expect(reprint.body.data).toMatchObject({ siteCode: 'ARM_LEFT', observation: { confirmNo, reaction: 'SEVERE' } });
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'vaccination.record_amended', entityId: newRow.id } })).toBe(1);
  });

  it('gộp hồ sơ: mũi tiêm nơi khác đi theo hồ sơ đích', async () => {
    const source = await makePatient(300);
    const target = await makePatient(300);
    const added = await addExternal(source, { vaccineId: mmr.id, doseNo: 1, administeredDate: new Date().toISOString().slice(0, 10), place: 'BV Nhi Đồng 1' });
    expect(added.status, JSON.stringify(added.body)).toBe(200);
    const merged = await http().post('/api/v1/patients/merge').set(authed(adminToken)).send({ sourceId: source, targetId: target });
    expect(merged.status, JSON.stringify(merged.body)).toBe(200);
    expect((await book(target)).records.map((r) => r.externalPlace)).toEqual(['BV Nhi Đồng 1']);
  });

  it('phân quyền: lễ tân không có Ghi sổ tiêm / Thực hiện tiêm → 403; bác sĩ ghi sổ được nhưng không vào màn Theo dõi', async () => {
    const patientId = await makePatient(300);
    const body = { vaccineId: mmr.id, doseNo: 1, administeredDate: new Date().toISOString().slice(0, 10), place: 'BV Từ Dũ' };
    expect((await addExternal(patientId, body, receptionistToken)).status).toBe(403);
    expect((await amend(randomUUID(), { version: 1, reason: 'x', external: { ...body } }, receptionistToken)).status).toBe(403);
    expect((await http().get(W).set(authed(receptionistToken))).status).toBe(403);
    expect((await http().get(W).set(authed(doctorToken))).status).toBe(403);
    expect((await addExternal(patientId, body, doctorToken)).status).toBe(200);
    expect((await http().get(`${R}/patient/${patientId}`).set(authed(receptionistToken))).status).toBe(200);
  });

  it('cô lập: chi nhánh khác không thấy / không hoàn thành mũi của chi nhánh A (404); công ty khác không thấy sổ (404)', async () => {
    const patientId = await makePatient();
    const recordId = await administerDose(patientId);
    expect((await watch(otherBranchToken, 'ALL')).rows.some((r) => r.recordId === recordId)).toBe(false);
    expect((await http().get(W).query({ roomId }).set(authed(otherBranchToken))).status).toBe(404);
    expect((await complete(recordId, { reaction: 'NORMAL', earlyLeaveReason: 'x' }, otherBranchToken)).status).toBe(404);
    expect((await http().get(`${R}/patient/${patientId}`).set(authed(otherBranchToken))).status).toBe(200);
    expect((await http().get(`${R}/patient/${patientId}`).set(authed(tenantBToken))).status).toBe(404);
    expect((await complete(recordId, { reaction: 'NORMAL', earlyLeaveReason: 'x' }, tenantBToken)).status).toBe(404);
    expect((await amend(recordId, { version: 1, reason: 'x', clinic: { administeredAt: new Date().toISOString(), siteCode: 'ORAL' } }, tenantBToken)).status).toBe(404);
    expect((await addExternal(patientId, { vaccineId: mmr.id, doseNo: 1, administeredDate: '2026-12-01', place: 'X' }, tenantBToken)).status).toBe(404);
    // Vẫn chưa hoàn thành ở chi nhánh A.
    expect((await watch()).rows.some((r) => r.recordId === recordId)).toBe(true);
  });

  it('gói Tiêm chủng tắt → 409 MODULE_NOT_ENABLED', async () => {
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, []));
    const off = await http().get(W).set(authed(tenantBToken));
    expect(off.status).toBe(409);
    expect(off.body.error.code).toBe('MODULE_NOT_ENABLED');
    expect((await http().get(`${R}/patient/${randomUUID()}`).set(authed(tenantBToken))).status).toBe(409);
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, ['vaccination']));
  });
});
