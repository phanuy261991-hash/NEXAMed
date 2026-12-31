import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type Encounter, type EncounterPostpartumExam, type EncounterPostpartumScreening, type VitalSign } from '@prisma/client';
import {
  CLINIC_CONFIG_READER_PORT,
  ClinicalRecordAlreadySignedError,
  ConcurrentModificationError,
  EncounterNotInConsultationError,
  ObgynInvalidError,
  PostpartumActionRequiredError,
  PostpartumNotApplicableError,
  SIGNATURE_PORT,
  addDaysToDateString,
  daysAfterBirth,
  getVietnamDateString,
  isWithinPostpartum,
  postpartumMilestoneAt,
  vietnamDayStartUtc,
  type ClinicConfigReaderPort,
  type SignaturePort,
} from '@nexamed/core';
import {
  epdsLevel,
  formatPostpartumExamText,
  gestationalDaysOn,
  postpartumAlerts,
  postpartumExamContentSchema,
  specialtyCapabilities,
  type AmendPostpartumExamRequest,
  type AntenatalSchedule,
  type DataScope,
  type EpdsThresholds,
  type ListPostpartumVisitsResponse,
  type PostpartumAlert,
  type PostpartumBirth,
  type PostpartumContext,
  type PostpartumExamContent,
  type PostpartumExamResponse,
  type PostpartumScreening,
  type PostpartumScreeningResponse,
  type PostpartumVisit,
  type PostpartumVitals,
  type SavePostpartumExamRequest,
  type SavePostpartumScreeningRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { userBranchWhere } from '../../infrastructure/persistence/branch-membership.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { CareEpisodeRepository, type CareEpisodeRow } from '../care-episode/care-episode.repository';
import { UserAccountRepository } from '../iam/user-account.repository';
import { PatientObgynHistoryService } from '../patient/patient-obgyn-history.service';
import { AntenatalScheduleRepository } from './antenatal-schedule.repository';
import { EncounterRepository } from './encounter.repository';
import { PostpartumExamRepository, type PostpartumVisitRow } from './postpartum-exam.repository';

type Tx = Prisma.TransactionClient;
interface Viewer {
  tenantId: string;
  branchId: string;
  userId: string;
  dataScope: DataScope;
  meta: RequestMeta;
}
type EncounterRef = Pick<Encounter, 'id' | 'specialty' | 'patientId' | 'careEpisodeId' | 'checkedInAt' | 'status'>;
/** Đọc qua port TRƯỚC khi mở transaction (#264). */
interface Outside {
  names: ReadonlyMap<string, string>;
  thresholds: EpdsThresholds;
}
interface Birth {
  episode: CareEpisodeRow;
  days: number;
}

const CESAREAN = 'CESAREAN';
const isoDay = (d: Date | null): string | null => d?.toISOString().slice(0, 10) ?? null;
const SCREENING_STATUSES = ['CHECKED_IN', 'IN_CONSULTATION'];

/**
 * Khám sau sinh (gói Sản phụ khoa S9, docs/DECISIONS.md #370). Phiếu theo CHI NHÁNH của lượt như phiếu khám thai (#231); lượt phải gắn hồ sơ thai kỳ ĐÃ SINH và trong 12 tuần. Sàng lọc trầm
 * cảm là thông tin hạn chế: bỏ NGAY Ở ĐÂY cho người không được xem, kể cả câu cảnh báo tự hại. Có dấu hiệu nguy hiểm thì phải ghi hướng xử trí mới hoàn tất khám được.
 */
@Injectable()
export class PostpartumExamService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: PostpartumExamRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly scheduleRepository: AntenatalScheduleRepository,
    private readonly obgynHistory: PatientObgynHistoryService,
    private readonly userRepository: UserAccountRepository,
    @Inject(CLINIC_CONFIG_READER_PORT) private readonly clinicConfig: ClinicConfigReaderPort,
    @Inject(SIGNATURE_PORT) private readonly signaturePort: SignaturePort,
  ) {}

  async get(viewer: Viewer, encounterId: string): Promise<PostpartumExamResponse> {
    const outside = await this.readOutside(viewer.tenantId);
    return this.unitOfWork.runInTenantScope(viewer.tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findByIdWithConsultationContext(tx, viewer.tenantId, encounterId);
      if (!encounter || isOutOfScope(viewer, encounter) || (encounter.branchId !== viewer.branchId && encounter.status !== 'COMPLETED')) throw new NotFoundException();
      return this.buildResponse(tx, viewer, encounter, outside);
    });
  }

  listVisits(viewer: Viewer, patientId: string, careEpisodeId: string): Promise<ListPostpartumVisitsResponse> {
    return this.unitOfWork.runInTenantScope(viewer.tenantId, async (tx) => {
      const episode = await this.careEpisodeRepository.findForPatient(tx, viewer.tenantId, patientId, careEpisodeId);
      if (episode?.kind !== 'PREGNANCY') throw new NotFoundException();
      return { items: await this.loadVisits(tx, viewer, episode) };
    });
  }

  save(actor: Viewer, encounterId: string, dto: SavePostpartumExamRequest): Promise<PostpartumExamResponse> {
    const { version, ...content } = dto;
    return this.write(actor, encounterId, content, 'postpartum_exam.saved', {}, async (tx, status) => {
      if (status === 'COMPLETED') throw new ClinicalRecordAlreadySignedError();
      if (status !== 'IN_CONSULTATION') throw new EncounterNotInConsultationError();
      return this.repository.upsert(tx, actor.tenantId, encounterId, content, version, actor.userId);
    });
  }

  async amend(actor: Viewer, encounterId: string, dto: AmendPostpartumExamRequest): Promise<PostpartumExamResponse> {
    const { version, amendmentReason, ...content } = dto;
    const signature = await this.signaturePort.sign(actor.tenantId, actor.userId, { entityType: 'postpartum_exam', entityId: encounterId });
    return this.write(actor, encounterId, content, 'postpartum_exam.amended', { amendmentReason }, async (tx, status) => {
      if (status !== 'COMPLETED') throw new NotFoundException();
      const saved = await this.repository.amend(tx, actor.tenantId, encounterId, content, version, actor.userId, { signedAt: signature.signedAt, signedBy: signature.signedBy }, amendmentReason);
      const encounter = await this.encounterRepository.findById(tx, actor.tenantId, actor.branchId, encounterId);
      if (saved && encounter) await this.assertActionRecorded(tx, actor.tenantId, encounter);
      return saved;
    });
  }

  /** Điều dưỡng ghi trước khi vào khám, bác sĩ ghi lúc khám; hoàn tất khám thì khoá. */
  async saveScreening(actor: Viewer, encounterId: string, dto: SavePostpartumScreeningRequest): Promise<PostpartumExamResponse> {
    const outside = await this.readOutside(actor.tenantId);
    return this.guardUnique(() =>
      this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
        const { encounter } = await this.requireForWrite(tx, actor, encounterId);
        if (encounter.status === 'COMPLETED') throw new ClinicalRecordAlreadySignedError();
        if (!SCREENING_STATUSES.includes(encounter.status)) throw new EncounterNotInConsultationError();
        const documentId = dto.epds?.documentId ?? null;
        if (documentId !== null && !(await this.repository.hasRestrictedDocument(tx, actor.tenantId, encounter.patientId, documentId))) throw new ObgynInvalidError('Không tìm thấy ảnh tờ trả lời. Tải lại ảnh.');
        if (dto.epds && dto.epds.item10 > 0 && !(await this.listDoctors(tx, actor)).some((d) => d.id === dto.notifiedDoctorId)) throw new ObgynInvalidError('Bác sĩ được báo không còn trong danh sách.');
        if (!(await this.repository.saveScreening(tx, actor.tenantId, encounterId, dto, outside.thresholds, actor.userId))) throw new ConcurrentModificationError();
        // Nhật ký không ghi câu trả lời hay điểm.
        await this.audit(tx, actor, 'postpartum_screening.saved', encounterId, {});
        return this.buildResponse(tx, actor, encounter, outside);
      }),
    );
  }

  /** Gọi trong transaction "Hoàn tất khám", trước khi ký: có dấu hiệu nguy hiểm mà chưa ghi hướng xử trí thì chặn. */
  async assertActionRecorded(tx: Tx, tenantId: string, encounter: EncounterRef): Promise<void> {
    const birth = await this.findBirth(tx, tenantId, encounter);
    if (!birth) return;
    const row = await this.repository.findActive(tx, tenantId, encounter.id);
    const content = row ? readPostpartumContent(row) : null;
    if (content?.action && content.actionNote !== '') return;
    const vital = await this.encounterRepository.findLatestVitalSign(tx, tenantId, encounter.id);
    const alerts = alertsOf(birth.episode, content, vital, (await this.repository.findScreening(tx, tenantId, encounter.id))?.epdsItem10 ?? null);
    if (alerts.length > 0) throw new PostpartumActionRequiredError(alerts.map((a) => a.text));
  }

  /** Lượt cần bác sĩ gặp ngay, cho nhãn ở hàng đợi; không nói lý do. */
  async findUrgentVisits(tx: Tx, tenantId: string, encounterIds: string[], viewerId: string): Promise<ReadonlySet<string>> {
    return new Set(await this.repository.listUrgentFor(tx, tenantId, encounterIds, viewerId));
  }

  signForEncounter(tx: Tx, tenantId: string, encounterId: string, actorId: string, signedAt: Date, signedBy: string): Promise<void> {
    return this.repository.signForEncounter(tx, tenantId, encounterId, actorId, signedAt, signedBy);
  }

  /** Đoạn chữ vào mục "Các bộ phận" của bệnh án in, theo lượt khám. Không có gì của phần sàng lọc trầm cảm. */
  async findRecordTexts(tx: Tx, tenantId: string, encounterIds: string[]): Promise<Map<string, string>> {
    const texts = new Map<string, string>();
    for (const [encounterId, row] of await this.repository.findActiveForEncounters(tx, tenantId, encounterIds)) {
      const encounter = await this.encounterRepository.findByIdWithConsultationContext(tx, tenantId, encounterId);
      const birth = encounter && (await this.findBirth(tx, tenantId, encounter));
      if (birth) texts.set(encounterId, formatPostpartumExamText(readPostpartumContent(row), birth.days, isCesarean(birth.episode), livingInfantNames(birth.episode, 'Bé')));
    }
    return texts;
  }

  /** Lần sinh gần đây của người bệnh, cho cảnh báo tránh thai. */
  async findContext(tx: Tx, tenantId: string, patientId: string, since: string): Promise<PostpartumContext | null> {
    const episode = await this.careEpisodeRepository.findBirthSince(tx, tenantId, patientId, since);
    if (!episode) return null;
    const content = postpartumExamContentSchema.safeParse(await this.repository.findLatestContent(tx, tenantId, episode.id));
    const feeding = content.success ? content.data.feeding : null;
    return { deliveredOn: isoDay(episode.closedOn)!, breastfeeding: feeding === null ? null : feeding !== 'FORMULA' };
  }

  // ---------------------------------------------------------------- nội bộ

  private async write(actor: Viewer, encounterId: string, content: PostpartumExamContent, action: string, detail: Prisma.InputJsonObject, persist: (tx: Tx, status: string) => Promise<boolean>): Promise<PostpartumExamResponse> {
    const outside = await this.readOutside(actor.tenantId);
    return this.guardUnique(() =>
      this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
        const { encounter, birth } = await this.requireForWrite(tx, actor, encounterId);
        const living = birth.episode.infants.filter((b) => b.living).map((b) => b.id);
        if (content.infants.map((b) => b.infantId).join() !== living.join()) throw new ObgynInvalidError('Danh sách bé đã đổi. Tải lại phiếu rồi nhập lại.');
        if (content.action !== null && content.actionNote === '') throw new ObgynInvalidError('Nhập nội dung xử trí.');
        if (!(await persist(tx, encounter.status))) throw new ConcurrentModificationError();
        const response = await this.buildResponse(tx, actor, encounter, outside);
        // Nhật ký không ghi kết quả khám; bản cũ vẫn nằm nguyên trong bảng khi đính chính.
        await this.audit(tx, actor, action, encounterId, { examId: response.item?.id ?? null, ...detail });
        return response;
      }),
    );
  }

  private async requireForWrite(tx: Tx, actor: Viewer, encounterId: string): Promise<{ encounter: Encounter; birth: Birth }> {
    const encounter = await this.encounterRepository.findById(tx, actor.tenantId, actor.branchId, encounterId);
    if (!encounter || isOutOfScope(actor, encounter)) throw new NotFoundException();
    const birth = await this.findBirth(tx, actor.tenantId, encounter);
    if (!birth) throw new PostpartumNotApplicableError();
    return { encounter, birth };
  }

  private async readOutside(tenantId: string): Promise<Outside> {
    const [names, settings] = await Promise.all([this.obgynHistory.deliveryMethodNames(tenantId), this.clinicConfig.getEpdsSettings(tenantId)]);
    return { names, thresholds: { watchFrom: settings.epdsWatchFrom, highFrom: settings.epdsHighFrom } };
  }

  /** Lần sinh của lượt khám; `null` khi lượt không thuộc khám sau sinh. */
  private async findBirth(tx: Tx, tenantId: string, encounter: EncounterRef): Promise<Birth | null> {
    if (encounter.careEpisodeId === null || !specialtyCapabilities([encounter.specialty]).pregnancyEpisode) return null;
    const episode = await this.careEpisodeRepository.findForPatient(tx, tenantId, encounter.patientId, encounter.careEpisodeId);
    if (episode?.kind !== 'PREGNANCY') return null;
    const days = daysAfterBirth({ outcome: episode.outcome, closedOn: isoDay(episode.closedOn) }, getVietnamDateString(encounter.checkedInAt));
    return isWithinPostpartum(days) ? { episode, days } : null;
  }

  private listDoctors(tx: Tx, viewer: Viewer): Promise<{ id: string; name: string }[]> {
    return userBranchWhere(tx, viewer.tenantId, viewer.branchId)
      .then((where) => this.userRepository.listActiveUsersWithPermission(tx, viewer.tenantId, 'antenatal_exam', 'update', where))
      .then((users) => users.map((u) => ({ id: u.id, name: u.displayName ?? u.fullName })));
  }

  private async buildResponse(tx: Tx, viewer: Viewer, encounter: EncounterRef, outside: Outside): Promise<PostpartumExamResponse> {
    const { tenantId } = viewer;
    const birth = await this.findBirth(tx, tenantId, encounter);
    if (!birth) return { applicable: false, birth: null, milestoneName: null, item: null, vitals: null, screening: { state: 'NONE', item: null, thresholds: outside.thresholds, doctors: [] }, alerts: [], previous: [] };
    const row = await this.repository.findActive(tx, tenantId, encounter.id);
    const vital = await this.encounterRepository.findLatestVitalSign(tx, tenantId, encounter.id);
    const screening = await this.buildScreening(tx, viewer, encounter, outside.thresholds);
    const names = await this.careEpisodeRepository.findUserNames(tx, tenantId, [vital?.createdBy, row?.signedBy].filter((id): id is string => !!id));
    const content = row ? readPostpartumContent(row) : null;
    const { postpartum } = (await this.scheduleRepository.find(tx, tenantId)).schedule;
    return {
      applicable: true,
      birth: toBirth(birth, outside.names),
      milestoneName: postpartumMilestoneAt(postpartum, birth.days)?.name ?? null,
      item: row && content ? { id: row.id, ...content, signedAt: row.signedAt?.toISOString() ?? null, signedByName: names.get(row.signedBy ?? '') ?? null, amendmentReason: row.amendmentReason, version: row.version } : null,
      vitals: vital ? toPostpartumVitals(vital, names.get(vital.createdBy) ?? null) : null,
      screening,
      alerts: alertsOf(birth.episode, content, vital, screening.item?.epds?.item10 ?? null),
      previous: (await this.loadVisits(tx, viewer, birth.episode, postpartum)).filter((v) => v.encounterId !== encounter.id),
    };
  }

  /** Người ghi xem lại được tới khi hoàn tất khám; sau đó chỉ bác sĩ có lượt khám, người được cấp quyền hoặc mở khẩn. */
  private async buildScreening(tx: Tx, viewer: Viewer, encounter: EncounterRef, thresholds: EpdsThresholds): Promise<PostpartumScreeningResponse> {
    const row = await this.repository.findScreening(tx, viewer.tenantId, encounter.id);
    const open = SCREENING_STATUSES.includes(encounter.status);
    const canRecord = open && 'postpartum_screening.record' in (await findAllPermissionsForUser(tx, viewer.tenantId, viewer.userId));
    const doctors = canRecord ? await this.listDoctors(tx, viewer) : [];
    if (!row) return { state: 'NONE', item: null, thresholds, doctors };
    if (!canRecord && !(await this.obgynHistory.canViewRestricted(tx, viewer, encounter.patientId, true))) return { state: 'HIDDEN', item: null, thresholds, doctors };
    const names = await this.careEpisodeRepository.findUserNames(tx, viewer.tenantId, [row.recordedBy, ...(row.notifiedDoctorId ? [row.notifiedDoctorId] : [])]);
    return { state: 'VISIBLE', item: toScreening(row, names), thresholds, doctors };
  }

  private async loadVisits(tx: Tx, viewer: Viewer, episode: CareEpisodeRow, milestones?: AntenatalSchedule['postpartum']): Promise<PostpartumVisit[]> {
    const deliveredOn = isoDay(episode.closedOn);
    if (daysAfterBirth({ outcome: episode.outcome, closedOn: deliveredOn }, '9999-12-31') === null) return [];
    const list = milestones ?? (await this.scheduleRepository.find(tx, viewer.tenantId)).schedule.postpartum;
    const rows = await this.repository.listVisits(tx, viewer.tenantId, episode.id, viewer.branchId, vietnamDayStartUtc(addDaysToDateString(deliveredOn!, 1)!), viewer.dataScope === 'personal' ? viewer.userId : undefined);
    return rows.map((r) => toVisit(r, episode, list));
  }

  /** Hai người cùng tạo: chỉ mục duy nhất chặn người sau. */
  private async guardUnique<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConcurrentModificationError();
      throw err;
    }
  }

  private async audit(tx: Tx, actor: Viewer, action: string, encounterId: string, afterJson: Prisma.InputJsonObject): Promise<void> {
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType: 'encounter', entityId: encounterId, afterJson, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
  }
}

