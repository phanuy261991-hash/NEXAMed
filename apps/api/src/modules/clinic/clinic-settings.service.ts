import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import {
  CashierDrawerSeparateRequiresMultiCashierError,
  DEFAULT_PRESCRIPTION_KIND_MAPPING,
  SoloClinicWorkflowConflictsWithMultiCashierError,
  VACCINE_APPOINTMENT_SYNC_PORT,
  type ClinicConfigReaderPort,
  type VaccineAppointmentSyncPort,
  type PrescriptionKindMapping,
} from '@nexamed/core';
import type { ClinicSettings, PrescriptionKindMappingResponse, UpdateClinicSettingsRequest, UpdatePrescriptionKindMappingRequest } from '@nexamed/shared';
import { UnitOfWorkService } from '../../infrastructure/persistence/unit-of-work.service';
import { writeAuditLog } from '../../infrastructure/persistence/audit-log.helper';
import type { RequestMeta } from '../../common/request-meta';
import { ClinicSettingsRepository } from './clinic-settings.repository';
import { DoctorRoomSessionRepository } from './doctor-room-session.repository';

/**
 * Cấu hình phòng khám (S2-07, ADM-02 — trừ mẫu in) — module `clinic`. Cũng hiện thực
 * `ClinicConfigReaderPort` (S2-09, `getScheduleConfig` gọi thẳng `getSettings` đã có — cùng shape,
 * chỉ đổi tên phương thức cho khớp interface port; `getTodayDoctorRoomAssignments`, #054, cùng lý
 * do — bridge duy nhất để `AppointmentModule` đọc dữ liệu thuộc `clinic` mà không tự import thẳng
 * module này, .claude/docs/coding-standards.md).
 */
@Injectable()
export class ClinicSettingsService implements ClinicConfigReaderPort {
  constructor(
    private readonly unitOfWork: UnitOfWorkService,
    private readonly clinicSettingsRepository: ClinicSettingsRepository,
    private readonly doctorRoomSessionRepository: DoctorRoomSessionRepository,
    @Inject(VACCINE_APPOINTMENT_SYNC_PORT) private readonly vaccineAppointmentSync: VaccineAppointmentSyncPort,
  ) {}

