import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type CervicalScreening, type ContraceptiveUse } from '@prisma/client';
import { ConcurrentModificationError, GynCareConflictError, ObgynInvalidError, PatientAlreadyMergedError, addDaysToDateString, diffDateStrings, getVietnamDateString } from '@nexamed/core';
import {
  OTHER_CONTRACEPTIVE_LABELS,
  POSTPARTUM_CONTRACEPTION_DAYS,
  calculateAgeYears,
  injectionTiming,
  postpartumContraceptionWarning,
  screeningNeedsReason,
  suggestScreeningStep,
  type ConfirmScreeningStepRequest,
  type ContraceptiveTypeView,
  type CreateInjectionRequest,
  type GynCareResponse,
  type GynDueResponse,
  type GynProcedureSummary,
  type GynSupplyOptionsResponse,
  type ListContraceptiveTypesResponse,
  type SaveContraceptiveTypeRequest,
  type SaveExternalContraceptiveRequest,
  type SaveExternalScreeningRequest,
  type ScreeningAction,
  type ScreeningEntry,
  type ScreeningPoint,
  type StopContraceptiveRequest,
  type VoidGynCareEntryRequest,
} from '@nexamed/shared';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { EncounterRepository } from '../encounter/encounter.repository';
import { PostpartumExamService } from '../encounter/postpartum-exam.service';
import { PatientRepository } from '../patient/patient.repository';
import { CervicalScreeningRepository, type ScreeningRow } from './cervical-screening.repository';
import { ContraceptiveRepository } from './contraceptive.repository';
import { CLOCK_SKEW_MS, dayOf, dayOrNull, toDate, toDay, type GynActor } from './gyn-care-actor';
import { GynSupportService } from './gyn-support.service';
import { ProcedureRecordService } from './procedure-record.service';

type Tx = Prisma.TransactionClient;
type SavedEntry = { id: string };
type PatientRow = NonNullable<Awaited<ReturnType<PatientRepository['findById']>>>;

const toPoint = (r: ScreeningRow): ScreeningPoint => ({
  id: r.id,
  method: r.method as ScreeningPoint['method'],
  outcome: r.outcome,
  hpvTypes: r.hpvTypes as ScreeningPoint['hpvTypes'],
  performedOn: toDay(r.performedOn),
  awaitingHistology: r.awaitingHistology,
});

const joinNote = (note: string, reason: string): string | null => [note, reason && `Lý do vẫn dùng: ${reason}`].filter(Boolean).join('. ') || null;

/** Đã có giải phẫu bệnh từ ngày soi trở đi thì lần soi đó không còn chờ. */
function toPoints(rows: ScreeningRow[]): ScreeningPoint[] {
  const points = rows.map(toPoint);
  return points.map((p) => (p.awaitingHistology && points.some((o) => o.method === 'HISTOLOGY' && o.performedOn >= p.performedOn) ? { ...p, awaitingHistology: false } : p));
}
/** Gợi ý chỉ tính cho lần mới nhất (đứng đầu danh sách). */
const suggestLatest = ([latest, ...earlier]: ScreeningPoint[], patient: PatientRow) => (latest ? suggestScreeningStep(latest, earlier, calculateAgeYears(toDay(patient.dob), toDate(latest.performedOn))) : null);

/**
 * Tầm soát cổ tử cung và tránh thai (gói Sản phụ khoa S7, docs/DECISIONS.md #368). CHUNG theo người bệnh: chi nhánh nào cũng xem và ghi tiếp được, `branch_id` chỉ nói nơi ghi để danh
 * sách nhắc không trùng. Điều kiện kiểm lại hết ở đây, không tin giao diện. Nhật ký không ghi kết quả hay loại biện pháp.
 */
