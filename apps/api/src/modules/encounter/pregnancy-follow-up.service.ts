import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  ObgynInvalidError,
  PARACLINICAL_RESULTS_READER_PORT,
  comparePregnancyFollowUps,
  getVietnamDateString,
  inPregnancyTab,
  matchMilestoneResults,
  pregnancyTasks,
  stripVietnameseDiacritics,
  vietnamDayStartUtc,
  type MilestoneMark,
  type ParaclinicalResultsReaderPort,
} from '@nexamed/core';
import {
  PREGNANCY_FOLLOW_UP_TABS,
  gestationalDaysOn,
  toPregnancyTag,
  type CreatePregnancyContactRequest,
  type ListPregnancyContactsResponse,
  type ListPregnancyFollowUpsQuery,
  type ListPregnancyFollowUpsResponse,
  type PregnancyFollowUpItem,
} from '@nexamed/shared';
import { requireBranchId } from '../../common/branch-context';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { AntenatalScheduleRepository } from './antenatal-schedule.repository';
import { activeMilestones, pregnancyStart, serviceIdsOf } from './antenatal-schedule.service';
import { PregnancyFollowUpRepository, type PregnancyFollowUpRow } from './pregnancy-follow-up.repository';

interface Viewer {
  tenantId: string;
  userId: string;
  branchId: string | null;
}

function groupBy<T>(items: readonly T[], keyOf: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) groups.set(keyOf(item), [...(groups.get(keyOf(item)) ?? []), item]);
  return groups;
}

const toDate = (day: string | null): Date | null => (day === null ? null : new Date(day));

