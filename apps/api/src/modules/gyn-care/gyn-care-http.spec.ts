import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { PDF_RENDERER_PORT, getVietnamDateString, type PdfRendererPort } from '@nexamed/core';
import { addMonths, emptyProcedureInput, type GynCareResponse, type ListGynFollowUpsResponse, type ProcedureForm, type ProcedureInput, type ProcedureView } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedReferenceCatalogForTenant } from '../../infrastructure/persistence/seed-reference-catalog';

const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const BY = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
/** Chữ không bao giờ được lọt tới lễ tân. */
const SECRET = /HPV|HSIL|NILM|tế bào|vòng|DMPA|tiêm|colposcopy|POSITIVE|IUD|INJECTION/i;

/** HTTP e2e — Phụ khoa S7 (docs/DECISIONS.md #368): phân loại tầm soát ở kết quả, dòng thời gian, tránh thai, phiếu thủ thuật, danh sách theo dõi; từng vai trò, công ty và chi nhánh khác, gộp hồ sơ. */
describe('HTTP e2e — Phụ khoa S7', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantA: string;
  let branchA: string;
  let branchB: string;
  let doctorId: string;
  let doctorBId: string;
  let nurseId: string;
  const password = 'Test@12345';
  const today = getVietnamDateString();
  const token = { admin: '', adminB: '', adminTenantB: '', doctor: '', doctorB: '', rec: '', recB: '', nurse: '', lab: '', tenantB: '' };
  const service: Record<ProcedureForm | 'HPV' | 'CYTOLOGY' | 'PLAIN', string> = { IUD: '', IMPLANT: '', COLPOSCOPY: '', CERVICAL_TREATMENT: '', OTHER: '', HPV: '', CYTOLOGY: '', PLAIN: '' };
  let drugId: string;

  const http = () => request(app.getHttpServer());
  const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
  const get = (t: string, url: string) => http().get(`/api/v1${url}`).set(auth(t));
  const post = (t: string, url: string, body: object = {}) => http().post(`/api/v1${url}`).set(auth(t)).send(body);
  const put = (t: string, url: string, body: object) => http().put(`/api/v1${url}`).set(auth(t)).send(body);
  const outcome = (res: { status: number; body: { error?: { code?: string } } }) => [res.status, res.body.error?.code];
  const shift = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  const daysAgo = (n: number) => shift(-n);
  const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
  function ok<T>(res: { status: number; body: { data: T } }): T {
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    return res.body.data;
  }

  async function createUser(tenantId: string, roleName: string, ...branchIds: string[]) {
    const username = `e2e-gc-${randomUUID()}`;
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash: await argon2.hash(password, { type: argon2.argon2id }), fullName: `User ${roleName}`, ...BY } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, ...BY } });
    for (const branchId of branchIds) await privileged.userBranch.create({ data: { tenantId, userId: user.id, branchId, ...BY } });
    const res = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return { id: user.id, token: res.body.data.accessToken as string };
  }

  async function createPatient(dob = '1990-05-10', gender = 'female'): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    return (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-GC-${n}`, fullName: `Người thử ${n}`, dob: new Date(dob), gender, phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...BY } })).id;
  }

  /** Tiếp nhận, thu tiền khám, bắt đầu khám, chỉ định, thu tiền chỉ định (trừ khi `pay` = false). */
  async function visit(patientId: string, services: string[], { pay = true, at = { rec: token.rec, doctor: token.doctor, doctorId } } = {}) {
    const { id } = ok<{ id: string }>(
      await post(at.rec, '/reception/direct', {
        patientId, doctorId: at.doctorId, specialty: 'obstetric', checkedInAt: new Date().toISOString(), receptionTypeCode: 'RT_NEW', examFormCode: 'EF_NORMAL',
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
      }),
    );
    await payAll(id, at.rec);
    ok(await post(at.doctor, `/encounters/${id}/start`, { version: 1 }));
    if (services.length === 0) return { id, items: [] as string[], orderId: '', invoiceId: '' };
    const { order } = ok<{ order: { id: string; items: { id: string; technicalServiceId: string }[]; invoices: { invoiceId: string; invoiceType: string }[] } }>(
      await put(at.doctor, `/encounters/${id}/clinical-orders`, { items: services.map((technicalServiceId) => ({ performance: 'IN_HOUSE', technicalServiceId, quantity: 1 })) }),
    );
    const invoiceId = order.invoices.find((i) => i.invoiceType === 'PARACLINICAL')!.invoiceId;
    if (pay) await payAll(id, at.rec, invoiceId);
    return { id, invoiceId, items: services.map((s) => order.items.find((i) => i.technicalServiceId === s)!.id), orderId: order.id };
  }
  async function payAll(encounterId: string, rec = token.rec, invoiceId?: string) {
    const { version } = ok<{ version: number }>(await get(rec, `/billing/invoices/${encounterId}${invoiceId ? `?invoiceId=${invoiceId}` : ''}`));
    ok(await post(rec, `/billing/invoices/${encounterId}/pay`, { method: 'CASH', version, invoiceId }));
  }

  const care = async (patientId: string, t = token.doctor, encounterId?: string) => ok<GynCareResponse>(await get(t, `/patients/${patientId}/gyn-care${encounterId ? `?encounterId=${encounterId}` : ''}`));
  const external = (method: string, resultOutcome: string, performedOn: string, extra: object = {}) => ({ performedOn, place: 'Bệnh viện thử', result: { method, outcome: resultOutcome, hpvTypes: [] }, note: '', documentIds: [], ...extra });
  const addScreening = (t: string, patientId: string, body: object) => post(t, `/patients/${patientId}/cervical-screenings`, body);

  const section = (itemId: string, screening?: object | null) => ({ itemId, values: [], descriptionText: 'Mô tả', conclusionText: 'Kết luận', ...(screening === undefined ? {} : { screening }) });
  async function collect(orderId: string) {
    const { state } = ok<{ state: { tubes: { id: string }[] } }>(await post(token.nurse, `/paraclinical/lab/orders/${orderId}/specimen-collection/open`));
    ok(await post(token.nurse, '/paraclinical/lab/specimen-tubes/collect', { tubes: state.tubes.map((x) => ({ tubeId: x.id, via: 'MANUAL' })) }));
  }

  const form = (f: ProcedureForm, extra: Partial<ProcedureInput> = {}): ProcedureInput => ({ ...emptyProcedureInput(f), startedAt: minutesAgo(40), endedAt: minutesAgo(30), doctorId, complication: 'NONE', ...extra });
  const device = (f: 'IUD' | 'IMPLANT', extra: Partial<NonNullable<ProcedureInput['device']>> = {}): Partial<ProcedureInput> => ({
    device: { ...emptyProcedureInput(f).device!, action: 'NEW', typeCode: f === 'IUD' ? 'TCU380A' : 'ENG_IMPLANT', expiresOn: addMonths(today, f === 'IUD' ? 120 : 36), site: f === 'IMPLANT' ? 'Mặt trong cánh tay trái' : '', ...extra },
  });
  const colposcopy = (impression: 'GRADE1' | 'NORMAL', biopsy = false): Partial<ProcedureInput> => ({
    colposcopy: { ...emptyProcedureInput('COLPOSCOPY').colposcopy!, adequacy: 'ADEQUATE', junction: 'FULL', zone: 'TYPE1', impression, biopsy, biopsyCount: biopsy ? 2 : null },
  });
  const sign = (itemId: string, data: ProcedureInput, version?: number, t = token.doctor) => post(t, `/procedures/${itemId}/sign`, { data, ...(version ? { version } : {}) });
  const view = async (itemId: string, t = token.doctor) => ok<ProcedureView>(await get(t, `/procedures/${itemId}`));
  const injection = (extra: object = {}) => ({
    encounterId: null, typeCode: 'DMPA', supply: { drugId: null, drugName: 'Thuốc thử', lotNumber: 'L1', lotExpiresOn: null }, site: 'Mông trái', injectedAt: minutesAgo(10), injectorId: nurseId, nextOn: addMonths(today, 3), observed: true, exclusion: null, counseled: true, pregnancyReason: '', ...extra,
  });
  const inject = (patientId: string, extra: object = {}, t = token.nurse) => post(t, `/patients/${patientId}/contraceptive-injections`, injection(extra));
  const externalUse = (extra: object = {}) => ({ typeCode: 'TCU380A', startedOn: daysAgo(400), place: 'Trạm y tế', lotNumber: '', expiresOn: addMonths(daysAgo(400), 120), endedOn: null, endReason: '', note: '', ...extra });
  const followUps = async (t: string, query = '') => ok<ListGynFollowUpsResponse>(await get(t, `/gyn-follow-ups?limit=200&${query}`));
  const pregnancy = async (patientId: string) => ok(await post(token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ thử', openedOn: today, dating: { method: 'LMP', referenceOn: daysAgo(50), referenceDays: null, embryoDay: null } }));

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
    fixture = await createTwoTenantFixture(privileged, 'Gyn care e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    for (const id of [tenantA, fixture.tenantB.id]) await seedDefaultRolesForTenant(privileged, id, SYSTEM_TEST_ACTOR);
    await seedReferenceCatalogForTenant(privileged, tenantA, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantA);
    await privileged.branch.update({ where: { id: branchA }, data: { enabledSpecialties: ['general', 'obstetric'] } });
    token.admin = (await createUser(tenantA, 'clinic_admin', branchA)).token;
    branchB = ok<{ id: string }>(await post(token.admin, '/branches', { name: 'Chi nhánh hai e2e' })).id;
    await privileged.branch.update({ where: { id: branchB }, data: { enabledSpecialties: ['obstetric'] } });
    ({ id: doctorId, token: token.doctor } = await createUser(tenantA, 'doctor', branchA));
    ({ id: doctorBId, token: token.doctorB } = await createUser(tenantA, 'doctor', branchB));
    ({ id: nurseId, token: token.nurse } = await createUser(tenantA, 'nurse', branchA));
    token.rec = (await createUser(tenantA, 'receptionist', branchA)).token;
    token.adminB = (await createUser(tenantA, 'clinic_admin', branchB)).token;
    token.adminTenantB = (await createUser(fixture.tenantB.id, 'clinic_admin', await getDefaultBranchId(privileged, fixture.tenantB.id))).token;
    token.recB = (await createUser(tenantA, 'receptionist', branchB)).token;
    token.lab = (await createUser(tenantA, 'lab_technician', branchA)).token;
    token.tenantB = (await createUser(fixture.tenantB.id, 'doctor', await getDefaultBranchId(privileged, fixture.tenantB.id))).token;

    const prices = [{ priceTypeCode: 'THUONG', unitCode: 'LUOT', amount: 100_000, effectiveFrom: '2020-01-01' }];
    const create = async (body: object) => ok<{ id: string }>(await post(token.admin, '/technical-services', { isPerformedInHouse: true, prices, ...body })).id;
    for (const f of ['IUD', 'IMPLANT', 'COLPOSCOPY', 'CERVICAL_TREATMENT', 'OTHER'] as const) service[f] = await create({ name: `Thủ thuật ${f}`, serviceKind: 'PROCEDURE', procedureForm: f, ...(f === 'IUD' ? { riskText: 'Nguy cơ riêng', adviceText: 'Dặn riêng' } : {}) });
    service.HPV = await create({ name: 'HPV e2e', serviceKind: 'LAB', resultType: 'NARRATIVE', screeningKind: 'HPV' });
    service.CYTOLOGY = await create({ name: 'Tế bào e2e', serviceKind: 'LAB', resultType: 'NARRATIVE', screeningKind: 'CYTOLOGY' });
    service.PLAIN = await create({ name: 'Soi tươi e2e', serviceKind: 'LAB', resultType: 'NARRATIVE' });

    drugId = (await privileged.drug.create({ data: { tenantId: tenantA, code: `GC-${randomUUID().slice(0, 8)}`, name: 'Vòng tránh thai e2e', isBatchManaged: true, ...BY } })).id;
    for (const [branchId, batchNo, expiry] of [[branchA, 'LO-A', shift(300)], [branchA, 'LO-CU', daysAgo(3)], [branchB, 'LO-B', shift(300)]] as const) {
      const warehouse = await privileged.warehouse.create({ data: { tenantId: tenantA, branchId, code: `KHO-${randomUUID().slice(0, 8)}`, name: 'Kho e2e', ...BY } });
      const batch = await privileged.inventoryBatch.create({ data: { tenantId: tenantA, drugId, warehouseId: warehouse.id, batchNo, expiryDate: new Date(expiry), unitCost: 123_456n, ...BY } });
      await privileged.stockBalance.create({ data: { tenantId: tenantA, drugId, warehouseId: warehouse.id, batchId: batch.id, quantityOnHand: 5, ...BY } });
    }
  }, 120_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  describe('phân loại tầm soát ở kết quả xét nghiệm', () => {
    it('duyệt bắt buộc phân loại đúng phương pháp, tự lên dòng thời gian; đính chính đổi kết quả thì bỏ xác nhận cũ', async () => {
      const patientId = await createPatient();
      const v = await visit(patientId, [service.HPV, service.PLAIN]);
      await collect(v.orderId);
      const [hpv, plain] = v.items as [string, string];
      const both = (screening?: object | null, plainScreening?: object) => post(token.doctor, `/paraclinical/lab/items/${hpv}/result/approve`, { sections: [section(hpv, screening), section(plain, plainScreening)] });
      expect(outcome(await both())).toEqual([422, 'PARACLINICAL_RESULT_INCOMPLETE']);
      expect((await both({ method: 'CYTOLOGY', outcome: 'NILM', hpvTypes: [] })).status).toBe(422);
      const positive = { method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'] };
      expect((await both(positive, positive)).status).toBe(422);
      expect((await care(patientId)).screenings).toHaveLength(0);
      ok(await both(positive));

      let [entry] = (await care(patientId)).screenings;
      expect(entry).toMatchObject({ method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'], source: 'RESULT', orderItemId: hpv, serviceName: 'HPV e2e', performedOn: today, next: null, suggestion: { action: 'COLPOSCOPY', months: 0 } });
      const confirm = (body: object, t = token.doctor) => put(t, `/cervical-screenings/${entry!.id}/next-step`, body);
      expect(outcome(await confirm({ version: entry!.version, action: 'HPV', dueOn: addMonths(today, 12), reason: '' }))).toEqual([400, 'OBGYN_INVALID']);
      expect(outcome(await confirm({ version: entry!.version, action: 'COLPOSCOPY', dueOn: daysAgo(1), reason: '' }))).toEqual([400, 'OBGYN_INVALID']);
      ok(await confirm({ version: entry!.version, action: 'COLPOSCOPY', dueOn: today, reason: '' }));
      expect(outcome(await confirm({ version: entry!.version, action: 'COLPOSCOPY', dueOn: today, reason: '' }))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      [entry] = (await care(patientId)).screenings;
      expect(entry!.next).toMatchObject({ action: 'COLPOSCOPY', dueOn: today, byName: 'User doctor' });

      // Đang đính chính: dòng thời gian vẫn là bản đã duyệt. Duyệt lại cùng kết quả: giữ xác nhận.
      const amend = () => post(token.doctor, `/paraclinical/lab/items/${hpv}/result/amend`, { reason: 'Ghi nhầm kết quả' });
      const current = async (id: string) => ok<{ form: { sections: { itemId: string; screening: object | null; screeningKind: string | null }[] } }>(await get(token.doctor, `/paraclinical/lab/items/${id}/result`)).form.sections;
      ok(await amend());
      expect((await current(hpv)).find((s) => s.itemId === hpv)).toMatchObject({ screeningKind: 'HPV', screening: positive });
      expect((await care(patientId)).screenings[0]).toMatchObject({ outcome: 'POSITIVE', next: { action: 'COLPOSCOPY' } });
      const again = async (screening?: object) => {
        const ids = (await current(hpv)).map((s) => s.itemId);
        return post(token.doctor, `/paraclinical/lab/items/${hpv}/result/approve`, { sections: ids.map((id) => section(id, id === hpv ? screening : undefined)) });
      };
      ok(await again());
      expect((await care(patientId)).screenings[0]!.next).not.toBeNull();
      ok(await amend());
      ok(await again({ method: 'HPV', outcome: 'NEGATIVE', hpvTypes: [] }));
      const after = (await care(patientId)).screenings;
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({ outcome: 'NEGATIVE', hpvTypes: [], next: null, suggestion: { action: 'HPV', months: 60 } });
      // Kết quả tại phòng khám không sửa, không xoá từ dòng thời gian.
      expect(outcome(await post(token.doctor, `/cervical-screenings/${after[0]!.id}/void`, { version: after[0]!.version, reason: 'x' }))).toEqual([409, 'GYN_CARE_CONFLICT']);
      expect(outcome(await put(token.doctor, `/cervical-screenings/${after[0]!.id}`, external('HPV', 'POSITIVE', today, { version: after[0]!.version })))).toEqual([409, 'GYN_CARE_CONFLICT']);
    });

    it('thủ thuật không vào hàng đợi, không mở được như kết quả xét nghiệm', async () => {
      const v = await visit(await createPatient(), [service.OTHER]);
      for (const group of ['lab', 'imaging']) {
        const queue = ok<{ items: { itemIds: string[] }[] }>(await get(token.doctor, `/paraclinical/${group}/queue`));
        expect(queue.items.flatMap((i) => i.itemIds)).not.toContain(v.items[0]);
        expect((await get(token.doctor, `/paraclinical/${group}/items/${v.items[0]}/result`)).status).toBe(404);
      }
    });
  });

  describe('kết quả nơi khác', () => {
    it('ghi, sửa, xoá; chỉ xác nhận lần mới nhất; ngày sai, tệp lạ, người bệnh nam bị chặn', async () => {
      const patientId = await createPatient();
      ok(await addScreening(token.doctor, patientId, external('CYTOLOGY', 'HSIL', daysAgo(400))));
      ok(await addScreening(token.doctor, patientId, external('CYTOLOGY', 'NILM', daysAgo(30))));
      let list = (await care(patientId)).screenings;
      expect(list.map((s) => s.outcome)).toEqual(['NILM', 'HSIL']);
      expect(list[1]!.suggestion).toBeNull();
      expect(outcome(await put(token.doctor, `/cervical-screenings/${list[1]!.id}/next-step`, { version: 1, action: 'COLPOSCOPY', dueOn: today, reason: 'x' }))).toEqual([409, 'GYN_CARE_CONFLICT']);
      ok(await put(token.doctor, `/cervical-screenings/${list[0]!.id}/next-step`, { version: 1, action: 'STOP', dueOn: null, reason: 'Đã cắt tử cung' }));
      ok(await put(token.doctor, `/cervical-screenings/${list[0]!.id}`, external('CYTOLOGY', 'NILM', daysAgo(30), { version: 2, note: 'Ghi chú mới' })));
      list = (await care(patientId)).screenings;
      expect(list[0]).toMatchObject({ note: 'Ghi chú mới', next: { action: 'STOP', dueOn: null, reason: 'Đã cắt tử cung' }, sourceText: 'Bệnh viện thử' });
      ok(await put(token.doctor, `/cervical-screenings/${list[0]!.id}`, external('CYTOLOGY', 'ASC_US', daysAgo(30), { version: 3 })));
      expect((await care(patientId)).screenings[0]).toMatchObject({ next: null, suggestion: { action: 'HPV' } });
      ok(await post(token.doctor, `/cervical-screenings/${list[0]!.id}/void`, { version: 4, reason: 'Nhầm người' }));
      expect((await care(patientId)).screenings.map((s) => s.outcome)).toEqual(['HSIL']);

      expect(outcome(await addScreening(token.doctor, patientId, external('HPV', 'NEGATIVE', shift(1))))).toEqual([400, 'OBGYN_INVALID']);
      expect(outcome(await addScreening(token.doctor, patientId, external('HPV', 'NEGATIVE', today, { documentIds: [randomUUID()] })))).toEqual([400, 'OBGYN_INVALID']);
      expect((await addScreening(token.doctor, patientId, external('HPV', 'HSIL', today))).status).toBe(400);
      expect(outcome(await addScreening(token.doctor, await createPatient('1990-01-01', 'male'), external('HPV', 'NEGATIVE', today)))).toEqual([409, 'GYN_CARE_CONFLICT']);
      // Tệp của người khác không gắn được, tệp của đúng người thì xem lại được.
      const upload = async (id: string) => ok<{ id: string }>(await http().post(`/api/v1/patients/${id}/documents`).set(auth(token.doctor)).field('category', 'OTHER').attach('file', JPG, 'kq.jpg')).id;
      expect((await addScreening(token.doctor, patientId, external('HPV', 'NEGATIVE', today, { documentIds: [await upload(await createPatient())] }))).status).toBe(400);
      const own = await upload(patientId);
      ok(await addScreening(token.doctor, patientId, external('HPV', 'NEGATIVE', today, { documentIds: [own] })));
      expect((await care(patientId)).screenings[0]!.documents).toEqual([expect.objectContaining({ id: own, name: 'kq.jpg' })]);
    });
  });

  describe('tránh thai', () => {
    it('mũi tiêm nối tiếp, trễ quá mức phải loại trừ thai, xoá ghi nhầm thì mũi trước dùng tiếp', async () => {
      const patientId = await createPatient();
      const first = ok<{ id: string }>(await inject(patientId, { injectedAt: `${daysAgo(130)}T03:00:00.000Z`, nextOn: addMonths(daysAgo(130), 3) })).id;
      expect((await care(patientId)).contraception.current).toMatchObject({ id: first, group: 'INJECTION', typeName: 'DMPA 150 mg', lotNumber: 'L1', byName: 'User nurse', injection: { observed: true, lateBy: 0 } });
      const lateBy = Math.round((Date.parse(today) - Date.parse(addMonths(daysAgo(130), 3))) / 86_400_000);
      expect(lateBy).toBeGreaterThan(28);
      expect(outcome(await inject(patientId))).toEqual([400, 'OBGYN_INVALID']);
      const second = ok<{ id: string }>(await inject(patientId, { exclusion: 'NEGATIVE_TEST' })).id;
      let c = (await care(patientId)).contraception;
      expect(c.current).toMatchObject({ id: second, injection: { lateBy, exclusion: 'NEGATIVE_TEST' } });
      expect(c.past).toEqual([expect.objectContaining({ id: first, endedOn: today, endReason: 'Đã tiêm mũi sau' })]);
      ok(await post(token.doctor, `/contraceptive-uses/${second}/void`, { version: 1, reason: 'Ghi nhầm' }));
      c = (await care(patientId)).contraception;
      expect(c).toMatchObject({ current: { id: first, endedOn: null, endReason: '' }, past: [] });
      const stop = (body: object) => post(token.doctor, `/contraceptive-uses/${first}/stop`, { version: c.current!.version, reason: 'Muốn có thai', ...body });
      expect(outcome(await stop({ endedOn: daysAgo(200) }))).toEqual([400, 'OBGYN_INVALID']);
      ok(await stop({ endedOn: today }));
      expect((await care(patientId)).contraception).toMatchObject({ current: null, past: [{ endedOn: today, endReason: 'Muốn có thai' }] });
    });

    it('kiểm lại hết ở máy chủ: người tiêm, lô hết hạn, giờ, lượt khám, đang mang thai, đang có vòng', async () => {
      const patientId = await createPatient();
      const other = await visit(await createPatient(), []);
      for (const bad of [
        { injectorId: doctorBId },
        { supply: { drugId, drugName: '', lotNumber: 'LO-CU', lotExpiresOn: daysAgo(3) } },
        { supply: { drugId: randomUUID(), drugName: '', lotNumber: '', lotExpiresOn: null } },
        { injectedAt: new Date(Date.now() + 3_600_000).toISOString(), nextOn: shift(100) },
        { nextOn: today },
        { typeCode: 'TCU380A' },
        { typeCode: 'KHONG_CO' },
      ]) expect(outcome(await inject(patientId, bad)), JSON.stringify(bad)).toEqual([400, 'OBGYN_INVALID']);
      expect((await inject(patientId, { encounterId: other.id })).status).toBe(404);
      ok(await inject(patientId, { supply: { drugId, drugName: 'tên máy trạm gửi', lotNumber: 'LO-A', lotExpiresOn: shift(300) } }));
      expect((await care(patientId)).contraception.current).toMatchObject({ drugName: 'Vòng tránh thai e2e', lotNumber: 'LO-A' });

      const pregnantId = await createPatient();
      await pregnancy(pregnantId);
      expect(outcome(await inject(pregnantId))).toEqual([400, 'OBGYN_INVALID']);
      ok(await inject(pregnantId, { pregnancyReason: 'Đã sẩy, chờ đóng hồ sơ' }));

      const iud = await createPatient();
      ok(await post(token.doctor, `/patients/${iud}/contraceptive-uses`, externalUse()));
      expect(outcome(await inject(iud))).toEqual([409, 'GYN_CARE_CONFLICT']);
      expect(outcome(await post(token.doctor, `/patients/${iud}/contraceptive-uses`, externalUse({ typeCode: 'PILL', expiresOn: null })))).toEqual([409, 'GYN_CARE_CONFLICT']);
      ok(await post(token.doctor, `/patients/${iud}/contraceptive-uses`, externalUse({ typeCode: 'PILL', startedOn: daysAgo(900), expiresOn: null, endedOn: daysAgo(500), endReason: 'Quên thuốc' })));
      expect((await care(iud)).contraception).toMatchObject({ current: { typeName: 'Vòng TCu-380A', external: true, place: 'Trạm y tế' }, past: [{ typeName: 'Thuốc uống', group: null, endReason: 'Quên thuốc' }] });
    });

    it('danh mục loại: mặc định không sửa được, loại thêm dùng được, trùng tên bị chặn, chỉ quản trị ghi', async () => {
      const body = { name: 'Vòng Multiload e2e', group: 'IUD', months: 60, lateDays: null, isActive: true };
      for (const t of [token.doctor, token.nurse, token.rec]) expect((await post(t, '/contraceptive-types', body)).status).toBe(403);
      const { items } = ok<{ items: { code: string; name: string; isDefault: boolean; version: number | null }[] }>(await post(token.admin, '/contraceptive-types', body));
      expect(items.filter((i) => i.isDefault)).toHaveLength(7);
      const added = items.find((i) => i.name === body.name)!;
      expect(outcome(await post(token.admin, '/contraceptive-types', { ...body, name: 'vòng multiload E2E' }))).toEqual([409, 'GYN_CARE_CONFLICT']);
      expect(outcome(await post(token.admin, '/contraceptive-types', { ...body, name: 'NET-EN' }))).toEqual([409, 'GYN_CARE_CONFLICT']);
      expect((await post(token.admin, '/contraceptive-types', { ...body, name: 'Thuốc tiêm mới', group: 'INJECTION' })).status).toBe(400);
      expect((await put(token.admin, `/contraceptive-types/${randomUUID()}`, { ...body, version: 1 })).status).toBe(404);
      ok(await put(token.admin, `/contraceptive-types/${added.code}`, { ...body, isActive: false, version: 1 }));
      expect(outcome(await put(token.admin, `/contraceptive-types/${added.code}`, { ...body, version: 1 }))).toEqual([409, 'CONCURRENT_MODIFICATION']);
      expect(outcome(await post(token.doctor, `/patients/${await createPatient()}/contraceptive-uses`, externalUse({ typeCode: added.code })))).toEqual([400, 'OBGYN_INVALID']);
      const b = await get(token.tenantB, '/contraceptive-types');
      expect(JSON.stringify(b.body)).not.toContain('Multiload');
    });

    it('chọn hàng từ kho: chỉ lô còn tồn của chi nhánh, có cờ hết hạn, không lộ giá vốn', async () => {
      const res = await get(token.nurse, `/gyn-supplies?q=${encodeURIComponent('vong tranh thai')}`);
      expect(ok<{ items: object[] }>(res as never).items).toEqual([{ drugId, name: 'Vòng tránh thai e2e', lots: [{ lotNumber: 'LO-CU', expiresOn: daysAgo(3), expired: true }, { lotNumber: 'LO-A', expiresOn: shift(300), expired: false }] }]);
      expect(res.text).not.toContain('123456');
      expect((await get(token.rec, '/gyn-supplies')).status).toBe(403);
      expect(ok<{ items: object[] }>(await get(token.tenantB, '/gyn-supplies?q=vong')).items).toEqual([]);
    });
  });

  describe('phiếu thủ thuật', () => {
    it('đặt vòng trọn ca: chưa thu tiền thì chặn; nháp, ký, bất biến, theo dõi sau ký, đính chính, tháo', async () => {
      const patientId = await createPatient();
      ok(await post(token.doctor, `/patients/${patientId}/contraceptive-uses`, externalUse({ typeCode: 'PILL', expiresOn: null })));
      const v = await visit(patientId, [service.IUD], { pay: false });
      const item = v.items[0]!;
      expect(await view(item)).toMatchObject({ status: 'UNPAID', canEdit: false, form: 'IUD', riskText: 'Nguy cơ riêng', adviceText: 'Dặn riêng', currentUse: { typeName: 'Thuốc uống' }, record: null });
      const input = form('IUD', device('IUD', { supply: { drugId, drugName: '', lotNumber: 'LO-A', lotExpiresOn: shift(300) }, cavityMm: 70, stringMm: 30 }));
      expect(outcome(await sign(item, input))).toEqual([409, 'PARACLINICAL_PAYMENT_REQUIRED']);
      await payAll(v.id, token.rec, v.invoiceId);
      expect((await care(patientId, token.doctor, v.id)).procedures).toEqual([expect.objectContaining({ orderItemId: item, status: 'WAITING', form: 'IUD' })]);

      const draft = ok<ProcedureView>(await put(token.doctor, `/procedures/${item}`, { data: { ...emptyProcedureInput('IUD'), description: 'Đang chuẩn bị' } }));
      expect(draft).toMatchObject({ status: 'DRAFT', canEdit: true, record: { version: 1, signedAt: null } });
      expect((await put(token.doctor, `/procedures/${item}`, { data: emptyProcedureInput('IUD') })).status).toBe(409);
      expect(outcome(await put(token.doctor, `/procedures/${item}`, { data: emptyProcedureInput('OTHER'), version: 1 }))).toEqual([400, 'OBGYN_INVALID']);
      const missing = await sign(item, emptyProcedureInput('IUD'), 1);
      expect(outcome(missing)).toEqual([400, 'OBGYN_INVALID']);
      expect((missing.body as { error: { message: string } }).error.message).toContain('Nhập giờ bắt đầu.');
      expect((await care(patientId)).contraception.current!.typeName).toBe('Thuốc uống');

      const signed = ok<ProcedureView>(await sign(item, input, 1));
      expect(signed).toMatchObject({ status: 'SIGNED', record: { doctorName: 'User doctor', typeName: 'Vòng TCu-380A', signedByName: 'User doctor', data: { device: { supply: { drugName: 'Vòng tránh thai e2e' } } } }, currentUse: { orderItemId: item, lotNumber: 'LO-A', expiresOn: addMonths(today, 120), reviewOn: shift(28) } });
      expect((await care(patientId)).contraception.past).toEqual([expect.objectContaining({ typeName: 'Thuốc uống', endedOn: today, endReason: 'Thay bằng Vòng TCu-380A' })]);
      expect(outcome(await sign(item, input, signed.record!.version))).toEqual([409, 'GYN_CARE_CONFLICT']);
      expect((await privileged.clinicalOrderItem.findUniqueOrThrow({ where: { id: item } })).status).toBe('COMPLETED');
      const row = await privileged.procedureRecord.findFirstOrThrow({ where: { orderItemId: item, deletedAt: null } });
      await expect(privileged.procedureRecord.update({ where: { id: row.id }, data: { content: {} } })).rejects.toThrow(/đã ký/);
      // Đổi câu chữ ở dịch vụ sau khi ký: phiếu đã ký giữ nguyên.
      await privileged.technicalService.update({ where: { id: service.IUD }, data: { riskText: 'Đã đổi' } });
      expect((await view(item)).riskText).toBe('Nguy cơ riêng');
      await privileged.technicalService.update({ where: { id: service.IUD }, data: { riskText: 'Nguy cơ riêng' } });

      const observe = (t: string, observedAt: string) => post(t, `/procedures/${item}/observations`, { observedAt, pulse: 80, bpSystolic: 110, bpDiastolic: 70, bleeding: 'LIGHT' });
      expect(outcome(await observe(token.nurse, minutesAgo(50)))).toEqual([400, 'OBGYN_INVALID']);
      expect(ok<ProcedureView>(await observe(token.nurse, minutesAgo(20))).observations).toEqual([expect.objectContaining({ pulse: 80, byName: 'User nurse' })]);

      const amend = (data: ProcedureInput, version = signed.record!.version) => post(token.doctor, `/procedures/${item}/amend`, { version, amendmentReason: 'Ghi nhầm loại', data });
      expect(outcome(await amend({ ...input, device: { ...input.device!, action: 'REMOVE', removeReason: 'x' } }))).toEqual([400, 'OBGYN_INVALID']);
      const fixed = ok<ProcedureView>(await amend({ ...input, device: { ...input.device!, typeCode: 'CU380AG', expiresOn: addMonths(today, 60) } }));
      expect(fixed).toMatchObject({ record: { amendmentReason: 'Ghi nhầm loại', typeName: 'Vòng Silverline Cu 380 Ag' }, currentUse: { typeCode: 'CU380AG', expiresOn: addMonths(today, 60) }, observations: [{}] });
      expect((await amend(input)).status).toBe(409);
      const c = (await care(patientId)).contraception;
      expect(c.past).toEqual([expect.objectContaining({ typeName: 'Thuốc uống', endReason: 'Thay bằng Vòng Silverline Cu 380 Ag' })]);
      expect(outcome(await post(token.doctor, `/contraceptive-uses/${c.current!.id}/void`, { version: c.current!.version, reason: 'x' }))).toEqual([409, 'GYN_CARE_CONFLICT']);

      const removal = (await visit(patientId, [service.IUD])).items[0]!;
      const removed = ok<ProcedureView>(await sign(removal, form('IUD', device('IUD', { action: 'REMOVE', removeReason: 'Ra máu kéo dài' }))));
      expect(removed).toMatchObject({ currentUse: null, record: { typeName: '', data: { device: { typeCode: '', expiresOn: null } } } });
      expect((await care(patientId)).contraception.past[0]).toMatchObject({ typeCode: 'CU380AG', endReason: 'Ra máu kéo dài' });
      expect((await care(patientId)).procedures).toHaveLength(2);
    });

    it('đang mang thai: chặn đặt, cấy; tháo và soi thì phải ghi lý do', async () => {
      const patientId = await createPatient();
      await pregnancy(patientId);
      const v = await visit(patientId, [service.IMPLANT, service.COLPOSCOPY]);
      const [implant, colpo] = v.items as [string, string];
      expect((await view(implant)).pregnancy).toMatchObject({ gestationalDays: 50 });
      expect(outcome(await sign(implant, form('IMPLANT', { ...device('IMPLANT'), overrideReason: 'vẫn muốn' })))).toEqual([409, 'GYN_CARE_CONFLICT']);
      const remove = device('IMPLANT', { action: 'REMOVE', removeReason: 'Có thai' });
      expect(outcome(await sign(implant, form('IMPLANT', remove)))).toEqual([400, 'OBGYN_INVALID']);
      ok(await sign(implant, form('IMPLANT', { ...remove, overrideReason: 'Tháo que khi có thai' })));
      expect(outcome(await sign(colpo, form('COLPOSCOPY', colposcopy('GRADE1'))))).toEqual([400, 'OBGYN_INVALID']);
      ok(await sign(colpo, form('COLPOSCOPY', { ...colposcopy('GRADE1'), overrideReason: 'Nghi ung thư' })));
    });

    it('viêm cấp theo chẩn đoán hoặc phiếu khám phụ khoa thì phải ghi lý do; cấy que không bị ảnh hưởng', async () => {
      const v = await visit(await createPatient(), [service.OTHER, service.IMPLANT]);
      expect((await view(v.items[0]!)).inflammationSource).toBeNull();
      await privileged.icd10Catalog.upsert({ where: { code: 'N76.0' }, update: {}, create: { code: 'N76.0', nameVi: 'Viêm âm đạo cấp tính', chapterCode: 'XIV', chapterName: 'Chương XIV', blockCode: 'N70-N77', blockName: 'Bệnh viêm vùng chậu nữ', groupCode: 'N76', groupName: 'Viêm khác của âm đạo và âm hộ' } });
    await privileged.diagnosis.create({ data: { tenantId: tenantA, encounterId: v.id, icd10Code: 'N76.0', type: 'PRIMARY', ...BY } });
      const seen = await view(v.items[0]!);
      expect(seen.inflammationSource).toBe('Chẩn đoán N76.0');
      expect(seen.diagnosis).toMatch(/\(N76\.0\)$/);
      const other = form('OTHER', { description: 'Cắt polyp', specimen: { sent: true, count: 1 } });
      expect(outcome(await sign(v.items[0]!, other))).toEqual([400, 'OBGYN_INVALID']);
      ok(await sign(v.items[0]!, { ...other, overrideReason: 'Đã đặt thuốc' }));
      ok(await sign(v.items[1]!, form('IMPLANT', device('IMPLANT'))));
      expect(outcome(await sign((await visit(await createPatient(), [service.OTHER])).items[0]!, form('OTHER', { description: 'x', doctorId: doctorBId })))).toEqual([400, 'OBGYN_INVALID']);
    });

    it('soi và điều trị vào dòng thời gian; giải phẫu bệnh có rồi thì hết chờ', async () => {
      const patientId = await createPatient();
      ok(await addScreening(token.doctor, patientId, external('HPV', 'POSITIVE', daysAgo(20), { result: { method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['18'] } })));
      const v = await visit(patientId, [service.COLPOSCOPY, service.CERVICAL_TREATMENT]);
      const [colpo, treat] = v.items as [string, string];
      const signed = ok<ProcedureView>(await sign(colpo, form('COLPOSCOPY', colposcopy('GRADE1', true))));
      expect((await care(patientId)).screenings[0]).toMatchObject({ method: 'COLPOSCOPY', outcome: 'GRADE1', awaitingHistology: true, source: 'PROCEDURE', orderItemId: colpo, suggestion: { action: null } });
      ok(await addScreening(token.doctor, patientId, external('HISTOLOGY', 'CIN2', today)));
      let list = (await care(patientId)).screenings;
      expect(list[0]).toMatchObject({ method: 'HISTOLOGY', suggestion: { action: 'TREATMENT' } });
      expect(list[1]).toMatchObject({ method: 'COLPOSCOPY', awaitingHistology: false });
      ok(await post(token.doctor, `/procedures/${colpo}/amend`, { version: signed.record!.version, amendmentReason: 'Sửa nhận định', data: form('COLPOSCOPY', colposcopy('NORMAL')) }));
      list = (await care(patientId)).screenings;
      expect(list.filter((s) => s.method === 'COLPOSCOPY')).toEqual([expect.objectContaining({ outcome: 'NORMAL', awaitingHistology: false })]);

      const done = ok<ProcedureView>(await sign(treat, form('CERVICAL_TREATMENT', { treatment: { method: 'LEEP', hpvOn: null } })));
      const treatment = async () => (await care(patientId)).screenings.find((s) => s.method === 'TREATMENT');
      expect(await treatment()).toMatchObject({ outcome: 'LEEP', next: { action: 'HPV', dueOn: addMonths(today, 12) } });
      ok(await post(token.doctor, `/procedures/${treat}/amend`, { version: done.record!.version, amendmentReason: 'Đổi hẹn', data: form('CERVICAL_TREATMENT', { treatment: { method: 'LEEP', hpvOn: shift(200) } }) }));
      expect((await treatment())!.next).toMatchObject({ action: 'HPV', dueOn: shift(200) });
    });

    it('bệnh án in: chỉ phiếu đã ký, bản đính chính mới nhất; phiếu nháp, cam kết, lời dặn về nhà không vào', async () => {
      const v = await visit(await createPatient(), [service.COLPOSCOPY, service.OTHER, service.IUD]);
      const [colpo, other, iud] = v.items as [string, string, string];
      const signed = ok<ProcedureView>(await sign(colpo, form('COLPOSCOPY', { ...colposcopy('GRADE1', true), description: 'Bản ký đầu' })));
      ok(await post(token.doctor, `/procedures/${colpo}/amend`, { version: signed.record!.version, amendmentReason: 'Sửa mô tả', data: form('COLPOSCOPY', { ...colposcopy('GRADE1', true), description: 'Bản đính chính' }) }));
      ok(await sign(iud, form('IUD', device('IUD'))));
      ok(await put(token.doctor, `/procedures/${other}`, { data: form('OTHER', { description: 'Phiếu còn nháp' }) }));
      await privileged.encounter.update({ where: { id: v.id }, data: { status: 'COMPLETED', completedAt: new Date() } });

      const spy = vi.spyOn(app.get<PdfRendererPort>(PDF_RENDERER_PORT), 'renderHtmlToPdf').mockResolvedValue(Buffer.from('%PDF-gia'));
      try {
        expect((await post(token.doctor, `/encounters/${v.id}/medical-record/export`, { reason: 'Người bệnh xin bản sao' })).status).toBe(200);
        const html = spy.mock.calls.map((c) => c[0]).join('');
        expect(html.match(/<div class="doc-title">Phiếu thủ thuật<\/div>/g)).toHaveLength(2);
        expect(html).toMatch(/Thủ thuật: thủ thuật COLPOSCOPY, sinh thiết \(\d\d\/\d\d\/\d{4}\); đặt vòng tránh thai \(/);
        expect(html).toContain('Nhận định độ 1 (nhẹ); sinh thiết 2 mẫu; không tai biến.');
        expect(html).toContain('Bản đính chính');
        expect(html).not.toMatch(/Bản ký đầu|Phiếu còn nháp|Nguy cơ riêng|Dặn riêng/);
      } finally {
        spy.mockRestore();
      }
    });

    it('hai người cùng ký phiếu mới: đúng một người được', async () => {
      const item = (await visit(await createPatient(), [service.OTHER])).items[0]!;
      const data = form('OTHER', { description: 'Đốt sùi' });
      expect((await Promise.all([sign(item, data), sign(item, data)])).map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await privileged.procedureRecord.count({ where: { orderItemId: item, deletedAt: null } })).toBe(1);
    });
  });

  describe('danh sách theo dõi', () => {
    it('quá hạn, bất thường, sắp tới; mang thai chỉ ở Tất cả; dừng tầm soát thì không còn; Excel, cuộc gọi', async () => {
      const mk = async (method: string, result: string, next: { action: string; dueOn: string | null } | null, on = daysAgo(500)) => {
        const id = await createPatient();
        const { id: sid } = ok<{ id: string }>(await addScreening(token.doctor, id, external(method, result, on)));
        if (next) ok(await put(token.doctor, `/cervical-screenings/${sid}/next-step`, { version: 1, reason: 'Theo người bệnh', ...next }));
        return { id, sid };
      };
      const overdue = await mk('CYTOLOGY', 'NILM', { action: 'CYTOLOGY', dueOn: today });
      await privileged.cervicalScreening.update({ where: { id: overdue.sid }, data: { nextDueOn: new Date(daysAgo(9)) } });
      const abnormal = await mk('CYTOLOGY', 'HSIL', null);
      const soon = await mk('HPV', 'NEGATIVE', { action: 'HPV', dueOn: shift(20) });
      const stopped = await mk('HPV', 'NEGATIVE', { action: 'STOP', dueOn: null });
      const pregnant = await mk('CYTOLOGY', 'LSIL', null);
      await pregnancy(pregnant.id);
      const ids = async (query: string, t = token.doctor) => (await followUps(t, query)).items.map((i) => i.patientId);
      expect(await ids('tab=overdue')).toContain(overdue.id);
      expect(await ids('tab=overdue')).not.toContain(soon.id);
      expect(await ids('tab=abnormal')).toContain(abnormal.id);
      expect(await ids('tab=abnormal')).not.toContain(pregnant.id);
      expect(await ids('tab=soon')).toContain(soon.id);
      const all = await ids('tab=all');
      expect(all).toEqual(expect.arrayContaining([overdue.id, abnormal.id, soon.id, pregnant.id]));
      expect(all).not.toContain(stopped.id);
      expect(await ids('tab=all&kind=HPV')).not.toContain(overdue.id);
      const item = (await followUps(token.doctor, 'tab=overdue')).items.find((i) => i.patientId === overdue.id)!;
      expect(item).toMatchObject({ lastText: 'Tế bào', resultText: 'Bình thường (NILM)', taskText: 'Tầm soát lại', dueOn: daysAgo(9), lateBy: 9, abnormal: false });
      expect((await followUps(token.doctor, `tab=all&q=${item.patientCode}`)).items).toHaveLength(1);

      const late = await createPatient();
      ok(await inject(late, { injectedAt: `${daysAgo(150)}T03:00:00.000Z`, nextOn: addMonths(daysAgo(150), 3) }));
      expect((await followUps(token.nurse, 'topic=CONTRACEPTION&tab=overdue')).items.find((i) => i.patientId === late)).toMatchObject({ tooLate: true, taskText: 'Tiêm mũi tiếp theo', lastText: 'DMPA 150 mg' });

      const contacts = ok<{ items: { note: string | null }[] }>(await post(token.doctor, `/gyn-follow-ups/${overdue.id}/contacts`, { result: 'CALL_BACK', callBackOn: shift(2), note: 'Bận việc' }));
      expect(contacts.items[0]!.note).toBe('Bận việc');
      expect((await followUps(token.doctor, 'tab=overdue')).items.find((i) => i.patientId === overdue.id)!.lastContact).toMatchObject({ result: 'CALL_BACK', callBackOn: shift(2), note: 'Bận việc' });
      expect((await post(token.doctor, `/gyn-follow-ups/${overdue.id}/contacts`, { result: 'CALL_BACK', callBackOn: daysAgo(1), note: null })).status).toBe(400);
      expect((await post(token.doctor, `/gyn-follow-ups/${stopped.id}/contacts`, { result: 'REACHED', callBackOn: null, note: null })).status).toBe(404);

      const res = await get(token.doctor, '/gyn-follow-ups/export?tab=overdue').buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (d: Buffer) => chunks.push(d)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
      expect(res.status).toBe(200);
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(res.body);
      const cells = JSON.stringify(workbook.worksheets[0]!.getSheetValues());
      expect(cells).toContain(item.patientCode);
      expect(cells).toContain('Bình thường (NILM)');
    });

    it.each(['rec', 'admin'] as const)('%s (lễ tân, quản trị): chỉ thấy ngày cần hẹn, không thấy phương pháp, kết quả, việc làm hay ghi chú của người khác', async (who) => {
      const viewer = token[who];
      const patientId = await createPatient();
      const { id } = ok<{ id: string }>(await addScreening(token.doctor, patientId, external('HPV', 'POSITIVE', daysAgo(40), { result: { method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'] } })));
      ok(await put(token.doctor, `/cervical-screenings/${id}/next-step`, { version: 1, action: 'COLPOSCOPY', dueOn: shift(3), reason: '' }));
      ok(await inject(patientId));
      ok(await post(token.doctor, `/gyn-follow-ups/${patientId}/contacts`, { result: 'REACHED', callBackOn: null, note: 'Nhắc soi vì HPV 16' }));
      const list = await get(viewer, '/gyn-follow-ups?tab=all&topic=CONTRACEPTION&limit=200');
      const mine = (list.body as { data: ListGynFollowUpsResponse }).data;
      expect(mine.restricted).toBe(true);
      expect(mine.items.filter((i) => i.patientId === patientId)).toEqual([expect.objectContaining({ lastText: null, resultText: null, taskText: 'Đến hạn khám phụ khoa', dueOn: shift(3), abnormal: false, lastContact: expect.objectContaining({ note: null }) as object })]);
      expect(mine.counts.abnormal).toBe(0);
      expect(list.text).not.toMatch(SECRET);
      const contacts = await get(viewer, `/gyn-follow-ups/${patientId}/contacts`);
      expect(contacts.text).not.toMatch(SECRET);
      expect(ok<{ items: { note: string | null }[] }>(await post(viewer, `/gyn-follow-ups/${patientId}/contacts`, { result: 'NO_ANSWER', callBackOn: null, note: 'Máy bận' })).items.map((i) => i.note)).toEqual(['Máy bận', null]);
      const due = await get(viewer, `/patients/${patientId}/gyn-due`);
      expect(due.body.data).toEqual({ dueOn: shift(3) });
      for (const url of [`/patients/${patientId}/gyn-care`, `/procedures/${randomUUID()}`]) expect((await get(viewer, url)).status).toBe(403);
      const excel = await get(viewer, '/gyn-follow-ups/export?tab=all').buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (d: Buffer) => chunks.push(d)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(excel.body);
      expect(JSON.stringify(workbook.worksheets[0]!.getSheetValues())).not.toMatch(SECRET);
      // Lọc theo loại không được giúp lễ tân đoán ra kết quả.
      const filtered = (await followUps(viewer, 'tab=all&kind=CYTOLOGY')).items.map((i) => i.patientId);
      expect(filtered).toContain(patientId);
    });
  });

  describe('phân quyền, công ty khác, chi nhánh khác', () => {
    it('từng vai trò: chỉ bác sĩ ký, ghi tầm soát; điều dưỡng ghi mũi tiêm, theo dõi; quản trị không xem bệnh án phụ khoa', async () => {
      const patientId = await createPatient();
      const item = (await visit(patientId, [service.OTHER])).items[0]!;
      const data = form('OTHER', { description: 'x' });
      for (const t of [token.admin, token.nurse, token.rec, token.lab]) {
        expect((await sign(item, data, undefined, t)).status).toBe(403);
        expect((await put(t, `/procedures/${item}`, { data })).status).toBe(403);
        expect((await addScreening(t, patientId, external('HPV', 'NEGATIVE', today))).status).toBe(403);
      }
      for (const t of [token.admin, token.rec, token.lab]) {
        expect((await get(t, `/patients/${patientId}/gyn-care`)).status).toBe(403);
        expect((await inject(patientId, {}, t)).status).toBe(403);
      }
      expect((await get(token.lab, '/gyn-follow-ups')).status).toBe(403);
      expect(await care(patientId, token.nurse)).toMatchObject({ canUpdate: false, canSupport: true });
      expect(await view(item, token.nurse)).toMatchObject({ canEdit: false, canObserve: true, doctors: [] });
      expect(await care(patientId)).toMatchObject({ canUpdate: true, canSupport: true });

      // Thu hồi quyền thì hết ghi được ngay.
      const grant = await privileged.rolePermission.findFirstOrThrow({ where: { tenantId: tenantA, role: { name: 'doctor' }, permission: { module: 'procedure_record', action: 'update' }, deletedAt: null } });
      await privileged.rolePermission.update({ where: { id: grant.id }, data: { deletedAt: new Date() } });
      expect((await sign(item, data)).status).toBe(403);
      expect(await view(item)).toMatchObject({ canEdit: false });
      await privileged.rolePermission.update({ where: { id: grant.id }, data: { deletedAt: null } });
      ok(await sign(item, data));
    });

    it('công ty khác: mọi đường đọc và ghi đều 404, danh sách không lẫn', async () => {
      const patientId = await createPatient();
      const screening = ok<{ id: string }>(await addScreening(token.doctor, patientId, external('CYTOLOGY', 'HSIL', today))).id;
      const use = ok<{ id: string }>(await inject(patientId)).id;
      const item = (await visit(patientId, [service.OTHER])).items[0]!;
      const data = form('OTHER', { description: 'x' });
      const t = token.tenantB;
      const attempts = [
        get(t, `/patients/${patientId}/gyn-care`), get(t, `/patients/${patientId}/gyn-due`), addScreening(t, patientId, external('HPV', 'NEGATIVE', today)),
        put(t, `/cervical-screenings/${screening}`, external('HPV', 'NEGATIVE', today, { version: 1 })), put(t, `/cervical-screenings/${screening}/next-step`, { version: 1, action: 'STOP', dueOn: null, reason: 'x' }),
        post(t, `/cervical-screenings/${screening}/void`, { version: 1, reason: 'x' }), post(t, `/patients/${patientId}/contraceptive-uses`, externalUse()), inject(patientId, {}, t),
        post(t, `/contraceptive-uses/${use}/stop`, { version: 1, endedOn: today, reason: 'x' }), post(t, `/contraceptive-uses/${use}/void`, { version: 1, reason: 'x' }),
        get(t, `/procedures/${item}`), put(t, `/procedures/${item}`, { data }), sign(item, data, undefined, t), post(t, `/procedures/${item}/amend`, { version: 1, amendmentReason: 'x', data }),
        post(t, `/procedures/${item}/observations`, { observedAt: minutesAgo(1), pulse: null, bpSystolic: null, bpDiastolic: null, bleeding: 'NONE' }),
        get(t, `/gyn-follow-ups/${patientId}/contacts`), post(t, `/gyn-follow-ups/${patientId}/contacts`, { result: 'REACHED', callBackOn: null, note: null }),
      ];
      expect((await Promise.all(attempts)).map((r) => r.status)).toEqual(attempts.map(() => 404));
      for (const topic of ['SCREENING', 'CONTRACEPTION']) expect((await followUps(t, `tab=all&topic=${topic}`)).items).toEqual([]);
      const c = await care(patientId);
      expect(c.screenings[0]).toMatchObject({ id: screening, version: 1, next: null });
      expect(c.contraception.current).toMatchObject({ id: use, version: 1 });
    });

    it('quản trị của công ty khác, chi nhánh khác: không thấy trong danh sách, Excel; không đọc hay ghi được cuộc gọi', async () => {
      const patientId = await createPatient();
      ok(await addScreening(token.doctor, patientId, external('CYTOLOGY', 'HSIL', today)));
      ok(await inject(patientId));
      const { patientCode } = await privileged.patient.findUniqueOrThrow({ where: { id: patientId }, select: { patientCode: true } });
      const exported = async (t: string) => {
        const res = await get(t, '/gyn-follow-ups/export?tab=all').buffer(true).parse((r, cb) => { const chunks: Buffer[] = []; r.on('data', (d: Buffer) => chunks.push(d)); r.on('end', () => cb(null, Buffer.concat(chunks))); });
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(res.body);
        return JSON.stringify(workbook.worksheets[0]!.getSheetValues());
      };
      // Quản trị đúng chi nhánh thì thấy, để chắc rằng hai ca dưới trống là do chặn chứ không phải do thiếu dữ liệu.
      expect((await followUps(token.admin, 'tab=all')).items.map((i) => i.patientId)).toContain(patientId);
      expect(await exported(token.admin)).toContain(patientCode);
      for (const t of [token.adminB, token.adminTenantB]) {
        for (const query of ['tab=all', `tab=all&q=${patientCode}`, 'tab=all&topic=CONTRACEPTION']) expect((await followUps(t, query)).items.map((i) => i.patientId)).not.toContain(patientId);
        expect((await get(t, `/gyn-follow-ups/${patientId}/contacts`)).status).toBe(404);
        expect((await post(t, `/gyn-follow-ups/${patientId}/contacts`, { result: 'REACHED', callBackOn: null, note: null })).status).toBe(404);
      }
      expect((await followUps(token.adminTenantB, 'tab=all')).items).toEqual([]);
      // Mã bệnh nhân của hai công ty có thể trùng nhau nên so tệp của công ty khác bằng tên và số điện thoại.
      const own = (await followUps(token.admin, `tab=all&q=${patientCode}`)).items[0]!;
      expect(await exported(token.adminTenantB)).not.toContain(own.phone);
      expect(await exported(token.adminB)).not.toContain(patientCode);
      expect((await get(token.adminTenantB, `/patients/${patientId}/gyn-due`)).status).toBe(404);
      expect(await privileged.auditLog.count({ where: { entityType: 'gynecological_contact', afterJson: { path: ['patientId'], equals: patientId } } })).toBe(0);
    });

    it('chi nhánh khác: xem và xác nhận được vì đi theo người bệnh; phiếu thủ thuật chỉ xem; danh sách chỉ ở nơi ghi', async () => {
      const patientId = await createPatient();
      const screening = ok<{ id: string }>(await addScreening(token.doctor, patientId, external('CYTOLOGY', 'HSIL', today))).id;
      const item = (await visit(patientId, [service.OTHER])).items[0]!;
      ok(await put(token.doctor, `/procedures/${item}`, { data: form('OTHER', { description: 'Nháp' }) }));
      expect(await view(item, token.doctorB)).toMatchObject({ canEdit: false, canObserve: false, record: { data: { description: 'Nháp' } } });
      const data = form('OTHER', { description: 'x', doctorId: doctorBId });
      expect((await put(token.doctorB, `/procedures/${item}`, { data, version: 1 })).status).toBe(404);
      expect((await sign(item, data, 1, token.doctorB)).status).toBe(404);
      const listed = async (t: string) => (await followUps(t, 'tab=all')).items.map((i) => i.patientId);
      expect(await listed(token.doctor)).toContain(patientId);
      expect(await listed(token.doctorB)).not.toContain(patientId);
      expect((await followUps(token.recB, 'tab=all')).items).toEqual([]);
      expect((await get(token.doctorB, `/gyn-follow-ups/${patientId}/contacts`)).status).toBe(404);
      ok(await put(token.doctorB, `/cervical-screenings/${screening}/next-step`, { version: 1, action: 'COLPOSCOPY', dueOn: today, reason: '' }));
      expect(await listed(token.doctorB)).not.toContain(patientId);
      // Chi nhánh B ghi lần mới hơn thì người bệnh chuyển sang danh sách của B.
      ok(await addScreening(token.doctorB, patientId, external('HPV', 'POSITIVE', today, { result: { method: 'HPV', outcome: 'POSITIVE', hpvTypes: ['16'] } })));
      expect(await listed(token.doctor)).not.toContain(patientId);
      expect(await listed(token.doctorB)).toContain(patientId);
      expect(ok<{ items: { lots: { lotNumber: string }[] }[] }>(await get(token.doctorB, '/gyn-supplies?q=vong')).items[0]!.lots.map((l) => l.lotNumber)).toEqual(['LO-B']);
    });

    it('gộp hồ sơ: tầm soát, tránh thai, phiếu đã ký, cuộc gọi đi theo; hồ sơ đã gộp không ghi được', async () => {
      const [source, target] = [await createPatient(), await createPatient()];
      ok(await addScreening(token.doctor, source, external('CYTOLOGY', 'HSIL', today)));
      ok(await inject(source));
      const item = (await visit(source, [service.OTHER])).items[0]!;
      ok(await sign(item, form('OTHER', { description: 'Đốt sùi' })));
      ok(await post(token.doctor, `/gyn-follow-ups/${source}/contacts`, { result: 'REACHED', callBackOn: null, note: null }));
      ok(await post(token.admin, '/patients/merge', { sourceId: source, targetId: target }));
      expect(await care(target)).toMatchObject({ screenings: [{ outcome: 'HSIL' }], contraception: { current: { group: 'INJECTION' } }, procedures: [{ orderItemId: item }] });
      expect(ok<{ items: object[] }>(await get(token.doctor, `/gyn-follow-ups/${target}/contacts`)).items).toHaveLength(1);
      expect([404, 409]).toContain((await addScreening(token.doctor, source, external('HPV', 'NEGATIVE', today))).status);
    });

    it('nhật ký không ghi kết quả hay biện pháp', async () => {
      const rows = await privileged.auditLog.findMany({ where: { tenantId: tenantA, entityType: { in: ['cervical_screening', 'contraceptive_use', 'procedure_record', 'gynecological_contact'] } } });
      expect(rows.length).toBeGreaterThan(20);
      expect(JSON.stringify(rows.map((r) => [r.beforeJson, r.afterJson]))).not.toMatch(SECRET);
    });
  });
});
