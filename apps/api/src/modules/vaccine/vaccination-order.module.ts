import { Global, Module } from '@nestjs/common';
import { VACCINATION_ORDER_ENCOUNTER_PORT } from '@nexamed/core';
import { BillingModule } from '../billing/billing.module';
import { ClinicModule } from '../clinic/clinic.module';
import { EncounterModule } from '../encounter/encounter.module';
import { PricingModule } from '../pricing/pricing.module';
import { VaccinationOrderController } from './vaccination-order.controller';
import { VaccinationOrderRepository } from './vaccination-order.repository';
import { VaccinationOrderService } from './vaccination-order.service';
import { VaccinationRefundController } from './vaccination-refund.controller';
import { VaccinationRefundService } from './vaccination-refund.service';
import { VaccinationOrderSignerService } from './vaccination-order-signer.service';
import { VaccinePackSaleModule } from './vaccine-pack-sale.module';
import { VaccineModule } from './vaccine.module';

/**
 * Bind `VACCINATION_ORDER_ENCOUNTER_PORT` (Hoàn tất/Huỷ khám gọi trong transaction của mình). `@Global()` để `EncounterModule` chỉ `@Inject` token, không import module
 * tiêm chủng; module này KHÔNG import `EncounterModule` (tránh vòng). Xuất repository + signer cho `VaccinationOrderModule`.
 */
@Global()
@Module({
  imports: [BillingModule, PricingModule],
  providers: [VaccinationOrderRepository, VaccinationOrderSignerService, { provide: VACCINATION_ORDER_ENCOUNTER_PORT, useExisting: VaccinationOrderSignerService }],
  exports: [VACCINATION_ORDER_ENCOUNTER_PORT, VaccinationOrderRepository, VaccinationOrderSignerService],
})
export class VaccinationOrderEncounterModule {}

/** Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a): tab "Chỉ định tiêm", ký phiếu, tạo gói nhanh, huỷ chỉ định. Lát 4d: hoàn tiền mũi tiêm lẻ "Không tiêm" ở Thu ngân (`BillingModule` cho `InvoiceRefundService`). */
@Module({
  imports: [VaccinationOrderEncounterModule, VaccineModule, VaccinePackSaleModule, BillingModule, ClinicModule, EncounterModule, PricingModule],
  controllers: [VaccinationOrderController, VaccinationRefundController],
  providers: [VaccinationOrderService, VaccinationRefundService],
})
export class VaccinationOrderModule {}
