import { Global, Module } from '@nestjs/common';
import { VACCINE_APPOINTMENT_BOOKING_PORT } from '@nexamed/core';
import { VaccineAppointmentBookingAdapter } from '../../infrastructure/appointment/vaccine-appointment-booking.adapter';
import { ClinicModule } from '../clinic/clinic.module';
import { AppointmentModule } from './appointment.module';

/**
 * Module RIÊNG chỉ để bind `VACCINE_APPOINTMENT_BOOKING_PORT` (docs/DECISIONS.md #341 lát lịch hẹn) — cùng khuôn `VaccinePackBillingModule`: module `vaccine` chỉ `@Inject`
 * token, không import `AppointmentModule`. `@Global()` để khỏi khai ở `imports`.
 */
@Global()
@Module({
  imports: [AppointmentModule, ClinicModule],
  providers: [{ provide: VACCINE_APPOINTMENT_BOOKING_PORT, useClass: VaccineAppointmentBookingAdapter }],
  exports: [VACCINE_APPOINTMENT_BOOKING_PORT],
})
export class VaccineAppointmentBookingModule {}
