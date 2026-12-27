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
const ID_NO = '079063000000';

/** Đơn “N”, “H” theo Thông tư 26/2025, Đợt 3 lát 2: điều kiện ký, cam kết, tách tờ mã nội bộ, chia đợt, đính chính. Phòng khám ở đây CHƯA bật mã đơn chuẩn. */
describe('HTTP e2e — đơn thuốc N, H (Thông tư 26/2025)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantId: string;
  let branchA: string;
  let departmentId: string;
  let doctorId: string;
  let doctorToken: string;
  let otherDoctorToken: string;
  let receptionistToken: string;
  let doctorBToken: string;
  let adminToken: string;
  const drug: Record<'plain' | 'narcotic' | 'psycho' | 'herbal', string> = { plain: '', narcotic: '', psycho: '', herbal: '' };

  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function createUser(tid: string, roleName: string) {
    const username = `nh-${roleName}-${randomUUID()}`;
    const user = await privileged.userAccount.create({ data: { tenantId: tid, username, passwordHash: await argon2.hash('Test@12345', { type: argon2.argon2id }), fullName: `User ${roleName}`, licenseNo: '001', ...audit } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId: tid, name: roleName } });
    await privileged.userRole.create({ data: { tenantId: tid, userId: user.id, roleId: role.id, ...audit } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId: tid, username, password: 'Test@12345' });
    return { id: user.id, token: login.body.data.accessToken as string };
  }

  async function prepare(opts: { icd10?: string; branchId?: string } = {}) {
    const patient = await privileged.patient.create({ data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân e2e', dob: new Date('1963-01-01'), gender: 'male', phone: '0900000002', addressJson: { street: '15 Lý Thường Kiệt' }, ...audit } });
    const encounter = await privileged.encounter.create({
      data: { tenantId, branchId: opts.branchId ?? branchA, patientId: patient.id, doctorId, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), departmentId, insuranceSnapshot: {}, ...audit },
    });
    await privileged.diagnosis.create({ data: { tenantId, encounterId: encounter.id, icd10Code: opts.icd10 ?? 'A00', type: 'PRIMARY', ...audit } });
    return encounter.id;
  }

  const base = (encounterId: string) => `/api/v1/encounters/${encounterId}/prescription`;
  const line = (drugId: string, durationDays: number) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays });
  async function ok(res: request.Response) {
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  }
  const put = (url: string, body: object, token = doctorToken) => http().put(url).set(authed(token)).send(body);
  const save = async (encounterId: string, items: object[]) => ok(await put(`${base(encounterId)}-items`, { items }));
  const CONFIG = '/api/v1/clinic-settings/narcotic-prescription';
  const configure = (enabled: boolean, addUserIds: string[] = [], removeUserIds: string[] = [], token = adminToken) => put(CONFIG, { enabled, addUserIds, removeUserIds }, token);
  const info = (encounterId: string, body: object) => put(`${base(encounterId)}/required-info`, body);
  const sign = (encounterId: string, version: number) => http().post(`${base(encounterId)}/sign`).set(authed(doctorToken)).send({ version });
  const amend = (encounterId: string, version: number, items: object[]) => http().post(`${base(encounterId)}/amend`).set(authed(doctorToken)).send({ items, version, amendmentReason: 'Sửa đơn' });
  const commitment = (over: object = {}) => ({ signerType: 'PATIENT', signerName: 'Trần Văn Nam', signerIdNo: ID_NO, signerAddress: '15 Lý Thường Kiệt', signerPhone: '0900000002', signedDate: today(), signedCopyReceived: true, ...over });
  const commit = (encounterId: string, over: object = {}, token = doctorToken) => put(`${base(encounterId)}/narcotic-commitment`, commitment(over), token);
  const codes = (data: { compliance: { issues: { code: string; blocking: boolean }[] } }) => data.compliance.issues.filter((i) => i.blocking).map((i) => i.code);
  const docsOf = (data: { documents: { kind: string; nationalCode: string; isNational: boolean; itemIds: string[] }[] }) => data.documents.map((d) => [d.kind, d.nationalCode, d.isNational, d.itemIds.length]);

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
    fixture = await createTwoTenantFixture(privileged, 'DonNH e2e');
    tenantId = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantId);
    departmentId = (await privileged.department.findFirstOrThrow({ where: { tenantId, deletedAt: null } })).id;
    ({ id: doctorId, token: doctorToken } = await createUser(tenantId, 'doctor'));
    otherDoctorToken = (await createUser(tenantId, 'doctor')).token;
    receptionistToken = (await createUser(tenantId, 'receptionist')).token;
    adminToken = (await createUser(tenantId, 'clinic_admin')).token;
    doctorBToken = (await createUser(fixture.tenantB.id, 'doctor')).token;
    const make = async (name: string, data: object = {}) => (await privileged.drug.create({ data: { tenantId, code: `T-${randomUUID().slice(0, 8)}`, name, activeIngredient: name, ...data, ...audit } })).id;
    drug.plain = await make('Paracetamol 500mg');
    drug.narcotic = await make('Morphin 10mg', { controlType: 'NARCOTIC' });
    drug.psycho = await make('Diazepam 5mg', { controlType: 'PSYCHOTROPIC' });
    drug.herbal = await make('Cao Actiso', { isTraditional: true });
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('điều kiện ký lần lượt: bật đơn N, có trong danh sách, có cam kết đã nhận bản ký; ký xong tách tờ và chốt đợt', async () => {
    const encounterId = await prepare({ icd10: 'C34.9' });
    await save(encounterId, [line(drug.narcotic, 30), line(drug.plain, 10)]);
    const draft = await ok(await info(encounterId, { treatmentTermN: 'LONG_TERM' }));
    expect(codes(draft)).toEqual(['NARCOTIC_DISABLED', 'NARCOTIC_COMMITMENT_MISSING']);
    expect(draft.compliance.issues.find((i: { code: string }) => i.code === 'NARCOTIC_DISABLED').drugName).toBe('Morphin 10mg');
    expect(draft.items.map((i: { kind: string | null }) => i.kind)).toEqual(['N', null]); // chưa bật mã chuẩn: chỉ báo loại N, H
    const blocked = await sign(encounterId, draft.version);
    expect([blocked.status, blocked.body.error.code]).toEqual([422, 'PRESCRIPTION_NOT_COMPLIANT']);

    await ok(await configure(true));
    expect(codes(await ok(await info(encounterId, { treatmentTermN: 'LONG_TERM' })))).toEqual(['NARCOTIC_PRESCRIBER_NOT_LISTED', 'NARCOTIC_COMMITMENT_MISSING']);
    await ok(await configure(true, [doctorId]));

    const first = await ok(await commit(encounterId, { signedCopyReceived: false }));
    expect(codes(await ok(await info(encounterId, { treatmentTermN: 'LONG_TERM' })))).toEqual(['NARCOTIC_COMMITMENT_MISSING']);
    expect((await commit(encounterId)).status).toBe(409); // sửa mà không gửi phiên bản
    await ok(await commit(encounterId, { version: first.version }));

    const ready = await ok(await info(encounterId, { narcoticStartDate: plus(1) }));
    expect(codes(ready)).toEqual([]);
    expect(ready.narcoticCourses.map((c: { from: string; pickupFrom: string; lines: { quantity: number }[] }) => [c.from, c.pickupFrom, c.lines[0]!.quantity])).toEqual([[plus(1), plus(1), 20], [plus(11), plus(8), 20], [plus(21), plus(18), 20]]);

    const signed = await ok(await sign(encounterId, ready.version));
    const no = signed.prescriptionNo as string;
    expect(docsOf(signed)).toEqual([['C', no, false, 1], ['N', `${no}-N`, false, 1]]);
    expect(signed.narcoticCourses).toEqual(ready.narcoticCourses);
    expect(signed.narcoticCommitment).toEqual({ signerType: 'PATIENT', signerName: 'Trần Văn Nam', signedDate: today(), signedCopyReceived: true });
    expect(JSON.stringify(signed)).not.toContain(ID_NO);
    expect(await privileged.prescriptionSubmission.count({ where: { tenantId } })).toBe(0);

    // Số giấy tờ mã hoá khi lưu, không vào nhật ký; xem lại đủ số để in, có ghi nhật ký xem.
    const stored = await privileged.narcoticCommitment.findFirstOrThrow({ where: { tenantId, prescriptionId: signed.id } });
    expect(Buffer.from(stored.signerIdNoEnc).toString('latin1')).not.toContain(ID_NO);
    const view = await ok(await http().get(`${base(encounterId)}/narcotic-commitment`).set(authed(doctorToken)));
    expect(view).toMatchObject({ signerIdNo: ID_NO, signerPhone: '0900000002' });
    const logs = await privileged.auditLog.findMany({ where: { tenantId, entityId: encounterId } });
    expect(logs.map((l) => l.action)).toContain('prescription.narcotic_commitment_saved');
    expect(logs.some((l) => l.action.includes('view'))).toBe(true);
    expect(JSON.stringify(logs)).not.toContain(ID_NO);

    // Đã ký thì cam kết và ngày bắt đầu không sửa được nữa.
    expect((await commit(encounterId, { version: view.version })).body.error.code).toBe('PRESCRIPTION_ALREADY_SIGNED');
    expect((await info(encounterId, { narcoticStartDate: plus(2) })).body.error.code).toBe('PRESCRIPTION_ALREADY_SIGNED');
  });

  it('cấu hình có hiệu lực ngay: bỏ khỏi danh sách hoặc tắt công tắc thì khoá ký, thêm lại thì mở', async () => {
    const encounterId = await prepare();
    await save(encounterId, [line(drug.narcotic, 5)]);
    await ok(await commit(encounterId));
    const state = async () => codes(await ok(await info(encounterId, { treatmentTermN: 'ACUTE' })));
    expect(await state()).toEqual([]);
    await ok(await configure(true, [], [doctorId]));
    expect(await state()).toEqual(['NARCOTIC_PRESCRIBER_NOT_LISTED']);
    const restored = await ok(await configure(true, [doctorId, doctorId]));
    expect(restored.prescribers.filter((p: { userId: string }) => p.userId === doctorId)).toEqual([{ userId: doctorId, name: 'User doctor', licenseNo: '001', isActive: true }]);
    await ok(await configure(true, [doctorId])); // thêm người đã có: bỏ qua
    expect(await privileged.narcoticPrescriber.count({ where: { tenantId, userId: doctorId, deletedAt: null } })).toBe(1);
    await ok(await configure(false));
    expect(await state()).toEqual(['NARCOTIC_DISABLED']);
    expect((await ok(await configure(true))).prescribers).toHaveLength(1); // tắt rồi bật lại vẫn giữ danh sách
    expect(await state()).toEqual([]);
    const log = await privileged.auditLog.findFirstOrThrow({ where: { tenantId, action: 'narcotic_settings.updated' }, orderBy: { id: 'desc' } });
    expect([log.beforeJson, log.afterJson]).toEqual([{ enabled: false, prescriberIds: [doctorId] }, { enabled: true, prescriberIds: [doctorId] }]);
  });

  it('cấu hình: chỉ thêm được người đang hoạt động có quyền ký đơn của công ty mình; tài khoản ngừng hoạt động vẫn hiện để bỏ', async () => {
    const view = async (token = adminToken) => ok(await http().get(CONFIG).set(authed(token)));
    const leaving = await createUser(tenantId, 'doctor');
    const receptionist = await createUser(tenantId, 'receptionist');
    const foreign = await createUser(fixture.tenantB.id, 'doctor');
    const ids = async () => (await view()).candidates.map((c: { userId: string }) => c.userId);
    expect(await ids()).toContain(leaving.id);
    for (const id of [receptionist.id, foreign.id, randomUUID()]) {
      expect(await ids()).not.toContain(id);
      expect((await configure(true, [id])).status).toBe(400);
    }
    await ok(await configure(true, [leaving.id]));
    expect(await ids()).not.toContain(leaving.id);
    await privileged.userAccount.update({ where: { id: leaving.id }, data: { isActive: false } });
    expect((await view()).prescribers.find((p: { userId: string }) => p.userId === leaving.id)).toMatchObject({ isActive: false });
    expect((await ok(await configure(true, [], [leaving.id]))).prescribers.map((p: { userId: string }) => p.userId)).toEqual([doctorId]);
    expect((await configure(true, [leaving.id])).status).toBe(400);

    // Công ty B: không thấy danh sách của A, sửa của mình không đụng tới A.
    const adminB = (await createUser(fixture.tenantB.id, 'clinic_admin')).token;
    const b = await view(adminB);
    expect([b.enabled, b.prescribers]).toEqual([false, []]);
    expect(b.candidates.map((c: { userId: string }) => c.userId)).not.toContain(doctorId);
    await ok(await configure(false, [], [doctorId], adminB));
    expect((await view()).prescribers).toHaveLength(1);

    for (const token of [doctorToken, receptionistToken]) expect((await configure(false, [], [], token)).status).toBe(403);
    expect((await http().get(CONFIG)).status).toBe(401);
    expect((await configure(true, ['x'])).status).toBe(400);
  });

  it('đính chính: giữ mã, đợt và cam kết; thêm thuốc hướng thần thì thêm tờ H', async () => {
    const encounterId = await prepare({ icd10: 'C34.9' });
    await save(encounterId, [line(drug.narcotic, 20)]);
    await ok(await commit(encounterId));
    const signed = await ok(await sign(encounterId, (await ok(await info(encounterId, { treatmentTermN: 'LONG_TERM', treatmentTermH: 'ACUTE', narcoticStartDate: plus(2) }))).version));
    const no = signed.prescriptionNo as string;
    expect(docsOf(signed)).toEqual([['N', `${no}-N`, false, 1]]);

    const amended = await ok(await amend(encounterId, signed.version, [line(drug.narcotic, 30), line(drug.psycho, 5), line(drug.herbal, 45)]));
    expect(docsOf(amended)).toEqual([['C', no, false, 1], ['N', `${no}-N`, false, 1], ['H', `${no}-H`, false, 1]]);
    expect(amended.narcoticCourses.map((c: { from: string }) => c.from)).toEqual([plus(2), plus(12), plus(22)]);
    expect(amended.narcoticCommitment).toEqual(signed.narcoticCommitment);
    const all = await privileged.narcoticCommitment.findMany({ where: { tenantId, prescriptionId: { in: [signed.id, amended.id] } } });
    expect(all).toHaveLength(2);
    expect(await privileged.prescriptionDocument.count({ where: { tenantId, prescriptionId: signed.id, deletedAt: null } })).toBe(0);
  });

  it('đơn đã ký chưa có thuốc gây nghiện: đính chính thêm thuốc này phải lập cam kết trước, chỉ lập được một lần', async () => {
    const encounterId = await prepare();
    await save(encounterId, [line(drug.plain, 5)]);
    const signed = await ok(await sign(encounterId, (await ok(await info(encounterId, { treatmentTermN: 'ACUTE' }))).version));
    expect(signed.documents).toEqual([]); // không có thuốc N, H thì không tách tờ
    expect(signed.narcoticCourses).toEqual([]);

    const items = [line(drug.plain, 5), line(drug.narcotic, 7)];
    const blocked = await amend(encounterId, signed.version, items);
    expect(blocked.body.error.details.issues.filter((i: { blocking: boolean }) => i.blocking).map((i: { code: string }) => i.code)).toEqual(['NARCOTIC_COMMITMENT_MISSING']);
    expect((await commit(encounterId, { signedCopyReceived: false })).status).toBe(400);
    await ok(await commit(encounterId));
    expect((await commit(encounterId)).body.error.code).toBe('PRESCRIPTION_ALREADY_SIGNED');
    const amended = await ok(await amend(encounterId, signed.version, items));
    expect(docsOf(amended).map((d) => d[0])).toEqual(['C', 'N']);
    expect(amended.narcoticCourses).toMatchObject([{ no: 1, from: today(), days: 7 }]);
  });

  it('chỉ có thuốc hướng thần: tách tờ H, không đòi cam kết hay danh sách', async () => {
    const encounterId = await prepare();
    await save(encounterId, [line(drug.psycho, 5)]);
    const signed = await ok(await sign(encounterId, (await ok(await info(encounterId, { treatmentTermH: 'ACUTE' }))).version));
    expect(docsOf(signed)).toEqual([['H', `${signed.prescriptionNo}-H`, false, 1]]);
    expect((await privileged.prescription.findUniqueOrThrow({ where: { id: signed.id } })).narcoticStartDate).toBeNull();
  });

  it('dữ liệu sai: ngày bắt đầu ngoài khoảng, ngày ký sau hôm nay, số giấy tờ không hợp lệ', async () => {
    const encounterId = await prepare();
    await save(encounterId, [line(drug.narcotic, 5)]);
    for (const narcoticStartDate of [plus(-1), plus(6), '2026-02-31']) expect((await info(encounterId, { narcoticStartDate })).status, narcoticStartDate).toBe(400);
    await ok(await info(encounterId, { narcoticStartDate: plus(5) }));
    const reset = await ok(await info(encounterId, { narcoticStartDate: null }));
    expect(reset.narcoticCourses[0].from).toBe(today());
    expect((await commit(encounterId, { signedDate: plus(1) })).status).toBe(400);
    expect((await commit(encounterId, { signerIdNo: '12 34' })).status).toBe(400);
    expect(await privileged.narcoticCommitment.count({ where: { tenantId, prescriptionId: reset.id } })).toBe(0);
  });

  it('đính kèm bản đã ký: chỉ nhận tệp của đúng bệnh nhân; đính chính giữ tệp; tệp đã xoá thì coi như chưa đính kèm', async () => {
    const encounterId = await prepare({ icd10: 'C34.9' });
    const patientId = (await privileged.encounter.findUniqueOrThrow({ where: { id: encounterId } })).patientId;
    const otherPatientId = (await privileged.encounter.findUniqueOrThrow({ where: { id: await prepare() } })).patientId;
    const file = (tid: string, pid: string, branchId: string) =>
      privileged.patientDocument.create({
        data: { tenantId: tid, patientId: pid, branchId, category: 'OTHER', storageKey: `patient/${pid}/documents/${randomUUID()}.pdf`, fileName: 'ban-ky.pdf', displayName: 'ban-ky.pdf', contentType: 'application/pdf', sizeBytes: 10, sha256: 'a'.repeat(64), uploadDate: new Date(today()), ...audit },
      });
    const mine = await file(tenantId, patientId, branchA);
    const others = await file(tenantId, otherPatientId, branchA);
    const tenantB = fixture.tenantB.id;
    const patientB = await privileged.patient.create({ data: { tenantId: tenantB, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân B', dob: new Date('1970-01-01'), gender: 'male', phone: '0900000003', addressJson: {}, ...audit } });
    const foreign = await file(tenantB, patientB.id, await getDefaultBranchId(privileged, tenantB));

    await save(encounterId, [line(drug.narcotic, 5)]);
    for (const patientDocumentId of [others.id, foreign.id, randomUUID()]) expect((await commit(encounterId, { patientDocumentId })).status).toBe(400);
    const saved = await ok(await commit(encounterId, { patientDocumentId: mine.id }));
    expect(saved.attachment).toEqual({ id: mine.id, name: 'ban-ky.pdf' });
    // Sửa mà không gửi trường này thì giữ tệp cũ.
    expect((await ok(await commit(encounterId, { version: saved.version }))).attachment).toEqual(saved.attachment);

    const signed = await ok(await sign(encounterId, (await ok(await info(encounterId, { treatmentTermN: 'ACUTE' }))).version));
    await ok(await amend(encounterId, signed.version, [line(drug.narcotic, 6)]));
    const view = async () => ok(await http().get(`${base(encounterId)}/narcotic-commitment`).set(authed(doctorToken)));
    expect((await view()).attachment).toEqual(saved.attachment);
    await privileged.patientDocument.update({ where: { id: mine.id }, data: { deletedAt: new Date(), deletedReason: 'Thử' } });
    expect((await view()).attachment).toBeNull();
  });

  it('cô lập: công ty khác, chi nhánh khác, bác sĩ khác đều 404; thiếu quyền kê đơn 403; chưa đăng nhập 401', async () => {
    const encounterId = await prepare();
    await save(encounterId, [line(drug.narcotic, 5)]);
    await ok(await commit(encounterId));
    const url = `${base(encounterId)}/narcotic-commitment`;
    const read = (path: string, token: string) => http().get(path).set(authed(token));
    for (const token of [doctorBToken, otherDoctorToken]) {
      expect((await read(url, token)).status).toBe(404);
      expect((await commit(encounterId, { version: 1 }, token)).status).toBe(404);
    }
    expect((await read(url, receptionistToken)).status).toBe(403);
    expect((await commit(encounterId, { version: 1 }, receptionistToken)).status).toBe(403);
    expect((await http().get(url)).status).toBe(401);

    const branch2 = await privileged.branch.create({ data: { tenantId, code: `CN-${randomUUID().slice(0, 6)}`, name: 'Chi nhánh 2', ...audit } });
    const elsewhere = await prepare({ branchId: branch2.id });
    await privileged.prescription.create({ data: { tenantId, encounterId: elsewhere, ...audit } });
    expect((await read(`${base(elsewhere)}/narcotic-commitment`, doctorToken)).status).toBe(404);
    expect((await commit(elsewhere)).status).toBe(404);
  });
});
