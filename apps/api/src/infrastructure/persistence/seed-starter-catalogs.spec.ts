import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PrismaClient } from '@prisma/client';
import { createTwoTenantFixture, SYSTEM_TEST_ACTOR, type TwoTenantFixture } from '../../testing/tenant-fixture';
import { seedTenantDefaultCatalogs } from './seed-tenant-catalogs';
import { seedTenantStarterCatalogs } from './seed-starter-catalogs';

/**
 * Dữ liệu mẫu ban đầu của danh mục nhỏ (chủ dự án chốt 03/12/2026): chỉ công ty MỚI nhận; `db:seed` (seedTenantDefaultCatalogs) KHÔNG thêm
 * dòng nào cho công ty đang chạy; chạy lại không trùng, không hồi sinh/ghi đè chỉnh sửa; không đụng công ty khác.
 */
describe('seedTenantStarterCatalogs — dữ liệu mẫu ban đầu', () => {
  let privileged: PrismaClient;
  let fixture: TwoTenantFixture;
  /** Dòng danh mục fixture tạo sẵn cho mỗi tenant (đường dùng thuốc), không phải do hàm nạp dữ liệu mẫu. */
  let fixtureRows: number;

  beforeAll(async () => {
    privileged = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    await privileged.$connect();
    fixture = await createTwoTenantFixture(privileged, 'SeedStarter');
    fixtureRows = await privileged.referenceCatalog.count({ where: { tenantId: fixture.tenantB.id } });
  });

  afterAll(async () => {
    await fixture.cleanup();
    await privileged.$disconnect();
  });

  const count = (tenantId: string, category: string) => privileged.referenceCatalog.count({ where: { tenantId, category: category as never } });

  it('db:seed (bản mặc định) KHÔNG nạp dữ liệu mẫu ban đầu', async () => {
    await seedTenantDefaultCatalogs(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);
    for (const category of ['PATIENT_SOURCE', 'EXAM_FORM', 'PRIORITY_REASON', 'MANUFACTURER', 'SPECIMEN_TYPE', 'ACADEMIC_TITLE']) {
      expect(await count(fixture.tenantA.id, category)).toBe(0);
    }
  });

  it('nạp đủ danh mục nhỏ cho công ty mới, công ty còn lại không bị đụng', async () => {
    await seedTenantStarterCatalogs(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);

    expect(await count(fixture.tenantA.id, 'PATIENT_SOURCE')).toBe(13);
    expect(await count(fixture.tenantA.id, 'EXAM_FORM')).toBe(15);
    expect(await count(fixture.tenantA.id, 'PRIORITY_REASON')).toBe(12);
    expect(await count(fixture.tenantA.id, 'RECEPTION_TYPE')).toBe(4);
    expect(await count(fixture.tenantA.id, 'MANUFACTURER')).toBe(120);
    expect(await count(fixture.tenantA.id, 'ACADEMIC_TITLE')).toBe(10);
    expect(await count(fixture.tenantA.id, 'STAFF_POSITION')).toBe(11);
    expect(await count(fixture.tenantA.id, 'STORAGE_LOCATION')).toBe(4);
    expect(await count(fixture.tenantA.id, 'COUNTRY_OF_ORIGIN')).toBe(12);
    // Hình thức điều trị KHÔNG nạp (chờ danh mục chính thức của Bộ Y tế).
    expect(await count(fixture.tenantA.id, 'TREATMENT_FORM')).toBe(0);

    const manufacturers = await privileged.referenceCatalog.findMany({ where: { tenantId: fixture.tenantA.id, category: 'MANUFACTURER' }, orderBy: { sortOrder: 'asc' } });
    expect(manufacturers[0]).toMatchObject({ code: 'HS00001', name: 'DHG Pharma (Công ty Cổ phần Dược Hậu Giang)', isActive: true });
    expect(manufacturers[119]).toMatchObject({ code: 'HS00120', name: 'Mundipharma' });

    const specimens = await privileged.referenceCatalog.findMany({ where: { tenantId: fixture.tenantA.id, category: 'SPECIMEN_TYPE' }, orderBy: { sortOrder: 'asc' } });
    expect(specimens[0]).toMatchObject({ code: 'MB00001', name: 'Máu toàn phần', capColor: 'PURPLE' });

    const expenseTypes = await privileged.referenceCatalog.findMany({ where: { tenantId: fixture.tenantA.id, category: 'INCOME_EXPENSE_TYPE', direction: { not: null } } });
    expect(expenseTypes.filter((t) => t.direction === 'INCOME').map((t) => t.name)).toEqual(['Thu khác']);
    expect(expenseTypes.filter((t) => t.direction === 'EXPENSE')).toHaveLength(7);

    expect(await privileged.referenceCatalog.count({ where: { tenantId: fixture.tenantB.id } })).toBe(fixtureRows);
  });

  it('chạy lại không tạo trùng và KHÔNG hồi sinh/ghi đè chỉnh sửa của công ty', async () => {
    await privileged.referenceCatalog.updateMany({ where: { tenantId: fixture.tenantA.id, category: 'PATIENT_SOURCE', code: 'TIKTOK' }, data: { isActive: false, name: 'TikTok (đã đổi)' } });
    await privileged.referenceCatalog.updateMany({ where: { tenantId: fixture.tenantA.id, category: 'MANUFACTURER', code: 'HS00002' }, data: { isActive: false } });
    const before = await privileged.referenceCatalog.count({ where: { tenantId: fixture.tenantA.id } });

    await seedTenantStarterCatalogs(privileged, fixture.tenantA.id, SYSTEM_TEST_ACTOR);

    expect(await privileged.referenceCatalog.count({ where: { tenantId: fixture.tenantA.id } })).toBe(before);
    const tiktok = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category: 'PATIENT_SOURCE', code: 'TIKTOK' } });
    expect(tiktok).toMatchObject({ isActive: false, name: 'TikTok (đã đổi)' });
    const traphaco = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantA.id, category: 'MANUFACTURER', code: 'HS00002' } });
    expect(traphaco.isActive).toBe(false);
  });

  it('hai công ty nạp riêng không lẫn mã tuần tự của nhau', async () => {
    await seedTenantStarterCatalogs(privileged, fixture.tenantB.id, SYSTEM_TEST_ACTOR);
    const first = await privileged.referenceCatalog.findFirstOrThrow({ where: { tenantId: fixture.tenantB.id, category: 'MANUFACTURER' }, orderBy: { sortOrder: 'asc' } });
    expect(first.code).toBe('HS00001');
    expect(await count(fixture.tenantB.id, 'MANUFACTURER')).toBe(120);
    expect(await count(fixture.tenantA.id, 'MANUFACTURER')).toBe(120);
  });
});
