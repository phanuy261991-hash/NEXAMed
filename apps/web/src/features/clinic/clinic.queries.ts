import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type {
  BusinessCodeType,
  ClinicProfile,
  ClosePendingRequest,
  CreateExamStationRequest,
  CreateFloorRequest,
  CreateRoomRequest,
  CreateWorkShiftRequest,
  DoctorAvailability,
  RoomSession,
  SetDoctorAvailabilityRequest,
  SetRoomSessionRequest,
  UpdateBackupConfigRequest,
  UpdateBusinessCodeTemplateRequest,
  UpdateNarcoticSettingsRequest,
  UpdatePrescriptionKindMappingRequest,
  UpdateClinicProfileRequest,
  UpdateClinicSettingsRequest,
  UpdateExamStationRequest,
  UpdateFloorRequest,
  UpdateRoomRequest,
  UpdateWorkShiftRequest,
} from '@nexamed/shared';
import { useAppConfig } from '../../app/AppConfigProvider';
import { useAuthStore } from '../auth/auth.store';
import { DOCTOR_ONLY_ROLES } from '../auth/workflow-roles';
import { queryKey } from '../../shared/api/query-keys';
import { STALE_OPTIONS_MS, STALE_REFERENCE_MS } from '../../shared/api/stale-time';
import {
  createExamStation,
  createFloor,
  createRoom,
  getAllowFreeTextPrescriptionStatus,
  getMedicationGuideStatus,
  getPrescriptionSplitBlockStatus,
  getIcd10SuggestionStatus,
  getInsuranceStatus,
  getAdultNationalIdRequiredStatus,
  getReceptionInfantPrioritySuggestionStatus,
  getFollowUpFeatureStatus,
  getLabPartnerFeatureStatus,
  getStockRequestFeatureStatus,
  getPatientDocumentsFeatureStatus,
  getDicomFeatureStatus,
  getAllowStaffSelfScheduleStatus,
  getBackupConfig,
  getBackupStatus,
  runBackupNow,
  updateBackupConfig,
  getSidebarAutoCollapseStatus,
  getSoloClinicWorkflowStatus,
  getCashierShiftRequiredStatus,
  getWalletMixedPaymentStatus,
  getClinicProfile,
  getClinicSettings,
  getDeferredPaymentStatus,
  getDoctorAvailabilityPolicy,
  getDoctorAvailabilityToday,
  getDoctorShiftSummary,
  getMyClosingState,
  getPendingClosuresBoard,
  getMyRoomSession,
  getPharmacyStockTrackingStatus,
  getRoomOptions,
  listExamStations,
  listFloors,
  listRooms,
  listWorkShifts,
  listBusinessCodeTemplates,
  getPrescriptionStandardReadiness,
  getNarcoticSettings,
  updateNarcoticSettings,
  getPrescriptionKindMapping,
  updatePrescriptionKindMapping,
  createWorkShift,
  updateWorkShift,
  updateBusinessCodeTemplate,
  setDoctorAvailability,
  closePendingShifts,
  setMyRoomSession,
  updateClinicProfile,
  updateClinicSettings,
  updateExamStation,
  updateFloor,
  updateRoom,
  uploadClinicLogo,
  uploadClinicPrintLogo,
} from './clinic.api';

export function useClinicSettingsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'settings'),
    queryFn: getClinicSettings,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * S6-01 (ADM-04) — banner cảnh báo backup toàn cục (`BackupStatusBanner.tsx`), chỉ `clinic_admin`
 * gọi được (`clinic_config.read`) — `enabled` bắt buộc truyền vào, tránh gửi request 403 cho MỌI
 * vai trò khác trên MỌI trang (khác các hook tự-phục vụ khác trong file này vốn ai đăng nhập cũng
 * gọi được). 10 phút/lần đủ — ngưỡng cảnh báo tính theo GIỜ (`DEFAULT_BACKUP_STALE_THRESHOLD_HOURS`
 * ở `@nexamed/core`), không cần realtime.
 */
export function useBackupStatusQuery(enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'backup-status'),
    queryFn: getBackupStatus,
    enabled,
    refetchInterval: 10 * 60 * 1000,
  });
}

