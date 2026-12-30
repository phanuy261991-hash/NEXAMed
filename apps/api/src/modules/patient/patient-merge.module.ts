import { Module } from '@nestjs/common';
import { PatientModule } from './patient.module';
import { AbortionRecordModule } from '../abortion-record/abortion-record.module';
import { CareEpisodeModule } from '../care-episode/care-episode.module';
import { EncounterModule } from '../encounter/encounter.module';
import { GynCareDataModule } from '../gyn-care/gyn-care-data.module';
import { PatientDocumentModule } from '../patient-document/patient-document.module';
import { BillingModule } from '../billing/billing.module';
import { VaccineModule } from '../vaccine/vaccine.module';
import { PatientWalletModule } from '../patient-wallet/patient-wallet.module';
import { PatientMergeController } from './patient-merge.controller';
import { PatientMergeService } from './patient-merge.service';

/**
 * Gộp hồ sơ trùng (S5-06, PAT-04) — module điều phối RIÊNG, không gộp vào `PatientModule` vì
 * chạm bảng `encounter` (module khác) trong CÙNG 1 transaction, đúng "chia sẻ Repository giữa
 * module trong 1 transaction" đã dùng ở `ReceptionModule` (docs/DECISIONS.md). `imports:
 * [PatientModule, EncounterModule]` để dùng `PatientRepository`/`PatientAllergenRepository`/
 * `PatientConditionRepository`/`PatientFamilyHistoryRepository` (đã export từ `PatientModule`)
 * và `EncounterRepository` (đã export từ `EncounterModule`). `BillingModule` + `VaccineModule`
 * (#341): `InvoiceRepository`/`VaccinePackRepository` để chuyển hoá đơn "Gói tiêm" + gói đã bán.
 * `PatientWalletModule`: `PatientWalletRepository` để chuyển/khoá ví tạm ứng.
 */
@Module({
  imports: [PatientModule, EncounterModule, CareEpisodeModule, AbortionRecordModule, GynCareDataModule, PatientDocumentModule, BillingModule, VaccineModule, PatientWalletModule],
  controllers: [PatientMergeController],
  providers: [PatientMergeService],
})
export class PatientMergeModule {}
