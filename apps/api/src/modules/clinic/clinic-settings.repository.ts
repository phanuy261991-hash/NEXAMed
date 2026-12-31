import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { DEFAULT_PRESCRIPTION_KIND_MAPPING, type PrescriptionKindMapping } from '@nexamed/core';
import {
  prescriptionKindMappingSchema,
  businessCodeTypeSchema,
  businessHoursSchema,
  packageDeclineModeSchema,
  DEFAULT_PACKAGE_DECLINE_MODE,
  type BusinessCodeType,
  type PackageDeclineMode,
  DEFAULT_ALLOW_EMERGENCY_END_SHIFT,
  DEFAULT_REQUIRE_PREVIOUS_SHIFT_CLOSED,
  DEFAULT_ALLOW_FREE_TEXT_PRESCRIPTION_ENABLED,
  DEFAULT_PARACLINICAL_BEFORE_PAYMENT_ENABLED,
  DEFAULT_ALLOW_RECEPTIONIST_END_SHIFT,
  DEFAULT_ALLOW_STAFF_SELF_SCHEDULE_ENABLED,
  DEFAULT_BLOCK_BOOKING_WHEN_NO_SHIFT_ENABLED,
  DEFAULT_MIN_WEEKLY_DAYS_OFF,
  DEFAULT_BLOCK_BOOKING_OUTSIDE_WORK_SHIFT_ENABLED,
  DEFAULT_CASHIER_DRAWER_SEPARATE_ENABLED,
  DEFAULT_CASHIER_SHIFT_BLIND_CLOSE_ENABLED,
  DEFAULT_CASH_VOUCHER_APPROVAL_ENABLED,
  DEFAULT_CASHIER_SHIFT_MULTI_CASHIER_ENABLED,
  DEFAULT_CASHIER_SHIFT_REQUIRED_ENABLED,
  DEFAULT_EXPIRY_WARNING_DAYS,
  DEFAULT_ICD10_SUGGESTION_ENABLED,
  DEFAULT_ICD10_SUGGESTION_LEARNING_ENABLED,
  DEFAULT_INSURANCE_ENABLED,
  DEFAULT_FOLLOW_UP_ENABLED,
  DEFAULT_APPOINTMENT_CREATOR_SCOPE_ENABLED,
  DEFAULT_DOCTOR_DASHBOARD_MONEY_ENABLED,
  DEFAULT_LAB_PARTNER_ENABLED,
  DEFAULT_STOCK_REQUEST_ENABLED,
  DEFAULT_PATIENT_DOCUMENTS_ENABLED,
  DEFAULT_DICOM_ENABLED,
  DEFAULT_ADULT_NATIONAL_ID_REQUIRED,
  DEFAULT_RECEPTION_INFANT_PRIORITY_SUGGESTION_ENABLED,
  DEFAULT_PURCHASE_ORDER_SETTINGS,
  DEFAULT_EPDS_SETTINGS,
  DEFAULT_MATERNITY_PACK_SETTINGS,
  DEFAULT_VACCINATION_SETTINGS,
  vaccineSettingDaysSchema,
  vaccineObservationMinutesSchema,
  vaccinePostAdviceSchema,
  vaccineStockHoldDaysSchema,
  DEFAULT_NO_SHOW_AUTO_ENABLED,
  DEFAULT_NO_SHOW_THRESHOLD_MINUTES,
  DEFAULT_OVERDUE_WAIT_WARNING_MINUTES,
  DEFAULT_PHARMACY_SEPARATE_INVOICE_ENABLED,
  DEFAULT_PHARMACY_STOCK_TRACKING_ENABLED,
  DEFAULT_PRESCRIPTION_STOCK_BLOCK_ENABLED,
  DEFAULT_PRESCRIPTION_SPLIT_BLOCK_ENABLED,
  DEFAULT_MEDICATION_GUIDE_ENABLED,
  DEFAULT_PRESCRIPTION_DOSE_CONTROL_ENABLED,
  DEFAULT_PRESCRIPTION_DOSE_BLOCK_ENABLED,
  DEFAULT_PRESCRIPTION_INTERACTION_CONTROL_ENABLED,
  DEFAULT_PRESCRIPTION_INTERACTION_BLOCK_ENABLED,
  DEFAULT_PRESCRIPTION_INTERACTION_CURRENT_MEDS_ENABLED,
  DEFAULT_PRESCRIPTION_PREGNANCY_CONTROL_ENABLED,
  DEFAULT_PRESCRIPTION_PREGNANCY_BLOCK_ENABLED,
  DEFAULT_PRESCRIPTION_PREGNANCY_CURRENT_MEDS_ENABLED,
  DEFAULT_SIDEBAR_AUTO_COLLAPSE_ENABLED,
  DEFAULT_SOLO_CLINIC_WORKFLOW_ENABLED,
  DEFAULT_SLOT_DURATION_MINUTES,
  DEFAULT_WALLET_MIXED_PAYMENT_ENABLED,
  DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS,
  type BusinessHours,
} from '@nexamed/shared';

