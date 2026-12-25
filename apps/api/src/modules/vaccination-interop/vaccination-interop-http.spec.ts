import { randomUUID } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import type {
  GetVaccinationAdministerResponse,
  GetVaccinationBookResponse,
  GetVaccinationOrderResponse,
  ImmunizationProfileResponse,
  ListVaccinationSubmissionsResponse,
  VaccinationSubmissionStatus,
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
import { VaccinationSubmissionService } from './vaccination-submission.service';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — Liên thông tiêm chủng quốc gia (docs/DECISIONS.md #353) với máy chủ GIẢ, không bao giờ gọi hệ thống thật: khoá gửi tới khi kết nối thử thành công, tài khoản theo chi
 * nhánh, hồ sơ tiêm chủng, xếp hàng khi ký mũi, gửi nền, từ chối / mất mạng / 401, đính chính, gộp hồ sơ, phân quyền, cô lập chi nhánh và công ty.
 */
describe('HTTP e2e — liên thông tiêm chủng quốc gia (/api/v1/vaccination-interop)', () => {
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
  let hb: { id: string; drugId: string };
  let branchA: string;
  let branchA2: string;
  let templateId: string;
  /** "Thiếu N mục" ở hộp Ghi mũi tiêm của lần tiêm gần nhất. */
  let lastMissing: GetVaccinationAdministerResponse['interopMissing'];

  // ---------- Máy chủ giả ----------
  let gateway: Server;
  let gatewayUrl: string;
  const calls: { path: string; auth?: string; body: Record<string, unknown> }[] = [];
  const json = (res: ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const okLogin = (res: ServerResponse, body: Record<string, unknown>) => (body.password === 'mk-dung' ? json(res, 200, { token: `tok-${body.username}` }) : json(res, 401, { message: 'Sai mật khẩu' }));
  let onAuth = okLogin;
  let onSubmit: (res: ServerResponse) => void = (res) => json(res, 200, { success: true, message: 'OK' });

  const I = '/api/v1/vaccination-interop';
  const call = async <T>(req: ReturnType<ReturnType<typeof http>['get']>, status = 200): Promise<T> => {
    const res = await req;
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    return (status === 200 ? res.body.data : res.body.error) as T;
  };
  const patchSettings = (body: object, status = 200, token = adminToken) => call<Record<string, unknown>>(http().patch(`${I}/settings`).set(authed(token)).send(body), status);
  const saveAccount = (branchId: string, body: object, status = 200, token = adminToken) => call<{ items: Record<string, unknown>[] }>(http().put(`${I}/accounts/${branchId}`).set(authed(token)).send(body), status);
  const test = (branchId: string) => call<{ outcome: string; message: string }>(http().post(`${I}/accounts/${branchId}/test`).set(authed(adminToken)).send({}));
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  const list = (token = nurse.token, query: { status?: VaccinationSubmissionStatus; search?: string } = {}) =>
    call<ListVaccinationSubmissionsResponse>(http().get(`${I}/submissions`).query({ dateFrom: today(), dateTo: today(), ...query }).set(authed(token)));
  const send = (id: string, status = 200, token = nurse.token) => call<{ outcome: string; message: string; code: string; row: { status: string; errors: string[] } }>(http().post(`${I}/submissions/${id}/send`).set(authed(token)).send({}), status);
  const profileUrl = (patientId: string) => `/api/v1/patients/${patientId}/immunization-profile`;
  const getProfile = (patientId: string, token = nurse.token) => call<ImmunizationProfileResponse>(http().get(profileUrl(patientId)).set(authed(token)));
  const runJob = () => app.get(VaccinationSubmissionService).runDueForTenant(fixture.tenantA.id);
  const submissionOf = (recordId: string) => privileged.vaccinationSubmission.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, recordId } });

  const PLACE = { sameAsCurrent: false, provinceCode: '26', wardCode: '70305005', detail: null };
  const SAME = { sameAsCurrent: true, provinceCode: null, wardCode: null, detail: null };
  async function fillProfile(patientId: string, over: object = {}): Promise<ImmunizationProfileResponse> {
    const p = await getProfile(patientId);
    return call(http().put(profileUrl(patientId)).set(authed(nurse.token)).send({
      patientVersion: p.patientVersion, profileVersion: p.profileVersion, nationalId: String(Math.floor(Math.random() * 1e12)).padStart(12, '0'), ethnicity: '1', nationality: 'VNM',
      permanent: SAME, hometown: PLACE, birth: PLACE, birthRegistration: SAME, father: p.father, mother: { ...p.mother, birthYear: 1995, nationalId: '052195000002' }, ...over,
    }));
  }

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
        patientCode: `BN-LT-${n}`,
        fullName: `Bé liên thông ${n}`,
        dob: new Date(dob),
        gender: 'male',
        addressJson: { street: '12 Lê Lợi', ward: '60319078', province: '24' },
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
    lastMissing = info.interopMissing;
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

    gateway = createServer((req, res) => {
      let raw = '';
      req.on('data', (c) => (raw += c));
      req.on('end', () => {
        const body = JSON.parse(raw || '{}') as Record<string, unknown>;
        calls.push({ path: req.url!, auth: req.headers.authorization, body });
        if (req.url === '/auth') onAuth(res, body);
        else onSubmit(res);
      });
    });
    await new Promise<void>((resolve) => gateway.listen(0, '127.0.0.1', resolve));
    gatewayUrl = `http://127.0.0.1:${(gateway.address() as AddressInfo).port}`;

    fixture = await createTwoTenantFixture(privileged, 'Lien thong tiem e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZLT${Date.now() % 100000}`, name: 'Chi nhánh khác (sổ tiêm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: { name: string }, label: string, branches: string[]) => {
      const user = await h.createUser(tenantId, role, label, branches);
      return { id: user.id, token: await h.login(tenantId, user.username) };
    };
    adminToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'lt-admin', [branchA])).token;
    receptionistToken = (await login(fixture.tenantA.id, { name: 'receptionist' }, 'lt-recep', [branchA])).token;
    nurse = await login(fixture.tenantA.id, { name: 'nurse' }, 'lt-nurse', [branchA]);
    const doctor = await login(fixture.tenantA.id, { name: 'doctor' }, 'lt-doctor', [branchA]);
    doctorToken = doctor.token;
    doctorId = doctor.id;
    otherBranchToken = (await login(fixture.tenantA.id, { name: 'clinic_admin' }, 'lt-admin-b2', [branchA2])).token;
    tenantBToken = (await login(fixture.tenantB.id, { name: 'clinic_admin' }, 'lt-admin-tb', [])).token;

    warehouseId = (await http().get('/api/v1/warehouses').set(authed(adminToken))).body.data.items[0].id as string;
    const mkRoom = async (name: string) => {
      const room = await http().post('/api/v1/rooms').set(authed(adminToken)).send({ name, roomKind: 'VACCINATION' });
      expect(room.status, JSON.stringify(room.body)).toBe(200);
      return room.body.data.id as string;
    };
    roomId = await mkRoom(`Phòng tiêm A ${randomUUID().slice(0, 4)}`);
    await mkRoom(`Phòng tiêm B ${randomUUID().slice(0, 4)}`);
    const station = await http().post('/api/v1/exam-stations').set(authed(adminToken)).send({ roomId, name: 'Bàn 1' });
    expect(station.status, JSON.stringify(station.body)).toBe(200);
    expect((await http().post('/api/v1/vaccination-queue/session').set(authed(nurse.token)).send({ roomId, stationId: station.body.data.id })).status).toBe(200);

    hb = await createVaccine('Viêm gan B', [
      { doseNo: 1, isBooster: false, minAge: { value: 0, unit: 'DAY' }, minInterval: null },
      { doseNo: 2, isBooster: false, minAge: { value: 1, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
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
    await new Promise((resolve) => gateway.close(resolve));
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('mặc định tắt: không xếp hàng, hộp ghi mũi không nhắc, hồ sơ tiêm chủng trả 409', async () => {
    expect(await call(http().get(`${I}/status`).set(authed(nurse.token)))).toEqual({ enabled: false });
    const patientId = await makePatient();
    const recordId = await administerDose(patientId);
    expect(lastMissing).toBeNull();
    expect(await privileged.vaccinationSubmission.count({ where: { recordId } })).toBe(0);
    expect((await call<{ code: string }>(http().get(profileUrl(patientId)).set(authed(nurse.token)), 409)).code).toBe('VACCINATION_INTEROP_DISABLED');
  });

  it('cấu hình: chưa kết nối thử thì khoá gửi; tài khoản theo chi nhánh, không trả mật khẩu; đổi địa chỉ thì tắt gửi', async () => {
    const base = { enabled: true, sendEnabled: false, gatewayUrl };
    expect(await patchSettings(base)).toMatchObject({ ...base, canEnableSend: false });
    expect(await patchSettings({ ...base, sendEnabled: true }, 409)).toMatchObject({ code: 'VACCINATION_INTEROP_SEND_LOCKED' });
    expect(await saveAccount(branchA, { facilityName: 'PK A', username: 'pka' }, 422)).toMatchObject({ code: 'VACCINATION_INTEROP_PASSWORD_REQUIRED' });
    await saveAccount(branchA, { facilityName: 'PK A', username: 'pka', password: 'mk-sai' });
    expect((await test(branchA)).outcome).toBe('REJECTED');
    expect((await test(branchA2)).outcome).toBe('NOT_CONFIGURED');
    const saved = await saveAccount(branchA, { facilityName: 'PK A', username: 'pka', password: 'mk-dung' });
    expect(JSON.stringify(saved)).not.toContain('mk-dung');
    expect(saved.items.find((i) => i.branchId === branchA)).toMatchObject({ username: 'pka', hasPassword: true, verifiedAt: null });
    expect((await test(branchA)).outcome).toBe('OK');
    // Lấy token lần hai trong 15 phút: không gọi lại hệ thống quốc gia.
    const before = calls.length;
    expect(await test(branchA)).toMatchObject({ outcome: 'OK', message: expect.stringContaining('15 phút') });
    expect(calls.length).toBe(before);
    expect(await patchSettings({ ...base, sendEnabled: true })).toMatchObject({ sendEnabled: true, canEnableSend: true });
    expect(await patchSettings({ ...base, sendEnabled: true, gatewayUrl: 'http://localhost:9' })).toMatchObject({ sendEnabled: false, canEnableSend: false });
    await patchSettings(base);
    const stored = await privileged.auditLog.findMany({ where: { tenantId: fixture.tenantA.id, action: { startsWith: 'vaccination_interop.' } } });
    expect(stored.length).toBeGreaterThan(4);
    expect(JSON.stringify(stored)).not.toMatch(/mk-dung|mk-sai|tok-/);
  });

  it('hồ sơ tiêm chủng: lấy sẵn mẹ từ người thân, lưu vào hồ sơ bệnh nhân, trùng số định danh / lệch phiên bản → 409, nhật ký không có giá trị', async () => {
    const patientId = await makePatient();
    const p = await getProfile(patientId);
    expect(p).toMatchObject({ profileVersion: null, mother: { fullName: 'Nguyễn Thị Mẹ' }, father: { fullName: null }, current: { wardCode: '60319078', detail: '12 Lê Lợi' } });
    expect(p.missing.map((m) => m.code)).toEqual(['NATIONAL_ID', 'ETHNICITY', 'PERMANENT_ADDRESS', 'HOMETOWN', 'BIRTH_PLACE', 'BIRTH_REGISTRATION']);
    const saved = await fillProfile(patientId, { nationalId: '052326999001' });
    expect(saved).toMatchObject({ profileVersion: 1, nationalId: '052326999001', ethnicity: '1', permanent: SAME, mother: { birthYear: 1995, nationalId: '052195000002' }, missing: [] });
    const row = await privileged.patientImmunizationProfile.findFirstOrThrow({ where: { patientId } });
    expect(Buffer.from(row.motherNationalIdEnc!).toString('latin1')).not.toContain('052195000002');
    // Lưu lại không đổi gì: hồ sơ bệnh nhân không tăng phiên bản.
    const again = await fillProfile(patientId, { nationalId: '052326999001' });
    expect(again.patientVersion).toBe(saved.patientVersion);

    const other = await makePatient();
    const body = { ...(await getProfile(other)), nationalId: '052326999001' };
    expect((await call<{ code: string }>(http().put(profileUrl(other)).set(authed(nurse.token)).send(body), 409)).code).toBe('PATIENT_DUPLICATE_NATIONAL_ID');
    expect(await privileged.patientImmunizationProfile.count({ where: { patientId: other } })).toBe(0);
    expect((await call<{ code: string }>(http().put(profileUrl(patientId)).set(authed(nurse.token)).send({ ...again, profileVersion: 1 }), 409)).code).toBe('CONCURRENT_MODIFICATION');
    const audit = await privileged.auditLog.findMany({ where: { entityId: patientId, action: 'patient_immunization_profile.saved' } });
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit)).not.toMatch(/052326999001|052195000002/);
  });

  it('ký mũi → xếp hàng; thiếu thông tin → bổ sung → gửi nền đúng gói; đính chính sau khi gửi → trạng thái riêng, không gửi lại', async () => {
    const patientId = await makePatient();
    const recordId = await administerDose(patientId);
    expect(lastMissing!.map((m) => m.code)).toEqual(expect.arrayContaining(['NATIONAL_ID', 'ANTIGEN']));
    await saveAccount(branchA, { facilityName: 'PK A', username: 'pka', password: 'mk-dung' });
    await test(branchA);
    await patchSettings({ enabled: true, sendEnabled: true, gatewayUrl });

    let page = await list();
    expect(page.items[0]).toMatchObject({ status: 'NEEDS_INFO', vaccineName: 'Viêm gan B SP', doseNo: 1 });
    expect(page.counts).toMatchObject({ ALL: 1, NEEDS_INFO: 1, PENDING: 0 });
    calls.length = 0;
    await runJob();
    expect(calls).toHaveLength(0);
    expect(await submissionOf(recordId)).toMatchObject({ status: 'PENDING', attempts: 0, lockedUntil: null });

    const vaccine = (await http().get('/api/v1/vaccines').set(authed(adminToken))).body.data.items.find((v: { id: string }) => v.id === hb.id);
    const updated = await call<{ interopAntigen: string; version: number }>(http().patch(`/api/v1/vaccines/${hb.id}`).set(authed(adminToken)).send({ name: vaccine.name, disease: vaccine.disease, postVaccinationAdvice: vaccine.postVaccinationAdvice, isActive: true, version: vaccine.version, interopAntigen: 'HepB' }));
    expect(updated.interopAntigen).toBe('HepB');
    // Client cũ không gửi hai ô: giữ nguyên.
    expect(await call(http().patch(`/api/v1/vaccines/${hb.id}`).set(authed(adminToken)).send({ name: vaccine.name, disease: vaccine.disease, postVaccinationAdvice: vaccine.postVaccinationAdvice, isActive: true, version: updated.version }))).toMatchObject({ interopAntigen: 'HepB' });
    await fillProfile(patientId, { nationalId: '052326999002' });
    page = await list(nurse.token, { status: 'PENDING', search: 'be lien thong' });
    expect(page).toMatchObject({ total: 1, counts: { PENDING: 1, NEEDS_INFO: 0 } });
    expect((await list(nurse.token, { search: '%' })).counts.ALL).toBe(0);

    await runJob();
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ path: '/doi_tuong_tiem', auth: 'Bearer tok-pka', body: { SoDinhDanh: '052326999002', KhangNguyen: 'HepB', TenVacXin: 'Viêm gan B SP', CoSoTiem: 'PK A', MaXaNoiThuongTru: '23954', MaXaNoiSinh: '24846', TenMe: 'Nguyễn Thị Mẹ' } });
    const sent = await submissionOf(recordId);
    expect(sent).toMatchObject({ status: 'SENT', attempts: 1, errors: [] });
    expect(sent.sentAt).not.toBeNull();
    await runJob();
    expect(calls).toHaveLength(1);
    expect((await send(sent.id, 409)).code).toBe('VACCINATION_SUBMISSION_NOT_SENDABLE');

    const record = await privileged.vaccinationRecord.findUniqueOrThrow({ where: { id: recordId } });
    const amended = await call<GetVaccinationBookResponse>(http().post(`/api/v1/vaccination-records/${recordId}/amend`).set(authed(nurse.token)).send({ version: record.version, reason: 'Ghi nhầm vị trí', clinic: { administeredAt: record.administeredAt.toISOString(), siteCode: 'THIGH_RIGHT' } }));
    expect(await privileged.vaccinationSubmission.findUniqueOrThrow({ where: { id: sent.id } })).toMatchObject({ status: 'AMENDED', recordId: amended.records[0]!.id });
    await runJob();
    expect(calls).toHaveLength(1);
    expect((await list()).counts).toMatchObject({ AMENDED: 1, SENT: 0 });
  });

  it('từ chối → Lỗi, gửi lại được; mất mạng → hẹn lại; 401 trong 15 phút → chờ, không đăng nhập dồn; mật khẩu sai → giữ chờ; đính chính trước khi gửi → gửi bản mới', async () => {
    const patientId = await makePatient();
    await fillProfile(patientId);
    const recordId = await administerDose(patientId);
    expect(lastMissing).toEqual([]);
    const { id } = await submissionOf(recordId);

    onSubmit = (res) => json(res, 422, { message: 'SoDinhDanh không hợp lệ' });
    expect(await send(id)).toMatchObject({ outcome: 'REJECTED', row: { status: 'FAILED', errors: ['SoDinhDanh không hợp lệ'] } });
    onSubmit = (res) => json(res, 503, {});
    expect(await send(id)).toMatchObject({ outcome: 'UNREACHABLE', row: { status: 'PENDING' } });
    const waiting = await submissionOf(recordId);
    expect(waiting.attempts).toBe(2);
    expect(waiting.nextAttemptAt!.getTime()).toBeGreaterThan(Date.now());
    onSubmit = (res) => json(res, 401, {});
    calls.length = 0;
    expect((await send(id)).outcome).toBe('NOT_READY');
    expect(calls.map((c) => c.path)).toEqual(['/doi_tuong_tiem']);

    // Quá 15 phút, mật khẩu đã đổi trên hệ thống quốc gia: bị từ chối đăng nhập → tài khoản mất dấu kết nối, mũi vẫn chờ.
    await privileged.vaccinationInteropCredential.updateMany({ where: { tenantId: fixture.tenantA.id, branchId: branchA }, data: { tokenIssuedAt: new Date(Date.now() - 20 * 60_000) } });
    onAuth = (res) => json(res, 401, { message: 'Sai mật khẩu' });
    expect(await send(id)).toMatchObject({ outcome: 'NOT_CONFIGURED', row: { status: 'PENDING' } });
    calls.length = 0;
    expect((await send(id)).outcome).toBe('NOT_CONFIGURED');
    expect(calls).toHaveLength(0);

    const record = await privileged.vaccinationRecord.findUniqueOrThrow({ where: { id: recordId } });
    await call(http().post(`/api/v1/vaccination-records/${recordId}/amend`).set(authed(nurse.token)).send({ version: record.version, reason: 'Ghi nhầm vị trí', clinic: { administeredAt: record.administeredAt.toISOString(), siteCode: 'ARM_LEFT' } }));
    onAuth = okLogin;
    onSubmit = (res) => json(res, 200, { success: true });
    await test(branchA);
    await runJob();
    expect(await privileged.vaccinationSubmission.findUniqueOrThrow({ where: { id } })).toMatchObject({ status: 'SENT' });
    expect(await privileged.vaccinationSubmission.count({ where: { tenantId: fixture.tenantA.id } })).toBe(2);
  });

  it('phân quyền và cô lập: chi nhánh khác, công ty khác, vai trò không có quyền, gói tắt; gộp hồ sơ mang theo thông tin', async () => {
    const patientId = await makePatient();
    await fillProfile(patientId);
    const recordId = await administerDose(patientId);
    const { id } = await submissionOf(recordId);

    expect((await list(otherBranchToken)).counts.ALL).toBe(0);
    await send(id, 404, otherBranchToken);
    expect((await list(tenantBToken)).counts.ALL).toBe(0);
    await send(id, 404, tenantBToken);
    await call(http().get(profileUrl(patientId)).set(authed(tenantBToken)), 404);
    await saveAccount(branchA, { facilityName: 'X', username: 'x', password: 'y' }, 404, tenantBToken);
    expect(await call(http().get(`${I}/settings`).set(authed(tenantBToken)))).toMatchObject({ enabled: false, sendEnabled: false });
    await patchSettings({ enabled: false, sendEnabled: false, gatewayUrl }, 403, nurse.token);
    await call(http().get(`${I}/submissions`).query({ dateFrom: today(), dateTo: today() }).set(authed(receptionistToken)), 403);
    await call(http().get(`${I}/submissions`).query({ dateFrom: '2026-01-01', dateTo: '2026-12-31' }).set(authed(nurse.token)), 400);

    const target = await makePatient();
    await call(http().post('/api/v1/patients/merge').set(authed(adminToken)).send({ sourceId: patientId, targetId: target }));
    expect((await getProfile(target)).permanent).toEqual(SAME);
    expect((await list(nurse.token, { status: 'NEEDS_INFO' })).items.some((r) => r.id === id && r.patient.id === target)).toBe(true);

    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, []));
    calls.length = 0;
    expect(await runJob()).toBe(0);
    expect((await call<{ code: string }>(http().get(`${I}/settings`).set(authed(adminToken)), 409)).code).toBe('MODULE_NOT_ENABLED');
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantA.id, SYSTEM_TEST_ACTOR, ['vaccination']));
  });
});
