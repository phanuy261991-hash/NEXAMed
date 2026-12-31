import { Injectable } from '@nestjs/common';
import type { CareEpisode, CareEpisodeDating, CareEpisodeInfant, Prisma } from '@prisma/client';
import { getVietnamDateString, maxDataScope } from '@nexamed/core';
import { toPregnancyPrint, type CareEpisodeKind, type PregnancyPrint } from '@nexamed/shared';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';

export type InfantRow = CareEpisodeInfant & { patient: { id: string; patientCode: string; fullName: string } | null };
export type CareEpisodeRow = CareEpisode & { closedByUser: { fullName: string } | null; datings: CareEpisodeDating[]; infants: InfantRow[] };

type AuditColumns = 'id' | 'tenantId' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'deletedReason' | 'version' | 'createdBy' | 'updatedBy';
export type CareEpisodeChange = Partial<Omit<CareEpisode, AuditColumns | 'patientId' | 'kind'>>;
export type DatingData = Omit<CareEpisodeDating, AuditColumns | 'careEpisodeId'>;
/** Phần đủ để tính nhãn thai kỳ và dòng in. */
export interface OpenPregnancyRow {
  patientId: string;
  kind: string;
  dueDate: Date | null;
  fetusCount: number;
  riskLevel: string | null;
}

