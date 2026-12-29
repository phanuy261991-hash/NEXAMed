import { Injectable } from '@nestjs/common';
import type { EncounterAntenatalExam, Prisma } from '@prisma/client';
import type { AntenatalExamContent } from '@nexamed/shared';

/**
 * Chỗ DUY NHẤT gọi Prisma cho `encounter_antenatal_exam` (gói Sản phụ khoa S3, docs/DECISIONS.md #362) — cùng khuôn `GynecologicalExamRepository`: một dòng hiệu lực mỗi lượt
 * khám, ký khi "Hoàn tất khám", sửa sau đó là bản mới `supersedes_id` kèm lý do.
 */
const VISIT = {
  vitalSigns: { where: { deletedAt: null }, orderBy: { measuredAt: 'desc' }, take: 1 },
  antenatalExams: { where: { deletedAt: null }, take: 1 },
  doctor: { select: { fullName: true } },
} satisfies Prisma.EncounterInclude;
export type AntenatalVisitRow = Prisma.EncounterGetPayload<{ include: typeof VISIT }>;

@Injectable()
export class AntenatalExamRepository {
  findActive(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<EncounterAntenatalExam | null> {
    return tx.encounterAntenatalExam.findFirst({ where: { tenantId, encounterId, deletedAt: null } });
  }

  async findActiveForEncounters(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<Map<string, EncounterAntenatalExam>> {
    if (encounterIds.length === 0) return new Map();
    const rows = await tx.encounterAntenatalExam.findMany({ where: { tenantId, encounterId: { in: encounterIds }, deletedAt: null } });
    return new Map(rows.map((r) => [r.encounterId, r]));
  }

  /** Vắng `expectedVersion` = chưa có phiếu, tạo mới; có = sửa kèm khoá lạc quan. Trả `false` khi lệch phiên bản. */
  async upsert(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, content: AntenatalExamContent, expectedVersion: number | undefined, actorId: string): Promise<boolean> {
    if (expectedVersion === undefined) {
      if (await this.findActive(tx, tenantId, encounterId)) return false;
      await tx.encounterAntenatalExam.create({ data: { tenantId, encounterId, content, createdBy: actorId, updatedBy: actorId } });
      return true;
    }
    const result = await tx.encounterAntenatalExam.updateMany({
      where: { tenantId, encounterId, version: expectedVersion, signedAt: null, deletedAt: null },
      data: { content, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count > 0;
  }

  async signForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string, signedAt: Date, signedBy: string): Promise<void> {
    await tx.encounterAntenatalExam.updateMany({ where: { tenantId, encounterId, deletedAt: null, signedAt: null }, data: { signedAt, signedBy, updatedBy: actorId, version: { increment: 1 } } });
  }

  /** Đính chính sau khi ký. Lượt khám chưa từng có phiếu thì tạo bản mới đã ký (không có bản gốc nên không có `supersedes_id`; lý do nằm ở nhật ký). `false` khi lệch phiên bản. */
  async amend(
    tx: Prisma.TransactionClient,
    tenantId: string,
    encounterId: string,
    content: AntenatalExamContent,
    expectedVersion: number | undefined,
    actorId: string,
    signature: { signedAt: Date; signedBy: string },
    amendmentReason: string,
  ): Promise<boolean> {
    const old = await this.findActive(tx, tenantId, encounterId);
    if (old?.version !== expectedVersion) return false;
    if (old) {
      const closed = await tx.encounterAntenatalExam.updateMany({
        where: { tenantId, id: old.id, version: old.version, deletedAt: null },
        data: { deletedAt: new Date(), deletedReason: 'amended', updatedBy: actorId, version: { increment: 1 } },
      });
      if (closed.count === 0) return false;
    }
    await tx.encounterAntenatalExam.create({
      data: { tenantId, encounterId, content, ...signature, ...(old ? { supersedesId: old.id, amendmentReason } : {}), createdBy: actorId, updatedBy: actorId },
    });
    return true;
  }

  /** Các lượt khám gắn vào một hồ sơ thai kỳ, mới nhất trước. Lượt ở chi nhánh khác chỉ khi đã hoàn tất (#231); `doctorId` khi người xem chỉ có phạm vi cá nhân. */
  listVisits(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string, branchId: string, doctorId?: string): Promise<AntenatalVisitRow[]> {
    return tx.encounter.findMany({
      where: {
        tenantId,
        careEpisodeId,
        deletedAt: null,
        status: { notIn: ['CANCELLED', 'NO_SHOW'] },
        OR: [{ branchId }, { status: 'COMPLETED' }],
        ...(doctorId ? { doctorId } : {}),
      },
      include: VISIT,
      orderBy: [{ checkedInAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** Chiều cao đo gần nhất của người bệnh ở mọi lượt khám. */
  async findLatestHeightMm(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<number | null> {
    const row = await tx.vitalSign.findFirst({ where: { tenantId, deletedAt: null, heightMm: { gt: 0 }, encounter: { patientId } }, orderBy: { measuredAt: 'desc' }, select: { heightMm: true } });
    return row?.heightMm ?? null;
  }
}
