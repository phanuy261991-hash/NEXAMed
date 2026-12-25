import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  ConcurrentModificationError,
  getVietnamDateString,
  suggestNextVaccineDoses,
  VaccinationRecordConflictError,
  VaccinationRecordInvalidError,
  vietnamDayRange,
  type ClinicConfigReaderPort,
} from '@nexamed/core';
import type {
  AmendVaccinationRecordRequest,
  CreateExternalVaccinationRequest,
  DoseAgeBound,
  GetVaccinationBookResponse,
  VaccinationBookRecord,
  VaccinationRecordSource,
  VaccinationSite,
  VaccineIntervalUnit,
} from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { VaccinationSubmissionService } from '../vaccination-interop/vaccination-submission.service';
import { productOf, vnDate } from './vaccination-order.helpers';
import { VaccinationRecordRepository, type VaccinationRecordCopy, type VaccinationRecordRow } from './vaccination-record.repository';
import { observationOf } from './vaccination-watch.service';
import { toDateOnly } from './vaccine-pack-detail';

interface Ctx {
  tenantId: string;
  branchId: string;
  actorId: string;
}

const NO_PRICES: ReadonlyMap<string, number | null> = new Map();
/** Giờ máy trạm có thể lệch máy chủ đôi chút — giờ tiêm "tương lai" trong biên này vẫn nhận. */
const CLOCK_SKEW_MS = 2 * 60_000;

const ageOf = (value: number | null, unit: string | null): DoseAgeBound | null => (value === null || unit === null ? null : { value, unit: unit as DoseAgeBound['unit'] });

/**
 * Sổ tiêm ở hồ sơ bệnh nhân (docs/DECISIONS.md #341 lát 4c, mockup 1/5). Sổ theo BỆNH NHÂN, chung cả công ty: xem cần `patient.read`; ghi mũi tiêm nơi khác và đính chính cần
 * `vaccination.record`. Mũi nơi khác không lô / sản phẩm / tiền / kho, `branch_id` trống. Đính chính = bản mới có lý do (bản cũ xoá mềm): mũi nơi khác sửa mọi ô; mũi tại
 * phòng khám chỉ giờ tiêm (cùng ngày), vị trí và tình trạng sau tiêm, và chỉ ở chi nhánh đã tiêm.
 */
