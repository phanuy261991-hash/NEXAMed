import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { PARACLINICAL_RESULTS_READER_PORT, PDF_RENDERER_PORT, getVietnamDateString, type ParaclinicalResultsReaderPort, type PdfRendererPort } from '@nexamed/core';
import type { AntenatalScheduleResponse, LabIndicatorDetail } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedClsResult, type SeededClsResult } from '../../testing/cls-result-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

const NOTICE = 'Có thông tin hạn chế';
/** Mọi dấu vết của kết quả HIV trong dữ liệu mẫu: giá trị, kết luận, tên tệp. */
const LEAK = /dương tính|ket-qua-hiv/i;

/**
 * HTTP e2e — che kết quả HIV, giang mai (gói Sản phụ khoa S3, docs/DECISIONS.md #362) ở MỌI đường ra của kết quả: tab Kết quả CLS, phiếu kết quả, bệnh án xem và in,
 * Hình ảnh & Tài liệu, mốc khám thai, Tra cứu kết quả. Bác sĩ điều trị thấy đủ, người khác thấy phiếu nhưng không thấy phần HIV.
 */
describe('HTTP e2e — Che kết quả HIV, giang mai (S3)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantA: string;
  let patientId: string;
  let seeded: SeededClsResult;
  let hiv: LabIndicatorDetail;
  const password = 'Test@12345';
  const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  const token = { admin: '', doctor: '', doctorOther: '', doctorB: '', nurse: '', rec: '', lab: '', tenantB: '' };

  const http = () => request(app.getHttpServer());
  const send = (method: 'get' | 'post' | 'put' | 'patch', t: string, url: string, body?: object) => http()[method](`/api/v1${url}`).set({ Authorization: `Bearer ${t}` }).send(body);
  const get = (t: string, url: string) => send('get', t, url);
  const ok = <T>(res: { status: number; body: { data: T } }, status = 200): T => {
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    return res.body.data;
  };

  async function createUser(tenantId: string, roleName: string, ...branchIds: string[]) {
    const username = `e2e-rr-${randomUUID()}`;
    const user = await privileged.userAccount.create({ data: { tenantId, username, passwordHash: await argon2.hash(password, { type: argon2.argon2id }), fullName: `User ${roleName}`, ...by } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, ...by } });
    for (const branchId of branchIds) await privileged.userBranch.create({ data: { tenantId, userId: user.id, branchId, ...by } });
    const res = await http().post('/api/v1/auth/login').send({ tenantId, username, password });
    return { id: user.id, token: ok<{ accessToken: string }>(res).accessToken };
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
    fixture = await createTwoTenantFixture(privileged, 'Restricted result e2e');
    tenantA = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    for (const id of [tenantA, fixture.tenantB.id]) await seedDefaultRolesForTenant(privileged, id, SYSTEM_TEST_ACTOR);
    const branchA = await getDefaultBranchId(privileged, tenantA);
    await privileged.branch.update({ where: { id: branchA }, data: { enabledSpecialties: ['obstetric'] } });
    token.admin = (await createUser(tenantA, 'clinic_admin')).token;
    const branchB = ok<{ id: string }>(await send('post', token.admin, '/branches', { name: 'Chi nhánh che e2e' })).id;
    const doctor = await createUser(tenantA, 'doctor', branchA);
    token.doctor = doctor.token;
    token.doctorOther = (await createUser(tenantA, 'doctor', branchA)).token;
    token.doctorB = (await createUser(tenantA, 'doctor', branchB)).token;
    token.nurse = (await createUser(tenantA, 'nurse', branchA)).token;
    token.rec = (await createUser(tenantA, 'receptionist', branchA)).token;
    token.lab = (await createUser(tenantA, 'lab_technician', branchA)).token;
    token.tenantB = (await createUser(fixture.tenantB.id, 'clinic_admin')).token;

    const indicator = (name: string, antenatalUse?: string) => send('post', token.admin, '/lab-indicators', { name, valueType: 'TEXT', ...(antenatalUse ? { antenatalUse } : {}) });
    hiv = ok(await indicator('Kháng thể HIV', 'HIV'));
    const urine = ok<LabIndicatorDetail>(await indicator('Cặn nước tiểu'));
    patientId = (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-RR-${randomUUID().slice(0, 6)}`, fullName: 'Người thử', dob: new Date('1996-02-03'), gender: 'female', phone: '0900000001', ...by } })).id;
    seeded = await seedClsResult(privileged, {
      tenantId: tenantA, branchId: branchA, patientId, doctorId: doctor.id, serviceName: 'Xét nghiệm thai kỳ', serviceKind: 'LAB', conclusionText: 'HIV dương tính, hội chẩn',
      images: [{ storageKey: `rr/${randomUUID()}.jpg`, fileName: 'ket-qua-hiv.jpg' }, { storageKey: `rr/${randomUUID()}.pdf`, fileName: 'ket-qua-hiv.pdf', contentType: 'application/pdf' }],
      indicators: [
        { id: hiv.id, code: hiv.code, name: hiv.name, text: 'Dương tính', normal: 'Âm tính' },
        { id: urine.id, code: urine.code, name: urine.name, text: 'Bạch cầu nhiều', normal: 'Bình thường' },
      ],
    });
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  const lab = (path: string) => `/paraclinical/lab${path}`;
  const views = () => ({
    list: lab(`/patients/${patientId}/results`),
    form: lab(`/patients/${patientId}/items/${seeded.orderItemId}/result`),
    record: `/encounters/${seeded.encounterId}/medical-record/paraclinical`,
    documents: `/patients/${patientId}/documents`,
  });

  it('danh mục: khai, đọc lại, giá trị lạ bị từ chối', async () => {
    expect(hiv.antenatalUse).toBe('HIV');
    expect(ok<LabIndicatorDetail>(await get(token.admin, `/lab-indicators/${hiv.id}`)).antenatalUse).toBe('HIV');
    expect((await send('patch', token.admin, `/lab-indicators/${hiv.id}`, { version: hiv.version, antenatalUse: 'KHAC' })).status).toBe(400);
  });

  it('bác sĩ điều trị thấy đủ ở mọi đường', async () => {
    const v = views();
    expect(ok<{ items: object[] }>(await get(token.doctor, v.list)).items[0]).toMatchObject({ hasHidden: false, abnormals: [{ valueText: 'Dương tính' }, { valueText: 'Bạch cầu nhiều' }], imageCount: 2 });
    for (const url of [v.form, v.record]) expect(JSON.stringify(ok(await get(token.doctor, url)))).toMatch(LEAK);
    expect(ok<{ summary: { total: number } }>(await get(token.doctor, v.documents)).summary.total).toBe(2);
  });

  it.each(['admin', 'doctorOther', 'doctorB', 'nurse', 'lab'] as const)('%s: thấy phiếu, không thấy phần HIV', async (role) => {
    const v = views();
    const t = token[role];
    const list = ok<{ items: object[]; summary: object }>(await get(t, v.list));
    expect(list.items[0]).toMatchObject({ hasHidden: true, abnormals: [{ valueText: 'Bạch cầu nhiều' }], evaluatedCount: 1, imageCount: 0 });
    expect(JSON.stringify(list)).not.toMatch(LEAK);
    const form = ok<{ form: { sections: { indicators: object[] }[] } }>(await get(t, v.form)).form;
    expect(form.sections[0]).toMatchObject({ conclusionText: NOTICE, images: [], dicomFiles: [], indicators: [{ valueText: NOTICE, flag: null, referenceText: '' }, { valueText: 'Bạch cầu nhiều' }] });
    expect(JSON.stringify(form)).not.toMatch(LEAK);
    for (const url of [v.record, v.documents]) {
      const res = await get(t, url);
      // Vai trò không có quyền xem màn đó thì 403; có quyền thì không được lộ.
      expect([200, 403], `${role} ${url} ${res.status}`).toContain(res.status);
      expect(JSON.stringify(res.body)).not.toMatch(LEAK);
    }
  });

  it('quản trị xem bệnh án: dòng HIV bị che, dòng khác vẫn đủ; tab tài liệu không đếm tệp', async () => {
    const { results } = ok<{ results: object[] }>(await get(token.admin, views().record));
    expect(results[0]).toMatchObject({ conclusionText: NOTICE, imageCount: 0, pdfCount: 0, indicators: [{ valueText: NOTICE, abnormal: false }, { valueText: 'Bạch cầu nhiều', abnormal: true }] });
    expect(results[0]).not.toHaveProperty('hasHidden');
    expect(ok(await get(token.admin, views().documents))).toMatchObject({ items: [], summary: { total: 0 } });
  });

  it('màn làm việc xét nghiệm: người nhập thấy, lễ tân không; Tra cứu không báo bất thường HIV cho lễ tân', async () => {
    const work = lab(`/items/${seeded.orderItemId}/result`);
    expect(JSON.stringify(ok(await get(token.lab, work)))).toMatch(LEAK);
    expect(JSON.stringify(ok(await get(token.rec, work)))).not.toMatch(LEAK);
    expect((await get(token.rec, views().list)).status).toBe(403);
    const abnormal = async (t: string) => ok<{ items: { abnormalCount: number }[] }>(await get(t, lab('/results'))).items.map((i) => i.abnormalCount);
    expect([await abnormal(token.lab), await abnormal(token.rec)]).toEqual([[2], [1]]);
  });

  it('công ty khác không chạm tới được', async () => {
    const v = views();
    for (const url of [v.form, v.record, v.documents, lab(`/items/${seeded.orderItemId}/result`), `/lab-indicators/${hiv.id}`]) {
      const res = await get(token.tenantB, url);
      expect(res.status, url).toBe(404);
    }
    expect(ok<{ items: object[] }>(await get(token.tenantB, v.list)).items).toEqual([]);
  });

  it('bệnh án in: theo quyền người in, tệp PDF của đối tác không được ghép khi bị che', async () => {
    const reader = app.get<ParaclinicalResultsReaderPort>(PARACLINICAL_RESULTS_READER_PORT);
    expect((await reader.listSignedPdfFilesForEncounters(tenantA, [seeded.encounterId]))[seeded.encounterId] ?? []).toEqual([]);
    expect((await reader.listSignedPdfFilesForEncounters(tenantA, [seeded.encounterId], { revealRestricted: true }))[seeded.encounterId]).toHaveLength(1);
    const spy = vi.spyOn(app.get<PdfRendererPort>(PDF_RENDERER_PORT), 'renderHtmlToPdf').mockResolvedValue(Buffer.from('%PDF-gia'));
    try {
      const res = await send('post', token.admin, `/encounters/${seeded.encounterId}/medical-record/export`, { reason: 'Kiểm bản in' });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const html = String(spy.mock.calls.at(-1)![0]);
      expect(html).toContain('Bạch cầu nhiều');
      expect(html).toContain(NOTICE);
      expect(html).not.toMatch(LEAK);
    } finally {
      spy.mockRestore();
    }
  });

  it('mốc khám thai: có kết quả thì Đã làm, nội dung che theo người xem', async () => {
    const { schedule } = ok<AntenatalScheduleResponse>(await get(token.admin, '/antenatal-schedule'));
    const linked = { ...schedule, milestones: schedule.milestones.map((m) => (m.key === 'INFECTION' ? { ...m, services: [{ technicalServiceId: seeded.technicalServiceId, fromDay: m.fromDay, toDay: m.toDay }] } : m)) };
    ok(await send('put', token.admin, '/antenatal-schedule', { schedule: linked, version: 0 }));
    const lmp = getVietnamDateString(new Date(Date.now() - 100 * 86_400_000));
    const opened = ok<{ items: { id: string }[] }>(
      await send('post', token.doctor, `/patients/${patientId}/care-episodes`, { kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: lmp, dating: { method: 'LMP', referenceOn: lmp, referenceDays: null, embryoDay: null } }), 201);
    const milestone = async (t: string) => ok<{ items: { key: string; status: string; resultText: string | null }[] }>(await get(t, `/patients/${patientId}/care-episodes/${opened.items[0]!.id}/milestones`)).items.find((m) => m.key === 'INFECTION');
    expect(await milestone(token.doctor)).toMatchObject({ status: 'DONE', resultText: expect.stringContaining('Dương tính') });
    for (const t of [token.admin, token.doctorOther, token.nurse]) {
      const m = await milestone(t);
      expect(m).toMatchObject({ status: 'DONE', resultText: expect.stringContaining(NOTICE) });
      expect(m!.resultText).not.toMatch(LEAK);
    }
  });

  it('bỏ khai thì hiện lại và để lại nhật ký', async () => {
    ok(await send('patch', token.admin, `/lab-indicators/${hiv.id}`, { version: hiv.version, antenatalUse: null }));
    expect(ok<{ items: object[] }>(await get(token.doctorOther, views().list)).items[0]).toMatchObject({ hasHidden: false, imageCount: 2 });
    const log = await privileged.auditLog.findFirstOrThrow({ where: { tenantId: tenantA, entityId: hiv.id, action: 'lab_indicator.updated' } });
    expect([log.beforeJson, log.afterJson]).toEqual([{ antenatalUse: 'HIV' }, { antenatalUse: null }]);
  });
});
