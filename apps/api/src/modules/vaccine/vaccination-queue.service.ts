import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  DOCTOR_DIRECTORY_PORT,
  getVietnamDateString,
  VaccinationAdministerInvalidError,
  VaccinationQueueConflictError,
  vietnamDayRange,
  type ClinicConfigReaderPort,
  type DoctorDirectoryPort,
} from '@nexamed/core';
import type {
  AdministerVaccinationRequest,
  DataScope,
  GetVaccinationAdministerResponse,
  GetVaccinationQueueResponse,
  GetVaccinationStationsResponse,
  NotGivenVaccinationRequest,
  StartVaccinationSessionRequest,
  VaccinationNotGivenReason,
  VaccinationQueueDose,
  VaccinationQueueDoseStatus,
  VaccinationQueueRow,
  VaccinationSession,
  VaccinePackStatus,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { isSelectableWarehouse, resolveActorDepartmentId } from '../../common/warehouse-scope.helper';
import { WarehouseRepository } from '../drug/warehouse.repository';
import { InventoryBatchRepository } from '../inventory/inventory-batch.repository';
import { StockIssueService } from '../inventory/stock-issue.service';
import { PatientAllergenRepository } from '../patient/patient-allergen.repository';
import { VaccinationSubmissionService } from '../vaccination-interop/vaccination-submission.service';
import { productOf } from './vaccination-order.helpers';
import { VaccinationQueueRepository, type VaccinationQueueItemRow, type VaccinationSessionRow } from './vaccination-queue.repository';
import { VaccinePackRepository } from './vaccine-pack.repository';
import { doseCountsOf, fromDateOnly, toDateOnly } from './vaccine-pack-detail';

interface Ctx {
  tenantId: string;
  branchId: string;
  actorId: string;
  dataScope: DataScope;
}

/** Giờ máy trạm có thể lệch máy chủ đôi chút — giờ tiêm "tương lai" trong biên này vẫn nhận. */
const CLOCK_SKEW_MS = 2 * 60_000;
const NO_PRICES: ReadonlyMap<string, number | null> = new Map();

/** Trạng thái một mũi trên hàng đợi + lúc thu tiền (gói: ngày thu gói; tiêm lẻ: lần thu gần nhất của hoá đơn). */
function doseState(item: VaccinationQueueItemRow): { status: VaccinationQueueDoseStatus; paidAt: Date | null } {
  if (item.status === 'ADMINISTERED') return { status: 'ADMINISTERED', paidAt: null };
  if (item.status === 'NOT_GIVEN') return { status: 'NOT_GIVEN', paidAt: null };
  if (item.kind === 'PACK') {
    const pack = item.packItem?.pack;
    return pack?.status === 'PAID' ? { status: 'READY', paidAt: pack.paidAt } : { status: 'WAITING_PAYMENT', paidAt: null };
  }
  const invoice = item.invoiceLines[0]?.invoice;
  return invoice?.status === 'PAID' ? { status: 'READY', paidAt: invoice.payments[0]?.paidAt ?? null } : { status: 'WAITING_PAYMENT', paidAt: null };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/**
 * Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b, mockup B/C/2). Quyền `vaccination.administer`. THEO CHI NHÁNH: phòng/bàn, phiên trực, hàng đợi, kho
 * trừ đều của chi nhánh đang làm việc (mũi của chi nhánh khác → 404). Sổ tiêm (`vaccination_record`) theo BỆNH NHÂN, chung cả công ty.
 * Mũi vào hàng đợi khi phiếu chỉ định đã ký VÀ đã thu (gói đã thu / dòng tiêm lẻ đã thu) — không chờ Hoàn tất khám.
 */
@Injectable()
export class VaccinationQueueService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: VaccinationQueueRepository,
    private readonly packs: VaccinePackRepository,
    private readonly warehouses: WarehouseRepository,
    private readonly batches: InventoryBatchRepository,
    private readonly stockIssues: StockIssueService,
    private readonly allergens: PatientAllergenRepository,
    private readonly interop: VaccinationSubmissionService,
    @Inject(DOCTOR_DIRECTORY_PORT) private readonly doctorDirectory: DoctorDirectoryPort,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

  // ---------- Phòng / bàn trực (mockup B) ----------

  getStations(ctx: Ctx): Promise<GetVaccinationStationsResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, (tx) => this.loadStations(tx, ctx));
  }

  /** "Bắt đầu trực": chọn bàn hôm nay (đã có bàn khác thì đổi, ca đang nhận đi theo). Bàn đã có người khác trực → 409. */
  startSession(ctx: Ctx, dto: StartVaccinationSessionRequest, meta: RequestMeta): Promise<GetVaccinationStationsResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      const workDate = fromDateOnly(getVietnamDateString());
      const station = await this.repository.findStation(tx, ctx.tenantId, ctx.branchId, dto.roomId, dto.stationId);
      if (!station) throw new NotFoundException('Không tìm thấy bàn tiêm này ở chi nhánh đang làm việc.');
      const sessions = await this.repository.listSessions(tx, ctx.tenantId, ctx.branchId, workDate);
      const holder = sessions.find((s) => s.stationId === dto.stationId && s.userId !== ctx.actorId);
      if (holder) {
        const names = await this.repository.findUserNames(tx, ctx.tenantId, [holder.userId]);
        throw new VaccinationQueueConflictError(`${station.name} đang có ${names.get(holder.userId) ?? 'người khác'} trực. Chọn bàn khác.`);
      }
      const mine = sessions.find((s) => s.userId === ctx.actorId) ?? null;
      if (mine?.stationId === dto.stationId) return this.loadStations(tx, ctx);
      if (mine) await this.repository.closeSession(tx, ctx.tenantId, mine.id, ctx.actorId);
      let created: { id: string };
      try {
        created = await this.repository.createSession(tx, ctx.tenantId, ctx.actorId, { branchId: ctx.branchId, roomId: dto.roomId, stationId: dto.stationId, workDate });
      } catch (e) {
        // Hai người cùng bấm một bàn: chỉ mục duy nhất chặn người sau.
        if ((e as { code?: string }).code === 'P2002') throw new VaccinationQueueConflictError(`${station.name} vừa có người nhận trực. Chọn bàn khác.`);
        throw e;
      }
      if (mine) await this.repository.moveClaims(tx, ctx.tenantId, mine.id, created.id, ctx.actorId);
      await writeAuditLog(tx, ctx.tenantId, {
        actorId: ctx.actorId,
        action: 'vaccination_session.started',
        entityType: 'vaccination_station_session',
        entityId: created.id,
        afterJson: { roomId: dto.roomId, stationId: dto.stationId, previousSessionId: mine?.id ?? null },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.loadStations(tx, ctx);
    });
  }

  // ---------- Hàng đợi (mockup C) ----------

  getQueue(ctx: Ctx): Promise<GetVaccinationQueueResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, (tx) => this.loadQueue(tx, ctx));
  }

  /** "Gọi vào": nhận mọi mũi sẵn sàng của bệnh nhân về bàn mình. Bàn khác đang nhận → 409. */
  claim(ctx: Ctx, encounterId: string): Promise<GetVaccinationQueueResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      await this.repository.lockEncounter(tx, ctx.tenantId, encounterId);
      const items = (await this.repository.listQueueItems(tx, ctx.tenantId, ctx.branchId, ...this.todayRange())).filter((i) => i.order.encounterId === encounterId);
      if (items.length === 0) throw new NotFoundException('Không tìm thấy bệnh nhân này trong hàng đợi tiêm hôm nay.');
      const session = await this.requireSession(tx, ctx);
      const ready = items.filter((i) => doseState(i).status === 'READY');
      if (ready.length === 0) throw new VaccinationQueueConflictError('Bệnh nhân không còn mũi nào chờ tiêm (chưa thu tiền hoặc đã tiêm xong).');
      await this.assertNotClaimedElsewhere(tx, ctx, ready, session);
      await this.repository.claim(tx, ctx.tenantId, ready.map((i) => i.id), session.id, new Date(), ctx.actorId);
      return this.loadQueue(tx, ctx);
    });
  }

  /** "Trả lại hàng đợi": bỏ nhận các mũi chưa tiêm của bệnh nhân khỏi bàn mình. */
  release(ctx: Ctx, encounterId: string): Promise<GetVaccinationQueueResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      await this.repository.lockEncounter(tx, ctx.tenantId, encounterId);
      const items = (await this.repository.listQueueItems(tx, ctx.tenantId, ctx.branchId, ...this.todayRange())).filter((i) => i.order.encounterId === encounterId);
      if (items.length === 0) throw new NotFoundException('Không tìm thấy bệnh nhân này trong hàng đợi tiêm hôm nay.');
      const session = await this.requireSession(tx, ctx);
      await this.repository.release(tx, ctx.tenantId, items.filter((i) => i.status === 'ORDERED').map((i) => i.id), session.id, ctx.actorId);
      return this.loadQueue(tx, ctx);
    });
  }

  // ---------- Ghi mũi tiêm (mockup 2) ----------

  async getAdminister(ctx: Ctx, itemId: string, warehouseId: string | undefined): Promise<GetVaccinationAdministerResponse> {
    // Port tự mở kết nối riêng → đọc Khoa/Phòng của người tiêm TRƯỚC khi mở giao dịch (#264).
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, ctx.tenantId, ctx.actorId, ctx.dataScope);
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      if (!(await this.repository.findQueueItem(tx, ctx.tenantId, ctx.branchId, itemId))) throw new NotFoundException('Không tìm thấy mũi tiêm này ở chi nhánh đang làm việc.');
      const session = await this.requireSession(tx, ctx);
      const item = await this.requireReadyItem(tx, ctx, itemId, session);
      const today = getVietnamDateString();
      const { options, main } = await this.warehouseOptions(tx, ctx, actorDepartmentId);
      const chosen = warehouseId ? options.find((w) => w.id === warehouseId) : (options.find((w) => w.id === main?.id) ?? options[0]);
      if (warehouseId && !chosen) throw new NotFoundException('Không tìm thấy kho này ở chi nhánh đang làm việc.');
      const lots = chosen ? await this.usableLots(tx, ctx, item.drugId, chosen.id, today) : [];
      const rules = await this.packs.findDoseRules(tx, ctx.tenantId, [item.vaccineId]);
      const [names, allergens, weightGram] = await Promise.all([
        this.repository.findUserNames(tx, ctx.tenantId, item.order.signedBy ? [item.order.signedBy] : []),
        this.allergens.listForPatient(tx, ctx.tenantId, item.order.patientId),
        this.packs.findLatestWeightGram(tx, ctx.tenantId, item.order.patientId),
      ]);
      const pack = item.packItem?.pack ?? null;
      const patient = item.order.patient;
      return {
        itemId: item.id,
        patient: {
          id: patient.id,
          fullName: patient.fullName,
          patientCode: patient.patientCode,
          dob: toDateOnly(patient.dob),
          gender: patient.gender,
          weightGram,
          allergies: allergens.map((a) => a.allergenName),
        },
        order: { orderNo: item.order.orderNo, signedAt: (item.order.signedAt as Date).toISOString(), signedByName: item.order.signedBy ? (names.get(item.order.signedBy) ?? null) : null },
        dose: {
          kind: item.kind as 'PACK' | 'SINGLE',
          vaccineName: item.vaccine.name,
          doseNo: item.doseNo,
          doseCount: doseCountsOf(rules).get(item.vaccineId) ?? item.doseNo,
          product: productOf(item.drug, NO_PRICES),
          note: item.note,
          pack: pack
            ? {
                packId: pack.id,
                packNo: pack.packNo,
                name: pack.name,
                status: pack.status as VaccinePackStatus,
                position: pack.items.findIndex((i) => i.id === item.packItemId) + 1,
                itemCount: pack.items.length,
              }
            : null,
          paidAt: doseState(item).paidAt?.toISOString() ?? null,
        },
        session: await this.toSession(tx, ctx, session),
        warehouses: options.map((w) => ({ id: w.id, name: w.name, isDefault: w.id === main?.id })),
        warehouseId: chosen?.id ?? null,
        lots: lots.map((l) => ({ batchId: l.batchId, batchNo: l.batchNo, expiryDate: l.expiryDate ? toDateOnly(l.expiryDate) : null, quantityOnHand: l.quantityOnHand })),
        interopMissing: await this.interop.missingForDose(tx, ctx.tenantId, patient.id, { vaccine: item.vaccine, doseNo: item.doseNo, productName: item.drug.name }),
      };
    });
  }

  /** "Ký & bắt đầu theo dõi": phiếu xuất "Xuất tiêm chủng" trừ đúng lô + dòng sổ tiêm đã ký + mũi "Đã tiêm" — cùng một transaction. */
  async administer(ctx: Ctx, itemId: string, dto: AdministerVaccinationRequest, meta: RequestMeta): Promise<GetVaccinationQueueResponse> {
    const actorDepartmentId = await resolveActorDepartmentId(this.doctorDirectory, ctx.tenantId, ctx.actorId, ctx.dataScope);
    // Số phút theo dõi sau tiêm (lát 4c) chụp vào dòng sổ lúc ghi mũi — port đọc TRƯỚC khi mở giao dịch.
    const { vaccineObservationMinutes } = await this.clinicConfig.getVaccinationSettings(ctx.tenantId);
    try {
      return await this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
        const preview = await this.repository.findQueueItem(tx, ctx.tenantId, ctx.branchId, itemId);
        if (!preview) throw new NotFoundException('Không tìm thấy mũi tiêm này ở chi nhánh đang làm việc.');
        const session = await this.requireSession(tx, ctx);
        await this.repository.lockEncounter(tx, ctx.tenantId, preview.order.encounterId);
        const item = await this.requireReadyItem(tx, ctx, itemId, session);

        const now = new Date();
        const today = getVietnamDateString(now);
        const administeredAt = new Date(dto.administeredAt);
        if (getVietnamDateString(administeredAt) !== today || administeredAt.getTime() > now.getTime() + CLOCK_SKEW_MS) {
          throw new VaccinationAdministerInvalidError('Giờ tiêm phải trong hôm nay và không sau thời điểm hiện tại.');
        }
        const { options } = await this.warehouseOptions(tx, ctx, actorDepartmentId);
        const warehouse = options.find((w) => w.id === dto.warehouseId);
        if (!warehouse) throw new NotFoundException('Không tìm thấy kho này ở chi nhánh đang làm việc.');
        const lots = await this.usableLots(tx, ctx, item.drugId, warehouse.id, today);
        const lot = lots.find((l) => l.batchId === dto.batchId);
        if (!lot) throw new VaccinationAdministerInvalidError(`Lô đã chọn không còn dùng được ở ${warehouse.name} (hết tồn, hết hạn hoặc không đúng sản phẩm). Tải lại rồi chọn lô khác.`);
        const suggested = lots[0]!;
        const lotChangeReason = lot.batchId === suggested.batchId ? null : dto.lotChangeReason?.trim() || null;
        if (lot.batchId !== suggested.batchId && !lotChangeReason) throw new VaccinationAdministerInvalidError(`Chọn lô khác lô gợi ý (${suggested.batchNo}) thì ghi lý do đổi lô.`);

        const issue = await this.stockIssues.createVaccinationIssue(tx, ctx.tenantId, ctx.actorId, {
          warehouseId: warehouse.id,
          encounterId: item.order.encounterId,
          vaccinationOrderItemId: item.id,
          performedBy: ctx.actorId,
          occurredAt: administeredAt,
          note: `Tiêm chủng, phiếu chỉ định ${item.order.orderNo}`,
          lines: [{ drugId: item.drugId, batchId: lot.batchId, quantity: 1, unitCost: lot.unitCost }],
        });
        const record = await this.repository.createRecord(tx, ctx.tenantId, ctx.actorId, {
          patientId: item.order.patientId,
          branchId: ctx.branchId,
          encounterId: item.order.encounterId,
          orderItemId: item.id,
          vaccineId: item.vaccineId,
          drugId: item.drugId,
          doseNo: item.doseNo,
          kind: item.kind,
          warehouseId: warehouse.id,
          batchId: lot.batchId,
          batchNo: lot.batchNo,
          expiryDate: lot.expiryDate,
          stockIssueId: issue.id,
          lotChangeReason,
          administeredAt,
          siteCode: dto.siteCode,
          siteNote: dto.siteNote?.trim() || null,
          administeredBy: ctx.actorId,
          roomId: session.roomId,
          stationId: session.stationId,
          signedAt: now,
          signedBy: ctx.actorId,
          observationMinutes: vaccineObservationMinutes,
        });
        // Liên thông tiêm chủng quốc gia (#353): xếp hàng, bộ gửi nền gửi sau.
        await this.interop.enqueueIfEnabled(tx, ctx.tenantId, ctx.actorId, { branchId: ctx.branchId, recordId: record.id, administeredAt });
        if ((await this.repository.markAdministered(tx, ctx.tenantId, item.id, session.id, now, ctx.actorId)) === 0) {
          throw new VaccinationQueueConflictError('Mũi này vừa được ghi ở bàn khác. Tải lại hàng đợi.');
        }
        await writeAuditLog(tx, ctx.tenantId, {
          actorId: ctx.actorId,
          action: 'vaccination.administered',
          entityType: 'vaccination_record',
          entityId: record.id,
          afterJson: { itemId: item.id, encounterId: item.order.encounterId, batchId: lot.batchId, stockIssueId: issue.id, siteCode: dto.siteCode, lotChanged: lotChangeReason !== null },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return this.loadQueue(tx, ctx);
      });
    } catch (e) {
      // Hai bàn cùng ghi một mũi: chỉ mục duy nhất của sổ tiêm / phiếu xuất chặn lần sau.
      if ((e as { code?: string }).code === 'P2002') throw new VaccinationQueueConflictError('Mũi này vừa được ghi ở bàn khác. Tải lại hàng đợi.');
      throw e;
    }
  }

  /** "Không tiêm được": mũi gói trở về gói (giữ ngày dự kiến); mũi lẻ đã thu → chờ hoàn tiền (lát 4d). */
  notGiven(ctx: Ctx, itemId: string, dto: NotGivenVaccinationRequest, meta: RequestMeta): Promise<GetVaccinationQueueResponse> {
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      const preview = await this.repository.findQueueItem(tx, ctx.tenantId, ctx.branchId, itemId);
      if (!preview) throw new NotFoundException('Không tìm thấy mũi tiêm này ở chi nhánh đang làm việc.');
      const session = await this.requireSession(tx, ctx);
      await this.repository.lockEncounter(tx, ctx.tenantId, preview.order.encounterId);
      const item = await this.requireReadyItem(tx, ctx, itemId, session);
      const note = dto.note?.trim() || null;
      if ((await this.repository.markNotGiven(tx, ctx.tenantId, item.id, session.id, { reason: dto.reason, note, at: new Date() }, ctx.actorId)) === 0) {
        throw new VaccinationQueueConflictError('Mũi này vừa được ghi ở bàn khác. Tải lại hàng đợi.');
      }
      await writeAuditLog(tx, ctx.tenantId, {
        actorId: ctx.actorId,
        action: 'vaccination.not_given',
        entityType: 'vaccination_order',
        entityId: item.order.id,
        afterJson: { itemId: item.id, kind: item.kind, packItemId: item.packItemId, reason: dto.reason },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.loadQueue(tx, ctx);
    });
  }

  // ---------- nội bộ ----------

  private todayRange(): [Date, Date] {
    const { startUtc, endUtc } = vietnamDayRange(getVietnamDateString());
    return [startUtc, endUtc];
  }

  private async requireSession(tx: Prisma.TransactionClient, ctx: Ctx): Promise<VaccinationSessionRow> {
    const session = await this.repository.findSessionOfUser(tx, ctx.tenantId, ctx.branchId, ctx.actorId, fromDateOnly(getVietnamDateString()));
    if (!session) throw new VaccinationQueueConflictError('Bạn chưa chọn phòng và bàn tiêm hôm nay. Chọn bàn rồi thử lại.');
    return session;
  }

  /** Mũi sẵn sàng tiêm (đã ký + đã thu, chưa tiêm), không do bàn khác đang nhận. */
  private async requireReadyItem(tx: Prisma.TransactionClient, ctx: Ctx, itemId: string, session: VaccinationSessionRow): Promise<VaccinationQueueItemRow> {
    const item = await this.repository.findQueueItem(tx, ctx.tenantId, ctx.branchId, itemId);
    if (!item) throw new NotFoundException('Không tìm thấy mũi tiêm này ở chi nhánh đang làm việc.');
    const state = doseState(item).status;
    if (state === 'ADMINISTERED') throw new VaccinationQueueConflictError('Mũi này đã tiêm.');
    if (state === 'NOT_GIVEN') throw new VaccinationQueueConflictError('Mũi này đã ghi "Không tiêm được".');
    if (item.status === 'CANCELLED') throw new VaccinationQueueConflictError('Bác sĩ đã huỷ chỉ định mũi này.');
    if (state === 'WAITING_PAYMENT') throw new VaccinationQueueConflictError('Mũi này chưa thu tiền, chưa tiêm được.');
    await this.assertNotClaimedElsewhere(tx, ctx, [item], session);
    return item;
  }

  private async assertNotClaimedElsewhere(tx: Prisma.TransactionClient, ctx: Ctx, items: readonly VaccinationQueueItemRow[], session: VaccinationSessionRow): Promise<void> {
    const other = items.find((i) => i.claimedSession && i.claimedSession.id !== session.id)?.claimedSession;
    if (!other) return;
    const [names, stations] = await Promise.all([this.repository.findUserNames(tx, ctx.tenantId, [other.userId]), this.repository.findStationNames(tx, ctx.tenantId, [other.stationId])]);
    throw new VaccinationQueueConflictError(`Bệnh nhân đang được tiêm ở ${stations.get(other.stationId) ?? 'bàn khác'} · ${names.get(other.userId) ?? 'điều dưỡng khác'}.`);
  }

  private async warehouseOptions(tx: Prisma.TransactionClient, ctx: Ctx, actorDepartmentId: string | null) {
    const main = await this.warehouses.findDefault(tx, ctx.tenantId, ctx.branchId);
    const options = (await this.warehouses.list(tx, ctx.tenantId, [ctx.branchId]))
      .filter((w) => isSelectableWarehouse(w, main?.id ?? null, ctx.dataScope, actorDepartmentId))
      .sort((a, b) => Number(b.id === main?.id) - Number(a.id === main?.id) || a.name.localeCompare(b.name, 'vi'));
    return { options, main };
  }

  /** Lô còn tồn, chưa hết hạn của đúng mặt hàng ở kho — FEFO (lô đầu = gợi ý). */
  private async usableLots(tx: Prisma.TransactionClient, ctx: Ctx, drugId: string, warehouseId: string, today: string) {
    const rows = await this.batches.listWithBalanceForDrug(tx, ctx.tenantId, ctx.branchId, drugId, warehouseId);
    return rows.filter((b) => b.quantityOnHand > 0 && (!b.expiryDate || toDateOnly(b.expiryDate) >= today));
  }

  private async toSession(tx: Prisma.TransactionClient, ctx: Ctx, s: VaccinationSessionRow): Promise<VaccinationSession> {
    const [names, stations] = await Promise.all([this.repository.findUserNames(tx, ctx.tenantId, [s.userId]), this.repository.findStationNames(tx, ctx.tenantId, [s.stationId])]);
    return { id: s.id, roomId: s.roomId, roomName: s.room.name, stationId: s.stationId, stationName: stations.get(s.stationId) ?? '', userName: names.get(s.userId) ?? '' };
  }

  private async loadStations(tx: Prisma.TransactionClient, ctx: Ctx): Promise<GetVaccinationStationsResponse> {
    const workDate = getVietnamDateString();
    const [rooms, sessions, last, branchName] = await Promise.all([
      this.repository.listRooms(tx, ctx.tenantId, ctx.branchId),
      this.repository.listSessions(tx, ctx.tenantId, ctx.branchId, fromDateOnly(workDate)),
      this.repository.findLastChoice(tx, ctx.tenantId, ctx.branchId, ctx.actorId),
      this.repository.findBranchName(tx, ctx.tenantId, ctx.branchId),
    ]);
    const names = await this.repository.findUserNames(tx, ctx.tenantId, [ctx.actorId, ...sessions.map((s) => s.userId)]);
    const holderOf = new Map(sessions.filter((s) => s.userId !== ctx.actorId).map((s) => [s.stationId, names.get(s.userId) ?? '']));
    const mine = sessions.find((s) => s.userId === ctx.actorId) ?? null;
    const lastValid = last && rooms.some((r) => r.id === last.roomId && r.examStations.some((st) => st.id === last.stationId)) ? last : null;
    return {
      workDate,
      userName: names.get(ctx.actorId) ?? '',
      branchName,
      session: mine ? await this.toSession(tx, ctx, mine) : null,
      lastChoice: lastValid,
      rooms: rooms.map((r) => ({ id: r.id, name: r.name, stations: r.examStations.map((st) => ({ id: st.id, name: st.name, occupiedByName: holderOf.get(st.id) ?? null })) })),
    };
  }

  private async loadQueue(tx: Prisma.TransactionClient, ctx: Ctx): Promise<GetVaccinationQueueResponse> {
    const items = await this.repository.listQueueItems(tx, ctx.tenantId, ctx.branchId, ...this.todayRange());
    const mine = await this.repository.findSessionOfUser(tx, ctx.tenantId, ctx.branchId, ctx.actorId, fromDateOnly(getVietnamDateString()));
    const rules = await this.packs.findDoseRules(tx, ctx.tenantId, [...new Set(items.map((i) => i.vaccineId))]);
    const doseCounts = doseCountsOf(rules);
    const claimSessions = items.map((i) => i.claimedSession).filter((s): s is NonNullable<typeof s> => s !== null);
    const [nurseNames, stationNames] = await Promise.all([
      this.repository.findUserNames(tx, ctx.tenantId, claimSessions.map((s) => s.userId)),
      this.repository.findStationNames(tx, ctx.tenantId, claimSessions.map((s) => s.stationId)),
    ]);

    const byEncounter = new Map<string, VaccinationQueueItemRow[]>();
    for (const item of items) byEncounter.set(item.order.encounterId, [...(byEncounter.get(item.order.encounterId) ?? []), item]);

    type Draft = Omit<VaccinationQueueRow, 'ticketNo'> & { group: 'waiting' | 'inProgress' | 'done'; since: number };
    const drafts: Draft[] = [];
    let pendingPaymentCount = 0;
    for (const [encounterId, rows] of byEncounter) {
      const states = rows.map((r) => ({ row: r, ...doseState(r) }));
      const queued = states.filter((s) => s.status !== 'WAITING_PAYMENT');
      if (queued.length === 0) {
        pendingPaymentCount += 1;
        continue;
      }
      const ready = states.filter((s) => s.status === 'READY');
      const claimedBy = ready.find((s) => s.row.claimedSession)?.row.claimedSession ?? null;
      const since = Math.min(...queued.map((s) => Math.max((s.row.order.signedAt as Date).getTime(), s.paidAt?.getTime() ?? 0)));
      const patient = rows[0]!.order.patient;
      const doses: VaccinationQueueDose[] = states.map((s) => ({
        itemId: s.row.id,
        orderNo: s.row.order.orderNo,
        kind: s.row.kind as 'PACK' | 'SINGLE',
        status: s.status,
        vaccineName: s.row.vaccine.name,
        doseNo: s.row.doseNo,
        doseCount: doseCounts.get(s.row.vaccineId) ?? s.row.doseNo,
        product: productOf(s.row.drug, NO_PRICES),
        note: s.row.note,
        administeredAt: s.row.records[0]?.administeredAt.toISOString() ?? null,
        notGivenReason: (s.row.notGivenReason as VaccinationNotGivenReason | null) ?? null,
      }));
      drafts.push({
        group: ready.length === 0 ? 'done' : claimedBy ? 'inProgress' : 'waiting',
        since,
        encounterId,
        patient: { id: patient.id, fullName: patient.fullName, patientCode: patient.patientCode, dob: toDateOnly(patient.dob) },
        waitingSince: new Date(since).toISOString(),
        claim: claimedBy
          ? {
              roomName: claimedBy.room.name,
              stationName: stationNames.get(claimedBy.stationId) ?? '',
              nurseName: nurseNames.get(claimedBy.userId) ?? '',
              mine: claimedBy.id === mine?.id,
            }
          : null,
        doses,
      });
    }
    drafts.sort((a, b) => a.since - b.since || a.encounterId.localeCompare(b.encounterId));
    const rows = drafts.map((d, i) => ({ ...d, ticketNo: `T${pad2(i + 1)}` }));
    const pick = (group: Draft['group']): VaccinationQueueRow[] => rows.filter((r) => r.group === group).map(({ group: _g, since: _s, ...row }) => row);
    return { waiting: pick('waiting'), inProgress: pick('inProgress'), done: pick('done'), pendingPaymentCount };
  }
}
