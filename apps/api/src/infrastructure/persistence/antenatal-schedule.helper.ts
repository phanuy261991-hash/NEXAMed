import type { Prisma } from '@prisma/client';
import { DEFAULT_ANTENATAL_SCHEDULE, antenatalScheduleSchema, type AntenatalSchedule } from '@nexamed/shared';

export const ANTENATAL_SCHEDULE_SETTING = 'antenatal_schedule';

/** Danh mục mốc khám thai của công ty; chưa sửa lần nào (hoặc dữ liệu hỏng) thì dùng bản mặc định. Màn khám thai và báo cáo Sản phụ khoa cùng đọc ở đây. */
export async function readAntenatalSchedule(tx: Prisma.TransactionClient, tenantId: string): Promise<{ schedule: AntenatalSchedule; version: number }> {
  const row = await tx.tenantSetting.findFirst({ where: { tenantId, key: ANTENATAL_SCHEDULE_SETTING, deletedAt: null } });
  const parsed = antenatalScheduleSchema.safeParse(row?.valueJson);
  return { schedule: parsed.success ? parsed.data : DEFAULT_ANTENATAL_SCHEDULE, version: row?.version ?? 0 };
}
