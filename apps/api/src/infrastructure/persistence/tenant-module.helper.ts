import type { Prisma } from '@prisma/client';
import { MODULE_PACK_IDS, enabledModulePacksSchema, resolveEnabledModulePacks, type ModulePackId } from '@nexamed/shared';
import { writeAuditLog } from './audit-log.helper';

/**
 * Đọc/ghi bảng `tenant_module` ("gói chức năng bổ sung" theo CÔNG TY, docs/DECISIONS.md #341) — đặt ở `infrastructure/persistence` (như `seed-tenant-roles`, `audit-log.helper`)
 * vì cả module `tenant-module` (đọc cho guard + `GET /clinic/modules`), khu quản trị SaaS (bật/tắt) và script cài đặt on-prem đều cần, mà các module không import nhau.
 * Mọi truy vấn lọc `tenantId` tường minh (RLS là lớp thứ hai). Không bao giờ xoá dòng: tắt gói = `is_enabled=false`, bật lại = bật lên cùng dòng.
 */
export async function readEnabledModulePacks(tx: Prisma.TransactionClient, tenantId: string): Promise<ModulePackId[]> {
  const rows = await tx.tenantModule.findMany({ where: { tenantId, deletedAt: null }, select: { moduleCode: true, isEnabled: true } });
  const enabled = resolveEnabledModulePacks(rows);
  // Giữ thứ tự khai báo ở `MODULE_PACK_IDS` để phản hồi/nhật ký ổn định.
  return MODULE_PACK_IDS.filter((id) => enabled.includes(id));
}

/** Đọc danh sách gói từ biến môi trường `a,b` của script cài đặt; rỗng/không đặt = không gói nào. Mã lạ hoặc trùng thì ném lỗi tiếng Việt (script dừng trước khi ghi gì). */
export function parseModulePackList(raw: string | undefined): ModulePackId[] {
  const items = (raw ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter((x) => x !== '');
  const parsed = enabledModulePacksSchema.safeParse(items);
  if (!parsed.success) throw new Error(`TENANT_MODULES không hợp lệ: chỉ nhận ${MODULE_PACK_IDS.join(', ')} (cách nhau bằng dấu phẩy, không trùng).`);
  return parsed.data;
}

export interface SetModulePacksResult {
  before: ModulePackId[];
  after: ModulePackId[];
  changed: boolean;
}

/**
 * Đặt danh sách gói đang bật = `enabled` (gói không có trong danh sách bị tắt). Chỉ ghi dòng thật sự đổi và chỉ ghi `audit_log` khi có thay đổi.
 * `actorId` là người/nhà vận hành thực hiện (script cài đặt dùng UUID hệ thống `00000000-…`, như các script gieo dữ liệu khác).
 */
export async function setTenantModulePacks(
  tx: Prisma.TransactionClient,
  tenantId: string,
  actorId: string,
  enabled: readonly ModulePackId[],
  meta?: { ip?: string | null; userAgent?: string | null },
): Promise<SetModulePacksResult> {
  const before = await readEnabledModulePacks(tx, tenantId);
  const wanted = new Set<ModulePackId>(enabled);
  const existing = await tx.tenantModule.findMany({ where: { tenantId, deletedAt: null } });
  for (const code of MODULE_PACK_IDS) {
    const row = existing.find((r) => r.moduleCode === code);
    const isEnabled = wanted.has(code);
    if (!row) {
      if (isEnabled) await tx.tenantModule.create({ data: { tenantId, moduleCode: code, isEnabled: true, createdBy: actorId, updatedBy: actorId } });
    } else if (row.isEnabled !== isEnabled) {
      await tx.tenantModule.updateMany({
        where: { tenantId, id: row.id, version: row.version },
        data: { isEnabled, version: { increment: 1 }, updatedBy: actorId },
      });
    }
  }
  const after = await readEnabledModulePacks(tx, tenantId);
  const changed = before.length !== after.length || before.some((id, i) => id !== after[i]);
  if (changed) {
    await writeAuditLog(tx, tenantId, {
      actorId,
      action: 'tenant_module.updated',
      entityType: 'tenant_module',
      entityId: tenantId,
      beforeJson: { enabled: before },
      afterJson: { enabled: after },
      ip: meta?.ip,
      userAgent: meta?.userAgent,
    });
  }
  return { before, after, changed };
}
