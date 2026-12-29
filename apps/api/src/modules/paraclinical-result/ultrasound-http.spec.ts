import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { FETAL_SEX_UNCONFIRMED_MESSAGE, getVietnamDateString, PARACLINICAL_RESULTS_READER_PORT, type ParaclinicalResultsReaderPort } from '@nexamed/core';
import {
  emptyFetus,
  emptyMeasurements,
  estimatedWeightGram,
  type ListResultTemplatesResponse,
  type ParaclinicalResultForm,
  type ParaclinicalResultSection,
  type PregnancyUltrasoundListResponse,
  type ResultTemplateItem,
  type UltrasoundMeasurements,
} from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

const DAY = 86_400_000;
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const day = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * HTTP e2e — siêu âm sản phụ khoa (gói Sản phụ khoa S4, docs/DECISIONS.md #363): số đo đi cùng bản ký, chặn giới tính thai, xác nhận ảnh, mẫu nạp sẵn, danh sách siêu âm
 * của thai kỳ; từng vai trò, chi nhánh khác, công ty khác.
 */
describe('HTTP e2e — Siêu âm sản phụ khoa S4', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let tenantA: string;
  let tenantB: string;
  let branchA: string;
  let branchB: string;
  let departmentId: string;
  let serviceId: string;
  let patientId: string;
  let careEpisodeId: string;
  const password = 'Test@12345';
  const by = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
  const token = { admin: '', doctor: '', doctorB: '', nurse: '', rec: '', tech: '', tenantB: '' };
  const today = getVietnamDateString();
  const gestationalDays = 200;
  const dueDate = day(new Date(Date.parse(today) + (280 - gestationalDays) * DAY));

  const http = () => request(app.getHttpServer());
  const send = (method: 'get' | 'post' | 'put' | 'patch', t: string, url: string, body?: object) => http()[method](`/api/v1${url}`).set({ Authorization: `Bearer ${t}` }).send(body);
  const get = (t: string, url: string) => send('get', t, url);
  const ok = <T>(res: { status: number; body: { data: T } }, status = 200): T => {
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    return res.body.data;
  };
  const message = (res: { status: number; body: { error?: { message?: string } } }): string => {
    expect(res.status).toBeGreaterThanOrEqual(400);
    return res.body.error?.message ?? '';
  };

  async function createUser(tenantId: string, roleName: string, ...branchIds: string[]): Promise<string> {
    const username = `e2e-us-${randomUUID()}`;
    const user = await privileged.userAccount.create({ data: { tenantId, username, departmentId: tenantId === tenantA ? departmentId : undefined, passwordHash: await argon2.hash(password, { type: argon2.argon2id }), fullName: `User ${roleName}`, ...by } });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({ data: { tenantId, userId: user.id, roleId: role.id, ...by } });
    for (const branchId of branchIds) await privileged.userBranch.create({ data: { tenantId, userId: user.id, branchId, ...by } });
    return ok<{ accessToken: string }>(await http().post('/api/v1/auth/login').send({ tenantId, username, password })).accessToken;
  }
  const createService = async (name: string, resultType: 'NARRATIVE' | 'INDICATORS' = 'NARRATIVE'): Promise<string> =>
    (await privileged.technicalService.create({ data: { tenantId: tenantA, code: `SA-${randomUUID().slice(0, 8)}`, name, serviceKind: resultType === 'NARRATIVE' ? 'IMAGING' : 'LAB', resultType, departmentId, ...by } })).id;
  const createPatient = async (): Promise<string> => (await privileged.patient.create({ data: { tenantId: tenantA, patientCode: `BN-US-${randomUUID().slice(0, 6)}`, fullName: 'Người thử', dob: new Date('1996-02-03'), gender: 'female', phone: '0900000001', ...by } })).id;

  /** Một chỉ định đang trong phòng (hoặc còn chờ) của lượt khám mới. */
  async function scan({ branchId = branchA, service = serviceId, patient = patientId, episode = careEpisodeId as string | null, status = 'IN_PROGRESS' as 'ORDERED' | 'IN_PROGRESS' } = {}): Promise<{ itemId: string; encounterId: string }> {
    const no = `US-${randomUUID().slice(0, 8)}`;
    const encounter = await privileged.encounter.create({ data: { tenantId: tenantA, branchId, patientId: patient, departmentId, careEpisodeId: episode, encounterNo: no, status: 'IN_CONSULTATION', checkedInAt: new Date(), insuranceSnapshot: { selfPay: true }, ...by } });
    const order = await privileged.clinicalOrder.create({ data: { tenantId: tenantA, orderNo: no, encounterId: encounter.id, ...by } });
    const item = await privileged.clinicalOrderItem.create({
      data: { tenantId: tenantA, clinicalOrderId: order.id, itemKind: 'TECHNICAL_SERVICE', technicalServiceId: service, name: 'Siêu âm thai', performance: 'IN_HOUSE', unitPrice: 100_000n, priceTypeCode: 'THUONG', unitCode: 'LUOT', status, ...by },
    });
    return { itemId: item.id, encounterId: encounter.id };
  }

  const growth = (over: Partial<UltrasoundMeasurements> = {}): UltrasoundMeasurements => ({ ...emptyMeasurements('FETAL_GROWTH', [{ ...emptyFetus(), bpd: 71.5, hc: 262, ac: 235, fl: 53, heartRate: 146, presentation: 'CEPHALIC' }]), placenta: 'POSTERIOR', ...over });
  const CONCLUSION = 'Một thai sống, ngôi đầu.';
  const section = (itemId: string, over: object = {}) => ({ sections: [{ itemId, descriptionText: null, conclusionText: CONCLUSION, measurements: growth(), ...over }] });
  const url = (itemId: string, action = '') => `/paraclinical/imaging/items/${itemId}/result${action}`;
  const save = (t: string, itemId: string, over: object = {}, submit = false) => send('put', t, url(itemId), { ...section(itemId, over), submit });
  const approve = (t: string, itemId: string, over: object = {}) => send('post', t, url(itemId, '/approve'), section(itemId, over));
  const attach = (t: string, itemId: string) => http().post(`/api/v1/paraclinical/imaging/items/${itemId}/images`).set({ Authorization: `Bearer ${t}` }).attach('file', PNG, 'sa.png');
  const first = (res: { status: number; body: { data: { form: ParaclinicalResultForm } } }): ParaclinicalResultSection => ok<{ form: ParaclinicalResultForm }>(res).form.sections[0]!;
  const list = (t: string, patient = patientId, episode = careEpisodeId) => get(t, `/paraclinical/imaging/patients/${patient}/care-episodes/${episode}/ultrasounds`);
  const templates = async (t: string, query = 'includeInactive=true'): Promise<ResultTemplateItem[]> => ok<ListResultTemplatesResponse>(await get(t, `/result-templates?${query}`)).items;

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
    fixture = await createTwoTenantFixture(privileged, 'Ultrasound e2e');
    [tenantA, tenantB] = [fixture.tenantA.id, fixture.tenantB.id];
    await seedPermissionCatalog(privileged);
    for (const id of [tenantA, tenantB]) await seedDefaultRolesForTenant(privileged, id, SYSTEM_TEST_ACTOR);
    departmentId = (await privileged.department.findFirstOrThrow({ where: { tenantId: tenantA, isDefault: true } })).id;
    branchA = await getDefaultBranchId(privileged, tenantA);
    token.admin = await createUser(tenantA, 'clinic_admin');
    branchB = ok<{ id: string }>(await send('post', token.admin, '/branches', { name: 'Chi nhánh siêu âm e2e' })).id;
    token.doctor = await createUser(tenantA, 'doctor', branchA);
    token.doctorB = await createUser(tenantA, 'doctor', branchB);
    token.nurse = await createUser(tenantA, 'nurse', branchA);
    token.rec = await createUser(tenantA, 'receptionist', branchA);
    token.tech = await createUser(tenantA, 'imaging_technician', branchA);
    token.tenantB = await createUser(tenantB, 'clinic_admin');
    serviceId = await createService('Siêu âm thai 2D');
    patientId = await createPatient();
    careEpisodeId = (await privileged.careEpisode.create({ data: { tenantId: tenantA, patientId, kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: new Date(today), dueDate: new Date(dueDate), datingMethod: 'LMP', datingReferenceOn: new Date(Date.parse(dueDate) - 280 * DAY), ...by } })).id;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('mẫu có ô số: chỉ nạp khi có chi nhánh Sản phụ khoa, nạp một lần, ẩn hết cũng không nạp lại', async () => {
    expect(await templates(token.admin)).toEqual([]);
    await privileged.branch.update({ where: { id: branchA }, data: { enabledSpecialties: ['obstetric'] } });
    const both = await Promise.all([templates(token.admin), templates(token.doctor)]);
    expect(both.map((t) => t.length)).toEqual([6, 6]);
    expect(both[0]!.every((t) => t.technicalServiceId === null && t.isActive && !t.isDefault && t.measureKind !== null)).toBe(true);
    expect(await templates(token.tenantB)).toEqual([]);
    await privileged.resultTemplate.updateMany({ where: { tenantId: tenantA }, data: { isActive: false } });
    expect(await templates(token.admin)).toHaveLength(6);
    await privileged.resultTemplate.updateMany({ where: { tenantId: tenantA }, data: { isActive: true } });
  });

  it('mẫu có ô số: gắn dịch vụ, chỉ quản trị sửa được; bác sĩ vẫn giữ mẫu chữ', async () => {
    const t = (await templates(token.admin)).find((x) => x.measureKind === 'FETAL_GROWTH')!;
    const patch = (who: string, body: object, id = t.id, version = t.version) => send('patch', who, `/result-templates/${id}`, { version, ...body });
    for (const who of [token.doctor, token.nurse, token.tech, token.rec]) expect((await patch(who, { name: 'Đổi' })).status).toBe(403);
    expect((await patch(token.tenantB, { name: 'Đổi' })).status).toBe(404);
    expect((await patch(token.admin, { isDefault: true })).status).toBe(400);
    expect(message(await patch(token.admin, { technicalServiceId: await createService('Công thức máu', 'INDICATORS') }))).toMatch(/chẩn đoán hình ảnh/);
    expect(message(await patch(token.admin, { conclusionText: 'Thai là bé trai.' }))).toMatch(/Kết luận có chữ chỉ giới tính thai/);
    const saved = ok<ResultTemplateItem>(await patch(token.admin, { technicalServiceId: serviceId, isDefault: true }));
    expect(saved).toMatchObject({ technicalServiceId: serviceId, technicalServiceName: 'Siêu âm thai 2D', isDefault: true, measureKind: 'FETAL_GROWTH' });
    expect(await templates(token.nurse, `technicalServiceId=${serviceId}`)).toHaveLength(1);

    const create = (who: string, body: object) => send('post', who, '/result-templates', { name: 'Mẫu', conclusionText: 'Bình thường', technicalServiceId: serviceId, ...body });
    expect((await create(token.doctor, { measureKind: 'GYNECOLOGY' })).status).toBe(403);
    expect((await create(token.admin, { technicalServiceId: null })).status).toBe(400);
    expect(ok<ResultTemplateItem>(await create(token.doctor, {})).measureKind).toBeNull();
    // Mẫu chữ của bác sĩ không đổi thành mẫu có ô số được.
    const plain = (await templates(token.doctor)).find((x) => x.measureKind === null)!;
    expect((await patch(token.doctor, { measureKind: 'GYNECOLOGY' }, plain.id, plain.version)).status).toBe(403);
    ok(await patch(token.admin, { isActive: false }, plain.id, plain.version));
  });

  it('nhập, duyệt, đọc lại: máy chủ tự tính cân nặng, tuổi thai, bỏ ô thừa; bản ký không sửa được', async () => {
    const { itemId, encounterId } = await scan();
    expect(first(await get(token.nurse, url(itemId)))).toMatchObject({ measurements: null, isFetal: true, noFetalSexConfirmed: false, ultrasound: { pregnancy: { careEpisodeId, dueDate, fetusCount: 1, isClosed: false }, previous: null, follicleScans: [] } });
    const dirty = growth({ gestationalDays: 3, dueDate: '2020-01-01', cervix: 30 });
    dirty.fetuses[0]!.efwGram = 9_999;
    dirty.fetuses[0]!.crl = 50;
    const draft = first(await save(token.nurse, itemId, { measurements: dirty }));
    const efwGram = estimatedWeightGram(dirty.fetuses[0]!);
    expect(draft.measurements).toMatchObject({ gestationalDays, dueDate, cervix: null, placenta: 'POSTERIOR', fetuses: [{ efwGram, crl: null, hc: 262 }] });
    expect((await approve(token.nurse, itemId)).status).toBe(403);
    expect((await approve(token.tech, itemId)).status).toBe(403);
    first(await save(token.tech, itemId, {}, true));
    const signed = first(await approve(token.doctor, itemId));
    expect(signed).toMatchObject({ status: 'COMPLETED', measurements: { gestationalDays, dueDate, fetuses: [{ efwGram }] } });
    expect((await save(token.doctor, itemId)).status).toBeGreaterThanOrEqual(409);
    await expect(privileged.paraclinicalResult.updateMany({ where: { clinicalOrderItemId: itemId }, data: { measurements: {} } })).rejects.toThrow();
    await expect(privileged.paraclinicalResult.updateMany({ where: { clinicalOrderItemId: itemId }, data: { noFetalSexConfirmedAt: new Date(), noFetalSexConfirmedBy: SYSTEM_TEST_ACTOR } })).rejects.toThrow();

    // Bệnh án in ra có số đo.
    const record = await app.get<ParaclinicalResultsReaderPort>(PARACLINICAL_RESULTS_READER_PORT).listSignedForEncounters(tenantA, [encounterId]);
    expect(record[encounterId]![0]!.descriptionText).toMatch(/chu vi đầu 262 mm/);

    // Lần sau thấy lần trước.
    const next = await scan();
    expect(first(await get(token.nurse, url(next.itemId))).ultrasound?.previous).toMatchObject({ itemId, on: today, measurements: { fetuses: [{ hc: 262 }] } });
  });

  it('thiếu số đo, thiếu kết luận, còn ô chưa điền thì chưa gửi duyệt được; số ngoài khoảng bị từ chối', async () => {
    const { itemId } = await scan();
    expect(message(await save(token.nurse, itemId, { measurements: emptyMeasurements('FETAL_GROWTH') }, true))).toMatch(/chưa nhập số đo nào/);
    expect(message(await save(token.nurse, itemId, { conclusionText: '' }, true))).toMatch(/chưa nhập kết luận/);
    expect(message(await save(token.nurse, itemId, { conclusionText: 'Một thai sống, ngôi [ngôi thai].' }, true))).toMatch(/kết luận còn ô chưa điền/);
    expect(message(await save(token.nurse, itemId, { measurements: null }, true))).toMatch(/chưa nhập mô tả/);
    expect((await save(token.nurse, itemId, { measurements: growth({ afiCm: 999 }) })).status).toBe(400);
    const bad = growth();
    bad.fetuses[0]!.hc = 262.55;
    expect((await save(token.nurse, itemId, { measurements: bad })).status).toBe(400);
  });

  it('chữ chỉ giới tính thai: lưu nháp được, gửi duyệt, duyệt và in thì chặn, kể cả ở ghi chú', async () => {
    const { itemId } = await scan();
    const text = { conclusionText: 'Một thai sống, bé trai.' };
    first(await save(token.nurse, itemId, text));
    expect(message(await save(token.nurse, itemId, text, true))).toBe('Kết luận có chữ chỉ giới tính thai. Xoá chữ này rồi làm lại.');
    expect(message(await approve(token.doctor, itemId, text))).toMatch(/Kết luận/);
    expect((await send('post', token.doctor, url(itemId, '/print'))).status).toBeGreaterThanOrEqual(409);
    const survey = emptyMeasurements('MORPHOLOGY', [{ ...emptyFetus(), survey: [{ part: 'KIDNEYS', status: 'NORMAL', note: 'Thấy bìu' }] }]);
    expect(message(await approve(token.doctor, itemId, { measurements: survey }))).toMatch(/Ghi chú có chữ chỉ giới tính thai/);
    first(await save(token.nurse, itemId));
    ok(await send('post', token.doctor, url(itemId, '/print')));
    // Siêu âm phụ khoa không phải kết quả về thai: "nữ" không bị chặn.
    const gyn = await scan({ episode: null, service: await createService('Siêu âm phụ khoa') });
    first(await approve(token.doctor, gyn.itemId, { conclusionText: 'Bệnh nhân nữ, chưa thấy bất thường.', measurements: { ...emptyMeasurements('GYNECOLOGY'), endometrium: 8 } }));
  });

  it('ảnh: phải có xác nhận của người duyệt; điều dưỡng không đặt được; thêm ảnh thì xác nhận lại', async () => {
    const { itemId } = await scan();
    first(await attach(token.nurse, itemId));
    expect(first(await save(token.nurse, itemId, { noFetalSexConfirmed: true })).noFetalSexConfirmed).toBe(false);
    expect(message(await approve(token.doctor, itemId))).toBe(FETAL_SEX_UNCONFIRMED_MESSAGE);
    expect(message(await send('post', token.doctor, url(itemId, '/print')))).toBe(FETAL_SEX_UNCONFIRMED_MESSAGE);
    expect(first(await save(token.doctor, itemId, { noFetalSexConfirmed: true })).noFetalSexConfirmed).toBe(true);
    ok(await send('post', token.doctor, url(itemId, '/print')));
    expect(first(await attach(token.nurse, itemId)).noFetalSexConfirmed).toBe(false);
    expect(message(await approve(token.doctor, itemId))).toBe(FETAL_SEX_UNCONFIRMED_MESSAGE);
    expect(first(await approve(token.doctor, itemId, { noFetalSexConfirmed: true }))).toMatchObject({ status: 'COMPLETED', noFetalSexConfirmed: true });
    ok(await send('post', token.doctor, url(itemId, '/print')));

    // Đính chính giữ số đo và ảnh, nhưng phải xác nhận lại.
    const amended = first(await send('post', token.nurse, url(itemId, '/amend'), { reason: 'Ghi nhầm kết luận' }));
    expect(amended).toMatchObject({ noFetalSexConfirmed: false, measurements: { fetuses: [{ hc: 262 }] } });
    expect(amended.images).toHaveLength(2);
    expect(message(await approve(token.doctor, itemId))).toBe(FETAL_SEX_UNCONFIRMED_MESSAGE);
    first(await approve(token.doctor, itemId, { noFetalSexConfirmed: true }));
  });

  it('siêu âm của thai kỳ: đã duyệt ở mọi chi nhánh, đang chờ chỉ ở chi nhánh mình; tuổi thai theo ngày dự sinh đang dùng', async () => {
    const patient = await createPatient();
    const episode = (await privileged.careEpisode.create({ data: { tenantId: tenantA, patientId: patient, kind: 'PREGNANCY', title: 'Thai kỳ', openedOn: new Date(today), dueDate: new Date(dueDate), datingMethod: 'LMP', datingReferenceOn: new Date(Date.parse(dueDate) - 280 * DAY), ...by } })).id;
    const atB = await scan({ patient, episode, branchId: branchB });
    first(await approve(token.doctorB, atB.itemId));
    const waitingA = await scan({ patient, episode, status: 'ORDERED' });
    const waitingB = await scan({ patient, episode, branchId: branchB, status: 'ORDERED' });
    // Dịch vụ không phải siêu âm thai và lượt khám ngoài thai kỳ thì không có mặt.
    await scan({ patient, episode, service: await createService('X-quang ngực'), status: 'ORDERED' });
    await scan({ patient, episode: null, status: 'ORDERED' });

    const seen = async (t: string) => ok<PregnancyUltrasoundListResponse>(await list(t, patient, episode)).items;
    expect(await seen(token.doctor)).toMatchObject([
      { itemId: waitingA.itemId, encounterId: waitingA.encounterId, status: 'ORDERED', measurements: null, resultedAt: null },
      { itemId: atB.itemId, status: 'COMPLETED', on: today, gestationalDays, measurements: { kind: 'FETAL_GROWTH' } },
    ]);
    expect((await seen(token.doctorB)).map((i) => i.itemId)).toEqual([waitingB.itemId, atB.itemId]);
    for (const who of [token.admin, token.nurse, token.tech]) expect(await seen(who)).toHaveLength(2);

    await privileged.careEpisode.update({ where: { id: episode }, data: { dueDate: new Date(Date.parse(dueDate) + 7 * DAY) } });
    expect((await seen(token.doctor))[1]).toMatchObject({ gestationalDays: gestationalDays - 7, measurements: { gestationalDays } });

    expect((await list(token.rec, patient, episode)).status).toBe(403);
    expect((await list(token.tenantB, patient, episode)).status).toBe(404);
    expect((await list(token.doctor, patientId, episode)).status).toBe(404);
    // Chi nhánh khác, công ty khác không mở được màn nhập của lượt này.
    for (const who of [token.doctorB, token.tenantB]) expect((await get(who, url(waitingA.itemId))).status).toBe(404);
  });

  it('nang noãn: bắt buộc ngày đầu kinh, lần sau thấy các lần trước của đúng người bệnh', async () => {
    const [patient, service] = [await createPatient(), await createService('Siêu âm nang noãn')];
    const follicle = (over: object = {}) => ({ measurements: { ...emptyMeasurements('FOLLICLE'), cycleStartOn: today, endometrium: 9.5, rightFollicles: [19, 12], ...over }, conclusionText: 'Nang vượt trội bên phải 19 mm.' });
    const { itemId } = await scan({ patient, service, episode: null });
    expect(message(await approve(token.doctor, itemId, follicle({ cycleStartOn: null })))).toMatch(/chưa nhập ngày đầu kinh/);
    expect(first(await approve(token.doctor, itemId, follicle()))).toMatchObject({ isFetal: false, measurements: { fetuses: [], gestationalDays: null } });
    const next = await scan({ patient, service, episode: null });
    expect(first(await get(token.doctor, url(next.itemId))).ultrasound).toMatchObject({ pregnancy: null, previous: null, follicleScans: [{ itemId, measurements: { rightFollicles: [19, 12] } }] });
    const other = await scan({ patient: await createPatient(), service, episode: null });
    expect(first(await get(token.doctor, url(other.itemId))).ultrasound?.follicleScans).toEqual([]);
  });
});
