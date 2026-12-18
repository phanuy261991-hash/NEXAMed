import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  getVietnamDateString,
  VaccinationRecordConflictError,
  VaccinationRecordInvalidError,
  vietnamDayRange,
  type ClinicConfigReaderPort,
} from '@nexamed/core';
import type {
  CompleteVaccinationObservationRequest,
  CompleteVaccinationObservationResponse,
  GetVaccinationWatchResponse,
  VaccinationConfirmation,
  VaccinationObservation,
  VaccinationReaction,
  VaccinationSite,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { BusinessCodeService } from '../clinic/business-code.service';
import { productOf } from './vaccination-order.helpers';
import { VaccinationRecordRepository, type VaccinationRecordRow } from './vaccination-record.repository';
import { fromDateOnly, toDateOnly } from './vaccine-pack-detail';

interface Ctx {
  tenantId: string;
  branchId: string;
  actorId: string;
}

const NO_PRICES: ReadonlyMap<string, number | null> = new Map();
const NOT_FOUND = 'Không tìm thấy mũi tiêm này ở chi nhánh đang làm việc.';

/** Kết quả theo dõi còn hiệu lực của một dòng sổ → dạng trả về. */
export function observationOf(record: VaccinationRecordRow, names: ReadonlyMap<string, string>): VaccinationObservation | null {
  const o = record.observations[0];
  if (!o) return null;
  return {
    id: o.id,
    confirmNo: o.confirmNo,
    observedAt: o.observedAt.toISOString(),
    observedByName: names.get(o.observedBy) ?? '',
    reaction: o.reaction as VaccinationReaction,
    reactionNote: o.reactionNote,
    earlyLeaveReason: o.earlyLeaveReason,
  };
}

/** Dặn dò chung rồi dặn dò riêng của vắc-xin; đoạn trống bỏ. */
export function adviceOf(general: string, vaccineAdvice: string | null): string[] {
  return [general, vaccineAdvice ?? ''].map((s) => s.trim()).filter((s) => s !== '');
}

/**
 * Theo dõi sau tiêm + phiếu xác nhận (docs/DECISIONS.md #341 lát 4c, mockup D/M). Quyền `vaccination.administer` cho màn Theo dõi và "Hoàn thành"; in lại phiếu từ sổ cần
 * `patient.read`. THEO CHI NHÁNH: chỉ mũi tiêm tại chi nhánh đang làm việc (chi nhánh khác → 404). Về trước giờ được nhưng bắt buộc lý do (chủ dự án chốt 18/12/2026).
 */
@Injectable()
export class VaccinationWatchService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly records: VaccinationRecordRepository,
    private readonly businessCodes: BusinessCodeService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

  async getWatch(ctx: Ctx, roomParam: string | undefined): Promise<GetVaccinationWatchResponse> {
    const { vaccineObservationMinutes } = await this.clinicConfig.getVaccinationSettings(ctx.tenantId);
    return this.unitOfWork.runInTenantScope(ctx.tenantId, (tx) => this.loadWatch(tx, ctx, roomParam, vaccineObservationMinutes));
  }

  /** "Hoàn thành tiêm": kết quả theo dõi đã ký + số phiếu xác nhận, cùng một transaction. */
  async complete(ctx: Ctx, recordId: string, dto: CompleteVaccinationObservationRequest, roomParam: string | undefined, meta: RequestMeta): Promise<CompleteVaccinationObservationResponse> {
    // Port tự mở kết nối riêng → đọc cấu hình TRƯỚC khi mở giao dịch (#264).
    const { vaccinePostAdvice, vaccineObservationMinutes } = await this.clinicConfig.getVaccinationSettings(ctx.tenantId);
    try {
      return await this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
        await this.records.lockRecord(tx, ctx.tenantId, recordId);
        const record = await this.records.findById(tx, ctx.tenantId, recordId);
        if (!record || record.source !== 'CLINIC' || record.branchId !== ctx.branchId) throw new NotFoundException(NOT_FOUND);
        if (record.observations.length > 0) throw new VaccinationRecordConflictError('Mũi này đã hoàn thành theo dõi.');
        const now = new Date();
        const minutes = record.observationMinutes ?? 30;
        const early = now.getTime() < record.administeredAt.getTime() + minutes * 60_000;
        if (early && !dto.earlyLeaveReason) throw new VaccinationRecordInvalidError(`Chưa đủ ${minutes} phút theo dõi. Ghi lý do về trước giờ.`);
        const confirmNo = await this.businessCodes.generate(tx, ctx.tenantId, ctx.actorId, 'VACCINATION_CONFIRM', now);
        const observation = await this.records.createObservation(tx, ctx.tenantId, ctx.actorId, {
          recordId: record.id,
          branchId: ctx.branchId,
          confirmNo,
          observedAt: now,
          observedBy: ctx.actorId,
          reaction: dto.reaction,
          reactionNote: dto.reactionNote ?? null,
          earlyLeaveReason: early ? (dto.earlyLeaveReason ?? null) : null,
          signedAt: now,
          signedBy: ctx.actorId,
        });
        await writeAuditLog(tx, ctx.tenantId, {
          actorId: ctx.actorId,
          action: 'vaccination.observation_completed',
          entityType: 'vaccination_observation',
          entityId: observation.id,
          afterJson: { recordId: record.id, confirmNo, reaction: dto.reaction, earlyLeave: early },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        const fresh = (await this.records.findById(tx, ctx.tenantId, record.id)) as VaccinationRecordRow;
        return { watch: await this.loadWatch(tx, ctx, roomParam, vaccineObservationMinutes), confirmation: await this.toConfirmation(tx, ctx.tenantId, fresh, vaccinePostAdvice) };
      });
    } catch (e) {
      // Hai máy cùng hoàn thành: chỉ mục duy nhất (một kết quả còn hiệu lực mỗi mũi) chặn lần sau.
      if ((e as { code?: string }).code === 'P2002') throw new VaccinationRecordConflictError('Mũi này vừa được hoàn thành ở máy khác. Tải lại danh sách.');
      throw e;
    }
  }

  /** In lại phiếu xác nhận từ sổ tiêm — sổ đi theo người bệnh nên mọi chi nhánh xem được. */
  async getConfirmation(tenantId: string, recordId: string): Promise<VaccinationConfirmation> {
    const { vaccinePostAdvice } = await this.clinicConfig.getVaccinationSettings(tenantId);
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const record = await this.records.findById(tx, tenantId, recordId);
      if (!record || record.source !== 'CLINIC') throw new NotFoundException('Không tìm thấy mũi tiêm này.');
      if (record.observations.length === 0) throw new VaccinationRecordConflictError('Mũi này chưa hoàn thành theo dõi nên chưa có phiếu xác nhận.');
      return this.toConfirmation(tx, tenantId, record, vaccinePostAdvice);
    });
  }

  // ---------- nội bộ ----------

  private async loadWatch(tx: Prisma.TransactionClient, ctx: Ctx, roomParam: string | undefined, observationMinutes: number): Promise<GetVaccinationWatchResponse> {
    const today = getVietnamDateString();
    const rooms = await this.records.listVaccinationRooms(tx, ctx.tenantId, ctx.branchId);
    let roomId: string | null;
    if (roomParam === 'ALL') roomId = null;
    else if (roomParam) {
      if (!rooms.some((r) => r.id === roomParam)) throw new NotFoundException('Không tìm thấy phòng tiêm này ở chi nhánh đang làm việc.');
      roomId = roomParam;
    } else {
      const duty = await this.records.findDutyRoomId(tx, ctx.tenantId, ctx.branchId, ctx.actorId, fromDateOnly(today));
      roomId = duty && rooms.some((r) => r.id === duty) ? duty : null;
    }
    const { startUtc, endUtc } = vietnamDayRange(today);
    const rows = await this.records.listWatching(tx, ctx.tenantId, ctx.branchId, startUtc, endUtc, roomId);
    const [doseCounts, nurses, roomNames, stations] = await Promise.all([
      this.records.doseCounts(tx, ctx.tenantId, rows.map((r) => r.vaccineId)),
      this.records.userNames(tx, ctx.tenantId, rows.map((r) => r.administeredBy)),
      this.records.roomNames(tx, ctx.tenantId, rows.map((r) => r.roomId)),
      this.records.stationNames(tx, ctx.tenantId, rows.map((r) => r.stationId)),
    ]);
    return {
      serverNow: new Date().toISOString(),
      observationMinutes,
      rooms,
      roomId,
      rows: rows.map((r) => ({
        recordId: r.id,
        patient: { id: r.patient.id, fullName: r.patient.fullName, patientCode: r.patient.patientCode },
        kind: r.kind as 'PACK' | 'SINGLE',
        vaccineName: r.vaccine.name,
        doseNo: r.doseNo,
        doseCount: doseCounts.get(r.vaccineId) ?? r.doseNo,
        product: productOf(r.orderItem!.drug, NO_PRICES),
        administeredAt: r.administeredAt.toISOString(),
        observationMinutes: r.observationMinutes ?? 30,
        roomName: r.roomId ? (roomNames.get(r.roomId) ?? '') : '',
        stationName: r.stationId ? (stations.get(r.stationId) ?? '') : '',
        nurseName: r.administeredBy ? (nurses.get(r.administeredBy) ?? '') : '',
      })),
    };
  }

  private async toConfirmation(tx: Prisma.TransactionClient, tenantId: string, r: VaccinationRecordRow, generalAdvice: string): Promise<VaccinationConfirmation> {
    const [doseCounts, users, branches, roomNames, stations] = await Promise.all([
      this.records.doseCounts(tx, tenantId, [r.vaccineId]),
      this.records.userNames(tx, tenantId, [r.administeredBy, r.observations[0]?.observedBy ?? null]),
      this.records.branchNames(tx, tenantId, [r.branchId]),
      this.records.roomNames(tx, tenantId, [r.roomId]),
      this.records.stationNames(tx, tenantId, [r.stationId]),
    ]);
    return {
      recordId: r.id,
      patient: { fullName: r.patient.fullName, patientCode: r.patient.patientCode, dob: r.patient.dob ? toDateOnly(r.patient.dob) : null, gender: r.patient.gender },
      branchName: r.branchId ? (branches.get(r.branchId) ?? '') : '',
      roomName: r.roomId ? (roomNames.get(r.roomId) ?? '') : '',
      stationName: r.stationId ? (stations.get(r.stationId) ?? '') : '',
      nurseName: r.administeredBy ? (users.get(r.administeredBy) ?? '') : '',
      kind: r.kind as 'PACK' | 'SINGLE',
      vaccineName: r.vaccine.name,
      doseNo: r.doseNo,
      doseCount: doseCounts.get(r.vaccineId) ?? r.doseNo,
      product: productOf(r.orderItem!.drug, NO_PRICES),
      batchNo: r.batchNo ?? '',
      expiryDate: r.expiryDate ? toDateOnly(r.expiryDate) : null,
      administeredAt: r.administeredAt.toISOString(),
      siteCode: r.siteCode as VaccinationSite,
      siteNote: r.siteNote,
      observationMinutes: r.observationMinutes ?? 30,
      observation: observationOf(r, users) as VaccinationObservation,
      advice: adviceOf(generalAdvice, r.vaccine.postVaccinationAdvice),
    };
  }
}