const DETAIL = {
  closedByUser: { select: { fullName: true } },
  datings: { where: { deletedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
  infants: { where: { deletedAt: null }, orderBy: { ordinal: 'asc' }, include: { patient: { select: { id: true, patientCode: true, fullName: true } } } },
} satisfies Prisma.CareEpisodeInclude;
const toDateString = (value: Date): string => value.toISOString().slice(0, 10);

/**
 * Hồ sơ quản lý dài hạn (gói Sản phụ khoa S0, S2, docs/DECISIONS.md #359, #361) — chỗ DUY NHẤT gọi Prisma cho `care_episode`, `care_episode_dating`, `care_episode_infant`. Dữ liệu theo BỆNH NHÂN nên dùng
 * chung cả công ty: chỉ lọc `tenantId`, không có chi nhánh.
 */
@Injectable()
export class CareEpisodeRepository {
  listForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<CareEpisodeRow[]> {
    return tx.careEpisode.findMany({ where: { tenantId, patientId, deletedAt: null }, include: DETAIL, orderBy: [{ closedOn: { sort: 'desc', nulls: 'first' } }, { openedOn: 'desc' }, { id: 'desc' }] });
  }

  findForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string): Promise<CareEpisodeRow | null> {
    return tx.careEpisode.findFirst({ where: { tenantId, patientId, id, deletedAt: null }, include: DETAIL });
  }

  findOpen(tx: Prisma.TransactionClient, tenantId: string, patientId: string, kind: CareEpisodeKind): Promise<{ id: string; version: number } | null> {
    return tx.careEpisode.findFirst({ where: { tenantId, patientId, kind, closedOn: null, deletedAt: null }, select: { id: true, version: true } });
  }

  /** Lần sinh gần nhất tính từ `since` (`YYYY-MM-DD`), trước ngày `before` nếu có (#370). */
  findBirthSince(tx: Prisma.TransactionClient, tenantId: string, patientId: string, since: string, before?: string): Promise<{ id: string; closedOn: Date | null } | null> {
    return tx.careEpisode.findFirst({
      where: { tenantId, patientId, kind: 'PREGNANCY', outcome: { in: ['TERM', 'PRETERM'] }, closedOn: { gte: new Date(since), ...(before ? { lt: new Date(before) } : {}) }, deletedAt: null },
      orderBy: { closedOn: 'desc' },
      select: { id: true, closedOn: true },
    });
  }

  async listOpenKinds(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<string[]> {
    const rows = await tx.careEpisode.findMany({ where: { tenantId, patientId, closedOn: null, deletedAt: null }, select: { kind: true } });
    return rows.map((r) => r.kind);
  }

  /** Hồ sơ thai kỳ đang mở của nhiều người bệnh, cho nhãn ở hàng đợi và hồ sơ bệnh nhân. Không đọc tên, ghi chú, lý do nguy cơ. */
  async listOpenPregnancies(tx: Prisma.TransactionClient, tenantId: string, patientIds: readonly string[]): Promise<OpenPregnancyRow[]> {
    if (patientIds.length === 0) return [];
    return tx.careEpisode.findMany({
      where: { tenantId, patientId: { in: [...new Set(patientIds)] }, kind: 'PREGNANCY', closedOn: null, deletedAt: null },
      select: { patientId: true, kind: true, dueDate: true, fetusCount: true, riskLevel: true },
    });
  }

  /**
   * Dòng "Tuổi thai" in trên phiếu chỉ định và đơn thuốc, tính ở NGÀY KHÁM: hồ sơ mà lượt khám đang gắn, chưa gắn thì hồ sơ đang mở của người bệnh. Ngày dự sinh chỉ trả cho
   * người có `care_episode.read`.
   */
  async findPregnancyPrint(tx: Prisma.TransactionClient, tenantId: string, actorId: string, encounter: { patientId: string; careEpisodeId: string | null; checkedInAt: Date }): Promise<PregnancyPrint | null> {
    const episode = await tx.careEpisode.findFirst({
      where: { tenantId, patientId: encounter.patientId, kind: 'PREGNANCY', deletedAt: null, ...(encounter.careEpisodeId ? { id: encounter.careEpisodeId } : { closedOn: null }) },
      select: { dueDate: true, closedOn: true },
    });
    if (!episode?.dueDate) return null;
    const canSeeDueDate = maxDataScope(await findScopesForUserPermission(tx, tenantId, actorId, 'care_episode', 'read')) !== 'none';
    return toPregnancyPrint({ dueDate: toDateString(episode.dueDate), closedOn: episode.closedOn && toDateString(episode.closedOn) }, getVietnamDateString(encounter.checkedInAt), canSeeDueDate);
  }

  create(tx: Prisma.TransactionClient, tenantId: string, patientId: string, actorId: string, data: CareEpisodeChange & { kind: CareEpisodeKind; title: string; openedOn: Date }): Promise<{ id: string }> {
    return tx.careEpisode.create({ data: { tenantId, patientId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  async addDating(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string, actorId: string, data: DatingData): Promise<void> {
    await tx.careEpisodeDating.create({ data: { tenantId, careEpisodeId, ...data, createdBy: actorId, updatedBy: actorId } });
  }

  /** Ghi danh sách bé theo thứ tự. Hồ sơ mở lại rồi kết thúc lần nữa thì bé cùng thứ tự giữ nguyên liên kết hồ sơ bệnh nhân đã tạo. */
  async syncInfants(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string, actorId: string, infants: readonly { weightGram: number | null; living: boolean }[]): Promise<void> {
    const current = await tx.careEpisodeInfant.findMany({ where: { tenantId, careEpisodeId, deletedAt: null } });
    for (const [i, data] of infants.entries()) {
      const row = current.find((r) => r.ordinal === i + 1);
      if (row) await tx.careEpisodeInfant.updateMany({ where: { tenantId, id: row.id, version: row.version }, data: { ...data, updatedBy: actorId, version: { increment: 1 } } });
      else await tx.careEpisodeInfant.create({ data: { tenantId, careEpisodeId, ordinal: i + 1, ...data, createdBy: actorId, updatedBy: actorId } });
    }
    await tx.careEpisodeInfant.updateMany({
      where: { tenantId, careEpisodeId, ordinal: { gt: infants.length }, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'outcome_changed', updatedBy: actorId, version: { increment: 1 } },
    });
  }

  /** Gắn hồ sơ bệnh nhân vừa tạo cho bé; `patientId: null` trong WHERE để hai người bấm cùng lúc không tạo hai hồ sơ. */
  async linkInfantPatient(tx: Prisma.TransactionClient, tenantId: string, infant: { id: string; version: number }, actorId: string, patientId: string): Promise<number> {
    const result = await tx.careEpisodeInfant.updateMany({ where: { tenantId, id: infant.id, version: infant.version, patientId: null, deletedAt: null }, data: { patientId, updatedBy: actorId, version: { increment: 1 } } });
    return result.count;
  }

  async findUserNames(tx: Prisma.TransactionClient, tenantId: string, userIds: readonly string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const users = await tx.userAccount.findMany({ where: { tenantId, id: { in: [...new Set(userIds)] } }, select: { id: true, fullName: true } });
    return new Map(users.map((u) => [u.id, u.fullName]));
  }

  /** Mọi thay đổi trên hồ sơ, có `version = ?` trong cùng WHERE. */
  async changeState(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, change: CareEpisodeChange): Promise<number> {
    const result = await tx.careEpisode.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...change, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
  }

  /** Cân nặng trước mang thai (#362): ghi từ hộp Sinh hiệu và phiếu khám thai. Trả `true` khi có đổi; giống số cũ thì không tăng phiên bản. */
  async setPrePregnancyWeight(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string, prePregnancyWeightGram: number | null): Promise<boolean> {
    const result = await tx.careEpisode.updateMany({
      where: { tenantId, id, deletedAt: null, ...(prePregnancyWeightGram === null ? { prePregnancyWeightGram: { not: null } } : { OR: [{ prePregnancyWeightGram: null }, { prePregnancyWeightGram: { not: prePregnancyWeightGram } }] }) },
      data: { prePregnancyWeightGram, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count > 0;
  }

  /**
   * Gộp hồ sơ bệnh nhân (PAT-04): chuyển mọi hồ sơ dài hạn sang hồ sơ đích, lượt khám đang gắn đi theo nhờ khoá ngoại `ON UPDATE CASCADE`. Hai bên cùng đang mở
   * một loại thì hồ sơ của bên nguồn được đóng kèm ghi chú (mỗi người bệnh một hồ sơ đang mở mỗi loại), không gộp nội dung thay bác sĩ.
   */
  async moveAll(
    tx: Prisma.TransactionClient,
    tenantId: string,
    fromPatientId: string,
    toPatientId: string,
    actorId: string,
    today: Date,
  ): Promise<{ episodes: number; encounters: number; closedOnMerge: number }> {
    const [sources, targetOpen] = await Promise.all([this.listForPatient(tx, tenantId, fromPatientId), this.listOpenKinds(tx, tenantId, toPatientId)]);
    // Hồ sơ nguồn là bé của một lần sinh: liên kết mẹ – con trỏ sang hồ sơ đích.
    await tx.careEpisodeInfant.updateMany({ where: { tenantId, patientId: fromPatientId }, data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } } });
    if (sources.length === 0) return { episodes: 0, encounters: 0, closedOnMerge: 0 };
    const encounters = await tx.encounter.count({ where: { tenantId, patientId: fromPatientId, careEpisodeId: { not: null }, deletedAt: null } });
    const conflicts = sources.filter((e) => e.closedOn === null && targetOpen.includes(e.kind));
    for (const e of conflicts) {
      const closedOn = today < e.openedOn ? e.openedOn : today;
      await this.changeState(tx, tenantId, e.id, e.version, actorId, { closedOn, closedBy: actorId, closeNote: 'Tự đóng khi gộp hồ sơ bệnh nhân vì hồ sơ nhận đang có hồ sơ cùng loại.' });
    }
    const moved = await tx.careEpisode.updateMany({
      where: { tenantId, patientId: fromPatientId, deletedAt: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return { episodes: moved.count, encounters, closedOnMerge: conflicts.length };
  }
}
