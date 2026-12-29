import { Injectable } from '@nestjs/common';
import type { CareEpisodeMilestone, Prisma } from '@prisma/client';
import { DEFAULT_ANTENATAL_SCHEDULE, antenatalScheduleSchema, type AntenatalSchedule, type MarkAntenatalMilestoneRequest } from '@nexamed/shared';

const SETTING_KEY = 'antenatal_schedule';

/** Danh mục mốc khám thai (một bản cho cả công ty ở `tenant_setting`) và dấu tích tay theo hồ sơ thai kỳ (`care_episode_milestone`), docs/DECISIONS.md #362. */
@Injectable()
export class AntenatalScheduleRepository {
  /** Chưa sửa lần nào (hoặc dữ liệu hỏng) thì dùng bản mặc định. */
  async find(tx: Prisma.TransactionClient, tenantId: string): Promise<{ schedule: AntenatalSchedule; version: number }> {
    const row = await tx.tenantSetting.findFirst({ where: { tenantId, key: SETTING_KEY, deletedAt: null } });
    const parsed = antenatalScheduleSchema.safeParse(row?.valueJson);
    return { schedule: parsed.success ? parsed.data : DEFAULT_ANTENATAL_SCHEDULE, version: row?.version ?? 0 };
  }

  /** `false` khi người khác vừa sửa. */
  async save(tx: Prisma.TransactionClient, tenantId: string, schedule: AntenatalSchedule, expectedVersion: number, actorId: string): Promise<boolean> {
    if (expectedVersion === 0) {
      const { count } = await tx.tenantSetting.createMany({ data: { tenantId, key: SETTING_KEY, valueJson: schedule, createdBy: actorId, updatedBy: actorId }, skipDuplicates: true });
      return count > 0;
    }
    const { count } = await tx.tenantSetting.updateMany({
      where: { tenantId, key: SETTING_KEY, version: expectedVersion, deletedAt: null },
      data: { valueJson: schedule, updatedBy: actorId, version: { increment: 1 } },
    });
    return count > 0;
  }

  findServices(tx: Prisma.TransactionClient, tenantId: string, ids: string[]) {
    return tx.technicalService.findMany({ where: { tenantId, id: { in: ids }, deletedAt: null }, select: { id: true, name: true, isActive: true, isPerformedInHouse: true } });
  }

  listMarks(tx: Prisma.TransactionClient, tenantId: string, careEpisodeIds: string[]): Promise<CareEpisodeMilestone[]> {
    return tx.careEpisodeMilestone.findMany({ where: { tenantId, careEpisodeId: { in: careEpisodeIds }, deletedAt: null } });
  }

  /** Mỗi mốc một dấu hiệu lực: dấu cũ xoá mềm, dấu mới là dòng mới, nên lịch sử còn nguyên. */
  async mark(tx: Prisma.TransactionClient, tenantId: string, careEpisodeId: string, milestoneKey: string, dto: MarkAntenatalMilestoneRequest, actorId: string): Promise<void> {
    await tx.careEpisodeMilestone.updateMany({
      where: { tenantId, careEpisodeId, milestoneKey, deletedAt: null },
      data: { deletedAt: new Date(), deletedReason: 'replaced', updatedBy: actorId, version: { increment: 1 } },
    });
    if (dto.status === null) return;
    await tx.careEpisodeMilestone.create({
      data: { tenantId, careEpisodeId, milestoneKey, status: dto.status, doneOn: dto.doneOn ? new Date(dto.doneOn) : null, place: dto.place || null, note: dto.note || null, createdBy: actorId, updatedBy: actorId },
    });
  }
}
