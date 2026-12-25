import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

const DRUG_SELECT = { id: true, name: true, manufacturerCode: true, countryOfOrigin: true, isActive: true } satisfies Prisma.DrugSelect;
const LIVE_OBSERVATION = { where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 1 } satisfies Prisma.VaccinationRecord$observationsArgs;

/** Một dòng sổ tiêm kèm vắc-xin, sản phẩm (qua mũi của phiếu chỉ định), bệnh nhân và kết quả theo dõi còn hiệu lực. */
const RECORD_INCLUDE = {
  vaccine: { select: { name: true, postVaccinationAdvice: true } },
  orderItem: { select: { drug: { select: DRUG_SELECT } } },
  patient: { select: { id: true, fullName: true, patientCode: true, dob: true, gender: true } },
  observations: LIVE_OBSERVATION,
} satisfies Prisma.VaccinationRecordInclude;
export type VaccinationRecordRow = Prisma.VaccinationRecordGetPayload<{ include: typeof RECORD_INCLUDE }>;

/** Cột của dòng sổ được chép sang bản đính chính (mọi cột trừ khoá, nhật ký và cột đổi theo lần đính chính). */
export type VaccinationRecordCopy = Omit<
  Prisma.VaccinationRecordUncheckedCreateInput,
  'id' | 'tenantId' | 'createdAt' | 'updatedAt' | 'deletedAt' | 'deletedReason' | 'version' | 'createdBy' | 'updatedBy' | 'observations'
>;

export interface VaccinationObservationData {
  recordId: string;
  branchId: string;
  confirmNo: string;
  observedAt: Date;
  observedBy: string;
  reaction: string;
  reactionNote: string | null;
  earlyLeaveReason: string | null;
  signedAt: Date;
  signedBy: string;
  supersedesId?: string | null;
  amendmentReason?: string | null;
}

export const AMENDED_REASON = 'Đính chính';

/**
 * Chỗ DUY NHẤT gọi Prisma cho sổ tiêm ở hồ sơ và kết quả theo dõi sau tiêm (`vaccination_record`, `vaccination_observation` — docs/DECISIONS.md #341 lát 4c).
 * Sổ theo BỆNH NHÂN, chung cả công ty; màn Theo dõi lọc theo chi nhánh. Mọi hàm chạy trong transaction của nơi gọi và lọc `tenant_id`. Dòng đã ký không UPDATE nội dung —
 * đính chính = xoá mềm bản cũ (`deleted_reason`) rồi thêm bản mới trỏ `supersedes_id`.
 */
@Injectable()
export class VaccinationRecordRepository {
  /** Màn Theo dõi: mũi tại phòng khám của chi nhánh, tiêm trong khoảng [from, to), chưa có kết quả theo dõi; lọc phòng nếu có. */
  listWatching(tx: Prisma.TransactionClient, tenantId: string, branchId: string, from: Date, to: Date, roomId: string | null): Promise<VaccinationRecordRow[]> {
    return tx.vaccinationRecord.findMany({
      where: {
        tenantId,
        branchId,
        source: 'CLINIC',
        deletedAt: null,
        administeredAt: { gte: from, lt: to },
        observations: { none: { deletedAt: null } },
        ...(roomId ? { roomId } : {}),
      },
      include: RECORD_INCLUDE,
      orderBy: [{ administeredAt: 'asc' }, { id: 'asc' }],
    });
  }