const BUSINESS_HOURS_KEY = 'business_hours';
// Tiêm chủng (#341 mục 6) — chung cả công ty.
const VACCINE_PACK_HOLD_DAYS_KEY = 'vaccine_pack_hold_days';
const VACCINE_DOSE_SOON_DAYS_KEY = 'vaccine_dose_soon_days';
// Gói thai sản (#369) — chung cả công ty.
const MATERNITY_PACK_HOLD_DAYS_KEY = 'maternity_pack_hold_days';
const EPDS_WATCH_FROM_KEY = 'epds_watch_from';
const EPDS_HIGH_FROM_KEY = 'epds_high_from';
const MATERNITY_PACK_REMIND_DAYS_KEY = 'maternity_pack_remind_days';
const VACCINE_AUTO_APPOINTMENT_KEY = 'vaccine_auto_appointment';
const VACCINE_OBSERVATION_MINUTES_KEY = 'vaccine_observation_minutes';
const VACCINE_POST_ADVICE_KEY = 'vaccine_post_advice';
const VACCINE_STOCK_HOLD_DAYS_KEY = 'vaccine_stock_hold_days';
const SLOT_DURATION_KEY = 'slot_duration_minutes';
const slotDurationSchema = z.number().int().min(5).max(240);
// Thu ngân cơ bản (Sprint 5/6) — bật/tắt "Thanh toán sau" cấp phòng khám. Mặc định false khi chưa
// cấu hình (chưa từng lưu vào tenant_setting) — an toàn: mọi phòng khám mới bắt buộc thu tiền
// trước khi vào Hàng đợi khám cho tới khi chủ động bật.
const DEFERRED_PAYMENT_ENABLED_KEY = 'deferred_payment_enabled';
/** "Khách không làm dịch vụ" (docs/DECISIONS.md #280) — xử lý khi bỏ một dịch vụ trong gói. */
const PACKAGE_DECLINE_MODE_KEY = 'package_decline_mode';
const deferredPaymentEnabledSchema = z.boolean();
// Ngưỡng "chờ lâu" ở Hàng đợi khám (2026-08-28, chủ dự án yêu cầu trực tiếp) — mặc định giữ đúng
// giá trị hardcode cũ (30 phút) khi tenant chưa từng cấu hình.
const OVERDUE_WAIT_WARNING_KEY = 'overdue_wait_warning_minutes';
const overdueWaitWarningSchema = z.number().int().min(1).max(240);
// Tự động đánh dấu "Không đến" (S5-07, APP-05, 2026-08-29) — tắt mặc định (an toàn), ngưỡng mặc
// định 60 phút khớp PRD/FE hardcode cũ.
const NO_SHOW_AUTO_ENABLED_KEY = 'no_show_auto_enabled';
const noShowAutoEnabledSchema = z.boolean();
const NO_SHOW_THRESHOLD_KEY = 'no_show_threshold_minutes';
const noShowThresholdSchema = z.number().int().min(1).max(1440);
// "Tạm nghỉ / Đóng ca" của bác sĩ — bật theo mặc định (tính năng chính, không phải ngoại lệ).
const ALLOW_EMERGENCY_END_SHIFT_KEY = 'allow_emergency_end_shift';
const REQUIRE_PREVIOUS_SHIFT_CLOSED_KEY = 'require_previous_shift_closed';
const allowEmergencyEndShiftSchema = z.boolean();
// Tắt theo mặc định (an toàn) — lễ tân KHÔNG thao tác hộ trạng thái bác sĩ khác tới khi chủ động bật.
const ALLOW_RECEPTIONIST_END_SHIFT_KEY = 'allow_receptionist_end_shift';
const allowReceptionistEndShiftSchema = z.boolean();
// "Đăng ký ca làm việc" Giai đoạn 2 — tắt theo mặc định (an toàn, giữ nguyên hành vi hiện tại tới
// khi chủ động bật).
const BLOCK_BOOKING_OUTSIDE_WORK_SHIFT_KEY = 'block_booking_outside_work_shift_enabled';
const blockBookingOutsideWorkShiftSchema = z.boolean();
// Công tắc con + quota ngày nghỉ (09/10/2026) — cùng nhóm "Đăng ký ca làm việc".
const BLOCK_BOOKING_WHEN_NO_SHIFT_KEY = 'block_booking_when_no_shift_enabled';
const blockBookingWhenNoShiftSchema = z.boolean();
const MIN_WEEKLY_DAYS_OFF_KEY = 'min_weekly_days_off';
const minWeeklyDaysOffSchema = z.number().int().min(0).max(6);
// "Cấu hình chung" (02/09/2026, tiếp sau #104) — bật theo mặc định (giữ nguyên hành vi hiện tại:
// mọi nhân viên tự đăng ký ca) tới khi chủ động tắt.
const ALLOW_STAFF_SELF_SCHEDULE_KEY = 'allow_staff_self_schedule_enabled';
const allowStaffSelfScheduleSchema = z.boolean();
// "Khoá bảng ca" theo tháng (2026-09-03) — số ngày ân hạn sau khi sang tháng mới, mặc định 0 (khoá
// ngay) cho tenant chưa từng cấu hình.
const WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS_KEY = 'work_shift_assignment_lock_grace_days';
const workShiftAssignmentLockGraceDaysSchema = z.number().int().min(0).max(27);
// "Chốt ca" (2026-09-03) — chế độ đối soát Mù/Mở, bật (Mù) theo mặc định cho tenant chưa từng
// cấu hình (khuyến nghị chống gian lận).
const CASHIER_SHIFT_BLIND_CLOSE_KEY = 'cashier_shift_blind_close_enabled';
const cashierShiftBlindCloseSchema = z.boolean();
// "Yêu cầu mở ca trước khi thu tiền" (2026-09-04) — bật theo mặc định (giữ đúng hành vi hiện tại:
// "Thu tiền" chặn tới khi có ca thu ngân đang mở) cho tenant chưa từng cấu hình.
const CASHIER_SHIFT_REQUIRED_KEY = 'cashier_shift_required_enabled';
const cashierShiftRequiredSchema = z.boolean();
// "Đa thu ngân" (2026-09-04) — tắt theo mặc định (an toàn — giữ nguyên "1 két dùng chung toàn
// tenant" tới khi chủ động bật).
const CASHIER_SHIFT_MULTI_CASHIER_KEY = 'cashier_shift_multi_cashier_enabled';
const cashierShiftMultiCashierSchema = z.boolean();
// "Thu chi tại quầy" (Sổ quỹ & Thu chi GĐ1) — tắt theo mặc định (thu ngân tự lập phiếu, hiệu lực
// ngay) cho tenant chưa từng cấu hình.
const CASH_VOUCHER_APPROVAL_ENABLED_KEY = 'cash_voucher_approval_enabled';
const cashVoucherApprovalEnabledSchema = z.boolean();
// "Thủ quỹ riêng" (Sổ quỹ & Thu chi GĐ2) — tắt theo mặc định (an toàn — giữ nguyên "1 quỹ tiền
// mặt chung" tới khi chủ động bật, bắt buộc bật kèm "Đa thu ngân").
const CASHIER_DRAWER_SEPARATE_ENABLED_KEY = 'cashier_drawer_separate_enabled';
const cashierDrawerSeparateEnabledSchema = z.boolean();
// "Tự động thu gọn menu khi chuyển trang" (2026-09-07) — tắt theo mặc định (an toàn, giữ nguyên
// hành vi sidebar hiện tại tới khi chủ động bật).
const SIDEBAR_AUTO_COLLAPSE_KEY = 'sidebar_auto_collapse_enabled';
const sidebarAutoCollapseSchema = z.boolean();
// "Ví tạm ứng" — tắt theo mặc định (mỗi phiếu thu chỉ 1 phương thức) cho tenant chưa từng cấu hình.
const WALLET_MIXED_PAYMENT_ENABLED_KEY = 'wallet_mixed_payment_enabled';
const walletMixedPaymentEnabledSchema = z.boolean();
// "Chế độ phòng khám 1 người" (2026-09-14) — tắt theo mặc định (an toàn, giữ nguyên 3 thao tác
// tách biệt hiện tại) cho tenant chưa từng cấu hình.
const SOLO_CLINIC_WORKFLOW_ENABLED_KEY = 'solo_clinic_workflow_enabled';
const soloClinicWorkflowEnabledSchema = z.boolean();
// "Cảnh báo hạn dùng" (Kho Thuốc GĐ2) — số ngày trước hạn dùng để bắt đầu cảnh báo, mặc định giữ
// đúng ngưỡng hardcode cũ (30 ngày) cho tenant chưa từng cấu hình (2026-09-17).
const EXPIRY_WARNING_DAYS_KEY = 'expiry_warning_days';
const expiryWarningDaysSchema = z.number().int().min(1).max(365);
// Kho Thuốc GĐ3 (#163) — tắt theo mặc định (Phiếu xuất kho cộng thẳng vào hoá đơn SERVICE đang mở)
// cho tenant chưa từng cấu hình.
const PHARMACY_SEPARATE_INVOICE_ENABLED_KEY = 'pharmacy_separate_invoice_enabled';
const pharmacySeparateInvoiceEnabledSchema = z.boolean();
// Kho Thuốc GĐ5 — bật theo mặc định (giữ nguyên pilot đang chạy: tồn kho/cảnh báo/Phát thuốc hiện
// đầy đủ) cho tenant chưa từng cấu hình.
const PHARMACY_STOCK_TRACKING_ENABLED_KEY = 'pharmacy_stock_tracking_enabled';
const pharmacyStockTrackingEnabledSchema = z.boolean();
// Kho Thuốc GĐ5 — tắt theo mặc định (kê vượt tồn chỉ cảnh báo mềm) cho tenant chưa từng cấu hình.
const PRESCRIPTION_STOCK_BLOCK_ENABLED_KEY = 'prescription_stock_block_enabled';
const prescriptionStockBlockEnabledSchema = z.boolean();
// "Chặn kê liều lẻ cho thuốc không chia được" (#241) — tắt theo mặc định (chỉ cảnh báo, có "Bỏ qua").
const PRESCRIPTION_SPLIT_BLOCK_ENABLED_KEY = 'prescription_split_block_enabled';
const prescriptionSplitBlockEnabledSchema = z.boolean();
/** "Phiếu hướng dẫn dùng thuốc" (#351). */
const MEDICATION_GUIDE_ENABLED_KEY = 'medication_guide_enabled';
// “Được kê đơn N” (Thông tư 26/2025, Đợt 3) — tắt theo mặc định; migration 20261228100000 tự bật cho công ty đã từng kê.
const NARCOTIC_PRESCRIPTION_ENABLED_KEY = 'narcotic_prescription_enabled';
// "Kiểm soát liều khi kê đơn" (#334) — bật theo mặc định; "Chặn ký khi liều vi phạm" tắt theo mặc định.
const PRESCRIPTION_DOSE_CONTROL_ENABLED_KEY = 'prescription_dose_control_enabled';
const PRESCRIPTION_DOSE_BLOCK_ENABLED_KEY = 'prescription_dose_block_enabled';
const PRESCRIPTION_INTERACTION_CONTROL_ENABLED_KEY = 'prescription_interaction_control_enabled';
const PRESCRIPTION_INTERACTION_BLOCK_ENABLED_KEY = 'prescription_interaction_block_enabled';
const PRESCRIPTION_INTERACTION_CURRENT_MEDS_ENABLED_KEY = 'prescription_interaction_current_meds_enabled';
const PRESCRIPTION_PREGNANCY_CONTROL_ENABLED_KEY = 'prescription_pregnancy_control_enabled';
const PRESCRIPTION_PREGNANCY_BLOCK_ENABLED_KEY = 'prescription_pregnancy_block_enabled';
const PRESCRIPTION_PREGNANCY_CURRENT_MEDS_ENABLED_KEY = 'prescription_pregnancy_current_meds_enabled';
// "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — tắt theo mặc định cho tenant chưa
// từng cấu hình, giữ nguyên ràng buộc `drugId` bắt buộc.
const ALLOW_FREE_TEXT_PRESCRIPTION_ENABLED_KEY = 'allow_free_text_prescription_enabled';
const allowFreeTextPrescriptionEnabledSchema = z.boolean();
// Cận lâm sàng GĐ4 — tắt theo mặc định (thu tiền trước khi lấy mẫu/gọi vào phòng).
const PARACLINICAL_BEFORE_PAYMENT_ENABLED_KEY = 'paraclinical_before_payment_enabled';
const paraclinicalBeforePaymentEnabledSchema = z.boolean();
// Lấy mẫu xét nghiệm có tem mã vạch (docs/DECISIONS.md #220) — tắt theo mặc định (tích tay hoặc quét đều xác nhận được).
const SPECIMEN_SCAN_REQUIRED_KEY = 'specimen_scan_required';
const specimenScanRequiredSchema = z.boolean();
const DEFAULT_SPECIMEN_SCAN_REQUIRED = false;
// "Gợi ý mã ICD-10 từ ô Chẩn đoán" + "Học từ lịch sử chọn mã" — cả hai tắt theo mặc định cho tenant
// chưa từng cấu hình, giữ nguyên hành vi hiện tại của pilot.
const ICD10_SUGGESTION_ENABLED_KEY = 'icd10_suggestion_enabled';
const icd10SuggestionEnabledSchema = z.boolean();
const ICD10_SUGGESTION_LEARNING_ENABLED_KEY = 'icd10_suggestion_learning_enabled';
const icd10SuggestionLearningEnabledSchema = z.boolean();
const INSURANCE_ENABLED_KEY = 'insurance_enabled';
const insuranceEnabledSchema = z.boolean();
const FOLLOW_UP_ENABLED_KEY = 'follow_up_enabled';
const followUpEnabledSchema = z.boolean();
const APPOINTMENT_CREATOR_SCOPE_ENABLED_KEY = 'appointment_creator_scope_enabled';
const appointmentCreatorScopeEnabledSchema = z.boolean();
const DOCTOR_DASHBOARD_MONEY_ENABLED_KEY = 'doctor_dashboard_money_enabled';
const doctorDashboardMoneyEnabledSchema = z.boolean();
const LAB_PARTNER_ENABLED_KEY = 'lab_partner_enabled';
const labPartnerEnabledSchema = z.boolean();
const STOCK_REQUEST_ENABLED_KEY = 'stock_request_enabled';
const stockRequestEnabledSchema = z.boolean();
const PATIENT_DOCUMENTS_ENABLED_KEY = 'patient_documents_enabled';
const patientDocumentsEnabledSchema = z.boolean();
const DICOM_ENABLED_KEY = 'dicom_enabled';
const dicomEnabledSchema = z.boolean();
const ADULT_NATIONAL_ID_REQUIRED_KEY = 'adult_national_id_required';
const adultNationalIdRequiredSchema = z.boolean();
const RECEPTION_INFANT_PRIORITY_SUGGESTION_KEY = 'reception_infant_priority_suggestion_enabled';
const receptionInfantPrioritySuggestionSchema = z.boolean();
// Đơn đặt hàng NCC (#298 giai đoạn 2) — 3 công tắc chung cả công ty.
const BRANCH_PURCHASING_ENABLED_KEY = 'branch_purchasing_enabled';
const BRANCH_PURCHASE_NEEDS_MAIN_APPROVAL_KEY = 'branch_purchase_needs_main_approval';
const ALLOW_OVER_RECEIPT_KEY = 'allow_over_receipt';
const purchaseOrderFlagSchema = z.boolean();
// "Cấu hình mẫu mã phát sinh" (docs/DECISIONS.md #114, 2026-09-03) — 1 object JSON duy nhất,
// khoá theo loại mã (7 loại), chỉ chứa entry của loại mã ĐÃ được tenant chủ động sửa (loại chưa
// đụng tới thì KHÔNG có key — service tự áp mặc định khớp hành vi cũ, xem `BusinessCodeService`).
const BUSINESS_CODE_TEMPLATES_KEY = 'business_code_templates';
// Bảng ánh xạ loại thuốc → loại đơn Bộ Y tế (#242, giai đoạn 2) — 1 object JSON; vắng = mặc định (`DEFAULT_PRESCRIPTION_KIND_MAPPING`).
const PRESCRIPTION_KIND_MAPPING_KEY = 'prescription_kind_mapping';
export interface BusinessCodeTemplateEntry {
  template: string;
  counterDigits: number;
  startingValue: number;
  /** `STANDARD` = chế độ "Chuẩn Bộ Y tế" của mã đơn thuốc (#242), vắng = `CUSTOM`. Khuôn/số chữ số lưu ở đây vẫn là của mã nội bộ `prescription_no`. */
  mode?: 'STANDARD';
  /** Entry này do HỆ THỐNG tạo (bật chế độ chuẩn khi tenant chưa tự cấu hình khuôn) nên bộ đếm vẫn tính như khuôn mặc định chưa cấu hình (`period_key=''`, đếm liên tục) —
   * nếu không, bộ đếm tách chu kỳ theo tháng và đếm lại từ 1, trùng mã `prescription_no` đã cấp trước đó. */
  implicitPeriod?: true;
}
const businessCodeTemplateEntrySchema = z.object({
  template: z.string().min(1),
  counterDigits: z.number().int().min(1).max(9),
  startingValue: z.number().int().positive(),
  mode: z.literal('STANDARD').optional(),
  implicitPeriod: z.literal(true).optional(),
});
const businessCodeTemplatesConfigSchema = z.partialRecord(businessCodeTypeSchema, businessCodeTemplateEntrySchema);
type BusinessCodeTemplatesConfig = Partial<Record<BusinessCodeType, BusinessCodeTemplateEntry>>;

