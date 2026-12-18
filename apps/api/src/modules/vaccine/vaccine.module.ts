import { Module } from '@nestjs/common';
import { VaccineController } from './vaccine.controller';
import { VaccineRepository } from './vaccine.repository';
import { VaccineService } from './vaccine.service';
import { VaccinePackTemplateController } from './vaccine-pack-template.controller';
import { VaccinePackTemplateRepository } from './vaccine-pack-template.repository';
import { VaccinePackTemplateService } from './vaccine-pack-template.service';
import { VaccinePackRepository } from './vaccine-pack.repository';
import { VaccinePackPaymentService } from './vaccine-pack-payment.service';
import { VaccinePackAppointmentService } from './vaccine-pack-appointment.service';
import { VaccinationRecordRepository } from './vaccination-record.repository';
import { ClinicModule } from '../clinic/clinic.module';

/**
 * Danh mục vắc-xin + lịch mũi + sản phẩm (docs/DECISIONS.md #341, N4 lát 2) và gói tiêm mẫu (lát 3a). Guard gói "Tiêm chủng" lấy từ `TenantModuleModule` (global);
 * `PRICING_PORT` (giá sản phẩm hôm nay) từ `PricingPortModule` (global).
 */
@Module({
  // ClinicModule: `CLINIC_CONFIG_READER_PORT` (công tắc "Tự đặt lịch hẹn thật" đọc trong transaction thu tiền). `VACCINE_APPOINTMENT_BOOKING_PORT` đến từ module global.
  imports: [ClinicModule],
  controllers: [VaccineController, VaccinePackTemplateController],
  providers: [
    VaccineService,
    VaccineRepository,
    VaccinePackTemplateService,
    VaccinePackTemplateRepository,
    VaccinePackRepository,
    VaccinePackPaymentService,
    VaccinePackAppointmentService,
    VaccinationRecordRepository,
  ],
  // `VaccinationRecordRepository` (sổ tiêm, #341 lát 4c): màn Theo dõi / sổ ở hồ sơ và gộp hồ sơ (chuyển mũi tiêm nơi khác).
  exports: [VaccinationRecordRepository, VaccineRepository, VaccinePackPaymentService, VaccinePackRepository, VaccinePackTemplateRepository, VaccinePackTemplateService, VaccinePackAppointmentService],
})
export class VaccineModule {}
