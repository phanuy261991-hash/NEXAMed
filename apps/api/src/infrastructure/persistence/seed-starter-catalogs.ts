import type { Prisma, PrismaClient, ReferenceCatalogCategory } from '@prisma/client';
import {
  STARTER_ACADEMIC_TITLE_NAMES,
  STARTER_COUNTRY_OF_ORIGIN_NAMES,
  STARTER_EXAM_FORM_ITEMS,
  STARTER_INCOME_EXPENSE_TYPE_ITEMS,
  STARTER_MANUFACTURER_NAMES,
  STARTER_PATIENT_SOURCE_ITEMS,
  STARTER_PRIORITY_REASON_ITEMS,
  STARTER_RECEPTION_TYPE_ITEMS,
  STARTER_SPECIMEN_TYPE_ITEMS,
  STARTER_STAFF_POSITION_NAMES,
  STARTER_STORAGE_LOCATION_NAMES,
  STARTER_TREATMENT_FORM_ITEMS,
  type StarterFixedCodeItem,
} from '@nexamed/core';
import { insertMissing, seedByName } from './seed-reference-catalog';
import { seedTenantStarterClinical } from './seed-starter-clinical';

type SeedClient = Prisma.TransactionClient | PrismaClient;

function fixedCodeRows(tenantId: string, actorId: string, category: ReferenceCatalogCategory, items: readonly StarterFixedCodeItem[]): Prisma.ReferenceCatalogCreateManyInput[] {
  return items.map((item, index) => ({ tenantId, category, code: item.code, name: item.name, sortOrder: index + 1, createdBy: actorId, updatedBy: actorId }));
}

const byName = (names: readonly string[]) => names.map((name) => ({ name }));

/**
 * Dữ liệu mẫu BAN ĐẦU của danh mục nhỏ cho công ty MỚI (chủ dự án chốt 03/12/2026) — nguồn ở `packages/core/src/reference-catalog/starter-seed-data.ts`.
 * CHỈ gọi lúc TẠO công ty (script pilot/dev, Khu quản trị SaaS); `db:seed` KHÔNG gọi nên công ty đang chạy không bị thêm dòng nào.
 * "Tạo nếu thiếu, không ghi đè" (cùng tên/cùng mã thì bỏ qua) nên chạy lại an toàn; mọi dòng sau đó sửa/ẩn/thêm tiếp được qua giao diện. Không nạp mặt hàng có giá.
 */
export async function seedTenantStarterCatalogs(client: SeedClient, tenantId: string, actorId: string): Promise<void> {
  await insertMissing(client, [
    ...fixedCodeRows(tenantId, actorId, 'PATIENT_SOURCE', STARTER_PATIENT_SOURCE_ITEMS),
    ...fixedCodeRows(tenantId, actorId, 'RECEPTION_TYPE', STARTER_RECEPTION_TYPE_ITEMS),
    ...fixedCodeRows(tenantId, actorId, 'EXAM_FORM', STARTER_EXAM_FORM_ITEMS),
    ...fixedCodeRows(tenantId, actorId, 'PRIORITY_REASON', STARTER_PRIORITY_REASON_ITEMS),
    ...fixedCodeRows(tenantId, actorId, 'TREATMENT_FORM', STARTER_TREATMENT_FORM_ITEMS),
  ]);
  // Nhóm mã ngắn tuần tự tự sinh — nạp theo tên (mục cùng tên đã có thì bỏ qua).
  await seedByName(client, tenantId, actorId, 'ACADEMIC_TITLE', byName(STARTER_ACADEMIC_TITLE_NAMES));
  await seedByName(client, tenantId, actorId, 'STAFF_POSITION', byName(STARTER_STAFF_POSITION_NAMES));
  await seedByName(client, tenantId, actorId, 'INCOME_EXPENSE_TYPE', STARTER_INCOME_EXPENSE_TYPE_ITEMS);
  await seedByName(client, tenantId, actorId, 'SPECIMEN_TYPE', STARTER_SPECIMEN_TYPE_ITEMS);
  await seedByName(client, tenantId, actorId, 'STORAGE_LOCATION', byName(STARTER_STORAGE_LOCATION_NAMES));
  await seedByName(client, tenantId, actorId, 'COUNTRY_OF_ORIGIN', byName(STARTER_COUNTRY_OF_ORIGIN_NAMES));
  await seedByName(client, tenantId, actorId, 'MANUFACTURER', byName(STARTER_MANUFACTURER_NAMES));
  await seedTenantStarterClinical(client, tenantId, actorId);
}
