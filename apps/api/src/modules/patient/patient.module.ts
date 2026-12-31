import { Module } from '@nestjs/common';
import { PATIENT_READER_PORT } from '@nexamed/core';
import { PatientController } from './patient.controller';
import { PatientService } from './patient.service';
import { PatientRepository } from './patient.repository';
import { PatientAllergenRepository } from './patient-allergen.repository';
import { PatientConditionRepository } from './patient-condition.repository';
import { PatientFamilyHistoryRepository } from './patient-family-history.repository';
import { PatientBirthHistoryController } from './patient-birth-history.controller';
import { PatientBirthHistoryRepository } from './patient-birth-history.repository';
import { PatientBirthHistoryService } from './patient-birth-history.service';
import { PatientObgynHistoryController } from './patient-obgyn-history.controller';
import { PatientObgynHistoryRepository } from './patient-obgyn-history.repository';
import { PatientObgynHistoryService } from './patient-obgyn-history.service';
import { PatientImmunizationProfileRepository } from './patient-immunization-profile.repository';
import { PatientInsuranceCardController } from './patient-insurance-card.controller';
import { PatientInsuranceCardRepository } from './patient-insurance-card.repository';
import { PatientInsuranceCardService } from './patient-insurance-card.service';
import { PatientReaderAdapter } from '../../infrastructure/patient/patient-reader.adapter';
import { ClinicModule } from '../clinic/clinic.module';
import { ImportAliasModule } from '../import-alias/import-alias.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { RestrictedDiagnosisModule } from '../restricted-diagnosis/restricted-diagnosis.module';
import { PatientImportController } from './patient-import.controller';
import { PatientImportService } from './patient-import.service';

/**
 * `imports: [ClinicModule]` (docs/DECISIONS.md #114) — dùng `BusinessCodeService` sinh
 * `patient_code` thay `formatDisplayCode`+`CodeSequenceRepository.next()` gọi trực tiếp trước
 * đây (`CodeSequenceRepository` vẫn đăng ký global trong `PersistenceModule`, không cần khai báo
 * riêng ở đây — chỉ `BusinessCodeService` mới cần import module).
 * `ReferenceCatalogModule` + `ImportAliasModule`: Nhập Excel Bệnh nhân (#308) tra tên → mã danh mục (Dân tộc/Quốc tịch/Nghề nghiệp) và nhớ lựa chọn ghép tên.
 * `exports: [PatientAllergenRepository, PatientConditionRepository, PatientFamilyHistoryRepository]`
 * — `EncounterModule` đọc dị nguyên (kê đơn, PRE-03), bệnh lý nền/thói quen và tiền sử gia đình
 * (màn khám, chỉ xem — Sprint 5) của bệnh nhân trong cùng transaction, cùng tinh thần
 * `EncounterRepository` được `ReceptionModule` dùng chung.
 * `PATIENT_READER_PORT` (S5-05, ADM-03) — `AuditModule` inject để resolve tên/mã hồ sơ cho nhật ký
 * hoạt động, đúng khuôn `REFERENCE_CATALOG_READER_PORT` export từ `ReferenceCatalogModule`.
 * `PatientRepository` cũng export thẳng (S5-06, PAT-04) — `PatientMergeModule` (module điều phối
 * riêng, xem `patient-merge.module.ts`) cần đọc/ghi `mergedIntoId` trong cùng transaction gộp.
 * `PatientService` export thẳng (S6-06, ADM-05) — "Xuất bệnh án PDF" ở `EncounterModule` gọi lại
 * `getPatient()` có sẵn (đủ thông tin hành chính + tiền sử ĐÃ giải mã CCCD) thay vì tự lặp lại
 * logic giải mã/lắp ráp `PatientDetail` lần thứ hai.
 * `PatientInsuranceCardService`/`PatientInsuranceCardRepository` export (S2-04, #243) — Tiếp nhận (`ReceptionModule`) chụp thẻ vào lượt khám, `EncounterModule` đọc bản chụp
 * để hiện nhãn BHYT/in; gộp hồ sơ (`PatientMergeModule`) chuyển thẻ sang hồ sơ đích — cùng tinh thần các repo dùng chung ở trên.
 */
@Module({
  imports: [ClinicModule, ReferenceCatalogModule, ImportAliasModule, RestrictedDiagnosisModule],
  // `PatientImportController` PHẢI đứng trước `PatientController` (`GET patients/import-template` không bị `:id` nuốt).
  controllers: [PatientImportController, PatientController, PatientInsuranceCardController, PatientBirthHistoryController, PatientObgynHistoryController],
  providers: [
    PatientService,
    PatientImportService,
    PatientRepository,
    PatientAllergenRepository,
    PatientConditionRepository,
    PatientFamilyHistoryRepository,
    PatientInsuranceCardRepository,
    PatientInsuranceCardService,
    PatientBirthHistoryRepository,
    PatientBirthHistoryService,
    PatientObgynHistoryRepository,
    PatientObgynHistoryService,
    PatientImmunizationProfileRepository,
    { provide: PATIENT_READER_PORT, useClass: PatientReaderAdapter },
  ],
  // `PatientBirthHistoryRepository` export (gói Nhi N1, #330) — gộp hồ sơ (`PatientMergeModule`) chuyển tiền sử sinh sang hồ sơ đích.
  // `PatientBirthHistoryService` export (#348) — bản in bệnh án một lượt khám nối tiền sử sinh vào "Tiền sử bản thân".
  // `PatientObgynHistoryRepository` + `PatientObgynHistoryService` export (#360) — gộp hồ sơ chuyển tiền sử; bản in bệnh án lấy câu tiền sử theo quyền người in.
  // `PatientImmunizationProfileRepository` export (#353) — module liên thông tiêm chủng và gộp hồ sơ dùng.
  exports: [PatientObgynHistoryRepository, PatientObgynHistoryService, PatientImmunizationProfileRepository, PatientBirthHistoryRepository, PatientBirthHistoryService, PatientService, PatientRepository, PatientAllergenRepository, PatientConditionRepository, PatientFamilyHistoryRepository, PatientInsuranceCardRepository, PatientInsuranceCardService, PATIENT_READER_PORT],
})
export class PatientModule {}
