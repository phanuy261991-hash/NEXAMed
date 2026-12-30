import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  AbortionNotAllowedError,
  AbortionRecordConflictError,
  ConcurrentModificationError,
  ObgynInvalidError,
  PatientAlreadyMergedError,
  SIGNATURE_PORT,
  getVietnamDateString,
  maxDataScope,
  type SignatureResult,
  type SignaturePort,
} from '@nexamed/core';
import {
  ABORTION_ADULT_AGE,
  ABORTION_FOLLOW_UP_DAYS,
  ABORTION_LIMITS,
  ABORTION_MAX_DAYS,
  ABORTION_OBSERVE_MINUTES,
  abortionBlockers,
  abortionGestationalDays,
  abortionHistoryMethod,
  abortionPerformedAt,
  abortionStepDone,
  calculateAgeYears,
  currentAbortionMethod,
  isCounselingDone,
  specialtyCapabilities,
  type AbortionCareMethod,
  type AbortionConsentInput,
  type AbortionContent,
  type AbortionCounseling,
  type AbortionCounselingInput,
  type AbortionEncounterResponse,
  type AbortionFullView,
  type AbortionProcedureInput,
  type AbortionRecordView,
  type AbortionReview,
  type AbortionReviewInput,
  type AbortionStatus,
  type AmendAbortionRecordRequest,
  type CancelAbortionRecordRequest,
  type CreatePregnancyContactRequest,
  type ListAbortionFollowUpsQuery,
  type ListAbortionFollowUpsResponse,
  type ListPregnancyContactsResponse,
  type PatientAbortionRecordsResponse,
  type SaveAbortionRecordRequest,
  type SaveAbortionSupportRequest,
  type SignAbortionRecordRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { encryptPii, tryDecryptPii } from '../../infrastructure/crypto/pii-encryption';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findScopesForUserPermission } from '../../infrastructure/persistence/permission-lookup.helper';
import { signFileToken } from '../../infrastructure/storage/signed-url';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { CareEpisodeService } from '../care-episode/care-episode.service';
import { EncounterRepository } from '../encounter/encounter.repository';
import { PatientObgynHistoryRepository } from '../patient/patient-obgyn-history.repository';
import { PatientObgynHistoryService } from '../patient/patient-obgyn-history.service';
import { PatientRepository } from '../patient/patient.repository';
import { AbortionRecordRepository, type AbortionRecordData, type AbortionRecordRow } from './abortion-record.repository';

interface Actor {
  tenantId: string;
  branchId: string;
  userId: string;
  meta: RequestMeta;
}
type Tx = Prisma.TransactionClient;
type EncounterRow = { id: string; branchId: string; patientId: string; status: string; specialty: string };
type PatientRow = NonNullable<Awaited<ReturnType<PatientRepository['findById']>>>;
/** `FULL`: xem được thông tin hạn chế của người bệnh; `SUPPORT`: điều dưỡng, chỉ phần tư vấn và theo dõi. */
type Access = 'FULL' | 'SUPPORT' | null;
interface Context {
  encounter: EncounterRow;
  patient: PatientRow;
  minor: boolean;
  today: string;
}

const MINUTE = 60_000;
/** Đường dẫn ảnh giấy cam kết chỉ sống đủ để mở, giao diện hỏi lại mỗi lần bấm Xem. */
const FILE_URL_TTL_SECONDS = 15 * 60;
/** Đồng hồ máy trạm có thể nhanh hơn máy chủ vài phút. */
const CLOCK_SKEW = 5 * MINUTE;
const toDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const toDateString = (value: Date): string => value.toISOString().slice(0, 10);
const dateOf = (instant: string): string => getVietnamDateString(new Date(instant));
const contentOf = (row: { content: Prisma.JsonValue }): AbortionContent => row.content as unknown as AbortionContent;
const addDays = (on: string, days: number): string => toDateString(new Date(toDate(on).getTime() + days * 86_400_000));

function assertPast(instant: string | null, label: string): void {
  if (instant !== null && Date.parse(instant) > Date.now() + CLOCK_SKEW) throw new ObgynInvalidError(`${label} không được sau bây giờ.`);
}
function assertPastDay(day: string | null, today: string, label: string): void {
  if (day !== null && day > today) throw new ObgynInvalidError(`${label} không được sau hôm nay.`);
}
function assertFollowUp(day: string | null, today: string): void {
  if (day !== null && day < today) throw new ObgynInvalidError('Ngày hẹn khám lại không được trước hôm nay.');
}

/**
 * Hồ sơ phá thai an toàn (gói Sản phụ khoa S6, docs/DECISIONS.md #367), theo Quyết định 1359/QĐ-BYT. Theo CHI NHÁNH mở hồ sơ. Toàn bộ là thông tin hạn chế: người không được xem chỉ
 * nhận `visible: false`, điều dưỡng chỉ nhận phần tư vấn và theo dõi. Mọi điều kiện thực hiện (tuổi thai, tư vấn, cam kết, người giám hộ) kiểm lại ở đây, không tin giao diện. Một
 * transaction mỗi request; chữ ký xin trước transaction. Nhật ký không ghi phương pháp, tuổi thai, kết quả.
 */
