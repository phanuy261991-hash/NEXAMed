import { Module } from '@nestjs/common';
import { ENCOUNTER_READER_PORT } from '@nexamed/core';
import { PatientModule } from '../patient/patient.module';
import { CareEpisodeRepository } from '../care-episode/care-episode.repository';
import { VitalSignRepository } from '../reception/vital-sign.repository';
import { ClinicModule } from '../clinic/clinic.module';
import { BillingModule } from '../billing/billing.module';
import { PrintTemplateModule } from '../print-template/print-template.module';
import { GeoModule } from '../geo/geo.module';
import { WorkShiftAssignmentModule } from '../work-shift-assignment/work-shift-assignment.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { DrugInteractionModule } from '../drug-interaction/drug-interaction.module';
import { PregnancyDrugModule } from '../pregnancy-drug/pregnancy-drug.module';
import { PregnancyDrugCheckService } from './pregnancy-drug-check.service';
import { PregnancyStatusRepository } from './pregnancy-status.repository';
import { PrescriptionInteropModule } from '../prescription-interop/prescription-interop.module';
import { GynCareDataModule } from '../gyn-care/gyn-care-data.module';
import { RestrictedDiagnosisModule } from '../restricted-diagnosis/restricted-diagnosis.module';
import { EncounterController } from './encounter.controller';
import { CurrentMedicationController } from './current-medication.controller';
import { CurrentMedicationService } from './current-medication.service';
import { PatientExternalMedicationRepository } from './patient-external-medication.repository';
import { EncounterService } from './encounter.service';
import { EncounterRepository } from './encounter.repository';
import { DiagnosisRepository } from './diagnosis.repository';
import { ClinicalNoteRepository } from './clinical-note.repository';
import { TreatmentPlanRepository } from './treatment-plan.repository';
import { GynecologicalExamController } from './gynecological-exam.controller';
import { GynecologicalExamRepository } from './gynecological-exam.repository';
import { GynecologicalExamService } from './gynecological-exam.service';
import { AntenatalExamController } from './antenatal-exam.controller';
import { AntenatalExamRepository } from './antenatal-exam.repository';
import { AntenatalExamService } from './antenatal-exam.service';
import { AntenatalScheduleController } from './antenatal-schedule.controller';
import { AntenatalScheduleRepository } from './antenatal-schedule.repository';
import { AntenatalScheduleService } from './antenatal-schedule.service';
import { PregnancyFollowUpController } from './pregnancy-follow-up.controller';
import { PregnancyFollowUpRepository } from './pregnancy-follow-up.repository';
import { PregnancyFollowUpService } from './pregnancy-follow-up.service';
import { PostpartumExamController } from './postpartum-exam.controller';
import { PostpartumExamRepository } from './postpartum-exam.repository';
import { PostpartumExamService } from './postpartum-exam.service';
import { PostpartumFollowUpRepository } from './postpartum-follow-up.repository';
import { PostpartumFollowUpService } from './postpartum-follow-up.service';
import { AntenatalRegisterController } from './antenatal-register.controller';
import { AntenatalRegisterRepository } from './antenatal-register.repository';
import { AntenatalRegisterService } from './antenatal-register.service';
import { NarcoticCommitmentRepository } from './narcotic-commitment.repository';
import { NarcoticCommitmentService } from './narcotic-commitment.service';
import { PrescriptionRepository } from './prescription.repository';
import { DiagnosisSuggestionService } from './diagnosis-suggestion.service';
import { Icd10SuggestionRepository } from './icd10-suggestion.repository';
import { EncounterInteropInfoRepository } from './encounter-interop-info.repository';
import { EncounterInteropInfoService } from './encounter-interop-info.service';
import { PrescriptionInteropDataService } from './prescription-interop-data.service';
import { EncounterReaderAdapter } from '../../infrastructure/encounter/encounter-reader.adapter';

