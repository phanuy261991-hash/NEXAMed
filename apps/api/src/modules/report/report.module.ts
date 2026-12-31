import { Module } from '@nestjs/common';
import { ClinicModule } from '../clinic/clinic.module';
import { IamModule } from '../iam/iam.module';
import { ReferenceCatalogModule } from '../reference-catalog/reference-catalog.module';
import { RestrictedDiagnosisModule } from '../restricted-diagnosis/restricted-diagnosis.module';
import { ClinicalReportController } from './clinical-report.controller';
import { ClinicalReportRepository } from './clinical-report.repository';
import { ClinicalReportService } from './clinical-report.service';
import { DailyReportController } from './daily-report.controller';
import { DailyReportRepository } from './daily-report.repository';
import { DailyReportService } from './daily-report.service';
import { DashboardController } from './dashboard.controller';
import { DashboardRepository } from './dashboard.repository';
import { DashboardService } from './dashboard.service';
import { DoctorReportController } from './doctor-report.controller';
import { DoctorReportRepository } from './doctor-report.repository';
import { DoctorReportService } from './doctor-report.service';
import { OperationsReportController } from './operations-report.controller';
import { OperationsReportRepository } from './operations-report.repository';
import { OperationsReportService } from './operations-report.service';
import { PatientReportController } from './patient-report.controller';
import { PatientReportRepository } from './patient-report.repository';
import { PatientReportService } from './patient-report.service';
import { PharmacyReportController } from './pharmacy-report.controller';
import { PharmacyReportRepository } from './pharmacy-report.repository';
import { PharmacyReportService } from './pharmacy-report.service';
import { QualityReportController } from './quality-report.controller';
import { QualityReportRepository } from './quality-report.repository';
import { QualityReportService } from './quality-report.service';
import { ServiceConsumptionReportController } from './service-consumption-report.controller';
import { ServiceConsumptionReportRepository } from './service-consumption-report.repository';
import { ServiceConsumptionReportService } from './service-consumption-report.service';
import { SystemReportController } from './system-report.controller';
import { SystemReportRepository } from './system-report.repository';
import { SystemReportService } from './system-report.service';
import { VaccinationReportController } from './vaccination-report.controller';
import { VaccinationReportRepository } from './vaccination-report.repository';
import { VaccinationReportService } from './vaccination-report.service';
import { ObgynReportController } from './obgyn-report.controller';
import { ObgynReportRepository } from './obgyn-report.repository';
import { ObgynReportService } from './obgyn-report.service';
import { RevenueReportController } from './revenue-report.controller';
import { RevenueReportRepository } from './revenue-report.repository';
import { RevenueReportService } from './revenue-report.service';

/**
 * Hệ thống báo cáo + Trang Tổng quan (docs/DECISIONS.md #279, `docs/product/reporting-plan.md`). Mô-đun ĐỌC TỔNG HỢP, không sở hữu bảng nào và không ghi dữ liệu (ngoài nhật ký xuất Excel):
 * `DashboardRepository` đọc nhiều bảng bằng SQL phẳng, mọi công thức tiền ở `@nexamed/core`. Nhập `ReferenceCatalogModule` để đọc tên "Hình thức thanh toán" qua
 * `REFERENCE_CATALOG_READER_PORT`, `ClinicModule` để đọc công tắc "hiện tiền trên Tổng quan bác sĩ" qua `CLINIC_CONFIG_READER_PORT` và tên phòng khám ở đầu Excel qua `ClinicProfileService`,
 * `IamModule` cho `DOCTOR_DIRECTORY_PORT` (tên người xuất) — không có vòng phụ thuộc. "Báo cáo ngày" (#287) dùng lại `DashboardRepository`.
 */
@Module({
  imports: [ReferenceCatalogModule, ClinicModule, IamModule, RestrictedDiagnosisModule],
  controllers: [DashboardController, DailyReportController, OperationsReportController, RevenueReportController, DoctorReportController, PharmacyReportController, ServiceConsumptionReportController, SystemReportController, PatientReportController, ClinicalReportController, QualityReportController, VaccinationReportController, ObgynReportController],
  providers: [DashboardService, DashboardRepository, DailyReportService, DailyReportRepository, OperationsReportService, OperationsReportRepository, RevenueReportService, RevenueReportRepository, DoctorReportService, DoctorReportRepository, PharmacyReportService, PharmacyReportRepository, ServiceConsumptionReportService, ServiceConsumptionReportRepository, SystemReportService, SystemReportRepository, PatientReportService, PatientReportRepository, ClinicalReportService, ClinicalReportRepository, QualityReportService, QualityReportRepository, VaccinationReportService, VaccinationReportRepository, ObgynReportService, ObgynReportRepository],
})
export class ReportModule {}
