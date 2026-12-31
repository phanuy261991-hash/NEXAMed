import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  addDaysToDateString,
  CareEpisodeAlreadyOpenError,
  CareEpisodeClosedError,
  CareEpisodeEncounterConflictError,
  CareEpisodeInvalidError,
  ConcurrentModificationError,
  PatientAlreadyMergedError,
  PostpartumNotApplicableError,
  SpecialtyNotEnabledError,
  daysAfterBirth,
  getVietnamDateString,
  isWithinPostpartum,
} from '@nexamed/core';
import {
  RISK_AGE_YEARS,
  calculateAgeYears,
  datingDueDate,
  defaultFetusNames,
  gestationalDaysOn,
  hasAnyBirthHistoryValue,
  isEpisodeBirth,
  PREGNANCY_EPISODE_LIMITS,
  TERM_DAYS,
  specialtyCapabilities,
  toPregnancyRecord,
  toPregnancyTag,
  type AttachCareEpisodeEncountersRequest,
  type CareEpisode,
  type CareEpisodeFlagsResponse,
  type CareEpisodeKind,
  type CareEpisodeListResponse,
  type CloseCareEpisodeRequest,
  type CreateBirthEpisodeRequest,
  type Dating,
  type OpenCareEpisodeRequest,
  type PatientAddress,
  type PregnancyRiskFactor,
  type RegisterInfantRequest,
  type ReopenCareEpisodeRequest,
  type SavePregnancyRiskRequest,
  type UpdatePregnancyEpisodeRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { EncounterRepository } from '../encounter/encounter.repository';
import { PatientBirthHistoryRepository } from '../patient/patient-birth-history.repository';
import { PatientObgynHistoryRepository } from '../patient/patient-obgyn-history.repository';
import { PatientObgynHistoryService } from '../patient/patient-obgyn-history.service';
import { PatientRepository } from '../patient/patient.repository';
import { PatientService } from '../patient/patient.service';
import { CareEpisodeRepository, type CareEpisodeRow, type DatingData } from './care-episode.repository';

interface Actor {
  tenantId: string;
  userId: string;
  branchId: string;
  meta: RequestMeta;
}

const toDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const toDateString = (value: Date): string => value.toISOString().slice(0, 10);
const optionalDate = (value: Date | null): string | null => (value ? toDateString(value) : null);

/** Bỏ trắng phần kết quả khi mở lại: `closeNote` cũng xoá vì có thể nhắc tới thông tin hạn chế. */
const NO_OUTCOME = { outcome: null, deliveryMethod: null, birthPlace: null, birthWeeks: null, abortionMethod: null, transferTo: null, closeNote: null } as const;

type PatientRow = NonNullable<Awaited<ReturnType<PatientRepository['findById']>>>;
/** Tên mục "Cách sinh"; đọc qua port TRƯỚC transaction. */
type DeliveryNames = ReadonlyMap<string, string>;

/**
 * Hồ sơ quản lý dài hạn (gói Sản phụ khoa S0, S2, docs/DECISIONS.md #359, #361): mở, cập nhật thai kỳ, nguy cơ, kết thúc, mở lại, gắn và gỡ lượt khám, tạo hồ sơ bé. Hồ sơ dùng
 * chung cả công ty; MỞ thì chi nhánh đang làm việc phải bật loại Sản phụ khoa. Gắn/gỡ chỉ đổi liên kết, không đụng nội dung bệnh án đã ký. Một transaction mỗi request; port danh
 * mục gọi trước transaction. Kết quả phá thai bị bỏ NGAY Ở ĐÂY cho người không được xem thông tin hạn chế.
 */
@Injectable()
export class CareEpisodeService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: CareEpisodeRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly patientRepository: PatientRepository,
    private readonly birthHistoryRepository: PatientBirthHistoryRepository,
    private readonly obgynHistory: PatientObgynHistoryService,
    private readonly obgynHistoryRepository: PatientObgynHistoryRepository,
    private readonly patientService: PatientService,
    private readonly configService: ConfigService,
  ) {}

  /** Tuổi thai và mức nguy cơ của hồ sơ đang mở — người có `patient.read` xem được (nhãn cho lễ tân, điều dưỡng). */
  flags(tenantId: string, patientId: string): Promise<CareEpisodeFlagsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.requirePatient(tx, tenantId, patientId);
      const open = (await this.repository.listOpenPregnancies(tx, tenantId, [patientId]))[0];
      return { openKinds: open ? [open.kind as CareEpisodeKind] : [], pregnancy: open ? toPregnancyTag({ ...open, dueDate: optionalDate(open.dueDate) }, getVietnamDateString()) : null };
    });
  }

  async list(actor: Actor, patientId: string): Promise<CareEpisodeListResponse> {
    const names = await this.obgynHistory.deliveryMethodNames(actor.tenantId);
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => this.buildList(tx, actor, await this.requirePatient(tx, actor.tenantId, patientId), names));
  }

  open(actor: Actor, patientId: string, dto: OpenCareEpisodeRequest): Promise<CareEpisodeListResponse> {
    const { tenantId, userId, branchId } = actor;
    return this.write(actor, patientId, async (tx, patient) => {
      if (!specialtyCapabilities(await this.birthHistoryRepository.findEnabledSpecialties(tx, tenantId, branchId)).pregnancyEpisode) throw new SpecialtyNotEnabledError();
      if (patient.gender === 'male') throw new CareEpisodeInvalidError('Người bệnh có giới tính nam, không mở được hồ sơ thai kỳ.');
      if (dto.openedOn > getVietnamDateString()) throw new CareEpisodeInvalidError('Ngày mở không được sau hôm nay.');
      if (dto.openedOn < toDateString(patient.dob)) throw new CareEpisodeInvalidError('Ngày mở không được trước ngày sinh.');
      if (await this.repository.findOpen(tx, tenantId, patientId, dto.kind)) throw new CareEpisodeAlreadyOpenError();

      const dating = toDatingData(dto.dating ?? UNKNOWN_DATING, dto.openedOn, null);
      const fetusCount = dto.fetusCount ?? 1;

      const created = await this.repository.create(tx, tenantId, patientId, userId, {
        kind: dto.kind,
        title: dto.title,
        openedOn: toDate(dto.openedOn),
        note: dto.note || null,
        ...currentDating(dating),
        fetusCount,
        fetusNames: defaultFetusNames(fetusCount),
        riskFactors: withMultiple([], fetusCount),
      });
      await this.repository.addDating(tx, tenantId, created.id, userId, dating);
      if (dto.encounterId) await this.attachOne(tx, actor, patientId, created.id, dto.encounterId);
      await this.audit(tx, actor, 'care_episode.opened', created.id, patientId, { kind: dto.kind, openedOn: dto.openedOn, encounterIds: dto.encounterId ? [dto.encounterId] : [] });
    });
  }

  updatePregnancy(actor: Actor, patientId: string, id: string, dto: UpdatePregnancyEpisodeRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      const episode = await this.requireOpen(tx, actor.tenantId, patientId, id);
      const dating = dto.dating ? toDatingData(dto.dating, toDateString(episode.openedOn), dto.datingReason || null) : null;
      if (dating && episode.dueDate !== null && !dating.reason) throw new CareEpisodeInvalidError('Nhập lý do đổi ngày dự sinh.');
      const count = await this.repository.changeState(tx, actor.tenantId, id, dto.version, actor.userId, {
        ...(dating ? currentDating(dating) : {}),
        fetusCount: dto.fetusCount,
        fetusNames: dto.fetusNames,
        chorionicity: dto.chorionicity,
        note: dto.note || null,
        riskFactors: withMultiple(episode.riskFactors, dto.fetusCount),
        ...(dto.riskLevel ? { riskLevel: dto.riskLevel } : {}),
      });
      if (count === 0) throw new ConcurrentModificationError();
      if (dating) await this.repository.addDating(tx, actor.tenantId, id, actor.userId, dating);
      await this.audit(tx, actor, 'care_episode.updated', id, patientId, { datingChanged: dating !== null });
    });
  }

  saveRisk(actor: Actor, patientId: string, id: string, dto: SavePregnancyRiskRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      await this.requireOpen(tx, actor.tenantId, patientId, id);
      const count = await this.repository.changeState(tx, actor.tenantId, id, dto.version, actor.userId, { riskFactors: [...new Set(dto.riskFactors)], riskOther: dto.riskOther || null, riskLevel: dto.riskLevel });
      if (count === 0) throw new ConcurrentModificationError();
      await this.audit(tx, actor, 'care_episode.risk_updated', id, patientId, {});
    });
  }

  /** Kết thúc thai kỳ: ghi kết quả, từng bé và một lần mang thai vào Tiền sử sản phụ khoa (chuyển tuyến, mất theo dõi thì không ghi) trong cùng transaction. */
  close(actor: Actor, patientId: string, id: string, dto: CloseCareEpisodeRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx, _patient, names) => {
      const episode = await this.requireOpen(tx, actor.tenantId, patientId, id);
      if (dto.closedOn > getVietnamDateString()) throw new CareEpisodeInvalidError('Ngày kết thúc không được sau hôm nay.');
      if (dto.closedOn < toDateString(episode.openedOn)) throw new CareEpisodeInvalidError('Ngày kết thúc không được trước ngày mở hồ sơ.');
      if (dto.deliveryMethod && !names.has(dto.deliveryMethod)) throw new CareEpisodeInvalidError('Cách sinh không có trong danh mục.');
      const count = await this.repository.changeState(tx, actor.tenantId, id, dto.version, actor.userId, {
        closedOn: toDate(dto.closedOn),
        closedBy: actor.userId,
        closeNote: dto.closeNote || null,
        outcome: dto.outcome,
        deliveryMethod: dto.deliveryMethod ?? null,
        birthPlace: dto.birthPlace || null,
        abortionMethod: dto.abortionMethod ?? null,
        transferTo: dto.transferTo || null,
      });
      if (count === 0) throw new ConcurrentModificationError();
      await this.repository.syncInfants(tx, actor.tenantId, id, actor.userId, dto.infants ?? []);
      const record = toPregnancyRecord(dto, episode.dueDate ? gestationalDaysOn(toDateString(episode.dueDate), dto.closedOn) : null, episode.fetusNames);
      if (record) await this.obgynHistory.recordFromEpisode(tx, actor, patientId, id, record);
      // Không ghi kết quả vào nhật ký: phá thai là thông tin hạn chế.
      await this.audit(tx, actor, 'care_episode.closed', id, patientId, { closedOn: dto.closedOn });
    });
  }

  /**
   * Người sinh nơi khác (#370): tạo hồ sơ thai kỳ ĐÃ SINH từ vài câu hỏi nhanh, ghi một lần sinh vào tiền sử (đã có lần sinh ghi tay cùng năm thì không ghi trùng) và gắn lượt khám sau sinh.
   */
  recordBirth(actor: Actor, patientId: string, dto: CreateBirthEpisodeRequest): Promise<CareEpisodeListResponse> {
    const { tenantId, userId } = actor;
    return this.write(actor, patientId, async (tx, patient, names) => {
      const encounter = await this.requireEncounter(tx, actor, patientId, dto.encounterId);
      if (patient.gender === 'male' || !specialtyCapabilities([encounter.specialty]).pregnancyEpisode) throw new PostpartumNotApplicableError();
      if (await this.repository.findOpen(tx, tenantId, patientId, 'PREGNANCY')) throw new CareEpisodeInvalidError('Đang có hồ sơ thai kỳ mở. Kết thúc thai kỳ đó để ghi lần sinh.');
      if (!names.has(dto.deliveryMethod)) throw new CareEpisodeInvalidError('Cách sinh không có trong danh mục.');
      const visitOn = getVietnamDateString(encounter.checkedInAt);
      if (dto.deliveredOn >= visitOn) throw new CareEpisodeInvalidError('Ngày sinh phải trước ngày khám.');
      const outcome = dto.gestationalWeeks * 7 >= TERM_DAYS ? 'TERM' : 'PRETERM';
      if (!isWithinPostpartum(daysAfterBirth({ outcome, closedOn: dto.deliveredOn }, visitOn))) throw new PostpartumNotApplicableError('Đã sinh quá 12 tuần. Ghi khám hôm nay ở phiếu khám phụ khoa.');
      if (await this.repository.findBirthSince(tx, tenantId, patientId, addDaysToDateString(dto.deliveredOn, -MIN_BIRTH_GAP_DAYS)!)) throw new CareEpisodeInvalidError('Đã có hồ sơ của lần sinh gần đây. Gắn lượt khám vào hồ sơ đó.');

      const [closedOn, fetusCount] = [toDate(dto.deliveredOn), dto.infants.length];
      const dating = toDatingData(UNKNOWN_DATING, dto.deliveredOn, null);
      const { id } = await this.repository.create(tx, tenantId, patientId, userId, {
        kind: 'PREGNANCY',
        title: `Thai kỳ ${dto.deliveredOn.slice(0, 4)}`,
        openedOn: closedOn,
        ...currentDating(dating),
        fetusCount,
        fetusNames: defaultFetusNames(fetusCount),
        riskFactors: withMultiple([], fetusCount),
        closedOn,
        closedBy: userId,
        outcome,
        deliveryMethod: dto.deliveryMethod,
        birthPlace: dto.birthPlace,
        birthWeeks: dto.gestationalWeeks,
      });
      await this.repository.addDating(tx, tenantId, id, userId, dating);
      await this.repository.syncInfants(tx, tenantId, id, userId, dto.infants);
      const record = toPregnancyRecord({ outcome, closedOn: dto.deliveredOn, deliveryMethod: dto.deliveryMethod, infants: dto.infants }, dto.gestationalWeeks * 7, []);
      const history = await this.obgynHistoryRepository.findByPatient(tx, tenantId, patientId);
      const recorded = history?.pregnancies.some((p) => p.careEpisodeId === null && p.year === record?.year && (p.outcome === 'TERM' || p.outcome === 'PRETERM'));
      if (record && !recorded) await this.obgynHistory.recordFromEpisode(tx, actor, patientId, id, record);
      await this.attachOne(tx, actor, patientId, id, dto.encounterId);
      await this.audit(tx, actor, 'care_episode.birth_recorded', id, patientId, { closedOn: dto.deliveredOn, encounterIds: [dto.encounterId] });
    });
  }

  /**
   * Ký hồ sơ phá thai (#367): đóng thai kỳ và ghi một lần mang thai vào tiền sử, TRONG transaction của người gọi. Người bệnh chưa có hồ sơ thai kỳ thì tạo một hồ sơ đã kết thúc, để
   * lần mang thai này cộng đúng vào PARA nhập tay. Hồ sơ đã đóng tay trước đó thì không đổi, chỉ bổ sung lần mang thai còn thiếu.
   */
  async closeByAbortion(tx: Prisma.TransactionClient, actor: Actor, patientId: string, careEpisodeId: string | null, data: { performedOn: string; gestationalDays: number | null; abortionMethod: 'MEDICAL' | 'SURGICAL' }): Promise<string> {
    const { tenantId, userId } = actor;
    const id = careEpisodeId ?? (await this.repository.findOpen(tx, tenantId, patientId, 'PREGNANCY'))?.id;
    const episode = id ? await this.requireEpisode(tx, tenantId, patientId, id) : null;
    const openedOn = episode ? toDateString(episode.openedOn) : data.performedOn;
    const closedOn = data.performedOn < openedOn ? openedOn : data.performedOn;
    const result = { closedOn: toDate(closedOn), closedBy: userId, outcome: 'ABORTION', abortionMethod: data.abortionMethod };
    let savedId = episode?.id;
    if (!savedId) {
      const dating = toDatingData(UNKNOWN_DATING, openedOn, null);
      savedId = (await this.repository.create(tx, tenantId, patientId, userId, { kind: 'PREGNANCY', title: `Thai kỳ ${openedOn.slice(0, 4)}`, openedOn: toDate(openedOn), ...currentDating(dating), fetusCount: 1, fetusNames: defaultFetusNames(1), riskFactors: [], ...result })).id;
      await this.repository.addDating(tx, tenantId, savedId, userId, dating);
    } else if (episode!.closedOn === null) {
      if ((await this.repository.changeState(tx, tenantId, savedId, episode!.version, userId, result)) === 0) throw new ConcurrentModificationError();
    }
    if (!(await this.obgynHistoryRepository.findEpisodePregnancy(tx, tenantId, savedId))) {
      const record = toPregnancyRecord({ closedOn: data.performedOn, outcome: 'ABORTION', abortionMethod: data.abortionMethod }, data.gestationalDays, []);
      if (record) await this.obgynHistory.recordFromEpisode(tx, actor, patientId, savedId, record);
    }
    await this.audit(tx, actor, 'care_episode.closed', savedId, patientId, { closedOn });
    return savedId;
  }

  reopen(actor: Actor, patientId: string, id: string, dto: ReopenCareEpisodeRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      const episode = await this.requireEpisode(tx, actor.tenantId, patientId, id);
      // Đang mở sẵn = người khác vừa mở lại; để giao diện tải bản mới.
      if (episode.closedOn === null) throw new ConcurrentModificationError();
      if (episode.outcome === 'ABORTION' && !(await this.obgynHistory.canViewRestricted(tx, actor, patientId, true))) throw new CareEpisodeInvalidError('Hồ sơ có thông tin hạn chế. Bấm Xem rồi mở lại.');
      if (await this.repository.findOpen(tx, actor.tenantId, patientId, episode.kind as CareEpisodeKind)) throw new CareEpisodeAlreadyOpenError();
      const count = await this.repository.changeState(tx, actor.tenantId, id, dto.version, actor.userId, { ...NO_OUTCOME, closedOn: null, closedBy: null, reopenReason: dto.reason });
      if (count === 0) throw new ConcurrentModificationError();
      // Hồ sơ bé (và liên kết mẹ – con) giữ nguyên.
      await this.obgynHistory.removeFromEpisode(tx, actor, patientId, id);
      await this.audit(tx, actor, 'care_episode.reopened', id, patientId, { previousClosedOn: toDateString(episode.closedOn) });
    });
  }

  /** Tạo hồ sơ bệnh nhân cho một bé: địa chỉ lấy của mẹ; chi nhánh có loại Nhi thì ghi luôn Tiền sử sinh. */
  registerInfant(actor: Actor, patientId: string, id: string, infantId: string, dto: RegisterInfantRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx, mother, names) => {
      const { tenantId, userId, branchId, meta } = actor;
      const episode = await this.requireEpisode(tx, tenantId, patientId, id);
      const infant = episode.infants.find((i) => i.id === infantId);
      if (!infant || episode.closedOn === null) throw new NotFoundException();
      if (!infant.living) throw new CareEpisodeInvalidError('Không tạo hồ sơ bệnh nhân cho bé đã mất.');
      if (infant.patientId !== null) throw new ConcurrentModificationError();
      if (dto.dob > getVietnamDateString()) throw new CareEpisodeInvalidError('Ngày sinh không được sau hôm nay.');
      if (dto.deliveryMethod && !names.has(dto.deliveryMethod)) throw new CareEpisodeInvalidError('Cách sinh không có trong danh mục.');

      const child = await this.patientService.createInTx(
        tx,
        tenantId,
        userId,
        {
          fullName: dto.fullName,
          gender: dto.gender,
          dob: dto.dob,
          phone: dto.phone,
          address: (mother.addressJson as PatientAddress | null) ?? undefined,
          relativeFullName: dto.guardianName,
          relativeRelationship: dto.guardianRelationship,
          relativePhone: dto.phone,
        },
        meta,
        this.configService.getOrThrow<string>('ENCRYPTION_KEY'),
      );
      if ((await this.repository.linkInfantPatient(tx, tenantId, infant, userId, child.id)) === 0) throw new ConcurrentModificationError();

      const birth = { gestationalAgeWeeks: dto.gestationalAgeWeeks, deliveryMethod: dto.deliveryMethod, birthWeightGram: dto.birthWeightGram };
      if (hasAnyBirthHistoryValue(birth) && specialtyCapabilities(await this.birthHistoryRepository.findEnabledSpecialties(tx, tenantId, branchId)).birthHistory) {
        const saved = await this.birthHistoryRepository.create(tx, tenantId, child.id, userId, birth);
        await writeAuditLog(tx, tenantId, { actorId: userId, action: 'patient_birth_history.created', entityType: 'patient_birth_history', entityId: saved.id, afterJson: { patientId: child.id, changedFields: Object.keys(birth) }, ip: meta.ip, userAgent: meta.userAgent });
      }
      await this.audit(tx, actor, 'care_episode.infant_registered', id, patientId, { childPatientId: child.id });
    });
  }

  attach(actor: Actor, patientId: string, id: string, dto: AttachCareEpisodeEncountersRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      const episode = await this.requireEpisode(tx, actor.tenantId, patientId, id);
      const encounterIds = [...new Set(dto.encounterIds)];
      for (const encounterId of encounterIds) {
        if (episode.closedOn !== null) await this.assertPostpartumVisit(tx, actor, patientId, episode, encounterId);
        await this.attachOne(tx, actor, patientId, id, encounterId);
      }
      await this.audit(tx, actor, 'care_episode.encounters_attached', id, patientId, { encounterIds });
    });
  }

  detach(actor: Actor, patientId: string, id: string, encounterId: string): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      await this.requireEpisode(tx, actor.tenantId, patientId, id);
      const encounter = await this.requireEncounter(tx, actor, patientId, encounterId);
      if (encounter.careEpisodeId !== id) throw new CareEpisodeEncounterConflictError('Lượt khám này không còn gắn vào hồ sơ. Tải lại trang rồi thử lại.');
      await this.setEpisode(tx, actor, encounter, null);
      await this.audit(tx, actor, 'care_episode.encounter_detached', id, patientId, { encounterIds: [encounterId] });
    });
  }

  /** Hồ sơ đã đóng chỉ nhận lượt khám sau sinh, đến hết 12 tuần (#370). */
  private async assertPostpartumVisit(tx: Prisma.TransactionClient, actor: Actor, patientId: string, episode: CareEpisodeRow, encounterId: string): Promise<void> {
    const encounter = await this.requireEncounter(tx, actor, patientId, encounterId);
    const days = daysAfterBirth({ outcome: episode.outcome, closedOn: optionalDate(episode.closedOn) }, getVietnamDateString(encounter.checkedInAt));
    if (days === null || !specialtyCapabilities([encounter.specialty]).pregnancyEpisode) throw new CareEpisodeClosedError();
    if (!isWithinPostpartum(days)) throw new PostpartumNotApplicableError();
  }

  private async attachOne(tx: Prisma.TransactionClient, actor: Actor, patientId: string, episodeId: string, encounterId: string): Promise<void> {
    const encounter = await this.requireEncounter(tx, actor, patientId, encounterId);
    if (encounter.status === 'CANCELLED') throw new CareEpisodeEncounterConflictError('Lượt khám đã huỷ nên không gắn được vào hồ sơ.');
    if (encounter.careEpisodeId === episodeId) return;
    if (encounter.careEpisodeId !== null) throw new CareEpisodeEncounterConflictError('Lượt khám này đang thuộc hồ sơ khác. Gỡ khỏi hồ sơ đó trước.');
    await this.setEpisode(tx, actor, encounter, episodeId);
  }

  private async setEpisode(tx: Prisma.TransactionClient, actor: Actor, encounter: { id: string; version: number }, episodeId: string | null): Promise<void> {
    const count = await this.encounterRepository.setCareEpisode(tx, actor.tenantId, encounter.id, encounter.version, actor.userId, episodeId);
    if (count === 0) throw new ConcurrentModificationError();
  }

  /** Lượt khám của ĐÚNG người bệnh; ở chi nhánh khác thì chỉ lượt đã hoàn tất (cùng quy tắc xem lâm sàng liên chi nhánh, #231), còn lại 404. */
  private async requireEncounter(tx: Prisma.TransactionClient, actor: Actor, patientId: string, encounterId: string) {
    const encounter = await this.encounterRepository.findForPatient(tx, actor.tenantId, patientId, encounterId);
    if (!encounter || (encounter.branchId !== actor.branchId && encounter.status !== 'COMPLETED')) throw new NotFoundException();
    return encounter;
  }

  private async requirePatient(tx: Prisma.TransactionClient, tenantId: string, patientId: string) {
    const patient = await this.patientRepository.findById(tx, tenantId, patientId);
    if (!patient) throw new NotFoundException();
    return patient;
  }

  private async requireEpisode(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string): Promise<CareEpisodeRow> {
    const episode = await this.repository.findForPatient(tx, tenantId, patientId, id);
    if (!episode) throw new NotFoundException();
    return episode;
  }

  private async requireOpen(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string): Promise<CareEpisodeRow> {
    const episode = await this.requireEpisode(tx, tenantId, patientId, id);
    if (episode.closedOn !== null) throw new CareEpisodeClosedError();
    return episode;
  }

  /** Khung chung của mọi thao tác ghi: hồ sơ bệnh nhân còn hiệu lực, một transaction, trả danh sách mới. Hai người cùng mở → chỉ mục duy nhất chặn người sau. */
  private async write(actor: Actor, patientId: string, action: (tx: Prisma.TransactionClient, patient: PatientRow, names: DeliveryNames) => Promise<void>): Promise<CareEpisodeListResponse> {
    const names = await this.obgynHistory.deliveryMethodNames(actor.tenantId);
    try {
      return await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
        const patient = await this.requirePatient(tx, actor.tenantId, patientId);
        if (patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
        await action(tx, patient, names);
        return this.buildList(tx, actor, patient, names);
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new CareEpisodeAlreadyOpenError();
      throw err;
    }
  }

  private async buildList(tx: Prisma.TransactionClient, actor: Actor, patient: PatientRow, deliveryNames: DeliveryNames): Promise<CareEpisodeListResponse> {
    const { tenantId } = actor;
    const rows = await this.repository.listForPatient(tx, tenantId, patient.id);
    if (rows.length === 0) return { items: [] };
    const counts = await this.encounterRepository.countByCareEpisode(tx, tenantId, patient.id);
    const userNames = await this.repository.findUserNames(tx, tenantId, rows.flatMap((r) => r.datings.map((d) => d.createdBy)));
    const canViewRestricted = await this.obgynHistory.canViewRestricted(tx, actor, patient.id, rows.some((r) => r.outcome === 'ABORTION'));
    const foundRisks = rows.some((r) => r.closedOn === null) ? await this.findRisks(tx, tenantId, patient, canViewRestricted) : [];
    return { items: rows.map((row) => toCareEpisode(row, { count: counts.get(row.id), userNames, deliveryNames, foundRisks: row.closedOn === null ? foundRisks : [], hideOutcome: row.outcome === 'ABORTION' && !canViewRestricted })) };
  }

  /** Yếu tố nguy cơ tìm thấy trong hồ sơ: chỉ gợi ý, bác sĩ chọn. Lần sinh bị đánh dấu hạn chế thì chỉ người được xem mới thấy gợi ý từ nó. */
  private async findRisks(tx: Prisma.TransactionClient, tenantId: string, patient: PatientRow, canViewRestricted: boolean): Promise<CareEpisode['foundRisks']> {
    const found: CareEpisode['foundRisks'] = [];
    const age = calculateAgeYears(toDateString(patient.dob));
    if (age >= RISK_AGE_YEARS) found.push({ code: 'AGE_35', detail: `${age} tuổi` });
    const history = await this.obgynHistoryRepository.findByPatient(tx, tenantId, patient.id);
    const cesareans = (history?.pregnancies ?? []).filter((p) => p.deliveryMethod === 'CESAREAN' && (canViewRestricted || !p.restricted));
    if (cesareans.length > 0) found.push({ code: 'PRIOR_CESAREAN', detail: `Tiền sử, năm ${cesareans.map((p) => p.year).join(', ')}` });
    return found;
  }

  /** Nhật ký chỉ ghi id, loại, ngày; không ghi tên hồ sơ, ghi chú, lý do. */
  private async audit(tx: Prisma.TransactionClient, actor: Actor, action: string, id: string, patientId: string, detail: Prisma.InputJsonObject): Promise<void> {
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType: 'care_episode', entityId: id, afterJson: { patientId, ...detail }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
  }
}

