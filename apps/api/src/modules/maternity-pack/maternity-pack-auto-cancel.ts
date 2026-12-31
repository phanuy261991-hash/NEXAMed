import type { PrismaClient } from '@prisma/client';
import { addDaysToDateString, getVietnamDateString, SYSTEM_ACTOR_ID, vietnamDayStartUtc, type ClinicConfigReaderPort } from '@nexamed/core';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import type { InvoiceRepository } from '../billing/invoice.repository';
import type { MaternityPackRepository } from './maternity-pack.repository';

export interface MaternityAutoCancelDeps {
  prisma: PrismaClient;
  unitOfWork: UnitOfWorkService;
  packs: MaternityPackRepository;
  invoices: InvoiceRepository;
  clinicConfig: ClinicConfigReaderPort;
}

/** Bản ghi vừa được thu, sửa hoặc huỷ tay: bỏ qua, transaction của riêng nó lùi. */
class SkipRecord extends Error {}

/** Tự huỷ gói nháp, gói chờ thu và lần đổi chờ thu thêm quá số ngày giữ (docs/DECISIONS.md #369), mỗi bản ghi một transaction. Cùng cách tính ngày với gói tiêm. */
export async function autoCancelMaternityPacks(deps: MaternityAutoCancelDeps, now: Date = new Date()): Promise<{ packs: number; changes: number }> {
  const total = { packs: 0, changes: 0 };
  for (const { id: tenantId } of await deps.prisma.tenant.findMany({ where: { deletedAt: null }, select: { id: true } })) {
    const { maternityPackHoldDays: holdDays } = await deps.clinicConfig.getMaternityPackSettings(tenantId);
    const before = vietnamDayStartUtc(addDaysToDateString(getVietnamDateString(now), 1 - holdDays)!);
    const reason = `Quá ${holdDays} ngày chưa thanh toán`;
    const due = await deps.unitOfWork.runInTenantScope(tenantId, async (tx) => ({ packs: await deps.packs.findHoldExpiredPacks(tx, tenantId, before), changes: await deps.packs.findHoldExpiredChanges(tx, tenantId, before) }));
    for (const pack of due.packs) if (await cancelPack(deps, tenantId, pack, reason, now)) total.packs += 1;
    for (const change of due.changes) if (await cancelChange(deps, tenantId, change, reason, now)) total.changes += 1;
  }
  return total;
}

async function skippable(fn: () => Promise<unknown>): Promise<boolean> {
  try {
    await fn();
    return true;
  } catch (error) {
    if (error instanceof SkipRecord) return false;
    throw error;
  }
}
const mustChange = (count: number): void => {
  if (count === 0) throw new SkipRecord();
};

function cancelPack(deps: MaternityAutoCancelDeps, tenantId: string, pack: { id: string; status: string; version: number }, reason: string, now: Date): Promise<boolean> {
  return skippable(() =>
    deps.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      mustChange(await deps.packs.patch(tx, tenantId, pack.id, pack.version, pack.status, SYSTEM_ACTOR_ID, { status: 'CANCELLED', cancelledAt: now, cancelSource: 'AUTO', cancelReason: reason }));
      if (pack.status === 'PENDING_PAYMENT') mustChange(await deps.invoices.cancelMaternityPackInvoice(tx, tenantId, SYSTEM_ACTOR_ID, { packId: pack.id }));
      await writeAuditLog(tx, tenantId, { actorId: SYSTEM_ACTOR_ID, action: 'maternity_pack.auto_cancelled', entityType: 'maternity_pack', entityId: pack.id, beforeJson: { status: pack.status }, afterJson: { status: 'CANCELLED', reason } });
    }),
  );
}

function cancelChange(deps: MaternityAutoCancelDeps, tenantId: string, change: { id: string; packId: string }, reason: string, now: Date): Promise<boolean> {
  return skippable(() =>
    deps.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const pack = await deps.packs.lock(tx, tenantId, change.packId);
      mustChange(await deps.packs.patchChange(tx, tenantId, change.id, 'PENDING_PAYMENT', SYSTEM_ACTOR_ID, { status: 'CANCELLED', cancelledAt: now, cancelSource: 'AUTO' }));
      mustChange(await deps.invoices.cancelMaternityPackInvoice(tx, tenantId, SYSTEM_ACTOR_ID, { changeId: change.id }));
      mustChange(await deps.packs.patch(tx, tenantId, change.packId, pack!.version, 'PAID', SYSTEM_ACTOR_ID, {}));
      await writeAuditLog(tx, tenantId, { actorId: SYSTEM_ACTOR_ID, action: 'maternity_pack.change_auto_cancelled', entityType: 'maternity_pack', entityId: change.packId, afterJson: { changeId: change.id, reason } });
    }),
  );
}
