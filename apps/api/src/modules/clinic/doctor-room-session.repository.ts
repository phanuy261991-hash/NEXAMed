import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { getVietnamDateString } from '@nexamed/core';
import type { RoomSession } from '@nexamed/shared';

/**
 * Chỗ DUY NHẤT gọi Prisma cho bảng `doctor_room_session` (docs/DECISIONS.md #054) —
 * .claude/docs/coding-standards.md. Raw SQL vì partial unique `(tenant_id, work_date, doctor_id)
 * WHERE deleted_at IS NULL` không khai báo được trong schema.prisma (điều kiện WHERE) — cùng lý
 * do `code-sequence.repository.ts` dùng `INSERT ... ON CONFLICT DO UPDATE` thay vì Prisma
 * `upsert()` (Prisma `upsert()` không nhắm được arbiter là partial unique index).
 */
@Injectable()
export class DoctorRoomSessionRepository {
  /** Đổi phòng giữa ngày = UPDATE tại chỗ (không phải dữ liệu lâm sàng cần giữ lịch sử bất biến). */
  async upsertToday(tx: Prisma.TransactionClient, tenantId: string, branchId: string, doctorId: string, roomId: string, actorId: string): Promise<void> {
    const workDate = getVietnamDateString();
    await tx.$executeRaw`
      INSERT INTO doctor_room_session (tenant_id, branch_id, doctor_id, room_id, work_date, created_by, updated_by)
      VALUES (${tenantId}::uuid, ${branchId}::uuid, ${doctorId}::uuid, ${roomId}::uuid, ${workDate}::date, ${actorId}::uuid, ${actorId}::uuid)
      ON CONFLICT (tenant_id, work_date, doctor_id) WHERE deleted_at IS NULL
      DO UPDATE SET
        room_id = ${roomId}::uuid,
        branch_id = ${branchId}::uuid,
        updated_by = ${actorId}::uuid,
        updated_at = now(),
        version = doctor_room_session.version + 1
    `;
  }

  /** Phòng làm việc hôm nay CỦA CHI NHÁNH đang làm (bác sĩ đang ngồi phòng ở chi nhánh khác thì ở đây coi như chưa chọn). */
  async findToday(tx: Prisma.TransactionClient, tenantId: string, branchId: string, doctorId: string): Promise<RoomSession | null> {
    const workDate = getVietnamDateString();
    const rows = await tx.$queryRaw<{ room_id: string; room_name: string }[]>`
      SELECT s.room_id, r.name AS room_name
      FROM doctor_room_session s
      JOIN room r ON r.tenant_id = s.tenant_id AND r.id = s.room_id
      WHERE s.tenant_id = ${tenantId}::uuid AND s.branch_id = ${branchId}::uuid AND s.doctor_id = ${doctorId}::uuid
        AND s.work_date = ${workDate}::date AND s.deleted_at IS NULL
      LIMIT 1
    `;
    const row = rows[0];
    return row ? { roomId: row.room_id, roomName: row.room_name, workDate } : null;
  }

  /** Bác sĩ KHÁC đang ngồi từng phòng hôm nay ở chi nhánh (key = roomId, tên hiển thị sắp A→Z) — hộp "Chọn phòng làm việc" chỉ hiện để tham khảo. Bỏ qua tài khoản đã ngưng. */
  async listOtherDoctorNamesByRoomToday(tx: Prisma.TransactionClient, tenantId: string, branchId: string, excludeDoctorId: string): Promise<Map<string, string[]>> {
    const workDate = getVietnamDateString();
    const rows = await tx.$queryRaw<{ room_id: string; name: string }[]>`
      SELECT s.room_id, COALESCE(NULLIF(btrim(u.display_name), ''), u.full_name) AS name
      FROM doctor_room_session s
      JOIN user_account u ON u.tenant_id = s.tenant_id AND u.id = s.doctor_id
      WHERE s.tenant_id = ${tenantId}::uuid AND s.branch_id = ${branchId}::uuid AND s.work_date = ${workDate}::date AND s.deleted_at IS NULL
        AND s.doctor_id <> ${excludeDoctorId}::uuid AND u.deleted_at IS NULL AND u.is_active
      ORDER BY name
    `;
    const byRoom = new Map<string, string[]>();
    for (const row of rows) byRoom.set(row.room_id, [...(byRoom.get(row.room_id) ?? []), row.name]);
    return byRoom;
  }

  /**
   * Phân công hôm nay của TOÀN tenant (key = doctorId) — nguồn cho
   * `ClinicConfigReaderPort.getTodayDoctorRoomAssignments()`, tận dụng đúng index arbiter ở trên
   * làm leftmost-prefix (tenant_id, work_date) — xem comment thứ tự cột trong migration.
   */
  async listActiveForTenantToday(tx: Prisma.TransactionClient, tenantId: string, branchId: string): Promise<Record<string, { roomId: string; roomName: string }>> {
    const workDate = getVietnamDateString();
    const rows = await tx.$queryRaw<{ doctor_id: string; room_id: string; room_name: string }[]>`
      SELECT s.doctor_id, s.room_id, r.name AS room_name
      FROM doctor_room_session s
      JOIN room r ON r.tenant_id = s.tenant_id AND r.id = s.room_id
      WHERE s.tenant_id = ${tenantId}::uuid AND s.branch_id = ${branchId}::uuid AND s.work_date = ${workDate}::date AND s.deleted_at IS NULL
    `;
    const result: Record<string, { roomId: string; roomName: string }> = {};
    for (const row of rows) {
      result[row.doctor_id] = { roomId: row.room_id, roomName: row.room_name };
    }
    return result;
  }
}
