import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { VaccinationSubmissionStatus } from '@nexamed/shared';
import { escapeLikePattern } from '../../common/like-pattern';

/** Trạng thái lưu ở CSDL ("Thiếu thông tin" tính lúc xem). */
export type StoredSubmissionStatus = Exclude<VaccinationSubmissionStatus, 'NEEDS_INFO'>;

const INCLUDE = {
  record: {
    include: {
      patient: { include: { immunizationProfiles: { where: { deletedAt: null }, take: 1 } } },
      vaccine: { select: { name: true, interopName: true, interopAntigen: true } },
      orderItem: { select: { drug: { select: { name: true } } } },
      observations: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 1, select: { reaction: true, reactionNote: true } },
    },
  },
} satisfies Prisma.VaccinationSubmissionInclude;
export type SubmissionRow = Prisma.VaccinationSubmissionGetPayload<{ include: typeof INCLUDE }>;

export interface SubmissionFilter {
  from: Date;
  before: Date;
  search?: { raw: string; normalized: string };
}

export interface SubmissionOutcome {
  status: 'PENDING' | 'FAILED' | 'SENT';
  attempts: number;
  lastAttemptAt: Date | null;
  nextAttemptAt: Date | null;
  lastHttpStatus: number | null;
  errors: string[];
  sentAt: Date | null;
}

const ORDER: Prisma.VaccinationSubmissionOrderByWithRelationInput[] = [{ administeredAt: 'desc' }, { id: 'desc' }];

/**
 * Hàng gửi mũi tiêm lên hệ thống quốc gia (`vaccination_submission`, docs/DECISIONS.md #353). THEO CHI NHÁNH đã tiêm: hàm phục vụ người dùng nhận `branchId` của phiên; bộ gửi nền chạy theo công ty.
 */
@Injectable()
export class VaccinationSubmissionRepository {
  async enqueue(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: { branchId: string; recordId: string; administeredAt: Date }): Promise<void> {
    await tx.vaccinationSubmission.create({ data: { ...data, tenantId, createdBy: actorId, updatedBy: actorId } });
  }

  /** Đính chính mũi tiêm: dòng gửi trỏ sang bản mới. Chưa gửi thì gửi bản mới; đã gửi thì chuyển "Đính chính sau khi gửi" (tài liệu không có cách sửa mũi đã gửi). */
  async moveToAmendedRecord(tx: Prisma.TransactionClient, tenantId: string, actorId: string, oldRecordId: string, next: { recordId: string; administeredAt: Date }): Promise<void> {
    const base = { tenantId, recordId: oldRecordId, deletedAt: null };
    const data = { ...next, updatedBy: actorId, version: { increment: 1 } };
    await tx.vaccinationSubmission.updateMany({ where: { ...base, status: { in: ['SENT', 'AMENDED'] } }, data: { ...data, status: 'AMENDED' } });
    await tx.vaccinationSubmission.updateMany({ where: { ...base, status: { in: ['PENDING', 'FAILED'] } }, data: { ...data, nextAttemptAt: null } });
  }

  private where(tenantId: string, branchId: string, f: SubmissionFilter): Prisma.VaccinationSubmissionWhereInput {
    return {
      tenantId,
      branchId,
      deletedAt: null,
      administeredAt: { gte: f.from, lt: f.before },
      ...(f.search
        ? {
            record: {
              patient: {
                OR: [
                  { patientCode: { startsWith: escapeLikePattern(f.search.raw), mode: 'insensitive' as const } },
                  { searchKey: { contains: escapeLikePattern(f.search.normalized) } },
                ],
              },
            },
          }
        : {}),
    };
  }

  async countByStatus(tx: Prisma.TransactionClient, tenantId: string, branchId: string, f: SubmissionFilter): Promise<Map<string, number>> {
    const rows = await tx.vaccinationSubmission.groupBy({ by: ['status'], where: this.where(tenantId, branchId, f), _count: { _all: true } });
    return new Map(rows.map((r) => [r.status, r._count._all]));
  }

