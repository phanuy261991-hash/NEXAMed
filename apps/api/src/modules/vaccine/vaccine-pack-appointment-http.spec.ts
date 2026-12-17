import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { PrismaClient } from '@prisma/client';
import { addDaysToDateString, getVietnamDateString, vietnamDayStartUtc } from '@nexamed/core';
import type { AppointmentSummary, ListPatientVaccinePacksResponse, RescheduleVaccinePackDosePreview, VaccineAppointmentDosesResponse, VaccinePackDetail } from '@nexamed/shared';
import { AppModule } from '../../app.module';
import { ResponseInterceptor } from '../../common/response.interceptor';
import { DomainExceptionFilter } from '../../common/domain-exception.filter';
import { createE2eHelpers } from '../../testing/e2e-helpers';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { setTenantModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/**
 * HTTP e2e — lịch hẹn Tiêm chủng cả ngày (docs/DECISIONS.md #341 lát lịch hẹn, mockup T1–T7):
 * công tắc "Tự đặt lịch hẹn thật" (TẮT mặc định; bật thì đặt bù), thu tiền gói → mỗi bệnh nhân mỗi ngày MỘT lịch cả ngày gom mọi mũi, "Đổi ngày" mũi ở hồ sơ dời lịch theo,
 * "Dời lịch tiêm" ở màn Lịch hẹn đổi ngày mọi mũi của lịch, thu nhầm / hoàn tiền huỷ lịch còn "Đã đặt", lịch theo gói không sửa/dời qua đường thường,
 * lịch cả ngày đặt tay (chỉ loại Tiêm chủng, không bác sĩ, công ty bật gói), quyền + cô lập chi nhánh / công ty.
 */
describe('HTTP e2e — lịch hẹn Tiêm chủng cả ngày (/api/v1/vaccine-pack-appointments, /api/v1/appointments)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const h = createE2eHelpers({ app: () => app, privileged: () => privileged });
  const { http, authed } = h;
  const PACKS = '/api/v1/vaccine-packs';
  const VAX_APPTS = '/api/v1/vaccine-pack-appointments';
  const APPTS = '/api/v1/appointments';

  let adminToken: string;
  let receptionistToken: string;
  let nurseToken: string;
  let labToken: string;
  let otherBranchToken: string;
  let tenantBToken: string;
  let vaccine: { id: string; drugId: string };
  let templateId: string;

  const today = getVietnamDateString();
  const plusDays = (date: string, days: number): string => addDaysToDateString(date, days)!;

  async function createVaccine(): Promise<{ id: string; drugId: string }> {
    const created = await http().post('/api/v1/vaccines').set(authed(adminToken)).send({ name: `Vắc-xin lịch hẹn ${randomUUID().slice(0, 6)}` });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const doses = [
      { doseNo: 1, isBooster: false, minAge: { value: 2, unit: 'MONTH' }, minInterval: null },
      { doseNo: 2, isBooster: false, minAge: { value: 3, unit: 'MONTH' }, minInterval: { value: 1, unit: 'MONTH' } },
    ];
    const scheduled = await http().put(`/api/v1/vaccines/${created.body.data.id}/doses`).set(authed(adminToken)).send({ version: created.body.data.version, doses });
    expect(scheduled.status, JSON.stringify(scheduled.body)).toBe(200);
    const drug = await http()
      .post('/api/v1/drugs')
      .set(authed(adminToken))
      .send({
        code: `VX-${randomUUID().slice(0, 8)}`,
        name: `Vắc-xin lịch hẹn ${randomUUID().slice(0, 6)}`,
        itemType: 'VACCINE',
        baseUnitCode: 'LIEU',
        manufacturerCode: 'TEST_MANUFACTURER',
        defaultSellPrice: 400_000,
        registrationNumber: 'QLVX-TEST-0003',
        countryOfOrigin: 'Bỉ',
        ingredients: [],
        units: [],
        isBatchManaged: true,
      });
    expect(drug.status, JSON.stringify(drug.body)).toBe(200);
    const linked = await http().post(`/api/v1/vaccines/${created.body.data.id}/products`).set(authed(adminToken)).send({ drugId: drug.body.data.id });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
    return { id: created.body.data.id as string, drugId: drug.body.data.id as string };
  }

  /** Bé ~95 ngày tuổi: mũi 1 dự kiến hôm nay, mũi 2 khoảng một tháng sau. */
  async function makePatient(): Promise<{ id: string; fullName: string }> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const dob = new Date(Date.now() - 95 * 86_400_000).toISOString().slice(0, 10);
    const patient = await privileged.patient.create({
      data: { tenantId: fixture.tenantA.id, patientCode: `BN-LH-${n}`, fullName: `Bé lịch tiêm ${n}`, dob: new Date(dob), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return { id: patient.id, fullName: patient.fullName };
  }

  async function sellAndPay(patientId: string): Promise<VaccinePackDetail> {
    const sold = await http()
      .post(PACKS)
      .set(authed(receptionistToken))
      .send({
        templateId,
        buyer: { kind: 'PATIENT', patientId },
        extraDiscountPercent: 0,
        items: [
          { vaccineId: vaccine.id, doseNo: 1, drugId: vaccine.drugId, manualPlannedDate: null },
          { vaccineId: vaccine.id, doseNo: 2, drugId: vaccine.drugId, manualPlannedDate: null },
        ],
        confirm: true,
      });
    expect(sold.status, JSON.stringify(sold.body)).toBe(200);
    const pack = sold.body.data as VaccinePackDetail;
    const paid = await invoiceAction(pack.invoiceId!, 'pay', { method: 'CASH' });
    expect(paid.status, JSON.stringify(paid.body)).toBe(200);
    return pack;
  }

  async function invoiceAction(invoiceId: string, action: string, body: object) {
    const invoice = (await http().get(`/api/v1/billing/pack-invoices/${invoiceId}`).set(authed(adminToken))).body.data as { version: number };
    return http().post(`/api/v1/billing/pack-invoices/${invoiceId}/${action}`).set(authed(adminToken)).send({ ...body, version: invoice.version });
  }

  async function packsOf(patientId: string) {
    const res = await http().get(`${PACKS}/patient/${patientId}`).set(authed(receptionistToken));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return (res.body.data as ListPatientVaccinePacksResponse).items;
  }

  async function dayAppointments(date: string, token = receptionistToken): Promise<AppointmentSummary[]> {
    const res = await http().get(APPTS).query({ date, limit: 100 }).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data.items as AppointmentSummary[];
  }

  async function dosesOn(date: string, token = receptionistToken): Promise<VaccineAppointmentDosesResponse> {
    const res = await http().get(VAX_APPTS).query({ date }).set(authed(token));
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as VaccineAppointmentDosesResponse;
  }

  const setAuto = (on: boolean) => http().patch('/api/v1/clinic-settings').set(authed(adminToken)).send({ vaccineAutoAppointment: on });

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

    fixture = await createTwoTenantFixture(privileged, 'Lich hen tiem chung e2e');
    await seedPermissionCatalog(privileged);
    for (const t of [fixture.tenantA, fixture.tenantB]) {
      await seedDefaultRolesForTenant(privileged, t.id, SYSTEM_TEST_ACTOR);
      await privileged.$transaction((tx) => setTenantModulePacks(tx, t.id, SYSTEM_TEST_ACTOR, ['vaccination']));
    }
    const branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    const branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: `ZLH${Date.now() % 100000}`, name: 'Chi nhánh khác (lịch tiêm)', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;

    const login = async (tenantId: string, role: string, label: string, branches: string[]) => h.login(tenantId, (await h.createUser(tenantId, { name: role }, label, branches)).username);
    adminToken = await login(fixture.tenantA.id, 'clinic_admin', 'lh-admin', [branchA]);
    receptionistToken = await login(fixture.tenantA.id, 'receptionist', 'lh-recep', [branchA]);
    nurseToken = await login(fixture.tenantA.id, 'nurse', 'lh-nurse', [branchA]);
    labToken = await login(fixture.tenantA.id, 'lab_technician', 'lh-lab', [branchA]);
    otherBranchToken = await login(fixture.tenantA.id, 'clinic_admin', 'lh-admin-b2', [branchA2]);
    tenantBToken = await login(fixture.tenantB.id, 'clinic_admin', 'lh-admin-tb', []);

    vaccine = await createVaccine();
    const template = await http()
      .post('/api/v1/vaccine-pack-templates')
      .set(authed(adminToken))
      .send({
        name: `Gói lịch hẹn ${randomUUID().slice(0, 6)}`,
        fromAge: { value: 0, unit: 'MONTH' },
        toAge: { value: 11, unit: 'MONTH' },
        pricingMode: 'SUM_MINUS_DISCOUNT',
        discountPercent: 10,
        fixedPrice: null,
        maxExtraDiscountPercent: 0,
        validityMonths: 12,
        isActive: true,
        items: [
          { vaccineId: vaccine.id, doseNo: 1, defaultDrugId: vaccine.drugId },
          { vaccineId: vaccine.id, doseNo: 2, defaultDrugId: vaccine.drugId },
        ],
      });
    expect(template.status, JSON.stringify(template.body)).toBe(200);
    templateId = template.body.data.id as string;
  }, 180_000);

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  let backfilledPatient: { id: string; fullName: string };

  it('công tắc TẮT (mặc định): thu tiền gói KHÔNG đặt lịch hẹn', async () => {
    const settings = await http().get('/api/v1/clinic-settings').set(authed(adminToken));
    expect(settings.body.data.vaccineAutoAppointment).toBe(false);
    backfilledPatient = await makePatient();
    await sellAndPay(backfilledPatient.id);
    const [pack] = await packsOf(backfilledPatient.id);
    expect(pack!.items.map((i) => i.appointmentScheduled)).toEqual([false, false]);
    expect((await dayAppointments(today)).some((a) => a.fullName === backfilledPatient.fullName)).toBe(false);
  });

  it('bật công tắc → đặt bù cho gói đã thu; thu gói mới cùng bệnh nhân → mũi cùng ngày gom vào MỘT lịch cả ngày', async () => {
    expect((await setAuto(true)).status).toBe(200);
    const [pack] = await packsOf(backfilledPatient.id);
    expect(pack!.items.map((i) => i.appointmentScheduled)).toEqual([true, true]);

    const mine = (await dayAppointments(today)).filter((a) => a.fullName === backfilledPatient.fullName);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({ isAllDay: true, doctorId: null, source: 'vaccine_pack', appointmentTypeCode: 'TIEM_CHUNG', durationMinutes: 1440, status: 'SCHEDULED', patientId: backfilledPatient.id });
    expect(new Date(mine[0]!.scheduledAt).getTime()).toBe(vietnamDayStartUtc(today).getTime());
    const dose2Date = pack!.items.find((i) => i.doseNo === 2)!.plannedDate!;
    expect((await dayAppointments(dose2Date)).filter((a) => a.fullName === backfilledPatient.fullName)).toHaveLength(1);

    await sellAndPay(backfilledPatient.id);
    expect((await dayAppointments(today)).filter((a) => a.fullName === backfilledPatient.fullName)).toHaveLength(1);
    const entry = (await dosesOn(today)).items.find((e) => e.appointmentId === mine[0]!.id)!;
    expect(entry.patientId).toBe(backfilledPatient.id);
    expect(entry.doses).toHaveLength(2);
    expect(entry.doses.every((d) => d.doseNo === 1 && d.doseCount === 2)).toBe(true);

    const audit = await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, entityId: mine[0]!.id, action: 'appointment.created' } });
    expect(audit).toBe(1);
  });

  it('"Đổi ngày" mũi ở hồ sơ → lịch cũ "Đã dời", mũi sang lịch của ngày mới', async () => {
    const patient = await makePatient();
    await sellAndPay(patient.id);
    const [pack] = await packsOf(patient.id);
    const dose2 = pack!.items.find((i) => i.doseNo === 2)!;
    const oldAppt = (await dayAppointments(dose2.plannedDate!)).find((a) => a.fullName === patient.fullName)!;
    const newDate = plusDays(dose2.plannedDate!, 3);

    const res = await http().post(`${PACKS}/${pack!.id}/items/${dose2.id}/reschedule`).set(authed(receptionistToken)).send({ plannedDate: newDate, reason: 'Gia đình bận', version: pack!.version });
    expect(res.status, JSON.stringify(res.body)).toBe(200);

    expect((await privileged.appointment.findUniqueOrThrow({ where: { id: oldAppt.id } })).status).toBe('RESCHEDULED');
    const moved = (await dayAppointments(newDate)).find((a) => a.fullName === patient.fullName)!;
    expect(moved).toMatchObject({ isAllDay: true, status: 'SCHEDULED' });
    expect((await privileged.vaccinePackItem.findUniqueOrThrow({ where: { id: dose2.id } })).appointmentId).toBe(moved.id);
  });

  it('"Dời lịch tiêm" ở màn Lịch hẹn: xem trước, bắt buộc lý do, khoá lạc quan, quyền bán gói; đường dời/sửa thường bị chặn', async () => {
    const patient = await makePatient();
    await sellAndPay(patient.id);
    const appt = (await dayAppointments(today)).find((a) => a.fullName === patient.fullName)!;
    const [pack] = await packsOf(patient.id);
    const dose1 = pack!.items.find((i) => i.doseNo === 1)!;
    const newDate = plusDays(today, 2);

    const preview = await http().get(`${VAX_APPTS}/${appt.id}/reschedule-preview`).query({ plannedDate: newDate }).set(authed(receptionistToken));
    expect(preview.status, JSON.stringify(preview.body)).toBe(200);
    const p = preview.body.data as RescheduleVaccinePackDosePreview;
    expect(p.blockedReason).toBeNull();
    expect(p.changes.find((c) => c.itemId === dose1.id)).toMatchObject({ from: today, to: newDate });

    const post = (body: object, token = receptionistToken) => http().post(`${VAX_APPTS}/${appt.id}/reschedule`).set(authed(token)).send(body);
    expect((await post({ plannedDate: newDate, reason: '', version: appt.version })).status).toBe(400);
    expect((await post({ plannedDate: newDate, reason: 'Bé sốt', version: appt.version + 5 })).status).toBe(409);
    expect((await post({ plannedDate: newDate, reason: 'Bé sốt', version: appt.version }, nurseToken)).status).toBe(403);
    // Ngày sớm hơn luật (trước hôm nay) → chặn.
    expect((await post({ plannedDate: plusDays(today, -1), reason: 'Bé sốt', version: appt.version })).status).toBe(400);

    const done = await post({ plannedDate: newDate, reason: 'Bé sốt', version: appt.version });
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    const newId = done.body.data.appointmentId as string;
    expect((await privileged.appointment.findUniqueOrThrow({ where: { id: appt.id } })).status).toBe('RESCHEDULED');
    const moved = (await dayAppointments(newDate)).find((a) => a.id === newId)!;
    expect(moved).toMatchObject({ isAllDay: true, status: 'SCHEDULED', source: 'vaccine_pack' });
    expect((await packsOf(patient.id))[0]!.items.find((i) => i.id === dose1.id)!.plannedDate).toBe(newDate);
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, entityId: pack!.id, action: 'vaccine_pack.dose_rescheduled' } })).toBe(1);

    const normal = await http().post(`${APPTS}/${newId}/reschedule`).set(authed(receptionistToken)).send({ scheduledAt: vietnamDayStartUtc(plusDays(today, 4)).toISOString(), version: moved.version });
    expect(normal.status).toBe(409);
    expect(normal.body.error.code).toBe('APPOINTMENT_MANAGED_BY_VACCINE_PACK');
    const edit = await http().patch(`${APPTS}/${newId}`).set(authed(receptionistToken)).send({ doctorId: randomUUID(), scheduledAt: new Date().toISOString(), durationMinutes: 15, version: moved.version });
    expect(edit.status).toBe(409);
    expect(edit.body.error.code).toBe('APPOINTMENT_ALL_DAY_NOT_EDITABLE');
  });

  it('thu nhầm → huỷ lịch còn "Đã đặt"; hoàn tiền gói → huỷ lịch, mũi gỡ khỏi lịch', async () => {
    const reverted = await makePatient();
    const p1 = await sellAndPay(reverted.id);
    const a1 = (await dayAppointments(today)).find((a) => a.fullName === reverted.fullName)!;
    const revert = await invoiceAction(p1.invoiceId!, 'revert-payment', { reason: 'Bấm nhầm' });
    expect(revert.status, JSON.stringify(revert.body)).toBe(200);
    const r1 = await privileged.appointment.findUniqueOrThrow({ where: { id: a1.id } });
    expect(r1.status).toBe('CANCELLED');
    expect(r1.cancelReason).toContain('thu nhầm');
    expect(await privileged.vaccinePackItem.count({ where: { packId: p1.id, appointmentId: { not: null } } })).toBe(0);

    const refunded = await makePatient();
    const p2 = await sellAndPay(refunded.id);
    const a2 = (await dayAppointments(today)).find((a) => a.fullName === refunded.fullName)!;
    const refund = await invoiceAction(p2.invoiceId!, 'refund', { reason: 'Khách đổi ý' });
    expect(refund.status, JSON.stringify(refund.body)).toBe(200);
    expect((await privileged.appointment.findUniqueOrThrow({ where: { id: a2.id } })).status).toBe('CANCELLED');
  });

  it('tắt công tắc giữ lịch đã đặt; thu gói mới khi đang TẮT thì không đặt', async () => {
    const before = (await dayAppointments(today)).filter((a) => a.isAllDay && a.status === 'SCHEDULED').length;
    expect((await setAuto(false)).status).toBe(200);
    expect((await dayAppointments(today)).filter((a) => a.isAllDay && a.status === 'SCHEDULED').length).toBe(before);
    const patient = await makePatient();
    await sellAndPay(patient.id);
    expect((await dayAppointments(today)).some((a) => a.fullName === patient.fullName)).toBe(false);
    expect((await setAuto(true)).status).toBe(200);
  });

  it('lịch Tiêm chủng cả ngày đặt tay: chỉ loại Tiêm chủng, không bác sĩ, lưu 0h giờ VN; dời sang ngày khác vẫn cả ngày; lịch thường thiếu bác sĩ → 422', async () => {
    const base = { fullName: 'Khách tiêm lẻ', phone: '0911222333', source: 'phone', scheduledAt: new Date(vietnamDayStartUtc(plusDays(today, 1)).getTime() + 9 * 3_600_000).toISOString() };
    const created = await http().post(APPTS).set(authed(receptionistToken)).send({ ...base, isAllDay: true, appointmentTypeCode: 'TIEM_CHUNG', reason: 'Thuỷ đậu' });
    expect(created.status, JSON.stringify(created.body)).toBe(200);
    const appt = created.body.data as AppointmentSummary;
    expect(appt).toMatchObject({ isAllDay: true, doctorId: null, durationMinutes: 1440, source: 'phone' });
    expect(new Date(appt.scheduledAt).getTime()).toBe(vietnamDayStartUtc(plusDays(today, 1)).getTime());

    const wrongType = await http().post(APPTS).set(authed(receptionistToken)).send({ ...base, isAllDay: true });
    expect(wrongType.status).toBe(422);
    expect(wrongType.body.error.code).toBe('APPOINTMENT_ALL_DAY_INVALID');
    const noDoctor = await http().post(APPTS).set(authed(receptionistToken)).send(base);
    expect(noDoctor.status).toBe(422);
    expect(noDoctor.body.error.code).toBe('APPOINTMENT_DOCTOR_REQUIRED');
    // Nguồn `vaccine_pack` chỉ hệ thống ghi.
    expect((await http().post(APPTS).set(authed(receptionistToken)).send({ ...base, isAllDay: true, appointmentTypeCode: 'TIEM_CHUNG', source: 'vaccine_pack' })).status).toBe(400);

    const moved = await http().post(`${APPTS}/${appt.id}/reschedule`).set(authed(receptionistToken)).send({ scheduledAt: vietnamDayStartUtc(plusDays(today, 2)).toISOString(), version: appt.version });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect(moved.body.data).toMatchObject({ isAllDay: true, doctorId: null, rescheduledFromId: appt.id });
    expect(new Date(moved.body.data.scheduledAt).getTime()).toBe(vietnamDayStartUtc(plusDays(today, 2)).getTime());
  });

  it('quyền + cô lập: kỹ thuật viên XN không xem mũi của lịch (403); chi nhánh khác / công ty khác không thấy và không dời được (404)', async () => {
    expect((await http().get(VAX_APPTS).query({ date: today }).set(authed(labToken))).status).toBe(403);
    const appt = (await dayAppointments(today)).find((a) => a.source === 'vaccine_pack' && a.status === 'SCHEDULED')!;
    expect(appt).toBeDefined();
    expect((await dosesOn(today, otherBranchToken)).items).toEqual([]);
    expect((await dayAppointments(today, otherBranchToken)).some((a) => a.id === appt.id)).toBe(false);
    expect((await dosesOn(today, tenantBToken)).items).toEqual([]);
    for (const token of [otherBranchToken, tenantBToken]) {
      const res = await http().post(`${VAX_APPTS}/${appt.id}/reschedule`).set(authed(token)).send({ plannedDate: plusDays(today, 1), reason: 'Thử', version: appt.version });
      expect(res.status).toBe(404);
      expect((await http().get(`${VAX_APPTS}/${appt.id}/reschedule-preview`).query({ plannedDate: plusDays(today, 1) }).set(authed(token))).status).toBe(404);
    }
    // Công ty chưa bật gói Tiêm chủng: không đặt được lịch cả ngày, route mũi tiêm bị chặn.
    await privileged.$transaction((tx) => setTenantModulePacks(tx, fixture.tenantB.id, SYSTEM_TEST_ACTOR, []));
    const off = await http()
      .post(APPTS)
      .set(authed(tenantBToken))
      .send({ fullName: 'Khách B', phone: '0911000111', source: 'phone', isAllDay: true, appointmentTypeCode: 'TIEM_CHUNG', scheduledAt: new Date().toISOString() });
    expect(off.status).toBe(422);
    expect((await http().get(VAX_APPTS).query({ date: today }).set(authed(tenantBToken))).status).toBe(409);
  });
});
