import { Module } from '@nestjs/common';
import { BillingModule } from '../billing/billing.module';
import { ClinicModule } from '../clinic/clinic.module';
import { PatientModule } from '../patient/patient.module';
import { VaccineModule } from './vaccine.module';
import { VaccinePackSaleController } from './vaccine-pack-sale.controller';
import { VaccinePackAppointmentController } from './vaccine-pack-appointment.controller';
import { VaccinePackAutoCancelJob } from './vaccine-pack-auto-cancel.job';
import { VaccinePackChangeService } from './vaccine-pack-change.service';
import { VaccinePackPatientService } from './vaccine-pack-patient.service';
import { VaccinePackSaleService } from './vaccine-pack-sale.service';

/**
 * Bán gói tiêm (docs/DECISIONS.md #341 lát 3b mục 5a) — module điều phối RIÊNG (cùng khuôn `PatientMergeModule`): chốt gói ghi trong MỘT transaction gói + hồ sơ khách mới
 * (`PatientService.createInTx`) + hoá đơn chờ thu (`InvoiceRepository`). Tách khỏi `VaccineModule` vì `BillingModule` đã phụ thuộc gián tiếp `VaccineModule`
 * (qua `VACCINE_PACK_BILLING_PORT`) — để chung sẽ thành vòng.
 */
@Module({
  imports: [VaccineModule, BillingModule, ClinicModule, PatientModule],
  controllers: [VaccinePackSaleController, VaccinePackAppointmentController],
  providers: [VaccinePackSaleService, VaccinePackPatientService, VaccinePackChangeService, VaccinePackAutoCancelJob],
  exports: [VaccinePackSaleService],
})
export class VaccinePackSaleModule {}