@Injectable()
export class VaccinationBookService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly records: VaccinationRecordRepository,
    private readonly interop: VaccinationSubmissionService,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
  ) {}

  async getBook(ctx: Ctx, patientId: string): Promise<GetVaccinationBookResponse> {
    const soonDays = await this.soonDays(ctx.tenantId);
    return this.unitOfWork.runInTenantScope(ctx.tenantId, (tx) => this.loadBook(tx, ctx, patientId, soonDays));
  }

  /** "Ghi mũi đã tiêm nơi khác": dòng sổ đã ký, khoá sau khi lưu. */
  async createExternal(ctx: Ctx, patientId: string, dto: CreateExternalVaccinationRequest, meta: RequestMeta): Promise<GetVaccinationBookResponse> {
    const soonDays = await this.soonDays(ctx.tenantId);
    return this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
      const patient = await this.records.findPatient(tx, ctx.tenantId, patientId);
      if (!patient) throw new NotFoundException('Không tìm thấy bệnh nhân.');
      const administeredAt = await this.validateExternal(tx, ctx.tenantId, patient.dob, dto);
      const now = new Date();
      const created = await this.records.createRecord(tx, ctx.tenantId, ctx.actorId, {
        patientId,
        source: 'EXTERNAL',
        vaccineId: dto.vaccineId,
        doseNo: dto.doseNo,
        administeredAt,
        externalPlace: dto.place,
        note: dto.note ?? null,
        signedAt: now,
        signedBy: ctx.actorId,
      });
      await writeAuditLog(tx, ctx.tenantId, {
        actorId: ctx.actorId,
        action: 'vaccination.external_recorded',
        entityType: 'vaccination_record',
        entityId: created.id,
        afterJson: { patientId, vaccineId: dto.vaccineId, doseNo: dto.doseNo, administeredDate: dto.administeredDate },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.loadBook(tx, ctx, patientId, soonDays);
    });
  }

  async amend(ctx: Ctx, recordId: string, dto: AmendVaccinationRecordRequest, meta: RequestMeta): Promise<GetVaccinationBookResponse> {
    const soonDays = await this.soonDays(ctx.tenantId);
    try {
      return await this.unitOfWork.runInTenantScope(ctx.tenantId, async (tx) => {
        await this.records.lockRecord(tx, ctx.tenantId, recordId);
        const old = await this.records.findById(tx, ctx.tenantId, recordId);
        if (!old) throw new NotFoundException('Không tìm thấy mũi tiêm này.');
        const now = new Date();
        let copy: VaccinationRecordCopy;
        if (old.source === 'EXTERNAL') {
          if (!dto.external) throw new VaccinationRecordInvalidError('Mũi tiêm nơi khác: gửi phần đính chính của mũi nơi khác.');
          const administeredAt = await this.validateExternal(tx, ctx.tenantId, old.patient.dob, dto.external);
          copy = {
            ...this.copyOf(old),
            vaccineId: dto.external.vaccineId,
            doseNo: dto.external.doseNo,
            administeredAt,
            externalPlace: dto.external.place,
            note: dto.external.note ?? null,
          };
        } else {
          if (!dto.clinic) throw new VaccinationRecordInvalidError('Mũi tiêm tại phòng khám: chỉ đính chính giờ tiêm, vị trí tiêm và tình trạng sau tiêm.');
          if (old.branchId !== ctx.branchId) throw new VaccinationRecordConflictError('Mũi này tiêm ở chi nhánh khác — đính chính ở chi nhánh đã tiêm.');
          const administeredAt = new Date(dto.clinic.administeredAt);
          if (getVietnamDateString(administeredAt) !== getVietnamDateString(old.administeredAt) || administeredAt.getTime() > now.getTime() + CLOCK_SKEW_MS) {
            throw new VaccinationRecordInvalidError(`Giờ tiêm phải trong ngày ${vnDate(getVietnamDateString(old.administeredAt))} và không sau thời điểm hiện tại.`);
          }
          if (dto.clinic.reaction !== undefined && old.observations.length === 0) {
            throw new VaccinationRecordConflictError('Mũi này chưa hoàn thành theo dõi, chưa đính chính tình trạng sau tiêm được.');
          }
          copy = { ...this.copyOf(old), administeredAt, siteCode: dto.clinic.siteCode, siteNote: dto.clinic.siteNote ?? null };
        }
        // Xoá mềm bản cũ TRƯỚC (chỉ mục duy nhất theo mũi chỉ định chỉ tính dòng còn hiệu lực), rồi thêm bản mới.
        if ((await this.records.supersedeRecord(tx, ctx.tenantId, old.id, dto.version, ctx.actorId)) === 0) throw new ConcurrentModificationError();
        const created = await this.records.createRecord(tx, ctx.tenantId, ctx.actorId, {
          ...copy,
          signedAt: now,
          signedBy: ctx.actorId,
          supersedesId: old.id,
          amendmentReason: dto.reason,
        });
        // Mũi đã xếp hàng gửi lên hệ thống quốc gia (#353) trỏ sang bản mới; mũi nơi khác không có dòng nào nên không ảnh hưởng.
        await this.interop.syncAfterAmend(tx, ctx.tenantId, ctx.actorId, old.id, { recordId: created.id, administeredAt: copy.administeredAt as Date });
        const obs = old.observations[0];
        if (obs) {
          await this.records.supersedeObservation(tx, ctx.tenantId, obs.id, ctx.actorId);
          const reaction = dto.clinic?.reaction;
          await this.records.createObservation(tx, ctx.tenantId, ctx.actorId, {
            recordId: created.id,
            branchId: obs.branchId,
            confirmNo: obs.confirmNo,
            observedAt: obs.observedAt,
            observedBy: obs.observedBy,
            reaction: reaction ?? obs.reaction,
            reactionNote: reaction !== undefined ? (dto.clinic?.reactionNote ?? null) : obs.reactionNote,
            earlyLeaveReason: obs.earlyLeaveReason,
            signedAt: now,
            signedBy: ctx.actorId,
            supersedesId: obs.id,
            amendmentReason: dto.reason,
          });
        }
        await writeAuditLog(tx, ctx.tenantId, {
          actorId: ctx.actorId,
          action: 'vaccination.record_amended',
          entityType: 'vaccination_record',
          entityId: created.id,
          beforeJson: { recordId: old.id, vaccineId: old.vaccineId, doseNo: old.doseNo, administeredAt: old.administeredAt.toISOString(), siteCode: old.siteCode, reaction: obs?.reaction ?? null },
          afterJson: {
            supersedesId: old.id,
            source: old.source,
            vaccineId: copy.vaccineId,
            doseNo: copy.doseNo,
            administeredAt: (copy.administeredAt as Date).toISOString(),
            siteCode: copy.siteCode ?? null,
            reaction: dto.clinic?.reaction ?? obs?.reaction ?? null,
          },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
        return this.loadBook(tx, ctx, old.patientId, soonDays);
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002') throw new ConcurrentModificationError();
      throw e;
    }
  }

  // ---------- nội bộ ----------

  private async soonDays(tenantId: string): Promise<number> {
    // Port tự mở kết nối riêng → đọc cấu hình TRƯỚC khi mở giao dịch (#264).
    return (await this.clinicConfig.getVaccinationSettings(tenantId)).vaccineDoseSoonDays;
  }

  /** Mũi nơi khác: vắc-xin có mũi này trong lịch, ngày không ở tương lai và không trước ngày sinh. Trả thời điểm 00:00 giờ Việt Nam của ngày tiêm. */
  private async validateExternal(tx: Prisma.TransactionClient, tenantId: string, dob: Date | null, dto: { vaccineId: string; doseNo: number; administeredDate: string }): Promise<Date> {
    const vaccine = await this.records.findVaccine(tx, tenantId, dto.vaccineId);
    if (!vaccine) throw new NotFoundException('Không tìm thấy vắc-xin này trong danh mục.');
    if (!vaccine.doses.some((d) => d.doseNo === dto.doseNo)) throw new VaccinationRecordInvalidError(`${vaccine.name} không có mũi ${dto.doseNo} trong lịch tiêm.`);
    if (dto.administeredDate > getVietnamDateString()) throw new VaccinationRecordInvalidError('Ngày tiêm không được sau hôm nay.');
    if (dob && dto.administeredDate < toDateOnly(dob)) throw new VaccinationRecordInvalidError('Ngày tiêm không được trước ngày sinh.');
    return vietnamDayRange(dto.administeredDate).startUtc;
  }

  /** Chép mọi cột nội dung của dòng sổ sang bản đính chính. */
  private copyOf(r: VaccinationRecordRow): VaccinationRecordCopy {
    return {
      patientId: r.patientId,
      source: r.source,
      branchId: r.branchId,
      encounterId: r.encounterId,
      orderItemId: r.orderItemId,
      vaccineId: r.vaccineId,
      drugId: r.drugId,
      doseNo: r.doseNo,
      kind: r.kind,
      warehouseId: r.warehouseId,
      batchId: r.batchId,
      batchNo: r.batchNo,
      expiryDate: r.expiryDate,
      stockIssueId: r.stockIssueId,
      lotChangeReason: r.lotChangeReason,
      administeredAt: r.administeredAt,
      siteCode: r.siteCode,
      siteNote: r.siteNote,
      administeredBy: r.administeredBy,
      roomId: r.roomId,
      stationId: r.stationId,
      observationMinutes: r.observationMinutes,
      externalPlace: r.externalPlace,
      note: r.note,
    };
  }

  private async loadBook(tx: Prisma.TransactionClient, ctx: Ctx, patientId: string, soonDays: number): Promise<GetVaccinationBookResponse> {
    const patient = await this.records.findPatient(tx, ctx.tenantId, patientId);
    if (!patient) throw new NotFoundException('Không tìm thấy bệnh nhân.');
    const [rows, amended, vaccines] = await Promise.all([
      this.records.listForPatient(tx, ctx.tenantId, patientId),
      this.records.listAmendedForPatient(tx, ctx.tenantId, patientId),
      this.records.listActiveVaccines(tx, ctx.tenantId),
    ]);
    const [doseCounts, users, branches, roomNames, stations] = await Promise.all([
      this.records.doseCounts(tx, ctx.tenantId, rows.map((r) => r.vaccineId)),
      this.records.userNames(tx, ctx.tenantId, [
        ...rows.flatMap((r) => [r.administeredBy, r.createdBy, r.observations[0]?.observedBy ?? null]),
        ...amended.map((a) => a.createdBy),
      ]),
      this.records.branchNames(tx, ctx.tenantId, rows.map((r) => r.branchId)),
      this.records.roomNames(tx, ctx.tenantId, rows.map((r) => r.roomId)),
      this.records.stationNames(tx, ctx.tenantId, rows.map((r) => r.stationId)),
    ]);
    const amendedById = new Map(amended.map((a) => [a.id, a]));

    const records: VaccinationBookRecord[] = rows.map((r) => {
      const history: VaccinationBookRecord['history'] = [];
      let cur: { supersedesId: string | null; amendmentReason: string | null; createdAt: Date; createdBy: string } | undefined = r;
      while (cur?.supersedesId) {
        history.push({ at: cur.createdAt.toISOString(), byName: users.get(cur.createdBy) ?? '', reason: cur.amendmentReason ?? '' });
        cur = amendedById.get(cur.supersedesId);
      }
      const clinic = r.source === 'CLINIC';
      return {
        id: r.id,
        version: r.version,
        source: r.source as VaccinationRecordSource,
        vaccineId: r.vaccineId,
        vaccineName: r.vaccine.name,
        doseNo: r.doseNo,
        doseCount: doseCounts.get(r.vaccineId) ?? r.doseNo,
        administeredAt: r.administeredAt.toISOString(),
        kind: (r.kind as 'PACK' | 'SINGLE' | null) ?? null,
        product: r.orderItem ? productOf(r.orderItem.drug, NO_PRICES) : null,
        batchNo: r.batchNo,
        expiryDate: r.expiryDate ? toDateOnly(r.expiryDate) : null,
        siteCode: (r.siteCode as VaccinationSite | null) ?? null,
        siteNote: r.siteNote,
        branchName: r.branchId ? (branches.get(r.branchId) ?? null) : null,
        roomName: r.roomId ? (roomNames.get(r.roomId) ?? null) : null,
        stationName: r.stationId ? (stations.get(r.stationId) ?? null) : null,
        nurseName: r.administeredBy ? (users.get(r.administeredBy) ?? null) : null,
        lotChangeReason: r.lotChangeReason,
        observationMinutes: r.observationMinutes,
        observation: observationOf(r, users),
        externalPlace: r.externalPlace,
        note: r.note,
        recordedByName: users.get(r.createdBy) ?? '',
        amendableHere: !clinic || r.branchId === ctx.branchId,
        history,
      };
    });

    const scheduled = vaccines.filter((v) => v.doses.length > 0);
    const nextDoses = patient.dob
      ? suggestNextVaccineDoses({
          dob: toDateOnly(patient.dob),
          today: getVietnamDateString(),
          soonDays,
          vaccines: scheduled.map((v) => ({
            vaccineId: v.id,
            vaccineName: v.name,
            doses: v.doses.map((d) => ({
              doseNo: d.doseNo,
              minAge: { value: d.minAgeValue, unit: d.minAgeUnit as DoseAgeBound['unit'] },
              recommendedAge: ageOf(d.recommendedAgeValue, d.recommendedAgeUnit),
              minInterval: d.minIntervalValue === null || d.minIntervalUnit === null ? null : { value: d.minIntervalValue, unit: d.minIntervalUnit as VaccineIntervalUnit },
            })),
          })),
          records: rows.map((r) => ({ vaccineId: r.vaccineId, doseNo: r.doseNo, date: getVietnamDateString(r.administeredAt) })),
        })
      : [];
    const guardian = patient.relativeFullName?.trim() ? [patient.relativeFullName.trim(), patient.relativeRelationship?.trim()].filter(Boolean).join(' — ') : null;
    return {
      patient: {
        id: patient.id,
        fullName: patient.fullName,
        patientCode: patient.patientCode,
        dob: patient.dob ? toDateOnly(patient.dob) : null,
        gender: patient.gender,
        guardianName: guardian,
      },
      records,
      nextDoses,
      vaccines: scheduled.map((v) => ({ id: v.id, name: v.name, doseCount: v.doses.length })),
    };
  }
}