const isOutOfScope = (viewer: Viewer, encounter: { doctorId: string | null }): boolean => viewer.dataScope === 'personal' && encounter.doctorId !== viewer.userId;

export const readPostpartumContent = (row: Pick<EncounterPostpartumExam, 'content'>): PostpartumExamContent => postpartumExamContentSchema.parse(row.content);
export const isCesarean = (episode: Pick<CareEpisodeRow, 'deliveryMethod'>): boolean => episode.deliveryMethod === CESAREAN;
/** Tên các bé CÒN SỐNG theo thứ tự ghi trong phiếu. */
export function livingInfantNames(episode: Pick<CareEpisodeRow, 'infants'>, single = 'bé'): string[] {
  return episode.infants.flatMap((b, i) => (b.living ? [episode.infants.length > 1 ? infantLabel(i) : single] : []));
}
const infantLabel = (i: number): string => `Bé ${String.fromCharCode(65 + i)}`;

function alertsOf(episode: CareEpisodeRow, exam: PostpartumExamContent | null, vital: VitalSign | null, epdsItem10: number | null): PostpartumAlert[] {
  return postpartumAlerts({
    temperatureC: vital?.temperatureDeciC == null ? null : vital.temperatureDeciC / 10,
    bpSystolic: vital?.bpSystolic ?? null,
    bpDiastolic: vital?.bpDiastolic ?? null,
    exam,
    infantNames: livingInfantNames(episode),
    cesarean: isCesarean(episode),
    epdsItem10,
  });
}