@Injectable()
export class AbortionRecordService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: AbortionRecordRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly patientRepository: PatientRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly careEpisodeService: CareEpisodeService,
    private readonly obgynHistory: PatientObgynHistoryService,
    private readonly obgynHistoryRepository: PatientObgynHistoryRepository,
    private readonly configService: ConfigService,
    @Inject(SIGNATURE_PORT) private readonly signaturePort: SignaturePort,
  ) {}

  // ---------------------------------------------------------------- đọc

  getForEncounter(actor: Actor, encounterId: string): Promise<AbortionEncounterResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const encounter = await this.encounterRepository.findByIdWithConsultationContext(tx, actor.tenantId, encounterId);
      if (!encounter || (encounter.branchId !== actor.branchId && encounter.status !== 'COMPLETED')) throw new NotFoundException();
      return this.buildResponse(tx, actor, await this.contextOf(tx, actor.tenantId, encounter));
    });
  }

  listForPatient(actor: Actor, patientId: string): Promise<PatientAbortionRecordsResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      if (!(await this.patientRepository.findById(tx, actor.tenantId, patientId))) throw new NotFoundException();
      const rows = await this.repository.listForPatient(tx, actor.tenantId, patientId);
      if (rows.length === 0) return { hasHidden: false, items: [] };
      if (!(await this.obgynHistory.canViewRestricted(tx, actor, patientId, true))) return { hasHidden: true, items: [] };
      return {
        hasHidden: false,
        items: rows.map((r) => {
          const { assessment } = contentOf(r);
          return {
            id: r.id,
            encounterId: r.encounterId,
            status: r.status as AbortionStatus,
            method: r.method as AbortionCareMethod,
            gestationalDays: abortionGestationalDays(assessment, assessment.assessedOn) ?? 0,
            performedOn: r.performedOn && toDateString(r.performedOn),
            followUpOn: r.followUpOn && toDateString(r.followUpOn),
            branchName: r.branch.name,
          };
        }),
      };
    });
  }

  // ---------------------------------------------------------------- bác sĩ ghi

  async save(actor: Actor, encounterId: string, dto: SaveAbortionRecordRequest): Promise<AbortionEncounterResponse> {
    const transfers = (dto.section === 'assessment' && dto.data.method === 'TRANSFER') || (dto.section === 'review' && dto.data.management === 'TRANSFER');
    const signature = transfers ? await this.sign(actor, encounterId) : null;
    return this.write(actor, encounterId, 'update', 'abortion_record.saved', async (tx, ctx, row) => {
      if (dto.section === 'assessment') return this.saveAssessment(tx, actor, ctx, row, dto.version, dto.data, signature);
      if (!row) throw new ConcurrentModificationError();
      const content = contentOf(row);
      let next: AbortionContent;
      let followUpOn = row.followUpOn && toDateString(row.followUpOn);
      switch (dto.section) {
        case 'consent':
          next = { ...content, consent: await this.toConsent(tx, actor.tenantId, ctx, dto.data) };
          if (abortionPerformedAt(content) !== null) this.assertStillAllowed(next, ctx);
          break;
        case 'procedure':
          if (currentAbortionMethod(content) !== 'VACUUM') throw new AbortionRecordConflictError('Hồ sơ không chọn hút chân không.');
          next = { ...content, procedure: await this.toProcedure(tx, actor, dto.data, content) };
          await this.assertMayPerform(tx, actor, ctx, content, dateOf(dto.data.startedAt));
          assertFollowUp(dto.data.followUpOn, ctx.today);
          followUpOn = dto.data.followUpOn ?? followUpOn ?? addDays(dateOf(dto.data.startedAt), ABORTION_FOLLOW_UP_DAYS);
          break;
        case 'medication': {
          if (currentAbortionMethod(content) !== 'MEDICAL') throw new AbortionRecordConflictError('Hồ sơ không chọn dùng thuốc.');
          const doses = [...dto.data.doses].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt));
          for (const dose of doses) assertPast(dose.takenAt, 'Lúc dùng thuốc');
          if (doses.length > 0) {
            const last = content.reviews.at(-1);
            const days = doses.map((d) => dateOf(d.takenAt));
            await this.assertMayPerform(tx, actor, ctx, content, (last && days.find((d) => d >= last.reviewedOn)) ?? days[0]!);
          }
          if (dto.data.followUpOn !== followUpOn) assertFollowUp(dto.data.followUpOn, ctx.today);
          next = { ...content, doses, emergencyPhone: dto.data.emergencyPhone };
          followUpOn = dto.data.followUpOn ?? (doses.length > 0 ? addDays(dateOf(doses[0]!.takenAt), ABORTION_FOLLOW_UP_DAYS) : null);
          break;
        }
        case 'review': {
          const review = await this.toReview(tx, actor, ctx, content, dto.data);
          if (review.outcome === 'COMPLETE') {
            next = { ...content, draftReview: review };
            break;
          }
          if (content.reviews.length >= ABORTION_LIMITS.reviews) throw new ObgynInvalidError('Hồ sơ đã có quá nhiều lần khám lại.');
          if (review.management !== 'TRANSFER') assertFollowUp(dto.data.followUpOn, ctx.today);
          next = { ...content, reviews: [...content.reviews, review], draftReview: null };
          // Hút lại thì lần thủ thuật trước lùi về phần đã làm, không ghi đè.
          if (review.management === 'VACUUM' && content.procedure) {
            next = { ...next, pastProcedures: [...content.pastProcedures, { procedure: content.procedure, observations: content.observations }], procedure: null, observations: [] };
          }
          followUpOn = review.management === 'TRANSFER' ? null : dto.data.followUpOn;
          break;
        }
      }
      await this.persist(tx, actor, ctx, row, dto.version, next, followUpOn, transfers ? { status: 'TRANSFERRED', ...signed(signature!) } : {});
    });
  }

  /** Ký kết quả "Đã hoàn toàn": khoá hồ sơ, đóng thai kỳ, ghi một lần mang thai vào tiền sử, trong cùng transaction. */
  async signOff(actor: Actor, encounterId: string, dto: SignAbortionRecordRequest): Promise<AbortionEncounterResponse> {
    const signature = await this.sign(actor, encounterId);
    return this.write(actor, encounterId, 'update', 'abortion_record.signed', async (tx, ctx, row) => {
      if (!row) throw new ConcurrentModificationError();
      const content = contentOf(row);
      const review = await this.toReview(tx, actor, ctx, content, dto.data);
      const next: AbortionContent = { ...content, reviews: [...content.reviews, review], draftReview: null };
      const performedOn = dateOf(abortionPerformedAt(content)!);
      const careEpisodeId = await this.careEpisodeService.closeByAbortion(tx, actor, ctx.patient.id, row.careEpisodeId, {
        performedOn,
        gestationalDays: abortionGestationalDays(content.assessment, performedOn),
        abortionMethod: abortionHistoryMethod(content),
      });
      await this.persist(tx, actor, ctx, row, dto.version, next, null, { status: 'COMPLETED', careEpisodeId, ...signed(signature) });
    });
  }

  async cancel(actor: Actor, encounterId: string, dto: CancelAbortionRecordRequest): Promise<AbortionEncounterResponse> {
    const signature = await this.sign(actor, encounterId);
    return this.write(actor, encounterId, 'update', 'abortion_record.cancelled', async (tx, ctx, row) => {
      if (!row) throw new ConcurrentModificationError();
      if (row.performedOn !== null) throw new AbortionRecordConflictError('Đã thực hiện nên không dừng hồ sơ được, hãy ghi kết quả.');
      await this.persist(tx, actor, ctx, row, dto.version, contentOf(row), null, { status: 'CANCELLED', cancelReason: dto.reason, ...signed(signature) });
    });
  }

  /** Đính chính một phần sau khi ký. Tuổi thai, phương pháp, ngày thực hiện và kết quả giữ nguyên vì đã đi vào tiền sử. */
  async amend(actor: Actor, encounterId: string, dto: AmendAbortionRecordRequest): Promise<AbortionEncounterResponse> {
    const signature = await this.sign(actor, encounterId);
    return this.write(
      actor,
      encounterId,
      'update',
      'abortion_record.amended',
      async (tx, ctx, row) => {
        if (!row || row.signedAt === null) throw new AbortionRecordConflictError('Hồ sơ chưa ký, sửa trực tiếp được.');
        const content = contentOf(row);
        const next = await this.amendContent(tx, actor, ctx, content, dto);
        const before = abortionPerformedAt(content);
        const after = abortionPerformedAt(next);
        if ((before && dateOf(before)) !== (after && dateOf(after))) throw new ObgynInvalidError('Ngày thực hiện không đính chính được.');
        const { id, tenantId: _t, createdAt: _c, updatedAt: _u, deletedAt: _d, deletedReason: _r, version: _v, createdBy: _cb, updatedBy: _ub, careEpisode: _e, branch: _b, ...rest } = row;
        const data: AbortionRecordData = { ...rest, content: next, ...signed(signature), supersedesId: id, amendmentReason: dto.amendmentReason };
        if (!(await this.repository.amend(tx, actor.tenantId, row, dto.version, actor.userId, data))) throw new ConcurrentModificationError();
      },
      true,
    );
  }

  // ---------------------------------------------------------------- điều dưỡng ghi

  saveSupport(actor: Actor, encounterId: string, dto: SaveAbortionSupportRequest): Promise<AbortionEncounterResponse> {
    return this.write(actor, encounterId, 'support', 'abortion_record.saved', async (tx, ctx, row) => {
      if (!row) throw new ConcurrentModificationError();
      const content = contentOf(row);
      let next: AbortionContent;
      if (dto.section === 'counseling') {
        next = { ...content, counseling: await this.toCounseling(tx, actor, dto.data, content.counseling) };
        if (abortionPerformedAt(content) !== null) this.assertStillAllowed(next, ctx);
      } else {
        const { procedure, observations } = content;
        if (!procedure) throw new AbortionRecordConflictError('Chưa ghi thủ thuật nên chưa có gì để theo dõi.');
        if (observations.length >= ABORTION_LIMITS.observations) throw new ObgynInvalidError('Đã đủ số lần theo dõi.');
        assertPast(dto.data.observedAt, 'Giờ theo dõi');
        if (Date.parse(dto.data.observedAt) < Date.parse(procedure.endedAt)) throw new ObgynInvalidError('Giờ theo dõi phải sau giờ kết thúc thủ thuật.');
        const observation = { ...dto.data, byName: await this.repository.findUserName(tx, actor.tenantId, actor.userId) };
        next = { ...content, observations: [...observations, observation].sort((a, b) => Date.parse(a.observedAt) - Date.parse(b.observedAt)) };
      }
      await this.persist(tx, actor, ctx, row, dto.version, next, row.followUpOn && toDateString(row.followUpOn), {});
    });
  }

  // ---------------------------------------------------------------- danh sách khám lại

  listFollowUps(actor: Actor, query: ListAbortionFollowUpsQuery): Promise<ListAbortionFollowUpsResponse> {
    const today = getVietnamDateString();
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      const rows = await this.repository.listAwaitingReview(tx, actor.tenantId, actor.branchId);
      // Phiên mở khẩn là cho MỘT người bệnh nên không mở danh sách này.
      const visible = rows.length === 0 ? new Set<string>() : await this.obgynHistoryRepository.findStandingRestrictedAccess(tx, actor.tenantId, actor.userId, [...new Set(rows.map((r) => r.patientId))]);
      const all = rows.filter((r) => visible.has(r.patientId));
      const isOverdue = (r: (typeof rows)[number]) => r.followUpOn !== null && toDateString(r.followUpOn) < today;
      const overdue = all.filter(isOverdue);
      const upcoming = all.filter((r) => !isOverdue(r));
      const names = await this.repository.findUserNames(tx, actor.tenantId, all.flatMap((r) => r.contacts.map((c) => c.createdBy)));
      return {
        counts: { overdue: overdue.length, upcoming: upcoming.length, all: all.length },
        items: { overdue, upcoming, all }[query.tab].map((r) => {
          const contact = r.contacts[0];
          return {
            id: r.id,
            encounterId: r.lastEncounterId,
            patientId: r.patientId,
            patientCode: r.patient.patientCode,
            patientName: r.patient.fullName,
            phone: r.patient.phone,
            method: r.method as AbortionCareMethod,
            performedOn: toDateString(r.performedOn!),
            followUpOn: r.followUpOn && toDateString(r.followUpOn),
            lastContact: contact ? { contactedOn: getVietnamDateString(contact.contactedAt), result: contact.result as 'REACHED', callBackOn: contact.callBackOn && toDateString(contact.callBackOn), byName: names.get(contact.createdBy) ?? '' } : null,
          };
        }),
      };
    });
  }

  listContacts(actor: Actor, id: string): Promise<ListPregnancyContactsResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      await this.requireFollowUp(tx, actor, id);
      return this.contacts(tx, actor.tenantId, id);
    });
  }

  addContact(actor: Actor, id: string, dto: CreatePregnancyContactRequest): Promise<ListPregnancyContactsResponse> {
    if (dto.callBackOn !== null && dto.callBackOn < getVietnamDateString()) throw new ObgynInvalidError('Ngày gọi lại không được trước hôm nay.');
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      await this.requireFollowUp(tx, actor, id);
      await this.repository.addContact(tx, actor.tenantId, id, actor.userId, dto);
      await this.audit(tx, actor, 'abortion_record.contacted', id, { result: dto.result, callBackOn: dto.callBackOn });
      return this.contacts(tx, actor.tenantId, id);
    });
  }

  /** Hồ sơ đã kết thúc, của chi nhánh hoặc công ty khác, hoặc người gọi không được xem đều là 404. */
  private async requireFollowUp(tx: Tx, actor: Actor, id: string): Promise<void> {
    const row = await this.repository.findOpenInBranch(tx, actor.tenantId, actor.branchId, id);
    if (!row || !(await this.obgynHistoryRepository.hasStandingRestrictedAccess(tx, actor.tenantId, actor.userId, row.patientId))) throw new NotFoundException();
  }

  private async contacts(tx: Tx, tenantId: string, id: string): Promise<ListPregnancyContactsResponse> {
    const rows = await this.repository.listContacts(tx, tenantId, id);
    const names = await this.repository.findUserNames(tx, tenantId, rows.map((r) => r.createdBy));
    return { items: rows.map((r) => ({ id: r.id, contactedAt: r.contactedAt.toISOString(), result: r.result as 'REACHED', callBackOn: r.callBackOn && toDateString(r.callBackOn), note: r.note, byName: names.get(r.createdBy) ?? '' })) };
  }

  // ---------------------------------------------------------------- khung ghi chung

  /**
   * Khung của mọi thao tác ghi: lượt khám của CHI NHÁNH đang làm việc, người ghi xem được hồ sơ, hồ sơ còn mở (trừ đính chính). Người không được xem nhận 404. Lượt khám đã hoàn tất vẫn
   * ghi tiếp được khi hồ sơ chưa ký, vì người bệnh báo lần dùng thuốc ở nhà qua điện thoại.
   */
  private async write(
    actor: Actor,
    encounterId: string,
    need: 'update' | 'support',
    action: string,
    apply: (tx: Tx, ctx: Context, row: AbortionRecordRow | null) => Promise<void>,
    signedOnly = false,
  ): Promise<AbortionEncounterResponse> {
    const { tenantId } = actor;
    try {
      return await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        const encounter = await this.encounterRepository.findById(tx, tenantId, actor.branchId, encounterId);
        if (!encounter) throw new NotFoundException();
        const ctx = await this.contextOf(tx, tenantId, encounter);
        const access = await this.accessOf(tx, actor, ctx.patient.id, true);
        if (access === null || (need === 'update' && access !== 'FULL')) throw new NotFoundException();
        if (ctx.patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
        const row = await this.findRow(tx, tenantId, ctx);
        if (row && row.branchId !== actor.branchId) throw new AbortionRecordConflictError('Hồ sơ thuộc chi nhánh khác nên chỉ xem được.');
        if (row && !signedOnly && row.status !== 'OPEN') throw new AbortionRecordConflictError('Hồ sơ đã ký, chỉ đính chính được.');
        await apply(tx, ctx, row);
        const saved = await this.findRow(tx, tenantId, ctx);
        await this.audit(tx, actor, action, saved?.id ?? row!.id, { encounterId });
        return this.buildResponse(tx, actor, ctx);
      });
    } catch (err) {
      // Hai người cùng mở hồ sơ: chỉ mục duy nhất chặn người sau.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConcurrentModificationError();
      throw err;
    }
  }

  private async persist(tx: Tx, actor: Actor, ctx: Context, row: AbortionRecordRow, version: number, content: AbortionContent, followUpOn: string | null, extra: Partial<AbortionRecordData>): Promise<void> {
    const performedAt = abortionPerformedAt(content);
    const count = await this.repository.updateOpen(tx, actor.tenantId, row.id, version, actor.userId, {
      content,
      method: currentAbortionMethod(content),
      performedOn: performedAt === null ? null : toDate(dateOf(performedAt)),
      followUpOn: followUpOn === null ? null : toDate(followUpOn),
      careEpisodeId: row.careEpisodeId ?? (await this.openEpisodeId(tx, actor.tenantId, ctx.patient.id)),
      ...(ctx.encounter.status === 'IN_CONSULTATION' ? { lastEncounterId: ctx.encounter.id } : {}),
      ...extra,
    });
    if (count === 0) throw new ConcurrentModificationError();
  }

  private async openEpisodeId(tx: Tx, tenantId: string, patientId: string): Promise<string | null> {
    return (await this.careEpisodeRepository.findOpen(tx, tenantId, patientId, 'PREGNANCY'))?.id ?? null;
  }

  // ---------------------------------------------------------------- từng phần

  private async saveAssessment(
    tx: Tx,
    actor: Actor,
    ctx: Context,
    row: AbortionRecordRow | null,
    version: number | undefined,
    data: Extract<SaveAbortionRecordRequest, { section: 'assessment' }>['data'],
    signature: SignatureResult | null,
  ): Promise<void> {
    if ((row === null) !== (version === undefined)) throw new ConcurrentModificationError();
    assertPastDay(data.lmpOn, ctx.today, 'Kinh cuối');
    assertPastDay(data.ultrasoundOn, ctx.today, 'Ngày siêu âm');
    const days = abortionGestationalDays(data, ctx.today);
    if (days === null || days < 0 || days > 330) throw new ObgynInvalidError('Tuổi thai tính ra không hợp lệ. Kiểm lại ngày vừa nhập.');
    if (data.method !== 'TRANSFER' && days > ABORTION_MAX_DAYS) throw new AbortionNotAllowedError(['Tuổi thai quá giới hạn 12 tuần 0 ngày của phòng khám, chỉ chuyển tuyến được.']);
    const assessment = { ...data, assessedOn: ctx.today };
    const closing = signature ? { status: 'TRANSFERRED', ...signed(signature) } : {};
    if (row) {
      if (row.performedOn !== null) throw new AbortionRecordConflictError('Đã thực hiện nên không đổi tuổi thai và phương pháp.');
      await this.persist(tx, actor, ctx, row, version!, { ...contentOf(row), assessment }, null, closing);
      return;
    }
    await this.assertCanStart(tx, actor, ctx);
    const content: AbortionContent = { assessment, counseling: null, consent: null, procedure: null, observations: [], pastProcedures: [], doses: [], emergencyPhone: '', reviews: [], draftReview: null };
    await this.repository.create(tx, actor.tenantId, actor.userId, {
      branchId: actor.branchId,
      patientId: ctx.patient.id,
      encounterId: ctx.encounter.id,
      lastEncounterId: ctx.encounter.id,
      careEpisodeId: await this.openEpisodeId(tx, actor.tenantId, ctx.patient.id),
      status: 'OPEN',
      method: data.method,
      content,
      performedOn: null,
      followUpOn: null,
      cancelReason: null,
      signedAt: null,
      signedBy: null,
      supersedesId: null,
      amendmentReason: null,
      ...closing,
    });
  }

  private async assertCanStart(tx: Tx, actor: Actor, ctx: Context): Promise<void> {
    if (!this.isApplicable(ctx)) throw new AbortionRecordConflictError('Hồ sơ này chỉ có ở lượt khám Sản phụ khoa của người bệnh nữ.');
    if (ctx.encounter.status !== 'IN_CONSULTATION') throw new AbortionRecordConflictError('Lượt khám chưa bắt đầu hoặc đã hoàn tất.');
    if (!(await this.repository.isBranchEnabled(tx, actor.tenantId, actor.branchId))) throw new AbortionRecordConflictError('Chi nhánh chưa bật chức năng này.');
    if (await this.repository.findOpenForPatient(tx, actor.tenantId, ctx.patient.id)) throw new AbortionRecordConflictError('Người bệnh đang có hồ sơ mở ở chi nhánh khác.');
  }

  /** Điều kiện trước khi ghi thủ thuật hoặc lần dùng thuốc. Chi nhánh vừa tắt chức năng thì chỉ hồ sơ đã thực hiện được làm nốt. */
  private async assertMayPerform(tx: Tx, actor: Actor, ctx: Context, content: AbortionContent, on: string): Promise<void> {
    if (abortionPerformedAt(content) === null && !(await this.repository.isBranchEnabled(tx, actor.tenantId, actor.branchId))) throw new AbortionRecordConflictError('Chi nhánh chưa bật chức năng này.');
    if (on < content.assessment.assessedOn && abortionPerformedAt(content) === null && (abortionGestationalDays(content.assessment, on) ?? -1) < 0) throw new ObgynInvalidError('Ngày thực hiện không hợp lệ.');
    const blockers = abortionBlockers(content, { minor: ctx.minor, on });
    if (blockers.length > 0) throw new AbortionNotAllowedError(blockers);
  }

  /** Đã thực hiện thì phần tư vấn, cam kết sửa được nhưng không được thành thiếu. */
  private assertStillAllowed(next: AbortionContent, ctx: Context): void {
    const { consent, counseling } = next;
    if (!isCounselingDone(counseling) || !consent?.patientSigned || (ctx.minor && !abortionStepDone(next, true).CONSENT)) throw new AbortionRecordConflictError('Đã thực hiện nên không bỏ bớt phần tư vấn, cam kết.');
  }

  private async toCounseling(tx: Tx, actor: Actor, data: AbortionCounselingInput, old: AbortionCounseling | null): Promise<AbortionCounseling> {
    if (old && old.counselorId === data.counselorId) return { ...data, counselorName: old.counselorName, counseledAt: old.counseledAt };
    const counselor = (await this.repository.listStaff(tx, actor.tenantId, actor.branchId, actor.userId)).find((s) => s.id === data.counselorId);
    if (!counselor) throw new ObgynInvalidError('Người tư vấn không còn trong danh sách.');
    return { ...data, counselorName: counselor.name, counseledAt: new Date().toISOString() };
  }

  /** Người bệnh từ đủ 18 tuổi thì bỏ phần người giám hộ. Số căn cước mã hoá trước khi lưu. */
  private async toConsent(tx: Tx, tenantId: string, ctx: Context, data: AbortionConsentInput): Promise<AbortionConsentInput> {
    assertPast(data.patientSignedAt, 'Lúc người bệnh ký');
    assertPast(data.guardianSignedAt, 'Lúc người giám hộ ký');
    const documents = await this.repository.findConsentDocuments(tx, tenantId, ctx.patient.id, data.documentIds);
    if (documents.length !== data.documentIds.length) throw new ObgynInvalidError('Ảnh giấy cam kết không còn, hãy tải lại ảnh.');
    if (!ctx.minor) return { ...data, guardian: null, guardianSigned: false, guardianSignedAt: null };
    const guardian = data.guardian && { ...data.guardian, idNumber: data.guardian.idNumber && encryptPii(data.guardian.idNumber, this.encryptionKey()).toString('base64') };
    return { ...data, guardian };
  }

  private async toProcedure(tx: Tx, actor: Actor, data: AbortionProcedureInput, content: AbortionContent): Promise<AbortionContent['procedure']> {
    const { followUpOn: _followUpOn, ...input } = data;
    assertPast(data.startedAt, 'Giờ bắt đầu');
    assertPast(data.endedAt, 'Giờ kết thúc');
    assertPast(data.dischargedAt, 'Giờ cho về');
    if (data.dischargedAt !== null) {
      if (Date.parse(data.dischargedAt) - Date.parse(data.endedAt) < ABORTION_OBSERVE_MINUTES * MINUTE) throw new ObgynInvalidError(`Theo dõi ít nhất ${ABORTION_OBSERVE_MINUTES} phút sau thủ thuật rồi mới cho về.`);
      if (content.observations.length === 0) throw new ObgynInvalidError('Ghi ít nhất một lần theo dõi trước khi cho về.');
    }
    if (content.procedure?.doctorId === data.doctorId) return { ...input, doctorName: content.procedure.doctorName };
    const doctor = (await this.repository.listStaff(tx, actor.tenantId, actor.branchId, actor.userId)).find((s) => s.id === data.doctorId && s.doctor);
    if (!doctor) throw new ObgynInvalidError('Bác sĩ thực hiện không còn trong danh sách.');
    return { ...input, doctorName: doctor.name };
  }

  private async toReview(tx: Tx, actor: Actor, ctx: Context, content: AbortionContent, data: AbortionReviewInput): Promise<AbortionReview> {
    const performedAt = abortionPerformedAt(content);
    if (performedAt === null || !abortionStepDone(content, ctx.minor).PERFORM) throw new AbortionRecordConflictError('Chưa ghi phần thực hiện nên chưa ghi được kết quả.');
    assertPastDay(data.expelledOn, ctx.today, 'Ngày sẩy thai');
    if (data.expelledOn !== null && data.expelledOn < dateOf(performedAt)) throw new ObgynInvalidError('Ngày sẩy thai không được trước ngày thực hiện.');
    if (data.outcome === 'COMPLETE' && data.expelledOn === null && abortionHistoryMethod(content) === 'MEDICAL') throw new ObgynInvalidError('Nhập ngày sẩy thai.');
    const { followUpOn: _followUpOn, ...input } = data;
    return { ...input, reviewedOn: ctx.today, byName: await this.repository.findUserName(tx, actor.tenantId, actor.userId) };
  }

  private async amendContent(tx: Tx, actor: Actor, ctx: Context, content: AbortionContent, dto: AmendAbortionRecordRequest): Promise<AbortionContent> {
    switch (dto.section) {
      case 'counseling': {
        const next = { ...content, counseling: await this.toCounseling(tx, actor, dto.data, content.counseling) };
        if (abortionPerformedAt(content) !== null) this.assertStillAllowed(next, ctx);
        return next;
      }
      case 'consent': {
        // Người bệnh có thể đã đủ 18 tuổi từ lúc ký: phần người giám hộ đã lưu vẫn phải giữ.
        const minor = ctx.minor || (content.consent?.guardian ?? null) !== null;
        const next = { ...content, consent: await this.toConsent(tx, actor.tenantId, { ...ctx, minor }, dto.data) };
        if (abortionPerformedAt(content) !== null) this.assertStillAllowed(next, { ...ctx, minor });
        return next;
      }
      case 'procedure':
        if (!content.procedure) throw new AbortionRecordConflictError('Hồ sơ không có phần thủ thuật.');
        return { ...content, procedure: await this.toProcedure(tx, actor, dto.data, content) };
      case 'medication':
        if (content.doses.length === 0 || dto.data.doses.length === 0) throw new AbortionRecordConflictError('Hồ sơ phải còn ít nhất một lần dùng thuốc.');
        for (const dose of dto.data.doses) assertPast(dose.takenAt, 'Lúc dùng thuốc');
        return { ...content, doses: [...dto.data.doses].sort((a, b) => Date.parse(a.takenAt) - Date.parse(b.takenAt)), emergencyPhone: dto.data.emergencyPhone };
      case 'review': {
        const last = content.reviews.at(-1);
        if (!last) throw new AbortionRecordConflictError('Hồ sơ không có phần kết quả.');
        if (last.outcome !== dto.data.outcome || last.management !== dto.data.management) throw new ObgynInvalidError('Kết quả và xử trí không đính chính được.');
        const review = await this.toReview(tx, actor, ctx, content, dto.data);
        return { ...content, reviews: [...content.reviews.slice(0, -1), { ...review, reviewedOn: last.reviewedOn }] };
      }
    }
  }

  // ---------------------------------------------------------------- quyền xem, dựng phản hồi

  private async contextOf(tx: Tx, tenantId: string, encounter: EncounterRow): Promise<Context> {
    const patient = await this.patientRepository.findById(tx, tenantId, encounter.patientId);
    if (!patient) throw new NotFoundException();
    return { encounter, patient, minor: calculateAgeYears(toDateString(patient.dob)) < ABORTION_ADULT_AGE, today: getVietnamDateString() };
  }

  private isApplicable = (ctx: Context): boolean => specialtyCapabilities([ctx.encounter.specialty as Parameters<typeof specialtyCapabilities>[0][number]]).obgynRecords && ctx.patient.gender === 'female';

  private async can(tx: Tx, actor: Actor, action: 'update' | 'support'): Promise<boolean> {
    return maxDataScope(await findScopesForUserPermission(tx, actor.tenantId, actor.userId, 'abortion_record', action)) !== 'none';
  }

  /** Bác sĩ chưa từng khám người bệnh cũng có quyền ghi theo dõi, nhưng KHÔNG được đi đường của điều dưỡng: phải mở khẩn như mọi thông tin hạn chế. */
  private async accessOf(tx: Tx, actor: Actor, patientId: string, used: boolean): Promise<Access> {
    if (await this.obgynHistory.canViewRestricted(tx, actor, patientId, used)) return 'FULL';
    return (await this.can(tx, actor, 'support')) && !(await this.can(tx, actor, 'update')) ? 'SUPPORT' : null;
  }

  private async findRow(tx: Tx, tenantId: string, ctx: Context): Promise<AbortionRecordRow | null> {
    const own = await this.repository.findForEncounter(tx, tenantId, ctx.encounter.id);
    if (own) return own;
    const visiting = ctx.encounter.status === 'CHECKED_IN' || ctx.encounter.status === 'IN_CONSULTATION';
    const open = visiting ? await this.repository.findOpenForPatient(tx, tenantId, ctx.patient.id) : null;
    return open?.branchId === ctx.encounter.branchId ? open : null;
  }

  private async buildResponse(tx: Tx, actor: Actor, ctx: Context): Promise<AbortionEncounterResponse> {
    const { tenantId } = actor;
    const hidden: AbortionEncounterResponse = { visible: false, canEdit: false, canSupport: false, canStart: false, minor: false, record: null, suggestion: null, staff: [], para: null };
    const row = await this.findRow(tx, tenantId, ctx);
    const inBranch = ctx.encounter.branchId === actor.branchId;
    const mayStart = !row && inBranch && this.isApplicable(ctx) && ctx.encounter.status === 'IN_CONSULTATION' && (await this.can(tx, actor, 'update')) && (await this.repository.isBranchEnabled(tx, tenantId, actor.branchId));
    if (!row && !mayStart) return hidden;
    const access = await this.accessOf(tx, actor, ctx.patient.id, row !== null);
    if (access === null) return hidden;
    if (access === 'SUPPORT' && (!row || row.status !== 'OPEN' || row.branchId !== actor.branchId)) return hidden;

    const ownBranch = inBranch && (row === null || row.branchId === actor.branchId);
    const canEdit = ownBranch && access === 'FULL' && (await this.can(tx, actor, 'update'));
    const canSupport = ownBranch && (await this.can(tx, actor, 'support'));
    return {
      visible: true,
      canEdit,
      canSupport,
      canStart: mayStart && canEdit,
      minor: ctx.minor,
      record: row && (await this.toView(tx, tenantId, ctx, row, access)),
      suggestion: mayStart && canEdit ? await this.suggest(tx, tenantId, ctx.patient.id) : null,
      staff: canEdit || canSupport ? await this.repository.listStaff(tx, tenantId, actor.branchId, actor.userId) : [],
      para: row?.status === 'OPEN' && access === 'FULL' ? await this.obgynHistory.paraAfterAbortion(tx, tenantId, ctx.patient.id) : null,
    };
  }

  private async toView(tx: Tx, tenantId: string, ctx: Context, row: AbortionRecordRow, access: 'FULL' | 'SUPPORT'): Promise<AbortionRecordView> {
    const content = contentOf(row);
    const base = {
      id: row.id,
      encounterId: row.encounterId,
      status: row.status as AbortionStatus,
      version: row.version,
      signedAt: row.signedAt?.toISOString() ?? null,
      steps: abortionStepDone(content, ctx.minor),
      counseling: content.counseling,
      observations: content.observations,
      procedureEndedAt: content.procedure?.endedAt ?? null,
    };
    // Điều dưỡng chỉ cần biết đã tư vấn tới đâu, theo dõi tới đâu.
    if (access === 'SUPPORT') return { access, ...base };
    const guardian = content.consent?.guardian;
    const documents = await this.repository.findConsentDocuments(tx, tenantId, row.patientId, content.consent?.documentIds ?? []);
    const exp = Math.floor(Date.now() / 1000) + FILE_URL_TTL_SECONDS;
    const full: AbortionFullView = {
      access,
      ...base,
      method: row.method as AbortionCareMethod,
      content: guardian
        ? { ...content, consent: { ...content.consent!, guardian: { ...guardian, idNumber: guardian.idNumber && (tryDecryptPii(Buffer.from(guardian.idNumber, 'base64'), this.encryptionKey()) ?? '') } } }
        : content,
      gestationalDays: abortionGestationalDays(content.assessment, content.assessment.assessedOn) ?? 0,
      followUpOn: row.followUpOn && toDateString(row.followUpOn),
      performedOn: row.performedOn && toDateString(row.performedOn),
      blockers: row.status === 'OPEN' ? abortionBlockers(content, { minor: ctx.minor, on: ctx.today }) : [],
      episodeTitle: row.careEpisode?.title ?? null,
      documents: documents.map((d) => ({ id: d.id, name: d.displayName, uploadedAt: d.uploadedAt.toISOString(), url: `/api/v1/files/${signFileToken({ tenantId, key: d.storageKey, exp }, this.encryptionKey())}` })),
      signedByName: row.signedBy && (await this.repository.findUserName(tx, tenantId, row.signedBy)),
      amendmentReason: row.amendmentReason,
      cancelReason: row.cancelReason,
    };
    return full;
  }

  /** Điền sẵn từ cách tính ngày dự sinh của hồ sơ thai kỳ đang mở; chưa có thì kinh cuối ở tiền sử. */
  private async suggest(tx: Tx, tenantId: string, patientId: string): Promise<NonNullable<AbortionEncounterResponse['suggestion']>> {
    const id = await this.openEpisodeId(tx, tenantId, patientId);
    const datings = id ? ((await this.careEpisodeRepository.findForPatient(tx, tenantId, patientId, id))?.datings ?? []) : [];
    const lmp = datings.find((d) => d.method === 'LMP')?.referenceOn ?? (await this.obgynHistoryRepository.findByPatient(tx, tenantId, patientId))?.lastPeriodOn ?? null;
    const scan = datings.find((d) => d.method === 'ULTRASOUND');
    return { lmpOn: lmp && toDateString(lmp), ultrasoundOn: scan?.referenceOn ? toDateString(scan.referenceOn) : null, ultrasoundDays: scan?.referenceOn ? scan.referenceDays : null };
  }

  // ---------------------------------------------------------------- phụ

  private readonly encryptionKey = (): string => this.configService.getOrThrow<string>('ENCRYPTION_KEY');

  private sign(actor: Actor, encounterId: string): Promise<SignatureResult> {
    return this.signaturePort.sign(actor.tenantId, actor.userId, { entityType: 'abortion_record', entityId: encounterId });
  }

  private async audit(tx: Tx, actor: Actor, action: string, id: string, detail: Prisma.InputJsonObject): Promise<void> {
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType: 'abortion_record', entityId: id, afterJson: detail, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
  }
}

const signed = (s: SignatureResult): Pick<AbortionRecordData, 'signedAt' | 'signedBy'> => ({ signedAt: s.signedAt, signedBy: s.signedBy });
