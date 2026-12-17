import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { vietnamDayStartUtc, type VaccineAllDayAppointmentInput, type VaccineAppointmentBookingPort } from '@nexamed/core';
import { VACCINATION_APPOINTMENT_TYPE_CODE } from '@nexamed/shared';
import { writeAuditLog } from '../persistence/audit-log.helper';
import { AppointmentRepository } from '../../modules/appointment/appointment.repository';
import { BusinessCodeService } from '../../modules/clinic/business-code.service';

/** Lịch cả ngày chiếm trọn ngày hẹn (không ô bác sĩ nên không đụng ràng buộc trùng giờ). */
const ALL_DAY_MINUTES = 24 * 60;

/**
 * Adapter thật cho `VaccineAppointmentBookingPort` (docs/DECISIONS.md #341 lát lịch hẹn) — chạy trong ĐÚNG transaction của người gọi (thu tiền gói, đổi ngày mũi, hoàn
 * gói), không tự mở transaction. Đăng ký ở `VaccineAppointmentBookingModule` (`@Global()`).
 */
@Injectable()
export class VaccineAppointmentBookingAdapter implements VaccineAppointmentBookingPort {
  constructor(
    private readonly appointments: AppointmentRepository,
    private readonly businessCodes: BusinessCodeService,
  ) {}

  async createAllDay(tx: unknown, input: VaccineAllDayAppointmentInput): Promise<string> {
    const client = tx as Prisma.TransactionClient;
    const bookingCode = await this.businessCodes.generate(client, input.tenantId, input.actorId, 'APPOINTMENT_BOOKING', new Date());
    const created = await this.appointments.create(client, input.tenantId, input.branchId, input.actorId, {
      bookingCode,
      fullName: input.fullName,
      phone: input.phone,
      reason: null,
      appointmentTypeCode: VACCINATION_APPOINTMENT_TYPE_CODE,
      doctorId: null,
      roomId: null,
      scheduledAt: vietnamDayStartUtc(input.date),
      durationMinutes: ALL_DAY_MINUTES,
      source: 'vaccine_pack',
      isAllDay: true,
      patientId: input.patientId,
    });
    await writeAuditLog(client, input.tenantId, {
      actorId: input.actorId,
      action: 'appointment.created',
      entityType: 'appointment',
      entityId: created.id,
      afterJson: { source: 'vaccine_pack', date: input.date },
    });
    return created.id;
  }

  statusesOf(tx: unknown, tenantId: string, ids: readonly string[]): Promise<Map<string, string>> {
    return this.appointments.statusesOf(tx as Prisma.TransactionClient, tenantId, ids);
  }

  async retire(tx: unknown, tenantId: string, id: string, to: 'RESCHEDULED' | 'CANCELLED', reason: string | null, actorId: string): Promise<boolean> {
    const client = tx as Prisma.TransactionClient;
    if ((await this.appointments.retire(client, tenantId, id, to, to === 'CANCELLED' ? reason : null, actorId)) === 0) return false;
    await writeAuditLog(client, tenantId, {
      actorId,
      action: to === 'CANCELLED' ? 'appointment.cancelled' : 'appointment.rescheduled',
      entityType: 'appointment',
      entityId: id,
      afterJson: { status: to, source: 'vaccine_pack', ...(reason ? { reason } : {}) },
    });
    return true;
  }
}
