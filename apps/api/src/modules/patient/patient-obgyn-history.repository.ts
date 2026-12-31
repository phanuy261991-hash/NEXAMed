import { Injectable } from '@nestjs/common';
import type { PatientObgynHistory, PatientPregnancy, Prisma } from '@prisma/client';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';

export type ObgynHistoryRow = PatientObgynHistory & { pregnancies: PatientPregnancy[] };
type AuditColumns = 'id' | 'tenantId' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'deletedReason' | 'version' | 'createdBy' | 'updatedBy';
export type ObgynHistoryData = Partial<Omit<PatientObgynHistory, AuditColumns | 'patientId'>>;
export type PregnancyData = Omit<PatientPregnancy, AuditColumns | 'historyId' | 'careEpisodeId'>;

/**
 * Tiền sử sản phụ khoa (gói Sản phụ khoa S1, docs/DECISIONS.md #360) — chỗ DUY NHẤT gọi Prisma cho `patient_obgyn_history` và `patient_pregnancy`. Dữ liệu theo BỆNH NHÂN nên
 * chung cả công ty: chỉ lọc `tenantId`, không có chi nhánh.
 */
@Injectable()
export class PatientObgynHistoryRepository {
  findByPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<ObgynHistoryRow | null> {
    return tx.patientObgynHistory.findFirst({
      where: { tenantId, patientId, deletedAt: null },
      include: { pregnancies: { where: { deletedAt: null }, orderBy: [{ year: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] } },
    });
  }

  async findByPatients(tx: Prisma.TransactionClient, tenantId: string, patientIds: string[]): Promise<Map<string, ObgynHistoryRow>> {
    const rows = await tx.patientObgynHistory.findMany({ where: { tenantId, patientId: { in: patientIds }, deletedAt: null }, include: { pregnancies: { where: { deletedAt: null }, orderBy: [{ year: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }] } } });
    return new Map(rows.map((r) => [r.patientId, r]));
  }

  create(tx: Prisma.TransactionClient, tenantId: string, patientId: string, actorId: string, data: ObgynHistoryData): Promise<{ id: string }> {
    return tx.patientObgynHistory.create({ data: { tenantId, patientId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  /** Khoá lạc quan cho CẢ hồ sơ tiền sử lẫn các lần mang thai: hai người cùng sửa thì người sau nhận xung đột. */
  async updateIfVersionMatches(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, data: ObgynHistoryData): Promise<number> {
    const result = await tx.patientObgynHistory.updateMany({ where: { tenantId, id, version: expectedVersion, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }

  async createPregnancies(tx: Prisma.TransactionClient, tenantId: string, historyId: string, actorId: string, rows: (PregnancyData & { careEpisodeId?: string })[]): Promise<void> {
    if (rows.length === 0) return;
    await tx.patientPregnancy.createMany({ data: rows.map((r) => ({ tenantId, historyId, ...r, createdBy: actorId, updatedBy: actorId })) });
  }

  /** Dòng cha đã giữ khoá lạc quan trong cùng transaction; `version` ở đây để không ghi đè bản vừa bị đường khác đổi. */
  async updatePregnancy(tx: Prisma.TransactionClient, tenantId: string, row: { id: string; version: number }, actorId: string, data: PregnancyData): Promise<number> {
    const result = await tx.patientPregnancy.updateMany({ where: { tenantId, id: row.id, version: row.version, deletedAt: null }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }

  async removePregnancies(tx: Prisma.TransactionClient, tenantId: string, ids: string[], actorId: string): Promise<void> {
    if (ids.length === 0) return;
    await tx.patientPregnancy.updateMany({ where: { tenantId, id: { in: ids }, deletedAt: null }, data: { deletedAt: new Date(), deletedReason: 'removed', updatedBy: actorId, version: { increment: 1 } } });
  }

  /** Dòng do một hồ sơ thai kỳ tự ghi (#361), kèm hồ sơ tiền sử đang chứa nó. */
  findEpisodePregnancy(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string) {
    return tx.patientPregnancy.findFirst({ where: { tenantId, careEpisodeId, deletedAt: null }, include: { history: { select: { id: true, version: true } } } });
  }

  /** Gộp hồ sơ (PAT-04): chuyển sang hồ sơ đích CHỈ khi đích chưa có; các lần mang thai bám dòng tiền sử nên đi theo. Đích đã có thì chỉ chuyển lần do hồ sơ thai kỳ tự ghi (#361). */
  async moveIfTargetEmpty(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<boolean> {
    const target = await this.findByPatient(tx, tenantId, toPatientId);
    if (target) {
      const moved = await tx.patientPregnancy.updateMany({
        where: { tenantId, careEpisodeId: { not: null }, history: { patientId: fromPatientId, deletedAt: null }, deletedAt: null },
        data: { historyId: target.id, updatedBy: actorId, version: { increment: 1 } },
      });
      if (moved.count > 0) await this.updateIfVersionMatches(tx, tenantId, target.id, target.version, actorId, {});
      return false;
    }
    const result = await tx.patientObgynHistory.updateMany({ where: { tenantId, patientId: fromPatientId, deletedAt: null }, data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } } });
    return result.count > 0;
  }

  async findUserName(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<string | null> {
    const user = await tx.userAccount.findFirst({ where: { tenantId, id: userId }, select: { displayName: true, fullName: true } });
    return user ? (user.displayName ?? user.fullName) : null;
  }

  /**
   * Xem được phần hạn chế của MỘT người bệnh mà không cần mở khẩn: có quyền `restricted_info.read`, hoặc là bác sĩ của ít nhất một lượt khám (kể cả lượt cũ, mọi chi nhánh,
   * trừ lượt huỷ và không đến).
   */
  async hasStandingRestrictedAccess(tx: Prisma.TransactionClient, tenantId: string, userId: string, patientId: string): Promise<boolean> {
    return (await this.findStandingRestrictedAccess(tx, tenantId, userId, [patientId])).has(patientId);
  }

  async hasRestrictedInfoPermission(tx: Prisma.TransactionClient, tenantId: string, userId: string): Promise<boolean> {
    return (await findScopesForUserPermission(tx, tenantId, userId, 'restricted_info', 'read')).some((s) => s !== 'none');
  }

  /** Như trên cho nhiều người bệnh: trả về những người xem được. */
  async findStandingRestrictedAccess(tx: Prisma.TransactionClient, tenantId: string, userId: string, patientIds: string[]): Promise<Set<string>> {
    if (await this.hasRestrictedInfoPermission(tx, tenantId, userId)) return new Set(patientIds);
    const treated = await tx.encounter.findMany({
      where: { tenantId, patientId: { in: patientIds }, doctorId: userId, status: { notIn: ['CANCELLED', 'NO_SHOW'] }, deletedAt: null },
      select: { patientId: true },
      distinct: ['patientId'],
    });
    return new Set(treated.map((e) => e.patientId));
  }
}
