import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

const DRUG_SELECT = { id: true, code: true, name: true, manufacturerCode: true, countryOfOrigin: true, isActive: true } satisfies Prisma.DrugSelect;

/** Một mũi của phiếu chỉ định đã ký kèm đủ dữ liệu để xếp hàng đợi: tiền (gói / hoá đơn tiêm lẻ), bàn đang nhận ca, dòng sổ tiêm. */
const QUEUE_ITEM_INCLUDE = {
  vaccine: { select: { name: true, interopName: true, interopAntigen: true } },
  drug: { select: DRUG_SELECT },
  order: {
    select: {
      id: true,
      orderNo: true,
      encounterId: true,
      patientId: true,
      signedAt: true,
      signedBy: true,
      patient: { select: { id: true, fullName: true, patientCode: true, dob: true, gender: true } },
    },
  },
  packItem: {
    select: {
      id: true,
      pack: {
        select: {
          id: true,
          packNo: true,
          name: true,
          status: true,
          paidAt: true,
          items: { where: { deletedAt: null }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true } },
        },
      },
    },
  },
  invoiceLines: {
    where: { deletedAt: null, invoice: { deletedAt: null } },
    select: { invoice: { select: { status: true, payments: { where: { deletedAt: null }, orderBy: { paidAt: 'desc' }, take: 1, select: { paidAt: true } } } } },
    take: 1,
  },
  claimedSession: { select: { id: true, userId: true, roomId: true, stationId: true, room: { select: { name: true } } } },
  records: { where: { deletedAt: null }, select: { administeredAt: true }, take: 1 },
} satisfies Prisma.VaccinationOrderItemInclude;
export type VaccinationQueueItemRow = Prisma.VaccinationOrderItemGetPayload<{ include: typeof QUEUE_ITEM_INCLUDE }>;

const SESSION_SELECT = { id: true, userId: true, roomId: true, stationId: true, workDate: true, version: true, room: { select: { name: true } } } satisfies Prisma.VaccinationStationSessionSelect;
export type VaccinationSessionRow = Prisma.VaccinationStationSessionGetPayload<{ select: typeof SESSION_SELECT }>;

export interface VaccinationRecordData {
  patientId: string;
  branchId: string;
  encounterId: string;
  orderItemId: string;
  vaccineId: string;
  drugId: string;
  doseNo: number;
  kind: string;
  warehouseId: string;
  batchId: string;
  batchNo: string;
  expiryDate: Date | null;
  stockIssueId: string;
  lotChangeReason: string | null;
  administeredAt: Date;
  siteCode: string;
  siteNote: string | null;
  administeredBy: string;
  roomId: string;
  stationId: string;
  signedAt: Date;
  signedBy: string;
  /** Số phút theo dõi sau tiêm theo cấu hình lúc ghi mũi (lát 4c). */
  observationMinutes: number;
}

const SESSION_CHANGED_REASON = 'Đổi phòng/bàn tiêm';

/**
 * Chỗ DUY NHẤT gọi Prisma cho phiên trực bàn tiêm (`vaccination_station_session`), nhận ca / kết quả tiêm trên `vaccination_order_item` và sổ tiêm
 * (`vaccination_record`) — docs/DECISIONS.md #341 lát 4b. Mọi hàm chạy trong transaction của nơi gọi, lọc `tenant_id` + chi nhánh (phiếu chỉ định theo chi nhánh lượt
 * khám). UPDATE trạng thái kèm điều kiện trạng thái hiện tại và trả số dòng (0 = đã đổi ở nơi khác).
 */
@Injectable()
export class VaccinationQueueRepository {
  // ---------- Phòng / bàn trực ----------

