import { Injectable } from '@nestjs/common';
import type { EncounterGynecologicalExam, Prisma } from '@prisma/client';
import type { GynecologicalExamContent } from '@nexamed/shared';

/**
 * Chỗ DUY NHẤT gọi Prisma cho `encounter_gynecological_exam` (gói Sản phụ khoa S1, docs/DECISIONS.md #360) — cùng khuôn `TreatmentPlanRepository`: một dòng hiệu lực mỗi lượt
 * khám, ký khi "Hoàn tất khám", sửa sau đó là bản mới `supersedes_id` kèm lý do.
 */
@Injectable()
export class GynecologicalExamRepository {
  findActive(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<EncounterGynecologicalExam | null> {
    return tx.encounterGynecologicalExam.findFirst({ where: { tenantId, encounterId, deletedAt: null } });
  }

  async findActiveForEncounters(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<Map<string, EncounterGynecologicalExam>> {
    if (encounterIds.length === 0) return new Map();
    const rows = await tx.encounterGynecologicalExam.findMany({ where: { tenantId, encounterId: { in: encounterIds }, deletedAt: null } });
    return new Map(rows.map((r) => [r.encounterId, r]));
  }

  /** Vắng `expectedVersion` = chưa có phiếu, tạo mới; có = sửa kèm khoá lạc quan. Trả `false` khi lệch phiên bản. */
  async upsert(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, content: GynecologicalExamContent, expectedVersion: number | undefined, actorId: string): Promise<boolean> {
    if (expectedVersion === undefined) {
      if (await this.findActive(tx, tenantId, encounterId)) return false;
      await tx.encounterGynecologicalExam.create({ data: { tenantId, encounterId, content, createdBy: actorId, updatedBy: actorId } });
      return true;
    }
    const result = await tx.encounterGynecologicalExam.updateMany({
      where: { tenantId, encounterId, version: expectedVersion, signedAt: null, deletedAt: null },
      data: { content, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count > 0;
  }

  async signForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string, signedAt: Date, signedBy: string): Promise<void> {
    await tx.encounterGynecologicalExam.updateMany({ where: { tenantId, encounterId, deletedAt: null, signedAt: null }, data: { signedAt, signedBy, updatedBy: actorId, version: { increment: 1 } } });
  }

  /** Đính chính sau khi ký. Lượt khám chưa từng có phiếu thì tạo bản mới đã ký (không có bản gốc nên không có `supersedes_id`; lý do nằm ở nhật ký). `false` khi lệch phiên bản. */
  async amend(
    tx: Prisma.TransactionClient,
    tenantId: string,
    encounterId: string,
    content: GynecologicalExamContent,
    expectedVersion: number | undefined,
    actorId: string,
    signature: { signedAt: Date; signedBy: string },
    amendmentReason: string,
  ): Promise<boolean> {
    const old = await this.findActive(tx, tenantId, encounterId);
    if (old?.version !== expectedVersion) return false;
    if (old) {
      const closed = await tx.encounterGynecologicalExam.updateMany({
        where: { tenantId, id: old.id, version: old.version, deletedAt: null },
        data: { deletedAt: new Date(), deletedReason: 'amended', updatedBy: actorId, version: { increment: 1 } },
      });
      if (closed.count === 0) return false;
    }
    await tx.encounterGynecologicalExam.create({
      data: { tenantId, encounterId, content, ...signature, ...(old ? { supersedesId: old.id, amendmentReason } : {}), createdBy: actorId, updatedBy: actorId },
    });
    return true;
  }
}