  findById(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<VaccinationRecordRow | null> {
    return tx.vaccinationRecord.findFirst({ where: { tenantId, id, deletedAt: null }, include: RECORD_INCLUDE });
  }

  /** Khoá một dòng sổ (hai máy cùng hoàn thành / đính chính xếp hàng). */
  async lockRecord(tx: Prisma.TransactionClient, tenantId: string, id: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${tenantId}:vaccination-record:${id}`}, 0))`;
  }

  /** Sổ của bệnh nhân: mọi dòng còn hiệu lực, mới nhất trước. */
  listForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<VaccinationRecordRow[]> {
    return tx.vaccinationRecord.findMany({
      where: { tenantId, patientId, deletedAt: null },
      include: RECORD_INCLUDE,
      orderBy: [{ administeredAt: 'desc' }, { id: 'desc' }],
    });
  }

  /** Tên vắc-xin của từng mũi còn hiệu lực tiêm trước `before`, theo thứ tự thời gian — tóm tắt sổ tiêm trong bệnh án (#348). */
  async listVaccineNamesBefore(tx: Prisma.TransactionClient, tenantId: string, patientId: string, before: Date): Promise<string[]> {
    const rows = await tx.vaccinationRecord.findMany({
      where: { tenantId, patientId, deletedAt: null, administeredAt: { lt: before } },
      select: { vaccine: { select: { name: true } } },
      orderBy: [{ administeredAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map((r) => r.vaccine.name);
  }

  /** Các bản đã bị đính chính của bệnh nhân — dựng lịch sử đính chính. */
  listAmendedForPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
    return tx.vaccinationRecord.findMany({
      where: { tenantId, patientId, deletedAt: { not: null }, deletedReason: AMENDED_REASON },
      select: { id: true, supersedesId: true, amendmentReason: true, createdAt: true, createdBy: true },
    });
  }

  createRecord(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: VaccinationRecordCopy): Promise<{ id: string }> {
    return tx.vaccinationRecord.create({ data: { ...data, tenantId, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  /** Xoá mềm bản cũ khi đính chính — kèm `version` (0 = đã đổi ở nơi khác). */
  async supersedeRecord(tx: Prisma.TransactionClient, tenantId: string, id: string, expectedVersion: number, actorId: string): Promise<number> {
    const r = await tx.vaccinationRecord.updateMany({
      where: { tenantId, id, deletedAt: null, version: expectedVersion },
      data: { deletedAt: new Date(), deletedReason: AMENDED_REASON, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  createObservation(tx: Prisma.TransactionClient, tenantId: string, actorId: string, data: VaccinationObservationData): Promise<{ id: string }> {
    return tx.vaccinationObservation.create({ data: { ...data, tenantId, createdBy: actorId, updatedBy: actorId }, select: { id: true } });
  }

  async supersedeObservation(tx: Prisma.TransactionClient, tenantId: string, id: string, actorId: string): Promise<number> {
    const r = await tx.vaccinationObservation.updateMany({
      where: { tenantId, id, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: AMENDED_REASON, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  /** Gộp hồ sơ: mũi tiêm nơi khác (không có lượt khám) chuyển riêng — mũi tại phòng khám đi theo lượt khám (FK 4 cột ON UPDATE CASCADE). Gồm cả bản đã đính chính. */
  async moveExternal(tx: Prisma.TransactionClient, tenantId: string, fromPatientId: string, toPatientId: string, actorId: string): Promise<number> {
    const r = await tx.vaccinationRecord.updateMany({
      where: { tenantId, patientId: fromPatientId, encounterId: null },
      data: { patientId: toPatientId, updatedBy: actorId, version: { increment: 1 } },
    });
    return r.count;
  }

  // ---------- Tra cứu phụ ----------

  findPatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
    return tx.patient.findFirst({
      where: { tenantId, id: patientId, deletedAt: null },
      select: { id: true, fullName: true, patientCode: true, dob: true, gender: true, relativeFullName: true, relativeRelationship: true },
    });
  }

  /** Vắc-xin còn dùng kèm lịch mũi — gợi ý mũi kế tiếp, chọn vắc-xin khi ghi mũi nơi khác. */
  listActiveVaccines(tx: Prisma.TransactionClient, tenantId: string) {
    return tx.vaccine.findMany({
      where: { tenantId, deletedAt: null, isActive: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        doses: {
          where: { deletedAt: null },
          orderBy: { doseNo: 'asc' },
          select: { doseNo: true, minAgeValue: true, minAgeUnit: true, recommendedAgeValue: true, recommendedAgeUnit: true, minIntervalValue: true, minIntervalUnit: true },
        },
      },
    });
  }

  /** Số mũi trong lịch của từng vắc-xin (kể cả vắc-xin đã ngừng dùng — dòng sổ cũ vẫn hiện "x/y"). */
  async doseCounts(tx: Prisma.TransactionClient, tenantId: string, vaccineIds: readonly string[]): Promise<Map<string, number>> {
    if (vaccineIds.length === 0) return new Map();
    const rows = await tx.vaccineDose.groupBy({ by: ['vaccineId'], where: { tenantId, vaccineId: { in: [...new Set(vaccineIds)] }, deletedAt: null }, _count: { _all: true } });
    return new Map(rows.map((r) => [r.vaccineId, r._count._all]));
  }

  findVaccine(tx: Prisma.TransactionClient, tenantId: string, vaccineId: string) {
    return tx.vaccine.findFirst({
      where: { tenantId, id: vaccineId, deletedAt: null },
      select: { id: true, name: true, isActive: true, doses: { where: { deletedAt: null }, select: { doseNo: true } } },
    });
  }

  async userNames(tx: Prisma.TransactionClient, tenantId: string, ids: readonly (string | null)[]): Promise<Map<string, string>> {
    const list = [...new Set(ids.filter((i): i is string => !!i))];
    if (list.length === 0) return new Map();
    const rows = await tx.userAccount.findMany({ where: { tenantId, id: { in: list } }, select: { id: true, fullName: true, displayName: true } });
    return new Map(rows.map((u) => [u.id, u.displayName?.trim() || u.fullName]));
  }

  async branchNames(tx: Prisma.TransactionClient, tenantId: string, ids: readonly (string | null)[]): Promise<Map<string, string>> {
    const list = [...new Set(ids.filter((i): i is string => !!i))];
    if (list.length === 0) return new Map();
    const rows = await tx.branch.findMany({ where: { tenantId, id: { in: list } }, select: { id: true, name: true } });
    return new Map(rows.map((b) => [b.id, b.name]));
  }

  async roomNames(tx: Prisma.TransactionClient, tenantId: string, ids: readonly (string | null)[]): Promise<Map<string, string>> {
    const list = [...new Set(ids.filter((i): i is string => !!i))];
    if (list.length === 0) return new Map();
    const rows = await tx.room.findMany({ where: { tenantId, id: { in: list } }, select: { id: true, name: true } });
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  async stationNames(tx: Prisma.TransactionClient, tenantId: string, ids: readonly (string | null)[]): Promise<Map<string, string>> {
    const list = [...new Set(ids.filter((i): i is string => !!i))];
    if (list.length === 0) return new Map();
    const rows = await tx.examStation.findMany({ where: { tenantId, id: { in: list } }, select: { id: true, name: true } });
    return new Map(rows.map((s) => [s.id, s.name]));
  }

  listVaccinationRooms(tx: Prisma.TransactionClient, tenantId: string, branchId: string) {
    return tx.room.findMany({ where: { tenantId, branchId, roomKind: 'VACCINATION', isActive: true, deletedAt: null }, orderBy: [{ name: 'asc' }, { id: 'asc' }], select: { id: true, name: true } });
  }

  /** Phòng đang trực hôm nay của người dùng ở chi nhánh (nếu có). */
  async findDutyRoomId(tx: Prisma.TransactionClient, tenantId: string, branchId: string, userId: string, workDate: Date): Promise<string | null> {
    const s = await tx.vaccinationStationSession.findFirst({ where: { tenantId, branchId, userId, workDate, deletedAt: null }, select: { roomId: true } });
    return s?.roomId ?? null;
  }
}
