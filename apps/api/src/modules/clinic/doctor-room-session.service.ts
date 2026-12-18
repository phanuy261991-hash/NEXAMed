import { Injectable, NotFoundException } from '@nestjs/common';
import type { ListRoomOptionsResponse, RoomSession } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { RoomRepository } from './room.repository';
import { DoctorRoomSessionRepository } from './doctor-room-session.repository';

/**
 * "Phòng làm việc hôm nay" (docs/DECISIONS.md #054) — TỰ-PHỤC VỤ: mọi phương thức chỉ thao tác
 * trên chính `doctorId` truyền vào (controller luôn truyền `req.user.userId`, không nhận từ
 * client) — không cần `data_scope`/`PermissionGuard`, cùng nguyên tắc `AuthService.getCurrentUser()`.
 */
@Injectable()
export class DoctorRoomSessionService {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly roomRepository: RoomRepository,
    private readonly doctorRoomSessionRepository: DoctorRoomSessionRepository,
  ) {}

  /** Chiếu tối thiểu phòng đang active (kèm tầng + bác sĩ khác đang dùng hôm nay) — web dùng để quyết định có bật UI phòng hay không (`items.length > 1`). */
  async listRoomOptions(tenantId: string, branchId: string, doctorId: string): Promise<ListRoomOptionsResponse> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const rooms = await this.roomRepository.list(tx, tenantId, branchId);
      const othersByRoom = await this.doctorRoomSessionRepository.listOtherDoctorNamesByRoomToday(tx, tenantId, branchId, doctorId);
      return {
        // Phòng tiêm (#341 lát 4b) không phải phòng khám của bác sĩ.
        items: rooms.filter((r) => r.isActive && r.roomKind !== 'VACCINATION').map((r) => ({ id: r.id, name: r.name, floorName: r.floor?.name ?? null, otherDoctorNames: othersByRoom.get(r.id) ?? [] })),
      };
    });
  }

  async getMySession(tenantId: string, branchId: string, doctorId: string): Promise<RoomSession | null> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.doctorRoomSessionRepository.findToday(tx, tenantId, branchId, doctorId));
  }

  async setMySession(tenantId: string, branchId: string, doctorId: string, roomId: string, meta: RequestMeta): Promise<RoomSession> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const room = await this.roomRepository.findById(tx, tenantId, branchId, roomId);
      if (!room || !room.isActive || room.roomKind === 'VACCINATION') {
        throw new NotFoundException();
      }

      await this.doctorRoomSessionRepository.upsertToday(tx, tenantId, branchId, doctorId, roomId, doctorId);

      await writeAuditLog(tx, tenantId, {
        actorId: doctorId,
        action: 'doctor_room_session.set',
        entityType: 'doctor_room_session',
        entityId: doctorId,
        afterJson: { roomId },
        ip: meta.ip,
        userAgent: meta.userAgent,
      });

      const session = await this.doctorRoomSessionRepository.findToday(tx, tenantId, branchId, doctorId);
      if (!session) {
        // Không thể xảy ra thật — vừa upsert xong trong cùng transaction.
        throw new NotFoundException();
      }
      return session;
    });
  }
}
