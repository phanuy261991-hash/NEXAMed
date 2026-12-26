import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { PrismaService } from './prisma.service';
import { seedPermissionCatalog } from './seed-permissions';
import { seedDefaultRolesForTenant } from './seed-tenant-roles';

const MIGRATION = 'prisma/migrations/20261228100000_prescription_tt26_narcotic/migration.sql';
const audit = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
const ID_NO = Buffer.from('da-ma-hoa');

/** Đơn “N”, “H” theo Thông tư 26/2025, Đợt 3: ràng buộc ở CSDL, cách ly công ty và phần tự bật khi nâng cấp. */
describe('schema đơn N, H (migration 20261228100000)', () => {
  const privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
  const appPrisma = new PrismaService();
  let fixture: TwoTenantFixture;

  async function seed(tenantId: string) {
    const branchId = await getDefaultBranchId(privileged, tenantId);
    const department = await privileged.department.findFirstOrThrow({ where: { tenantId } });
    const doctor = await privileged.userAccount.create({ data: { tenantId, username: `bs-${randomUUID().slice(0, 8)}`, passwordHash: 'x', fullName: 'BS. Kiểm Thử', ...audit } });
    const patient = await privileged.patient.create({ data: { tenantId, patientCode: `BN-${randomUUID().slice(0, 8)}`, fullName: 'Bệnh nhân kiểm thử', dob: new Date('1963-01-01'), gender: 'male', phone: '0900000002', ...audit } });
    const drug = (name: string, controlType: 'NARCOTIC' | 'NORMAL') =>
      privileged.drug.create({ data: { tenantId, code: `T-${randomUUID().slice(0, 8)}`, name, activeIngredient: name, controlType, ...audit } });
    const narcotic = await drug('Morphin 10mg', 'NARCOTIC');
    const normal = await drug('Panadol 500mg', 'NORMAL');
    const warehouse = await privileged.warehouse.create({ data: { tenantId, branchId, code: `KHO-${randomUUID().slice(0, 8)}`, name: 'Kho kiểm thử', ...audit } });
    const prescribe = async (drugId: string, signedBy: string | null) => {
      const encounter = await privileged.encounter.create({
        data: { tenantId, branchId, patientId: patient.id, departmentId: department.id, encounterNo: `LK-${randomUUID().slice(0, 8)}`, status: 'IN_CONSULTATION', checkedInAt: new Date(), startedAt: new Date(), insuranceSnapshot: {}, ...audit },
      });
      const row = await privileged.prescription.create({ data: { tenantId, encounterId: encounter.id, narcoticStartDate: new Date('2026-12-26'), ...audit } });
      await privileged.prescriptionItem.create({ data: { tenantId, prescriptionId: row.id, drugId, durationDays: 7, quantity: 14, doseMorning: 1, doseEvening: 1, ...audit } });
      return signedBy ? privileged.prescription.update({ where: { id: row.id }, data: { signedBy, signedAt: new Date() } }) : row;
    };
    return { branchId, doctor, narcotic, normal, warehouse, prescribe };
  }
  type Seeded = Awaited<ReturnType<typeof seed>>;
  let a: Seeded;
  let b: Seeded;

  const commitment = (tenantId: string, prescriptionId: string) => ({ tenantId, prescriptionId, signerType: 'PATIENT', signerName: 'Người bệnh', signerIdNoEnc: ID_NO, signedDate: new Date('2026-12-26'), signedCopyReceived: true, ...audit });

  beforeAll(async () => {
    await privileged.$connect();
    await appPrisma.$connect();
    fixture = await createTwoTenantFixture(privileged, 'NarcoticSchema');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    a = await seed(fixture.tenantA.id);
    b = await seed(fixture.tenantB.id);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
    await appPrisma.$disconnect();
  });

  it('đơn đã ký: ngày bắt đầu và cam kết bất biến; vẫn đính kèm bản chụp và xoay khoá được', async () => {
    const signed = await a.prescribe(a.narcotic.id, a.doctor.id);
    const row = await privileged.narcoticCommitment.create({ data: commitment(fixture.tenantA.id, signed.id) });
    await expect(privileged.prescription.update({ where: { id: signed.id }, data: { narcoticStartDate: new Date('2027-01-01') } })).rejects.toThrow(/đã ký/);
    await expect(privileged.narcoticCommitment.update({ where: { id: row.id }, data: { signerName: 'Người khác' } })).rejects.toThrow(/thuộc đơn đã ký/);
    await expect(privileged.narcoticCommitment.update({ where: { id: row.id }, data: { deletedAt: new Date() } })).rejects.toThrow(/thuộc đơn đã ký/);
    await privileged.narcoticCommitment.update({ where: { id: row.id }, data: { signerIdNoEnc: Buffer.from('khoa-moi') } });

    const draft = await a.prescribe(a.narcotic.id, null);
    const editable = await privileged.narcoticCommitment.create({ data: commitment(fixture.tenantA.id, draft.id) });
    await privileged.narcoticCommitment.update({ where: { id: editable.id }, data: { signerName: 'Người khác' } });
    await expect(privileged.narcoticCommitment.create({ data: commitment(fixture.tenantA.id, draft.id) })).rejects.toThrow(/Unique constraint/);
  });

  it('phiếu xuất: phát theo đợt phải có người nhận và số giấy tờ; loại phiếu khác không được mang các cột này', async () => {
    const signed = await a.prescribe(a.narcotic.id, a.doctor.id);
    const issue = (data: object) => privileged.stockIssue.create({ data: { tenantId: fixture.tenantA.id, warehouseId: a.warehouse.id, prescriptionId: signed.id, issueNo: `PX-${randomUUID().slice(0, 8)}`, occurredAt: new Date(), ...audit, ...data } });
    await expect(issue({ narcoticCourseNo: 1 })).rejects.toThrow(/stock_issue_narcotic_course_check/);
    await expect(issue({ narcoticCourseNo: 4, recipientName: 'A', recipientIdNoEnc: ID_NO })).rejects.toThrow(/stock_issue_narcotic_course_check/);
    await expect(issue({ offScheduleReason: 'Nghỉ lễ' })).rejects.toThrow(/stock_issue_narcotic_course_check/);
    await expect(issue({ issueType: 'WRITE_OFF', prescriptionId: null, recipientName: 'A' })).rejects.toThrow(/stock_issue_recipient_by_type_check/);
    await expect(issue({ narcoticCourseNo: 2, recipientName: 'A', recipientIdNoEnc: ID_NO, offScheduleReason: 'Nghỉ lễ' })).resolves.toMatchObject({ narcoticCourseNo: 2 });
    await expect(issue({})).resolves.toMatchObject({ narcoticCourseNo: null });
  });

  it('thuốc nhận lại: “Đã huỷ” phải có người và giờ huỷ', async () => {
    const signed = await a.prescribe(a.narcotic.id, a.doctor.id);
    const create = (data: object) =>
      privileged.controlledDrugReturn.create({
        data: { tenantId: fixture.tenantA.id, branchId: a.branchId, returnNo: `NL-${randomUUID().slice(0, 8)}`, prescriptionId: signed.id, reason: 'UNUSED', returnerType: 'PATIENT', returnerName: 'A', returnerIdNoEnc: ID_NO, receivedAt: new Date(), receivedBy: a.doctor.id, ...audit, ...data },
      });
    await expect(create({ status: 'DESTROYED' })).rejects.toThrow(/controlled_drug_return_status_check/);
    await expect(create({ destroyedAt: new Date() })).rejects.toThrow(/controlled_drug_return_status_check/);
    await create({ status: 'DESTROYED', destroyedAt: new Date(), destroyedBy: a.doctor.id });
    await create({});
  });

  it('cách ly công ty: không trỏ sang dữ liệu công ty khác, phiên của công ty B không thấy dữ liệu công ty A', async () => {
    const signedA = await a.prescribe(a.narcotic.id, a.doctor.id);
    await expect(privileged.narcoticCommitment.create({ data: commitment(fixture.tenantB.id, signedA.id) })).rejects.toThrow(/Foreign key/);
    await expect(privileged.narcoticPrescriber.create({ data: { tenantId: fixture.tenantB.id, userId: a.doctor.id, ...audit } })).rejects.toThrow(/Foreign key/);
    await expect(
      privileged.controlledDrugReturn.create({
        data: { tenantId: fixture.tenantB.id, branchId: a.branchId, returnNo: 'NL-X', prescriptionId: signedA.id, reason: 'UNUSED', returnerType: 'PATIENT', returnerName: 'A', returnerIdNoEnc: ID_NO, receivedAt: new Date(), receivedBy: b.doctor.id, ...audit },
      }),
    ).rejects.toThrow(/Foreign key/);

    await privileged.narcoticPrescriber.create({ data: { tenantId: fixture.tenantA.id, userId: a.doctor.id, ...audit } });
    await privileged.narcoticCommitment.create({ data: commitment(fixture.tenantA.id, signedA.id) });
    const seenAs = (tenantId: string) =>
      appPrisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
        return [await tx.narcoticPrescriber.count(), await tx.narcoticCommitment.count(), await tx.controlledDrugReturn.count(), await tx.controlledDrugReturnLine.count()];
      });
    expect(await seenAs(fixture.tenantB.id)).toEqual([0, 0, 0, 0]);
    expect((await seenAs(fixture.tenantA.id)).slice(0, 2).every((n) => n > 0)).toBe(true);
  });

  it('nâng cấp: chỉ công ty từng KÝ đơn có thuốc gây nghiện được tự bật, kèm đúng người đã ký', async () => {
    await b.prescribe(b.narcotic.id, null);
    await b.prescribe(b.normal.id, b.doctor.id);
    await a.prescribe(a.narcotic.id, a.doctor.id);
    const upgrade = readFileSync(MIGRATION, 'utf8').split('============ 6.')[1]!;
    const statements = upgrade.slice(upgrade.indexOf('CREATE TEMP TABLE')).split(/;\s*(?:\r?\n|$)/).map((s) => s.trim()).filter(Boolean);
    expect(statements).toHaveLength(4);

    const rollback = new Error('chỉ kiểm, không ghi');
    const result: Record<string, { enabled: unknown; users: string[] }> = {};
    await expect(
      privileged.$transaction(async (tx) => {
        await tx.narcoticPrescriber.deleteMany({ where: { tenantId: { in: [fixture.tenantA.id, fixture.tenantB.id] } } });
        for (const sql of statements) await tx.$executeRawUnsafe(sql);
        for (const tenantId of [fixture.tenantA.id, fixture.tenantB.id]) {
          result[tenantId] = {
            enabled: (await tx.tenantSetting.findFirst({ where: { tenantId, key: 'narcotic_prescription_enabled' } }))?.valueJson,
            users: (await tx.narcoticPrescriber.findMany({ where: { tenantId } })).map((r) => r.userId),
          };
        }
        throw rollback;
      }),
    ).rejects.toBe(rollback);
    expect(result[fixture.tenantA.id]).toEqual({ enabled: true, users: [a.doctor.id] });
    expect(result[fixture.tenantB.id]).toEqual({ enabled: undefined, users: [] });
  });
});
