import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, type EncounterAntenatalExam, type VitalSign } from '@prisma/client';
import {
  AntenatalExamNotApplicableError,
  ClinicalRecordAlreadySignedError,
  ConcurrentModificationError,
  EncounterNotInConsultationError,
  ObgynInvalidError,
  SIGNATURE_PORT,
  daysAfterBirth,
  getVietnamDateString,
  type SignaturePort,
} from '@nexamed/core';
import {
  antenatalExamContentSchema,
  gestationalDaysOn,
  isEmptyAntenatalExam,
  specialtyCapabilities,
  type AmendAntenatalExamRequest,
  type AntenatalExamContent,
  type AntenatalExamResponse,
  type AntenatalVisit,
  type AntenatalVisitListResponse,
  type AntenatalVitals,
  type DataScope,
  type SaveAntenatalExamRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { CareEpisodeRepository, type CareEpisodeRow } from '../care-episode/care-episode.repository';
import { AntenatalExamRepository, type AntenatalVisitRow } from './antenatal-exam.repository';
import { EncounterRepository } from './encounter.repository';

interface Actor {
  tenantId: string;
  branchId: string;
  userId: string;
  dataScope: DataScope;
  meta: RequestMeta;
}
type Viewer = Omit<Actor, 'meta'>;
type EncounterRef = { id: string; specialty: string; patientId: string; careEpisodeId: string | null; checkedInAt: Date };

/**
 * Phiếu khám thai của lượt khám và diễn biến thai kỳ (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Phiếu theo CHI NHÁNH của lượt: ghi chỉ ở chi nhánh đó; xem ở chi nhánh khác
 * chỉ khi lượt đã hoàn tất (#231). Chỉ có ở lượt loại Sản phụ khoa đã gắn hồ sơ thai kỳ. Số đo thân thể đọc từ sinh hiệu. Chỉ số bất thường không chặn lưu hay ký.
 */
@Injectable()
export class AntenatalExamService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: AntenatalExamRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    @Inject(SIGNATURE_PORT) private readonly signaturePort: SignaturePort,
  ) {}

  get(viewer: Viewer, encounterId: string): Promise<AntenatalExamResponse> {
    return this.unitOfWork.runInTenantScope(viewer.tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findByIdWithConsultationContext(tx, viewer.tenantId, encounterId);
      if (!encounter || isOutOfScope(viewer, encounter) || (encounter.branchId !== viewer.branchId && encounter.status !== 'COMPLETED')) throw new NotFoundException();
      return this.buildResponse(tx, viewer, encounter);
    });
  }

  listVisits(viewer: Viewer, patientId: string, careEpisodeId: string): Promise<AntenatalVisitListResponse> {
    return this.unitOfWork.runInTenantScope(viewer.tenantId, async (tx) => {
      const episode = await this.careEpisodeRepository.findForPatient(tx, viewer.tenantId, patientId, careEpisodeId);
      if (!episode) throw new NotFoundException();
      return {
        items: await this.loadVisits(tx, viewer, episode),
        fetusCount: episode.fetusCount,
        prePregnancyWeightGram: episode.prePregnancyWeightGram,
        heightMm: await this.repository.findLatestHeightMm(tx, viewer.tenantId, patientId),
      };
    });
  }

  save(actor: Actor, encounterId: string, dto: SaveAntenatalExamRequest): Promise<AntenatalExamResponse> {
    const { version, prePregnancyWeightGram, ...content } = dto;
    return this.write(actor, encounterId, content, prePregnancyWeightGram, 'antenatal_exam.saved', {}, async (tx, status) => {
      if (status === 'COMPLETED') throw new ClinicalRecordAlreadySignedError();
      if (status !== 'IN_CONSULTATION') throw new EncounterNotInConsultationError();
      return this.repository.upsert(tx, actor.tenantId, encounterId, content, version, actor.userId);
    });
  }

  async amend(actor: Actor, encounterId: string, dto: AmendAntenatalExamRequest): Promise<AntenatalExamResponse> {
    const { version, amendmentReason, prePregnancyWeightGram, ...content } = dto;
    const signature = await this.signaturePort.sign(actor.tenantId, actor.userId, { entityType: 'antenatal_exam', entityId: encounterId });
    return this.write(actor, encounterId, content, prePregnancyWeightGram, 'antenatal_exam.amended', { amendmentReason }, async (tx, status) => {
      if (status !== 'COMPLETED') throw new NotFoundException();
      return this.repository.amend(tx, actor.tenantId, encounterId, content, version, actor.userId, { signedAt: signature.signedAt, signedBy: signature.signedBy }, amendmentReason);
    });
  }

  private async write(
    actor: Actor,
    encounterId: string,
    content: AntenatalExamContent,
    prePregnancyWeightGram: number | null | undefined,
    action: string,
    detail: Prisma.InputJsonObject,
    persist: (tx: Prisma.TransactionClient, status: string) => Promise<boolean>,
  ): Promise<AntenatalExamResponse> {
    const { tenantId, branchId, userId, meta } = actor;
    try {
      return await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        const encounter = await this.encounterRepository.findById(tx, tenantId, branchId, encounterId);
        if (!encounter || isOutOfScope(actor, encounter)) throw new NotFoundException();
        const episode = await this.findEpisode(tx, tenantId, encounter);
        if (!episode || !isObstetric(encounter) || isPostpartum(episode, encounter.checkedInAt)) throw new AntenatalExamNotApplicableError();
        if (content.fetuses.length !== episode.fetusCount) throw new ObgynInvalidError(`Hồ sơ thai kỳ đang ghi ${episode.fetusCount} thai. Tải lại phiếu rồi nhập lại.`);
        if (isEmptyAntenatalExam(content)) throw new ObgynInvalidError('Nhập ít nhất một kết quả khám.');
        if (!(await persist(tx, encounter.status))) throw new ConcurrentModificationError();
        if (prePregnancyWeightGram !== undefined) await this.careEpisodeRepository.setPrePregnancyWeight(tx, tenantId, episode.id, userId, prePregnancyWeightGram);
        const response = await this.buildResponse(tx, actor, encounter);
        // Nhật ký không ghi kết quả khám; bản cũ vẫn nằm nguyên trong bảng khi đính chính.
        await writeAuditLog(tx, tenantId, { actorId: userId, action, entityType: 'encounter', entityId: encounterId, afterJson: { examId: response.item?.id ?? null, ...detail }, ip: meta.ip, userAgent: meta.userAgent });
        return response;
      });
    } catch (err) {
      // Hai người cùng tạo phiếu: chỉ mục duy nhất chặn người sau.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConcurrentModificationError();
      throw err;
    }
  }

  private async findEpisode(tx: Prisma.TransactionClient, tenantId: string, encounter: Pick<EncounterRef, 'patientId' | 'careEpisodeId'>): Promise<CareEpisodeRow | null> {
    if (encounter.careEpisodeId === null) return null;
    const episode = await this.careEpisodeRepository.findForPatient(tx, tenantId, encounter.patientId, encounter.careEpisodeId);
    return episode?.kind === 'PREGNANCY' ? episode : null;
  }

  private async buildResponse(tx: Prisma.TransactionClient, viewer: Viewer, encounter: EncounterRef): Promise<AntenatalExamResponse> {
    const { tenantId } = viewer;
    const row = await this.repository.findActive(tx, tenantId, encounter.id);
    const episode = await this.findEpisode(tx, tenantId, encounter);
    const vital = await this.encounterRepository.findLatestVitalSign(tx, tenantId, encounter.id);
    const byName = vital ? ((await this.careEpisodeRepository.findUserNames(tx, tenantId, [vital.createdBy])).get(vital.createdBy) ?? null) : null;
    const before = encounter.checkedInAt.getTime();
    const earlier = episode ? (await this.repository.listVisits(tx, tenantId, episode.id, viewer.branchId, personalDoctor(viewer))).filter((v) => v.id !== encounter.id && v.checkedInAt.getTime() < before) : [];
    return {
      item: row ? { id: row.id, ...readAntenatalContent(row), signedAt: row.signedAt?.toISOString() ?? null, amendmentReason: row.amendmentReason, version: row.version } : null,
      applicable: episode !== null && isObstetric(encounter) && !isPostpartum(episode, encounter.checkedInAt),
      pregnancy: episode && {
        careEpisodeId: episode.id,
        gestationalDays: daysAt(episode, encounter.checkedInAt),
        fetusCount: episode.fetusCount,
        fetusNames: episode.fetusNames,
        prePregnancyWeightGram: episode.prePregnancyWeightGram,
      },
      vitals: vital ? toAntenatalVitals(vital, byName) : null,
      heightMm: vital?.heightMm ?? (await this.repository.findLatestHeightMm(tx, tenantId, encounter.patientId)),
      previous: episode ? (earlier.map((v) => toVisit(v, episode)).find(hasContent) ?? null) : null,
    };
  }

  private async loadVisits(tx: Prisma.TransactionClient, viewer: Viewer, episode: CareEpisodeRow): Promise<AntenatalVisit[]> {
    return (await this.repository.listVisits(tx, viewer.tenantId, episode.id, viewer.branchId, personalDoctor(viewer))).filter((v) => !isPostpartum(episode, v.checkedInAt)).map((v) => toVisit(v, episode)).filter(hasContent);
  }
}

