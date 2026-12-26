import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { Prisma, PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { addNarcoticCommitment, allowNarcoticPrescribing } from '../../testing/narcotic-fixture';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';

/**
 * HTTP e2e — Kê đơn theo Thông tư 26/2025/TT-BYT, Đợt 1 (docs/product/prescription-tt26-plan.md): đơn thiếu nội dung bắt buộc thì không ký/đính chính được và báo ĐỦ lỗi một lần;
 * bổ sung nơi cư trú, cân nặng, người đưa trẻ trong một thao tác; giới hạn số ngày theo chẩn đoán và loại đơn; phân quyền, cô lập công ty và chi nhánh.
 */
describe('HTTP e2e — Kiểm đơn theo Thông tư 26/2025', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantId: string;
  let branchA: string;
  let departmentId: string;
  let doctorId: string;
  let doctorToken: string;
  let receptionistToken: string;
  let doctorBToken: string;
  let adultDrug: string;
  let narcoticDrug: string;
  let psychoDrug: string;
  let herbalDrug: string;

  const password = 'Test@12345';
  const http = () => request(app.getHttpServer());
  const authed = (token: string) => ({ Authorization: `Bearer ${token}` });
  const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  const ADDRESS = { street: '12 Nguyễn Trãi' };

  async function createUser(tenant: string, roleName: string) {
    const username = `e2e-tt26-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({ data: { tenantId: tenant, username, passwordHash, fullName: `User ${roleName}`, ...audit } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId: tenant, name: roleName } });
    await privileged.userRole.create({ data: { tenantId: tenant, userId: user.id, roleId: role.id, ...audit } });
    const login = await http().post('/api/v1/auth/login').send({ tenantId: tenant, username, password });
    return { id: user.id, token: login.body.data.accessToken as string };
  }

  async function createDrug(name: string, data: { controlType?: 'NARCOTIC' | 'PSYCHOTROPIC'; isTraditional?: boolean } = {}) {
    const drug = await privileged.drug.create({ data: { tenantId, code: `DRG-${randomUUID().slice(0, 8)}`, name, activeIngredient: name, ...data, ...audit } });
    return drug.id;
  }

  /** Lượt khám đang khám của bác sĩ, có chẩn đoán chính. */
  async function prepare(opts: { dob?: string; address?: Prisma.InputJsonValue; icd10?: string } = {}) {
    const patient = await privileged.patient.create({
      data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân e2e', dob: new Date(opts.dob ?? '1970-01-01'), gender: 'male', phone: '0933555666', addressJson: opts.address ?? Prisma.JsonNull, ...audit },
    });
    const encounter = await privileged.encounter.create({
      data: { tenantId, branchId: branchA, patientId: patient.id, doctorId, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), departmentId, insuranceSnapshot: {}, ...audit },
    });
    const diag = await http().put(`/api/v1/encounters/${encounter.id}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: opts.icd10 ?? 'A00', type: 'PRIMARY' }] });
    expect(diag.status, JSON.stringify(diag.body)).toBe(200);
    return { encounterId: encounter.id, patientId: patient.id };
  }

  const line = (drugId: string, durationDays: number) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays });
  async function save(encounterId: string, items: Record<string, unknown>[]) {
    const res = await http().put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorToken)).send({ items });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data;
  }
  const info = (encounterId: string, body: Record<string, unknown>, token = doctorToken) => http().put(`/api/v1/encounters/${encounterId}/prescription/required-info`).set(authed(token)).send(body);
  const sign = (encounterId: string, version: number) => http().post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorToken)).send({ version });
  const blockingCodes = (issues: { code: string; blocking: boolean }[]) => issues.filter((i) => i.blocking).map((i) => i.code);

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
    fixture = await createTwoTenantFixture(privileged, 'TT26 e2e');
    tenantId = fixture.tenantA.id;
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, tenantId, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, tenantId);
    departmentId = (await privileged.department.findFirstOrThrow({ where: { tenantId, deletedAt: null } })).id;
    ({ id: doctorId, token: doctorToken } = await createUser(tenantId, 'doctor'));
    receptionistToken = (await createUser(tenantId, 'receptionist')).token;
    doctorBToken = (await createUser(fixture.tenantB.id, 'doctor')).token;
    adultDrug = await createDrug('Amlodipin 5mg');
    await allowNarcoticPrescribing(privileged, tenantId, [doctorId]);
    narcoticDrug = await createDrug('Morphin 10mg', { controlType: 'NARCOTIC' });
    psychoDrug = await createDrug('Diazepam 5mg', { controlType: 'PSYCHOTROPIC' });
    herbalDrug = await createDrug('Cao Actiso', { isTraditional: true });
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('trẻ dưới 72 tháng thiếu mọi thứ: đơn nháp báo đủ, ký bị chặn 422 kèm đủ mục; bổ sung một lần rồi ký được, sinh hiệu cũ còn nguyên', async () => {
    const dob = new Date();
    dob.setUTCFullYear(dob.getUTCFullYear() - 3);
    const { encounterId, patientId } = await prepare({ dob: dob.toISOString().slice(0, 10) });
    await privileged.vitalSign.create({ data: { tenantId, encounterId, pulse: 101, bpSystolic: 90, measuredAt: new Date(Date.now() - 60_000), ...audit } });

    const draft = await save(encounterId, [{ drugId: adultDrug, doseMode: 'AS_NEEDED', routeCode: 'U01', singleDose: 1, quantity: 5 }]);
    expect(blockingCodes(draft.compliance.issues)).toEqual(['RESIDENCE_MISSING', 'CHILD_WEIGHT_MISSING', 'CHILD_ESCORT_MISSING', 'DURATION_MISSING']);
    expect(draft.compliance.issues.find((i: { code: string }) => i.code === 'LICENSE_MISSING').blocking).toBe(false);

    const blocked = await sign(encounterId, draft.version);
    expect(blocked.status).toBe(422);
    expect(blocked.body.error.code).toBe('PRESCRIPTION_NOT_COMPLIANT');
    expect(blocked.body.error.details.issues.map((i: { code: string }) => i.code)).toEqual(['RESIDENCE_MISSING', 'CHILD_WEIGHT_MISSING', 'CHILD_ESCORT_MISSING', 'DURATION_MISSING']);
    expect((await privileged.prescription.findFirstOrThrow({ where: { tenantId, encounterId, deletedAt: null } })).signedAt).toBeNull();

    // Hồ sơ vừa bị người khác sửa: không ghi gì cả, kể cả cân nặng gửi cùng.
    const stale = await info(encounterId, { address: ADDRESS, patientVersion: 99, weightGram: 14_200, escortName: 'Lê Thị Hoa' });
    expect(stale.status).toBe(409);
    expect(await privileged.vitalSign.count({ where: { tenantId, encounterId } })).toBe(1);

    const saved = await info(encounterId, { address: { ...ADDRESS, residenceType: 'TEMPORARY' }, patientVersion: 1, weightGram: 14_200, escortName: ' Lê Thị Hoa ', escortRelation: 'Mẹ' });
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    expect(saved.body.data).toMatchObject({ escortName: 'Lê Thị Hoa', escortRelation: 'Mẹ' });
    expect(blockingCodes(saved.body.data.compliance.issues)).toEqual(['DURATION_MISSING']);
    expect((await privileged.patient.findUniqueOrThrow({ where: { id: patientId } })).addressJson).toEqual({ ...ADDRESS, residenceType: 'TEMPORARY' });

    const detail = await http().get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorToken));
    expect(detail.body.data.vitalSigns).toMatchObject({ weightGram: 14_200, pulse: 101, bpSystolic: 90 });

    const log = await privileged.auditLog.findFirstOrThrow({ where: { tenantId, entityId: encounterId, action: 'prescription.required_info_saved' } });
    expect(JSON.stringify(log.afterJson)).not.toContain('Hoa');

    const ready = await save(encounterId, [{ drugId: adultDrug, doseMode: 'AS_NEEDED', routeCode: 'U01', singleDose: 1, quantity: 5, durationDays: 3 }]);
    const signed = await sign(encounterId, ready.version);
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    expect(signed.body.data).toMatchObject({ compliance: null, escortName: 'Lê Thị Hoa' });

    // Đơn đã ký: không ghi thêm vào đơn, và CSDL cũng chặn.
    expect((await info(encounterId, { escortName: 'Người khác' })).status).toBe(409);
    await expect(privileged.prescription.update({ where: { id: signed.body.data.id }, data: { escortName: 'Người khác' } })).rejects.toThrow();
  });

  it('cân nặng đo ở lượt khám TRƯỚC không tính cho lượt này', async () => {
    const dob = new Date();
    dob.setUTCFullYear(dob.getUTCFullYear() - 2);
    const first = await prepare({ dob: dob.toISOString().slice(0, 10), address: ADDRESS });
    await privileged.vitalSign.create({ data: { tenantId, encounterId: first.encounterId, weightGram: 12_000, measuredAt: new Date(), ...audit } });
    const next = await privileged.encounter.create({
      data: { tenantId, branchId: branchA, patientId: first.patientId, doctorId, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), departmentId, insuranceSnapshot: {}, ...audit },
    });
    await http().put(`/api/v1/encounters/${next.id}/diagnoses`).set(authed(doctorToken)).send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' }] });
    const draft = await save(next.id, [line(adultDrug, 3)]);
    expect(blockingCodes(draft.compliance.issues)).toContain('CHILD_WEIGHT_MISSING');
  });

  it('trên 30 ngày: ngoài Phụ lục VII bị chặn; bệnh trong danh mục phải xác nhận ổn định, tối đa 90 ngày', async () => {
    const other = await prepare({ address: ADDRESS });
    const over = await save(other.encounterId, [line(adultDrug, 31)]);
    expect(over.compliance).toMatchObject({ stableDiseaseName: null });
    expect(over.compliance.issues[0]).toMatchObject({ code: 'DURATION_EXCEEDED', maxDays: 30, itemId: over.items[0].id });
    expect((await sign(other.encounterId, over.version)).status).toBe(422);

    const chronic = await prepare({ address: ADDRESS, icd10: 'I10' });
    const draft = await save(chronic.encounterId, [line(adultDrug, 60)]);
    expect(draft.compliance.stableDiseaseName).toBeTruthy();
    expect(draft.compliance.stableDiseaseName).not.toContain('có biến chứng');
    expect(blockingCodes(draft.compliance.issues)).toEqual(['STABLE_NOT_CONFIRMED']);
    expect((await sign(chronic.encounterId, draft.version)).status).toBe(422);
    const tooLong = await save(chronic.encounterId, [line(adultDrug, 91)]);
    expect(tooLong.compliance.issues[0]).toMatchObject({ code: 'DURATION_EXCEEDED', maxDays: 90 });
    await save(chronic.encounterId, [line(adultDrug, 90)]);
    const confirmed = await info(chronic.encounterId, { stableConfirmed: true });
    expect(blockingCodes(confirmed.body.data.compliance.issues)).toEqual([]);
    const signed = await sign(chronic.encounterId, confirmed.body.data.version);
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);

    // Đính chính kế thừa xác nhận; vượt 90 ngày thì cả bản đính chính bị huỷ, đơn cũ còn hiệu lực.
    const amend = (items: unknown[], extra = {}) =>
      http().post(`/api/v1/encounters/${chronic.encounterId}/prescription/amend`).set(authed(doctorToken)).send({ items, amendmentReason: 'Đổi số ngày', version: signed.body.data.version, ...extra });
    expect((await amend([line(adultDrug, 120)])).body.error.code).toBe('PRESCRIPTION_NOT_COMPLIANT');
    expect((await amend([line(adultDrug, 60)], { stableConfirmed: false })).status).toBe(422);
    const ok = await amend([line(adultDrug, 60)]);
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(ok.body.data.stableConfirmed).toBe(true);
  });

  it('đơn N, H: chưa chọn thì chưa ký được; cấp tính tối đa 7 và 10 ngày; đơn Y không giới hạn', async () => {
    const { encounterId } = await prepare({ address: ADDRESS, icd10: 'C34.9' });
    await save(encounterId, [line(narcoticDrug, 10), line(psychoDrug, 10), line(herbalDrug, 45)]);
    await addNarcoticCommitment(privileged, tenantId, encounterId);
    const draft = await save(encounterId, [line(narcoticDrug, 10), line(psychoDrug, 10), line(herbalDrug, 45)]);
    expect(draft.compliance.termKinds).toEqual(['N', 'H']);
    expect(blockingCodes(draft.compliance.issues)).toEqual(['TREATMENT_TERM_MISSING', 'TREATMENT_TERM_MISSING']);
    const acute = await info(encounterId, { treatmentTermN: 'ACUTE', treatmentTermH: 'ACUTE' });
    expect(acute.body.data.compliance.issues.filter((i: { blocking: boolean }) => i.blocking)).toMatchObject([{ code: 'DURATION_EXCEEDED', maxDays: 7 }]);
    const long = await info(encounterId, { treatmentTermN: 'LONG_TERM' });
    expect(blockingCodes(long.body.data.compliance.issues)).toEqual([]);
    expect((await sign(encounterId, long.body.data.version)).status).toBe(200);
  });

  it('đơn N dài ngày cho bệnh không phải ung thư: ký bị chặn, đổi sang cấp tính thì ký được', async () => {
    const { encounterId } = await prepare({ address: ADDRESS });
    await save(encounterId, [line(narcoticDrug, 7)]);
    await addNarcoticCommitment(privileged, tenantId, encounterId);
    const long = await info(encounterId, { treatmentTermN: 'LONG_TERM' });
    expect(blockingCodes(long.body.data.compliance.issues)).toEqual(['LONG_TERM_NOT_CANCER']);
    const blocked = await sign(encounterId, long.body.data.version);
    expect([blocked.status, blocked.body.error.code]).toEqual([422, 'PRESCRIPTION_NOT_COMPLIANT']);
    const acute = await info(encounterId, { treatmentTermN: 'ACUTE' });
    expect((await sign(encounterId, acute.body.data.version)).status).toBe(200);
  });

  it('đã khai số giấy phép hành nghề thì không còn nhắc', async () => {
    const { encounterId } = await prepare({ address: ADDRESS });
    await privileged.userAccount.update({ where: { id: doctorId }, data: { licenseNo: '012345/HCM-GPHN' } });
    try {
      expect((await save(encounterId, [line(adultDrug, 5)])).compliance.issues).toEqual([]);
    } finally {
      await privileged.userAccount.update({ where: { id: doctorId }, data: { licenseNo: null } });
    }
  });

  it('sửa địa chỉ ở biểu mẫu hồ sơ (không có ô loại nơi cư trú) vẫn giữ loại đã chọn lúc kê đơn', async () => {
    const { patientId } = await prepare({ address: { ...ADDRESS, residenceType: 'CURRENT' } });
    const res = await http().patch(`/api/v1/patients/${patientId}`).set(authed(receptionistToken)).send({ version: 1, address: { street: '99 Lê Lợi' } });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(res.body.data.address).toEqual({ street: '99 Lê Lợi', residenceType: 'CURRENT' });
  });

  it('phân quyền: thiếu quyền kê đơn thì 403; thiếu quyền sửa hồ sơ hoặc ghi sinh hiệu thì phần đó 403 và không ghi gì', async () => {
    const { encounterId, patientId } = await prepare();
    await save(encounterId, [line(adultDrug, 5)]);
    expect((await info(encounterId, { escortName: 'A' }, receptionistToken)).status).toBe(403);
    expect((await http().put(`/api/v1/encounters/${encounterId}/prescription/required-info`).send({ escortName: 'A' })).status).toBe(401);

    const revoke = async (module: string, action: string) => {
      const row = await privileged.rolePermission.findFirstOrThrow({ where: { tenantId, deletedAt: null, role: { name: 'doctor' }, permission: { module, action } } });
      await privileged.rolePermission.update({ where: { id: row.id }, data: { deletedAt: new Date() } });
      return () => privileged.rolePermission.update({ where: { id: row.id }, data: { deletedAt: null } });
    };
    const restorePatient = await revoke('patient', 'update');
    const denied = await info(encounterId, { address: ADDRESS, patientVersion: 1, escortName: 'Lê Thị Hoa' });
    await restorePatient();
    expect(denied.status).toBe(403);
    const restoreVital = await revoke('vital_sign', 'create');
    const deniedWeight = await info(encounterId, { address: ADDRESS, patientVersion: 1, weightGram: 50_000 });
    await restoreVital();
    expect(deniedWeight.status).toBe(403);
    expect((await privileged.patient.findUniqueOrThrow({ where: { id: patientId } })).addressJson).toBeNull();
    expect((await privileged.prescription.findFirstOrThrow({ where: { tenantId, encounterId } })).escortName).toBeNull();
  });

  it('cô lập: bác sĩ công ty khác, bác sĩ khác cùng công ty và lượt khám ở chi nhánh khác đều 404', async () => {
    const { encounterId, patientId } = await prepare();
    await save(encounterId, [line(adultDrug, 5)]);
    const body = { address: ADDRESS, patientVersion: 1, escortName: 'Rò rỉ' };
    expect((await info(encounterId, body, doctorBToken)).status).toBe(404);
    expect((await info(encounterId, body, (await createUser(tenantId, 'doctor')).token)).status).toBe(404);

    const branch2 = await privileged.branch.create({ data: { tenantId, code: `CN${randomUUID().slice(0, 4)}`, name: 'Chi nhánh 2', isDefault: false, ...audit } });
    await privileged.encounter.update({ where: { id: encounterId }, data: { branchId: branch2.id } });
    expect((await info(encounterId, body)).status).toBe(404);
    expect((await privileged.patient.findUniqueOrThrow({ where: { id: patientId } })).addressJson).toBeNull();
  });

  it('dữ liệu gửi sai bị từ chối: không có trường nào, địa chỉ thiếu phiên bản hồ sơ, cân nặng vô lý', async () => {
    const { encounterId } = await prepare();
    await save(encounterId, [line(adultDrug, 5)]);
    for (const bad of [{}, { address: ADDRESS }, { weightGram: 14 }, { treatmentTermN: 'KHAC' }]) {
      expect((await info(encounterId, bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it('danh mục Phụ lục VII: đọc được 252 dòng, chưa đăng nhập thì 401', async () => {
    const res = await http().get('/api/v1/icd10/long-term-diseases').set(authed(doctorToken));
    expect(res.status).toBe(200);
    expect(res.body.data.items).toHaveLength(252);
    expect(res.body.data.items[0]).toMatchObject({ itemNo: '1.1', icd10: 'B18.1' });
    expect((await http().get('/api/v1/icd10/long-term-diseases')).status).toBe(401);
  });
});
