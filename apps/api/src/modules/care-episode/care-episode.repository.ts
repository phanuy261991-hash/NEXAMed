import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { CareEpisodeKind } from '@nexamed/shared';

export interface CareEpisodeRow {
  id: string;
  patientId: string;
  kind: string;
  title: string;
  openedOn: Date;
  note: string | null;
  closedOn: Date | null;
  closeNote: string | null;
  reopenReason: string | null;
  version: number;
  closedByUser: { fullName: string } | null;
}

export interface CareEpisodeChange {
  closedOn: Date | null;
  closedBy: string | null;
  closeNote?: string | null;
  reopenReason?: string | null;
}

const CLOSED_BY = { closedByUser: { select: { fullName: true } } } as const;

/**
 * Hồ sơ quản lý dài hạn (gói Sản phụ khoa S0, docs/DECISIONS.md #359) — chỗ DUY NHẤT gọi Prisma cho bảng `care_episode`. Dữ liệu theo BỆNH NHÂN nên dùng
 * chung cả công ty: chỉ lọc `tenantId`, không có chi nhánh.
 */
@Injectable()
export class CareEpisodeRepository {
  listForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<CareEpisodeRow[]> {
    return tx.careEpisode.findMany({ where: { tenantId, patientId, deletedAt: null }, include: CLOSED_BY, orderBy: [{ closedOn: { sort: 'desc', nulls: 'first' } }, { openedOn: 'desc' }, { id: 'desc' }] });
  }

  findForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string): Promise<CareEpisodeRow | null> {
    return tx.careEpisode.findFirst({ where: { tenantId, patientId, id, deletedAt: null }, include: CLOSED_BY });
  }

  findOpen(tx: Prisma.TransactionClient, tenantId: string, patientId: string, kind: CareEpisodeKind): Promise<{ id: string; version: number } | null> {
    return tx.careEpisode.findFirst({ where: { tenantId, patientId, kind, closedOn: null, deletedAt: null }, select: { id: true, version: true } });
  }

  async listOpenKinds(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<string[]> {
    const rows = await tx.careEpisode.findMany({ where: { tenantId, patientId, closedOn: null, deletedAt: null }, select: { kind: true } });
    return rows.map((r) => r.kind);
  }

  create(tx: Prisma.TransactionClient, tenantId: string, patientId: string, actorId: string, data: { kind: CareEpisodeKind; title: string; openedOn: Date; note: string | null }): Promise<{ id: string }> {
    return tx.careEpisode.create({ data: { tenantId, patientId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  /** Đóng (`closedOn` có giá trị) hoặc mở lại (`null`), có `version = ?` trong cùng WHERE. */
  async changeState(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string, change: CareEpisodeChange): Promise<number> {
    const result = await tx.careEpisode.updateMany({
      where: { tenantId, id, version: expectedVersion, deletedAt: null },
      data: { ...change, updatedBy: actorId, version: { increment: 1 } },
    });
    return result.count;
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
