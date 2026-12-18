import { Module } from '@nestjs/common';
import { DrugModule } from '../drug/drug.module';
import { IamModule } from '../iam/iam.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PatientModule } from '../patient/patient.module';
import { VaccinationQueueController } from './vaccination-queue.controller';
import { VaccinationQueueRepository } from './vaccination-queue.repository';
import { VaccinationQueueService } from './vaccination-queue.service';
import { VaccineModule } from './vaccine.module';

/**
 * Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b). Module lá: dùng chung `StockIssueService`/`InventoryBatchRepository` (phiếu "Xuất tiêm chủng" trừ đúng
 * lô trong CÙNG transaction), `WarehouseRepository` (kho của chi nhánh), `PatientAllergenRepository` (dị ứng), `VaccinePackRepository` (lịch mũi, cân nặng); `IamModule`
 * cho `DOCTOR_DIRECTORY_PORT` (Khoa/Phòng của người tiêm khi quyền ở mức Khoa). Đặt SAU các module đó trong `AppModule`.
 */
@Module({
  imports: [IamModule, DrugModule, InventoryModule, PatientModule, VaccineModule],
  controllers: [VaccinationQueueController],
  providers: [VaccinationQueueService, VaccinationQueueRepository],
})
export class VaccinationQueueModule {}
