import { Injectable } from '@nestjs/common';
import type { EncounterPostpartumExam, EncounterPostpartumScreening, Prisma } from '@prisma/client';
import type { PostpartumExamContent, SavePostpartumScreeningRequest } from '@nexamed/shared';

const VISIT = {
  id: true,
  checkedInAt: true,
  postpartumExams: { where: { deletedAt: null }, take: 1 },
  doctor: { select: { fullName: true } },
} satisfies Prisma.EncounterSelect;
export type PostpartumVisitRow = Prisma.EncounterGetPayload<{ select: typeof VISIT }>;

/**
 * Chỗ DUY NHẤT gọi Prisma cho `encounter_postpartum_exam` và `encounter_postpartum_screening` (gói Sản phụ khoa S9, docs/DECISIONS.md #370). Phiếu cùng khuôn `AntenatalExamRepository`;
 * sàng lọc mỗi lượt một dòng, ký xong không sửa.
 */
@Injectable()
export class PostpartumExamRepository {
  findActive(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<EncounterPostpartumExam | null> {
    return tx.encounterPostpartumExam.findFirst({ where: { tenantId, encounterId, deletedAt: null } });
  }

  async findActiveForEncounters(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[]): Promise<Map<string, EncounterPostpartumExam>> {
    if (encounterIds.length === 0) return new Map();
    const rows = await tx.encounterPostpartumExam.findMany({ where: { tenantId, encounterId: { in: encounterIds }, deletedAt: null } });
    return new Map(rows.map((r) => [r.encounterId, r]));
  }

  /** Vắng `expectedVersion` = chưa có phiếu, tạo mới; có = sửa kèm khoá lạc quan. Trả `false` khi lệch phiên bản. */
  async upsert(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, content: PostpartumExamContent, expectedVersion: number | undefined, actorId: string): Promise<boolean> {
    if (expectedVersion === undefined) {
      if (await this.findActive(tx, tenantId, encounterId)) return false;
      await tx.encounterPostpartumExam.create({ data: { tenantId, encounterId, content, createdBy: actorId, updatedBy: actorId } });
      return true;
    }
    const result = await tx.encounterPostpartumExam.updateMany({
      where: { tenantId, encounterId, version: expectedVersion, signedAt: null, deletedAt: null },
      data: { content, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count > 0;
  }

  async signForEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string, actorId: string, signedAt: Date, signedBy: string): Promise<void> {
    const args = { where: { tenantId, encounterId, deletedAt: null, signedAt: null }, data: { signedAt, signedBy, updatedBy: actorId, version: { increment: 1 } } };
    await tx.encounterPostpartumExam.updateMany(args);
    await tx.encounterPostpartumScreening.updateMany(args);
  }

  /** Đính chính sau khi ký; lượt chưa từng có phiếu thì tạo bản mới đã ký. `false` khi lệch phiên bản. */
  async amend(
    tx: Prisma.TransactionClient,
    tenantId: string,
    encounterId: string,
    content: PostpartumExamContent,
    expectedVersion: number | undefined,
    actorId: string,
    signature: { signedAt: Date; signedBy: string },
    amendmentReason: string,
  ): Promise<boolean> {
    const old = await this.findActive(tx, tenantId, encounterId);
    if (old?.version !== expectedVersion) return false;
    if (old) {
      const closed = await tx.encounterPostpartumExam.updateMany({
        where: { tenantId, id: old.id, version: old.version, deletedAt: null },
        data: { deletedAt: new Date(), deletedReason: 'amended', updatedBy: actorId, version: { increment: 1 } },
      });
      if (closed.count === 0) return false;
    }
    await tx.encounterPostpartumExam.create({ data: { tenantId, encounterId, content, ...signature, ...(old ? { supersedesId: old.id, amendmentReason } : {}), createdBy: actorId, updatedBy: actorId } });
    return true;
  }

  /** Các lượt khám của hồ sơ từ sau ngày sinh, mới nhất trước. Lượt ở chi nhánh khác chỉ khi đã hoàn tất (#231). */
  listVisits(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string, branchId: string, since: Date, doctorId?: string): Promise<PostpartumVisitRow[]> {
    return tx.encounter.findMany({
      where: { tenantId, careEpisodeId, deletedAt: null, status: { notIn: ['CANCELLED', 'NO_SHOW', 'SCHEDULED'] }, checkedInAt: { gte: since }, OR: [{ branchId }, { status: 'COMPLETED' }], ...(doctorId ? { doctorId } : {}) },
      select: VISIT,
      orderBy: [{ checkedInAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** Cách nuôi con ghi ở lần khám sau sinh gần nhất của một lần sinh. */
  async findLatestContent(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string): Promise<Prisma.JsonValue | null> {
    const row = await tx.encounterPostpartumExam.findFirst({ where: { tenantId, deletedAt: null, encounter: { careEpisodeId, deletedAt: null } }, orderBy: { encounter: { checkedInAt: 'desc' } }, select: { content: true } });
    return row?.content ?? null;
  }

  // ---------- sàng lọc trầm cảm (thông tin hạn chế)

  findScreening(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<EncounterPostpartumScreening | null> {
    return tx.encounterPostpartumScreening.findFirst({ where: { tenantId, encounterId, deletedAt: null } });
  }

  /** Lượt chưa hoàn tất có câu 10 dương tính mà người xem là bác sĩ được báo hoặc bác sĩ của lượt. */
  async listUrgentFor(tx: Prisma.TransactionClient, tenantId: string, encounterIds: string[], viewerId: string): Promise<string[]> {
    if (encounterIds.length === 0) return [];
    const rows = await tx.encounterPostpartumScreening.findMany({
      where: { tenantId, encounterId: { in: encounterIds }, epdsItem10: { gt: 0 }, signedAt: null, deletedAt: null, OR: [{ notifiedDoctorId: viewerId }, { encounter: { doctorId: viewerId } }] },
      select: { encounterId: true },
    });
    return rows.map((r) => r.encounterId);
  }

  /** `false` khi người khác vừa ghi. */
  async saveScreening(
    tx: Prisma.TransactionClient,
    tenantId: string,
    encounterId: string,
    dto: SavePostpartumScreeningRequest,
    thresholds: { watchFrom: number; highFrom: number },
    actorId: string,
  ): Promise<boolean> {
    const { epds } = dto;
    const data = {
      lowMood: dto.lowMood,
      lowInterest: dto.lowInterest,
      epdsAnswers: epds?.answers ?? [],
      epdsTotal: epds?.total ?? null,
      epdsItem10: epds?.item10 ?? null,
      epdsDocumentId: epds?.documentId ?? null,
      epdsWatchFrom: epds ? thresholds.watchFrom : null,
      epdsHighFrom: epds ? thresholds.highFrom : null,
      notifiedDoctorId: epds && epds.item10 > 0 ? dto.notifiedDoctorId : null,
      recordedAt: new Date(),
      recordedBy: actorId,
      updatedBy: actorId,
    };
    if (dto.version === undefined) {
      if (await this.findScreening(tx, tenantId, encounterId)) return false;
      await tx.encounterPostpartumScreening.create({ data: { tenantId, encounterId, ...data, createdBy: actorId } });
      return true;
    }
    const result = await tx.encounterPostpartumScreening.updateMany({ where: { tenantId, encounterId, version: dto.version, signedAt: null, deletedAt: null }, data: { ...data, version: { increment: 1 } } });
    return result.count > 0;
  }

  /** Ảnh tờ trả lời phải là tài liệu hạn chế của đúng người bệnh. */
  async hasRestrictedDocument(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string): Promise<boolean> {
    return (await tx.patientDocument.count({ where: { tenantId, patientId, id, restricted: true, deletedAt: null } })) === 1;
  }
}
