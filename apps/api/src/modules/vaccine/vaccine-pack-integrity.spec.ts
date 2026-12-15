import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient, type Prisma } from '@prisma/client';
import { createTwoTenantFixture, getDefaultBranchId, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedPermissionCatalog } from '../../infrastructure/persistence/seed-permissions';
import { seedDefaultRolesForTenant } from '../../infrastructure/persistence/seed-tenant-roles';

/**
 * #341 lát 3b — gói tiêm ĐÃ BÁN (`vaccine_pack`, `vaccine_pack_item`, migration 20261214120000). Chốt chặn ở CSDL: không trỏ chéo công ty
 * (chi nhánh, bệnh nhân, gói mẫu, vắc-xin, sản phẩm), người mua là hồ sơ HOẶC khách mới còn ở nháp, giá gói khớp các con số chụp lại,
 * hạ thêm không quá mức tối đa, mốc chốt/thu/huỷ đi đúng trạng thái.
 */
describe('Gói tiêm đã bán — ràng buộc CSDL', () => {
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  let branchA: string;
  let branchOfTenantB: string;
  const refs: Record<'A' | 'B', { patientId: string; templateId: string; vaccineId: string; drugId: string }> = {} as never;

  async function seedRefs(tenantId: string): Promise<{ patientId: string; templateId: string; vaccineId: string; drugId: string }> {
    const n = Math.floor(Math.random() * 1_000_000_000);
    const actor = { createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    const patient = await privileged.patient.create({
      data: { tenantId, patientCode: `BN-VP-${n}`, fullName: `Bé ${n}`, dob: new Date('2026-03-30'), gender: 'male', phone: `09${String(n).padStart(8, '0').slice(-8)}`, ...actor },
    });
    const vaccine = await privileged.vaccine.create({ data: { tenantId, name: `Viêm gan B ${n}`, source: 'CUSTOM', ...actor } });
    const drug = await privileged.drug.create({ data: { tenantId, code: `VX-${randomUUID().slice(0, 8)}`, name: `Engerix-B ${n}`, itemType: 'VACCINE', isBatchManaged: true, ...actor } });
    const template = await privileged.vaccinePackTemplate.create({
      data: { tenantId, name: `Gói dưới 12 tháng ${n}`, fromAgeValue: 0, fromAgeUnit: 'MONTH', discountPercent: 5, maxExtraDiscountPercent: 3, ...actor },
    });
    return { patientId: patient.id, templateId: template.id, vaccineId: vaccine.id, drugId: drug.id };
  }

  /** Gói chờ thanh toán hợp lệ: 2.710.000 − 5% = 2.574.500, chưa hạ thêm. Ghi đè từng cột để thử từng ràng buộc. */
  function packData(overrides: Partial<Prisma.VaccinePackUncheckedCreateInput> = {}): Prisma.VaccinePackUncheckedCreateInput {
    return {
      tenantId: fixture.tenantA.id,
      branchId: branchA,
      packNo: `GT-T${randomUUID().slice(0, 8)}`,
      status: 'PENDING_PAYMENT',
      patientId: refs.A.patientId,
      templateId: refs.A.templateId,
      name: 'Gói trẻ dưới 12 tháng',
      pricingMode: 'SUM_MINUS_DISCOUNT',
      discountPercent: 5,
      maxExtraDiscountPercent: 3,
      subtotalAmount: 2_710_000n,
      basePriceAmount: 2_574_500n,
      totalAmount: 2_574_500n,
      validityMonths: 12,
      confirmedAt: new Date(),
      confirmedBy: SYSTEM_TEST_ACTOR,
      createdBy: SYSTEM_TEST_ACTOR,
      updatedBy: SYSTEM_TEST_ACTOR,
      ...overrides,
    };
  }

  const newCustomerDraft = {
    status: 'DRAFT',
    patientId: null,
    confirmedAt: null,
    confirmedBy: null,
    buyerFullName: 'Nguyễn Bảo An',
    buyerDob: new Date('2026-03-30'),
    buyerGender: 'male',
    buyerGuardianName: 'Nguyễn Văn Bố',
    buyerPhone: '0901234567',
  } as const;

  beforeAll(async () => {
    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();
    fixture = await createTwoTenantFixture(privileged, 'Vaccine pack integrity');
    await seedPermissionCatalog(privileged);
    await seedDefaultRolesForTenant(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    await seedDefaultRolesForTenant(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    branchA = await getDefaultBranchId(privileged, fixture.tenantA.id);
    branchOfTenantB = await getDefaultBranchId(privileged, fixture.tenantB.id);
    refs.A = await seedRefs(fixture.tenantA.id);
    refs.B = await seedRefs(fixture.tenantB.id);
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
  });

  it('gói chờ thanh toán đúng cột + mũi có sản phẩm và giá → tạo được', async () => {
    const pack = await privileged.vaccinePack.create({ data: packData() });
    const item = await privileged.vaccinePackItem.create({
      data: { tenantId: fixture.tenantA.id, packId: pack.id, vaccineId: refs.A.vaccineId, doseNo: 2, drugId: refs.A.drugId, unitPrice: 280_000n, fromTemplate: true, templateDrugId: refs.A.drugId, plannedDate: new Date('2026-12-12'), sortOrder: 0, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR },
    });
    expect(item.packId).toBe(pack.id);
  });

  it('số phiếu trùng trong công ty → từ chối', async () => {
    const packNo = `GT-D${randomUUID().slice(0, 8)}`;
    await privileged.vaccinePack.create({ data: packData({ packNo }) });
    await expect(privileged.vaccinePack.create({ data: packData({ packNo }) })).rejects.toMatchObject({ code: 'P2002' });
  });

  it('nháp khách mới (chưa có hồ sơ, đủ thông tin tạm) → tạo được; thiếu một ô → từ chối', async () => {
    await expect(privileged.vaccinePack.create({ data: packData(newCustomerDraft) })).resolves.toMatchObject({ patientId: null, status: 'DRAFT' });
    await expect(privileged.vaccinePack.create({ data: packData({ ...newCustomerDraft, buyerGuardianName: '  ' }) })).rejects.toThrow(/vaccine_pack_buyer_check/);
  });

  it('gói đã chốt mà không có hồ sơ bệnh nhân → từ chối; có hồ sơ mà còn thông tin tạm → từ chối', async () => {
    await expect(privileged.vaccinePack.create({ data: packData({ ...newCustomerDraft, status: 'PENDING_PAYMENT', confirmedAt: new Date(), confirmedBy: SYSTEM_TEST_ACTOR }) })).rejects.toThrow(/vaccine_pack_buyer_check/);
    await expect(privileged.vaccinePack.create({ data: packData({ buyerPhone: '0901234567' }) })).rejects.toThrow(/vaccine_pack_buyer_check/);
  });

  it('chi nhánh, bệnh nhân hoặc gói mẫu của CÔNG TY KHÁC → từ chối', async () => {
    await expect(privileged.vaccinePack.create({ data: packData({ branchId: branchOfTenantB }) })).rejects.toMatchObject({ code: 'P2003' });
    await expect(privileged.vaccinePack.create({ data: packData({ patientId: refs.B.patientId }) })).rejects.toMatchObject({ code: 'P2003' });
    await expect(privileged.vaccinePack.create({ data: packData({ templateId: refs.B.templateId }) })).rejects.toMatchObject({ code: 'P2003' });
  });

  it('mũi trỏ vắc-xin / sản phẩm của CÔNG TY KHÁC → từ chối', async () => {
    const pack = await privileged.vaccinePack.create({ data: packData() });
    const item = (o: Partial<Prisma.VaccinePackItemUncheckedCreateInput>) =>
      privileged.vaccinePackItem.create({ data: { tenantId: fixture.tenantA.id, packId: pack.id, vaccineId: refs.A.vaccineId, doseNo: 1, fromTemplate: false, sortOrder: 0, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR, ...o } });
    await expect(item({ vaccineId: refs.B.vaccineId })).rejects.toMatchObject({ code: 'P2003' });
    await expect(item({ drugId: refs.B.drugId })).rejects.toMatchObject({ code: 'P2003' });
  });

  it('giá gói không khớp, hạ thêm vượt mức tối đa, gói riêng tính giá cố định → từ chối', async () => {
    await expect(privileged.vaccinePack.create({ data: packData({ totalAmount: 2_500_000n }) })).rejects.toThrow(/vaccine_pack_amount_check/);
    await expect(privileged.vaccinePack.create({ data: packData({ extraDiscountPercent: 4 }) })).rejects.toThrow(/vaccine_pack_discount_check/);
    await expect(privileged.vaccinePack.create({ data: packData({ isCustomized: true, pricingMode: 'FIXED' }) })).rejects.toThrow(/vaccine_pack_customized_pricing_check/);
    // Hạ thêm 3% đúng mức tối đa: 2.574.500 − 77.235 = 2.497.265.
    await expect(privileged.vaccinePack.create({ data: packData({ extraDiscountPercent: 3, extraDiscountAmount: 77_235n, totalAmount: 2_497_265n }) })).resolves.toMatchObject({ totalAmount: 2_497_265n });
  });

  it('mốc chốt / thu / huỷ đi đúng trạng thái', async () => {
    // Đã thu phải có ngày thu + hạn dùng.
    await expect(privileged.vaccinePack.create({ data: packData({ status: 'PAID' }) })).rejects.toThrow(/vaccine_pack_paid_check/);
    await expect(privileged.vaccinePack.create({ data: packData({ status: 'PAID', paidAt: new Date(), expiresOn: new Date('2027-12-12') }) })).resolves.toMatchObject({ status: 'PAID' });
    // Chờ thanh toán phải có mốc chốt.
    await expect(privileged.vaccinePack.create({ data: packData({ confirmedAt: null, confirmedBy: null }) })).rejects.toThrow(/vaccine_pack_confirmed_check/);
    // Huỷ tay thiếu người huỷ/lý do → từ chối; tự huỷ không có người huỷ → được.
    await expect(privileged.vaccinePack.create({ data: packData({ status: 'CANCELLED', cancelledAt: new Date(), cancelSource: 'MANUAL', cancelReason: 'Khách đổi ý' }) })).rejects.toThrow(/vaccine_pack_cancel_check/);
    await expect(privileged.vaccinePack.create({ data: packData({ status: 'CANCELLED', cancelledAt: new Date(), cancelSource: 'AUTO', cancelReason: 'Quá 7 ngày chưa thanh toán' }) })).resolves.toMatchObject({ status: 'CANCELLED' });
    // Nháp khách mới bị huỷ vẫn giữ thông tin tạm.
    await expect(
      privileged.vaccinePack.create({ data: packData({ ...newCustomerDraft, status: 'CANCELLED', cancelledAt: new Date(), cancelSource: 'MANUAL', cancelledBy: SYSTEM_TEST_ACTOR, cancelReason: 'Khách không mua' }) }),
    ).resolves.toMatchObject({ status: 'CANCELLED', patientId: null });
  });

  it('mũi có giá mà chưa chọn sản phẩm → từ chối; cùng mũi hai lần trong gói → từ chối', async () => {
    const pack = await privileged.vaccinePack.create({ data: packData() });
    const base = { tenantId: fixture.tenantA.id, packId: pack.id, vaccineId: refs.A.vaccineId, fromTemplate: false, sortOrder: 0, createdBy: SYSTEM_TEST_ACTOR, updatedBy: SYSTEM_TEST_ACTOR };
    await expect(privileged.vaccinePackItem.create({ data: { ...base, doseNo: 1, unitPrice: 280_000n } })).rejects.toThrow(/vaccine_pack_item_price_check/);
    await privileged.vaccinePackItem.create({ data: { ...base, doseNo: 3 } });
    await expect(privileged.vaccinePackItem.create({ data: { ...base, doseNo: 3 } })).rejects.toMatchObject({ code: 'P2002' });
  });
});
