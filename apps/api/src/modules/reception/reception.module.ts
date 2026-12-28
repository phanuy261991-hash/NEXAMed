import { Module } from '@nestjs/common';
import { ReceptionController } from './reception.controller';
import { ReceptionService } from './reception.service';
import { ReceptionExportService } from './reception-export.service';
import { VitalSignRepository } from './vital-sign.repository';
import { EncounterServiceItemRepository } from './encounter-service-item.repository';
import { AppointmentModule } from '../appointment/appointment.module';
import { CareEpisodeModule } from '../care-episode/care-episode.module';
import { EncounterModule } from '../encounter/encounter.module';
import { BillingModule } from '../billing/billing.module';
import { PatientModule } from '../patient/patient.module';
import { ClinicModule } from '../clinic/clinic.module';
import { PatientWalletModule } from '../patient-wallet/patient-wallet.module';
import { WorkShiftAssignmentModule } from '../work-shift-assignment/work-shift-assignment.module';

/**
 * Module điều phối (Sprint 3, Tiếp nhận) — không sở hữu bảng nghiệp vụ nào của riêng nó trừ
 * `vital_sign` (`VitalSignRepository`) và `encounter_service_item` (`EncounterServiceItemRepository`,
 * docs/DECISIONS.md #080). `imports: [AppointmentModule, EncounterModule]` để dùng
 * `AppointmentRepository`/`EncounterRepository` mà 2 module đó export — cả 2 thao tác (tạo
 * encounter, cập nhật appointment) phải nằm trong CÙNG 1 transaction check-in, nên không dùng
 * port (port tự mở transaction riêng — xem docs/DECISIONS.md quyết định kiến trúc).
 * `imports: [..., BillingModule]` (Sprint 5/6, Thu ngân cơ bản) — dùng `InvoiceRepository` để tự
 * động tạo phiếu thu trong CÙNG transaction check-in/tiếp nhận trực tiếp, cùng lý do trên.
 * `imports: [..., PatientModule]` (S5-06, PAT-04) — dùng `PatientRepository` để chặn tạo `encounter`
 * mới cho hồ sơ đã bị gộp (`merged_into_id` khác null), cùng lý do trên.
 * `imports: [..., ClinicModule]` (docs/DECISIONS.md #114) — dùng `BusinessCodeService` sinh
 * `encounter_no` thay `formatDisplayCode` gọi trực tiếp trước đây.
 * `imports: [..., PatientWalletModule]` (Ví tạm ứng) — auto-deduct NGAY khi phiếu thu vừa tạo lúc
 * tiếp nhận: dùng `PatientWalletService.tryGetActiveWallet()`/`deduct()` rồi TỰ đánh dấu `invoice`
 * đã thu bằng `InvoiceRepository`/`PaymentRepository` (đã có sẵn từ `BillingModule`) trong CÙNG
 * transaction check-in/tiếp nhận trực tiếp — không đủ số dư thì bỏ qua, phiếu giữ nguyên UNPAID.
 */
@Module({
  imports: [AppointmentModule, CareEpisodeModule, EncounterModule, BillingModule, PatientModule, ClinicModule, PatientWalletModule, WorkShiftAssignmentModule],
  controllers: [ReceptionController],
  providers: [ReceptionService, ReceptionExportService, VitalSignRepository, EncounterServiceItemRepository],
})
export class ReceptionModule {}
