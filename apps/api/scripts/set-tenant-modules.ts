import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import { seedTenantBytVaccines } from '../src/infrastructure/persistence/seed-byt-vaccines';
import { parseModulePackList, readEnabledModulePacks, setTenantModulePacks } from '../src/infrastructure/persistence/tenant-module.helper';

/**
 * Đổi "gói chức năng bổ sung" của MỘT công ty đã cài (docs/DECISIONS.md #341) — dùng cho chế độ "Cấu hình gói" của trình cài đặt và cho kỹ thuật viên.
 * Không cài lại, không đụng dữ liệu: tắt gói chỉ ẩn chức năng. Chạy bằng role đặc quyền (MIGRATE_DATABASE_URL) như `seed-pilot-tenant.ts`.
 *
 * Dùng: TENANT_ID="<uuid>" TENANT_MODULES="vaccination" pnpm --filter @nexamed/api run db:set-tenant-modules
 * `TENANT_MODULES` rỗng = tắt hết gói bổ sung. Chỉ dòng thật sự đổi mới ghi nhật ký (`audit_log`).
 * `TENANT_MODULES_ACTION=show` = chỉ ĐỌC gói đang bật, không ghi gì (trình cài đặt dùng để hiện trạng thái hiện tại).
 * Dòng đầu ra máy đọc được cho trình cài đặt: `NEXAMED_RESULT {"tenantId":…,"before":[…],"after":[…]}`.
 */
const SYSTEM_ACTOR = '00000000-0000-0000-0000-000000000000';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function main(): Promise<void> {
  const tenantId = process.env.TENANT_ID?.trim() ?? '';
  if (!UUID_RE.test(tenantId)) throw new Error('Thiếu hoặc sai TENANT_ID (cần mã công ty dạng UUID).');
  const showOnly = process.env.TENANT_MODULES_ACTION?.trim() === 'show';
  const modules = showOnly ? [] : parseModulePackList(process.env.TENANT_MODULES);

  const url = process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL;
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  try {
    const tenant = await prisma.tenant.findFirst({ where: { id: tenantId, deletedAt: null }, select: { id: true } });
    if (!tenant) throw new Error('Không tìm thấy công ty với TENANT_ID này.');
    if (showOnly) {
      const current = await readEnabledModulePacks(prisma, tenantId);
      console.log(`NEXAMED_RESULT ${JSON.stringify({ tenantId, before: current, after: current })}`);
      return;
    }
    const result = await prisma.$transaction(async (tx) => {
      const changed = await setTenantModulePacks(tx, tenantId, SYSTEM_ACTOR, modules);
      // Gói Tiêm chủng đang bật (kể cả lần chạy không đổi gì): nạp lịch BYT còn thiếu — an toàn khi chạy lại.
      const seeded = changed.after.includes('vaccination') ? await seedTenantBytVaccines(tx, tenantId, SYSTEM_ACTOR) : 0;
      return { ...changed, seeded };
    });
    if (result.seeded > 0) console.log(`✓ Đã nạp ${result.seeded} vắc-xin theo lịch tiêm chủng mở rộng của BYT (Thông tư 10/2024/TT-BYT).`);
    console.log(result.changed ? `✓ Đã đổi gói: [${result.before.join(', ')}] → [${result.after.join(', ')}]` : `✓ Không có gì thay đổi (đang bật: [${result.after.join(', ')}]).`);
    console.log(`NEXAMED_RESULT ${JSON.stringify({ tenantId, before: result.before, after: result.after })}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error('\n✗ Đổi gói chức năng thất bại:', err instanceof Error ? err.message : err);
  process.exit(1);
});
