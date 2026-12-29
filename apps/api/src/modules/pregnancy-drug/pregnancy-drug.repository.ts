import { Injectable } from '@nestjs/common';
import type { PregnancyDrugRule as RuleRow, Prisma } from '@prisma/client';
import type { PregnancyDrugRule } from '@nexamed/core';
import type { CreatePregnancyDrugRuleRequest } from '@nexamed/shared';

export type PregnancyDrugRow = RuleRow & { reviewer: { fullName: string; displayName: string | null } | null };
export type PregnancyDrugWriteData = CreatePregnancyDrugRuleRequest;

const REVIEWER = { reviewer: { select: { fullName: true, displayName: true } } } satisfies Prisma.PregnancyDrugRuleInclude;

/**
 * Chỗ DUY NHẤT gọi Prisma cho `pregnancy_drug_rule` (docs/DECISIONS.md #364). Dữ liệu CHUNG cả công ty; mọi truy vấn lọc `tenant_id`, UPDATE khoá lạc quan bằng `version`.
 * Quy tắc mặc định chỉ đổi được đúng một lần, lúc duyệt.
 */
@Injectable()
export class PregnancyDrugRepository {
  list(tx: Prisma.TransactionClient, tenantId: string): Promise<PregnancyDrugRow[]> {
    return tx.pregnancyDrugRule.findMany({ where: { tenantId, deletedAt: null }, include: REVIEWER, orderBy: [{ label: 'asc' }, { tier: 'asc' }, { id: 'asc' }] });
  }

  /** Còn quy tắc mặc định chờ phòng khám duyệt. */
  async hasPendingDefault(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    return (await tx.pregnancyDrugRule.findFirst({ where: { tenantId, deletedAt: null, tier: 'DEFAULT', approvedAt: null }, select: { id: true } })) !== null;
  }

  /** Quy tắc đang áp dụng: phòng khám tự thêm, hoặc mặc định đã duyệt. */
  async listActiveRules(tx: Prisma.TransactionClient, tenantId: string): Promise<PregnancyDrugRule[]> {
    const rows = await tx.pregnancyDrugRule.findMany({ where: { tenantId, deletedAt: null, OR: [{ tier: 'CLINIC' }, { approvedAt: { not: null } }] }, orderBy: [{ tier: 'desc' }, { id: 'asc' }] });
    return rows.map((r) => ({
      id: r.id,
      tier: r.tier as PregnancyDrugRule['tier'],
      label: r.label,
      names: r.names,
      groupCodes: r.groupCodes,
      trimester1: r.trimester1 as PregnancyDrugRule['trimester1'],
      trimester2: r.trimester2 as PregnancyDrugRule['trimester2'],
      trimester3: r.trimester3 as PregnancyDrugRule['trimester3'],
      breastfeeding: r.breastfeeding as PregnancyDrugRule['breastfeeding'],
      reason: r.reason,
      alternative: r.alternative,
      source: r.source,
    }));
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<PregnancyDrugRow | null> {
    return tx.pregnancyDrugRule.findFirst({ where: { tenantId, id, deletedAt: null }, include: REVIEWER });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: PregnancyDrugWriteData): Promise<PregnancyDrugRow> {
    return tx.pregnancyDrugRule.create({ data: { ...data, tenantId, tier: 'CLINIC', createdBy: actorId, updatedBy: actorId }, include: REVIEWER });
  }

  async update(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: PregnancyDrugWriteData): Promise<number> {
    const result = await tx.pregnancyDrugRule.updateMany({ where: { tenantId, id, tier: 'CLINIC', deletedAt: null, version: expectedVersion }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }

  async softDelete(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const result = await tx.pregnancyDrugRule.updateMany({
      where: { tenantId, id, tier: 'CLINIC', deletedAt: null, version: expectedVersion },
      data: { deletedAt: new Date(), deletedReason: 'Phòng khám xoá quy tắc', updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Duyệt các quy tắc mặc định đang chờ. Bản cũ cùng mã đang áp dụng được thay bằng bản vừa duyệt. */
  async approve(tx: Prisma.TransactionClient, tenantId: string, ids: readonly string[], actorId: string, reviewerId: string, note: string | null): Promise<number> {
    const pending = { tenantId, id: { in: [...ids] }, tier: 'DEFAULT', approvedAt: null, deletedAt: null };
    const rows = await tx.pregnancyDrugRule.findMany({ where: pending, select: { sourceRef: true } });
    await tx.pregnancyDrugRule.updateMany({
      where: { tenantId, tier: 'DEFAULT', deletedAt: null, approvedAt: { not: null }, sourceRef: { in: rows.flatMap((r) => r.sourceRef ?? []) } },
      data: { deletedAt: new Date(), deletedReason: 'Thay bằng bản quy tắc mới đã duyệt', updatedBy: actorId, version: { increment: 1 } },
    });
    const result = await tx.pregnancyDrugRule.updateMany({ where: pending, data: { approvedAt: new Date(), approvedBy: actorId, reviewerId, approvalNote: note, updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }
}
