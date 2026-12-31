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
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';
import { seedIcd10Catalog } from '../../infrastructure/persistence/seed-icd10';

/**
 * HTTP e2e — Kê đơn (Sprint 4, S4-01/02/04): `PUT .../prescription-items`, `POST .../prescription/
 * sign|print|amend`. Xem `docs/product/future-modules-reference.md` §2.2.1 cho những gì CỐ Ý không
 * làm (kho, hoá đơn thuốc — ngoài phạm vi v1).
 */
describe('HTTP e2e — Kê đơn (/api/v1/encounters/:id/prescription*)', () => {
  let app: INestApplication;
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  const password = 'Test@12345';

  let receptionistToken: string;
  let clinicAdminToken: string;
  let doctorAToken: string;
  let doctorAUserId: string;
  let doctorBToken: string;
  let tenantBDoctorToken: string;

  async function createUserWithRole(tenantId: string, roleName: string) {
    const username = `e2e-rx-${roleName}-${randomUUID()}`;
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    const user = await privileged.userAccount.create({
      data: { tenantId, username, passwordHash, fullName: `User ${roleName}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const role = await privileged.role.findFirstOrThrow({ where: { tenantId, name: roleName } });
    await privileged.userRole.create({
      data: { tenantId, userId: user.id, roleId: role.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    const login = await request(app.getHttpServer()).post('/api/v1/auth/login').send({ tenantId, username, password });
    return { userId: user.id as string, token: login.body.data.accessToken as string };
  }

  function authed(token: string) {
    return { Authorization: `Bearer ${token}` };
  }

  function randomNationalId(): string {
    return '079' + Math.floor(100000000 + Math.random() * 899999999).toString();
  }

  async function createDrug(tenantId: string, name: string, activeIngredient: string) {
    const drug = await privileged.drug.create({
      data: {
        tenantId,
        code: `DRG-${randomUUID().slice(0, 8)}`,
        name,
        activeIngredient,
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });
    return drug.id as string;
  }

  /**
   * Kho Thuốc GĐ5 — `pharmacyStockTrackingEnabled` mặc định BẬT (giữ nguyên pilot), nên
   * `savePrescriptionItems()`/`signPrescription()` giờ LUÔN tính cảnh báo `stock_insufficient` dựa
   * trên tồn thật. Test PRE-02/PRE-03 ở file này không quan tâm tồn kho — seed đủ tồn (999) để
   * không lẫn thêm cảnh báo ngoài ý muốn, giữ đúng số lượng `warnings` các test đó đang kiểm.
   */
  async function seedSufficientStock(tenantId: string, drugId: string, quantity = 999) {
    const defaultBranch = await privileged.branch.findFirstOrThrow({ where: { tenantId, isDefault: true } });
    const warehouse = await privileged.warehouse.create({
      data: { tenantId, branchId: defaultBranch.id, code: `KHO-${randomUUID().slice(0, 8)}`, name: 'Kho test', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    await privileged.stockBalance.create({
      data: { tenantId, drugId, warehouseId: warehouse.id, quantityOnHand: quantity, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
  }

  /**
   * Thu ngân cơ bản (Sprint 5/6) — "Bắt đầu khám" nay bị chặn (409 ENCOUNTER_PAYMENT_REQUIRED) khi
   * còn phiếu thu UNPAID (mọi check-in ở đây có dịch vụ có giá `examTypePrice`, luôn tự sinh phiếu
   * thu). File này không kiểm billing — thu tiền ngay sau check-in để không chặn test kê đơn.
   * Version=1 vì phiếu thu vừa tạo trong cùng transaction check-in, chưa từng sửa.
   */
  async function payInvoice(encounterId: string) {
    await request(app.getHttpServer())
      .post(`/api/v1/billing/invoices/${encounterId}/pay`)
      .set(authed(receptionistToken))
      .send({ method: 'CASH', version: 1 });
  }

  async function createAllergen(tenantId: string, name: string) {
    const group = await privileged.allergenGroup.create({ data: { tenantId, code: `AGRP-${randomUUID().slice(0, 8)}`, name: `Nhóm ${name}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    const allergen = await privileged.allergen.create({ data: { tenantId, allergenGroupId: group.id, code: `ALG-${randomUUID().slice(0, 8)}`, name, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } });
    // Gán trực tiếp cho bệnh nhân qua PATCH /patients/:id ở nơi gọi — hàm này chỉ tạo mục danh mục.
    return allergen.id as string;
  }

  /** Tạo appointment + patient (hoặc dùng `existingPatientId` — "Sao chép đơn lần trước", docs/
   * DECISIONS.md #196, cần 2 lượt khám CÙNG bệnh nhân) + check-in + "Bắt đầu khám" + 1 chẩn đoán
   * chính — sẵn sàng để kê đơn. */
  async function prepareEncounterInConsultation(hour: number, doctorId = doctorAUserId, existingPatientId?: string) {
    const appointmentRes = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set(authed(receptionistToken))
      .send({ doctorId, fullName: 'Khách e2e kê đơn', phone: '0911222444', scheduledAt: new Date(Date.UTC(2026, 7, 28, hour, 0, 0)).toISOString(), source: 'phone' as const });
    const appointment = appointmentRes.body.data as { id: string; version: number };

    let patientId = existingPatientId;
    if (!patientId) {
      const patientRes = await request(app.getHttpServer())
        .post('/api/v1/patients')
        .set(authed(receptionistToken))
        .send({ address: { street: '12 Trần Thái Tông' }, fullName: 'Bệnh nhân e2e kê đơn', dob: '1990-01-01', gender: 'female', phone: '0933555666', nationalId: randomNationalId() });
      patientId = (patientRes.body.data as { id: string }).id;
    }

    const checkInRes = await request(app.getHttpServer())
      .post('/api/v1/reception/check-in')
      .set(authed(receptionistToken))
      .send({
        appointmentId: appointment.id,
        patientId,
        version: appointment.version,
        doctorId,
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
        receptionTypeCode: 'RT_NEW',
        examFormCode: 'EF_NORMAL',
      });
    const encounterId = checkInRes.body.data.id as string;
    await payInvoice(encounterId);

    await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorAToken)).send({ version: 1 });

    await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/diagnoses`)
      .set(authed(doctorAToken))
      .send({ diagnoses: [{ icd10Code: 'A00', type: 'PRIMARY' as const }] });

    return { encounterId, patientId };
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

    fixture = await createTwoTenantFixture(privileged, 'Prescription e2e');
    await seedPermissionCatalog(privileged);
    await seedIcd10Catalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);

    receptionistToken = (await createUserWithRole(fixture.tenantA.id, 'receptionist')).token;
    clinicAdminToken = (await createUserWithRole(fixture.tenantA.id, 'clinic_admin')).token;
    const doctorA = await createUserWithRole(fixture.tenantA.id, 'doctor');
    doctorAToken = doctorA.token;
    doctorAUserId = doctorA.userId;
    doctorBToken = (await createUserWithRole(fixture.tenantA.id, 'doctor')).token;
    tenantBDoctorToken = (await createUserWithRole(fixture.tenantB.id, 'doctor')).token;
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await app.close();
  });

  it('không có access token → 401', async () => {
    const res = await request(app.getHttpServer()).put('/api/v1/encounters/00000000-0000-0000-0000-000000000000/prescription-items').send({ items: [] });
    expect(res.status).toBe(401);
  });

  it('chưa có chẩn đoán chính → 422 PRESCRIPTION_REQUIRES_DIAGNOSIS', async () => {
    // Không dùng prepareEncounterInConsultation() (đã tự thêm chẩn đoán) — tạo tay để bỏ bước đó.
    const appointmentRes = await request(app.getHttpServer())
      .post('/api/v1/appointments')
      .set(authed(receptionistToken))
      .send({ doctorId: doctorAUserId, fullName: 'Không chẩn đoán', phone: '0911222555', scheduledAt: new Date(Date.UTC(2026, 7, 28, 6, 0, 0)).toISOString(), source: 'phone' as const });
    const appointment = appointmentRes.body.data as { id: string; version: number };
    const patientRes = await request(app.getHttpServer())
      .post('/api/v1/patients')
      .set(authed(receptionistToken))
      .send({ address: { street: '12 Trần Thái Tông' }, fullName: 'BN không chẩn đoán', dob: '1990-01-01', gender: 'female', phone: '0933555777', nationalId: randomNationalId() });
    const patient = patientRes.body.data as { id: string };
    const checkInRes = await request(app.getHttpServer())
      .post('/api/v1/reception/check-in')
      .set(authed(receptionistToken))
      .send({
        appointmentId: appointment.id,
        patientId: patient.id,
        version: appointment.version,
        doctorId: doctorAUserId,
        services: [{ examTypeCode: 'KT', examTypeName: 'Khám thường', examTypePrice: 150_000, quantity: 1 }],
        receptionTypeCode: 'RT_NEW',
        examFormCode: 'EF_NORMAL',
      });
    const encounterId = checkInRes.body.data.id as string;
    await payInvoice(encounterId);
    await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/start`).set(authed(doctorAToken)).send({ version: 1 });

    const drugId = await createDrug(fixture.tenantA.id, 'Thuốc A', 'Hoạt chất A');
    const res = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId, doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('PRESCRIPTION_REQUIRES_DIAGNOSIS');
  });

  it('"Bỏ qua cảnh báo này cho đơn hiện tại" (#228): bỏ qua có lý do + dấu vết, nhớ qua lần đọc lại, bật lại được, khoá version/ký/quyền, ghi nhật ký', async () => {
    const { encounterId } = await prepareEncounterInConsultation(17);
    const drugA = await createDrug(fixture.tenantA.id, 'Paracetamol 500mg (ack)', 'Paracetamol');
    const drugB = await createDrug(fixture.tenantA.id, 'Efferalgan (ack)', 'paracetamol');
    await seedSufficientStock(fixture.tenantA.id, drugA);
    await seedSufficientStock(fixture.tenantA.id, drugB);
    const items = [
      { drugId: drugA, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
      { drugId: drugB, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
    ];
    const saved = await request(app.getHttpServer()).put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorAToken)).send({ items });
    expect(saved.status).toBe(200);
    const warning = saved.body.data.warnings.find((w: { kind: string }) => w.kind === 'duplicate_active_ingredient');
    expect(warning.key).toBe('duplicate_active_ingredient:paracetamol');
    expect(warning.acknowledged).toBeNull();
    const ack = (body: Record<string, unknown>, token = doctorAToken) =>
      request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/warnings/acknowledge`).set(authed(token)).send(body);

    // Lễ tân không có quyền sửa đơn → 403; khoá lạ/không phải trùng hoạt chất → 422; version cũ → 409.
    expect((await ack({ key: warning.key, acknowledged: true, version: saved.body.data.version }, receptionistToken)).status).toBe(403);
    const notAck = await ack({ key: 'allergy:khong-ton-tai', acknowledged: true, version: saved.body.data.version });
    expect(notAck.status).toBe(422);
    expect(notAck.body.error.code).toBe('PRESCRIPTION_WARNING_NOT_ACKNOWLEDGEABLE');
    const stale = await ack({ key: warning.key, acknowledged: true, version: saved.body.data.version + 5 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONCURRENT_MODIFICATION');

    // Bỏ qua kèm lý do → có dấu vết (ai, lúc nào, lý do), version tăng.
    const done = await ack({ key: warning.key, acknowledged: true, reason: '  Cố ý tăng liều  ', version: saved.body.data.version });
    expect(done.status).toBe(200);
    const doneWarning = done.body.data.warnings.find((w: { key: string }) => w.key === warning.key);
    expect(doneWarning.acknowledged).toMatchObject({ reason: 'Cố ý tăng liều' });
    expect(typeof doneWarning.acknowledged.byName).toBe('string');
    expect(done.body.data.version).toBe(saved.body.data.version + 1);

    // Nhớ qua lần đọc lại (màn khám tải lại GET .../consultation).
    const reread = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorAToken));
    const rereadWarning = reread.body.data.prescription.warnings.find((w: { key: string }) => w.key === warning.key);
    expect(rereadWarning.acknowledged).not.toBeNull();

    // Nhật ký hoạt động.
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'prescription.warning_acknowledged', entityId: encounterId } })).toBe(1);

    // Lưu lại dòng thuốc (đơn vẫn nháp) KHÔNG làm mất việc đã bỏ qua; bật lại → cảnh báo hiện lại.
    const resaved = await request(app.getHttpServer()).put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorAToken)).send({ items });
    expect(resaved.body.data.warnings.find((w: { key: string }) => w.key === warning.key).acknowledged).not.toBeNull();
    const restored = await ack({ key: warning.key, acknowledged: false, version: resaved.body.data.version });
    expect(restored.status).toBe(200);
    expect(restored.body.data.warnings.find((w: { key: string }) => w.key === warning.key).acknowledged).toBeNull();
    expect(await privileged.auditLog.count({ where: { tenantId: fixture.tenantA.id, action: 'prescription.warning_restored', entityId: encounterId } })).toBe(1);

    // Ký đơn rồi thì KHÔNG đổi được nữa (409 PRESCRIPTION_ALREADY_SIGNED); dấu vết lúc ký giữ nguyên.
    const again = await ack({ key: warning.key, acknowledged: true, version: restored.body.data.version });
    expect(again.status).toBe(200);
    const signed = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: again.body.data.version });
    expect(signed.status).toBe(200);
    const afterSign = await ack({ key: warning.key, acknowledged: false, version: signed.body.data.version });
    expect(afterSign.status).toBe(409);
    expect(afterSign.body.error.code).toBe('PRESCRIPTION_ALREADY_SIGNED');
    expect(signed.body.data.warnings.find((w: { key: string }) => w.key === warning.key).acknowledged).not.toBeNull();
  });

  it('PRE-02 theo hoạt chất CÓ CẤU TRÚC (drug_ingredient): activeIngredient text khác nhau vẫn báo trùng theo tên chuẩn; thuốc phối hợp A+B trùng thuốc đơn B → báo B', async () => {
    const { encounterId } = await prepareEncounterInConsultation(16);
    const tag = randomUUID().slice(0, 6);
    const catalogs = await Promise.all(
      [`AMOX-${tag}`, `CLAV-${tag}`].map((code, i) =>
        privileged.referenceCatalog.create({ data: { tenantId: fixture.tenantA.id, category: 'ACTIVE_INGREDIENT', code, name: i === 0 ? `Amoxicillin ${tag}` : `Acid clavulanic ${tag}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } }),
      ),
    );
    try {
      // activeIngredient text KHÁC HẲN nhau — chỉ cấu trúc mới cho thấy chúng trùng.
      const augmentin = await createDrug(fixture.tenantA.id, 'Augmentin', 'Amox/Clav');
      const amoxil = await createDrug(fixture.tenantA.id, 'Amoxil', 'Aminopenicillin');
      for (const [drugId, codes] of [[augmentin, [catalogs[0]!.code, catalogs[1]!.code]], [amoxil, [catalogs[0]!.code]]] as const) {
        for (const code of codes) {
          await privileged.drugIngredient.create({
            data: { tenantId: fixture.tenantA.id, drugId, activeIngredientCode: code, strengthValue: 500_000, strengthUnitCode: 'MG', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
          });
        }
      }
      await seedSufficientStock(fixture.tenantA.id, augmentin);
      await seedSufficientStock(fixture.tenantA.id, amoxil);

      const res = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({
          items: [
            { drugId: augmentin, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
            { drugId: amoxil, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
          ],
        });
      expect(res.status).toBe(200);
      const dup = res.body.data.warnings.filter((w: { kind: string }) => w.kind === 'duplicate_active_ingredient');
      expect(dup).toHaveLength(1);
      expect(dup[0].label).toBe(`Amoxicillin ${tag}`);
      expect(dup[0].drugNames).toEqual(['Augmentin', 'Amoxil']);
    } finally {
      await privileged.drugIngredient.deleteMany({ where: { tenantId: fixture.tenantA.id } });
      await privileged.referenceCatalog.deleteMany({ where: { id: { in: catalogs.map((c) => c.id) } } });
    }
  });

  it('kê 2 thuốc trùng hoạt chất → warnings PRE-02, ký khi trống → 422 PRESCRIPTION_EMPTY, ký thành công → bất biến, sửa lại bị chặn', async () => {
    const { encounterId } = await prepareEncounterInConsultation(7);
    const drugA = await createDrug(fixture.tenantA.id, 'Paracetamol 500mg', 'Paracetamol');
    const drugB = await createDrug(fixture.tenantA.id, 'Efferalgan', 'paracetamol');
    await seedSufficientStock(fixture.tenantA.id, drugA);
    await seedSufficientStock(fixture.tenantA.id, drugB);

    // Tạo đơn nháp RỖNG (items: []) rồi ký ngay → 422 PRESCRIPTION_EMPTY (khác trường hợp chưa
    // từng PUT prescription-items lần nào — lúc đó chưa có đơn nào để ký, trả 404).
    await request(app.getHttpServer()).put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorAToken)).send({ items: [] });
    const emptySign = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    expect(emptySign.status).toBe(422);
    expect(emptySign.body.error.code).toBe('PRESCRIPTION_EMPTY');

    const saveRes = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({
        items: [
          { drugId: drugA, doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
          { drugId: drugB, doseMorning: 9, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
        ],
      });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data.items).toHaveLength(2);
    expect(saveRes.body.data.warnings).toHaveLength(1);
    expect(saveRes.body.data.warnings[0].kind).toBe('duplicate_active_ingredient');
    expect(saveRes.body.data.signedAt).toBeNull();

    const signRes = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    expect(signRes.status).toBe(200);
    expect(signRes.body.data.signedAt).not.toBeNull();
    expect(signRes.body.data.signedBy).toBe(doctorAUserId);
    expect(signRes.body.data.version).toBe(2);
    // "Mã đơn thuốc thật" (#169) — sinh lúc ký, đúng khuôn mặc định DT[yy][mm][6 chữ số].
    expect(signRes.body.data.prescriptionNo).toMatch(/^DT\d{10}$/);

    // Sửa lại đơn đã ký → 409 PRESCRIPTION_ALREADY_SIGNED.
    const editAfterSign = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId: drugA, doseMorning: 20, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
    expect(editAfterSign.status).toBe(409);
    expect(editAfterSign.body.error.code).toBe('PRESCRIPTION_ALREADY_SIGNED');
  });

  it('gán dị nguyên cho bệnh nhân, kê thuốc trùng tên → warning PRE-03', async () => {
    const { encounterId, patientId } = await prepareEncounterInConsultation(8);
    const allergenId = await createAllergen(fixture.tenantA.id, 'Amoxicillin');

    const patientRes = await request(app.getHttpServer()).get(`/api/v1/patients/${patientId}`).set(authed(doctorAToken));
    const patientVersion = patientRes.body.data.version as number;
    const assignRes = await request(app.getHttpServer())
      .patch(`/api/v1/patients/${patientId}`)
      .set(authed(doctorAToken))
      .send({ allergenIds: [allergenId], version: patientVersion });
    expect(assignRes.status).toBe(200);
    expect(assignRes.body.data.allergens).toHaveLength(1);
    expect(assignRes.body.data.allergens[0].name).toBe('Amoxicillin');

    const drugId = await createDrug(fixture.tenantA.id, 'Amoxicillin 500mg', 'Amoxicillin');
    await seedSufficientStock(fixture.tenantA.id, drugId);
    const saveRes = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId, doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });

    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data.warnings).toHaveLength(1);
    expect(saveRes.body.data.warnings[0].kind).toBe('allergy');
    expect(saveRes.body.data.warnings[0].label).toBe('Amoxicillin');

    // GET .../consultation cũng phải thấy đủ prescription + allergens của bệnh nhân.
    const consultationRes = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorAToken));
    expect(consultationRes.body.data.patient.allergens).toHaveLength(1);
    expect(consultationRes.body.data.prescription.items).toHaveLength(1);
    expect(consultationRes.body.data.prescription.warnings).toHaveLength(1);
  });

  it('PRE-03 theo hoạt chất CÓ CẤU TRÚC: tên thương mại và ô chữ hoạt chất đều khác dị nguyên vẫn báo dị ứng', async () => {
    const { encounterId, patientId } = await prepareEncounterInConsultation(9);
    const tag = randomUUID().slice(0, 6);
    const allergenName = `Amoxicillin ${tag}`;
    const allergenId = await createAllergen(fixture.tenantA.id, allergenName);
    const catalog = await privileged.referenceCatalog.create({
      data: { tenantId: fixture.tenantA.id, category: 'ACTIVE_INGREDIENT', code: `AMOX-${tag}`, name: allergenName, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    try {
      const patientRes = await request(app.getHttpServer()).get(`/api/v1/patients/${patientId}`).set(authed(doctorAToken));
      const assignRes = await request(app.getHttpServer())
        .patch(`/api/v1/patients/${patientId}`)
        .set(authed(doctorAToken))
        .send({ allergenIds: [allergenId], version: patientRes.body.data.version });
      expect(assignRes.status).toBe(200);

      // Tên thương mại + ô chữ hoạt chất KHÔNG chứa tên dị nguyên — chỉ hoạt chất có cấu trúc mới cho thấy.
      const drugId = await createDrug(fixture.tenantA.id, 'Klamentin', 'Amox/Clav');
      await privileged.drugIngredient.create({
        data: { tenantId: fixture.tenantA.id, drugId, activeIngredientCode: catalog.code, strengthValue: 500_000, strengthUnitCode: 'MG', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
      });
      await seedSufficientStock(fixture.tenantA.id, drugId);

      const saveRes = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({ items: [{ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
      expect(saveRes.status).toBe(200);
      const allergy = saveRes.body.data.warnings.filter((w: { kind: string }) => w.kind === 'allergy');
      expect(allergy).toHaveLength(1);
      expect(allergy[0].label).toBe(allergenName);
      expect(allergy[0].drugNames).toEqual(['Klamentin']);
    } finally {
      await privileged.drugIngredient.deleteMany({ where: { tenantId: fixture.tenantA.id } });
      await privileged.referenceCatalog.deleteMany({ where: { id: { in: [catalog.id] } } });
    }
  });

  it('PRE-03 theo NHÓM dị ứng chéo (#338): dị ứng tên nhóm báo mọi thuốc cùng nhóm, thuốc nhóm khác không bị báo', async () => {
    const { encounterId, patientId } = await prepareEncounterInConsultation(12);
    const tag = randomUUID().slice(0, 6);
    const groupName = `Nhóm thử ${tag}`;
    const allergenId = await createAllergen(fixture.tenantA.id, groupName);
    const base = { tenantId: fixture.tenantA.id, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const group = await privileged.referenceCatalog.create({ data: { ...base, category: 'CROSS_ALLERGY_GROUP', code: `NG-${tag}`, name: groupName } });
    const inGroup = await privileged.referenceCatalog.create({ data: { ...base, category: 'ACTIVE_INGREDIENT', code: `IN-${tag}`, name: `Chất trong nhóm ${tag}`, crossAllergyGroupCode: group.code } });
    const outGroup = await privileged.referenceCatalog.create({ data: { ...base, category: 'ACTIVE_INGREDIENT', code: `OUT-${tag}`, name: `Chất ngoài nhóm ${tag}` } });
    try {
      const patientRes = await request(app.getHttpServer()).get(`/api/v1/patients/${patientId}`).set(authed(doctorAToken));
      const assignRes = await request(app.getHttpServer())
        .patch(`/api/v1/patients/${patientId}`)
        .set(authed(doctorAToken))
        .send({ allergenIds: [allergenId], version: patientRes.body.data.version });
      expect(assignRes.status).toBe(200);

      const drugIn = await createDrug(fixture.tenantA.id, 'Thuốc trong nhóm', 'Khác hẳn');
      const drugOut = await createDrug(fixture.tenantA.id, 'Thuốc ngoài nhóm', 'Khác nữa');
      for (const [drugId, code] of [[drugIn, inGroup.code], [drugOut, outGroup.code]] as const) {
        await privileged.drugIngredient.create({
          data: { tenantId: fixture.tenantA.id, drugId, activeIngredientCode: code, strengthValue: 500_000, strengthUnitCode: 'MG', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
        });
        await seedSufficientStock(fixture.tenantA.id, drugId);
      }
      const saveRes = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({
          items: [
            { drugId: drugIn, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
            { drugId: drugOut, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
          ],
        });
      expect(saveRes.status).toBe(200);
      const allergy = saveRes.body.data.warnings.filter((w: { kind: string }) => w.kind === 'allergy');
      expect(allergy).toHaveLength(1);
      expect(allergy[0].label).toBe(groupName);
      expect(allergy[0].drugNames).toEqual(['Thuốc trong nhóm']);
    } finally {
      await privileged.drugIngredient.deleteMany({ where: { tenantId: fixture.tenantA.id } });
      await privileged.referenceCatalog.deleteMany({ where: { id: { in: [group.id, inGroup.id, outGroup.id] } } });
    }
  });

  it('Kho Thuốc GĐ5 — kê vượt tổng tồn kho toàn phòng khám → warning stock_insufficient (mặc định chỉ cảnh báo mềm, vẫn ký được)', async () => {
    const { encounterId } = await prepareEncounterInConsultation(10);
    const drugId = await createDrug(fixture.tenantA.id, 'Acetylcystein 200mg', 'Acetylcystein');
    await seedSufficientStock(fixture.tenantA.id, drugId, 6);

    const saveRes = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId, doseMorning: 15, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data.warnings).toHaveLength(1);
    expect(saveRes.body.data.warnings[0].kind).toBe('stock_insufficient');
    expect(saveRes.body.data.warnings[0].label).toBe('Acetylcystein 200mg');
    expect(saveRes.body.data.warnings[0].drugNames).toEqual(['cần 15, còn 6']);

    // Bug thật phát hiện lúc verify Playwright: response của `PUT .../prescription-items` có đúng
    // warning, nhưng `GET .../consultation` (route trang màn khám gọi lại NGAY SAU MỖI lần lưu, do
    // `useSavePrescriptionItemsMutation` tự `invalidateQueries`) trước đây KHÔNG tính lại cảnh báo
    // tồn kho — khiến cảnh báo biến mất khỏi màn hình ngay khi trang refetch, không bao giờ hiển thị
    // được cho bác sĩ trong thực tế dù dữ liệu vẫn đúng ở tầng lưu.
    const consultationRes = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorAToken));
    expect(consultationRes.body.data.prescription.warnings).toHaveLength(1);
    expect(consultationRes.body.data.prescription.warnings[0].kind).toBe('stock_insufficient');
    expect(consultationRes.body.data.prescription.warnings[0].drugNames).toEqual(['cần 15, còn 6']);

    // Mặc định `prescriptionStockBlockEnabled=false` — vẫn ký được dù còn cảnh báo.
    const signRes = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    expect(signRes.status).toBe(200);
    expect(signRes.body.data.signedAt).not.toBeNull();
  });

  it('Kho Thuốc GĐ5 — bật "Chặn kê vượt tồn" → ký đơn vượt tồn bị chặn 422 PRESCRIPTION_STOCK_INSUFFICIENT; tắt lại thì ký được', async () => {
    const { encounterId } = await prepareEncounterInConsultation(11);
    const drugId = await createDrug(fixture.tenantA.id, 'Cefpodoxim 100mg', 'Cefpodoxim');
    await seedSufficientStock(fixture.tenantA.id, drugId, 2);

    await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId, doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });

    const enableBlock = await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ prescriptionStockBlockEnabled: true });
    expect(enableBlock.status).toBe(200);

    const blockedSign = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    expect(blockedSign.status).toBe(422);
    expect(blockedSign.body.error.code).toBe('PRESCRIPTION_STOCK_INSUFFICIENT');
    expect(blockedSign.body.error.details.shortages).toEqual([{ drugId, drugName: 'Cefpodoxim 100mg', required: 10, onHand: 2 }]);

    await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ prescriptionStockBlockEnabled: false });
    const okSign = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    expect(okSign.status).toBe(200);
  });

  it('Kho Thuốc GĐ5 — tắt "Có kho thuốc" → không còn cảnh báo/chặn vượt tồn dù thiếu tồn thật', async () => {
    const patchOff = await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ pharmacyStockTrackingEnabled: false });
    expect(patchOff.status).toBe(200);

    const { encounterId } = await prepareEncounterInConsultation(12);
    const drugId = await createDrug(fixture.tenantA.id, 'Domperidon 10mg', 'Domperidon');
    // KHÔNG seed tồn kho (mặc định 0) — tắt tính năng thì phải không có cảnh báo nào, kể cả tồn=0.

    const saveRes = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId, doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
    expect(saveRes.body.data.warnings).toHaveLength(0);

    const signRes = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    expect(signRes.status).toBe(200);

    // Khôi phục mặc định cho các test sau trong file này.
    await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ pharmacyStockTrackingEnabled: true });
  });

  it('in đơn ghi printedAt (idempotent), rồi đính chính tạo bản mới đã ký, bản cũ bị thay thế', async () => {
    const { encounterId } = await prepareEncounterInConsultation(9);
    const drugId = await createDrug(fixture.tenantA.id, 'Cefixim 200mg', 'Cefixim');

    await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId, doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
    const signRes = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    const originalPrescriptionId = signRes.body.data.id as string;
    const originalPrescriptionNo = signRes.body.data.prescriptionNo as string;
    expect(originalPrescriptionNo).toBeTruthy();
    // Người khác mở đơn vẫn thấy tên người ký (#375).
    const signer = await privileged.userAccount.findUniqueOrThrow({ where: { id: doctorAUserId } });
    const signerName = signer.displayName ?? signer.fullName;
    expect(signRes.body.data).toMatchObject({ signedBy: doctorAUserId, signedByName: signerName });
    const viewed = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorBToken));
    expect(viewed.body.data.prescription.signedByName).toBe(signerName);

    // In lần đầu → printedAt set.
    const printRes1 = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/print`).set(authed(doctorAToken));
    expect(printRes1.status).toBe(200);
    expect(printRes1.body.data.printedAt).not.toBeNull();
    const firstPrintedAt = printRes1.body.data.printedAt as string;

    // In lần 2 → idempotent, không đổi thời điểm in đầu tiên (và không tăng version thêm nữa).
    const printRes2 = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/print`).set(authed(doctorAToken));
    expect(printRes2.body.data.printedAt).toBe(firstPrintedAt);
    const versionAfterPrint = printRes2.body.data.version as number;

    // Đính chính — thêm 1 dòng thuốc, đổi liều dòng cũ. `version` là version SAU khi in (in đơn
    // cũng tăng version, cùng optimistic lock như mọi UPDATE khác trong dự án).
    const drugId2 = await createDrug(fixture.tenantA.id, 'Vitamin C', 'Ascorbic acid');
    const amendRes = await request(app.getHttpServer())
      .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
      .set(authed(doctorAToken))
      .send({
        amendmentReason: 'Bổ sung Vitamin C theo yêu cầu bệnh nhân',
        version: versionAfterPrint,
        items: [
          { drugId, doseMorning: 20, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
          { drugId: drugId2, doseMorning: 5, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
        ],
      });
    expect(amendRes.status).toBe(200);
    expect(amendRes.body.data.id).not.toBe(originalPrescriptionId);
    expect(amendRes.body.data.supersedesId).toBe(originalPrescriptionId);
    expect(amendRes.body.data.amendmentReason).toBe('Bổ sung Vitamin C theo yêu cầu bệnh nhân');
    expect(amendRes.body.data.signedAt).not.toBeNull();
    expect(amendRes.body.data.items).toHaveLength(2);
    // Đính chính GIỮ NGUYÊN mã đơn gốc (#169, chốt qua AskUserQuestion) — không sinh mã mới.
    expect(amendRes.body.data.prescriptionNo).toBe(originalPrescriptionNo);

    // Đơn đang hiệu lực của lượt khám giờ là bản đính chính.
    const consultationRes = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorAToken));
    expect(consultationRes.body.data.prescription.id).toBe(amendRes.body.data.id);
  });

  it('bác sĩ khác (không phụ trách, scope personal) → 404 khi lưu dòng thuốc/ký đơn', async () => {
    const { encounterId } = await prepareEncounterInConsultation(10);
    const drugId = await createDrug(fixture.tenantA.id, 'Thuốc B', 'Hoạt chất B');

    const saveRes = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorBToken))
      .send({ items: [{ drugId, doseMorning: 3, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
    expect(saveRes.status).toBe(404);
  });

  it('cách ly tenant — tenant B không lưu/ký được đơn của tenant A → 404', async () => {
    const { encounterId } = await prepareEncounterInConsultation(11);
    const drugId = await createDrug(fixture.tenantA.id, 'Thuốc C', 'Hoạt chất C');

    const saveRes = await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(tenantBDoctorToken))
      .send({ items: [{ drugId, doseMorning: 3, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
    expect(saveRes.status).toBe(404);
  });

  it('DB trigger C8 chặn UPDATE trực tiếp lên nội dung đơn đã ký (kể cả gọi thẳng SQL, không qua service)', async () => {
    const { encounterId } = await prepareEncounterInConsultation(12);
    const drugId = await createDrug(fixture.tenantA.id, 'Thuốc D', 'Hoạt chất D');
    await request(app.getHttpServer())
      .put(`/api/v1/encounters/${encounterId}/prescription-items`)
      .set(authed(doctorAToken))
      .send({ items: [{ drugId, doseMorning: 3, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
    const signRes = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
    const prescriptionId = signRes.body.data.id as string;

    await expect(
      privileged.$executeRawUnsafe(`UPDATE prescription SET amendment_reason = 'hack' WHERE id = '${prescriptionId}'`),
    ).rejects.toThrow();
  });

  describe('"Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5, docs/DECISIONS.md #192)', () => {
    it('tắt công tắc (mặc định) → gửi freeTextDrugName → 422 PRESCRIPTION_FREE_TEXT_DISABLED', async () => {
      const { encounterId } = await prepareEncounterInConsultation(13);
      const saveRes = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({ items: [{ freeTextDrugName: 'Thuốc lạ ngoài danh mục', doseMorning: 3, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
      expect(saveRes.status).toBe(422);
      expect(saveRes.body.error.code).toBe('PRESCRIPTION_FREE_TEXT_DISABLED');
    });

    it('bật công tắc → lưu/ký/xem lại đúng dòng tự do, không tính vào stock_insufficient, GET .../consultation thấy đúng drugId=null', async () => {
      const enable = await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ allowFreeTextPrescriptionEnabled: true });
      expect(enable.status).toBe(200);

      const { encounterId } = await prepareEncounterInConsultation(14);
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc thật E', 'Hoạt chất E');
      await seedSufficientStock(fixture.tenantA.id, drugId);

      const saveRes = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({
          items: [
            { drugId, doseMorning: 2, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
            { freeTextDrugName: 'Thuốc lạ ngoài danh mục', doseMorning: 15, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 },
          ],
        });
      expect(saveRes.status).toBe(200);
      // Không có cảnh báo stock_insufficient nào cho dòng tự do (không có khái niệm tồn kho).
      expect(saveRes.body.data.warnings).toHaveLength(0);
      const freeTextItem = saveRes.body.data.items.find((i: { drugId: string | null }) => i.drugId === null);
      expect(freeTextItem.drugName).toBe('Thuốc lạ ngoài danh mục');
      expect(freeTextItem.freeTextDrugName).toBe('Thuốc lạ ngoài danh mục');

      const signRes = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
      expect(signRes.status).toBe(200);

      const consultationRes = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/consultation`).set(authed(doctorAToken));
      const items = consultationRes.body.data.prescription.items as { drugId: string | null; drugName: string }[];
      expect(items.some((i) => i.drugId === null && i.drugName === 'Thuốc lạ ngoài danh mục')).toBe(true);
      expect(items.some((i) => i.drugId === drugId)).toBe(true);

      await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ allowFreeTextPrescriptionEnabled: false });
    });

    it('bật công tắc → dòng tự do vẫn tham gia PRE-03 (cảnh báo dị ứng) theo tên gõ tự do', async () => {
      const enable = await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ allowFreeTextPrescriptionEnabled: true });
      expect(enable.status).toBe(200);

      const { encounterId, patientId } = await prepareEncounterInConsultation(15);
      const allergenId = await createAllergen(fixture.tenantA.id, 'Penicillin');
      const patientRes = await request(app.getHttpServer()).get(`/api/v1/patients/${patientId}`).set(authed(doctorAToken));
      await request(app.getHttpServer())
        .patch(`/api/v1/patients/${patientId}`)
        .set(authed(doctorAToken))
        .send({ allergenIds: [allergenId], version: patientRes.body.data.version });

      const saveRes = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({ items: [{ freeTextDrugName: 'Penicillin V ngoài danh mục', doseMorning: 10, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 1 }] });
      expect(saveRes.status).toBe(200);
      expect(saveRes.body.data.warnings).toHaveLength(1);
      expect(saveRes.body.data.warnings[0].kind).toBe('allergy');
      expect(saveRes.body.data.warnings[0].label).toBe('Penicillin');

      await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ allowFreeTextPrescriptionEnabled: false });
    });
  });

  /** Cấu trúc liều theo buổi Sáng/Trưa/Chiều/Tối (docs/DECISIONS.md #196, mockup đã duyệt) — thay
   * hẳn 2 ô tự do `dose`/`frequency` cũ. `quantity` LUÔN do backend tính, `unitCode` resolve qua
   * JOIN từ `drug.baseUnitCode`, không nhận/lưu riêng. */
  describe('Liều dùng theo buổi Sáng/Trưa/Chiều/Tối (docs/DECISIONS.md #196)', () => {
    it('quantity = tổng 4 buổi × số ngày (backend tự tính, không nhận từ client) + unitCode = đơn vị nhỏ nhất của thuốc', async () => {
      const { encounterId } = await prepareEncounterInConsultation(8);
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc liều theo buổi', 'Hoạt chất F');
      await privileged.drug.update({ where: { id: drugId }, data: { baseUnitCode: 'VIEN' } });
      await seedSufficientStock(fixture.tenantA.id, drugId);

      const saveRes = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({ items: [{ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 1, doseEvening: 1, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 5 }] });
      expect(saveRes.status).toBe(200);
      const item = saveRes.body.data.items[0];
      expect(item.doseMorning).toBe(1);
      expect(item.doseNoon).toBe(0);
      expect(item.doseAfternoon).toBe(1);
      expect(item.doseEvening).toBe(1);
      expect(item.quantity).toBe(15); // (1+0+1+1) × 5
      expect(item.unitCode).toBe('VIEN');
    });

    it('cả 4 buổi đều 0 → LƯU NHÁP được (cảnh báo hiện ngay khi vừa thêm thuốc), nhưng KÝ thì chặn 422 PRESCRIPTION_ITEM_MISSING_DOSE (#241)', async () => {
      const { encounterId } = await prepareEncounterInConsultation(9);
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc không liều', 'Hoạt chất G');
      await seedSufficientStock(fixture.tenantA.id, drugId);
      const res = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({ items: [{ drugId, doseMorning: 0, doseNoon: 0, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 5 }] });
      expect(res.status).toBe(200);
      expect(res.body.data.items[0].quantity).toBe(0);

      const blocked = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: res.body.data.version });
      expect(blocked.status).toBe(422);
      expect(blocked.body.error.code).toBe('PRESCRIPTION_ITEM_MISSING_DOSE');
      expect(blocked.body.error.details.shortages).toEqual([{ drugId, drugName: 'Thuốc không liều' }]);
    });

    it('dòng "kê thuốc tự do" (không drugId) → unitCode luôn null', async () => {
      await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ allowFreeTextPrescriptionEnabled: true });
      const { encounterId } = await prepareEncounterInConsultation(10);
      const saveRes = await request(app.getHttpServer())
        .put(`/api/v1/encounters/${encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({ items: [{ freeTextDrugName: 'Siro ho ngoài danh mục', doseMorning: 0, doseNoon: 1, doseAfternoon: 0, doseEvening: 0, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 5 }] });
      expect(saveRes.status).toBe(200);
      expect(saveRes.body.data.items[0].unitCode).toBeNull();
      expect(saveRes.body.data.items[0].quantity).toBe(5);
      await request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ allowFreeTextPrescriptionEnabled: false });
    });
  });

  /** "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196, mockup đã duyệt). */
  describe('GET .../prescription/previous — "Sao chép đơn thuốc lần khám trước" (docs/DECISIONS.md #196)', () => {
    it('bệnh nhân chưa từng có đơn nào trước đó → null', async () => {
      const { encounterId } = await prepareEncounterInConsultation(11);
      const res = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/prescription/previous`).set(authed(doctorAToken));
      expect(res.status).toBe(200);
      expect(res.body.data).toBeNull();
    });

    it('có đơn ĐÃ KÝ ở lượt khám khác CÙNG bệnh nhân → trả đúng danh sách dòng thuốc', async () => {
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc lượt khám trước', 'Hoạt chất H');
      await seedSufficientStock(fixture.tenantA.id, drugId);

      const first = await prepareEncounterInConsultation(6);
      await request(app.getHttpServer())
        .put(`/api/v1/encounters/${first.encounterId}/prescription-items`)
        .set(authed(doctorAToken))
        .send({ items: [{ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 5 }] });
      const signRes = await request(app.getHttpServer()).post(`/api/v1/encounters/${first.encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: 1 });
      expect(signRes.status).toBe(200);

      // Lượt khám THỨ HAI, CÙNG bệnh nhân (`existingPatientId`) — chưa kê gì, gọi "Sao chép đơn lần trước".
      const second = await prepareEncounterInConsultation(7, doctorAUserId, first.patientId);
      const res = await request(app.getHttpServer()).get(`/api/v1/encounters/${second.encounterId}/prescription/previous`).set(authed(doctorAToken));
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(1);
      expect(res.body.data.items[0].drugId).toBe(drugId);
      expect(res.body.data.items[0].quantity).toBe(10); // (1+0+0+1) × 5
    });

    it('không có access token → 401; thiếu quyền prescription.create → 403', async () => {
      const { encounterId } = await prepareEncounterInConsultation(12);
      const noAuthRes = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/prescription/previous`);
      expect(noAuthRes.status).toBe(401);
      const forbiddenRes = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/prescription/previous`).set(authed(receptionistToken));
      expect(forbiddenRes.status).toBe(403);
    });

    it('cách ly tenant — bác sĩ tenant B không xem được lượt khám tenant A → 404', async () => {
      const { encounterId } = await prepareEncounterInConsultation(13);
      const res = await request(app.getHttpServer()).get(`/api/v1/encounters/${encounterId}/prescription/previous`).set(authed(tenantBDoctorToken));
      expect(res.status).toBe(404);
    });
  });

  /**
   * Liều chia lẻ (¼ viên), thuốc không chia được, lời dặn riêng của đơn (docs/DECISIONS.md #241, mockup đã duyệt).
   */
  describe('Liều lẻ, thuốc không chia được, lời dặn của đơn (#241)', () => {
    function putItems(encounterId: string, body: Record<string, unknown>) {
      return request(app.getHttpServer()).put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorAToken)).send(body);
    }
    function sign(encounterId: string, version: number) {
      return request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version });
    }
    function setSplitBlock(enabled: boolean) {
      return request(app.getHttpServer()).patch('/api/v1/clinic-settings').set(authed(clinicAdminToken)).send({ prescriptionSplitBlockEnabled: enabled });
    }
    async function createNonSplittableDrug(name: string, ingredient: string) {
      const drugId = await createDrug(fixture.tenantA.id, name, ingredient);
      await privileged.drug.update({ where: { id: drugId }, data: { isSplittable: false } });
      await seedSufficientStock(fixture.tenantA.id, drugId);
      return drugId;
    }
    const line = (drugId: string, m: number, n: number, a: number, e: number, durationDays: number) => ({
      drugId,
      doseMorning: m,
      doseNoon: n,
      doseAfternoon: a,
      doseEvening: e,
      routeCode: 'U01',
      usageTiming: 'AFTER_MEAL',
      durationDays,
    });

    it('liều lẻ lưu đúng và tổng LÀM TRÒN LÊN: ½ × 1 lần × 7 ngày = 3,5 → 4; ½ × 2 lần × 5 ngày = 5', async () => {
      const { encounterId } = await prepareEncounterInConsultation(14);
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc nửa viên', 'Hoạt chất H1');
      await seedSufficientStock(fixture.tenantA.id, drugId);
      const odd = await putItems(encounterId, { items: [line(drugId, 0.5, 0, 0, 0, 7)] });
      expect(odd.status).toBe(200);
      expect(odd.body.data.items[0].doseMorning).toBe(0.5);
      expect(odd.body.data.items[0].quantity).toBe(4);
      expect(odd.body.data.items[0].isSplittable).toBe(true);
      const even = await putItems(encounterId, { items: [line(drugId, 0.5, 0, 0, 0.5, 5)] });
      expect(even.body.data.items[0].quantity).toBe(5);
      const quarter = await putItems(encounterId, { items: [line(drugId, 0.25, 0.25, 1.5, 0, 3)] });
      expect(quarter.body.data.items[0].doseAfternoon).toBe(1.5);
      expect(quarter.body.data.items[0].quantity).toBe(6); // (¼+¼+1½) × 3 = 6
    });

    it('liều không phải bội của ¼ (0,3) hoặc âm → 400', async () => {
      const { encounterId } = await prepareEncounterInConsultation(15);
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc liều sai', 'Hoạt chất H2');
      expect((await putItems(encounterId, { items: [line(drugId, 0.3, 0, 0, 0, 5)] })).status).toBe(400);
      expect((await putItems(encounterId, { items: [line(drugId, -0.5, 0, 0, 0, 5)] })).status).toBe(400);
    });

    it('thuốc không chia được + liều lẻ → cảnh báo not_splittable; liều nguyên thì không; bỏ qua được (ghi dấu vết) và ký được', async () => {
      await setSplitBlock(false);
      const { encounterId } = await prepareEncounterInConsultation(16);
      const drugId = await createNonSplittableDrug('Amoxicillin viên nang (test)', 'Amoxicillin-H3');

      const whole = await putItems(encounterId, { items: [line(drugId, 1, 0, 0, 1, 5)] });
      expect(whole.body.data.items[0].isSplittable).toBe(false);
      expect(whole.body.data.warnings.filter((w: { kind: string }) => w.kind === 'not_splittable')).toHaveLength(0);

      const half = await putItems(encounterId, { items: [line(drugId, 0.5, 0, 0, 0, 5)] });
      const warning = half.body.data.warnings.find((w: { kind: string }) => w.kind === 'not_splittable');
      expect(warning).toMatchObject({ label: 'Amoxicillin viên nang (test)', key: `not_splittable:${drugId}`, acknowledged: null });

      const ack = await request(app.getHttpServer())
        .post(`/api/v1/encounters/${encounterId}/prescription/warnings/acknowledge`)
        .set(authed(doctorAToken))
        .send({ key: warning.key, acknowledged: true, version: half.body.data.version });
      expect(ack.status).toBe(200);
      expect(ack.body.data.warnings.find((w: { kind: string }) => w.kind === 'not_splittable').acknowledged).not.toBeNull();

      const signed = await sign(encounterId, ack.body.data.version);
      expect(signed.status).toBe(200);
      expect(signed.body.data.items[0].quantity).toBe(3); // ½ × 5 = 2,5 → 3
    });

    it('chế độ Chặn: không bỏ qua được (422), KÝ bị chặn 422 PRESCRIPTION_NON_SPLITTABLE_DOSE kèm danh sách thuốc; liều nguyên thì ký được', async () => {
      const enable = await setSplitBlock(true);
      expect(enable.status).toBe(200);
      try {
        const { encounterId } = await prepareEncounterInConsultation(17);
        const drugId = await createNonSplittableDrug('Diclofenac bao tan (test)', 'Diclofenac-H4');
        const half = await putItems(encounterId, { items: [line(drugId, 0, 0, 0, 0.5, 5)] });
        const warning = half.body.data.warnings.find((w: { kind: string }) => w.kind === 'not_splittable');
        expect(warning).toBeDefined();

        const ack = await request(app.getHttpServer())
          .post(`/api/v1/encounters/${encounterId}/prescription/warnings/acknowledge`)
          .set(authed(doctorAToken))
          .send({ key: warning.key, acknowledged: true, version: half.body.data.version });
        expect(ack.status).toBe(422);
        expect(ack.body.error.code).toBe('PRESCRIPTION_WARNING_NOT_ACKNOWLEDGEABLE');

        const blocked = await sign(encounterId, half.body.data.version);
        expect(blocked.status).toBe(422);
        expect(blocked.body.error.code).toBe('PRESCRIPTION_NON_SPLITTABLE_DOSE');
        expect(blocked.body.error.details.shortages).toEqual([{ drugId, drugName: 'Diclofenac bao tan (test)' }]);

        const fixed = await putItems(encounterId, { items: [line(drugId, 0, 0, 0, 1, 5)] });
        expect((await sign(encounterId, fixed.body.data.version)).status).toBe(200);
      } finally {
        await setSplitBlock(false);
      }
    });

    it('chế độ Chặn cũng chặn ĐÍNH CHÍNH đơn đã ký thêm liều lẻ cho thuốc không chia được (và huỷ cả bản đính chính)', async () => {
      await setSplitBlock(false);
      const { encounterId } = await prepareEncounterInConsultation(18);
      const drugId = await createNonSplittableDrug('Nifedipin SR (test)', 'Nifedipin-H5');
      const saved = await putItems(encounterId, { items: [line(drugId, 1, 0, 0, 0, 5)] });
      const signed = await sign(encounterId, saved.body.data.version);
      expect(signed.status).toBe(200);

      await setSplitBlock(true);
      try {
        const amend = await request(app.getHttpServer())
          .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
          .set(authed(doctorAToken))
          .send({ items: [line(drugId, 0.5, 0, 0, 0, 5)], amendmentReason: 'thử liều lẻ', version: signed.body.data.version });
        expect(amend.status).toBe(422);
        expect(amend.body.error.code).toBe('PRESCRIPTION_NON_SPLITTABLE_DOSE');
        // Giao dịch bị huỷ: đơn gốc vẫn là đơn hiệu lực (không bị đánh dấu đã đính chính).
        const stillActive = await privileged.prescription.findFirst({ where: { id: signed.body.data.id, deletedAt: null } });
        expect(stillActive).not.toBeNull();
      } finally {
        await setSplitBlock(false);
      }
    });

    it('đính chính bắt buộc có liều ở mọi dòng (400), khác lưu nháp', async () => {
      const { encounterId } = await prepareEncounterInConsultation(19);
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc đính chính liều 0', 'Hoạt chất H6');
      await seedSufficientStock(fixture.tenantA.id, drugId);
      const saved = await putItems(encounterId, { items: [line(drugId, 1, 0, 0, 0, 5)] });
      const signed = await sign(encounterId, saved.body.data.version);
      const amend = await request(app.getHttpServer())
        .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
        .set(authed(doctorAToken))
        .send({ items: [line(drugId, 0, 0, 0, 0, 5)], amendmentReason: 'x', version: signed.body.data.version });
      expect(amend.status).toBe(400);
    });

    it('lời dặn riêng của đơn: lưu cùng đơn nháp (cắt khoảng trắng), xoá bằng chuỗi rỗng, không đổi version khi lưu lại cùng nội dung, bất biến sau ký, đính chính chép/đổi được', async () => {
      const { encounterId } = await prepareEncounterInConsultation(20);
      const drugId = await createDrug(fixture.tenantA.id, 'Thuốc có lời dặn', 'Hoạt chất H7');
      await seedSufficientStock(fixture.tenantA.id, drugId);
      const items = [line(drugId, 1, 0, 0, 1, 5)];

      const first = await putItems(encounterId, { items, doctorAdvice: '  Uống sau ăn no.  ' });
      expect(first.status).toBe(200);
      expect(first.body.data.doctorAdvice).toBe('Uống sau ăn no.');
      const again = await putItems(encounterId, { items, doctorAdvice: 'Uống sau ăn no.' });
      expect(again.body.data.version).toBe(first.body.data.version);
      const withoutField = await putItems(encounterId, { items });
      expect(withoutField.body.data.doctorAdvice).toBe('Uống sau ăn no.');
      const cleared = await putItems(encounterId, { items, doctorAdvice: '' });
      expect(cleared.body.data.doctorAdvice).toBeNull();
      const restored = await putItems(encounterId, { items, doctorAdvice: 'Kiêng rượu bia.' });

      const signed = await sign(encounterId, restored.body.data.version);
      expect(signed.status).toBe(200);
      expect(signed.body.data.doctorAdvice).toBe('Kiêng rượu bia.');
      await expect(privileged.$executeRawUnsafe(`UPDATE prescription SET doctor_advice = 'hack' WHERE id = '${signed.body.data.id}'`)).rejects.toThrow();

      const amendKeep = await request(app.getHttpServer())
        .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
        .set(authed(doctorAToken))
        .send({ items: [line(drugId, 1, 1, 0, 1, 5)], amendmentReason: 'thêm liều trưa', version: signed.body.data.version });
      expect(amendKeep.status).toBe(200);
      expect(amendKeep.body.data.doctorAdvice).toBe('Kiêng rượu bia.');
      const amendChange = await request(app.getHttpServer())
        .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
        .set(authed(doctorAToken))
        .send({ items: [line(drugId, 1, 1, 0, 1, 5)], doctorAdvice: 'Tái khám sau 3 ngày.', amendmentReason: 'đổi lời dặn', version: amendKeep.body.data.version });
      expect(amendChange.body.data.doctorAdvice).toBe('Tái khám sau 3 ngày.');
    });

    it('GET /clinic-settings/prescription-split-block-enabled: bác sĩ đọc được, mặc định tắt, đổi theo cấu hình, KHÔNG rò sang tenant khác', async () => {
      const tenantBAdminToken = (await createUserWithRole(fixture.tenantB.id, 'clinic_admin')).token;
      const read = (token: string) => request(app.getHttpServer()).get('/api/v1/clinic-settings/prescription-split-block-enabled').set(authed(token));

      expect((await read(doctorAToken)).body.data).toEqual({ enabled: false });
      expect((await setSplitBlock(true)).status).toBe(200);
      try {
        expect((await read(doctorAToken)).body.data).toEqual({ enabled: true });
        expect((await read(tenantBDoctorToken)).body.data).toEqual({ enabled: false });
        expect((await request(app.getHttpServer()).get('/api/v1/clinic-settings').set(authed(tenantBAdminToken))).body.data.prescriptionSplitBlockEnabled).toBe(false);
      } finally {
        await setSplitBlock(false);
      }
      expect((await request(app.getHttpServer()).get('/api/v1/clinic-settings/prescription-split-block-enabled')).status).toBe(401);
    });
  });

  describe('Mặt hàng "Chỉ dùng nội bộ" không kê được (#297)', () => {
    function putItems(encounterId: string, body: Record<string, unknown>) {
      return request(app.getHttpServer()).put(`/api/v1/encounters/${encounterId}/prescription-items`).set(authed(doctorAToken)).send(body);
    }
    const line = (drugId: string) => ({ drugId, doseMorning: 1, doseNoon: 0, doseAfternoon: 0, doseEvening: 1, routeCode: 'U01', usageTiming: 'AFTER_MEAL', durationDays: 5 });
    async function markInternal(drugId: string, internalUseOnly: boolean) {
      await privileged.drug.update({ where: { id: drugId }, data: { internalUseOnly } });
    }

    it('lưu đơn có mặt hàng nội bộ (thuốc hoặc vật tư) → 409 DRUG_INTERNAL_USE_ONLY kèm tên; đơn không có mặt hàng đó vẫn lưu được; bỏ cờ thì kê lại được', async () => {
      const { encounterId } = await prepareEncounterInConsultation(8);
      const normal = await createDrug(fixture.tenantA.id, 'Thuốc bán thường (nội bộ test)', 'Hoạt chất NB1');
      const internalMed = await createDrug(fixture.tenantA.id, 'Thuốc dùng nội bộ (test)', 'Hoạt chất NB2');
      const internalSupply = await createDrug(fixture.tenantA.id, 'Vật tư dùng nội bộ (test)', 'Hoạt chất NB3');
      for (const id of [normal, internalMed, internalSupply]) await seedSufficientStock(fixture.tenantA.id, id);
      await markInternal(internalMed, true);
      await markInternal(internalSupply, true);

      const blocked = await putItems(encounterId, { items: [line(normal), line(internalMed), line(internalSupply)] });
      expect(blocked.status).toBe(409);
      expect(blocked.body.error.code).toBe('DRUG_INTERNAL_USE_ONLY');
      expect(blocked.body.error.message).toContain('Thuốc dùng nội bộ (test)');
      expect(blocked.body.error.message).toContain('Vật tư dùng nội bộ (test)');
      expect(blocked.body.error.message).not.toContain('Thuốc bán thường');
      // Giao dịch bị huỷ: không dòng nào được lưu.
      expect(await privileged.prescriptionItem.count({ where: { tenantId: fixture.tenantA.id, drugId: { in: [normal, internalMed, internalSupply] } } })).toBe(0);

      expect((await putItems(encounterId, { items: [line(normal)] })).status).toBe(200);

      await markInternal(internalMed, false);
      expect((await putItems(encounterId, { items: [line(normal), line(internalMed)] })).status).toBe(200);
    });

    it('ĐÍNH CHÍNH đơn đã ký cũng bị chặn khi thêm mặt hàng nội bộ; đơn gốc vẫn là đơn hiệu lực', async () => {
      const { encounterId } = await prepareEncounterInConsultation(9);
      const normal = await createDrug(fixture.tenantA.id, 'Thuốc bán thường (đính chính nội bộ)', 'Hoạt chất NB4');
      const internal = await createDrug(fixture.tenantA.id, 'Thuốc nội bộ (đính chính)', 'Hoạt chất NB5');
      await seedSufficientStock(fixture.tenantA.id, normal);
      await seedSufficientStock(fixture.tenantA.id, internal);
      const saved = await putItems(encounterId, { items: [line(normal)] });
      const signed = await request(app.getHttpServer()).post(`/api/v1/encounters/${encounterId}/prescription/sign`).set(authed(doctorAToken)).send({ version: saved.body.data.version });
      expect(signed.status).toBe(200);

      await markInternal(internal, true);
      const amend = await request(app.getHttpServer())
        .post(`/api/v1/encounters/${encounterId}/prescription/amend`)
        .set(authed(doctorAToken))
        .send({ items: [line(normal), line(internal)], amendmentReason: 'thêm thuốc nội bộ', version: signed.body.data.version });
      expect(amend.status).toBe(409);
      expect(amend.body.error.code).toBe('DRUG_INTERNAL_USE_ONLY');
      expect(await privileged.prescription.findFirst({ where: { id: signed.body.data.id, deletedAt: null } })).not.toBeNull();
    });
  });
});
