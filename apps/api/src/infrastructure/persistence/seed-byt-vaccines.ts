import type { Prisma, PrismaClient } from '@prisma/client';
import { BYT_VACCINE_SCHEDULES } from '@nexamed/core';

type SeedClient = Prisma.TransactionClient | PrismaClient;

/**
 * Nạp lịch tiêm chủng mở rộng của BYT (Thông tư 10/2024/TT-BYT, nguồn ở `packages/core/src/vaccine/byt-schedule.ts`) vào danh mục vắc-xin
 * của MỘT công ty (docs/DECISIONS.md #341, N4 lát 2d). Gọi khi công ty bật gói Tiêm chủng (Khu quản trị SaaS, script pilot,
 * `db:set-tenant-modules`). "Tạo nếu thiếu, không ghi đè": khớp theo (`source='BYT'`, `source_ref`) kể cả dòng đã xoá mềm, nên
 * mục phòng khám đã sửa/tạm tắt/xoá không bị tạo lại hay đè lên; chạy lại an toàn. Trả về số vắc-xin mới tạo.
 * Không xoá, không sửa dòng nào có sẵn; không ghi `audit_log` (dữ liệu khởi tạo, như `seedTenantStarterCatalogs`).
 */
export async function seedTenantBytVaccines(client: SeedClient, tenantId: string, actorId: string): Promise<number> {
  const existing = await client.vaccine.findMany({ where: { tenantId, source: 'BYT' }, select: { sourceRef: true } });
  const have = new Set(existing.map((v) => v.sourceRef));
  let created = 0;
  for (const schedule of BYT_VACCINE_SCHEDULES) {
    if (have.has(schedule.sourceRef)) continue;
    await client.vaccine.create({
      data: {
        tenantId,
        name: schedule.name,
        disease: schedule.disease,
        source: 'BYT',
        sourceRef: schedule.sourceRef,
        createdBy: actorId,
        updatedBy: actorId,
        doses: {
          // `tenant_id` của mũi lấy từ khoá ngoại ghép (tenant_id, vaccine_id) của quan hệ — Prisma không nhận truyền tay.
          create: schedule.doses.map((d, index) => ({
            doseNo: index + 1,
            isBooster: d.isBooster,
            minAgeValue: d.minAge.value,
            minAgeUnit: d.minAge.unit,
            minIntervalValue: d.minInterval?.value ?? null,
            minIntervalUnit: d.minInterval?.unit ?? null,
            note: d.note ?? null,
            createdBy: actorId,
            updatedBy: actorId,
          })),
        },
      },
    });
    created++;
  }
  return created;
}
