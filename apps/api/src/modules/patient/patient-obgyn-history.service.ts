import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ConcurrentModificationError, ObgynInvalidError, PatientAlreadyMergedError, REFERENCE_CATALOG_READER_PORT, SpecialtyNotEnabledError, getVietnamDateString, type ReferenceCatalogReaderPort } from '@nexamed/core';
import {
  RESTRICTED_INFO_ENTITY,
  formatObgynHistoryText,
  formatPara,
  resolvePara,
  specialtyCapabilities,
  type ObgynHistory,
  type ObgynHistoryResponse,
  type Para,
  type Pregnancy,
  type PregnancyOutcome,
  type PregnancyRecord,
  type SaveObgynHistoryRequest,
  type SavePregnancy,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { BreakGlassService } from '../iam/break-glass.service';
import { PatientBirthHistoryRepository } from './patient-birth-history.repository';
import { PatientObgynHistoryRepository, type ObgynHistoryData, type ObgynHistoryRow, type PregnancyData } from './patient-obgyn-history.repository';
import { PatientRepository } from './patient.repository';

interface Actor {
  tenantId: string;
  userId: string;
  branchId: string;
  meta: RequestMeta;
}

const RESTRICTED_NOTE_MAX = 2000;
/** Người bệnh nhỏ hơn tuổi này không thể đã mang thai; chặn gõ nhầm năm. */
const MIN_PREGNANCY_AGE_YEARS = 10;
const toDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const toDateString = (value: Date): string => value.toISOString().slice(0, 10);

/**
 * Tiền sử sản phụ khoa (gói Sản phụ khoa S1, docs/DECISIONS.md #360). Xem: `patient_obgyn_history.read` ở mọi chi nhánh; ghi: `patient_obgyn_history.update` VÀ chi nhánh đang
 * làm việc có loại Sản phụ khoa. Phần hạn chế bị bỏ khỏi kết quả NGAY Ở ĐÂY cho người không được xem, giao diện không nhận được dữ liệu. Một transaction mỗi request.
 */
@Injectable()
export class PatientObgynHistoryService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: PatientObgynHistoryRepository,
    private readonly patientRepository: PatientRepository,
    private readonly branchSpecialties: PatientBirthHistoryRepository,
    private readonly breakGlass: BreakGlassService,
    @Inject(REFERENCE_CATALOG_READER_PORT) private readonly referenceCatalog: ReferenceCatalogReaderPort,
  ) {}

  /** Mã → tên của danh mục "Cách sinh". Port tự mở transaction nên gọi TRƯỚC `runInTenantScope`. */
  async deliveryMethodNames(tenantId: string): Promise<Map<string, string>> {
    const items = await this.referenceCatalog.listByCategory(tenantId, 'BIRTH_DELIVERY_METHOD');
    return new Map(items.map((i) => [i.code, i.name]));
  }

  async getForPatient(actor: Actor, patientId: string): Promise<ObgynHistoryResponse> {
    const names = await this.deliveryMethodNames(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const patient = await this.requirePatient(tx, actor.tenantId, patientId);
      const branchAllowsWrite = patient.gender !== 'male' && (await this.branchAllowsWrite(tx, actor));
      return this.buildResponse(tx, actor, patientId, names, branchAllowsWrite);
    });
  }

  /** Câu "Tiền sử bản thân" của bệnh án in, theo quyền của NGƯỜI IN. */
  async getPrintText(actor: Omit<Actor, 'branchId'>, patientId: string): Promise<string> {
    const names = await this.deliveryMethodNames(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => formatObgynHistoryText((await this.buildResponse(tx, actor, patientId, names, false)).item));
  }

  async save(actor: Actor, patientId: string, dto: SaveObgynHistoryRequest): Promise<ObgynHistoryResponse> {
    const { tenantId, userId } = actor;
    const names = await this.deliveryMethodNames(tenantId);
    if (dto.pregnancies.some((p) => p.deliveryMethod !== null && !names.has(p.deliveryMethod))) throw new ObgynInvalidError('Cách sinh không có trong danh mục.');

    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const patient = await this.requirePatient(tx, tenantId, patientId);
      if (patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
      if (!(await this.branchAllowsWrite(tx, actor))) throw new SpecialtyNotEnabledError();
      assertFitsPatient(dto, patient);

      const existing = await this.repository.findByPatient(tx, tenantId, patientId);
      // Thiếu `version` khi đã có dòng = người khác vừa tạo; có `version` khi chưa có dòng = bản đang xem không còn. Cả hai là xung đột, không ghi đè im lặng.
      if ((existing === null) !== (dto.version === undefined)) throw new ConcurrentModificationError();
      // Hộp mở ra lúc còn thấy phần hạn chế, nay hết quyền (hết hạn mở khẩn): không biết chắc người dùng định sửa gì nên bắt tải lại.
      if (dto.sawRestricted && (await this.restrictedAccess(tx, tenantId, userId, patientId)) === null) throw new ConcurrentModificationError();

      const data = toHistoryData(dto, existing);
      if (!existing && dto.pregnancies.length === 0 && isBlank(data)) throw new ObgynInvalidError('Nhập ít nhất một thông tin.');

      let historyId: string;
      if (existing) {
        historyId = existing.id;
        if ((await this.repository.updateIfVersionMatches(tx, tenantId, historyId, dto.version!, userId, data)) === 0) throw new ConcurrentModificationError();
      } else {
        historyId = (await this.repository.create(tx, tenantId, patientId, userId, data)).id;
      }
      const pregnancyChange = await this.syncPregnancies(tx, tenantId, userId, historyId, existing, dto);

      await writeAuditLog(tx, tenantId, {
        actorId: userId,
        action: existing ? 'patient_obgyn_history.updated' : 'patient_obgyn_history.created',
        entityType: 'patient_obgyn_history',
        entityId: historyId,
        // Chỉ id bệnh nhân và số dòng thay đổi: tên trường hay kết quả từng lần mang thai cũng đủ lộ thông tin hạn chế.
        afterJson: { patientId, ...pregnancyChange },
        ip: actor.meta.ip,
        userAgent: actor.meta.userAgent,
      });
      return this.buildResponse(tx, actor, patientId, names, true);
    });
  }

  /** Ghép danh sách gửi lên với danh sách đang lưu. Người không thấy phần hạn chế thì các dòng hạn chế được giữ nguyên, không bị coi là "đã xoá". */
  private async syncPregnancies(tx: Prisma.TransactionClient, tenantId: string, userId: string, historyId: string, existing: ObgynHistoryRow | null, dto: SaveObgynHistoryRequest) {
    const visible = new Map((existing?.pregnancies ?? []).filter((p) => dto.sawRestricted || !p.restricted).map((p) => [p.id, p]));
    const sentIds = dto.pregnancies.flatMap((p) => (p.id ? [p.id] : []));
    // Mã lạ, trùng, hoặc của dòng đang bị che: danh sách phía người dùng đã cũ.
    if (new Set(sentIds).size !== sentIds.length || sentIds.some((id) => !visible.has(id))) throw new ConcurrentModificationError();

    const added = dto.pregnancies.filter((p) => !p.id).map(toPregnancyData);
    let updated = 0;
    for (const p of dto.pregnancies) {
      const current = p.id ? visible.get(p.id)! : null;
      const data = toPregnancyData(p);
      if (!current || isSamePregnancy(current, data)) continue;
      if ((await this.repository.updatePregnancy(tx, tenantId, current, userId, data)) === 0) throw new ConcurrentModificationError();
      updated += 1;
    }
    const removed = [...visible.keys()].filter((id) => !sentIds.includes(id));
    await this.repository.removePregnancies(tx, tenantId, removed, userId);
    await this.repository.createPregnancies(tx, tenantId, historyId, userId, added);
    return { pregnanciesAdded: added.length, pregnanciesUpdated: updated, pregnanciesRemoved: removed.length };
  }

  /** Kết thúc hồ sơ thai kỳ (#361): ghi một lần mang thai vào tiền sử, TRONG transaction của người gọi. Tăng phiên bản tiền sử để hộp Sửa đang mở nơi khác nhận xung đột. */
  async recordFromEpisode(tx: Prisma.TransactionClient, actor: Actor, patientId: string, careEpisodeId: string, record: PregnancyRecord): Promise<void> {
    const existing = await this.repository.findByPatient(tx, actor.tenantId, patientId);
    if (existing && (await this.repository.updateIfVersionMatches(tx, actor.tenantId, existing.id, existing.version, actor.userId, {})) === 0) throw new ConcurrentModificationError();
    const historyId = existing?.id ?? (await this.repository.create(tx, actor.tenantId, patientId, actor.userId, {})).id;
    await this.repository.createPregnancies(tx, actor.tenantId, historyId, actor.userId, [{ ...record, careEpisodeId }]);
    await this.auditEpisodeChange(tx, actor, patientId, historyId, existing ? 'patient_obgyn_history.updated' : 'patient_obgyn_history.created', { pregnanciesAdded: 1 });
  }

  /** Mở lại hồ sơ thai kỳ: gỡ đúng lần mang thai hồ sơ đó đã tự ghi. Người dùng đã tự xoá dòng đó thì thôi. */
  async removeFromEpisode(tx: Prisma.TransactionClient, actor: Actor, patientId: string, careEpisodeId: string): Promise<void> {
    const row = await this.repository.findEpisodePregnancy(tx, actor.tenantId, careEpisodeId);
    if (!row) return;
    if ((await this.repository.updateIfVersionMatches(tx, actor.tenantId, row.history.id, row.history.version, actor.userId, {})) === 0) throw new ConcurrentModificationError();
    await this.repository.removePregnancies(tx, actor.tenantId, [row.id], actor.userId);
    await this.auditEpisodeChange(tx, actor, patientId, row.history.id, 'patient_obgyn_history.updated', { pregnanciesRemoved: 1 });
  }

  /** PARA hiện tại và PARA sau khi thêm một lần phá thai (#367). Chỉ gọi cho người đã được xem phần hạn chế. */
  async paraAfterAbortion(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<{ before: string; after: string }> {
    const row = await this.repository.findByPatient(tx, tenantId, patientId);
    const rows = (row?.pregnancies ?? []).map((p) => ({ outcome: p.outcome as PregnancyOutcome, livingCount: p.livingCount, careEpisodeId: p.careEpisodeId }));
    const manual = row ? manualParaOf(row) : null;
    const text = (all: typeof rows) => formatPara(resolvePara(all, manual) ?? { term: 0, preterm: 0, abortion: 0, living: 0 });
    return { before: text(rows), after: text([...rows, { outcome: 'ABORTION', livingCount: null, careEpisodeId: patientId }]) };
  }

  private async auditEpisodeChange(tx: Prisma.TransactionClient, actor: Actor, patientId: string, historyId: string, action: string, change: Prisma.InputJsonObject): Promise<void> {
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType: 'patient_obgyn_history', entityId: historyId, afterJson: { patientId, source: 'care_episode', ...change }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
  }

  /** Người đang xem có được thấy phần hạn chế không; dùng phiên mở khẩn mà `used` thì ghi nhật ký. */
  async canViewRestricted(tx: Prisma.TransactionClient, actor: Omit<Actor, 'branchId'>, patientId: string, used: boolean): Promise<boolean> {
    const access = await this.restrictedAccess(tx, actor.tenantId, actor.userId, patientId);
    if (access === 'BREAK_GLASS' && used) {
      await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action: 'break_glass.access', entityType: RESTRICTED_INFO_ENTITY, entityId: patientId, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
    }
    return access !== null;
  }

  private async buildResponse(
    tx: Prisma.TransactionClient,
    actor: Omit<Actor, 'branchId'>,
    patientId: string,
    names: ReadonlyMap<string, string>,
    branchAllowsWrite: boolean,
  ): Promise<ObgynHistoryResponse> {
    const { tenantId } = actor;
    const row = await this.repository.findByPatient(tx, tenantId, patientId);
    const hasRestricted = row !== null && (row.restrictedNote !== null || row.pregnancies.some((p) => p.restricted));
    const canView = await this.canViewRestricted(tx, actor, patientId, hasRestricted);
    const item = row ? toObgynHistory(row, names, await this.repository.findUserName(tx, tenantId, row.updatedBy), canView) : null;
    return { item, canViewRestricted: canView, branchAllowsWrite };
  }

  /** Phiên mở khẩn xét SAU CÙNG để chỉ ghi nhật ký khi thật sự dùng tới. */
  private async restrictedAccess(tx: Prisma.TransactionClient, tenantId: string, userId: string, patientId: string): Promise<'STANDING' | 'BREAK_GLASS' | null> {
    if (await this.repository.hasStandingRestrictedAccess(tx, tenantId, userId, patientId)) return 'STANDING';
    return (await this.breakGlass.hasActiveSession(tx, tenantId, userId, RESTRICTED_INFO_ENTITY, patientId)) ? 'BREAK_GLASS' : null;
  }

  private async branchAllowsWrite(tx: Prisma.TransactionClient, actor: Actor): Promise<boolean> {
    return specialtyCapabilities(await this.branchSpecialties.findEnabledSpecialties(tx, actor.tenantId, actor.branchId)).obgynRecords;
  }

  private async requirePatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
    const patient = await this.patientRepository.findById(tx, tenantId, patientId);
    if (!patient) throw new NotFoundException();
    return patient;
  }
}

