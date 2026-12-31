import { MiddlewareConsumer, Module, NestModule, RequestMethod } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { ConfigModule } from './config/config.module';
import { PersistenceModule } from './infrastructure/persistence/persistence.module';
import { PortsModule } from './infrastructure/ports.module';
import { StorageHttpModule } from './infrastructure/storage/storage-http.module';
import { CommonModule } from './common/common.module';
import { IamModule } from './modules/iam/iam.module';
import { PatientModule } from './modules/patient/patient.module';
import { PatientDocumentModule } from './modules/patient-document/patient-document.module';
import { AbortionRecordModule } from './modules/abortion-record/abortion-record.module';
import { GynCareModule } from './modules/gyn-care/gyn-care.module';
import { CareEpisodeModule } from './modules/care-episode/care-episode.module';
import { PatientMergeModule } from './modules/patient/patient-merge.module';
import { AppointmentModule } from './modules/appointment/appointment.module';
import { ClinicModule } from './modules/clinic/clinic.module';
import { ReferenceCatalogModule } from './modules/reference-catalog/reference-catalog.module';
import { DrugInteractionModule } from './modules/drug-interaction/drug-interaction.module';
import { IngredientDoseModule } from './modules/ingredient-dose/ingredient-dose.module';
import { PregnancyDrugModule } from './modules/pregnancy-drug/pregnancy-drug.module';
import { VaccineModule } from './modules/vaccine/vaccine.module';
import { GeoModule } from './modules/geo/geo.module';
import { Icd10Module } from './modules/icd10/icd10.module';
import { RestrictedDiagnosisModule } from './modules/restricted-diagnosis/restricted-diagnosis.module';
import { EncounterModule } from './modules/encounter/encounter.module';
import { GrowthModule } from './modules/growth/growth.module';
import { ReceptionModule } from './modules/reception/reception.module';
import { AllergenModule } from './modules/allergen/allergen.module';
import { DrugModule } from './modules/drug/drug.module';
import { AdviceTemplateModule } from './modules/advice-template/advice-template.module';
import { PrescriptionInteropModule } from './modules/prescription-interop/prescription-interop.module';
import { PrescriptionInteropSourceModule } from './modules/encounter/prescription-interop-source.module';
import { PrintTemplateModule } from './modules/print-template/print-template.module';
import { TechnicalServiceModule } from './modules/technical-service/technical-service.module';
import { PricingModule } from './modules/pricing/pricing.module';
import { ClinicalOrderModule } from './modules/clinical-order/clinical-order.module';
import { ClinicalOrderCancellationModule } from './modules/clinical-order/clinical-order-cancellation.module';
import { VaccinePackBillingModule } from './modules/vaccine/vaccine-pack-billing.module';
import { VaccinationBookReaderModule } from './modules/vaccine/vaccination-book-reader.module';
import { VaccineAppointmentSyncModule } from './modules/vaccine/vaccine-appointment-sync.module';
import { VaccineAppointmentBookingModule } from './modules/appointment/vaccine-appointment-booking.module';
import { MaternityPackCoreModule } from './modules/maternity-pack/maternity-pack-core.module';
import { MaternityPackModule } from './modules/maternity-pack/maternity-pack.module';
import { VaccinePackSaleModule } from './modules/vaccine/vaccine-pack-sale.module';
import { VaccinationOrderEncounterModule, VaccinationOrderModule } from './modules/vaccine/vaccination-order.module';
import { VaccinationInteropModule } from './modules/vaccination-interop/vaccination-interop.module';
import { VaccinationQueueModule } from './modules/vaccine/vaccination-queue.module';
import { VaccinePlanModule } from './modules/vaccine/vaccine-plan.module';
import { ParaclinicalProgressReaderModule } from './modules/clinical-order/paraclinical-progress-reader.module';
import { ServiceConsumptionDeclineModule } from './modules/inventory/service-consumption-decline.module';
import { EncounterBillingReaderModule } from './modules/billing/encounter-billing-reader.module';
import { ParaclinicalResultModule } from './modules/paraclinical-result/paraclinical-result.module';
import { LabPartnerModule } from './modules/lab-partner/lab-partner.module';
import { ParaclinicalResultsReaderModule } from './modules/paraclinical-result/paraclinical-results-reader.module';
import { PricingPortModule } from './modules/pricing/pricing-port.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { StockAvailabilityModule } from './modules/inventory/stock-availability.module';
import { DoseRulesReaderModule } from './modules/drug/dose-rules-reader.module';
import { BillingModule } from './modules/billing/billing.module';
import { AuditModule } from './modules/audit/audit.module';
import { DoctorAvailabilityModule } from './modules/doctor-availability/doctor-availability.module';
import { DoctorShiftClosureModule } from './modules/doctor-availability/doctor-shift-closure.module';
import { WorkShiftAssignmentModule } from './modules/work-shift-assignment/work-shift-assignment.module';
import { LeaveRequestModule } from './modules/leave-request/leave-request.module';
import { ShiftSwapModule } from './modules/shift-swap/shift-swap.module';
import { LeaveReaderModule } from './modules/leave-request/leave-reader.module';
import { AppointmentImpactReaderModule } from './modules/appointment/appointment-impact-reader.module';
import { CashierShiftModule } from './modules/cashier-shift/cashier-shift.module';
import { CashBookModule } from './modules/cash-book/cash-book.module';
import { ReportModule } from './modules/report/report.module';
import { CashBookReportModule } from './modules/cash-book/cash-book-report.module';
import { FollowUpModule } from './modules/follow-up/follow-up.module';
import { PatientWalletModule } from './modules/patient-wallet/patient-wallet.module';
import { SupplierDebtModule } from './modules/supplier-debt/supplier-debt.module';
import { HealthModule } from './modules/health/health.module';
import { SystemModule } from './modules/system/system.module';
import { BackupStatusModule } from './modules/backup-status/backup-status.module';
import { BackupConfigModule } from './modules/backup-config/backup-config.module';
import { SoftwareUpdateModule } from './modules/software-update/software-update.module';
import { TenantContextModule } from './modules/tenant-context/tenant-context.module';
import { TenantModuleModule } from './modules/tenant-module/tenant-module.module';
import { PlatformModule } from './modules/platform/platform.module';
import { IdempotencyModule } from './modules/idempotency/idempotency.module';
import { EncryptionKeyModule } from './modules/encryption-key/encryption-key.module';
import { TenantContextMiddleware } from './common/tenant-context.middleware';