function toBirth({ episode, days }: Birth, names: ReadonlyMap<string, string>): PostpartumBirth {
  const deliveredOn = isoDay(episode.closedOn)!;
  return {
    careEpisodeId: episode.id,
    deliveredOn,
    days,
    deliveryMethod: episode.deliveryMethod,
    deliveryMethodName: episode.deliveryMethod === null ? null : (names.get(episode.deliveryMethod) ?? episode.deliveryMethod),
    cesarean: isCesarean(episode),
    gestationalDays: episode.dueDate ? gestationalDaysOn(isoDay(episode.dueDate)!, deliveredOn) : episode.birthWeeks === null ? null : episode.birthWeeks * 7,
    birthPlace: episode.birthPlace,
    infants: episode.infants.map((b, i) => ({ id: b.id, label: episode.infants.length > 1 ? infantLabel(i) : null, weightGram: b.weightGram, living: b.living, patientId: b.patientId })),
  };
}

function toPostpartumVitals(v: VitalSign, byName: string | null): PostpartumVitals {
  return { temperatureC: v.temperatureDeciC === null ? null : v.temperatureDeciC / 10, bpSystolic: v.bpSystolic, bpDiastolic: v.bpDiastolic, weightGram: v.weightGram, measuredAt: v.measuredAt.toISOString(), byName };
}