  listRooms(tx: Prisma.TransactionClient, tenantId: string, branchId: string) {
    return tx.room.findMany({
      where: { tenantId, branchId, roomKind: 'VACCINATION', isActive: true, deletedAt: null },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        examStations: { where: { deletedAt: null, isActive: true }, orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }], select: { id: true, name: true } },
      },
    });
  }

  findStation(tx: Prisma.TransactionClient, tenantId: string, branchId: string, roomId: string, stationId: string) {
    return tx.examStation.findFirst({
      where: { tenantId, branchId, id: stationId, roomId, deletedAt: null, isActive: true, room: { roomKind: 'VACCINATION', isActive: true, deletedAt: null } },
      select: { id: true, name: true },
    });
  }

  findStationNames(tx: Prisma.TransactionClient, tenantId: string, ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return Promise.resolve(new Map());
    return tx.examStation.findMany({ where: { tenantId, id: { in: [...new Set(ids)] } }, select: { id: true, name: true } }).then((rows) => new Map(rows.map((r) => [r.id, r.name])));
  }

  listSessions(tx: Prisma.TransactionClient, tenantId: string, branchId: string, workDate: Date): Promise<VaccinationSessionRow[]> {
    return tx.vaccinationStationSession.findMany({ where: { tenantId, branchId, workDate, deletedAt: null }, select: SESSION_SELECT });
  }

  findSessionOfUser(tx: Prisma.TransactionClient, tenantId: string, branchId: string, userId: string, workDate: Date): Promise<VaccinationSessionRow | null> {
    return tx.vaccinationStationSession.findFirst({ where: { tenantId, branchId, userId, workDate, deletedAt: null }, select: SESSION_SELECT });
  }

  /** Lựa chọn gần nhất của người dùng ở chi nhánh (kể cả phiên đã đổi trong ngày) — chọn sẵn trong hộp. */
  findLastChoice(tx: Prisma.TransactionClient, tenantId: string, branchId: string, userId: string) {
    return tx.vaccinationStationSession.findFirst({
      where: { tenantId, branchId, userId },
      orderBy: [{ workDate: 'desc' }, { createdAt: 'desc' }],
      select: { roomId: true, stationId: true },
    });
  }

  createSession(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: { branchId: string; roomId: string; stationId: string; workDate: Date }): Promise<{ id: string }> {
    return tx.vaccinationStationSession.create({ data: { tenantId, userId: actorId, ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  async closeSession(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<number> {
    const r = await tx.vaccinationStationSession.updateMany({
      where: { tenantId, id, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: SESSION_CHANGED_REASON, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Đổi bàn: ca đang nhận (mũi chưa tiêm) đi theo sang phiên mới. */
  async moveClaims(tx: Prisma.TransactionClient, tenantId: string, fromSessionId: string, toSessionId: string, actorId: string): Promise<void> {
    await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, claimedSessionId: fromSessionId, status: 'ORDERED', deletedAt: null },
      data: { claimedSessionId: toSessionId, updatedBy: actorId, version: { increment: 1 } },
    });
  }

  // ---------- Hàng đợi ----------

  /** Mọi mũi (trừ đã huỷ) của phiếu chỉ định ĐÃ KÝ trong ngày ở chi nhánh. */
  listQueueItems(tx: Prisma.TransactionClient, tenantId: string, branchId: string, from: Date, to: Date): Promise<VaccinationQueueItemRow[]> {
    return tx.vaccinationOrderItem.findMany({
      where: { tenantId, deletedAt: null, status: { not: 'CANCELLED' }, order: { branchId, status: 'SIGNED', deletedAt: null, signedAt: { gte: from, lt: to } } },
      include: QUEUE_ITEM_INCLUDE,
      orderBy: [{ order: { signedAt: 'asc' } }, { sortOrder: 'asc' }, { id: 'asc' }],
    });
  }

  findQueueItem(tx: Prisma.TransactionClient, tenantId: string, branchId: string, itemId: string): Promise<VaccinationQueueItemRow | null> {
    return tx.vaccinationOrderItem.findFirst({
      where: { tenantId, id: itemId, deletedAt: null, order: { branchId, status: 'SIGNED', deletedAt: null } },
      include: QUEUE_ITEM_INCLUDE,
    });
  }

  /** Khoá hàng đợi của một lượt khám (2 bàn cùng gọi / cùng tiêm xếp hàng). */
  async lockEncounter(tx: Prisma.TransactionClient, tenantId: string, encounterId: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:vaccination-queue:${encounterId}`}, 0))`;
  }

  async claim(tx: Prisma.TransactionClient, tenantId: string, itemIds: readonly string[], sessionId: string, at: Date, actorId: string): Promise<number> {
    if (itemIds.length === 0) return 0;
    const r = await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, id: { in: [...itemIds] }, status: 'ORDERED', deletedAt: null, OR: [{ claimedSessionId: null }, { claimedSessionId: sessionId }] },
      data: { claimedSessionId: sessionId, claimedAt: at, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  async release(tx: Prisma.TransactionClient, tenantId: string, itemIds: readonly string[], sessionId: string, actorId: string): Promise<number> {
    if (itemIds.length === 0) return 0;
    const r = await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, id: { in: [...itemIds] }, status: 'ORDERED', deletedAt: null, claimedSessionId: sessionId },
      data: { claimedSessionId: null, claimedAt: null, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  async markAdministered(tx: Prisma.TransactionClient, tenantId: string, itemId: string, sessionId: string, at: Date, actorId: string): Promise<number> {
    const r = await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, id: itemId, status: 'ORDERED', deletedAt: null },
      data: { status: 'ADMINISTERED', claimedSessionId: sessionId, claimedAt: at, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  async markNotGiven(
    tx: Prisma.TransactionClient,
    tenantId: string,
    itemId: string,
    sessionId: string,
    data: { reason: string; note: string | null; at: Date },
    actorId: string,
  ): Promise<number> {
    const r = await tx.vaccinationOrderItem.updateMany({
      where: { tenantId, id: itemId, status: 'ORDERED', deletedAt: null },
      data: {
        status: 'NOT_GIVEN',
        notGivenReason: data.reason,
        notGivenNote: data.note,
        notGivenAt: data.at,
        notGivenBy: actorId,
        claimedSessionId: sessionId,
        claimedAt: data.at,
        updatedBy: actorId,
        version: { increment: 1 },
      },
    });
    return r.count;
  }

  createRecord(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: VaccinationRecordData): Promise<{ id: string }> {
    return tx.vaccinationRecord.create({ data: { tenantId, source: 'CLINIC', ...data, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  // ---------- Tra cứu phụ ----------

  async findUserNames(tx: Prisma.TransactionClient, tenantId: string, userIds: readonly string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const rows = await tx.userAccount.findMany({ where: { tenantId, id: { in: [...new Set(userIds)] } }, select: { id: true, fullName: true, displayName: true } });
    return new Map(rows.map((u) => [u.id, u.displayName?.trim() || u.fullName]));
  }

  async findBranchName(tx: Prisma.TransactionClient, tenantId: string, branchId: string): Promise<string> {
    const b = await tx.branch.findFirst({ where: { tenantId, id: branchId }, select: { name: true } });
    return b?.name ?? '';
  }
}