  /** `status` trống = mọi trạng thái; `limit` trống = lấy hết. */
  list(tx: Prisma.TransactionClient, tenantId: string, branchId: string, f: SubmissionFilter, status?: StoredSubmissionStatus, limit?: number): Promise<SubmissionRow[]> {
    return tx.vaccinationSubmission.findMany({ where: { ...this.where(tenantId, branchId, f), ...(status ? { status } : {}) }, include: INCLUDE, orderBy: ORDER, take: limit });
  }

  /** `branchId` có = dòng của chi nhánh khác coi như không tồn tại; bộ gửi nền không truyền. */
  findById(tx: Prisma.TransactionClient, tenantId: string, id: string, branchId?: string): Promise<SubmissionRow | null> {
    return tx.vaccinationSubmission.findFirst({ where: { tenantId, id, deletedAt: null, ...(branchId ? { branchId } : {}) }, include: INCLUDE });
  }

  /** Nhận MỘT dòng đến hạn và giữ nó `leaseMinutes` phút; bỏ qua các chi nhánh đang không gửi được trong lượt này. */
  async claimNext(tx: Prisma.TransactionClient, tenantId: string, skipBranchIds: string[], leaseMinutes: number): Promise<string | null> {
    const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
      UPDATE vaccination_submission
         SET locked_until = now() + make_interval(mins => ${leaseMinutes}::int), updated_at = now(), version = version + 1
       WHERE tenant_id = ${tenantId}::uuid
         AND id = (
           SELECT id FROM vaccination_submission
            WHERE tenant_id = ${tenantId}::uuid
              AND deleted_at IS NULL
              AND status = 'PENDING'
              AND branch_id <> ALL(${skipBranchIds}::uuid[])
              AND (next_attempt_at IS NULL OR next_attempt_at <= now())
              AND (locked_until IS NULL OR locked_until < now())
            ORDER BY next_attempt_at NULLS FIRST, created_at
            LIMIT 1
              FOR UPDATE SKIP LOCKED)
      RETURNING id`);
    return rows[0]?.id ?? null;
  }

  /** "Gửi ngay"/"Gửi lại": giữ đúng dòng này. `false` = đang được gửi hoặc trạng thái không cho gửi. */
  async claimOne(tx: Prisma.TransactionClient, tenantId: string, branchId: string, id: string, leaseMinutes: number): Promise<boolean> {
    const count = await tx.$executeRaw(Prisma.sql`
      UPDATE vaccination_submission
         SET locked_until = now() + make_interval(mins => ${leaseMinutes}::int), updated_at = now(), version = version + 1
       WHERE tenant_id = ${tenantId}::uuid AND branch_id = ${branchId}::uuid AND id = ${id}::uuid
         AND deleted_at IS NULL AND status IN ('PENDING', 'FAILED')
         AND (locked_until IS NULL OR locked_until < now())`);
    return count > 0;
  }

  /** Ghi kết quả và nhả dòng. Mũi bị đính chính đúng lúc đang gửi: đã gửi thành công thì là "Đính chính sau khi gửi", còn lại thì gửi bản mới. */
  async release(tx: Prisma.TransactionClient, tenantId: string, actorId: string, row: { id: string; recordId: string }, outcome: SubmissionOutcome): Promise<void> {
    const common = { lockedUntil: null, updatedBy: actorId, version: { increment: 1 } };
    const same = await tx.vaccinationSubmission.updateMany({ where: { tenantId, id: row.id, recordId: row.recordId, deletedAt: null }, data: { ...outcome, ...common } });
    if (same.count > 0) return;
    await tx.vaccinationSubmission.updateMany({
      where: { tenantId, id: row.id, deletedAt: null },
      data: outcome.status === 'SENT' ? { ...outcome, status: 'AMENDED', ...common } : { nextAttemptAt: null, ...common },
    });
  }

  /** Hồ sơ vừa được bổ sung: xem lại ngay các mũi đang chờ của bệnh nhân. */
  async wakePatient(tx: Prisma.TransactionClient, tenantId: string, actorId: string, patientId: string): Promise<void> {
    await tx.vaccinationSubmission.updateMany({
      where: { tenantId, status: 'PENDING', deletedAt: null, nextAttemptAt: { not: null }, record: { patientId } },
      data: { nextAttemptAt: null, updatedBy: actorId, version: { increment: 1 } },
    });
  }
}
