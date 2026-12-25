import { Module } from '@nestjs/common';
import { ClinicModule } from '../clinic/clinic.module';
import { DrugModule } from '../drug/drug.module';
import { IamModule } from '../iam/iam.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PatientModule } from '../patient/patient.module';
import { VaccinationInteropModule } from '../vaccination-interop/vaccination-interop.module';
import { VaccinationQueueController } from './vaccination-queue.controller';
import { VaccinationQueueRepository } from './vaccination-queue.repository';
import { VaccinationQueueService } from './vaccination-queue.service';
import { VaccinationBookService } from './vaccination-book.service';
import { VaccinationRecordController } from './vaccination-record.controller';
import { VaccinationWatchController } from './vaccination-watch.controller';
import { VaccinationWatchService } from './vaccination-watch.service';
import { VaccineModule } from './vaccine.module';

/**
 * Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b). Module lá: dùng chung `StockIssueService`/`InventoryBatchRepository` (phiếu "Xuất tiêm chủng" trừ đúng
 * lô trong CÙNG transaction), `WarehouseRepository` (kho của chi nhánh), `PatientAllergenRepository` (dị ứng), `VaccinePackRepository` (lịch mũi, cân nặng); `IamModule`
 * cho `DOCTOR_DIRECTORY_PORT` (Khoa/Phòng của người tiêm khi quyền ở mức Khoa). Đặt SAU các module đó trong `AppModule`.
 * Lát 4c: Theo dõi sau tiêm + sổ tiêm ở hồ sơ — `ClinicModule` cho `CLINIC_CONFIG_READER_PORT` (số phút theo dõi, dặn dò, "Sắp đến") và `BusinessCodeService` (số phiếu xác nhận).
 * `VaccinationInteropModule` (#353): xếp hàng gửi mũi tiêm lên hệ thống quốc gia trong cùng transaction ký mũi và đính chính.
 */
@Module({
  imports: [IamModule, ClinicModule, DrugModule, InventoryModule, PatientModule, VaccineModule, VaccinationInteropModule],
  controllers: [VaccinationQueueController, VaccinationWatchController, VaccinationRecordController],
  providers: [VaccinationQueueService, VaccinationQueueRepository, VaccinationWatchService, VaccinationBookService],
})
export class VaccinationQueueModule {}