/** Khoảng làm mới trạng thái khi có yêu cầu "Sao lưu ngay" đang chờ container nhận/chạy xong. */
const BACKUP_RUN_POLL_MS = 5_000;

/**
 * "Cấu hình hệ thống → Sao lưu dữ liệu" (docs/DECISIONS.md #217) — `enabled` bắt buộc truyền vào (chỉ gọi
 * khi actor có `system_backup.read`, tránh 403 cho vai trò khác). `available=false` ở máy dev/cloud nên
 * `ClinicConfigPage.tsx` dựa vào đây để ẩn hẳn pill. Đang có yêu cầu "Sao lưu ngay" chưa được container
 * nhận (`runRequestedAt != null`) thì tự làm mới ~5 giây/lần cho tới khi cờ được xoá.
 */
export function useBackupConfigQuery(enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'backup-config'),
    queryFn: getBackupConfig,
    enabled,
    refetchInterval: (query) => (query.state.data?.runRequestedAt ? BACKUP_RUN_POLL_MS : false),
  });
}

function useInvalidateBackup() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'backup-config') });
    // Banner cảnh báo toàn cục (`BackupStatusBanner.tsx`) đọc cùng nguồn trạng thái.
    void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'backup-status') });
  };
}

export function useUpdateBackupConfigMutation() {
  const invalidate = useInvalidateBackup();
  return useMutation({ mutationFn: (body: UpdateBackupConfigRequest) => updateBackupConfig(body), onSuccess: invalidate });
}

export function useRunBackupNowMutation() {
  const invalidate = useInvalidateBackup();
  return useMutation({ mutationFn: () => runBackupNow(), onSuccess: invalidate });
}

/**
 * Thu ngân cơ bản (Sprint 5/6) — `ReceptionIntakeForm.tsx` dùng riêng hook này (KHÔNG dùng
 * `useClinicSettingsQuery()`): lễ tân không có `clinic_config.read` (chỉ `clinic_admin`), phát
 * hiện thật lúc kiểm bằng trình duyệt (403) — cùng lớp lỗ hổng đã gặp ở #030.
 */
export function useDeferredPaymentEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'deferred-payment-enabled'),
    queryFn: getDeferredPaymentStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Cấu hình chung" — `MyWorkSchedulePage.tsx` dùng riêng hook này (KHÔNG dùng
 * `useClinicSettingsQuery()`): MỌI nhân viên (không chỉ `clinic_admin`) cần biết công tắc này,
 * cùng lý do `useDeferredPaymentEnabledQuery` ở trên.
 */
export function useAllowStaffSelfScheduleEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'allow-staff-self-schedule-enabled'),
    queryFn: getAllowStaffSelfScheduleStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Yêu cầu mở ca trước khi thu tiền" — `InvoiceDetailPage.tsx`/`InvoiceListPage.tsx` dùng riêng
 * hook này (KHÔNG dùng `useClinicSettingsQuery()`): lễ tân/bác sĩ không có `clinic_config.read`,
 * cùng lý do `useDeferredPaymentEnabledQuery` ở trên.
 */
export function useCashierShiftRequiredEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'cashier-shift-required-enabled'),
    queryFn: getCashierShiftRequiredStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Trả hỗn hợp ví + tiền mặt/CK" — `InvoiceDetailPage.tsx` dùng riêng hook này (KHÔNG dùng `useClinicSettingsQuery()`):
 * lễ tân/thu ngân không có `clinic_config.read`, cùng lý do `useCashierShiftRequiredEnabledQuery` ở trên.
 */
export function useWalletMixedPaymentEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'wallet-mixed-payment-enabled'),
    queryFn: getWalletMixedPaymentStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Tự động thu gọn menu khi chuyển trang" — `Sidebar.tsx` dùng riêng hook này (KHÔNG dùng
 * `useClinicSettingsQuery()`): MỌI nhân viên (không chỉ `clinic_admin`) cần biết công tắc này,
 * cùng lý do `useDeferredPaymentEnabledQuery` ở trên.
 */
export function useSidebarAutoCollapseEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'sidebar-auto-collapse-enabled'),
    queryFn: getSidebarAutoCollapseStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Chế độ phòng khám 1 người" — `TopBar.tsx` dùng riêng hook này (KHÔNG dùng
 * `useClinicSettingsQuery()`): bác sĩ (không chỉ `clinic_admin`) cần biết công tắc này để mở đúng
 * dialog "Đóng ca hôm nay", cùng lý do `useDeferredPaymentEnabledQuery` ở trên.
 */
export function useSoloClinicWorkflowEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'solo-clinic-workflow-enabled'),
    queryFn: getSoloClinicWorkflowStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Có kho thuốc" (Kho Thuốc GĐ5) — `PrescriptionPanel.tsx`/`DrugPicker.tsx` dùng riêng hook này
 * (KHÔNG dùng `useClinicSettingsQuery()`): bác sĩ/điều dưỡng (không chỉ `clinic_admin`) cần biết
 * công tắc này để hiện/ẩn đúng cột tồn kho + cảnh báo vượt tồn, cùng lý do
 * `useSoloClinicWorkflowEnabledQuery` ở trên.
 */
export function usePharmacyStockTrackingEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'pharmacy-stock-tracking-enabled'),
    queryFn: getPharmacyStockTrackingStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — `DrugPicker.tsx` dùng riêng hook
 * này (KHÔNG dùng `useClinicSettingsQuery()`): bác sĩ cần biết công tắc này để hiện/ẩn đúng
 * "+ Thêm ... ngoài danh mục", cùng lý do `usePharmacyStockTrackingEnabledQuery` ở trên.
 */
export function useAllowFreeTextPrescriptionEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'allow-free-text-prescription-enabled'),
    queryFn: getAllowFreeTextPrescriptionStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Chặn kê liều lẻ cho thuốc không chia được" (#241) — màn kê đơn dùng riêng hook này (KHÔNG dùng
 * `useClinicSettingsQuery()`, cần `clinic_config.read`), cùng lý do `useAllowFreeTextPrescriptionEnabledQuery`.
 */
export function usePrescriptionSplitBlockEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'prescription-split-block-enabled'),
    queryFn: getPrescriptionSplitBlockStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Gợi ý mã ICD-10 từ ô Chẩn đoán" — màn khám dùng riêng hook này (KHÔNG dùng `useClinicSettingsQuery()`,
 * cần `clinic_config.read`): bác sĩ cần biết công tắc để hiện/ẩn khối gợi ý, cùng lý do
 * `useAllowFreeTextPrescriptionEnabledQuery` ở trên.
 */
export function useIcd10SuggestionEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'icd10-suggestion-enabled'),
    queryFn: getIcd10SuggestionStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Áp dụng BHYT" (S2-04, #243) — hồ sơ bệnh nhân, Tiếp nhận, hàng đợi, màn khám, lịch sử khám và cấu hình mẫu in đọc qua hook tự-phục vụ này (KHÔNG dùng `useClinicSettingsQuery()`,
 * cần `clinic_config.read`). Tắt thì mọi nơi ẩn hết; trước khi tải xong coi như TẮT để không nháy khung BHYT.
 */
export function useInsuranceEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'insurance-enabled'),
    queryFn: getInsuranceStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Dùng Hẹn tái khám" (#285) — menu, trang Hẹn tái khám và khối ở Tổng quan lễ tân đọc qua hook tự-phục vụ này (KHÔNG dùng `useClinicSettingsQuery()`, cần `clinic_config.read`).
 * Máy chủ vẫn là nơi chặn thật (409 FOLLOW_UP_DISABLED); web chỉ ẩn cho gọn.
 */
export function useFollowUpFeatureEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'follow-up-enabled'),
    queryFn: getFollowUpFeatureStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Dùng đối tác xét nghiệm" (#291) — menu "Gửi mẫu đối tác", danh mục đối tác và phần "Gửi đối tác" ở form dịch vụ đọc qua hook tự-phục vụ này (KHÔNG dùng `useClinicSettingsQuery()`, cần `clinic_config.read`).
 * Máy chủ vẫn là nơi chặn thật (409 LAB_PARTNER_DISABLED); web chỉ ẩn cho gọn.
 */
