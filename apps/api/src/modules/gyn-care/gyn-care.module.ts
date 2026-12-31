import { Module } from '@nestjs/common';
import { CareEpisodeModule } from '../care-episode/care-episode.module';
import { ClinicModule } from '../clinic/clinic.module';
import { ClinicalOrderModule } from '../clinical-order/clinical-order.module';
import { EncounterModule } from '../encounter/encounter.module';
import { InventoryModule } from '../inventory/inventory.module';
import { PatientDocumentModule } from '../patient-document/patient-document.module';
import { PatientModule } from '../patient/patient.module';
import { RestrictedDiagnosisModule } from '../restricted-diagnosis/restricted-diagnosis.module';
import { GynCareDataModule } from './gyn-care-data.module';
import { GynCareController } from './gyn-care.controller';
import { GynCareService } from './gyn-care.service';
import { GynFollowUpController } from './gyn-follow-up.controller';
import { GynFollowUpService } from './gyn-follow-up.service';
import { GynSupportService } from './gyn-support.service';
import { ProcedureRecordService } from './procedure-record.service';

/** Phụ khoa ngoài thai kỳ (gói Sản phụ khoa S7, docs/DECISIONS.md #368): tầm soát cổ tử cung, tránh thai, phiếu thủ thuật, trang Theo dõi phụ khoa. Đọc bảng của module khác qua repository họ export (#042). */
@Module({
  imports: [GynCareDataModule, PatientModule, EncounterModule, CareEpisodeModule, ClinicalOrderModule, ClinicModule, InventoryModule, PatientDocumentModule, RestrictedDiagnosisModule],
  controllers: [GynCareController, GynFollowUpController],
  providers: [GynSupportService, GynCareService, ProcedureRecordService, GynFollowUpService],
})
export class GynCareModule {}