const isObstetric = (encounter: Pick<EncounterRef, 'specialty'>): boolean => specialtyCapabilities([encounter.specialty]).pregnancyEpisode;
const isOutOfScope = (viewer: Viewer, encounter: { doctorId: string | null }): boolean => viewer.dataScope === 'personal' && encounter.doctorId !== viewer.userId;
const personalDoctor = (viewer: Viewer): string | undefined => (viewer.dataScope === 'personal' ? viewer.userId : undefined);
/** Lượt sau ngày sinh dùng phiếu khám sau sinh (#370), không phải một lần khám thai. */
const isPostpartum = (episode: Pick<CareEpisodeRow, 'outcome' | 'closedOn'>, at: Date): boolean => daysAfterBirth({ outcome: episode.outcome, closedOn: episode.closedOn?.toISOString().slice(0, 10) ?? null }, getVietnamDateString(at)) !== null;
/** Lượt chưa ghi gì (vừa tiếp nhận) không phải một lần khám thai. */
const hasContent = (visit: AntenatalVisit): boolean => visit.exam !== null || visit.vitals !== null;

/** Tuổi thai ở NGÀY KHÁM, theo ngày dự sinh đang dùng. */
function daysAt(episode: Pick<CareEpisodeRow, 'dueDate'>, at: Date): number | null {
  if (!episode.dueDate) return null;
  const days = gestationalDaysOn(episode.dueDate.toISOString().slice(0, 10), getVietnamDateString(at));
  return days < 0 ? null : days;
}

