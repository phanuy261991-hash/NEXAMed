import { Injectable } from '@nestjs/common';
import type { IngredientDoseRule as RuleRow, Prisma } from '@prisma/client';
import type { IngredientDoseRule } from '@nexamed/core';
import type { CreateIngredientDoseRuleRequest } from '@nexamed/shared';
import { doseRuleColumnsOf, doseRuleFieldsOf } from '../../common/dose-rule-columns';

export type IngredientDoseRow = RuleRow & { reviewer: { fullName: string; displayName: string | null } | null };

const REVIEWER = { reviewer: { select: { fullName: true, displayName: true } } } satisfies Prisma.IngredientDoseRuleInclude;

function toColumns({ names, basisName, source, ...dose }: CreateIngredientDoseRuleRequest) {
  return { names, basisName, source, ...doseRuleColumnsOf(dose), ageToValue: dose.ageTo.value, ageToUnit: dose.ageTo.unit };
}

export const toCoreIngredientDoseRule = (row: RuleRow): IngredientDoseRule => ({ ...doseRuleFieldsOf(row), id: row.id, label: '', tier: row.tier as IngredientDoseRule['tier'], names: row.names, basisName: row.basisName });

/**
 * Chỗ DUY NHẤT gọi Prisma cho `ingredient_dose_rule` (docs/DECISIONS.md #366). Dữ liệu CHUNG cả công ty; mọi truy vấn lọc `tenant_id`, UPDATE khoá lạc quan bằng `version`.
 * Quy tắc mặc định chỉ đổi được đúng một lần, lúc duyệt.
 */
@Injectable()
export class IngredientDoseRepository {
  async list(tx: Prisma.TransactionClient, tenantId: string): Promise<IngredientDoseRow[]> {
    const rows = await tx.ingredientDoseRule.findMany({ where: { tenantId, deletedAt: null }, include: REVIEWER, orderBy: [{ basisName: 'asc' }, { id: 'asc' }] });
    const key = (r: IngredientDoseRow): string => r.names.join(' ').toLocaleLowerCase('vi');
    const youngestFirst = (r: IngredientDoseRow): number => (r.ageFromValue ?? 0) * { DAY: 1, MONTH: 30, YEAR: 365 }[r.ageFromUnit ?? 'DAY'];
    return rows.sort((x, y) => key(x).localeCompare(key(y), 'vi') || youngestFirst(x) - youngestFirst(y));
  }

  /** Còn quy tắc mặc định chờ phòng khám duyệt. */
  async hasPendingDefault(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    return (await tx.ingredientDoseRule.findFirst({ where: { tenantId, deletedAt: null, tier: 'DEFAULT', approvedAt: null }, select: { id: true } })) !== null;
  }

  /** Quy tắc đang áp dụng: phòng khám tự thêm, hoặc mặc định đã duyệt. */
  async listActiveRules(tx: Prisma.TransactionClient, tenantId: string): Promise<IngredientDoseRule[]> {
    const rows = await tx.ingredientDoseRule.findMany({ where: { tenantId, deletedAt: null, OR: [{ tier: 'CLINIC' }, { approvedAt: { not: null } }] }, orderBy: { id: 'asc' } });
    return rows.map(toCoreIngredientDoseRule);
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<IngredientDoseRow | null> {
    return tx.ingredientDoseRule.findFirst({ where: { tenantId, id, deletedAt: null }, include: REVIEWER });
  }

  create(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: CreateIngredientDoseRuleRequest): Promise<IngredientDoseRow> {
    return tx.ingredientDoseRule.create({ data: { ...toColumns(data), tenantId, tier: 'CLINIC', createdBy: actorId, updatedBy: actorId }, include: REVIEWER });
  }

  async update(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: CreateIngredientDoseRuleRequest): Promise<number> {
    const result = await tx.ingredientDoseRule.updateMany({ where: { tenantId, id, tier: 'CLINIC', deletedAt: null, version: expectedVersion }, data: { ...toColumns(data), updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }

  async softDelete(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const result = await tx.ingredientDoseRule.updateMany({
      where: { tenantId, id, tier: 'CLINIC', deletedAt: null, version: expectedVersion },
      data: { deletedAt: new Date(), deletedReason: 'Phòng khám xoá quy tắc', updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Duyệt các quy tắc mặc định đang chờ. Bản cũ cùng mã đang áp dụng được thay bằng bản vừa duyệt. */
  async approve(tx: Prisma.TransactionClient, tenantId: string, ids: readonly string[], actorId: string, reviewerId: string, note: string | null): Promise<number> {
    const pending = { tenantId, id: { in: [...ids] }, tier: 'DEFAULT', approvedAt: null, deletedAt: null };
    const rows = await tx.ingredientDoseRule.findMany({ where: pending, select: { sourceRef: true } });
    await tx.ingredientDoseRule.updateMany({
      where: { tenantId, tier: 'DEFAULT', deletedAt: null, approvedAt: { not: null }, sourceRef: { in: rows.flatMap((r) => r.sourceRef ?? []) } },
      data: { deletedAt: new Date(), deletedReason: 'Thay bằng bản quy tắc mới đã duyệt', updatedBy: actorId, version: { increment: 1 } },
    });
    const result = await tx.ingredientDoseRule.updateMany({ where: pending, data: { approvedAt: new Date(), approvedBy: actorId, reviewerId, approvalNote: note, updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }
}