/** Hai lần sinh cách nhau ít nhất chừng này ngày; gần hơn là ghi trùng một lần sinh. */
const MIN_BIRTH_GAP_DAYS = 180;
const UNKNOWN_DATING: Dating = { method: 'UNKNOWN', referenceOn: null, referenceDays: null, embryoDay: null };

/** Kiểm ngày rồi tính ngày dự sinh. Tuổi thai ở ngày mở hồ sơ phải từ 0 đến 44 tuần, chặn gõ nhầm năm. */
function toDatingData(dating: Dating, openedOn: string, reason: string | null): DatingData {
  if (dating.referenceOn !== null && dating.referenceOn > getVietnamDateString()) throw new CareEpisodeInvalidError('Ngày dùng để tính ngày dự sinh không được sau hôm nay.');
  const dueDate = datingDueDate(dating);
  if (dueDate !== null) {
    const days = gestationalDaysOn(dueDate, openedOn);
    const { min, max } = PREGNANCY_EPISODE_LIMITS.openingDays;
    if (days < min || days > max) throw new CareEpisodeInvalidError('Tuổi thai ở ngày mở hồ sơ phải từ 0 đến 44 tuần. Kiểm lại ngày vừa nhập và ngày mở.');
  }
  return {
    method: dating.method,
    referenceOn: dating.referenceOn ? toDate(dating.referenceOn) : null,
    referenceDays: dating.referenceDays,
    embryoDay: dating.embryoDay,
    dueDate: dueDate ? toDate(dueDate) : null,
    reason,
  };
}

