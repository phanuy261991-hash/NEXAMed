import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  CareEpisodeAlreadyOpenError,
  CareEpisodeClosedError,
  CareEpisodeEncounterConflictError,
  CareEpisodeInvalidError,
  ConcurrentModificationError,
  PatientAlreadyMergedError,
  SpecialtyNotEnabledError,
  getVietnamDateString,
} from '@nexamed/core';
import {
  specialtyCapabilities,
  type AttachCareEpisodeEncountersRequest,
  type CareEpisode,
  type CareEpisodeFlagsResponse,
  type CareEpisodeKind,
  type CareEpisodeListResponse,
  type CloseCareEpisodeRequest,
  type OpenCareEpisodeRequest,
  type ReopenCareEpisodeRequest,
} from '@nexamed/shared';
import type { RequestMeta } from '../../common/request-meta';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { EncounterRepository } from '../encounter/encounter.repository';
import { PatientBirthHistoryRepository } from '../patient/patient-birth-history.repository';
import { PatientRepository } from '../patient/patient.repository';
import { CareEpisodeRepository, type CareEpisodeRow } from './care-episode.repository';

interface Actor {
  tenantId: string;
  userId: string;
  branchId: string;
  meta: RequestMeta;
}

const toDate = (value: string): Date => new Date(`${value}T00:00:00.000Z`);
const toDateString = (value: Date): string => value.toISOString().slice(0, 10);

/**
 * Hồ sơ quản lý dài hạn (gói Sản phụ khoa S0, docs/DECISIONS.md #359): mở, đóng, mở lại, gắn và gỡ lượt khám. Hồ sơ dùng chung cả công ty; MỞ thì chi nhánh đang
 * làm việc phải bật loại Sản phụ khoa. Gắn/gỡ chỉ đổi liên kết, không đụng nội dung bệnh án đã ký. Một transaction mỗi request, không gọi port.
 */