export function useLabPartnerEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'lab-partner-enabled'),
    queryFn: getLabPartnerFeatureStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Dùng yêu cầu cấp hàng" (#298) — menu và trang "Yêu cầu cấp hàng" đọc qua hook tự-phục vụ này (KHÔNG dùng `useClinicSettingsQuery()`, cần `clinic_config.read`).
 * Máy chủ vẫn là nơi chặn thật (409 STOCK_REQUEST_DISABLED); web chỉ ẩn cho gọn.
 */
export function useStockRequestEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'stock-request-enabled'),
    queryFn: getStockRequestFeatureStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/**
 * "Dùng Hình ảnh & Tài liệu" (#299) — tab ở hồ sơ bệnh nhân đọc qua hook tự-phục vụ này (KHÔNG dùng `useClinicSettingsQuery()`, cần `clinic_config.read`).
 * Máy chủ vẫn là nơi chặn thật (409 PATIENT_DOCUMENTS_DISABLED); web chỉ ẩn cho gọn. Trước khi tải xong coi như TẮT để tab không nháy rồi biến mất.
 */
export function usePatientDocumentsEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'patient-documents-enabled'),
    queryFn: getPatientDocumentsFeatureStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/** "Dùng tệp DICOM" (#299 bổ sung 6) — tự-phục vụ như công tắc Hình ảnh & Tài liệu; chưa tải xong coi như TẮT (khối DICOM không nháy rồi biến mất). Tắt = như hiện nay. */
export function useDicomEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'dicom-enabled'),
    queryFn: getDicomFeatureStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/** "Bắt buộc CCCD từ 18 tuổi" (#313) — tự-phục vụ; chưa tải xong coi như BẬT (đúng mặc định, form không nháy từ "tuỳ chọn" sang "bắt buộc"). */
export function useAdultNationalIdRequiredQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'adult-national-id-required'),
    queryFn: getAdultNationalIdRequiredStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

/** "Gợi ý ưu tiên trẻ dưới 2 tháng" (#339) — tự-phục vụ; chưa tải xong coi như TẮT (mặc định) nên dải không nháy hiện rồi mất. */
export function useReceptionInfantPrioritySuggestionQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'reception-infant-priority-suggestion'),
    queryFn: getReceptionInfantPrioritySuggestionStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}

export function useUpdateClinicSettingsMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateClinicSettingsRequest) => updateClinicSettings(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'settings') });
      // Lưới lịch hẹn đọc cùng dữ liệu qua GET /appointments/schedule-config (S2-09) — làm mới
      // luôn để đổi giờ làm việc/slot ở đây phản ánh ngay, không cần F5 thủ công.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'appointment', 'schedule-config') });
      // Thu ngân cơ bản — ReceptionIntakeForm.tsx đọc qua hook tự-phục vụ riêng (useDeferredPaymentEnabledQuery), làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'deferred-payment-enabled') });
      // "Cấu hình chung" — MyWorkSchedulePage.tsx đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'allow-staff-self-schedule-enabled') });
      // "Tạm nghỉ / Đóng ca" — TopBar/board đọc qua hook tự-phục vụ riêng (useDoctorAvailabilityPolicyQuery), làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'doctor-availability-policy') });
      // "Yêu cầu mở ca trước khi thu tiền" — Thu ngân đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'cashier-shift-required-enabled') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'wallet-mixed-payment-enabled') });
      // "Gợi ý mã ICD-10" — màn khám đọc qua hook tự-phục vụ riêng (useIcd10SuggestionEnabledQuery), làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'icd10-suggestion-enabled') });
      // "Áp dụng BHYT" (S2-04) — mọi màn đọc qua hook tự-phục vụ riêng (useInsuranceEnabledQuery), làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'insurance-enabled') });
      // "Bắt buộc CCCD từ 18 tuổi" (#313) — form bệnh nhân đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'adult-national-id-required') });
      // "Gợi ý ưu tiên trẻ dưới 2 tháng" (#339) — màn Tiếp nhận đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'reception-infant-priority-suggestion') });
      // "Dùng Hẹn tái khám" (#285) — menu/trang/Tổng quan đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'follow-up-enabled') });
      // "Dùng đối tác xét nghiệm" (#291) — menu/danh mục/form dịch vụ đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'lab-partner-enabled') });
      // "Tự động thu gọn menu khi chuyển trang" — Sidebar.tsx đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'sidebar-auto-collapse-enabled') });
      // "Chế độ phòng khám 1 người" — TopBar.tsx đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'solo-clinic-workflow-enabled') });
      // "Có kho thuốc" (Kho Thuốc GĐ5) — PrescriptionPanel.tsx/DrugPicker.tsx đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'pharmacy-stock-tracking-enabled') });
      // "Kê thuốc tự do, không qua danh mục" — DrugPicker.tsx đọc qua hook tự-phục vụ riêng, làm mới luôn.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'allow-free-text-prescription-enabled') });
    },
  });
}