  async getSettings(tenantId: string): Promise<ClinicSettings> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const [
        businessHours,
        slotDurationMinutes,
        deferredPaymentEnabled,
        packageDeclineMode,
        overdueWaitWarningMinutes,
        noShowAutoEnabled,
        noShowThresholdMinutes,
        allowEmergencyEndShift,
        allowReceptionistEndShift,
        requirePreviousShiftClosed,
        blockBookingOutsideWorkShiftEnabled,
        blockBookingWhenNoShiftEnabled,
        minWeeklyDaysOff,
        allowStaffSelfScheduleEnabled,
        workShiftAssignmentLockGraceDays,
        cashierShiftBlindCloseEnabled,
        cashierShiftRequiredEnabled,
        cashierShiftMultiCashierEnabled,
        cashVoucherApprovalEnabled,
        cashierDrawerSeparateEnabled,
        sidebarAutoCollapseEnabled,
        walletMixedPaymentEnabled,
        soloClinicWorkflowEnabled,
        expiryWarningDays,
        pharmacySeparateInvoiceEnabled,
        pharmacyStockTrackingEnabled,
        prescriptionStockBlockEnabled,
        prescriptionSplitBlockEnabled,
        medicationGuideEnabled,
        prescriptionDoseControlEnabled,
        prescriptionDoseBlockEnabled,
        prescriptionInteractionControlEnabled,
        prescriptionInteractionBlockEnabled,
        prescriptionInteractionCurrentMedsEnabled,
        prescriptionPregnancyControlEnabled,
        prescriptionPregnancyBlockEnabled,
        prescriptionPregnancyCurrentMedsEnabled,
        allowFreeTextPrescriptionEnabled,
        paraclinicalBeforePaymentEnabled,
        specimenScanRequired,
        icd10SuggestionEnabled,
        icd10SuggestionLearningEnabled,
        insuranceEnabled,
        followUpEnabled,
        appointmentCreatorScopeEnabled,
        doctorDashboardMoneyEnabled,
        labPartnerEnabled,
        stockRequestEnabled,
        patientDocumentsEnabled,
        dicomEnabled,
        adultNationalIdRequired,
        receptionInfantPrioritySuggestionEnabled,
        purchaseOrderSettings,
        vaccinationSettings,
        maternityPackSettings,
        epdsSettings,
      ] = await Promise.all([
        this.clinicSettingsRepository.getBusinessHours(tx, tenantId),
        this.clinicSettingsRepository.getSlotDurationMinutes(tx, tenantId),
        this.clinicSettingsRepository.getDeferredPaymentEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPackageDeclineMode(tx, tenantId),
        this.clinicSettingsRepository.getOverdueWaitWarningMinutes(tx, tenantId),
        this.clinicSettingsRepository.getNoShowAutoEnabled(tx, tenantId),
        this.clinicSettingsRepository.getNoShowThresholdMinutes(tx, tenantId),
        this.clinicSettingsRepository.getAllowEmergencyEndShift(tx, tenantId),
        this.clinicSettingsRepository.getAllowReceptionistEndShift(tx, tenantId),
        this.clinicSettingsRepository.getRequirePreviousShiftClosed(tx, tenantId),
        this.clinicSettingsRepository.getBlockBookingOutsideWorkShiftEnabled(tx, tenantId),
        this.clinicSettingsRepository.getBlockBookingWhenNoShiftEnabled(tx, tenantId),
        this.clinicSettingsRepository.getMinWeeklyDaysOff(tx, tenantId),
        this.clinicSettingsRepository.getAllowStaffSelfScheduleEnabled(tx, tenantId),
        this.clinicSettingsRepository.getWorkShiftAssignmentLockGraceDays(tx, tenantId),
        this.clinicSettingsRepository.getCashierShiftBlindCloseEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashierShiftRequiredEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashierShiftMultiCashierEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashVoucherApprovalEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashierDrawerSeparateEnabled(tx, tenantId),
        this.clinicSettingsRepository.getSidebarAutoCollapseEnabled(tx, tenantId),
        this.clinicSettingsRepository.getWalletMixedPaymentEnabled(tx, tenantId),
        this.clinicSettingsRepository.getSoloClinicWorkflowEnabled(tx, tenantId),
        this.clinicSettingsRepository.getExpiryWarningDays(tx, tenantId),
        this.clinicSettingsRepository.getPharmacySeparateInvoiceEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPharmacyStockTrackingEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionStockBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionSplitBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getMedicationGuideEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionDoseControlEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionDoseBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionInteractionControlEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionInteractionBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionInteractionCurrentMedsEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionPregnancyControlEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionPregnancyBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionPregnancyCurrentMedsEnabled(tx, tenantId),
        this.clinicSettingsRepository.getAllowFreeTextPrescriptionEnabled(tx, tenantId),
        this.clinicSettingsRepository.getParaclinicalBeforePaymentEnabled(tx, tenantId),
        this.clinicSettingsRepository.getSpecimenScanRequired(tx, tenantId),
        this.clinicSettingsRepository.getIcd10SuggestionEnabled(tx, tenantId),
        this.clinicSettingsRepository.getIcd10SuggestionLearningEnabled(tx, tenantId),
        this.clinicSettingsRepository.getInsuranceEnabled(tx, tenantId),
        this.clinicSettingsRepository.getFollowUpEnabled(tx, tenantId),
        this.clinicSettingsRepository.getAppointmentCreatorScopeEnabled(tx, tenantId),
        this.clinicSettingsRepository.getDoctorDashboardMoneyEnabled(tx, tenantId),
        this.clinicSettingsRepository.getLabPartnerEnabled(tx, tenantId),
        this.clinicSettingsRepository.getStockRequestEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPatientDocumentsEnabled(tx, tenantId),
        this.clinicSettingsRepository.getDicomEnabled(tx, tenantId),
        this.clinicSettingsRepository.getAdultNationalIdRequired(tx, tenantId),
        this.clinicSettingsRepository.getReceptionInfantPrioritySuggestionEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPurchaseOrderSettings(tx, tenantId),
        this.clinicSettingsRepository.getVaccinationSettings(tx, tenantId),
        this.clinicSettingsRepository.getMaternityPackSettings(tx, tenantId),
        this.clinicSettingsRepository.getEpdsSettings(tx, tenantId),
      ]);
      return {
        businessHours,
        slotDurationMinutes,
        deferredPaymentEnabled,
        packageDeclineMode,
        overdueWaitWarningMinutes,
        noShowAutoEnabled,
        noShowThresholdMinutes,
        allowEmergencyEndShift,
        allowReceptionistEndShift,
        requirePreviousShiftClosed,
        blockBookingOutsideWorkShiftEnabled,
        blockBookingWhenNoShiftEnabled,
        minWeeklyDaysOff,
        allowStaffSelfScheduleEnabled,
        workShiftAssignmentLockGraceDays,
        cashierShiftBlindCloseEnabled,
        cashierShiftRequiredEnabled,
        cashierShiftMultiCashierEnabled,
        cashVoucherApprovalEnabled,
        cashierDrawerSeparateEnabled,
        sidebarAutoCollapseEnabled,
        walletMixedPaymentEnabled,
        soloClinicWorkflowEnabled,
        expiryWarningDays,
        pharmacySeparateInvoiceEnabled,
        pharmacyStockTrackingEnabled,
        prescriptionStockBlockEnabled,
        prescriptionSplitBlockEnabled,
        medicationGuideEnabled,
        prescriptionDoseControlEnabled,
        prescriptionDoseBlockEnabled,
        prescriptionInteractionControlEnabled,
        prescriptionInteractionBlockEnabled,
        prescriptionInteractionCurrentMedsEnabled,
        prescriptionPregnancyControlEnabled,
        prescriptionPregnancyBlockEnabled,
        prescriptionPregnancyCurrentMedsEnabled,
        allowFreeTextPrescriptionEnabled,
        paraclinicalBeforePaymentEnabled,
        specimenScanRequired,
        icd10SuggestionEnabled,
        icd10SuggestionLearningEnabled,
        insuranceEnabled,
        followUpEnabled,
        appointmentCreatorScopeEnabled,
        doctorDashboardMoneyEnabled,
        labPartnerEnabled,
        stockRequestEnabled,
        patientDocumentsEnabled,
        dicomEnabled,
        adultNationalIdRequired,
        receptionInfantPrioritySuggestionEnabled,
        ...purchaseOrderSettings,
        ...vaccinationSettings,
        ...maternityPackSettings,
        ...epdsSettings,
      };
    });
  }

  /** `ClinicConfigReaderPort` (Kho Thuốc GĐ3, #163) — module `inventory` đọc qua port này (không có endpoint tự-phục vụ, chỉ backend rẽ nhánh lúc tạo Phiếu xuất kho). */
  getPharmacySeparateInvoiceEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getPharmacySeparateInvoiceEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPharmacySeparateInvoiceEnabled(tx, tenantId));
  }

  /** `GET /clinic-settings/solo-clinic-workflow-enabled` — chiếu tối thiểu tự-phục vụ, xem comment ở `packages/shared/src/clinic.ts`. */
  getSoloClinicWorkflowEnabled(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getSoloClinicWorkflowEnabled(tx, tenantId));
  }

  /** `GET /clinic-settings/sidebar-auto-collapse-enabled` — chiếu tối thiểu tự-phục vụ, xem comment ở `packages/shared/src/clinic.ts`. */
  getSidebarAutoCollapseEnabled(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getSidebarAutoCollapseEnabled(tx, tenantId));
  }

  /** `GET /clinic-settings/cashier-shift-blind-close-enabled` — chiếu tối thiểu tự-phục vụ, xem comment ở `packages/shared/src/clinic.ts`. */
  getCashierShiftBlindCloseEnabled(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getCashierShiftBlindCloseEnabled(tx, tenantId));
  }

  /** `GET /clinic-settings/cashier-shift-required-enabled` — chiếu tối thiểu tự-phục vụ, xem comment ở `packages/shared/src/clinic.ts`. */
  getCashierShiftRequiredEnabled(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getCashierShiftRequiredEnabled(tx, tenantId));
  }

  /** `GET /clinic-settings/wallet-mixed-payment-enabled` — chiếu tối thiểu tự-phục vụ, xem comment ở `packages/shared/src/clinic.ts`. */
  getWalletMixedPaymentEnabledStatus(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getWalletMixedPaymentEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Đa thu ngân") — module `cashier-shift` đọc qua port này (không có endpoint tự-phục vụ, chỉ backend rẽ nhánh). */
  getCashierShiftMultiCashierEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getCashierShiftMultiCashierEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getCashierShiftMultiCashierEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Thu chi tại quầy" GĐ1) — module `cash-book` đọc qua port này (không có endpoint tự-phục vụ, chỉ backend rẽ nhánh khi lập phiếu chi). */
  getCashVoucherApprovalEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getCashVoucherApprovalEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getCashVoucherApprovalEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Thủ quỹ riêng", Sổ quỹ & Thu chi GĐ2) — module `cashier-shift` đọc qua port này (không có endpoint tự-phục vụ, chỉ backend rẽ nhánh lúc mở/chốt ca). */
  getCashierDrawerSeparateEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getCashierDrawerSeparateEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getCashierDrawerSeparateEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Cấu hình chung", "Đăng ký ca làm việc") — xem comment ở khai báo class. */
  getAllowStaffSelfScheduleEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getAllowStaffSelfScheduleEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getAllowStaffSelfScheduleEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Khoá bảng ca" theo tháng) — xem comment ở khai báo class. */
  getWorkShiftAssignmentLockGraceDays(tenantId: string): ReturnType<ClinicConfigReaderPort['getWorkShiftAssignmentLockGraceDays']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getWorkShiftAssignmentLockGraceDays(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — xem comment ở khai báo class. */
  getScheduleConfig(tenantId: string): ReturnType<ClinicConfigReaderPort['getScheduleConfig']> {
    return this.getSettings(tenantId);
  }

  /** `ClinicConfigReaderPort` (#054) — xem comment ở khai báo class. */
  getTodayDoctorRoomAssignments(tenantId: string, branchId: string): ReturnType<ClinicConfigReaderPort['getTodayDoctorRoomAssignments']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.doctorRoomSessionRepository.listActiveForTenantToday(tx, tenantId, branchId));
  }

  /** `ClinicConfigReaderPort` (Thu ngân cơ bản, Sprint 5/6) — xem comment ở khai báo class. */
  getDeferredPaymentEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getDeferredPaymentEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getDeferredPaymentEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` (#280) — xem comment ở khai báo class. */
  getPackageDeclineMode(tenantId: string): ReturnType<ClinicConfigReaderPort['getPackageDeclineMode']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPackageDeclineMode(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` (S5-07, APP-05) — xem comment ở khai báo class. */
  getNoShowConfig(tenantId: string): ReturnType<ClinicConfigReaderPort['getNoShowConfig']> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const [enabled, thresholdMinutes] = await Promise.all([
        this.clinicSettingsRepository.getNoShowAutoEnabled(tx, tenantId),
        this.clinicSettingsRepository.getNoShowThresholdMinutes(tx, tenantId),
      ]);
      return { enabled, thresholdMinutes };
    });
  }

  /** `ClinicConfigReaderPort` ("Tạm nghỉ / Đóng ca") — xem comment ở khai báo class. */
  getDoctorAvailabilityPolicy(tenantId: string): ReturnType<ClinicConfigReaderPort['getDoctorAvailabilityPolicy']> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const [allowEmergencyEndShift, allowReceptionistEndShift] = await Promise.all([
        this.clinicSettingsRepository.getAllowEmergencyEndShift(tx, tenantId),
        this.clinicSettingsRepository.getAllowReceptionistEndShift(tx, tenantId),
      ]);
      return { allowEmergencyEndShift, allowReceptionistEndShift };
    });
  }

  /** `ClinicConfigReaderPort` — công tắc "Bắt buộc đóng ca ngày trước mới được khám" (mockup 28/10/2026). */
  getRequirePreviousShiftClosed(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getRequirePreviousShiftClosed(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Đăng ký ca làm việc" Giai đoạn 2) — xem comment ở khai báo class. */
  getBlockBookingOutsideWorkShiftEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getBlockBookingOutsideWorkShiftEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getBlockBookingOutsideWorkShiftEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` (09/10/2026) — công tắc con "Chặn cả khi bác sĩ không có ca nào trong ngày". */
  getBlockBookingWhenNoShiftEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getBlockBookingWhenNoShiftEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getBlockBookingWhenNoShiftEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` (09/10/2026) — quota "nghỉ tối thiểu N ngày/tuần" khi Gửi duyệt đăng ký ca tháng. */
  getMinWeeklyDaysOff(tenantId: string): ReturnType<ClinicConfigReaderPort['getMinWeeklyDaysOff']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getMinWeeklyDaysOff(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Ví tạm ứng") — module `billing` đọc qua port này (không có endpoint tự-phục vụ, chỉ backend rẽ nhánh lúc trừ ví thiếu tiền). */
  getWalletMixedPaymentEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getWalletMixedPaymentEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getWalletMixedPaymentEnabled(tx, tenantId));
  }

  async updateSettings(
    tenantId: string,
    actorId: string,
    dto: UpdateClinicSettingsRequest,
    meta: RequestMeta,
  ): Promise<ClinicSettings> {
    // Bật "Tự đặt lịch hẹn thật" (#341 lát lịch hẹn): đặt bù lịch cho gói đã thu SAU khi đóng transaction (port tự mở transaction).
    let autoAppointmentTurnedOn = false;
    const saved = await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      if (dto.vaccineAutoAppointment === true) {
        autoAppointmentTurnedOn = !(await this.clinicSettingsRepository.getVaccineAutoAppointment(tx, tenantId));
      }
      if (dto.cashierDrawerSeparateEnabled === true) {
        // "Thủ quỹ riêng" chỉ có nghĩa khi mỗi thu ngân có ca RIÊNG — mô hình 1 két dùng chung/1 ca
        // duy nhất không có khái niệm "két CỦA TỪNG người" để tách. Đọc giá trị SẼ CÓ sau khi patch
        // này áp dụng (dto.cashierShiftMultiCashierEnabled nếu client gửi kèm, ngược lại giá trị
        // hiện tại đã lưu) — cho phép bật CẢ HAI công tắc trong CÙNG 1 request.
        const multiCashierEnabled = dto.cashierShiftMultiCashierEnabled ?? (await this.clinicSettingsRepository.getCashierShiftMultiCashierEnabled(tx, tenantId));
        if (!multiCashierEnabled) {
          throw new CashierDrawerSeparateRequiresMultiCashierError();
        }
      }
      // "Chế độ phòng khám 1 người" ⇄ "Đa thu ngân" loại trừ lẫn nhau — đọc giá trị SẼ CÓ sau khi
      // patch này áp dụng (cùng kỹ thuật `cashierDrawerSeparateEnabled` ở trên), chặn CẢ HAI chiều
      // bật cùng lúc, kể cả khi client cố tình gửi cả 2 field `true` trong CÙNG 1 request.
      if (dto.soloClinicWorkflowEnabled === true || dto.cashierShiftMultiCashierEnabled === true) {
        const soloEnabled = dto.soloClinicWorkflowEnabled ?? (await this.clinicSettingsRepository.getSoloClinicWorkflowEnabled(tx, tenantId));
        const multiCashierEnabled = dto.cashierShiftMultiCashierEnabled ?? (await this.clinicSettingsRepository.getCashierShiftMultiCashierEnabled(tx, tenantId));
        if (soloEnabled && multiCashierEnabled) {
          throw new SoloClinicWorkflowConflictsWithMultiCashierError(dto.soloClinicWorkflowEnabled === true ? 'SOLO_CLINIC_WORKFLOW' : 'MULTI_CASHIER');
        }
      }
      if (dto.businessHours !== undefined) {
        await this.clinicSettingsRepository.upsertBusinessHours(tx, tenantId, actorId, dto.businessHours);
      }
      if (dto.slotDurationMinutes !== undefined) {
        await this.clinicSettingsRepository.upsertSlotDurationMinutes(tx, tenantId, actorId, dto.slotDurationMinutes);
      }
      if (dto.deferredPaymentEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertDeferredPaymentEnabled(tx, tenantId, actorId, dto.deferredPaymentEnabled);
      }
      if (dto.packageDeclineMode !== undefined) {
        await this.clinicSettingsRepository.upsertPackageDeclineMode(tx, tenantId, actorId, dto.packageDeclineMode);
      }
      if (dto.overdueWaitWarningMinutes !== undefined) {
        await this.clinicSettingsRepository.upsertOverdueWaitWarningMinutes(tx, tenantId, actorId, dto.overdueWaitWarningMinutes);
      }
      if (dto.noShowAutoEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertNoShowAutoEnabled(tx, tenantId, actorId, dto.noShowAutoEnabled);
      }
      if (dto.noShowThresholdMinutes !== undefined) {
        await this.clinicSettingsRepository.upsertNoShowThresholdMinutes(tx, tenantId, actorId, dto.noShowThresholdMinutes);
      }
      if (dto.allowEmergencyEndShift !== undefined) {
        await this.clinicSettingsRepository.upsertAllowEmergencyEndShift(tx, tenantId, actorId, dto.allowEmergencyEndShift);
      }
      if (dto.allowReceptionistEndShift !== undefined) {
        await this.clinicSettingsRepository.upsertAllowReceptionistEndShift(tx, tenantId, actorId, dto.allowReceptionistEndShift);
      }
      if (dto.requirePreviousShiftClosed !== undefined) {
        await this.clinicSettingsRepository.upsertRequirePreviousShiftClosed(tx, tenantId, actorId, dto.requirePreviousShiftClosed);
      }
      if (dto.blockBookingOutsideWorkShiftEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertBlockBookingOutsideWorkShiftEnabled(tx, tenantId, actorId, dto.blockBookingOutsideWorkShiftEnabled);
      }
      if (dto.blockBookingWhenNoShiftEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertBlockBookingWhenNoShiftEnabled(tx, tenantId, actorId, dto.blockBookingWhenNoShiftEnabled);
      }
      if (dto.minWeeklyDaysOff !== undefined) {
        await this.clinicSettingsRepository.upsertMinWeeklyDaysOff(tx, tenantId, actorId, dto.minWeeklyDaysOff);
      }
      if (dto.allowStaffSelfScheduleEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertAllowStaffSelfScheduleEnabled(tx, tenantId, actorId, dto.allowStaffSelfScheduleEnabled);
      }
      if (dto.workShiftAssignmentLockGraceDays !== undefined) {
        await this.clinicSettingsRepository.upsertWorkShiftAssignmentLockGraceDays(tx, tenantId, actorId, dto.workShiftAssignmentLockGraceDays);
      }
      if (dto.cashierShiftBlindCloseEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertCashierShiftBlindCloseEnabled(tx, tenantId, actorId, dto.cashierShiftBlindCloseEnabled);
      }
      if (dto.cashierShiftRequiredEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertCashierShiftRequiredEnabled(tx, tenantId, actorId, dto.cashierShiftRequiredEnabled);
      }
      if (dto.cashierShiftMultiCashierEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertCashierShiftMultiCashierEnabled(tx, tenantId, actorId, dto.cashierShiftMultiCashierEnabled);
      }
      if (dto.cashVoucherApprovalEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertCashVoucherApprovalEnabled(tx, tenantId, actorId, dto.cashVoucherApprovalEnabled);
      }
      if (dto.cashierDrawerSeparateEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertCashierDrawerSeparateEnabled(tx, tenantId, actorId, dto.cashierDrawerSeparateEnabled);
      }
      if (dto.sidebarAutoCollapseEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertSidebarAutoCollapseEnabled(tx, tenantId, actorId, dto.sidebarAutoCollapseEnabled);
      }
      if (dto.walletMixedPaymentEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertWalletMixedPaymentEnabled(tx, tenantId, actorId, dto.walletMixedPaymentEnabled);
      }
      if (dto.soloClinicWorkflowEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertSoloClinicWorkflowEnabled(tx, tenantId, actorId, dto.soloClinicWorkflowEnabled);
      }
      if (dto.expiryWarningDays !== undefined) {
        await this.clinicSettingsRepository.upsertExpiryWarningDays(tx, tenantId, actorId, dto.expiryWarningDays);
      }
      if (dto.pharmacySeparateInvoiceEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPharmacySeparateInvoiceEnabled(tx, tenantId, actorId, dto.pharmacySeparateInvoiceEnabled);
      }
      if (dto.pharmacyStockTrackingEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPharmacyStockTrackingEnabled(tx, tenantId, actorId, dto.pharmacyStockTrackingEnabled);
      }
      if (dto.prescriptionStockBlockEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionStockBlockEnabled(tx, tenantId, actorId, dto.prescriptionStockBlockEnabled);
      }
      if (dto.prescriptionSplitBlockEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionSplitBlockEnabled(tx, tenantId, actorId, dto.prescriptionSplitBlockEnabled);
      }
      if (dto.medicationGuideEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertMedicationGuideEnabled(tx, tenantId, actorId, dto.medicationGuideEnabled);
      }
      if (dto.prescriptionDoseControlEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionDoseControlEnabled(tx, tenantId, actorId, dto.prescriptionDoseControlEnabled);
      }
      if (dto.prescriptionDoseBlockEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionDoseBlockEnabled(tx, tenantId, actorId, dto.prescriptionDoseBlockEnabled);
      }
      if (dto.prescriptionInteractionControlEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionInteractionControlEnabled(tx, tenantId, actorId, dto.prescriptionInteractionControlEnabled);
      }
      if (dto.prescriptionInteractionBlockEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionInteractionBlockEnabled(tx, tenantId, actorId, dto.prescriptionInteractionBlockEnabled);
      }
      if (dto.prescriptionInteractionCurrentMedsEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionInteractionCurrentMedsEnabled(tx, tenantId, actorId, dto.prescriptionInteractionCurrentMedsEnabled);
      }
      if (dto.prescriptionPregnancyControlEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionPregnancyControlEnabled(tx, tenantId, actorId, dto.prescriptionPregnancyControlEnabled);
      }
      if (dto.prescriptionPregnancyBlockEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionPregnancyBlockEnabled(tx, tenantId, actorId, dto.prescriptionPregnancyBlockEnabled);
      }
      if (dto.prescriptionPregnancyCurrentMedsEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPrescriptionPregnancyCurrentMedsEnabled(tx, tenantId, actorId, dto.prescriptionPregnancyCurrentMedsEnabled);
      }
      if (dto.allowFreeTextPrescriptionEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertAllowFreeTextPrescriptionEnabled(tx, tenantId, actorId, dto.allowFreeTextPrescriptionEnabled);
      }
      if (dto.paraclinicalBeforePaymentEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertParaclinicalBeforePaymentEnabled(tx, tenantId, actorId, dto.paraclinicalBeforePaymentEnabled);
      }
      if (dto.specimenScanRequired !== undefined) {
        await this.clinicSettingsRepository.upsertSpecimenScanRequired(tx, tenantId, actorId, dto.specimenScanRequired);
      }
      if (dto.icd10SuggestionEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertIcd10SuggestionEnabled(tx, tenantId, actorId, dto.icd10SuggestionEnabled);
      }
      if (dto.icd10SuggestionLearningEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertIcd10SuggestionLearningEnabled(tx, tenantId, actorId, dto.icd10SuggestionLearningEnabled);
      }
      if (dto.insuranceEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertInsuranceEnabled(tx, tenantId, actorId, dto.insuranceEnabled);
      }
      if (dto.followUpEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertFollowUpEnabled(tx, tenantId, actorId, dto.followUpEnabled);
      }
      if (dto.appointmentCreatorScopeEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertAppointmentCreatorScopeEnabled(tx, tenantId, actorId, dto.appointmentCreatorScopeEnabled);
      }
      if (dto.doctorDashboardMoneyEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertDoctorDashboardMoneyEnabled(tx, tenantId, actorId, dto.doctorDashboardMoneyEnabled);
      }
      if (dto.labPartnerEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertLabPartnerEnabled(tx, tenantId, actorId, dto.labPartnerEnabled);
      }
      if (dto.stockRequestEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertStockRequestEnabled(tx, tenantId, actorId, dto.stockRequestEnabled);
      }
      if (dto.patientDocumentsEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertPatientDocumentsEnabled(tx, tenantId, actorId, dto.patientDocumentsEnabled);
      }
      if (dto.adultNationalIdRequired !== undefined) {
        await this.clinicSettingsRepository.upsertAdultNationalIdRequired(tx, tenantId, actorId, dto.adultNationalIdRequired);
      }
      if (dto.receptionInfantPrioritySuggestionEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertReceptionInfantPrioritySuggestionEnabled(tx, tenantId, actorId, dto.receptionInfantPrioritySuggestionEnabled);
      }
      if (dto.dicomEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertDicomEnabled(tx, tenantId, actorId, dto.dicomEnabled);
      }
      if (dto.branchPurchasingEnabled !== undefined) {
        await this.clinicSettingsRepository.upsertBranchPurchasingEnabled(tx, tenantId, actorId, dto.branchPurchasingEnabled);
      }
      if (dto.branchPurchaseNeedsMainApproval !== undefined) {
        await this.clinicSettingsRepository.upsertBranchPurchaseNeedsMainApproval(tx, tenantId, actorId, dto.branchPurchaseNeedsMainApproval);
      }
      if (dto.allowOverReceipt !== undefined) {
        await this.clinicSettingsRepository.upsertAllowOverReceipt(tx, tenantId, actorId, dto.allowOverReceipt);
      }
      if (dto.vaccinePackHoldDays !== undefined) {
        await this.clinicSettingsRepository.upsertVaccinePackHoldDays(tx, tenantId, actorId, dto.vaccinePackHoldDays);
      }
      if (dto.vaccineDoseSoonDays !== undefined) {
        await this.clinicSettingsRepository.upsertVaccineDoseSoonDays(tx, tenantId, actorId, dto.vaccineDoseSoonDays);
      }
      if (dto.vaccineAutoAppointment !== undefined) {
        await this.clinicSettingsRepository.upsertVaccineAutoAppointment(tx, tenantId, actorId, dto.vaccineAutoAppointment);
      }
      if (dto.vaccineObservationMinutes !== undefined) {
        await this.clinicSettingsRepository.upsertVaccineObservationMinutes(tx, tenantId, actorId, dto.vaccineObservationMinutes);
      }
      if (dto.maternityPackHoldDays !== undefined) {
        await this.clinicSettingsRepository.upsertMaternityPackHoldDays(tx, tenantId, actorId, dto.maternityPackHoldDays);
      }
      if (dto.maternityPackRemindDays !== undefined) {
        await this.clinicSettingsRepository.upsertMaternityPackRemindDays(tx, tenantId, actorId, dto.maternityPackRemindDays);
      }
      if (dto.epdsWatchFrom !== undefined || dto.epdsHighFrom !== undefined) {
        const epds = { ...(await this.clinicSettingsRepository.getEpdsSettings(tx, tenantId)), ...(dto.epdsWatchFrom !== undefined ? { epdsWatchFrom: dto.epdsWatchFrom } : {}), ...(dto.epdsHighFrom !== undefined ? { epdsHighFrom: dto.epdsHighFrom } : {}) };
        if (epds.epdsHighFrom <= epds.epdsWatchFrom) throw new BadRequestException('Mốc nguy cơ cao phải lớn hơn mốc cần lưu ý.');
        await this.clinicSettingsRepository.upsertEpdsSettings(tx, tenantId, actorId, epds);
      }
      if (dto.vaccineStockHoldDays !== undefined) {
        await this.clinicSettingsRepository.upsertVaccineStockHoldDays(tx, tenantId, actorId, dto.vaccineStockHoldDays);
      }
      if (dto.vaccinePostAdvice !== undefined) {
        await this.clinicSettingsRepository.upsertVaccinePostAdvice(tx, tenantId, actorId, dto.vaccinePostAdvice);
      }

      const hasChanges =
        dto.businessHours !== undefined ||
        dto.slotDurationMinutes !== undefined ||
        dto.deferredPaymentEnabled !== undefined ||
        dto.packageDeclineMode !== undefined ||
        dto.overdueWaitWarningMinutes !== undefined ||
        dto.noShowAutoEnabled !== undefined ||
        dto.noShowThresholdMinutes !== undefined ||
        dto.allowEmergencyEndShift !== undefined ||
        dto.allowReceptionistEndShift !== undefined ||
        dto.requirePreviousShiftClosed !== undefined ||
        dto.blockBookingOutsideWorkShiftEnabled !== undefined ||
        dto.blockBookingWhenNoShiftEnabled !== undefined ||
        dto.minWeeklyDaysOff !== undefined ||
        dto.allowStaffSelfScheduleEnabled !== undefined ||
        dto.workShiftAssignmentLockGraceDays !== undefined ||
        dto.cashierShiftBlindCloseEnabled !== undefined ||
        dto.cashierShiftRequiredEnabled !== undefined ||
        dto.cashierShiftMultiCashierEnabled !== undefined ||
        dto.cashVoucherApprovalEnabled !== undefined ||
        dto.cashierDrawerSeparateEnabled !== undefined ||
        dto.sidebarAutoCollapseEnabled !== undefined ||
        dto.walletMixedPaymentEnabled !== undefined ||
        dto.soloClinicWorkflowEnabled !== undefined ||
        dto.expiryWarningDays !== undefined ||
        dto.pharmacySeparateInvoiceEnabled !== undefined ||
        dto.pharmacyStockTrackingEnabled !== undefined ||
        dto.prescriptionStockBlockEnabled !== undefined ||
        dto.prescriptionSplitBlockEnabled !== undefined ||
        dto.medicationGuideEnabled !== undefined ||
        dto.prescriptionDoseControlEnabled !== undefined ||
        dto.prescriptionDoseBlockEnabled !== undefined ||
        dto.prescriptionInteractionControlEnabled !== undefined ||
        dto.prescriptionInteractionBlockEnabled !== undefined ||
        dto.prescriptionInteractionCurrentMedsEnabled !== undefined ||
        dto.prescriptionPregnancyControlEnabled !== undefined ||
        dto.prescriptionPregnancyBlockEnabled !== undefined ||
        dto.prescriptionPregnancyCurrentMedsEnabled !== undefined ||
        dto.allowFreeTextPrescriptionEnabled !== undefined ||
        dto.paraclinicalBeforePaymentEnabled !== undefined ||
        dto.specimenScanRequired !== undefined ||
        dto.icd10SuggestionEnabled !== undefined ||
        dto.icd10SuggestionLearningEnabled !== undefined ||
        dto.insuranceEnabled !== undefined ||
        dto.followUpEnabled !== undefined ||
        dto.appointmentCreatorScopeEnabled !== undefined ||
        dto.doctorDashboardMoneyEnabled !== undefined ||
        dto.labPartnerEnabled !== undefined ||
        dto.stockRequestEnabled !== undefined ||
        dto.patientDocumentsEnabled !== undefined ||
        dto.dicomEnabled !== undefined ||
        dto.adultNationalIdRequired !== undefined ||
        dto.receptionInfantPrioritySuggestionEnabled !== undefined ||
        dto.branchPurchasingEnabled !== undefined ||
        dto.branchPurchaseNeedsMainApproval !== undefined ||
        dto.allowOverReceipt !== undefined ||
        dto.vaccinePackHoldDays !== undefined ||
        dto.vaccineDoseSoonDays !== undefined ||
        dto.vaccineAutoAppointment !== undefined ||
        dto.vaccineObservationMinutes !== undefined ||
        dto.vaccineStockHoldDays !== undefined ||
        dto.maternityPackHoldDays !== undefined ||
        dto.maternityPackRemindDays !== undefined ||
        dto.epdsWatchFrom !== undefined ||
        dto.epdsHighFrom !== undefined ||
        dto.vaccinePostAdvice !== undefined;
      if (hasChanges) {
        await writeAuditLog(tx, tenantId, {
          actorId,
          action: 'clinic_settings.updated',
          entityType: 'tenant_setting',
          entityId: tenantId,
          afterJson: { ...dto },
          ip: meta.ip,
          userAgent: meta.userAgent,
        });
      }

      const [
        businessHours,
        slotDurationMinutes,
        deferredPaymentEnabled,
        packageDeclineMode,
        overdueWaitWarningMinutes,
        noShowAutoEnabled,
        noShowThresholdMinutes,
        allowEmergencyEndShift,
        allowReceptionistEndShift,
        requirePreviousShiftClosed,
        blockBookingOutsideWorkShiftEnabled,
        blockBookingWhenNoShiftEnabled,
        minWeeklyDaysOff,
        allowStaffSelfScheduleEnabled,
        workShiftAssignmentLockGraceDays,
        cashierShiftBlindCloseEnabled,
        cashierShiftRequiredEnabled,
        cashierShiftMultiCashierEnabled,
        cashVoucherApprovalEnabled,
        cashierDrawerSeparateEnabled,
        sidebarAutoCollapseEnabled,
        walletMixedPaymentEnabled,
        soloClinicWorkflowEnabled,
        expiryWarningDays,
        pharmacySeparateInvoiceEnabled,
        pharmacyStockTrackingEnabled,
        prescriptionStockBlockEnabled,
        prescriptionSplitBlockEnabled,
        medicationGuideEnabled,
        prescriptionDoseControlEnabled,
        prescriptionDoseBlockEnabled,
        prescriptionInteractionControlEnabled,
        prescriptionInteractionBlockEnabled,
        prescriptionInteractionCurrentMedsEnabled,
        prescriptionPregnancyControlEnabled,
        prescriptionPregnancyBlockEnabled,
        prescriptionPregnancyCurrentMedsEnabled,
        allowFreeTextPrescriptionEnabled,
        paraclinicalBeforePaymentEnabled,
        specimenScanRequired,
        icd10SuggestionEnabled,
        icd10SuggestionLearningEnabled,
        insuranceEnabled,
        followUpEnabled,
        appointmentCreatorScopeEnabled,
        doctorDashboardMoneyEnabled,
        labPartnerEnabled,
        stockRequestEnabled,
        patientDocumentsEnabled,
        dicomEnabled,
        adultNationalIdRequired,
        receptionInfantPrioritySuggestionEnabled,
        purchaseOrderSettings,
        vaccinationSettings,
        maternityPackSettings,
        epdsSettings,
      ] = await Promise.all([
        this.clinicSettingsRepository.getBusinessHours(tx, tenantId),
        this.clinicSettingsRepository.getSlotDurationMinutes(tx, tenantId),
        this.clinicSettingsRepository.getDeferredPaymentEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPackageDeclineMode(tx, tenantId),
        this.clinicSettingsRepository.getOverdueWaitWarningMinutes(tx, tenantId),
        this.clinicSettingsRepository.getNoShowAutoEnabled(tx, tenantId),
        this.clinicSettingsRepository.getNoShowThresholdMinutes(tx, tenantId),
        this.clinicSettingsRepository.getAllowEmergencyEndShift(tx, tenantId),
        this.clinicSettingsRepository.getAllowReceptionistEndShift(tx, tenantId),
        this.clinicSettingsRepository.getRequirePreviousShiftClosed(tx, tenantId),
        this.clinicSettingsRepository.getBlockBookingOutsideWorkShiftEnabled(tx, tenantId),
        this.clinicSettingsRepository.getBlockBookingWhenNoShiftEnabled(tx, tenantId),
        this.clinicSettingsRepository.getMinWeeklyDaysOff(tx, tenantId),
        this.clinicSettingsRepository.getAllowStaffSelfScheduleEnabled(tx, tenantId),
        this.clinicSettingsRepository.getWorkShiftAssignmentLockGraceDays(tx, tenantId),
        this.clinicSettingsRepository.getCashierShiftBlindCloseEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashierShiftRequiredEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashierShiftMultiCashierEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashVoucherApprovalEnabled(tx, tenantId),
        this.clinicSettingsRepository.getCashierDrawerSeparateEnabled(tx, tenantId),
        this.clinicSettingsRepository.getSidebarAutoCollapseEnabled(tx, tenantId),
        this.clinicSettingsRepository.getWalletMixedPaymentEnabled(tx, tenantId),
        this.clinicSettingsRepository.getSoloClinicWorkflowEnabled(tx, tenantId),
        this.clinicSettingsRepository.getExpiryWarningDays(tx, tenantId),
        this.clinicSettingsRepository.getPharmacySeparateInvoiceEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPharmacyStockTrackingEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionStockBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionSplitBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getMedicationGuideEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionDoseControlEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionDoseBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionInteractionControlEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionInteractionBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionInteractionCurrentMedsEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionPregnancyControlEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionPregnancyBlockEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPrescriptionPregnancyCurrentMedsEnabled(tx, tenantId),
        this.clinicSettingsRepository.getAllowFreeTextPrescriptionEnabled(tx, tenantId),
        this.clinicSettingsRepository.getParaclinicalBeforePaymentEnabled(tx, tenantId),
        this.clinicSettingsRepository.getSpecimenScanRequired(tx, tenantId),
        this.clinicSettingsRepository.getIcd10SuggestionEnabled(tx, tenantId),
        this.clinicSettingsRepository.getIcd10SuggestionLearningEnabled(tx, tenantId),
        this.clinicSettingsRepository.getInsuranceEnabled(tx, tenantId),
        this.clinicSettingsRepository.getFollowUpEnabled(tx, tenantId),
        this.clinicSettingsRepository.getAppointmentCreatorScopeEnabled(tx, tenantId),
        this.clinicSettingsRepository.getDoctorDashboardMoneyEnabled(tx, tenantId),
        this.clinicSettingsRepository.getLabPartnerEnabled(tx, tenantId),
        this.clinicSettingsRepository.getStockRequestEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPatientDocumentsEnabled(tx, tenantId),
        this.clinicSettingsRepository.getDicomEnabled(tx, tenantId),
        this.clinicSettingsRepository.getAdultNationalIdRequired(tx, tenantId),
        this.clinicSettingsRepository.getReceptionInfantPrioritySuggestionEnabled(tx, tenantId),
        this.clinicSettingsRepository.getPurchaseOrderSettings(tx, tenantId),
        this.clinicSettingsRepository.getVaccinationSettings(tx, tenantId),
        this.clinicSettingsRepository.getMaternityPackSettings(tx, tenantId),
        this.clinicSettingsRepository.getEpdsSettings(tx, tenantId),
      ]);
      return {
        businessHours,
        slotDurationMinutes,
        deferredPaymentEnabled,
        packageDeclineMode,
        overdueWaitWarningMinutes,
        noShowAutoEnabled,
        noShowThresholdMinutes,
        allowEmergencyEndShift,
        allowReceptionistEndShift,
        requirePreviousShiftClosed,
        blockBookingOutsideWorkShiftEnabled,
        blockBookingWhenNoShiftEnabled,
        minWeeklyDaysOff,
        allowStaffSelfScheduleEnabled,
        workShiftAssignmentLockGraceDays,
        cashierShiftBlindCloseEnabled,
        cashierShiftRequiredEnabled,
        cashierShiftMultiCashierEnabled,
        cashVoucherApprovalEnabled,
        cashierDrawerSeparateEnabled,
        sidebarAutoCollapseEnabled,
        walletMixedPaymentEnabled,
        soloClinicWorkflowEnabled,
        expiryWarningDays,
        pharmacySeparateInvoiceEnabled,
        pharmacyStockTrackingEnabled,
        prescriptionStockBlockEnabled,
        prescriptionSplitBlockEnabled,
        medicationGuideEnabled,
        prescriptionDoseControlEnabled,
        prescriptionDoseBlockEnabled,
        prescriptionInteractionControlEnabled,
        prescriptionInteractionBlockEnabled,
        prescriptionInteractionCurrentMedsEnabled,
        prescriptionPregnancyControlEnabled,
        prescriptionPregnancyBlockEnabled,
        prescriptionPregnancyCurrentMedsEnabled,
        allowFreeTextPrescriptionEnabled,
        paraclinicalBeforePaymentEnabled,
        specimenScanRequired,
        icd10SuggestionEnabled,
        icd10SuggestionLearningEnabled,
        insuranceEnabled,
        followUpEnabled,
        appointmentCreatorScopeEnabled,
        doctorDashboardMoneyEnabled,
        labPartnerEnabled,
        stockRequestEnabled,
        patientDocumentsEnabled,
        dicomEnabled,
        adultNationalIdRequired,
        receptionInfantPrioritySuggestionEnabled,
        ...purchaseOrderSettings,
        ...vaccinationSettings,
        ...maternityPackSettings,
        ...epdsSettings,
      };
    });
    if (autoAppointmentTurnedOn) {
      await this.vaccineAppointmentSync.backfill(tenantId, actorId);
    }
    return saved;
  }

  /** `ClinicConfigReaderPort` (#242) — bảng ánh xạ loại thuốc → loại đơn; module `encounter` đọc TRƯỚC transaction chính. */
  getPrescriptionKindMapping(tenantId: string): Promise<PrescriptionKindMapping> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPrescriptionKindMapping(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` (#242) — chế độ mã đơn "Chuẩn Bộ Y tế" đang bật không. */
  getPrescriptionStandardMode(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => (await this.clinicSettingsRepository.getBusinessCodeTemplatesConfig(tx, tenantId)).PRESCRIPTION?.mode === 'STANDARD');
  }

  /** `GET /clinic-settings/prescription-kind-mapping` — bảng ánh xạ hiện tại + mặc định (trang "Loại đơn thuốc"). */
  async getPrescriptionKindMappingResponse(tenantId: string): Promise<PrescriptionKindMappingResponse> {
    const mapping = await this.getPrescriptionKindMapping(tenantId);
    return { mapping: mapping as PrescriptionKindMappingResponse['mapping'], defaults: { ...DEFAULT_PRESCRIPTION_KIND_MAPPING } as PrescriptionKindMappingResponse['defaults'] };
  }

  /** `PATCH /clinic-settings/prescription-kind-mapping` — chỉ áp dụng cho đơn ký TỪ LÚC LƯU; ghi nhật ký kiểm toán (trước/sau). */
  async updatePrescriptionKindMapping(tenantId: string, actorId: string, dto: UpdatePrescriptionKindMappingRequest, meta: RequestMeta): Promise<PrescriptionKindMappingResponse> {
    await this.unitOfWork.runInTenantScope(tenantId, async (tx) => {
      const before = await this.clinicSettingsRepository.getPrescriptionKindMapping(tx, tenantId);
      await this.clinicSettingsRepository.upsertPrescriptionKindMapping(tx, tenantId, actorId, dto);
      await writeAuditLog(tx, tenantId, {
        actorId,
        action: 'prescription_kind_mapping.updated',
        entityType: 'tenant_setting',
        entityId: tenantId,
        beforeJson: before as unknown as Prisma.InputJsonValue,
        afterJson: dto as unknown as Prisma.InputJsonValue,
        ip: meta.ip,
        userAgent: meta.userAgent,
      });
    });
    return this.getPrescriptionKindMappingResponse(tenantId);
  }

  /** `ClinicConfigReaderPort` ("Cảnh báo hạn dùng", Kho Thuốc GĐ2) — module `inventory` đọc qua port này (không có endpoint tự-phục vụ, chỉ backend rẽ nhánh lúc tính cảnh báo hạn dùng). */
  getExpiryWarningDays(tenantId: string): ReturnType<ClinicConfigReaderPort['getExpiryWarningDays']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getExpiryWarningDays(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Kiểm soát liều khi kê đơn", #334) — module `encounter` đọc qua port này; một lần đọc trả cả hai công tắc. */
  getPrescriptionDoseControl(tenantId: string): ReturnType<ClinicConfigReaderPort['getPrescriptionDoseControl']> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      enabled: await this.clinicSettingsRepository.getPrescriptionDoseControlEnabled(tx, tenantId),
      blockEnabled: await this.clinicSettingsRepository.getPrescriptionDoseBlockEnabled(tx, tenantId),
    }));
  }

  /** `ClinicConfigReaderPort` ("Kiểm tương tác thuốc khi kê đơn", #338) — module `encounter` đọc qua port này; một lần đọc trả cả hai công tắc. */
  getPrescriptionInteractionControl(tenantId: string): ReturnType<ClinicConfigReaderPort['getPrescriptionInteractionControl']> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      enabled: await this.clinicSettingsRepository.getPrescriptionInteractionControlEnabled(tx, tenantId),
      blockEnabled: await this.clinicSettingsRepository.getPrescriptionInteractionBlockEnabled(tx, tenantId),
      currentMedsEnabled: await this.clinicSettingsRepository.getPrescriptionInteractionCurrentMedsEnabled(tx, tenantId),
    }));
  }

  getPrescriptionPregnancyControl(tenantId: string): ReturnType<ClinicConfigReaderPort['getPrescriptionPregnancyControl']> {
    return this.unitOfWork.runInTenantScope(tenantId, async (tx) => ({
      enabled: await this.clinicSettingsRepository.getPrescriptionPregnancyControlEnabled(tx, tenantId),
      blockEnabled: await this.clinicSettingsRepository.getPrescriptionPregnancyBlockEnabled(tx, tenantId),
      currentMedsEnabled: await this.clinicSettingsRepository.getPrescriptionPregnancyCurrentMedsEnabled(tx, tenantId),
    }));
  }

  /** `ClinicConfigReaderPort` ("Có kho thuốc", Kho Thuốc GĐ5) — module `encounter` đọc qua port này (không có endpoint tự-phục vụ, chỉ backend rẽ nhánh lúc kê đơn). */
  getPharmacyStockTrackingEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getPharmacyStockTrackingEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPharmacyStockTrackingEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Chặn kê vượt tồn", Kho Thuốc GĐ5) — module `encounter` đọc qua port này, cùng lý do trên. */
  getMedicationGuideEnabled(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getMedicationGuideEnabled(tx, tenantId));
  }

  getPrescriptionSplitBlockEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getPrescriptionSplitBlockEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPrescriptionSplitBlockEnabled(tx, tenantId));
  }

  getNarcoticPrescriptionEnabled(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getNarcoticPrescriptionEnabled(tx, tenantId));
  }

  getPrescriptionStockBlockEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getPrescriptionStockBlockEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPrescriptionStockBlockEnabled(tx, tenantId));
  }

  /** `GET /clinic-settings/allow-free-text-prescription-enabled` — chiếu tối thiểu tự-phục vụ (mọi vai trò lâm sàng cần biết để hiện/ẩn "+ Thêm ... ngoài danh mục"), đúng khuôn `getPharmacyStockTrackingEnabled`. */
  getAllowFreeTextPrescriptionEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getAllowFreeTextPrescriptionEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getAllowFreeTextPrescriptionEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — "Cho thực hiện cận lâm sàng trước khi thu tiền" (Cận lâm sàng GĐ4). */
  getParaclinicalBeforePaymentEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getParaclinicalBeforePaymentEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getParaclinicalBeforePaymentEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — "Bắt buộc quét đủ ống" (Lấy mẫu xét nghiệm có tem mã vạch, #220). */
  getSpecimenScanRequired(tenantId: string): ReturnType<ClinicConfigReaderPort['getSpecimenScanRequired']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getSpecimenScanRequired(tx, tenantId));
  }

  /** `GET /clinic-settings/icd10-suggestion-enabled` + `ClinicConfigReaderPort` ("Gợi ý mã ICD-10") — bác sĩ cần biết để màn khám hiện/ẩn khối gợi ý; module `encounter` cũng đọc qua port này lúc tính gợi ý. */
  getIcd10SuggestionEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getIcd10SuggestionEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getIcd10SuggestionEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` ("Học từ lịch sử chọn mã") — module `encounter` đọc qua port này lúc "Hoàn tất khám", không có endpoint tự-phục vụ. */
  getIcd10SuggestionLearningEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getIcd10SuggestionLearningEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getIcd10SuggestionLearningEnabled(tx, tenantId));
  }

  /** `GET /clinic-settings/insurance-enabled` + `ClinicConfigReaderPort` ("Áp dụng BHYT", #243) — mọi nhân viên cần biết để web ẩn/hiện; module bệnh nhân/tiếp nhận đọc qua port này (ĐỌC TRƯỚC khi mở transaction). */
  getInsuranceEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getInsuranceEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getInsuranceEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — công tắc "Dùng Hẹn tái khám" (#285). */
  /** `ClinicConfigReaderPort` ("Chỉ xem chi tiết lịch hẹn do mình tạo", #323) — module `appointment` đọc trước khi mở transaction. */
  getAppointmentCreatorScopeEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getAppointmentCreatorScopeEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getAppointmentCreatorScopeEnabled(tx, tenantId));
  }

  getFollowUpEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getFollowUpEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getFollowUpEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — công tắc "Hiện doanh thu sinh ra trên Tổng quan bác sĩ" (#286). */
  getDoctorDashboardMoneyEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getDoctorDashboardMoneyEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getDoctorDashboardMoneyEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — công tắc "Dùng đối tác xét nghiệm" (#291). */
  getLabPartnerEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getLabPartnerEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getLabPartnerEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — công tắc "Dùng yêu cầu cấp hàng" (#298). */
  getStockRequestEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getStockRequestEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getStockRequestEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — công tắc "Dùng Hình ảnh & Tài liệu" (#299 giai đoạn 3). */
  getPatientDocumentsEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getPatientDocumentsEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPatientDocumentsEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — công tắc "Dùng tệp DICOM" (#299 bổ sung 6). */
  getDicomEnabled(tenantId: string): ReturnType<ClinicConfigReaderPort['getDicomEnabled']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getDicomEnabled(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — công tắc "Bắt buộc CCCD từ 18 tuổi" (#313). */
  /** Công tắc gợi ý ưu tiên trẻ dưới 2 tháng (#339) — chỉ giao diện dùng, không qua port. */
  getReceptionInfantPrioritySuggestionEnabled(tenantId: string): Promise<boolean> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getReceptionInfantPrioritySuggestionEnabled(tx, tenantId));
  }

  getAdultNationalIdRequired(tenantId: string): ReturnType<ClinicConfigReaderPort['getAdultNationalIdRequired']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getAdultNationalIdRequired(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — 3 công tắc Đơn đặt hàng NCC (#298 giai đoạn 2). */
  getPurchaseOrderSettings(tenantId: string): ReturnType<ClinicConfigReaderPort['getPurchaseOrderSettings']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getPurchaseOrderSettings(tx, tenantId));
  }

  /** `ClinicConfigReaderPort` — mục "Tiêm chủng" (#341 mục 6): module `vaccine` đọc TRƯỚC transaction (ngày tự huỷ, "Sắp đến", job tự huỷ). */
  getVaccineAutoAppointmentInTx(tx: unknown, tenantId: string): Promise<boolean> {
    return this.clinicSettingsRepository.getVaccineAutoAppointment(tx as Prisma.TransactionClient, tenantId);
  }

  getEpdsSettings(tenantId: string): ReturnType<ClinicConfigReaderPort['getEpdsSettings']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getEpdsSettings(tx, tenantId));
  }

  getMaternityPackSettings(tenantId: string): ReturnType<ClinicConfigReaderPort['getMaternityPackSettings']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getMaternityPackSettings(tx, tenantId));
  }

  getVaccinationSettings(tenantId: string): ReturnType<ClinicConfigReaderPort['getVaccinationSettings']> {
    return this.unitOfWork.runInTenantScope(tenantId, (tx) => this.clinicSettingsRepository.getVaccinationSettings(tx, tenantId));
  }
}