@Injectable()
export class GynCareService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly screeningRepository: CervicalScreeningRepository,
    private readonly contraceptiveRepository: ContraceptiveRepository,
    private readonly support: GynSupportService,
    private readonly procedures: ProcedureRecordService,
    private readonly patientRepository: PatientRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly postpartum: PostpartumExamService,
  ) {}

  // ---------------------------------------------------------------- đọc

  async get(actor: GynActor, patientId: string, encounterId?: string): Promise<GynCareResponse> {
    const allowBeforePayment = await this.procedures.allowBeforePayment(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const patient = await this.requirePatient(tx, actor.tenantId, patientId);
      return this.build(tx, actor, patient, await this.procedures.listSummaries(tx, actor.tenantId, patientId, encounterId, allowBeforePayment));
    });
  }

  /** Cho lễ tân: chỉ ngày cần hẹn gần nhất. Đang mang thai thì theo lịch khám thai nên không báo. */
  getDue(actor: GynActor, patientId: string): Promise<GynDueResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      await this.requirePatient(tx, actor.tenantId, patientId);
      if (await this.isPregnant(tx, actor.tenantId, patientId)) return { dueOn: null };
      const [latest] = await this.screeningRepository.listForPatient(tx, actor.tenantId, patientId);
      const current = (await this.contraceptiveRepository.listUses(tx, actor.tenantId, patientId)).find((u) => u.endedOn === null);
      const days = [latest?.nextDueOn, current?.expiresOn].flatMap((d) => (d ? [toDay(d)] : [])).sort();
      return { dueOn: days[0] ?? null };
    });
  }

  listTypes(tenantId: string): Promise<ListContraceptiveTypesResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({ items: await this.support.listTypes(tx, tenantId) }));
  }

  searchSupplies(actor: GynActor, q: string): Promise<GynSupplyOptionsResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => this.support.searchSupplies(tx, actor, q, getVietnamDateString()));
  }

  // ---------------------------------------------------------------- tầm soát

  createExternalScreening(actor: GynActor, patientId: string, dto: SaveExternalScreeningRequest): Promise<SavedEntry> {
    return this.write(actor, patientId, 'cervical_screening', async (tx, patient) => {
      await this.assertExternalScreening(tx, actor.tenantId, patient, dto);
      return { action: 'cervical_screening.recorded', id: await this.screeningRepository.createExternal(tx, actor.tenantId, actor.branchId, patient.id, actor.userId, dto) };
    });
  }

  updateExternalScreening(actor: GynActor, id: string, dto: SaveExternalScreeningRequest): Promise<SavedEntry> {
    return this.writeScreening(actor, id, 'cervical_screening.updated', async (tx, patient, row) => {
      if (row.source !== 'EXTERNAL') throw new GynCareConflictError('Kết quả làm tại phòng khám sửa ở màn kết quả hoặc phiếu thủ thuật.');
      await this.assertExternalScreening(tx, actor.tenantId, patient, dto);
      const changed = row.method !== dto.result.method || row.outcome !== dto.result.outcome || [...row.hpvTypes].sort().join() !== [...dto.result.hpvTypes].sort().join() || toDay(row.performedOn) !== dto.performedOn;
      return this.screeningRepository.updateExternal(tx, actor.tenantId, id, dto.version ?? 0, actor.userId, dto, changed);
    });
  }

  confirmStep(actor: GynActor, id: string, dto: ConfirmScreeningStepRequest): Promise<SavedEntry> {
    return this.writeScreening(actor, id, 'cervical_screening.confirmed', async (tx, patient) => {
      const points = toPoints(await this.screeningRepository.listForPatient(tx, actor.tenantId, patient.id));
      if (points[0]?.id !== id) throw new GynCareConflictError('Đã có lần tầm soát mới hơn, xác nhận việc tiếp theo ở lần đó.');
      const today = getVietnamDateString();
      if (dto.dueOn !== null && dto.dueOn < today) throw new ObgynInvalidError('Ngày hẹn không được trước hôm nay.');
      if (dto.reason === '' && screeningNeedsReason(suggestLatest(points, patient)!, points[0].performedOn, today, dto.action, dto.dueOn)) throw new ObgynInvalidError('Khác gợi ý thì ghi lý do.');
      return this.screeningRepository.confirm(tx, actor.tenantId, id, dto.version, actor.userId, dto);
    });
  }

  voidScreening(actor: GynActor, id: string, dto: VoidGynCareEntryRequest): Promise<SavedEntry> {
    return this.writeScreening(actor, id, 'cervical_screening.voided', (tx, _patient, row) => {
      if (row.source !== 'EXTERNAL') throw new GynCareConflictError('Chỉ xoá được kết quả ghi từ nơi khác. Kết quả tại phòng khám thì đính chính.');
      return this.screeningRepository.softDelete(tx, actor.tenantId, id, dto.version, actor.userId, dto.reason);
    });
  }

  private async assertExternalScreening(tx: Tx, tenantId: string, patient: PatientRow, dto: SaveExternalScreeningRequest): Promise<void> {
    this.assertPastDay(dto.performedOn, patient, 'Ngày làm');
    await this.support.assertDocuments(tx, tenantId, patient.id, dto.documentIds);
  }

  // ---------------------------------------------------------------- tránh thai

  createExternalUse(actor: GynActor, patientId: string, dto: SaveExternalContraceptiveRequest): Promise<SavedEntry> {
    return this.write(actor, patientId, 'contraceptive_use', async (tx, patient) => {
      this.assertPastDay(dto.startedOn, patient, 'Ngày bắt đầu');
      if (dto.endedOn !== null) this.assertPastDay(dto.endedOn, patient, 'Ngày ngừng');
      if (dto.endedOn === null && (await this.support.currentUse(tx, actor.tenantId, patient.id))) throw new GynCareConflictError('Đang có biện pháp khác. Ngừng biện pháp đó hoặc nhập ngày ngừng của biện pháp này.');
      const other = OTHER_CONTRACEPTIVE_LABELS[dto.typeCode as keyof typeof OTHER_CONTRACEPTIVE_LABELS] as string | undefined;
      const type = other ? null : await this.requireType(tx, actor.tenantId, dto.typeCode);
      if (dto.endedOn === null) await this.assertPostpartumReason(tx, actor.tenantId, patient.id, { typeCode: dto.typeCode, group: type?.group ?? null, on: dto.startedOn, reason: dto.postpartumReason });
      const id = await this.contraceptiveRepository.createUse(tx, actor.tenantId, actor.userId, {
        branchId: actor.branchId,
        patientId: patient.id,
        typeCode: dto.typeCode,
        typeName: other ?? type!.name,
        methodGroup: type?.group ?? null,
        lateDays: type?.lateDays ?? null,
        startedOn: toDate(dto.startedOn),
        expiresOn: type && dto.expiresOn ? toDate(dto.expiresOn) : null,
        endedOn: dto.endedOn ? toDate(dto.endedOn) : null,
        endReason: dto.endedOn ? dto.endReason || null : null,
        lotNumber: dto.lotNumber || null,
        external: true,
        externalPlace: dto.place || null,
        note: joinNote(dto.note, dto.postpartumReason),
      });
      return { action: 'contraceptive_use.recorded', id };
    });
  }

  recordInjection(actor: GynActor, patientId: string, dto: CreateInjectionRequest): Promise<SavedEntry> {
    return this.write(actor, patientId, 'contraceptive_use', async (tx, patient) => {
      const { tenantId } = actor;
      if (Date.parse(dto.injectedAt) > Date.now() + CLOCK_SKEW_MS) throw new ObgynInvalidError('Giờ tiêm không được sau bây giờ.');
      const on = dayOf(dto.injectedAt);
      this.assertPastDay(on, patient, 'Ngày tiêm');
      if (dto.nextOn <= on) throw new ObgynInvalidError('Mũi tiếp theo phải sau ngày tiêm.');
      if (dto.encounterId !== null) {
        const encounter = await this.encounterRepository.findById(tx, tenantId, actor.branchId, dto.encounterId);
        if (!encounter || encounter.patientId !== patient.id) throw new NotFoundException();
        if (encounter.status !== 'IN_CONSULTATION' && encounter.status !== 'COMPLETED') throw new GynCareConflictError('Lượt khám chưa bắt đầu hoặc đã huỷ.');
      }
      const type = await this.requireType(tx, tenantId, dto.typeCode);
      if (type.group !== 'INJECTION') throw new ObgynInvalidError('Chọn loại thuốc tiêm.');
      const current = (await this.contraceptiveRepository.listUses(tx, tenantId, patient.id)).find((u) => u.endedOn === null);
      if (current && (current.methodGroup === 'IUD' || current.methodGroup === 'IMPLANT')) throw new GynCareConflictError(`Đang ghi dùng ${current.typeName}. Ngừng biện pháp đó trước khi ghi mũi tiêm.`);
      if (current && on < toDay(current.startedOn)) throw new ObgynInvalidError('Ngày tiêm không được trước biện pháp đang dùng.');
      const previous = current?.methodGroup === 'INJECTION' ? current : null;
      const timing = injectionTiming(dayOrNull(previous?.expiresOn ?? null), previous?.lateDays ?? null, on);
      if (timing.status === 'TOO_LATE' && dto.exclusion === null) throw new ObgynInvalidError('Tiêm trễ quá mức cho phép: chọn cách đã loại trừ có thai.');
      if (dto.pregnancyReason === '' && (await this.isPregnant(tx, tenantId, patient.id))) throw new ObgynInvalidError('Đang có hồ sơ thai kỳ: ghi lý do vẫn tiêm.');
      await this.assertPostpartumReason(tx, tenantId, patient.id, { typeCode: type.code, group: type.group, on, reason: dto.postpartumReason });
      const injector = await this.support.requireStaff(tx, actor, dto.injectorId, 'ANY');
      const late = timing.status === 'LATE' || timing.status === 'TOO_LATE';
      const id = await this.contraceptiveRepository.createUse(tx, tenantId, actor.userId, {
        branchId: actor.branchId,
        patientId: patient.id,
        encounterId: dto.encounterId,
        typeCode: type.code,
        typeName: type.name,
        methodGroup: type.group,
        lateDays: type.lateDays,
        startedOn: toDate(on),
        expiresOn: toDate(dto.nextOn),
        ...(await this.support.resolveSupply(tx, tenantId, dto.supply, on)),
        site: dto.site || null,
        performerId: injector.id,
        injection: { injectedAt: dto.injectedAt, observed: dto.observed, lateBy: late ? timing.days : 0, exclusion: timing.status === 'TOO_LATE' ? dto.exclusion : null, counseled: dto.counseled },
        note: joinNote(dto.pregnancyReason, dto.postpartumReason),
      });
      await this.contraceptiveRepository.closeOpen(tx, tenantId, patient.id, actor.userId, { on, reason: previous ? 'Đã tiêm mũi sau' : 'Chuyển sang thuốc tiêm', endedById: id });
      return { action: 'contraceptive_use.injected', id };
    });
  }

  stopUse(actor: GynActor, id: string, dto: StopContraceptiveRequest): Promise<SavedEntry> {
    return this.writeUse(actor, id, 'contraceptive_use.stopped', (tx, patient, row) => {
      if (row.endedOn !== null) throw new GynCareConflictError('Biện pháp này đã ngừng.');
      this.assertPastDay(dto.endedOn, patient, 'Ngày ngừng');
      if (dto.endedOn < toDay(row.startedOn)) throw new ObgynInvalidError('Ngày ngừng không được trước ngày bắt đầu.');
      return this.contraceptiveRepository.updateUse(tx, actor.tenantId, id, dto.version, actor.userId, { endedOn: toDate(dto.endedOn), endReason: dto.reason });
    });
  }

  /** Xoá ghi nhầm: biện pháp mà dòng này đã khép trở lại như trước khi ghi. */
  voidUse(actor: GynActor, id: string, dto: VoidGynCareEntryRequest): Promise<SavedEntry> {
    return this.writeUse(actor, id, 'contraceptive_use.voided', async (tx, _patient, row) => {
      if (row.orderItemId !== null) throw new GynCareConflictError('Biện pháp từ phiếu thủ thuật thì đính chính ở phiếu.');
      await this.contraceptiveRepository.relinkClosed(tx, actor.tenantId, id, actor.userId, { endedOn: row.endedOn, endReason: row.endReason, endedById: row.endedById });
      return this.contraceptiveRepository.updateUse(tx, actor.tenantId, id, dto.version, actor.userId, { deletedAt: new Date(), deletedReason: dto.reason });
    });
  }

  /** Mới sinh hoặc đang cho con bú mà chọn biện pháp có cảnh báo thì phải ghi lý do vẫn dùng (#370); bác sĩ quyết. */
  private async assertPostpartumReason(tx: Tx, tenantId: string, patientId: string, p: { typeCode: string; group: ContraceptiveTypeView['group'] | null; on: string; reason: string }): Promise<void> {
    if (p.reason !== '') return;
    const context = await this.postpartum.findContext(tx, tenantId, patientId, addDaysToDateString(p.on, -POSTPARTUM_CONTRACEPTION_DAYS)!);
    if (!context || p.on < context.deliveredOn) return;
    const warning = postpartumContraceptionWarning({ typeCode: p.typeCode, group: p.group, days: diffDateStrings(context.deliveredOn, p.on) ?? 0, breastfeeding: context.breastfeeding });
    if (warning) throw new ObgynInvalidError(`${warning} Ghi lý do vẫn dùng.`);
  }

  private async requireType(tx: Tx, tenantId: string, code: string): Promise<ContraceptiveTypeView> {
    const type = (await this.support.listTypes(tx, tenantId)).find((t) => t.code === code && t.isActive);
    if (!type) throw new ObgynInvalidError('Loại tránh thai không còn dùng, chọn loại khác.');
    return type;
  }

  // ---------------------------------------------------------------- danh mục loại

  async saveType(actor: GynActor, id: string | null, dto: SaveContraceptiveTypeRequest): Promise<ListContraceptiveTypesResponse> {
    const { tenantId, userId, meta } = actor;
    const data = { name: dto.name, methodGroup: dto.group, months: dto.months, lateDays: dto.lateDays, isActive: dto.isActive };
    try {
      return await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        const types = await this.support.listTypes(tx, tenantId);
        const old = id === null ? null : types.find((t) => t.code === id && !t.isDefault);
        if (old === undefined) throw new NotFoundException();
        if (types.some((t) => t.code !== id && t.name.toLowerCase() === dto.name.toLowerCase())) throw new GynCareConflictError('Đã có loại trùng tên.');
        let entityId = id;
        if (entityId === null) entityId = await this.contraceptiveRepository.createType(tx, tenantId, userId, data);
        else if ((await this.contraceptiveRepository.updateType(tx, tenantId, entityId, dto.version ?? 0, userId, data)) === 0) throw new ConcurrentModificationError();
        await writeAuditLog(tx, tenantId, { actorId: userId, action: id === null ? 'contraceptive_type.created' : 'contraceptive_type.updated', entityType: 'contraceptive_type', entityId, afterJson: data, ip: meta.ip, userAgent: meta.userAgent });
        return { items: await this.support.listTypes(tx, tenantId) };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new GynCareConflictError('Đã có loại trùng tên.');
      throw err;
    }
  }

  // ---------------------------------------------------------------- khung ghi chung

  private write(actor: GynActor, patientId: string, entityType: 'cervical_screening' | 'contraceptive_use', apply: (tx: Tx, patient: PatientRow) => Promise<{ action: string; id: string }>): Promise<SavedEntry> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, (tx) => this.writeIn(tx, actor, patientId, entityType, apply));
  }

  private async writeIn(tx: Tx, actor: GynActor, patientId: string, entityType: string, apply: (tx: Tx, patient: PatientRow) => Promise<{ action: string; id: string }>): Promise<SavedEntry> {
    const patient = await this.requirePatient(tx, actor.tenantId, patientId);
    if (patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
    if (patient.gender !== 'female') throw new GynCareConflictError('Chỉ ghi được cho người bệnh nữ.');
    const { action, id } = await apply(tx, patient);
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType, entityId: id, afterJson: { patientId: patient.id }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
    return { id };
  }

  private writeScreening(actor: GynActor, id: string, action: string, apply: (tx: Tx, patient: PatientRow, row: CervicalScreening) => Promise<number>): Promise<SavedEntry> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const row = await this.screeningRepository.findById(tx, actor.tenantId, id);
      if (!row) throw new NotFoundException();
      return this.writeIn(tx, actor, row.patientId, 'cervical_screening', async (_tx, patient) => {
        if ((await apply(tx, patient, row)) === 0) throw new ConcurrentModificationError();
        return { action, id };
      });
    });
  }

  private writeUse(actor: GynActor, id: string, action: string, apply: (tx: Tx, patient: PatientRow, row: ContraceptiveUse) => Promise<number>): Promise<SavedEntry> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const row = await this.contraceptiveRepository.findUse(tx, actor.tenantId, { id });
      if (!row) throw new NotFoundException();
      return this.writeIn(tx, actor, row.patientId, 'contraceptive_use', async (_tx, patient) => {
        if ((await apply(tx, patient, row)) === 0) throw new ConcurrentModificationError();
        return { action, id };
      });
    });
  }

  // ---------------------------------------------------------------- dựng phản hồi

  private async requirePatient(tx: Tx, tenantId: string, id: string): Promise<PatientRow> {
    const patient = await this.patientRepository.findById(tx, tenantId, id);
    if (!patient) throw new NotFoundException();
    return patient;
  }

  private async isPregnant(tx: Tx, tenantId: string, patientId: string): Promise<boolean> {
    return (await this.careEpisodeRepository.findOpen(tx, tenantId, patientId, 'PREGNANCY')) !== null;
  }

  private assertPastDay(day: string, patient: PatientRow, label: string): void {
    if (day > getVietnamDateString()) throw new ObgynInvalidError(`${label} không được sau hôm nay.`);
    if (day < toDay(patient.dob)) throw new ObgynInvalidError(`${label} không được trước ngày sinh.`);
  }

  private async build(tx: Tx, actor: GynActor, patient: PatientRow, procedures: GynProcedureSummary[]): Promise<GynCareResponse> {
    const { tenantId } = actor;
    const rows = await this.screeningRepository.listForPatient(tx, tenantId, patient.id);
    const uses = await this.contraceptiveRepository.listUses(tx, tenantId, patient.id);
    const names = await this.support.names(tx, tenantId, [...rows.map((r) => r.confirmedBy), ...uses.map((u) => u.performerId ?? u.createdBy)]);
    const permissions = await findAllPermissionsForUser(tx, tenantId, actor.userId);
    const documents = new Map((await this.support.documents(tx, tenantId, patient.id, rows.flatMap((r) => r.documentIds))).map((d) => [d.id, d]));
    const writable = patient.mergedIntoId === null && patient.gender === 'female';
    const canSupport = writable && 'gyn_care.support' in permissions;
    const points = toPoints(rows);
    const suggestion = suggestLatest(points, patient);
    const current = uses.find((u) => u.endedOn === null);
    return {
      screenings: rows.map((r, i): ScreeningEntry => ({
        ...points[i]!,
        version: r.version,
        note: r.note ?? '',
        source: r.source as ScreeningEntry['source'],
        sourceText: r.externalPlace ?? r.orderItem?.order.orderNo ?? '',
        orderItemId: r.orderItemId,
        serviceName: r.orderItem?.name ?? null,
        documents: r.documentIds.flatMap((id) => documents.get(id) ?? []),
        next: r.nextAction && r.confirmedAt ? { action: r.nextAction as ScreeningAction, dueOn: dayOrNull(r.nextDueOn), reason: r.nextReason ?? '', byName: names.get(r.confirmedBy ?? '') ?? '', confirmedAt: r.confirmedAt.toISOString() } : null,
        suggestion: i === 0 ? suggestion : null,
      })),
      contraception: { current: current ? this.support.toUse(current, names) : null, past: uses.filter((u) => u !== current).map((u) => this.support.toUse(u, names)) },
      procedures,
      pregnant: await this.isPregnant(tx, tenantId, patient.id),
      postpartum: await this.postpartum.findContext(tx, tenantId, patient.id, addDaysToDateString(getVietnamDateString(), -POSTPARTUM_CONTRACEPTION_DAYS)!),
      canUpdate: writable && 'gyn_care.update' in permissions,
      canSupport,
      types: await this.support.listTypes(tx, tenantId),
      staff: canSupport ? await this.support.listStaff(tx, actor) : [],
    };
  }
}
