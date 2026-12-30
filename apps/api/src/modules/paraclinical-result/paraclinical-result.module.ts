import { Module } from '@nestjs/common';
import { CareEpisodeModule } from '../care-episode/care-episode.module';
import { ClinicModule } from '../clinic/clinic.module';
import { ClinicalOrderModule } from '../clinical-order/clinical-order.module';
import { GynCareDataModule } from '../gyn-care/gyn-care-data.module';
import { PatientModule } from '../patient/patient.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { TechnicalServiceModule } from '../technical-service/technical-service.module';
import { ImagingResultController } from './imaging-result.controller';
import { LabResultController } from './lab-result.controller';
import { ParaclinicalLookupService } from './paraclinical-lookup.service';
import { ParaclinicalResultRepository } from './paraclinical-result.repository';
import { ParaclinicalResultService } from './paraclinical-result.service';
import { PatientImagingResultsController, PatientLabResultsController } from './patient-paraclinical-results.controller';
import { PatientParaclinicalResultsService } from './patient-paraclinical-results.service';
import { SpecimenTubeController } from './specimen-tube.controller';
import { SpecimenTubeRepository } from './specimen-tube.repository';
import { SpecimenTubeService } from './specimen-tube.service';

/**
 * Cận lâm sàng GĐ4 — Hàng đợi & kết quả (docs/DECISIONS.md #212) + Lấy mẫu xét nghiệm có ống mẫu/tem mã vạch (#220). Đọc/chuyển trạng thái dòng chỉ định qua `ClinicalOrderRepository`, đọc chỉ số + khoảng tham
 * chiếu qua `TechnicalServiceRepository`, tên danh mục qua `ReferenceCatalogRepository` (đều là repository module sở hữu export, một chiều); cấu hình phòng khám qua
 * `CLINIC_CONFIG_READER_PORT` và sinh mã ống (SID) qua `BusinessCodeService` (`ClinicModule`); tên người dùng/danh sách bác sĩ duyệt qua `UserAccountRepository` (`IamModule` @Global).
 */
@Module({
  imports: [CareEpisodeModule, ClinicModule, ClinicalOrderModule, GynCareDataModule, PatientModule, ReferenceCatalogModule, TechnicalServiceModule],
  controllers: [LabResultController, ImagingResultController, SpecimenTubeController, PatientLabResultsController, PatientImagingResultsController],
  providers: [ParaclinicalResultService, ParaclinicalLookupService, PatientParaclinicalResultsService, ParaclinicalResultRepository, SpecimenTubeService, SpecimenTubeRepository],
  exports: [ParaclinicalResultRepository, ParaclinicalResultService],
})
export class ParaclinicalResultModule {}