/** Trang "Thông tin phòng khám" (2026-08-13). */
export function useClinicProfileQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'profile'),
    queryFn: getClinicProfile,
    staleTime: STALE_REFERENCE_MS,
  });
}

/** Đầu thanh menu và đầu bản in đọc tên/logo qua `print-header` (cache riêng) — đổi thông tin hoặc logo ở đây phải làm mới luôn, không để chờ hết hạn cache. */
function useInvalidatePrintHeader() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'print-header') });
}

export function useUpdateClinicProfileMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidatePrintHeader = useInvalidatePrintHeader();
  return useMutation({
    mutationFn: (body: UpdateClinicProfileRequest) => updateClinicProfile(body),
    onSuccess: (updated: ClinicProfile) => {
      queryClient.setQueryData(queryKey(tenantId, 'clinic', 'profile'), updated);
      invalidatePrintHeader();
    },
  });
}

/** 2 mutation logo set thẳng cache, không cần refetch — cùng mẫu `useUploadPatientPhotoMutation`. */
export function useUploadClinicLogoMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidatePrintHeader = useInvalidatePrintHeader();
  return useMutation({
    mutationFn: ({ file, version }: { file: File; version: number }) => uploadClinicLogo(file, version),
    onSuccess: (updated: ClinicProfile) => {
      queryClient.setQueryData(queryKey(tenantId, 'clinic', 'profile'), updated);
      invalidatePrintHeader();
    },
  });
}

export function useUploadClinicPrintLogoMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  const invalidatePrintHeader = useInvalidatePrintHeader();
  return useMutation({
    mutationFn: ({ file, version }: { file: File; version: number }) => uploadClinicPrintLogo(file, version),
    onSuccess: (updated: ClinicProfile) => {
      queryClient.setQueryData(queryKey(tenantId, 'clinic', 'profile'), updated);
      invalidatePrintHeader();
    },
  });
}

/** Pane "Phòng khám" (Quản trị, docs/DECISIONS.md #054) — không phân trang, cùng lý do `useReferenceCatalogQuery`. */
export function useRoomsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'clinic', 'rooms'), queryFn: listRooms, staleTime: STALE_OPTIONS_MS });
}

export function useCreateRoomMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateRoomRequest) => createRoom(body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'rooms') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'room-options') });
    },
  });
}

export function useUpdateRoomMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateRoomRequest }) => updateRoom(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'rooms') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'room-options') });
    },
  });
}

/**
 * "Phòng làm việc hôm nay" (docs/DECISIONS.md #054) — chỉ bật cho vai trò `doctor`; tenant 0-1
 * phòng active thì `items` rỗng/1 phần tử, `RoomSessionGate.tsx` tự không hiện gì thêm (quyết
 * định "tự động ẩn hoàn toàn ở quy mô nhỏ" đã chốt qua AskUserQuestion).
 */
export function useRoomOptionsQuery() {
  const { tenantId } = useAppConfig();
  const user = useAuthStore((s) => s.user);
  const isDoctor = user?.roles.some((role) => DOCTOR_ONLY_ROLES.includes(role)) ?? false;
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'room-options'),
    queryFn: getRoomOptions,
    enabled: isDoctor,
    staleTime: STALE_REFERENCE_MS,
  });
}

/** `enabled` do caller quyết định (RoomSessionGate chỉ bật khi có ≥2 phòng, tránh gọi thừa ở quy mô nhỏ). */
export function useMyRoomSessionQuery(enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'my-room-session'),
    queryFn: getMyRoomSession,
    enabled,
  });
}

