import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { addDaysToDateString, comparePostpartumTasks, daysAfterBirth, getVietnamDateString, postpartumMilestoneAt, postpartumTask, stripVietnameseDiacritics } from '@nexamed/core';
import {
  POSTPARTUM_MAX_DAYS,
  type AntenatalSchedule,
  type CreatePostpartumContactRequest,
  type ListPostpartumContactsResponse,
  type ListPostpartumFollowUpsQuery,
  type ListPostpartumFollowUpsResponse,
  type PostpartumFollowUpItem,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { AntenatalScheduleRepository } from './antenatal-schedule.repository';
import { PostpartumFollowUpRepository, type PostpartumFollowUpRow } from './postpartum-follow-up.repository';

interface Viewer {
  tenantId: string;
  userId: string;
  branchId: string;
}

/** Tab "Sau sinh" (docs/DECISIONS.md #370): ai đã sinh mà chưa khám lại. Người không xem được phiếu khám thai (lễ tân) chỉ nhận ngày cần hẹn, không có ngày sinh, cách sinh, tên mốc. */
@Injectable()
export class PostpartumFollowUpService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: PostpartumFollowUpRepository,
    private readonly scheduleRepository: AntenatalScheduleRepository,
  ) {}

  list(viewer: Viewer, query: ListPostpartumFollowUpsQuery): Promise<ListPostpartumFollowUpsResponse> {
    const needle = stripVietnameseDiacritics(query.q ?? '').toLowerCase().trim();
    const phone = needle.replace(/\s+/g, '');
    const matches = (r: PostpartumFollowUpRow) => needle === '' || (r.searchKey ?? '').includes(needle) || r.patientCode.toLowerCase().includes(needle) || (phone !== '' && r.phone.startsWith(phone));
    return this.unitOfWork.runInTenantScope(viewer.tenantId, async (tx) => {
      const clinical = 'antenatal_exam.read' in (await findAllPermissionsForUser(tx, viewer.tenantId, viewer.userId));
      const items = (await this.load(tx, viewer)).filter((x) => matches(x.row)).sort((a, b) => comparePostpartumTasks(a.item, b.item) || a.row.id.localeCompare(b.row.id));
      const end = query.offset + query.limit;
      return { items: items.slice(query.offset, end).map(({ item }) => (clinical ? item : { ...item, clinical: null })), total: items.length, clinical, nextOffset: end < items.length ? end : null };
    });
  }

  listContacts(viewer: Viewer, careEpisodeId: string): Promise<ListPostpartumContactsResponse> {
    return this.unitOfWork.runInTenantScope(viewer.tenantId, async (tx) => {
      await this.requireListed(tx, viewer, careEpisodeId);
      return this.contacts(tx, viewer.tenantId, careEpisodeId);
    });
  }

  addContact(actor: Viewer & { meta: RequestMeta }, careEpisodeId: string, dto: CreatePostpartumContactRequest): Promise<ListPostpartumContactsResponse> {
    return this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
      await this.requireListed(tx, actor, careEpisodeId);
      await this.repository.addContact(tx, actor.tenantId, careEpisodeId, actor.userId, dto);
      await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action: 'care_episode.contacted', entityType: 'care_episode', entityId: careEpisodeId, afterJson: { result: dto.result }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
      return this.contacts(tx, actor.tenantId, careEpisodeId);
    });
  }

  private async load(tx: Prisma.TransactionClient, viewer: Viewer, careEpisodeId?: string): Promise<{ row: PostpartumFollowUpRow; item: PostpartumFollowUpItem }[]> {
    const today = getVietnamDateString();
    const { postpartum } = (await this.scheduleRepository.find(tx, viewer.tenantId)).schedule;
    const rows = await this.repository.list(tx, viewer.tenantId, viewer.branchId, today, addDaysToDateString(today, -POSTPARTUM_MAX_DAYS)!, careEpisodeId);
    return rows.flatMap((row) => {
      const item = row.stopped ? null : toItem(row, today, postpartum);
      return item ? [{ row, item }] : [];
    });
  }

  /** Không còn trong danh sách của chi nhánh này (đã khám xong, chi nhánh hoặc công ty khác) đều là 404. */
  private async requireListed(tx: Prisma.TransactionClient, viewer: Viewer, careEpisodeId: string): Promise<void> {
    if ((await this.load(tx, viewer, careEpisodeId)).length === 0) throw new NotFoundException();
  }

  private async contacts(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string): Promise<ListPostpartumContactsResponse> {
    return { items: (await this.repository.listContacts(tx, tenantId, careEpisodeId)).map((r) => ({ ...r, contactedAt: r.contactedAt.toISOString() })) };
  }
}

function toItem(r: PostpartumFollowUpRow, today: string, milestones: AntenatalSchedule['postpartum']): PostpartumFollowUpItem | null {
  const dayOf = (on: string) => daysAfterBirth({ outcome: 'TERM', closedOn: r.deliveredOn }, on) ?? 0;
  const task = postpartumTask({ deliveredOn: r.deliveredOn, today, milestones, handledDays: [...r.visitDays, ...r.elsewhereDays].map(dayOf) });
  if (!task) return null;
  const lastVisitDay = Math.max(0, ...r.visitDays.map(dayOf));
  return {
    careEpisodeId: r.id,
    patientId: r.patientId,
    patientCode: r.patientCode,
    patientName: r.patientName,
    phone: r.phone,
    dueOn: task.dueOn,
    status: task.status,
    overdueDays: task.overdueDays,
    nextVisitOn: r.nextVisitOn,
    lastContact: r.contactedAt && r.contactResult ? { contactedOn: getVietnamDateString(r.contactedAt), result: r.contactResult, byName: r.contactBy ?? '' } : null,
    clinical: { deliveredOn: r.deliveredOn, cesarean: r.deliveryMethod === 'CESAREAN', days: dayOf(today), taskName: task.name, lastVisitName: lastVisitDay > 0 ? (postpartumMilestoneAt(milestones, lastVisitDay)?.name ?? null) : null },
  };
}