function assertFitsPatient(dto: SaveObgynHistoryRequest, patient: { gender: string; dob: Date }): void {
  if (patient.gender === 'male') throw new ObgynInvalidError('Người bệnh có giới tính nam, không ghi tiền sử sản phụ khoa.');
  const today = getVietnamDateString();
  if (dto.lastPeriodOn !== null) {
    if (Number.isNaN(toDate(dto.lastPeriodOn).getTime()) || toDateString(toDate(dto.lastPeriodOn)) !== dto.lastPeriodOn) throw new ObgynInvalidError('Ngày kinh cuối không hợp lệ.');
    if (dto.lastPeriodOn > today) throw new ObgynInvalidError('Ngày kinh cuối không được sau hôm nay.');
    if (dto.lastPeriodOn < toDateString(patient.dob)) throw new ObgynInvalidError('Ngày kinh cuối không được trước ngày sinh.');
  }
  const minYear = patient.dob.getUTCFullYear() + MIN_PREGNANCY_AGE_YEARS;
  const maxYear = Number(today.slice(0, 4));
  if (dto.pregnancies.some((p) => p.year < minYear || p.year > maxYear)) throw new ObgynInvalidError(`Năm của lần mang thai phải từ ${minYear} đến ${maxYear}.`);
}

function toHistoryData(dto: SaveObgynHistoryRequest, existing: ObgynHistoryRow | null): ObgynHistoryData {
  const data: ObgynHistoryData = {
    menarcheAge: dto.menarcheAge,
    cycleMinDays: dto.cycleMinDays,
    cycleMaxDays: dto.cycleMaxDays,
    periodDays: dto.periodDays,
    flow: dto.flow,
    dysmenorrhea: dto.dysmenorrhea,
    lastPeriodOn: dto.lastPeriodOn ? toDate(dto.lastPeriodOn) : null,
    lastPeriodUnknown: dto.lastPeriodUnknown && !dto.menopausal,
    menopausal: dto.menopausal,
    menopauseAge: dto.menopauseAge,
    contraceptionCurrent: dto.contraceptionCurrent,
    contraceptionPast: dto.contraceptionPast || null,
    surgeries: dto.surgeries || null,
    gynecologicalDiseases: dto.gynecologicalDiseases || null,
  };
  if (dto.manualPara !== undefined) {
    Object.assign(data, { paraTerm: dto.manualPara?.term ?? null, paraPreterm: dto.manualPara?.preterm ?? null, paraAbortion: dto.manualPara?.abortion ?? null, paraLiving: dto.manualPara?.living ?? null });
  }
  if (dto.restrictedNote !== undefined) {
    const sent = dto.restrictedNote || null;
    if (dto.sawRestricted) data.restrictedNote = sent;
    else if (sent) {
      // Không thấy ghi chú cũ nên ghi nối thêm, không đè.
      const joined = existing?.restrictedNote ? `${existing.restrictedNote}; ${sent}` : sent;
      if (joined.length > RESTRICTED_NOTE_MAX) throw new ObgynInvalidError('Ghi chú hạn chế đã quá dài. Nhờ bác sĩ điều trị gộp lại.');
      data.restrictedNote = joined;
    }
  }
  return data;
}