/** "Tầng" (docs/DECISIONS.md #055) — không phân trang, cùng lý do `useRoomsQuery`. */
export function useFloorsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'clinic', 'floors'), queryFn: listFloors, staleTime: STALE_OPTIONS_MS });
}

export function useCreateFloorMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateFloorRequest) => createFloor(body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'floors') }),
  });
}

export function useUpdateFloorMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateFloorRequest }) => updateFloor(id, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'floors') });
      // Phòng hiện tên tầng ngay trong danh sách — đổi tên tầng phải phản ánh lại.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'rooms') });
    },
  });
}

/** "Bàn khám / Ghế" (docs/DECISIONS.md #055) — scoped theo `roomId`, chỉ fetch khi dialog mở (truyền `roomId` khác rỗng). */
export function useExamStationsQuery(roomId: string | null) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'exam-stations', roomId ?? ''),
    queryFn: () => listExamStations(roomId!),
    enabled: roomId !== null,
  });
}

export function useCreateExamStationMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateExamStationRequest) => createExamStation(body),
    onSuccess: (created) => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'exam-stations', created.roomId) });
      // examStationCount hiện ngay ở danh sách Phòng — làm mới cùng lúc.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'rooms') });
    },
  });
}

export function useUpdateExamStationMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateExamStationRequest }) => updateExamStation(id, body),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'exam-stations', updated.roomId) });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'rooms') });
    },
  });
}

/** "Ca làm việc" (docs/DECISIONS.md #101) — không phân trang, cùng lý do `useRoomsQuery`. Bảng RIÊNG theo tenant. */
export function useWorkShiftsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'clinic', 'work-shifts'), queryFn: listWorkShifts, staleTime: STALE_OPTIONS_MS });
}

export function useCreateWorkShiftMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateWorkShiftRequest) => createWorkShift(body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'work-shifts') }),
  });
}

export function useUpdateWorkShiftMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: UpdateWorkShiftRequest }) => updateWorkShift(id, body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'work-shifts') }),
  });
}

/** "Cấu hình mẫu mã phát sinh" (docs/DECISIONS.md #114) — 7 loại mã nghiệp vụ, không phân trang. */
export function useBusinessCodeTemplatesQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'clinic', 'business-code-templates'), queryFn: listBusinessCodeTemplates, staleTime: STALE_REFERENCE_MS });
}

/** Cấu hình đơn “N” (#356). Luôn tải lại khi mở vì danh sách người thêm được đổi theo tài khoản. */
export function useNarcoticSettingsQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'clinic', 'narcotic-settings'), queryFn: getNarcoticSettings });
}

export function useUpdateNarcoticSettingsMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateNarcoticSettingsRequest) => updateNarcoticSettings(body),
    onSuccess: (data) => queryClient.setQueryData(queryKey(tenantId, 'clinic', 'narcotic-settings'), data),
  });
}

/** Bảng ánh xạ loại thuốc → loại đơn (#242, giai đoạn 2) — trang "Loại đơn thuốc". */
export function usePrescriptionKindMappingQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'clinic', 'prescription-kind-mapping'), queryFn: getPrescriptionKindMapping, staleTime: STALE_REFERENCE_MS });
}

export function useUpdatePrescriptionKindMappingMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdatePrescriptionKindMappingRequest) => updatePrescriptionKindMapping(body),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'prescription-kind-mapping') }),
  });
}

/** Chi nhánh nào đã có mã cơ sở KCB hợp lệ (mã đơn thuốc chuẩn Bộ Y tế, #242) — chỉ tải khi hộp thoại đang mở. */
export function usePrescriptionStandardReadinessQuery(enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'prescription-standard-readiness'),
    queryFn: getPrescriptionStandardReadiness,
    enabled,
  });
}

export function useUpdateBusinessCodeTemplateMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ codeType, body }: { codeType: BusinessCodeType; body: UpdateBusinessCodeTemplateRequest }) =>
      updateBusinessCodeTemplate(codeType, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'business-code-templates') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'prescription-standard-readiness') });
    },
  });
}

