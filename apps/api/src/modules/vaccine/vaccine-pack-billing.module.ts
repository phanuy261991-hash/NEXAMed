import { Global, Module } from '@nestjs/common';
import { VACCINE_PACK_BILLING_PORT } from '@nexamed/core';
import { VaccinePackBillingAdapter } from '../../infrastructure/vaccine/vaccine-pack-billing.adapter';
import { VaccineModule } from './vaccine.module';

/**
 * Module RIÊNG chỉ để bind `VACCINE_PACK_BILLING_PORT` (xem `packages/core/src/ports/vaccine-pack-billing.port.ts`) — cùng khuôn `ClinicalOrderCancellationModule`:
 * `BillingModule` chỉ `@Inject` token, không import `VaccineModule` (bán gói sẽ cần `BillingModule` — import ngược sẽ thành vòng). `@Global()` để khỏi khai ở `imports`.
 */
@Global()
@Module({
  imports: [VaccineModule],
  providers: [{ provide: VACCINE_PACK_BILLING_PORT, useClass: VaccinePackBillingAdapter }],
  exports: [VACCINE_PACK_BILLING_PORT],
})
export class VaccinePackBillingModule {}