const manualParaOf = (row: ObgynHistoryRow): Para | null => (row.paraTerm === null ? null : { term: row.paraTerm, preterm: row.paraPreterm!, abortion: row.paraAbortion!, living: row.paraLiving! });

const isBlank = (data: ObgynHistoryData): boolean => Object.values(data).every((v) => v === null || v === undefined || v === false);

function toPregnancyData(p: SavePregnancy): PregnancyData {
  return {
    year: p.year,
    outcome: p.outcome,
    gestationalWeeks: p.gestationalWeeks,
    deliveryMethod: p.deliveryMethod,
    abortionMethod: p.abortionMethod,
    infantCount: p.infantCount,
    infantWeightGram: p.infantWeightGram,
    livingCount: p.livingCount,
    note: p.note || null,
    // Phá thai luôn là thông tin hạn chế, không phụ thuộc ô đánh dấu.
    restricted: p.restricted || p.outcome === 'ABORTION',
  };
}

function isSamePregnancy(row: PregnancyData, data: PregnancyData): boolean {
  return (Object.keys(data) as (keyof PregnancyData)[]).every((k) => row[k] === data[k]);
}

function toObgynHistory(row: ObgynHistoryRow, names: ReadonlyMap<string, string>, updatedByName: string | null, canViewRestricted: boolean): ObgynHistory {
  const all = row.pregnancies.map(
    (p): Pregnancy => ({
      id: p.id,
      year: p.year,
      outcome: p.outcome as PregnancyOutcome,
      gestationalWeeks: p.gestationalWeeks,
      deliveryMethod: p.deliveryMethod,
      deliveryMethodName: p.deliveryMethod === null ? null : (names.get(p.deliveryMethod) ?? p.deliveryMethod),
      abortionMethod: p.abortionMethod as Pregnancy['abortionMethod'],
      infantCount: p.infantCount,
      infantWeightGram: p.infantWeightGram,
      livingCount: p.livingCount,
      note: p.note,
      restricted: p.restricted,
      careEpisodeId: p.careEpisodeId,
    }),
  );
  const hasHidden = !canViewRestricted && (row.restrictedNote !== null || all.some((p) => p.restricted));
  const manualPara = manualParaOf(row);
  return {
    id: row.id,
    menarcheAge: row.menarcheAge,
    cycleMinDays: row.cycleMinDays,
    cycleMaxDays: row.cycleMaxDays,
    periodDays: row.periodDays,
    flow: row.flow as ObgynHistory['flow'],
    dysmenorrhea: row.dysmenorrhea as ObgynHistory['dysmenorrhea'],
    lastPeriodOn: row.lastPeriodOn ? toDateString(row.lastPeriodOn) : null,
    lastPeriodUnknown: row.lastPeriodUnknown,
    menopausal: row.menopausal,
    menopauseAge: row.menopauseAge,
    contraceptionCurrent: row.contraceptionCurrent as ObgynHistory['contraceptionCurrent'],
    contraceptionPast: row.contraceptionPast,
    surgeries: row.surgeries,
    gynecologicalDiseases: row.gynecologicalDiseases,
    // Số thứ ba cộng cả phá thai nên che cả PARA khi có mục bị che.
    para: hasHidden ? null : resolvePara(all, manualPara),
    manualPara: hasHidden ? null : manualPara,
    pregnancies: all.filter((p) => canViewRestricted || !p.restricted),
    restrictedNote: canViewRestricted ? row.restrictedNote : null,
    hasHidden,
    updatedAt: row.updatedAt.toISOString(),
    updatedByName,
    version: row.version,
  };
}