/**
 * `exports: [EncounterRepository]` — `ReceptionModule` dùng chung trong transaction check-in (xem
 * docs/DECISIONS.md). `imports: [PatientModule]` (Sprint 4, kê đơn) — đọc `PatientAllergenRepository`
 * trong cùng transaction để tính cảnh báo dị ứng (PRE-03), cùng tinh thần chia sẻ Repository đã có.
 * `imports: [..., ClinicModule]` (Thu ngân cơ bản, Sprint 5/6) — inject `CLINIC_CONFIG_READER_PORT`
 * (`getDeferredPaymentEnabled`) để gate "Bắt đầu khám"/"Nhận ca" theo trạng thái thanh toán, cùng
 * mẫu `AppointmentModule` đã dùng port này từ S2-09.
 * `imports: [..., BillingModule]` (#085, huỷ lượt khám + hoàn tiền) — dùng chung `InvoiceRepository`
 * trong CÙNG transaction huỷ lượt khám để đóng phiếu thu chưa thu đúng lúc, đúng "chia sẻ
 * Repository giữa module trong 1 transaction" (`docs/DECISIONS.md` #042).
 * `ENCOUNTER_READER_PORT` (S5-05, ADM-03) — `AuditModule` inject để resolve mã lượt khám + bệnh
 * nhân cho nhật ký hoạt động, đúng khuôn `PATIENT_READER_PORT` export từ `PatientModule`.
 * `exports: [..., PrescriptionRepository]` — "Đóng ca hôm nay" (popup tổng hợp) cần đếm đơn thuốc
 * đã ký hôm nay của bác sĩ, `DoctorAvailabilityModule` đã `imports: [EncounterModule]` sẵn (dùng
 * chung `EncounterRepository`) nên dùng chung luôn `PrescriptionRepository`, đúng tiền lệ #042.
 * `imports: [..., GeoModule]` (S6-06, ADM-05) — "Xuất bệnh án PDF" tra tên Tỉnh/Phường-Xã theo mã
 * để in địa chỉ đầy đủ (`patient.address` chỉ lưu mã, xem `GeoRepository.findProvincesByCodes()`).
 * `exports: [..., PrescriptionRepository]` cũng phục vụ `InventoryModule` (Kho Thuốc GĐ3, #163) —
 * `StockIssueService` dùng chung để đọc/validate đơn thuốc lúc "Phát thuốc". Chiều phụ thuộc CHỈ
 * MỘT phía (`InventoryModule → EncounterModule`, import thường không cần `forwardRef`) — module này
 * KHÔNG import `InventoryModule` (đã bỏ cùng lúc gỡ "Tự động phát thuốc lúc ký đơn", #165).
 * `exports: [..., DiagnosisRepository]` — "Mã đơn thuốc thật" (#169) — `StockIssueService` đọc
 * chẩn đoán chính để hiện ở khối thông tin màn "Phát thuốc", cùng tiền lệ chia sẻ Repository đã có
 * với `PrescriptionRepository` ở trên (không cần port riêng cho một lệnh đọc đơn giản).
 * Kho Thuốc GĐ5 (cảnh báo/chặn kê vượt tồn) — `EncounterService` inject `STOCK_AVAILABILITY_PORT`
 * (packages/core) qua `@Inject()` thẳng token, KHÔNG thêm `InventoryModule`/`StockAvailabilityModule`
 * vào `imports` ở trên — giữ đúng nguyên tắc một chiều đã ghi. `StockAvailabilityModule` (module
 * `inventory`) đăng ký token này dạng `@Global()`, tự `imports: [InventoryModule]` phía nó.
 * `imports: [..., DrugInteractionModule]` (#338) — kiểm tương tác thuốc đọc quy tắc đang bật bằng `DrugInteractionRepository` TRONG transaction của đơn thuốc (chỉ đọc, không port).
 * Liên thông đơn thuốc quốc gia GĐ3 (#242): `imports: [..., PrescriptionInteropModule]` — xếp đơn vào hàng chờ gửi TRONG transaction ký/đính chính (dùng chung `PrescriptionSubmissionRepository`, đúng tiền lệ #042)
 * và đọc công tắc liên thông; `ReferenceCatalogModule` cho `REFERENCE_CATALOG_READER_PORT` (tên đơn vị tính). Chiều ngược (module liên thông cần dữ liệu lượt khám để gửi) đi qua
 * `INTEROP_SUBMISSION_SOURCE_PORT` do `PrescriptionInteropSourceModule` (@Global) cung cấp từ `PrescriptionInteropDataService` (export ở đây).
 */
@Module({
  imports: [PatientModule, ClinicModule, BillingModule, GeoModule, PrintTemplateModule, WorkShiftAssignmentModule, ReferenceCatalogModule, PrescriptionInteropModule, DrugInteractionModule, PregnancyDrugModule, RestrictedDiagnosisModule, GynCareDataModule],
  controllers: [EncounterController, CurrentMedicationController, GynecologicalExamController, AntenatalExamController, AntenatalScheduleController, PregnancyFollowUpController, PostpartumExamController, AntenatalRegisterController],
  providers: [
    EncounterService,
    PregnancyDrugCheckService,
    PregnancyStatusRepository,
    EncounterRepository,
    DiagnosisRepository,
    ClinicalNoteRepository,
    TreatmentPlanRepository,
    GynecologicalExamRepository,
    GynecologicalExamService,
    AntenatalExamRepository,
    AntenatalExamService,
    AntenatalScheduleRepository,
    AntenatalScheduleService,
    PregnancyFollowUpRepository,
    PregnancyFollowUpService,
    PostpartumExamRepository,
    PostpartumExamService,
    PostpartumFollowUpRepository,
    PostpartumFollowUpService,
    AntenatalRegisterRepository,
    AntenatalRegisterService,
    PrescriptionRepository,
    NarcoticCommitmentRepository,
    NarcoticCommitmentService,
    PatientExternalMedicationRepository,
    CurrentMedicationService,
    DiagnosisSuggestionService,
    Icd10SuggestionRepository,
    EncounterInteropInfoRepository,
    EncounterInteropInfoService,
    PrescriptionInteropDataService,
    // Bảng `vital_sign` của module `reception`: bổ sung cân nặng khi ký đơn cho trẻ (TT 26/2025) phải cùng transaction với địa chỉ và đơn nháp. Lớp không trạng thái, khai lại ở đây để không import vòng ReceptionModule.
    VitalSignRepository,
    // Dòng "Tuổi thai" trên đơn thuốc (#361). Cùng lý do: `CareEpisodeModule` đã import module này.
    CareEpisodeRepository,
    { provide: ENCOUNTER_READER_PORT, useClass: EncounterReaderAdapter },
  ],
  exports: [EncounterRepository, PrescriptionRepository, PatientExternalMedicationRepository, DiagnosisRepository, GynecologicalExamRepository, PostpartumExamService, ENCOUNTER_READER_PORT, PrescriptionInteropDataService],
})
export class EncounterModule {}