/** Trang "Theo dõi thai kỳ" (docs/DECISIONS.md #362): xếp việc cần gọi từ hẹn khám và mốc sàng lọc, kèm nhật ký cuộc gọi. Lễ tân dùng được nên không trả lý do nguy cơ, ghi chú hồ sơ, kết quả. */
@Injectable()
export class PregnancyFollowUpService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: PregnancyFollowUpRepository,
    private readonly scheduleRepository: AntenatalScheduleRepository,
    @Inject(PARACLINICAL_RESULTS_READER_PORT) private readonly results: ParaclinicalResultsReaderPort,
  ) {}

  async list(viewer: Viewer, query: ListPregnancyFollowUpsQuery): Promise<ListPregnancyFollowUpsResponse> {
    const today = getVietnamDateString();
    const needle = stripVietnameseDiacritics(query.q ?? '').toLowerCase().trim();
    const phone = needle.replace(/\s+/g, '');
    const matches = (r: PregnancyFollowUpRow) =>
      needle === '' || (r.searchKey ?? '').includes(needle) || r.patientCode.toLowerCase().includes(needle) || (phone !== '' && r.phone.startsWith(phone));
    const all = (await this.buildItems(viewer, today, matches)).sort((a, b) => comparePregnancyFollowUps(a, b, today));
    const count = (tab: (typeof PREGNANCY_FOLLOW_UP_TABS)[number]) => all.filter((i) => inPregnancyTab(tab, i.tasks)).length;
    const inTab = all.filter((i) => inPregnancyTab(query.tab, i.tasks));
    const end = query.offset + query.limit;
    return {
      items: inTab.slice(query.offset, end),
      counts: { call: count('call'), missed: count('missed'), milestone: count('milestone'), due: count('due'), all: all.length },
      nextOffset: end < inTab.length ? end : null,
    };
  }

  private async buildItems(viewer: Viewer, today: string, matches: (r: PregnancyFollowUpRow) => boolean): Promise<PregnancyFollowUpItem[]> {
    const { tenantId } = viewer;
    const branchId = requireBranchId(viewer);
    const { rows, milestones, marks } = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rows = (await this.repository.listOpen(tx, tenantId, branchId, today)).filter(matches);
      const { schedule } = await this.scheduleRepository.find(tx, tenantId);
      return { rows, milestones: activeMilestones(schedule), marks: await this.scheduleRepository.listMarks(tx, tenantId, rows.map((r) => r.id)) };
    });
    if (rows.length === 0) return [];
    const starts = new Map(rows.map((r) => [r.id, pregnancyStart({ dueDate: toDate(r.dueDate), openedOn: new Date(r.openedOn) })]));
    const signed = await this.results.listSignedByServices(tenantId, {
      patientIds: rows.map((r) => r.patientId),
      technicalServiceIds: serviceIdsOf(milestones),
      since: vietnamDayStartUtc([...starts.values()].sort()[0]!),
    });
    const resultsOf = groupBy(signed.map((r) => ({ patientId: r.patientId, technicalServiceId: r.technicalServiceId, signedOn: getVietnamDateString(r.signedAt) })), (r) => r.patientId);
    const marksOf = groupBy(marks, (m) => m.careEpisodeId);

    return rows.map((r) => {
      const own = (resultsOf.get(r.patientId) ?? []).filter((x) => x.signedOn >= starts.get(r.id)!);
      const upcoming = [r.appointmentOn, r.plannedOn].filter((d): d is string => d !== null && d >= today).sort();
      const nextVisitOn = upcoming[0] ?? null;
      const tasks = pregnancyTasks({
        dueDate: r.dueDate,
        days: r.dueDate === null ? null : gestationalDaysOn(r.dueDate, today),
        today,
        nextVisitOn,
        missedOn: r.plannedOn !== null && r.plannedOn < today ? r.plannedOn : null,
        milestones,
        done: new Set(matchMilestoneResults(milestones, own, r.dueDate).keys()),
        marks: new Map((marksOf.get(r.id) ?? []).map((m) => [m.milestoneKey, m as MilestoneMark])),
      });
      return {
        careEpisodeId: r.id,
        patientId: r.patientId,
        patientCode: r.patientCode,
        patientName: r.patientName,
        phone: r.phone,
        tag: toPregnancyTag(r, today),
        tasks,
        nextVisitOn,
        lastContact: r.contactedAt && r.contactResult ? { contactedOn: getVietnamDateString(r.contactedAt), result: r.contactResult, callBackOn: r.callBackOn, byName: r.contactBy ?? '' } : null,
      };
    });
  }

  listContacts(viewer: Viewer, careEpisodeId: string): Promise<ListPregnancyContactsResponse> {
    return this.unitOfWork.runInTenantScope(viewer.tenantId, async (tx) => {
      await this.requireInBranch(tx, viewer, careEpisodeId);
      return this.contacts(tx, viewer.tenantId, careEpisodeId);
    });
  }

  addContact(actor: Viewer & { meta: RequestMeta }, careEpisodeId: string, dto: CreatePregnancyContactRequest): Promise<ListPregnancyContactsResponse> {
    if (dto.callBackOn !== null && dto.callBackOn < getVietnamDateString()) throw new ObgynInvalidError('Ngày gọi lại không được trước hôm nay.');
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      await this.requireInBranch(tx, actor, careEpisodeId);
      await this.repository.addContact(tx, actor.tenantId, careEpisodeId, actor.userId, dto);
      await writeAuditLog(tx, actor.tenantId, {
        actorId: actor.userId,
        action: 'care_episode.contacted',
        entityType: 'care_episode',
        entityId: careEpisodeId,
        afterJson: { result: dto.result, callBackOn: dto.callBackOn },
        ip: actor.meta.ip,
        userAgent: actor.meta.userAgent,
      });
      return this.contacts(tx, actor.tenantId, careEpisodeId);
    });
  }

  /** Hồ sơ đã đóng, của công ty khác hoặc đang do chi nhánh khác theo dõi đều là 404. */
  private async requireInBranch(tx: Prisma.TransactionClient, viewer: Viewer, careEpisodeId: string): Promise<void> {
    const rows = await this.repository.listOpen(tx, viewer.tenantId, requireBranchId(viewer), getVietnamDateString(), careEpisodeId);
    if (rows.length === 0) throw new NotFoundException();
  }

  private async contacts(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string): Promise<ListPregnancyContactsResponse> {
    const rows = await this.repository.listContacts(tx, tenantId, careEpisodeId);
    return { items: rows.map((r) => ({ ...r, contactedAt: r.contactedAt.toISOString() })) };
  }
}
