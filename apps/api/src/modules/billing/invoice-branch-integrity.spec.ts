import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * #341 lát 3b (bước nền) — hoá đơn lưu thẳng `branch_id` + `patient_id`. Chốt chặn ở CSDL chống rò rỉ chi nhánh/công ty:
 * hoá đơn của lượt khám KHÔNG được mang chi nhánh/bệnh nhân khác lượt khám (FK 4 cột), không trỏ sang chi nhánh/bệnh nhân của công ty khác
 * (composite FK theo `tenant_id`), gộp hồ sơ kéo bệnh nhân của hoá đơn theo, và dữ liệu cũ điền đúng 100%.
 */
describe('Hoá đơn — chi nhánh và bệnh nhân khớp lượt khám, không chéo công ty', () => {
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let branchA: string;
  let branchA2: string;
  let branchOfTenantB: string;

  async function makePatient(tenantId: string): Promise<string> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const p = await privileged.patient.create({
      data: { tenantId, patientCode: `BN-IB-${n}`, fullName: `Bệnh nhân ${n}`, dob: new Date('1990-01-01'), gender: 'other', phone: `09${String(n).padStart(8, '0').slice(-8)}`, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return p.id;
  }

  async function makeEncounter(tenantId: string, branchId: string, patientId: string): Promise<string> {
    const department = await privileged.department.findFirstOrThrow({ where: { tenantId, isDefault: true } });
    const e = await privileged.encounter.create({
      data: { tenantId, branchId, patientId, departmentId: department.id, encounterNo: `LK-IB-${randomUUID().slice(0, 10)}`, status: 'CHECKED_IN', checkedInAt: new Date(), insuranceSnapshot: { selfPay: true }, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    return e.id;
  }

  const createInvoice = (data: { encounterId: string; branchId: string; patientId: string; tenantId?: string }) =>
    privileged.invoice.create({
      data: {
        tenantId: data.tenantId ?? fixture.tenantA.id,
        encounterId: data.encounterId,
        branchId: data.branchId,
        patientId: data.patientId,
        invoiceNo: `PT-IB-${randomUUID().slice(0, 10)}`,
        totalAmount: 100_000n,
        createdBy: SYSTEM_TEST_ACTOR,
        updatedBy: SYSTEM_TEST_ACTOR,
      },
    });

  beforeAll(async () => {
    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();
    fixture = await createTwoTenantFixture(privileged, 'Invoice branch integrity');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    branchA2 = (await privileged.branch.create({ data: { tenantId: fixture.tenantA.id, code: 'ZZIB2', name: 'Chi nhánh 2 kiểm hoá đơn', createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR } })).id;
    branchOfTenantB = await getDefaultBranchId(privileged, fixture.tenantB.id);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
  });

  it('hoá đơn đúng chi nhánh + bệnh nhân của lượt khám → tạo được', async () => {
    const patientId = await makePatient(fixture.tenantA.id);
    const encounterId = await makeEncounter(fixture.tenantA.id, branchA, patientId);
    await expect(createInvoice({ encounterId, branchId: branchA, patientId })).resolves.toMatchObject({ branchId: branchA, patientId });
  });

  it('chi nhánh khác lượt khám (cùng công ty) → CSDL từ chối', async () => {
    const patientId = await makePatient(fixture.tenantA.id);
    const encounterId = await makeEncounter(fixture.tenantA.id, branchA, patientId);
    await expect(createInvoice({ encounterId, branchId: branchA2, patientId })).rejects.toMatchObject({ code: 'P2003' });
  });

  it('bệnh nhân khác lượt khám → CSDL từ chối', async () => {
    const patientId = await makePatient(fixture.tenantA.id);
    const other = await makePatient(fixture.tenantA.id);
    const encounterId = await makeEncounter(fixture.tenantA.id, branchA, patientId);
    await expect(createInvoice({ encounterId, branchId: branchA, patientId: other })).rejects.toMatchObject({ code: 'P2003' });
  });

  it('chi nhánh hoặc bệnh nhân của CÔNG TY KHÁC → CSDL từ chối', async () => {
    const patientId = await makePatient(fixture.tenantA.id);
    const encounterId = await makeEncounter(fixture.tenantA.id, branchA, patientId);
    const patientOfB = await makePatient(fixture.tenantB.id);
    await expect(createInvoice({ encounterId, branchId: branchOfTenantB, patientId })).rejects.toMatchObject({ code: 'P2003' });
    await expect(createInvoice({ encounterId, branchId: branchA, patientId: patientOfB })).rejects.toMatchObject({ code: 'P2003' });
    // Hoá đơn công ty B trỏ lượt khám công ty A (dù chép đúng chi nhánh/bệnh nhân) → từ chối.
    await expect(createInvoice({ tenantId: fixture.tenantB.id, encounterId, branchId: branchA, patientId })).rejects.toMatchObject({ code: 'P2003' });
  });

  it('đổi chi nhánh của hoá đơn sang chi nhánh khác lượt khám → CSDL từ chối', async () => {
    const patientId = await makePatient(fixture.tenantA.id);
    const encounterId = await makeEncounter(fixture.tenantA.id, branchA, patientId);
    const invoice = await createInvoice({ encounterId, branchId: branchA, patientId });
    await expect(privileged.invoice.update({ where: { id: invoice.id }, data: { branchId: branchA2 } })).rejects.toMatchObject({ code: 'P2003' });
  });

  it('gộp hồ sơ (đổi bệnh nhân của lượt khám) → hoá đơn đi theo bệnh nhân mới', async () => {
    const source = await makePatient(fixture.tenantA.id);
    const target = await makePatient(fixture.tenantA.id);
    const encounterId = await makeEncounter(fixture.tenantA.id, branchA, source);
    const invoice = await createInvoice({ encounterId, branchId: branchA, patientId: source });
    await privileged.encounter.update({ where: { id: encounterId }, data: { patientId: target } });
    expect((await privileged.invoice.findUniqueOrThrow({ where: { id: invoice.id } })).patientId).toBe(target);
  });

  it('dữ liệu toàn CSDL: không hoá đơn nào lệch chi nhánh/bệnh nhân/công ty với lượt khám', async () => {
    const rows = await privileged.$queryRaw<Array<{ n: number }>>`
      SELECT COUNT(*)::int AS n
        FROM invoice i
        JOIN encounter e ON e.id = i.encounter_id
       WHERE e.tenant_id <> i.tenant_id OR e.branch_id <> i.branch_id OR e.patient_id <> i.patient_id`;
    expect(rows[0]?.n).toBe(0);
  });
});