function toVisit(row: AntenatalVisitRow, episode: CareEpisodeRow): AntenatalVisit {
  const [vital, exam] = [row.vitalSigns[0], row.antenatalExams[0]];
  return {
    encounterId: row.id,
    visitOn: getVietnamDateString(row.checkedInAt),
    gestationalDays: daysAt(episode, row.checkedInAt),
    doctorName: row.doctor?.fullName ?? null,
    vitals: vital ? toAntenatalVitals(vital, null) : null,
    exam: exam ? readAntenatalContent(exam) : null,
  };
}

export function toAntenatalVitals(v: VitalSign, byName: string | null): AntenatalVitals {
  return {
    weightGram: v.weightGram,
    heightMm: v.heightMm,
    bpSystolic: v.bpSystolic,
    bpDiastolic: v.bpDiastolic,
    pulse: v.pulse,
    urineProtein: v.urineProtein as AntenatalVitals['urineProtein'],
    fundalHeightMm: v.fundalHeightMm,
    abdominalGirthMm: v.abdominalGirthMm,
    measuredAt: v.measuredAt.toISOString(),
    byName,
  };
}

export function readAntenatalContent(row: Pick<EncounterAntenatalExam, 'content'>): AntenatalExamContent {
  return antenatalExamContentSchema.parse(row.content);
}
