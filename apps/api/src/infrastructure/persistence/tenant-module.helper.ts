import type { Prisma } from '@prisma/client';
import { getVietnamDateString, maternityPackStage, ModulePackInUseError, ServiceModuleNotEnabledError } from '@nexamed/core';
import { MODULE_PACK_IDS, SERVICE_KIND_MODULE_PACK, enabledModulePacksSchema, isServiceKindEnabled, modulePackLabel, resolveEnabledModulePacks, type MaternityPackStatus, type ModulePackId, type TechnicalServiceKind } from '@nexamed/shared';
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

/** Mọi dịch vụ làm tại phòng khám trong `services` phải thuộc gói đang bật (#378); dịch vụ đầu tiên không thuộc thì ném lỗi nêu tên dịch vụ và tên gói. */
export async function assertServicesInEnabledPacks(tx: Prisma.TransactionClient, tenantId: string, services: readonly { name: string; serviceKind: TechnicalServiceKind }[]): Promise<void> {
  if (services.length === 0) return;
  const enabled = await readEnabledModulePacks(tx, tenantId);
  const blocked = services.find((s) => !isServiceKindEnabled(s.serviceKind, enabled));
  if (blocked) throw new ServiceModuleNotEnabledError(blocked.name, modulePackLabel(SERVICE_KIND_MODULE_PACK[blocked.serviceKind]!));
}

/** Gói Xét nghiệm / Hình ảnh còn phiếu chưa trả kết quả (kể cả kết quả đang đính chính) hoặc gói thai sản còn lượt dùng thì không tắt được. Tính mọi chi nhánh của công ty. */
async function assertPackNotInUse(tx: Prisma.TransactionClient, tenantId: string, packId: ModulePackId): Promise<void> {
  const kinds = (Object.keys(SERVICE_KIND_MODULE_PACK) as TechnicalServiceKind[]).filter((k) => SERVICE_KIND_MODULE_PACK[k] === packId);
  if (kinds.length === 0) return;
  const openOrders = await tx.clinicalOrder.count({
    where: {
      tenantId,
      deletedAt: null,
      encounter: { status: { notIn: ['CANCELLED', 'NO_SHOW'] } },
      items: {
        some: {
          deletedAt: null,
          performance: 'IN_HOUSE',
          technicalService: { serviceKind: { in: kinds } },
          OR: [{ status: { in: ['ORDERED', 'IN_PROGRESS', 'RESULTED'] } }, { status: 'COMPLETED', results: { some: { deletedAt: null, signedAt: null } } }],
        },
      },
    },
  });
  const packs = await tx.maternityPack.findMany({
    where: { tenantId, deletedAt: null, status: { in: ['PENDING_PAYMENT', 'PAID'] }, items: { some: { deletedAt: null, technicalService: { serviceKind: { in: kinds } } } } },
    select: {
      status: true,
      careEpisode: { select: { dueDate: true, closedOn: true, outcome: true } },
      items: {
        where: { deletedAt: null, technicalService: { serviceKind: { in: kinds } } },
        select: { quantity: true, usages: { where: { deletedAt: null, releasedAt: null }, select: { id: true } } },
      },
    },
  });
  const today = getVietnamDateString();
  const day = (d: Date | null) => d && d.toISOString().slice(0, 10);
  const openPacks = packs.filter((p) => {
    const remaining = p.items.reduce((sum, i) => sum + i.quantity - i.usages.length, 0);
    const e = p.careEpisode;
    const episode = e && { dueDate: day(e.dueDate), closedOn: day(e.closedOn), delivered: e.closedOn !== null && (e.outcome === 'TERM' || e.outcome === 'PRETERM') };
    return remaining > 0 && ['PENDING_PAYMENT', 'ACTIVE'].includes(maternityPackStage(p.status as MaternityPackStatus, episode, today, remaining));
  }).length;
  if (openOrders > 0 || openPacks > 0) throw new ModulePackInUseError(modulePackLabel(packId), openOrders, openPacks);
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
 * Đặt danh sách gói đang bật = `enabled` (gói không có trong danh sách bị tắt; còn việc dở dang thì ném `ModulePackInUseError`, không đổi gì). Chỉ ghi dòng thật sự đổi và chỉ ghi `audit_log` khi có thay đổi.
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
      if (!isEnabled) await assertPackNotInUse(tx, tenantId, code);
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
