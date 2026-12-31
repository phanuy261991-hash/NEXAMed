import { Module } from '@nestjs/common';
import { PatientObgynHistoryRepository } from '../patient/patient-obgyn-history.repository';
import { RestrictedDiagnosisController } from './restricted-diagnosis.controller';
import { RestrictedDiagnosisRepository } from './restricted-diagnosis.repository';
import { RestrictedDiagnosisService } from './restricted-diagnosis.service';

/** Khai thẳng `PatientObgynHistoryRepository` (không trạng thái) thay vì nhập `PatientModule`: chính `PatientModule` dùng module này. */
@Module({
  controllers: [RestrictedDiagnosisController],
  providers: [RestrictedDiagnosisService, RestrictedDiagnosisRepository, PatientObgynHistoryRepository],
  exports: [RestrictedDiagnosisService],
})
export class RestrictedDiagnosisModule {}