@Module({
  imports: [
    ScheduleModule.forRoot(),
    ConfigModule,
    PersistenceModule,
    PortsModule,
    StorageHttpModule,
    CommonModule,
    IamModule,
    PatientModule,
    PatientDocumentModule,
    PatientMergeModule,
    CareEpisodeModule,
    AbortionRecordModule,
    GynCareModule,
    AppointmentModule,
    ClinicModule,
    ReferenceCatalogModule,
    DrugInteractionModule,
    IngredientDoseModule,
    PregnancyDrugModule,
    VaccineModule,
    GeoModule,
    Icd10Module,
    RestrictedDiagnosisModule,
    AllergenModule,
    DrugModule,
    AdviceTemplateModule,
    PrescriptionInteropModule,
    // Liên thông đơn thuốc GĐ3 — `@Global()` bind `INTEROP_SUBMISSION_SOURCE_PORT` (dữ liệu để gửi đơn) cho module liên thông; cùng khuôn `StockAvailabilityModule`.
    PrescriptionInteropSourceModule,
    PrintTemplateModule,
    TechnicalServiceModule,
    PricingModule,
    // Cận lâm sàng GĐ2 — `@Global()` bind `PRICING_PORT` cho `InventoryModule` (tính giá thuốc theo bảng giá có thời hạn).
    // Đặt TRƯỚC `InventoryModule` (nơi tiêu thụ token qua @Inject), SAU `DrugModule`/`PricingModule` mà nó phụ thuộc.
    PricingPortModule,
    InventoryModule,
    // Kho Thuốc GĐ5 — `@Global()`, tự `imports: [InventoryModule]` (đã import ở dòng trên nên
    // module thật sự đã load xong, tránh lặp lại vấn đề require()-cycle từng gặp ở `InventoryModule`).
    // Đặt SAU `InventoryModule`, TRƯỚC `EncounterModule` (nơi tiêu thụ token qua @Inject).
    StockAvailabilityModule,
    // Kiểm soát liều (#334) — `@Global()` bind `DOSE_RULES_READER_PORT` cho `EncounterModule`; cùng khuôn trên, đặt SAU `DrugModule`, TRƯỚC `EncounterModule`.
    DoseRulesReaderModule,
    // Cận lâm sàng — `@Global()` bind `PARACLINICAL_RESULTS_READER_PORT` cho `EncounterModule` (kết quả đã duyệt vào bệnh án PDF); cùng khuôn `StockAvailabilityModule`.
    ParaclinicalResultsReaderModule,
    // Huỷ lượt khám → đóng dòng chỉ định chưa bắt đầu (#219) — `@Global()`, cùng khuôn trên.
    ClinicalOrderCancellationModule,
    // Gói thai sản (#369): lõi `@Global()` cho Thu ngân, Tiếp nhận, Chỉ định, Lượt khám.
    MaternityPackCoreModule,
    VaccinePackBillingModule,
    // Số mũi đã tiêm cho bản in bệnh án (#348) — `@Global()` bind `VACCINATION_BOOK_READER_PORT`.
    VaccinationBookReaderModule,
    VaccineAppointmentSyncModule,
    VaccineAppointmentBookingModule,
    // Chỉ định tiêm (#341 lát 4a) — `@Global()` bind `VACCINATION_ORDER_ENCOUNTER_PORT` cho Hoàn tất/Huỷ khám.
    VaccinationOrderEncounterModule,
    // Bỏ dịch vụ ở quầy thu ngân → xử lý vật tư tiêu hao đã ghi (#297 GĐ4) — `@Global()`, cùng khuôn trên.
    ServiceConsumptionDeclineModule,
    ParaclinicalProgressReaderModule,
    EncounterBillingReaderModule,
    EncounterModule,
    GrowthModule,
    BillingModule,
    // Bán gói tiêm (#341 mục 5a) — module điều phối, đặt SAU `BillingModule`/`PatientModule`/`VaccineModule` mà nó import.
    VaccinePackSaleModule,
    VaccinationOrderModule,
    // Hàng đợi tiêm + Ghi mũi tiêm (#341 lát 4b) — module lá, SAU `InventoryModule`/`DrugModule`/`PatientModule`/`VaccineModule` mà nó import.
    VaccinationInteropModule,
    VaccinationQueueModule,
    // Kế hoạch vắc-xin (#345).
    VaccinePlanModule,
    ClinicalOrderModule,
    MaternityPackModule,
    ParaclinicalResultModule,
    LabPartnerModule,
    ReceptionModule,
    AuditModule,
    DoctorAvailabilityModule,
    DoctorShiftClosureModule,
    WorkShiftAssignmentModule,
    // "Đơn xin nghỉ" (#224) — 2 module `@Global()` bind port đọc 2 chiều (nghỉ → Lịch hẹn, Lịch hẹn → đơn nghỉ), cùng khuôn `ParaclinicalProgressReaderModule`.
    LeaveRequestModule,
    LeaveReaderModule,
    AppointmentImpactReaderModule,
    ShiftSwapModule,
    CashierShiftModule,
    CashBookModule,
    CashBookReportModule,
    FollowUpModule,
    // Hệ thống báo cáo + Trang Tổng quan (#279) — mô-đun đọc tổng hợp.
    ReportModule,
    PatientWalletModule,
    SupplierDebtModule,
    HealthModule,
    SystemModule,
    BackupStatusModule,
    BackupConfigModule,
    SoftwareUpdateModule,
    TenantContextModule,
    TenantModuleModule,
    PlatformModule,
    // Chống ghi trùng khi mạng đứt giữa chừng (#257) — interceptor toàn cục, phủ mọi POST có header `Idempotency-Key`.
    IdempotencyModule,
    // Kiểm tra khoá mã hoá hệ thống có khớp dữ liệu không (#262) — `@Global()` bind `ENCRYPTION_KEY_GUARD_PORT` cho mọi module ghi trường mã hoá.
    EncryptionKeyModule,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(TenantContextMiddleware).forRoutes({ path: '{*splat}', method: RequestMethod.ALL });
  }
}