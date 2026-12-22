import { Module } from '@nestjs/common';
import { ClinicModule } from '../clinic/clinic.module';
import { IamModule } from '../iam/iam.module';
import { InventoryModule } from '../inventory/inventory.module';
import { VaccinePlanController } from './vaccine-plan.controller';
import { VaccinePlanRepository } from './vaccine-plan.repository';
import { VaccinePlanService } from './vaccine-plan.service';

/** "Kế hoạch vắc-xin" (docs/DECISIONS.md #345) — module lá: `PurchaseOrderService` (InventoryModule) lập đơn trong cùng transaction, `BusinessCodeService`/cấu hình/đầu trang in từ ClinicModule. */
@Module({
  imports: [IamModule, ClinicModule, InventoryModule],
  controllers: [VaccinePlanController],
  providers: [VaccinePlanService, VaccinePlanRepository],
})
export class VaccinePlanModule {}
