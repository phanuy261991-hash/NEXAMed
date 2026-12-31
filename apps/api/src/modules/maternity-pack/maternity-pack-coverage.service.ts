import { ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { countByMaternityService, getVietnamDateString, maternityServiceKey, pickMaternityItems, type MaternityCoverContext, type MaternityCoverLine, type MaternityPackPlan } from '@nexamed/core';
import type { MaternityPackCoveredLine } from '@nexamed/shared';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import { episodeState, gestationalDays, stageOf, usedByItem } from './maternity-pack-detail';
import { MaternityPackRepository, serviceOf, type MaternityPackRow, type MaternityUsageCreate, type MaternityUsageRow } from './maternity-pack.repository';

const sourceOf = (u: MaternityUsageRow) => (u.sourceServiceItemId ?? u.sourceOrderItemId)!;

/**
 * Trừ và trả lượt gói thai sản (docs/DECISIONS.md #369), chạy trong transaction của nơi gọi. Khoá gói trước khi đếm nên hai máy cùng tiếp nhận không trừ quá số lượt. Một dòng dịch vụ
 * hoặc được gói trả trọn, hoặc thu lẻ trọn.
 */
@Injectable()
export class MaternityPackCoverageService {
  constructor(private readonly repository: MaternityPackRepository) {}

  async cover(tx: Prisma.TransactionClient, ctx: MaternityCoverContext, lines: readonly MaternityCoverLine[]): Promise<ReadonlySet<string>> {
    const covered = new Set<string>();
    if (lines.length === 0) return covered;
    const today = getVietnamDateString();
    const pack = (await this.repository.listPaidOfPatient(tx, ctx.tenantId, ctx.patientId, true)).find((p) => stageOf(p, today) === 'ACTIVE');
    if (!pack) return covered;

    const episode = episodeState(pack.careEpisode);
    const gestDays = gestationalDays(episode, today);
    const used = usedByItem(pack);
    const items = pack.items.map((i, n) => ({ ...serviceOf(i), id: i.id, fromWeek: i.fromWeek, toWeek: i.toWeek, postpartum: i.isPostpartum, quantity: i.quantity, used: used[n]! }));
    const reserved = this.leftAfterPendingChange(pack);
    const usages: MaternityUsageCreate[] = [];
    const counts = { used: 0, charged: 0 };

    for (const line of lines) {
      const key = maternityServiceKey(line);
      const candidates = items.filter((i) => maternityServiceKey(i) === key);
      const picked = pickMaternityItems(candidates, line.quantity, gestDays, episode?.delivered ?? false);
      if (!picked || line.quantity > (reserved?.get(key) ?? (reserved ? 0 : line.quantity))) continue;
      const base = { packId: pack.id, encounterId: ctx.encounterId, source: line.source, sourceId: line.sourceId, listPrice: line.listPrice };
      if (line.optOutReason) {
        usages.push({ ...base, itemId: picked[0]!, chargedReason: line.optOutReason });
        counts.charged += line.quantity;
        continue;
      }
      for (const itemId of picked) {
        items.find((i) => i.id === itemId)!.used += 1;
        usages.push({ ...base, itemId });
      }
      reserved?.set(key, reserved.get(key)! - line.quantity);
      counts.used += line.quantity;
      covered.add(line.sourceId);
    }
    if (counts.charged > 0 && (await findScopesForUserPermission(tx, ctx.tenantId, ctx.actorId, 'maternity_pack', 'sell')).length === 0) {
      throw new ForbiddenException({ code: 'PERMISSION_DENIED', message: 'Bạn không có quyền chuyển dịch vụ trong gói thai sản sang thu lẻ.' });
    }
    if (usages.length === 0) return covered;
    await this.repository.createUsages(tx, ctx.tenantId, ctx.actorId, usages);
    for (const [action, count] of [['maternity_pack.used', counts.used], ['maternity_pack.usage_charged', counts.charged]] as const) {
      if (count > 0) await writeAuditLog(tx, ctx.tenantId, { actorId: ctx.actorId, action, entityType: 'maternity_pack', entityId: pack.id, afterJson: { encounterId: ctx.encounterId, count }, ip: ctx.ip, userAgent: ctx.userAgent });
    }
    return covered;
  }

  async releaseSources(tx: Prisma.TransactionClient, tenantId: string, sourceIds: readonly string[], actorId: string): Promise<void> {
    if (sourceIds.length === 0) return;
    await this.release(tx, tenantId, await this.repository.listHeldOfSources(tx, tenantId, sourceIds), actorId);
  }

  async releaseCancelledEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string): Promise<void> {
    const held = await this.repository.listHeldOfEncounter(tx, tenantId, encounterId);
    await this.release(tx, tenantId, held.filter((u) => u.pack.status === 'PAID' && (!u.orderItem || u.orderItem.status === 'CANCELLED')), actorId);
  }

  private async release(tx: Prisma.TransactionClient, tenantId: string, held: readonly { id: string; packId: string }[], actorId: string): Promise<void> {
    if (held.length === 0) return;
    await this.repository.releaseUsages(tx, tenantId, held.map((u) => u.id), actorId, 'CANCELLED', null);
    for (const packId of new Set(held.map((u) => u.packId))) {
      await writeAuditLog(tx, tenantId, { actorId, action: 'maternity_pack.usage_released', entityType: 'maternity_pack', entityId: packId, afterJson: { count: held.filter((u) => u.packId === packId).length } });
    }
  }

  /** Gom các lượt của một dòng dịch vụ thành một dòng, kèm "lượt thứ mấy". */
  async listCovered(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<MaternityPackCoveredLine[]> {
    const usages = await this.repository.listHeldOfEncounter(tx, tenantId, encounterId);
    const packs = new Map<string, MaternityPackRow>();
    for (const id of new Set(usages.map((u) => u.packId))) packs.set(id, (await this.repository.findById(tx, tenantId, id))!);
    const lines = new Map<string, MaternityPackCoveredLine>();
    for (const u of usages) {
      const pack = packs.get(u.packId)!;
      const key = maternityServiceKey(serviceOf(u.item));
      const ordinal = pack.usages.filter((x) => maternityServiceKey(serviceOf(x.item)) === key).findIndex((x) => x.id === u.id) + 1;
      const price = u.listPrice === null ? null : Number(u.listPrice);
      const line = lines.get(sourceOf(u));
      if (line) {
        line.quantity += 1;
        line.ordinal = Math.max(line.ordinal, ordinal);
        line.listAmount = line.listAmount === null || price === null ? null : line.listAmount + price;
        continue;
      }
      lines.set(sourceOf(u), {
        usageId: u.id,
        source: u.sourceServiceItemId ? 'SERVICE_ITEM' : 'ORDER_ITEM',
        sourceId: sourceOf(u),
        packId: pack.id,
        packNo: pack.packNo,
        packName: pack.name,
        name: u.item.name,
        quantity: 1,
        listAmount: price,
        ordinal,
        total: pack.items.filter((i) => maternityServiceKey(serviceOf(i)) === key).reduce((sum, i) => sum + i.quantity, 0),
        fromWeek: u.item.fromWeek,
        toWeek: u.item.toWeek,
        postpartum: u.item.isPostpartum,
        releasable: u.orderItem?.status === 'ORDERED',
      });
    }
    return [...lines.values()];
  }

  /** Đang chờ thu thêm để đổi: lượt dùng trong lúc chờ không được vượt số lượt của gói sau khi đổi, nếu không thu tiền xong sẽ không áp được. */
  private leftAfterPendingChange(pack: MaternityPackRow): Map<string, number> | null {
    const change = pack.changes[0];
    if (!change) return null;
    const plan = change.planJson as unknown as MaternityPackPlan;
    const left = countByMaternityService(plan.items, (i) => plan.items[i]!.quantity);
    for (const u of pack.usages) {
      const key = maternityServiceKey(serviceOf(u.item));
      left.set(key, (left.get(key) ?? 0) - 1);
    }
    return left;
  }
}