/**
 * Đọc/ghi `tenant_setting` cho hai key cấu hình phòng khám (S2-07, ADM-02) — cùng mẫu
 * `BreakGlassRepository.getDurationMinutes()` (đọc trực tiếp key, parse Zod, fallback mặc định
 * nếu chưa cấu hình hoặc dữ liệu hỏng). Mỗi cấu hình một key riêng, không gộp vào một object lớn
 * — đúng cách `tenant_setting` đã dùng cho `break_glass_duration_minutes`.
 */
@Injectable()
export class ClinicSettingsRepository {
  async getBusinessHours(tx: Prisma.TransactionClient, tenantId: string): Promise<BusinessHours | null> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: BUSINESS_HOURS_KEY } });
    if (!setting) {
      return null;
    }
    const parsed = businessHoursSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : null;
  }

  async getSlotDurationMinutes(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: SLOT_DURATION_KEY } });
    if (!setting) {
      return DEFAULT_SLOT_DURATION_MINUTES;
    }
    const parsed = slotDurationSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_SLOT_DURATION_MINUTES;
  }

  async getDeferredPaymentEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: DEFERRED_PAYMENT_ENABLED_KEY } });
    if (!setting) {
      return false;
    }
    const parsed = deferredPaymentEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : false;
  }

  /**
   * Mặc định `BLOCK` (không cho bỏ lẻ dịch vụ trong gói) — phòng khám chưa cấu hình thì giữ cách an
   * toàn nhất về tiền: gói có giá riêng/giá tổng trừ chiết khấu, bỏ lẻ làm đổi cách tính.
   */
  async getPackageDeclineMode(tx: Prisma.TransactionClient, tenantId: string): Promise<PackageDeclineMode> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PACKAGE_DECLINE_MODE_KEY } });
    if (!setting) {
      return DEFAULT_PACKAGE_DECLINE_MODE;
    }
    const parsed = packageDeclineModeSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PACKAGE_DECLINE_MODE;
  }

  async getOverdueWaitWarningMinutes(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: OVERDUE_WAIT_WARNING_KEY } });
    if (!setting) {
      return DEFAULT_OVERDUE_WAIT_WARNING_MINUTES;
    }
    const parsed = overdueWaitWarningSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_OVERDUE_WAIT_WARNING_MINUTES;
  }

  async getNoShowAutoEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: NO_SHOW_AUTO_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_NO_SHOW_AUTO_ENABLED;
    }
    const parsed = noShowAutoEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_NO_SHOW_AUTO_ENABLED;
  }

  async getNoShowThresholdMinutes(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: NO_SHOW_THRESHOLD_KEY } });
    if (!setting) {
      return DEFAULT_NO_SHOW_THRESHOLD_MINUTES;
    }
    const parsed = noShowThresholdSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_NO_SHOW_THRESHOLD_MINUTES;
  }

  async getAllowEmergencyEndShift(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: ALLOW_EMERGENCY_END_SHIFT_KEY } });
    if (!setting) {
      return DEFAULT_ALLOW_EMERGENCY_END_SHIFT;
    }
    const parsed = allowEmergencyEndShiftSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_ALLOW_EMERGENCY_END_SHIFT;
  }

  async getRequirePreviousShiftClosed(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: REQUIRE_PREVIOUS_SHIFT_CLOSED_KEY } });
    if (!setting) {
      return DEFAULT_REQUIRE_PREVIOUS_SHIFT_CLOSED;
    }
    const parsed = allowEmergencyEndShiftSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_REQUIRE_PREVIOUS_SHIFT_CLOSED;
  }

  async getAllowReceptionistEndShift(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: ALLOW_RECEPTIONIST_END_SHIFT_KEY } });
    if (!setting) {
      return DEFAULT_ALLOW_RECEPTIONIST_END_SHIFT;
    }
    const parsed = allowReceptionistEndShiftSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_ALLOW_RECEPTIONIST_END_SHIFT;
  }

  async getBlockBookingOutsideWorkShiftEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: BLOCK_BOOKING_OUTSIDE_WORK_SHIFT_KEY } });
    if (!setting) {
      return DEFAULT_BLOCK_BOOKING_OUTSIDE_WORK_SHIFT_ENABLED;
    }
    const parsed = blockBookingOutsideWorkShiftSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_BLOCK_BOOKING_OUTSIDE_WORK_SHIFT_ENABLED;
  }

  upsertBlockBookingOutsideWorkShiftEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, BLOCK_BOOKING_OUTSIDE_WORK_SHIFT_KEY, value);
  }

  async getBlockBookingWhenNoShiftEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: BLOCK_BOOKING_WHEN_NO_SHIFT_KEY } });
    if (!setting) {
      return DEFAULT_BLOCK_BOOKING_WHEN_NO_SHIFT_ENABLED;
    }
    const parsed = blockBookingWhenNoShiftSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_BLOCK_BOOKING_WHEN_NO_SHIFT_ENABLED;
  }

  upsertBlockBookingWhenNoShiftEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, BLOCK_BOOKING_WHEN_NO_SHIFT_KEY, value);
  }

  async getMinWeeklyDaysOff(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: MIN_WEEKLY_DAYS_OFF_KEY } });
    if (!setting) {
      return DEFAULT_MIN_WEEKLY_DAYS_OFF;
    }
    const parsed = minWeeklyDaysOffSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_MIN_WEEKLY_DAYS_OFF;
  }

  upsertMinWeeklyDaysOff(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, MIN_WEEKLY_DAYS_OFF_KEY, value);
  }

  async getAllowStaffSelfScheduleEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: ALLOW_STAFF_SELF_SCHEDULE_KEY } });
    if (!setting) {
      return DEFAULT_ALLOW_STAFF_SELF_SCHEDULE_ENABLED;
    }
    const parsed = allowStaffSelfScheduleSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_ALLOW_STAFF_SELF_SCHEDULE_ENABLED;
  }

  upsertAllowStaffSelfScheduleEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ALLOW_STAFF_SELF_SCHEDULE_KEY, value);
  }

  async getWorkShiftAssignmentLockGraceDays(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS_KEY } });
    if (!setting) {
      return DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS;
    }
    const parsed = workShiftAssignmentLockGraceDaysSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS;
  }

  upsertWorkShiftAssignmentLockGraceDays(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS_KEY, value);
  }

  async getCashierShiftBlindCloseEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: CASHIER_SHIFT_BLIND_CLOSE_KEY } });
    if (!setting) {
      return DEFAULT_CASHIER_SHIFT_BLIND_CLOSE_ENABLED;
    }
    const parsed = cashierShiftBlindCloseSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_CASHIER_SHIFT_BLIND_CLOSE_ENABLED;
  }

  upsertCashierShiftBlindCloseEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, CASHIER_SHIFT_BLIND_CLOSE_KEY, value);
  }

  async getCashierShiftRequiredEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: CASHIER_SHIFT_REQUIRED_KEY } });
    if (!setting) {
      return DEFAULT_CASHIER_SHIFT_REQUIRED_ENABLED;
    }
    const parsed = cashierShiftRequiredSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_CASHIER_SHIFT_REQUIRED_ENABLED;
  }

  upsertCashierShiftRequiredEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, CASHIER_SHIFT_REQUIRED_KEY, value);
  }

  async getCashierShiftMultiCashierEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: CASHIER_SHIFT_MULTI_CASHIER_KEY } });
    if (!setting) {
      return DEFAULT_CASHIER_SHIFT_MULTI_CASHIER_ENABLED;
    }
    const parsed = cashierShiftMultiCashierSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_CASHIER_SHIFT_MULTI_CASHIER_ENABLED;
  }

  upsertCashierShiftMultiCashierEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, CASHIER_SHIFT_MULTI_CASHIER_KEY, value);
  }

  async getCashVoucherApprovalEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: CASH_VOUCHER_APPROVAL_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_CASH_VOUCHER_APPROVAL_ENABLED;
    }
    const parsed = cashVoucherApprovalEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_CASH_VOUCHER_APPROVAL_ENABLED;
  }

  upsertCashVoucherApprovalEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, CASH_VOUCHER_APPROVAL_ENABLED_KEY, value);
  }

  async getCashierDrawerSeparateEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: CASHIER_DRAWER_SEPARATE_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_CASHIER_DRAWER_SEPARATE_ENABLED;
    }
    const parsed = cashierDrawerSeparateEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_CASHIER_DRAWER_SEPARATE_ENABLED;
  }

  upsertCashierDrawerSeparateEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, CASHIER_DRAWER_SEPARATE_ENABLED_KEY, value);
  }

  async getSidebarAutoCollapseEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: SIDEBAR_AUTO_COLLAPSE_KEY } });
    if (!setting) {
      return DEFAULT_SIDEBAR_AUTO_COLLAPSE_ENABLED;
    }
    const parsed = sidebarAutoCollapseSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_SIDEBAR_AUTO_COLLAPSE_ENABLED;
  }

  upsertSidebarAutoCollapseEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, SIDEBAR_AUTO_COLLAPSE_KEY, value);
  }

  async getWalletMixedPaymentEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: WALLET_MIXED_PAYMENT_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_WALLET_MIXED_PAYMENT_ENABLED;
    }
    const parsed = walletMixedPaymentEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_WALLET_MIXED_PAYMENT_ENABLED;
  }

  upsertWalletMixedPaymentEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, WALLET_MIXED_PAYMENT_ENABLED_KEY, value);
  }

  async getSoloClinicWorkflowEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: SOLO_CLINIC_WORKFLOW_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_SOLO_CLINIC_WORKFLOW_ENABLED;
    }
    const parsed = soloClinicWorkflowEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_SOLO_CLINIC_WORKFLOW_ENABLED;
  }

  upsertSoloClinicWorkflowEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, SOLO_CLINIC_WORKFLOW_ENABLED_KEY, value);
  }

  async getExpiryWarningDays(tx: Prisma.TransactionClient, tenantId: string): Promise<number> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: EXPIRY_WARNING_DAYS_KEY } });
    if (!setting) {
      return DEFAULT_EXPIRY_WARNING_DAYS;
    }
    const parsed = expiryWarningDaysSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_EXPIRY_WARNING_DAYS;
  }

  upsertExpiryWarningDays(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, EXPIRY_WARNING_DAYS_KEY, value);
  }

  async getPharmacySeparateInvoiceEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PHARMACY_SEPARATE_INVOICE_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_PHARMACY_SEPARATE_INVOICE_ENABLED;
    }
    const parsed = pharmacySeparateInvoiceEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PHARMACY_SEPARATE_INVOICE_ENABLED;
  }

  upsertPharmacySeparateInvoiceEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PHARMACY_SEPARATE_INVOICE_ENABLED_KEY, value);
  }

  async getPharmacyStockTrackingEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PHARMACY_STOCK_TRACKING_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_PHARMACY_STOCK_TRACKING_ENABLED;
    }
    const parsed = pharmacyStockTrackingEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PHARMACY_STOCK_TRACKING_ENABLED;
  }

  upsertPharmacyStockTrackingEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PHARMACY_STOCK_TRACKING_ENABLED_KEY, value);
  }

  async getPrescriptionStockBlockEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_STOCK_BLOCK_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_PRESCRIPTION_STOCK_BLOCK_ENABLED;
    }
    const parsed = prescriptionStockBlockEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_STOCK_BLOCK_ENABLED;
  }

  upsertPrescriptionStockBlockEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_STOCK_BLOCK_ENABLED_KEY, value);
  }

  async getPrescriptionSplitBlockEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_SPLIT_BLOCK_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_PRESCRIPTION_SPLIT_BLOCK_ENABLED;
    }
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_SPLIT_BLOCK_ENABLED;
  }

  upsertPrescriptionSplitBlockEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_SPLIT_BLOCK_ENABLED_KEY, value);
  }

  async getNarcoticPrescriptionEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: NARCOTIC_PRESCRIPTION_ENABLED_KEY } });
    const parsed = z.boolean().safeParse(setting?.valueJson);
    return parsed.success && parsed.data;
  }

  upsertNarcoticPrescriptionEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, NARCOTIC_PRESCRIPTION_ENABLED_KEY, value);
  }

  async getMedicationGuideEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: MEDICATION_GUIDE_ENABLED_KEY } });
    const parsed = z.boolean().safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_MEDICATION_GUIDE_ENABLED;
  }

  upsertMedicationGuideEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, MEDICATION_GUIDE_ENABLED_KEY, value);
  }

  async getPrescriptionDoseControlEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_DOSE_CONTROL_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_DOSE_CONTROL_ENABLED;
  }

  upsertPrescriptionDoseControlEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_DOSE_CONTROL_ENABLED_KEY, value);
  }

  async getPrescriptionDoseBlockEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_DOSE_BLOCK_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_DOSE_BLOCK_ENABLED;
  }

  upsertPrescriptionDoseBlockEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_DOSE_BLOCK_ENABLED_KEY, value);
  }

  async getPrescriptionInteractionControlEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_INTERACTION_CONTROL_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_INTERACTION_CONTROL_ENABLED;
  }

  upsertPrescriptionInteractionControlEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_INTERACTION_CONTROL_ENABLED_KEY, value);
  }

  async getPrescriptionInteractionBlockEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_INTERACTION_BLOCK_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_INTERACTION_BLOCK_ENABLED;
  }

  upsertPrescriptionInteractionBlockEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_INTERACTION_BLOCK_ENABLED_KEY, value);
  }

  async getPrescriptionInteractionCurrentMedsEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_INTERACTION_CURRENT_MEDS_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_INTERACTION_CURRENT_MEDS_ENABLED;
  }

  upsertPrescriptionInteractionCurrentMedsEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_INTERACTION_CURRENT_MEDS_ENABLED_KEY, value);
  }

  async getPrescriptionPregnancyControlEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_PREGNANCY_CONTROL_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_PREGNANCY_CONTROL_ENABLED;
  }

  upsertPrescriptionPregnancyControlEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_PREGNANCY_CONTROL_ENABLED_KEY, value);
  }

  async getPrescriptionPregnancyBlockEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_PREGNANCY_BLOCK_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_PREGNANCY_BLOCK_ENABLED;
  }

  upsertPrescriptionPregnancyBlockEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_PREGNANCY_BLOCK_ENABLED_KEY, value);
  }

  async getPrescriptionPregnancyCurrentMedsEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_PREGNANCY_CURRENT_MEDS_ENABLED_KEY } });
    const parsed = prescriptionSplitBlockEnabledSchema.safeParse(setting?.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PRESCRIPTION_PREGNANCY_CURRENT_MEDS_ENABLED;
  }

  upsertPrescriptionPregnancyCurrentMedsEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_PREGNANCY_CURRENT_MEDS_ENABLED_KEY, value);
  }

  async getAllowFreeTextPrescriptionEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: ALLOW_FREE_TEXT_PRESCRIPTION_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_ALLOW_FREE_TEXT_PRESCRIPTION_ENABLED;
    }
    const parsed = allowFreeTextPrescriptionEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_ALLOW_FREE_TEXT_PRESCRIPTION_ENABLED;
  }

  upsertAllowFreeTextPrescriptionEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ALLOW_FREE_TEXT_PRESCRIPTION_ENABLED_KEY, value);
  }

  async getParaclinicalBeforePaymentEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PARACLINICAL_BEFORE_PAYMENT_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_PARACLINICAL_BEFORE_PAYMENT_ENABLED;
    }
    const parsed = paraclinicalBeforePaymentEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PARACLINICAL_BEFORE_PAYMENT_ENABLED;
  }

  upsertParaclinicalBeforePaymentEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PARACLINICAL_BEFORE_PAYMENT_ENABLED_KEY, value);
  }

  async getSpecimenScanRequired(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: SPECIMEN_SCAN_REQUIRED_KEY } });
    if (!setting) {
      return DEFAULT_SPECIMEN_SCAN_REQUIRED;
    }
    const parsed = specimenScanRequiredSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_SPECIMEN_SCAN_REQUIRED;
  }

  upsertSpecimenScanRequired(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, SPECIMEN_SCAN_REQUIRED_KEY, value);
  }

  async getIcd10SuggestionEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: ICD10_SUGGESTION_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_ICD10_SUGGESTION_ENABLED;
    }
    const parsed = icd10SuggestionEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_ICD10_SUGGESTION_ENABLED;
  }

  upsertIcd10SuggestionEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ICD10_SUGGESTION_ENABLED_KEY, value);
  }

  async getIcd10SuggestionLearningEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: ICD10_SUGGESTION_LEARNING_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_ICD10_SUGGESTION_LEARNING_ENABLED;
    }
    const parsed = icd10SuggestionLearningEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_ICD10_SUGGESTION_LEARNING_ENABLED;
  }

  upsertIcd10SuggestionLearningEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ICD10_SUGGESTION_LEARNING_ENABLED_KEY, value);
  }

  async getInsuranceEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: INSURANCE_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_INSURANCE_ENABLED;
    }
    const parsed = insuranceEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_INSURANCE_ENABLED;
  }

  upsertInsuranceEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, INSURANCE_ENABLED_KEY, value);
  }

  async getFollowUpEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: FOLLOW_UP_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_FOLLOW_UP_ENABLED;
    }
    const parsed = followUpEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_FOLLOW_UP_ENABLED;
  }

  upsertFollowUpEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, FOLLOW_UP_ENABLED_KEY, value);
  }

  async getAppointmentCreatorScopeEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: APPOINTMENT_CREATOR_SCOPE_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_APPOINTMENT_CREATOR_SCOPE_ENABLED;
    }
    const parsed = appointmentCreatorScopeEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_APPOINTMENT_CREATOR_SCOPE_ENABLED;
  }

  upsertAppointmentCreatorScopeEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, APPOINTMENT_CREATOR_SCOPE_ENABLED_KEY, value);
  }

  async getDoctorDashboardMoneyEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: DOCTOR_DASHBOARD_MONEY_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_DOCTOR_DASHBOARD_MONEY_ENABLED;
    }
    const parsed = doctorDashboardMoneyEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_DOCTOR_DASHBOARD_MONEY_ENABLED;
  }

  upsertDoctorDashboardMoneyEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, DOCTOR_DASHBOARD_MONEY_ENABLED_KEY, value);
  }

  async getLabPartnerEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: LAB_PARTNER_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_LAB_PARTNER_ENABLED;
    }
    const parsed = labPartnerEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_LAB_PARTNER_ENABLED;
  }

  upsertLabPartnerEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, LAB_PARTNER_ENABLED_KEY, value);
  }

  async getStockRequestEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: STOCK_REQUEST_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_STOCK_REQUEST_ENABLED;
    }
    const parsed = stockRequestEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_STOCK_REQUEST_ENABLED;
  }

  upsertStockRequestEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, STOCK_REQUEST_ENABLED_KEY, value);
  }

  async getPatientDocumentsEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PATIENT_DOCUMENTS_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_PATIENT_DOCUMENTS_ENABLED;
    }
    const parsed = patientDocumentsEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_PATIENT_DOCUMENTS_ENABLED;
  }

  upsertPatientDocumentsEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, PATIENT_DOCUMENTS_ENABLED_KEY, value);
  }

  async getDicomEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: DICOM_ENABLED_KEY } });
    if (!setting) {
      return DEFAULT_DICOM_ENABLED;
    }
    const parsed = dicomEnabledSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_DICOM_ENABLED;
  }

  upsertDicomEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, DICOM_ENABLED_KEY, value);
  }

  async getAdultNationalIdRequired(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: ADULT_NATIONAL_ID_REQUIRED_KEY } });
    if (!setting) {
      return DEFAULT_ADULT_NATIONAL_ID_REQUIRED;
    }
    const parsed = adultNationalIdRequiredSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_ADULT_NATIONAL_ID_REQUIRED;
  }

  upsertAdultNationalIdRequired(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ADULT_NATIONAL_ID_REQUIRED_KEY, value);
  }

  async getReceptionInfantPrioritySuggestionEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: RECEPTION_INFANT_PRIORITY_SUGGESTION_KEY } });
    if (!setting) {
      return DEFAULT_RECEPTION_INFANT_PRIORITY_SUGGESTION_ENABLED;
    }
    const parsed = receptionInfantPrioritySuggestionSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : DEFAULT_RECEPTION_INFANT_PRIORITY_SUGGESTION_ENABLED;
  }

  upsertReceptionInfantPrioritySuggestionEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, RECEPTION_INFANT_PRIORITY_SUGGESTION_KEY, value);
  }

  private async readPurchaseOrderFlag(tx: Prisma.TransactionClient, tenantId: string, key: string, fallback: boolean): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key } });
    if (!setting) {
      return fallback;
    }
    const parsed = purchaseOrderFlagSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : fallback;
  }

  /** 3 công tắc Đơn đặt hàng NCC (#298 giai đoạn 2); vắng/hỏng thì dùng mặc định đã chốt. */
  async getPurchaseOrderSettings(tx: Prisma.TransactionClient, tenantId: string): Promise<{ branchPurchasingEnabled: boolean; branchPurchaseNeedsMainApproval: boolean; allowOverReceipt: boolean }> {
    const [branchPurchasingEnabled, branchPurchaseNeedsMainApproval, allowOverReceipt] = await Promise.all([
      this.readPurchaseOrderFlag(tx, tenantId, BRANCH_PURCHASING_ENABLED_KEY, DEFAULT_PURCHASE_ORDER_SETTINGS.branchPurchasingEnabled),
      this.readPurchaseOrderFlag(tx, tenantId, BRANCH_PURCHASE_NEEDS_MAIN_APPROVAL_KEY, DEFAULT_PURCHASE_ORDER_SETTINGS.branchPurchaseNeedsMainApproval),
      this.readPurchaseOrderFlag(tx, tenantId, ALLOW_OVER_RECEIPT_KEY, DEFAULT_PURCHASE_ORDER_SETTINGS.allowOverReceipt),
    ]);
    return { branchPurchasingEnabled, branchPurchaseNeedsMainApproval, allowOverReceipt };
  }

  upsertBranchPurchasingEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, BRANCH_PURCHASING_ENABLED_KEY, value);
  }

  upsertBranchPurchaseNeedsMainApproval(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, BRANCH_PURCHASE_NEEDS_MAIN_APPROVAL_KEY, value);
  }

  upsertAllowOverReceipt(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ALLOW_OVER_RECEIPT_KEY, value);
  }

  private async readDays(tx: Prisma.TransactionClient, tenantId: string, key: string, fallback: number): Promise<number> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key } });
    const parsed = setting ? vaccineSettingDaysSchema.safeParse(setting.valueJson) : null;
    return parsed?.success ? parsed.data : fallback;
  }

  /**
   * Mục "Tiêm chủng" (#341 mục 6 + lát lịch hẹn + lát 4c): số ngày giữ gói chờ thu, số ngày "Sắp đến", công tắc "Tự đặt lịch hẹn thật", số phút theo dõi sau tiêm,
   * dặn dò sau tiêm chung; vắng/hỏng thì dùng mặc định 7 / 7 / tắt / 30 / rỗng.
   */
  async getVaccinationSettings(tx: Prisma.TransactionClient, tenantId: string): Promise<{ vaccinePackHoldDays: number; vaccineDoseSoonDays: number; vaccineAutoAppointment: boolean; vaccineObservationMinutes: number; vaccinePostAdvice: string; vaccineStockHoldDays: number }> {
    const [vaccinePackHoldDays, vaccineDoseSoonDays, vaccineAutoAppointment, observation, advice, hold] = await Promise.all([
      this.readDays(tx, tenantId, VACCINE_PACK_HOLD_DAYS_KEY, DEFAULT_VACCINATION_SETTINGS.vaccinePackHoldDays),
      this.readDays(tx, tenantId, VACCINE_DOSE_SOON_DAYS_KEY, DEFAULT_VACCINATION_SETTINGS.vaccineDoseSoonDays),
      this.getVaccineAutoAppointment(tx, tenantId),
      tx.tenantSetting.findFirst({ where: { tenantId, key: VACCINE_OBSERVATION_MINUTES_KEY } }),
      tx.tenantSetting.findFirst({ where: { tenantId, key: VACCINE_POST_ADVICE_KEY } }),
      tx.tenantSetting.findFirst({ where: { tenantId, key: VACCINE_STOCK_HOLD_DAYS_KEY } }),
    ]);
    const minutes = observation ? vaccineObservationMinutesSchema.safeParse(observation.valueJson) : null;
    const adviceText = advice ? vaccinePostAdviceSchema.safeParse(advice.valueJson) : null;
    const holdDays = hold ? vaccineStockHoldDaysSchema.safeParse(hold.valueJson) : null;
    return {
      vaccinePackHoldDays,
      vaccineDoseSoonDays,
      vaccineAutoAppointment,
      vaccineObservationMinutes: minutes?.success ? minutes.data : DEFAULT_VACCINATION_SETTINGS.vaccineObservationMinutes,
      vaccinePostAdvice: adviceText?.success ? adviceText.data : DEFAULT_VACCINATION_SETTINGS.vaccinePostAdvice,
      vaccineStockHoldDays: holdDays?.success ? holdDays.data : DEFAULT_VACCINATION_SETTINGS.vaccineStockHoldDays,
    };
  }

  /** Mục "Gói thai sản" (#369): vắng hoặc hỏng thì dùng mặc định 7 / 14 ngày. */
  async getMaternityPackSettings(tx: Prisma.TransactionClient, tenantId: string): Promise<{ maternityPackHoldDays: number; maternityPackRemindDays: number }> {
    const [maternityPackHoldDays, maternityPackRemindDays] = await Promise.all([
      this.readDays(tx, tenantId, MATERNITY_PACK_HOLD_DAYS_KEY, DEFAULT_MATERNITY_PACK_SETTINGS.maternityPackHoldDays),
      this.readDays(tx, tenantId, MATERNITY_PACK_REMIND_DAYS_KEY, DEFAULT_MATERNITY_PACK_SETTINGS.maternityPackRemindDays),
    ]);
    return { maternityPackHoldDays, maternityPackRemindDays };
  }

  upsertMaternityPackHoldDays(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, MATERNITY_PACK_HOLD_DAYS_KEY, value);
  }

  upsertMaternityPackRemindDays(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, MATERNITY_PACK_REMIND_DAYS_KEY, value);
  }

  /** Hai mốc EPDS (#370): vắng hoặc hỏng thì dùng mặc định 9 / 13 điểm. */
  async getEpdsSettings(tx: Prisma.TransactionClient, tenantId: string): Promise<{ epdsWatchFrom: number; epdsHighFrom: number }> {
    const [epdsWatchFrom, epdsHighFrom] = await Promise.all([
      this.readDays(tx, tenantId, EPDS_WATCH_FROM_KEY, DEFAULT_EPDS_SETTINGS.epdsWatchFrom),
      this.readDays(tx, tenantId, EPDS_HIGH_FROM_KEY, DEFAULT_EPDS_SETTINGS.epdsHighFrom),
    ]);
    return { epdsWatchFrom, epdsHighFrom };
  }

  async upsertEpdsSettings(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: { epdsWatchFrom: number; epdsHighFrom: number }): Promise<void> {
    await this.upsert(tx, tenantId, actorId, EPDS_WATCH_FROM_KEY, value.epdsWatchFrom);
    await this.upsert(tx, tenantId, actorId, EPDS_HIGH_FROM_KEY, value.epdsHighFrom);
  }

  async getVaccineAutoAppointment(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: VACCINE_AUTO_APPOINTMENT_KEY } });
    return setting?.valueJson === true;
  }

  upsertVaccineAutoAppointment(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, VACCINE_AUTO_APPOINTMENT_KEY, value);
  }

  upsertVaccinePackHoldDays(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, VACCINE_PACK_HOLD_DAYS_KEY, value);
  }

  upsertVaccineDoseSoonDays(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, VACCINE_DOSE_SOON_DAYS_KEY, value);
  }

  upsertVaccineObservationMinutes(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, VACCINE_OBSERVATION_MINUTES_KEY, value);
  }

  upsertVaccineStockHoldDays(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, VACCINE_STOCK_HOLD_DAYS_KEY, value);
  }

  upsertVaccinePostAdvice(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: string) {
    return this.upsert(tx, tenantId, actorId, VACCINE_POST_ADVICE_KEY, value);
  }

  /** Chỉ trả entry của loại mã tenant ĐÃ chủ động cấu hình — loại mã vắng mặt nghĩa là "dùng mặc
   * định", `BusinessCodeService` tự áp giá trị mặc định (không lưu ở đây). */
  async getBusinessCodeTemplatesConfig(tx: Prisma.TransactionClient, tenantId: string): Promise<BusinessCodeTemplatesConfig> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: BUSINESS_CODE_TEMPLATES_KEY } });
    if (!setting) {
      return {};
    }
    const parsed = businessCodeTemplatesConfigSchema.safeParse(setting.valueJson);
    return parsed.success ? parsed.data : {};
  }

  /** Merge đúng 1 loại mã vào object JSON chung, không đụng các loại khác — đọc-sửa-ghi trong
   * CÙNG transaction của caller (không race vì `tenant_setting` không có ai ghi đồng thời khoá
   * mã ngay tại chỗ này — khác `code_sequence` cần atomic thật). */
  async upsertBusinessCodeTemplateEntry(
    tx: Prisma.TransactionClient,
    tenantId: string,
    actorId: string,
    codeType: BusinessCodeType,
    entry: BusinessCodeTemplateEntry,
  ): Promise<void> {
    const current = await this.getBusinessCodeTemplatesConfig(tx, tenantId);
    const next: BusinessCodeTemplatesConfig = { ...current, [codeType]: entry };
    await this.upsert(tx, tenantId, actorId, BUSINESS_CODE_TEMPLATES_KEY, next);
  }

  /** Bảng ánh xạ loại thuốc → loại đơn (#242). Vắng/hỏng → mặc định; khoá thiếu được bù từ mặc định (thêm loại mới sau này không làm hỏng cấu hình cũ). */
  async getPrescriptionKindMapping(tx: Prisma.TransactionClient, tenantId: string): Promise<PrescriptionKindMapping> {
    const setting = await tx.tenantSetting.findFirst({ where: { tenantId, key: PRESCRIPTION_KIND_MAPPING_KEY } });
    if (!setting) {
      return { ...DEFAULT_PRESCRIPTION_KIND_MAPPING };
    }
    const parsed = prescriptionKindMappingSchema.partial().safeParse(setting.valueJson);
    return parsed.success ? ({ ...DEFAULT_PRESCRIPTION_KIND_MAPPING, ...parsed.data } as PrescriptionKindMapping) : { ...DEFAULT_PRESCRIPTION_KIND_MAPPING };
  }

  upsertPrescriptionKindMapping(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: PrescriptionKindMapping) {
    return this.upsert(tx, tenantId, actorId, PRESCRIPTION_KIND_MAPPING_KEY, value);
  }

  upsertRequirePreviousShiftClosed(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, REQUIRE_PREVIOUS_SHIFT_CLOSED_KEY, value);
  }

  upsertAllowEmergencyEndShift(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ALLOW_EMERGENCY_END_SHIFT_KEY, value);
  }

  upsertAllowReceptionistEndShift(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, ALLOW_RECEPTIONIST_END_SHIFT_KEY, value);
  }

  upsertBusinessHours(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: BusinessHours) {
    return this.upsert(tx, tenantId, actorId, BUSINESS_HOURS_KEY, value);
  }

  upsertSlotDurationMinutes(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, SLOT_DURATION_KEY, value);
  }

  upsertDeferredPaymentEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, DEFERRED_PAYMENT_ENABLED_KEY, value);
  }

  upsertPackageDeclineMode(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: PackageDeclineMode) {
    return this.upsert(tx, tenantId, actorId, PACKAGE_DECLINE_MODE_KEY, value);
  }

  upsertOverdueWaitWarningMinutes(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, OVERDUE_WAIT_WARNING_KEY, value);
  }

  upsertNoShowAutoEnabled(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: boolean) {
    return this.upsert(tx, tenantId, actorId, NO_SHOW_AUTO_ENABLED_KEY, value);
  }

  upsertNoShowThresholdMinutes(tx: Prisma.TransactionClient, tenantId: string, actorId: string, value: number) {
    return this.upsert(tx, tenantId, actorId, NO_SHOW_THRESHOLD_KEY, value);
  }

  private upsert(tx: Prisma.TransactionClient, tenantId: string, actorId: string, key: string, value: unknown) {
    return tx.tenantSetting.upsert({
      where: { tenantId_key: { tenantId, key } },
      create: { tenantId, key, valueJson: value as Prisma.InputJsonValue, createdBy: actorId, updatedBy: actorId },
      update: { valueJson: value as Prisma.InputJsonValue, updatedBy: actorId, version: { increment: 1 } },
    });
  }
}
