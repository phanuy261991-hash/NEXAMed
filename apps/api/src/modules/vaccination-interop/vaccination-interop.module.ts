import { Module } from '@nestjs/common';
import { IamModule } from '../iam/iam.module';
import { PatientModule } from '../patient/patient.module';
import { ImmunizationProfileController } from './immunization-profile.controller';
import { ImmunizationProfileService } from './immunization-profile.service';
import { VaccinationInteropController } from './vaccination-interop.controller';
import { VaccinationInteropRepository } from './vaccination-interop.repository';
import { VaccinationInteropService } from './vaccination-interop.service';
import { VaccinationSubmissionJob } from './vaccination-submission.job';
import { VaccinationSubmissionRepository } from './vaccination-submission.repository';
import { VaccinationSubmissionService } from './vaccination-submission.service';

/**
 * Liên thông Hệ thống tiêm chủng quốc gia (docs/DECISIONS.md #353). `IamModule` cho `BRANCH_DIRECTORY_PORT`, `PatientModule` cho hồ sơ bệnh nhân. `VaccinationQueueModule` import module này
 * để xếp hàng gửi trong cùng transaction ký mũi tiêm và đính chính; chiều ngược lại không có.
 */
@Module({
  imports: [IamModule, PatientModule],
  controllers: [VaccinationInteropController, ImmunizationProfileController],
  providers: [VaccinationInteropRepository, VaccinationInteropService, VaccinationSubmissionRepository, VaccinationSubmissionService, VaccinationSubmissionJob, ImmunizationProfileService],
  exports: [VaccinationSubmissionService],
})
export class VaccinationInteropModule {}
