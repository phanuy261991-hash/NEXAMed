import { Injectable } from '@nestjs/common';
import type { DrugInteraction, Prisma } from '@prisma/client';
import type { InteractionRule } from '@nexamed/core';

export interface DrugInteractionWriteData {
  sideALabel: string;
  sideANames: string[];
  sideAGroupCodes: string[];
  sideBLabel: string;
  sideBNames: string[];
  sideBGroupCodes: string[];
  severity: 'CONTRAINDICATED' | 'CAUTION';
  mechanism?: string | null;
  consequence?: string | null;
  management?: string | null;
}

/** Dòng DB → quy tắc cho hàm thuần `findDrugInteractions` (@nexamed/core). */
export function toInteractionRule(row: DrugInteraction): InteractionRule {
  return {
    id: row.id,
    tier: row.tier as InteractionRule['tier'],
    severity: row.severity as InteractionRule['severity'],
    conditional: row.conditional,
    a: { label: row.sideALabel, names: row.sideANames, groupCodes: row.sideAGroupCodes },
    b: { label: row.sideBLabel, names: row.sideBNames, groupCodes: row.sideBGroupCodes },
    mechanism: row.mechanism,
    consequence: row.consequence,
    management: row.management,
  };
}

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `drug_interaction` (docs/DECISIONS.md #338). Dữ liệu CHUNG cả công ty (không `branch_id`);
 * mọi truy vấn lọc `tenant_id` tường minh, bản ghi đã xoá mềm (`deleted_at`) không bao giờ trả ra. Mọi UPDATE khoá lạc quan
 * bằng `version` và trả `count` (0 = lệch version hoặc không còn bản ghi — service phân biệt qua `findById`).
 */
@Injectable()
export class DrugInteractionRepository {
  list(tx: Prisma.TransactionClient, tenantId: string): Promise<DrugInteraction[]> {
    return tx.drugInteraction.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: [{ tier: 'asc' }, { sideALabel: 'asc' }, { sideBLabel: 'asc' }, { id: 'asc' }],
    });
  }

  /** Quy tắc ĐANG BẬT (chưa tạm tắt, chưa xoá) — dùng khi kiểm tương tác lúc kê đơn. */
  async listActiveRules(tx: Prisma.TransactionClient, tenantId: string): Promise<InteractionRule[]> {
    const rows = await tx.drugInteraction.findMany({ where: { tenantId, deletedAt: null, isActive: true }, orderBy: [{ tier: 'asc' }, { id: 'asc' }] });
    return rows.map(toInteractionRule);
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<DrugInteraction | null> {
    return tx.drugInteraction.findFirst({ where: { tenantId, id, deletedAt: null } });
  }

  createClinic(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: DrugInteractionWriteData): Promise<DrugInteraction> {
    return tx.drugInteraction.create({ data: { ...data, tenantId, tier: 'CLINIC', createdBy: actorId, updatedBy: actorId } });
  }

  async updateClinic(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: DrugInteractionWriteData): Promise<number> {
    const result = await tx.drugInteraction.updateMany({
      where: { tenantId, id, tier: 'CLINIC', deletedAt: null, version: expectedVersion },
      data: { ...data, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  /** Xoá MỀM cặp của phòng khám — role DB `nexamed_app` không có quyền DELETE. */
  async softDeleteClinic(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string): Promise<number> {
    const result = await tx.drugInteraction.updateMany({
      where: { tenantId, id, tier: 'CLINIC', deletedAt: null, version: expectedVersion },
      data: { deletedAt: new Date(), deletedReason: reason, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  async disableByt(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, reason: string): Promise<number> {
    const result = await tx.drugInteraction.updateMany({
      where: { tenantId, id, tier: 'BYT', deletedAt: null, version: expectedVersion },
      data: { isActive: false, disabledReason: reason, disabledAt: new Date(), disabledBy: actorId, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }

  async enableByt(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const result = await tx.drugInteraction.updateMany({
      where: { tenantId, id, tier: 'BYT', deletedAt: null, version: expectedVersion },
      data: { isActive: true, disabledReason: null, disabledAt: null, disabledBy: null, version: { increment: 1 }, updatedBy: actorId },
    });
    return result.count;
  }
}