@Injectable()
export class CareEpisodeService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly repository: CareEpisodeRepository,
    private readonly encounterRepository: EncounterRepository,
    private readonly patientRepository: PatientRepository,
    private readonly branchSpecialties: PatientBirthHistoryRepository,
  ) {}

  /** Chỉ cho biết đang có hồ sơ loại nào mở — người có `patient.read` xem được (nhãn cho lễ tân, điều dưỡng). */
  flags(tenantId: string, patientId: string): Promise<CareEpisodeFlagsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.requirePatient(tx, tenantId, patientId);
      return { openKinds: (await this.repository.listOpenKinds(tx, tenantId, patientId)) as CareEpisodeKind[] };
    });
  }

  list(tenantId: string, patientId: string): Promise<CareEpisodeListResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      await this.requirePatient(tx, tenantId, patientId);
      return this.buildList(tx, tenantId, patientId);
    });
  }

  open(actor: Actor, patientId: string, dto: OpenCareEpisodeRequest): Promise<CareEpisodeListResponse> {
    const { tenantId, userId, branchId } = actor;
    return this.write(actor, patientId, async (tx, patient) => {
      if (!specialtyCapabilities(await this.branchSpecialties.findEnabledSpecialties(tx, tenantId, branchId)).pregnancyEpisode) throw new SpecialtyNotEnabledError();
      if (patient.gender === 'male') throw new CareEpisodeInvalidError('Người bệnh có giới tính nam, không mở được hồ sơ thai kỳ.');
      if (dto.openedOn > getVietnamDateString()) throw new CareEpisodeInvalidError('Ngày mở không được sau hôm nay.');
      if (dto.openedOn < toDateString(patient.dob)) throw new CareEpisodeInvalidError('Ngày mở không được trước ngày sinh.');
      if (await this.repository.findOpen(tx, tenantId, patientId, dto.kind)) throw new CareEpisodeAlreadyOpenError();

      const created = await this.repository.create(tx, tenantId, patientId, userId, { kind: dto.kind, title: dto.title, openedOn: toDate(dto.openedOn), note: dto.note || null });
      if (dto.encounterId) await this.attachOne(tx, actor, patientId, created.id, dto.encounterId);
      await this.audit(tx, actor, 'care_episode.opened', created.id, patientId, { kind: dto.kind, openedOn: dto.openedOn, encounterIds: dto.encounterId ? [dto.encounterId] : [] });
    });
  }

  close(actor: Actor, patientId: string, id: string, dto: CloseCareEpisodeRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      const episode = await this.requireOpen(tx, actor.tenantId, patientId, id);
      if (dto.closedOn > getVietnamDateString()) throw new CareEpisodeInvalidError('Ngày đóng không được sau hôm nay.');
      if (dto.closedOn < toDateString(episode.openedOn)) throw new CareEpisodeInvalidError('Ngày đóng không được trước ngày mở.');
      const count = await this.repository.changeState(tx, actor.tenantId, id, dto.version, actor.userId, { closedOn: toDate(dto.closedOn), closedBy: actor.userId, closeNote: dto.closeNote || null });
      if (count === 0) throw new ConcurrentModificationError();
      await this.audit(tx, actor, 'care_episode.closed', id, patientId, { closedOn: dto.closedOn });
    });
  }

  reopen(actor: Actor, patientId: string, id: string, dto: ReopenCareEpisodeRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      const episode = await this.requireEpisode(tx, actor.tenantId, patientId, id);
      // Đang mở sẵn = người khác vừa mở lại; để giao diện tải bản mới.
      if (episode.closedOn === null) throw new ConcurrentModificationError();
      if (await this.repository.findOpen(tx, actor.tenantId, patientId, episode.kind as CareEpisodeKind)) throw new CareEpisodeAlreadyOpenError();
      const count = await this.repository.changeState(tx, actor.tenantId, id, dto.version, actor.userId, { closedOn: null, closedBy: null, reopenReason: dto.reason });
      if (count === 0) throw new ConcurrentModificationError();
      await this.audit(tx, actor, 'care_episode.reopened', id, patientId, { previousClosedOn: toDateString(episode.closedOn) });
    });
  }

  attach(actor: Actor, patientId: string, id: string, dto: AttachCareEpisodeEncountersRequest): Promise<CareEpisodeListResponse> {
    return this.write(actor, patientId, async (tx) => {
      await this.requireOpen(tx, actor.tenantId, patientId, id);
      const encounterIds = [...new Set(dto.encounterIds)];
      for (const encounterId of encounterIds) await this.attachOne(tx, actor, patientId, id, encounterId);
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
  private async write(actor: Actor, patientId: string, action: (tx: Prisma.TransactionClient, patient: { gender: string; dob: Date }) => Promise<void>): Promise<CareEpisodeListResponse> {
    try {
      return await this.unitOfWork.runInTenantScope(actor.tenantId, async (tx) => {
        const patient = await this.requirePatient(tx, actor.tenantId, patientId);
        if (patient.mergedIntoId !== null) throw new PatientAlreadyMergedError();
        await action(tx, patient);
        return this.buildList(tx, actor.tenantId, patientId);
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') throw new CareEpisodeAlreadyOpenError();
      throw err;
    }
  }

  private async buildList(tx: Prisma.TransactionClient, tenantId: string, patientId: string): Promise<CareEpisodeListResponse> {
    const [rows, counts] = await Promise.all([this.repository.listForPatient(tx, tenantId, patientId), this.encounterRepository.countByCareEpisode(tx, tenantId, patientId)]);
    return { items: rows.map((row) => toCareEpisode(row, counts.get(row.id))) };
  }

  /** Nhật ký chỉ ghi id, loại, ngày; không ghi tên hồ sơ, ghi chú, lý do. */
  private async audit(tx: Prisma.TransactionClient, actor: Actor, action: string, id: string, patientId: string, detail: Prisma.InputJsonObject): Promise<void> {
    await writeAuditLog(tx, actor.tenantId, { actorId: actor.userId, action, entityType: 'care_episode', entityId: id, afterJson: { patientId, ...detail }, ip: actor.meta.ip, userAgent: actor.meta.userAgent });
  }
}

function toCareEpisode(row: CareEpisodeRow, count: { total: number; completed: number } | undefined): CareEpisode {
  return {
    id: row.id,
    kind: row.kind as CareEpisodeKind,
    title: row.title,
    openedOn: toDateString(row.openedOn),
    note: row.note,
    closedOn: row.closedOn ? toDateString(row.closedOn) : null,
    closedByName: row.closedByUser?.fullName ?? null,
    closeNote: row.closeNote,
    reopenReason: row.reopenReason,
    encounterCount: count?.total ?? 0,
    completedCount: count?.completed ?? 0,
    version: row.version,
  };
}