/**
 * "Tạm nghỉ / Đóng ca" — board điều phối lễ tân (chỉ liệt kê bác sĩ BREAK/ENDED hôm nay).
 * `refetchInterval: 30_000` — đúng pattern polling chuẩn của dự án (không có WebSocket, cùng
 * `useReceptionListQuery`/`useAppointmentsByDateQuery`), giữ badge cập nhật mà không cần F5.
 */
export function useDoctorAvailabilityTodayQuery(enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'doctor-availability-today'),
    queryFn: getDoctorAvailabilityToday,
    refetchInterval: 30_000,
    enabled,
  });
}

/** Popup xác nhận "Đóng ca hôm nay" — tổng hợp ca khám trong ngày. Không `refetchInterval`, chỉ tải
 * đúng 1 lần khi mở dialog (`enabled` theo `doctorId`), khác `useDoctorAvailabilityTodayQuery`. */
export function useDoctorShiftSummaryQuery(doctorId: string, date?: string) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'doctor-shift-summary', doctorId, date ?? 'today'),
    queryFn: () => getDoctorShiftSummary(doctorId, date),
  });
}

/**
 * Trạng thái đóng ca của CHÍNH bác sĩ đang đăng nhập: các ngày trước chưa đóng (chặn khám) + giờ nhắc đóng ca hôm nay
 * theo ca đã xếp. Làm mới mỗi phút và khi quay lại cửa sổ, để chip "quá giờ" và dải cảnh báo luôn đúng (không WebSocket).
 */
export function useMyClosingStateQuery(enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'my-closing-state'),
    queryFn: getMyClosingState,
    refetchInterval: 60_000,
    enabled,
  });
}

/** Dải nhắc của lễ tân/quản trị — bác sĩ nào còn ngày chưa đóng ca. */
export function usePendingClosuresBoardQuery(enabled = true) {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'pending-closures-board'),
    queryFn: getPendingClosuresBoard,
    refetchInterval: 60_000,
    enabled,
  });
}

/** "Đóng ca ngày trước" — làm mới ngay dải/chip, bảng trạng thái hôm nay và hàng đợi (lượt dở trả về hàng chờ chung). */
export function useClosePendingShiftsMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ doctorId, body }: { doctorId: string; body: ClosePendingRequest }) => closePendingShifts(doctorId, body),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'my-closing-state') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'pending-closures-board') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'doctor-availability-today') });
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
    },
  });
}

/** Tự-phục vụ — mọi vai trò đã đăng nhập gọi được (không cần `clinic_config.read`), đúng khuôn `useDeferredPaymentEnabledQuery`. */
export function useDoctorAvailabilityPolicyQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'doctor-availability-policy'),
    queryFn: getDoctorAvailabilityPolicy,
    staleTime: STALE_REFERENCE_MS,
  });
}

export function useSetDoctorAvailabilityMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ doctorId, body }: { doctorId: string; body: SetDoctorAvailabilityRequest }) => setDoctorAvailability(doctorId, body),
    onSuccess: (updated: DoctorAvailability) => {
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'clinic', 'doctor-availability-today') });
      // "Đóng ca" trả nhiều lượt khám về hàng chờ chung Khoa — làm mới danh sách điều phối ngay.
      if (updated.status === 'ENDED') {
        void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'reception') });
      }
    },
  });
}

export function useSetRoomSessionMutation() {
  const { tenantId } = useAppConfig();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: SetRoomSessionRequest) => setMyRoomSession(body),
    onSuccess: (session: RoomSession) => {
      queryClient.setQueryData(queryKey(tenantId, 'clinic', 'my-room-session'), session);
      // Danh sách bác sĩ ở Đặt lịch/Tiếp nhận hiện currentRoomName — làm mới ngay, không cần F5.
      void queryClient.invalidateQueries({ queryKey: queryKey(tenantId, 'appointment', 'doctors') });
    },
  });
}

/** "Phiếu hướng dẫn dùng thuốc" (#351) — màn khám và quầy phát thuốc hỏi có hiện nút in hay không; chưa tải xong thì chưa hiện. */
export function useMedicationGuideEnabledQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({
    queryKey: queryKey(tenantId, 'clinic', 'medication-guide-enabled'),
    queryFn: getMedicationGuideStatus,
    staleTime: STALE_REFERENCE_MS,
  });
}
