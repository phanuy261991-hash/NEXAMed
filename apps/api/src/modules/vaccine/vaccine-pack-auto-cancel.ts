import type { PrismaClient } from '@prisma/client';
import { addDaysToDateString, getVietnamDateString, SYSTEM_ACTOR_ID, vietnamDayStartUtc, type ClinicConfigReaderPort } from '@nexamed/core';
import type { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { InvoiceRepository } from '../billing/invoice.repository';
import type { VaccinePackRepository } from './vaccine-pack.repository';

export interface VaccinePackAutoCancelDeps {
  prisma: PrismaClient;
  unitOfWork: UnitOfWorkService;
  packs: VaccinePackRepository;
  invoices: InvoiceRepository;
  clinicConfig: ClinicConfigReaderPort;
}

/** Bản ghi vừa đổi trạng thái (thu tiền, sửa, huỷ tay) trong lúc job chạy — bỏ qua, transaction của bản ghi đó lùi. */
class SkipRecord extends Error {}

/**
 * Mốc tự huỷ (#341 mục 6): bản ghi có mốc (lần lưu nháp cuối / lúc chốt / lúc đổi sản phẩm) TRƯỚC 0 giờ (giờ Việt Nam) của ngày `hôm nay − số ngày giữ + 1`
 * thì đã tới ngày tự huỷ ghi trên màn (`ngày của mốc + số ngày giữ` ≤ hôm nay).
 */
export function vaccinePackHoldBoundary(now: Date, holdDays: number): Date {
  return vietnamDayStartUtc(addDaysToDateString(getVietnamDateString(now), 1 - holdDays)!);
}

/**
 * Tự huỷ gói tiêm chưa thu (docs/DECISIONS.md #341 mục 6) cho MỌI công ty: gói nháp / chờ thu quá số ngày giữ (hoá đơn chờ thu ở Thu ngân huỷ theo) và lần đổi sản phẩm
 * chờ thu thêm quá cùng số ngày (phiếu thu thêm huỷ, mũi giữ sản phẩm cũ). Số ngày giữ đọc qua port TRƯỚC transaction; mỗi gói / mỗi phiếu thu thêm một transaction riêng
 * để một bản ghi vừa được thu tiền không chặn các bản ghi khác. Không xoá cứng; người huỷ để trống, nguồn `AUTO`, nhật ký ghi người thao tác "Hệ thống".
 */
export async function autoCancelVaccinePacksForAllTenants(deps: VaccinePackAutoCancelDeps, now: Date = new Date()): Promise<{ packs: number; changes: number }> {
  const tenants = await deps.prisma.tenant.findMany({ where: { deletedAt: null }, select: { id: true } });
  const total = { packs: 0, changes: 0 };
  for (const tenant of tenants) {
    const result = await autoCancelForTenant(deps, tenant.id, now);
    total.packs += result.packs;
    total.changes += result.changes;
  }
  return total;
}

export async function autoCancelForTenant(deps: VaccinePackAutoCancelDeps, tenantId: string, now: Date): Promise<{ packs: number; changes: number }> {
  const { vaccinePackHoldDays: holdDays } = await deps.clinicConfig.getVaccinationSettings(tenantId);
  const before = vaccinePackHoldBoundary(now, holdDays);
  const reason = `Quá ${holdDays} ngày chưa thanh toán`;
  const { duePacks, dueChanges } = await deps.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
    duePacks: await deps.packs.findHoldExpiredPacks(tx, tenantId, before),
    dueChanges: await deps.packs.findHoldExpiredChanges(tx, tenantId, before),
  }));

  let packs = 0;
  for (const pack of duePacks) {
    if (await runOrSkip(() => cancelPack(deps, tenantId, pack, reason, holdDays, now))) packs += 1;
  }

  let changes = 0;
  const handled = new Set<string>();
  for (const change of dueChanges) {
    if (handled.has(change.id)) continue;
    const cancelled = await runOrSkip(() => cancelChangeInvoice(deps, tenantId, change, reason, now));
    for (const id of cancelled ?? [change.id]) handled.add(id);
    changes += cancelled?.length ?? 0;
  }
  return { packs, changes };
}

async function runOrSkip<T>(fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (error) {
    if (error instanceof SkipRecord) return null;
    throw error;
  }
}

function cancelPack(deps: VaccinePackAutoCancelDeps, tenantId: string, pack: { id: string; status: string; version: number }, reason: string, holdDays: number, now: Date): Promise<true> {
  return deps.unitOfWork.runInTenantScope(tenantId, async (tx) => {
    if ((await deps.packs.cancelAuto(tx, tenantId, pack.id, pack.version, SYSTEM_ACTOR_ID, reason, now)) === 0) throw new SkipRecord();
    if (pack.status === 'PENDING_PAYMENT' && (await deps.invoices.cancelVaccinePackInvoice(tx, tenantId, SYSTEM_ACTOR_ID, pack.id)) === 0) throw new SkipRecord();
    await writeAuditLog(tx, tenantId, {
      actorId: SYSTEM_ACTOR_ID,
      action: 'vaccine_pack.auto_cancelled',
      entityType: 'vaccine_pack',
      entityId: pack.id,
      beforeJson: { status: pack.status },
      afterJson: { status: 'CANCELLED', reason, holdDays },
    });
    return true as const;
  });
}

/** Huỷ phiếu thu thêm của lần đổi cùng mọi lần đổi chung phiếu; trả các id lần đổi đã huỷ. */
function cancelChangeInvoice(deps: VaccinePackAutoCancelDeps, tenantId: string, change: { id: string; packId: string }, reason: string, now: Date): Promise<string[]> {
  return deps.unitOfWork.runInTenantScope(tenantId, async (tx) => {
    const invoice = await deps.invoices.findVaccinePackChangeInvoice(tx, tenantId, change.id);
    if (!invoice || invoice.status !== 'UNPAID') throw new SkipRecord();
    if ((await deps.invoices.cancelVaccinePackChangeInvoice(tx, tenantId, SYSTEM_ACTOR_ID, invoice.id)) === 0) throw new SkipRecord();
    const cancelled = await deps.packs.cancelPendingChanges(tx, tenantId, { ids: invoice.changeIds }, { source: 'AUTO', by: null, reason, at: now }, SYSTEM_ACTOR_ID);
    if (cancelled !== invoice.changeIds.length) throw new SkipRecord();
    await deps.packs.bumpVersion(tx, tenantId, change.packId, SYSTEM_ACTOR_ID);
    await writeAuditLog(tx, tenantId, {
      actorId: SYSTEM_ACTOR_ID,
      action: 'vaccine_pack.product_change_auto_cancelled',
      entityType: 'vaccine_pack',
      entityId: change.packId,
      afterJson: { changeIds: invoice.changeIds, invoiceId: invoice.id, reason },
    });
    return invoice.changeIds;
  });
}
