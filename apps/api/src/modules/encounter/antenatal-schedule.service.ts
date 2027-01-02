import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ConcurrentModificationError,
  ObgynInvalidError,
  PARACLINICAL_RESULTS_READER_PORT,
  dateOfGestation,
  getVietnamDateString,
  matchMilestoneResults,
  milestoneStatus,
  suggestNextAntenatalVisit,
  vietnamDayStartUtc,
  type ParaclinicalResultsReaderPort,
  type SignedServiceResult,
} from '@nexamed/core';
import {
  gestationalDaysOn,
  isServiceKindEnabled,
  type AntenatalMilestone,
  type AntenatalMilestoneListResponse,
  type AntenatalSchedule,
  type AntenatalScheduleResponse,
  type MarkAntenatalMilestoneRequest,
  type SaveAntenatalScheduleRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { findAllPermissionsForUser } from '../../infrastructure/persistence/permission-lookup.helper';
import { readEnabledModulePacks } from '../../infrastructure/persistence/tenant-module.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { CareEpisodeRepository, type CareEpisodeRow } from '../care-episode/care-episode.repository';
import { PatientObgynHistoryService } from '../patient/patient-obgyn-history.service';
import { AntenatalScheduleRepository } from './antenatal-schedule.repository';

interface Actor {
  tenantId: string;
  userId: string;
  meta: RequestMeta;
}

const RESULT_TEXT_MAX = 200;
const isoDay = (d: Date | null): string | null => d?.toISOString().slice(0, 10) ?? null;
export const activeMilestones = (schedule: AntenatalSchedule) => schedule.milestones.filter((m) => m.isActive);
export const serviceIdsOf = (milestones: AntenatalSchedule['milestones']): string[] => [...new Set(milestones.flatMap((m) => m.services.map((s) => s.technicalServiceId)))];
/** Kết quả tính từ đầu thai kỳ; chưa rõ ngày dự sinh thì từ ngày mở hồ sơ. */
export const pregnancyStart = (episode: Pick<CareEpisodeRow, 'dueDate' | 'openedOn'>): string => (episode.dueDate ? dateOfGestation(isoDay(episode.dueDate)!, 0) : isoDay(episode.openedOn)!);

/**
 * Danh mục mốc khám thai và mốc của từng thai kỳ (gói Sản phụ khoa S3, docs/DECISIONS.md #362). Cả hai CHUNG cả công ty: danh mục là cấu hình, mốc đi theo hồ sơ người bệnh nên
 * nhận kết quả ở mọi chi nhánh. Có kết quả đã duyệt của dịch vụ gắn với mốc là tự tính "Đã làm".
 */
@Injectable()
export class AntenatalScheduleService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: AntenatalScheduleRepository,
    private readonly careEpisodeRepository: CareEpisodeRepository,
    private readonly obgynHistoryService: PatientObgynHistoryService,
    @Inject(PARACLINICAL_RESULTS_READER_PORT) private readonly results: ParaclinicalResultsReaderPort,
  ) {}

  getSchedule(tenantId: string): Promise<AntenatalScheduleResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.scheduleResponse(tx, tenantId));
  }

  saveSchedule(actor: Actor, dto: SaveAntenatalScheduleRequest): Promise<AntenatalScheduleResponse> {
    const { tenantId, userId, meta } = actor;
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const ids = serviceIdsOf(dto.schedule.milestones);
      if ((await this.repository.findServices(tx, tenantId, ids)).length !== ids.length) throw new ObgynInvalidError('Có dịch vụ không còn trong danh mục. Tải lại trang rồi chọn lại.');
      const before = await this.repository.find(tx, tenantId);
      if (!(await this.repository.save(tx, tenantId, dto.schedule, dto.version, userId))) throw new ConcurrentModificationError();
      await writeAuditLog(tx, tenantId, {
        actorId: userId,
        action: 'antenatal_schedule.updated',
        entityType: 'tenant_setting',
        entityId: tenantId,
        beforeJson: before.schedule as unknown as Prisma.InputJsonObject,
        afterJson: dto.schedule as unknown as Prisma.InputJsonObject,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
      return this.scheduleResponse(tx, tenantId);
    });
  }

  async listMilestones(viewer: Actor, patientId: string, careEpisodeId: string): Promise<AntenatalMilestoneListResponse> {
    const { tenantId, userId } = viewer;
    const context = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const episode = await this.findEpisode(tx, tenantId, patientId, careEpisodeId);
      const { schedule } = await this.repository.find(tx, tenantId);
      const milestones = activeMilestones(schedule);
      return {
        episode,
        schedule,
        milestones,
        services: new Map((await this.repository.findServices(tx, tenantId, serviceIdsOf(milestones))).map((s) => [s.id, s])),
        marks: new Map((await this.repository.listMarks(tx, tenantId, [careEpisodeId])).map((m) => [m.milestoneKey, m])),
        permissions: await findAllPermissionsForUser(tx, tenantId, userId),
        packs: await readEnabledModulePacks(tx, tenantId),
      };
    });
    const { episode, schedule, milestones, services, marks, permissions, packs } = context;
    const dueDate = isoDay(episode.dueDate);
    // Hồ sơ đã đóng: mốc dừng ở ngày kết thúc, kết quả sau đó không thuộc thai kỳ này.
    const today = isoDay(episode.closedOn) ?? getVietnamDateString();
    const filter = { patientIds: [patientId], technicalServiceIds: serviceIdsOf(milestones), since: vietnamDayStartUtc(pregnancyStart(episode)) };
    let signed = await this.results.listSignedByServices(tenantId, filter);
    if (signed.some((r) => r.hasHidden && canSeeContent(permissions, r)) && (await this.unitOfWork.runInTenantScope(tenantId, (tx) => this.obgynHistoryService.canViewRestricted(tx, viewer, patientId, true)))) {
      signed = await this.results.listSignedByServices(tenantId, filter, { revealRestricted: true });
    }
    const matched = matchMilestoneResults(milestones, signed.map((r) => ({ ...r, signedOn: getVietnamDateString(r.signedAt) })).filter((r) => r.signedOn <= today), dueDate);
    const days = dueDate === null ? null : gestationalDaysOn(dueDate, today);

    const items = milestones.map((m): AntenatalMilestone => {
      const result = matched.get(m.key);
      const mark = marks.get(m.key);
      return {
        key: m.key,
        name: m.name,
        fromDay: m.fromDay,
        toDay: m.toDay,
        fromOn: dueDate && dateOfGestation(dueDate, m.fromDay),
        toOn: dueDate && dateOfGestation(dueDate, m.toDay),
        status: milestoneStatus(m, days, result !== undefined, mark as { status: 'ELSEWHERE' | 'DECLINED' } | undefined),
        doneOn: result?.signedOn ?? isoDay(mark?.doneOn ?? null),
        resultText: result && canSeeContent(permissions, result) ? resultText(result) : null,
        place: result ? null : (mark?.place ?? null),
        note: result ? null : (mark?.note ?? null),
        services: m.services.flatMap((s) => {
          const service = services.get(s.technicalServiceId);
          return service?.isActive ? [{ ...s, name: service.name, isPerformedInHouse: service.isPerformedInHouse && isServiceKindEnabled(service.serviceKind, packs) }] : [];
        }),
      };
    });
    return { gestationalDays: days, items, nextVisit: episode.closedOn ? null : suggestNextAntenatalVisit(schedule.visits, dueDate, days) };
  }

  async mark(actor: Actor, patientId: string, careEpisodeId: string, key: string, dto: MarkAntenatalMilestoneRequest): Promise<AntenatalMilestoneListResponse> {
    const { tenantId, userId, meta } = actor;
    if (dto.doneOn !== null && dto.doneOn > getVietnamDateString()) throw new ObgynInvalidError('Ngày làm không được sau hôm nay.');
    try {
      await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
        await this.findEpisode(tx, tenantId, patientId, careEpisodeId);
        const { schedule } = await this.repository.find(tx, tenantId);
        if (!activeMilestones(schedule).some((m) => m.key === key)) throw new NotFoundException();
        await this.repository.mark(tx, tenantId, careEpisodeId, key, dto, userId);
        await writeAuditLog(tx, tenantId, {
          actorId: userId,
          action: 'care_episode.milestone_marked',
          entityType: 'care_episode',
          entityId: careEpisodeId,
          afterJson: { milestone: key, status: dto.status },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      });
    } catch (err) {
      // Hai người cùng đánh dấu một mốc.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new ConcurrentModificationError();
      throw err;
    }
    return this.listMilestones(actor, patientId, careEpisodeId);
  }

  private async findEpisode(tx: Prisma.TransactionClient, tenantId: string, patientId: string, id: string): Promise<CareEpisodeRow> {
    const episode = await this.careEpisodeRepository.findForPatient(tx, tenantId, patientId, id);
    if (episode?.kind !== 'PREGNANCY') throw new NotFoundException();
    return episode;
  }

  private async scheduleResponse(tx: Prisma.TransactionClient, tenantId: string): Promise<AntenatalScheduleResponse> {
    const { schedule, version } = await this.repository.find(tx, tenantId);
    const services = await this.repository.findServices(tx, tenantId, serviceIdsOf(schedule.milestones));
    return { schedule, version, services: services.map(({ id, name, isActive }) => ({ id, name, isActive })) };
  }
}

/** Cùng luật với tab "Kết quả cận lâm sàng" ở hồ sơ bệnh nhân (#234): người nhập hoặc duyệt của nhóm mới xem được nội dung. */
export function canSeeContent(permissions: Record<string, unknown>, result: Pick<SignedServiceResult, 'serviceKind'>): boolean {
  const module = result.serviceKind === 'LAB' ? 'lab_result' : 'imaging_result';
  return `${module}.enter` in permissions || `${module}.approve` in permissions;
}

export function resultText(result: Pick<SignedServiceResult, 'values' | 'conclusionText'>): string | null {
  const text = result.values.map((v) => [v.name, v.valueText, v.unit].filter(Boolean).join(' ')).join(', ') || result.conclusionText;
  return text && text.length > RESULT_TEXT_MAX ? `${text.slice(0, RESULT_TEXT_MAX - 1)}…` : text;
}