function toScreening(row: EncounterPostpartumScreening, names: ReadonlyMap<string, string>): PostpartumScreening {
  return {
    id: row.id,
    version: row.version,
    lowMood: row.lowMood as PostpartumScreening['lowMood'],
    lowInterest: row.lowInterest as PostpartumScreening['lowInterest'],
    epds:
      row.epdsTotal === null
        ? null
        : {
            answers: row.epdsAnswers.length > 0 ? row.epdsAnswers : null,
            total: row.epdsTotal,
            item10: row.epdsItem10 ?? 0,
            documentId: row.epdsDocumentId,
            level: epdsLevel(row.epdsTotal, { watchFrom: row.epdsWatchFrom!, highFrom: row.epdsHighFrom! }),
          },
    notifiedDoctor: row.notifiedDoctorId ? { id: row.notifiedDoctorId, name: names.get(row.notifiedDoctorId) ?? '' } : null,
    recordedAt: row.recordedAt.toISOString(),
    byName: names.get(row.recordedBy) ?? '',
    signed: row.signedAt !== null,
  };
}

function toVisit(row: PostpartumVisitRow, episode: CareEpisodeRow, milestones: AntenatalSchedule['postpartum']): PostpartumVisit {
  const visitOn = getVietnamDateString(row.checkedInAt);
  const days = daysAfterBirth({ outcome: episode.outcome, closedOn: isoDay(episode.closedOn) }, visitOn) ?? 0;
  const exam = row.postpartumExams[0];
  return { encounterId: row.id, visitOn, days, milestoneName: postpartumMilestoneAt(milestones, days)?.name ?? null, doctorName: row.doctor?.fullName ?? null, conclusion: exam ? readPostpartumContent(exam).conclusion : null, signed: exam?.signedAt != null };
}