const currentDating = (d: DatingData) => ({ dueDate: d.dueDate, datingMethod: d.method, datingReferenceOn: d.referenceOn });

/** "Đa thai" luôn khớp số thai, bác sĩ không phải tự tích. */
const withMultiple = (factors: readonly string[], fetusCount: number): string[] => [...factors.filter((f) => f !== 'MULTIPLE'), ...(fetusCount > 1 ? ['MULTIPLE'] : [])];

function toCareEpisode(
  row: CareEpisodeRow,
  ctx: { count: { total: number; completed: number } | undefined; userNames: ReadonlyMap<string, string>; deliveryNames: DeliveryNames; foundRisks: CareEpisode['foundRisks']; hideOutcome: boolean },
): CareEpisode {
  const birth = row.outcome !== null && isEpisodeBirth(row.outcome as NonNullable<CareEpisode['outcome']>);
  return {
    id: row.id,
    kind: row.kind as CareEpisodeKind,
    title: row.title,
    openedOn: toDateString(row.openedOn),
    note: row.note,
    closedOn: optionalDate(row.closedOn),
    closedByName: row.closedByUser?.fullName ?? null,
    closeNote: ctx.hideOutcome ? null : row.closeNote,
    reopenReason: row.reopenReason,
    encounterCount: ctx.count?.total ?? 0,
    completedCount: ctx.count?.completed ?? 0,
    dueDate: optionalDate(row.dueDate),
    datingMethod: row.datingMethod as CareEpisode['datingMethod'],
    datingReferenceOn: optionalDate(row.datingReferenceOn),
    datings: row.datings.map((d) => ({
      id: d.id,
      datedOn: getVietnamDateString(d.createdAt),
      dueDate: optionalDate(d.dueDate),
      method: d.method as CareEpisode['datingMethod'],
      referenceOn: optionalDate(d.referenceOn),
      referenceDays: d.referenceDays,
      embryoDay: d.embryoDay,
      reason: d.reason,
      byName: ctx.userNames.get(d.createdBy) ?? null,
    })),
    fetusCount: row.fetusCount,
    fetusNames: row.fetusNames,
    chorionicity: row.chorionicity as CareEpisode['chorionicity'],
    riskLevel: row.riskLevel as CareEpisode['riskLevel'],
    riskFactors: row.riskFactors as PregnancyRiskFactor[],
    riskOther: row.riskOther,
    foundRisks: ctx.foundRisks,
    outcome: ctx.hideOutcome ? null : (row.outcome as CareEpisode['outcome']),
    outcomeHidden: ctx.hideOutcome,
    deliveryMethod: row.deliveryMethod,
    deliveryMethodName: row.deliveryMethod === null ? null : (ctx.deliveryNames.get(row.deliveryMethod) ?? row.deliveryMethod),
    birthPlace: row.birthPlace,
    birthWeeks: row.birthWeeks,
    abortionMethod: ctx.hideOutcome ? null : (row.abortionMethod as CareEpisode['abortionMethod']),
    transferTo: row.transferTo,
    // Hồ sơ mở lại thì các bé vẫn lưu để giữ liên kết, nhưng không hiện cho tới khi kết thúc lại.
    infants: birth ? row.infants.map((b, i) => ({ id: b.id, label: row.infants.length > 1 ? (row.fetusNames[i] ?? `Bé ${i + 1}`) : null, weightGram: b.weightGram, living: b.living, patient: b.patient })) : [],
    version: row.version,
  };
}
