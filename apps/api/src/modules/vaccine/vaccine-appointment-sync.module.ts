import { Global, Module } from '@nestjs/common';
import { VACCINE_APPOINTMENT_SYNC_PORT } from '@nexamed/core';
import { VaccinePackAppointmentService } from './vaccine-pack-appointment.service';
import { VaccineModule } from './vaccine.module';

/**
 * Module RIÊNG chỉ để bind `VACCINE_APPOINTMENT_SYNC_PORT` (docs/DECISIONS.md #341 lát lịch hẹn): Cấu hình phòng khám bật "Tự đặt lịch hẹn thật" thì đặt bù lịch, chỉ
 * `@Inject` token, không import `VaccineModule`. `@Global()` để khỏi khai ở `imports`.
 */
@Global()
@Module({
  imports: [VaccineModule],
  providers: [{ provide: VACCINE_APPOINTMENT_SYNC_PORT, useExisting: VaccinePackAppointmentService }],
  exports: [VACCINE_APPOINTMENT_SYNC_PORT],
})
export class VaccineAppointmentSyncModule {}
