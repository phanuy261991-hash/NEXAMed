import type {
  InsuranceStatus,
  FollowUpFeatureStatus,
  LabPartnerFeatureStatus,
  StockRequestFeatureStatus,
  PatientDocumentsFeatureStatus,
  AdultNationalIdRequiredStatus,
  ReceptionInfantPrioritySuggestionStatus,
  DicomFeatureStatus,
  AllowFreeTextPrescriptionStatus,
  MedicationGuideStatus,
  PrescriptionSplitBlockStatus,
  AllowStaffSelfScheduleStatus,
  BackupConfigResponse,
  BackupRunRequestResponse,
  BackupStatusResponse,
  UpdateBackupConfigRequest,
  SidebarAutoCollapseStatus,
  BusinessCodeTemplateItem,
  BusinessCodeType,
  PrescriptionStandardReadinessResponse,
  PrescriptionKindMappingResponse,
  NarcoticSettingsResponse,
  UpdateNarcoticSettingsRequest,
  UpdatePrescriptionKindMappingRequest,
  CashierShiftRequiredStatus,
  WalletMixedPaymentStatus,
  ClinicProfile,
  ClinicSettings,
  CreateExamStationRequest,
  DeferredPaymentStatus,
  Icd10SuggestionStatus,
  CreateFloorRequest,
  CreateRoomRequest,
  ClosePendingRequest,
  ClosePendingResponse,
  DoctorAvailability,
  DoctorAvailabilityBoardResponse,
  DoctorClosingState,
  DoctorPendingClosuresBoard,
  DoctorAvailabilityPolicy,
  DoctorShiftSummary,
  ExamStationSummary,
  FloorSummary,
  ListExamStationsResponse,
  ListFloorsResponse,
  ListRoomOptionsResponse,
  ListRoomsResponse,
  PharmacyStockTrackingStatus,
  RoomSession,
  RoomSummary,
  SetDoctorAvailabilityRequest,
  SetRoomSessionRequest,
  SoloClinicWorkflowStatus,
  UpdateClinicProfileRequest,
  UpdateClinicSettingsRequest,
  UpdateExamStationRequest,
  UpdateFloorRequest,
  UpdateRoomRequest,
  CreateWorkShiftRequest,
  ListWorkShiftsResponse,
  UpdateWorkShiftRequest,
  UpdateBusinessCodeTemplateRequest,
  WorkShiftItem,
} from '@nexamed/shared';
import { getApiClient, unwrap, uploadFile } from '../../shared/api/client';

export async function getClinicSettings(): Promise<ClinicSettings> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings')) as ClinicSettings;
}

export async function updateClinicSettings(body: UpdateClinicSettingsRequest): Promise<ClinicSettings> {
  return unwrap(await getApiClient().PATCH('/api/v1/clinic-settings', { body })) as ClinicSettings;
}

/** Thu ngân cơ bản (Sprint 5/6) — tự-phục vụ, không cần `clinic_config.read` (đúng khuôn `GET /appointments/doctors`). */
export async function getDeferredPaymentStatus(): Promise<DeferredPaymentStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/deferred-payment-enabled')) as DeferredPaymentStatus;
}

/** "Cấu hình chung" — tự-phục vụ, không cần `clinic_config.read` (đúng khuôn `getDeferredPaymentStatus`). */
export async function getAllowStaffSelfScheduleStatus(): Promise<AllowStaffSelfScheduleStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/allow-staff-self-schedule-enabled')) as AllowStaffSelfScheduleStatus;
}

/** "Yêu cầu mở ca trước khi thu tiền" (2026-09-04) — tự-phục vụ, không cần `clinic_config.read` (đúng khuôn `getDeferredPaymentStatus`). */
export async function getCashierShiftRequiredStatus(): Promise<CashierShiftRequiredStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/cashier-shift-required-enabled')) as CashierShiftRequiredStatus;
}

/** "Trả hỗn hợp ví + tiền mặt/CK" (docs/DECISIONS.md #208) — tự-phục vụ, không cần `clinic_config.read`. */
export async function getWalletMixedPaymentStatus(): Promise<WalletMixedPaymentStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/wallet-mixed-payment-enabled')) as WalletMixedPaymentStatus;
}

/** "Tự động thu gọn menu khi chuyển trang" (2026-09-07) — tự-phục vụ, không cần `clinic_config.read` (đúng khuôn `getDeferredPaymentStatus`). */
export async function getSidebarAutoCollapseStatus(): Promise<SidebarAutoCollapseStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/sidebar-auto-collapse-enabled')) as SidebarAutoCollapseStatus;
}

/** "Chế độ phòng khám 1 người" (2026-09-14) — tự-phục vụ, không cần `clinic_config.read` (đúng khuôn `getDeferredPaymentStatus`). */
export async function getSoloClinicWorkflowStatus(): Promise<SoloClinicWorkflowStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/solo-clinic-workflow-enabled')) as SoloClinicWorkflowStatus;
}

/** "Có kho thuốc" (Kho Thuốc GĐ5) — tự-phục vụ, không cần `clinic_config.read` (đúng khuôn `getDeferredPaymentStatus`). */
export async function getPharmacyStockTrackingStatus(): Promise<PharmacyStockTrackingStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/pharmacy-stock-tracking-enabled')) as PharmacyStockTrackingStatus;
}

/** "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — tự-phục vụ, không cần `clinic_config.read` (đúng khuôn `getDeferredPaymentStatus`). */
export async function getAllowFreeTextPrescriptionStatus(): Promise<AllowFreeTextPrescriptionStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/allow-free-text-prescription-enabled')) as AllowFreeTextPrescriptionStatus;
}

/** "Chặn kê liều lẻ cho thuốc không chia được" (#241) — tự-phục vụ, không cần `clinic_config.read`. */
export async function getMedicationGuideStatus(): Promise<MedicationGuideStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/medication-guide-enabled')) as MedicationGuideStatus;
}

export async function getPrescriptionSplitBlockStatus(): Promise<PrescriptionSplitBlockStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/prescription-split-block-enabled')) as PrescriptionSplitBlockStatus;
}

export async function getIcd10SuggestionStatus(): Promise<Icd10SuggestionStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/icd10-suggestion-enabled')) as Icd10SuggestionStatus;
}

/** "Áp dụng BHYT" (S2-04, #243) — tự-phục vụ, mọi nhân viên đọc được để web ẩn/hiện khung thẻ, nhãn BHYT và ô tích in. */
export async function getInsuranceStatus(): Promise<InsuranceStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/insurance-enabled')) as InsuranceStatus;
}

/** "Dùng Hẹn tái khám" (#285) — tự-phục vụ, mọi nhân viên đọc được để web ẩn/hiện mục menu, trang và khối ở Tổng quan lễ tân. */
export async function getFollowUpFeatureStatus(): Promise<FollowUpFeatureStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/follow-up-enabled')) as FollowUpFeatureStatus;
}

/** "Dùng đối tác xét nghiệm" (#291) — tự-phục vụ, mọi nhân viên đọc được để web ẩn/hiện menu và phần đối tác ở form dịch vụ. */
export async function getLabPartnerFeatureStatus(): Promise<LabPartnerFeatureStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/lab-partner-enabled')) as LabPartnerFeatureStatus;
}

/** "Dùng yêu cầu cấp hàng" (#298) — tự-phục vụ, mọi nhân viên đọc được để web ẩn/hiện menu và trang. */
export async function getStockRequestFeatureStatus(): Promise<StockRequestFeatureStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/stock-request-enabled')) as StockRequestFeatureStatus;
}

/** "Dùng Hình ảnh & Tài liệu" (#299) — tự-phục vụ, mọi nhân viên đọc được để web ẩn/hiện tab ở hồ sơ bệnh nhân. */
export async function getPatientDocumentsFeatureStatus(): Promise<PatientDocumentsFeatureStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/patient-documents-enabled')) as PatientDocumentsFeatureStatus;
}

/** "Dùng tệp DICOM" (#299 bổ sung 6) — tự-phục vụ, mọi nhân viên đọc được để ẩn/hiện khối DICOM ở kết quả và trình xem. */
export async function getDicomFeatureStatus(): Promise<DicomFeatureStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/dicom-enabled')) as DicomFeatureStatus;
}

/** "Bắt buộc CCCD từ 18 tuổi" (#313) — tự-phục vụ, lễ tân/mọi người tạo hồ sơ đọc được để form đánh dấu ô CCCD bắt buộc hay không. */
export async function getAdultNationalIdRequiredStatus(): Promise<AdultNationalIdRequiredStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/adult-national-id-required')) as AdultNationalIdRequiredStatus;
}

/** "Gợi ý ưu tiên trẻ dưới 2 tháng" (#339) — tự-phục vụ, màn Tiếp nhận đọc để biết có hiện dải gợi ý hay không. */
export async function getReceptionInfantPrioritySuggestionStatus(): Promise<ReceptionInfantPrioritySuggestionStatus> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/reception-infant-priority-suggestion')) as ReceptionInfantPrioritySuggestionStatus;
}

/** S6-01 (ADM-04) — chỉ `clinic_admin` gọi được (`clinic_config.read`), dùng cho banner cảnh báo toàn cục. */
export async function getBackupStatus(): Promise<BackupStatusResponse> {
  return unwrap(await getApiClient().GET('/api/v1/backup-status')) as BackupStatusResponse;
}

/** "Cấu hình hệ thống → Sao lưu dữ liệu" (docs/DECISIONS.md #217) — quyền `system_backup.read/manage`, kèm sẵn trạng thái lần sao lưu gần nhất. */
export async function getBackupConfig(): Promise<BackupConfigResponse> {
  return unwrap(await getApiClient().GET('/api/v1/backup-config')) as BackupConfigResponse;
}

export async function updateBackupConfig(body: UpdateBackupConfigRequest): Promise<BackupConfigResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/backup-config', { body })) as BackupConfigResponse;
}

export async function runBackupNow(): Promise<BackupRunRequestResponse> {
  return unwrap(await getApiClient().POST('/api/v1/backup-config/run-now')) as BackupRunRequestResponse;
}

/** Trang "Thông tin phòng khám" (2026-08-13) — GET/PATCH cùng contract `clinic-settings` phía trên. */
export async function getClinicProfile(): Promise<ClinicProfile> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-profile')) as ClinicProfile;
}

export async function updateClinicProfile(body: UpdateClinicProfileRequest): Promise<ClinicProfile> {
  return unwrap(await getApiClient().PATCH('/api/v1/clinic-profile', { body })) as ClinicProfile;
}

/** Upload logo — multipart, xem shared/api/client.ts#uploadFile (cùng mẫu uploadPatientPhoto). */
export async function uploadClinicLogo(file: File, version: number): Promise<ClinicProfile> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('version', String(version));
  return uploadFile<ClinicProfile>('/api/v1/clinic-profile/logo', formData);
}

export async function uploadClinicPrintLogo(file: File, version: number): Promise<ClinicProfile> {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('version', String(version));
  return uploadFile<ClinicProfile>('/api/v1/clinic-profile/print-logo', formData);
}

/** Pane "Phòng khám" (Quản trị, docs/DECISIONS.md #054) — CRUD đầy đủ, `clinic_config.*` (RoomController có sẵn từ S2-07). */
export async function listRooms(): Promise<ListRoomsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/rooms')) as ListRoomsResponse;
}

export async function createRoom(body: CreateRoomRequest): Promise<RoomSummary> {
  return unwrap(await getApiClient().POST('/api/v1/rooms', { body })) as RoomSummary;
}

export async function updateRoom(id: string, body: UpdateRoomRequest): Promise<RoomSummary> {
  return unwrap(await getApiClient().PATCH('/api/v1/rooms/{id}', { params: { path: { id } }, body })) as RoomSummary;
}

/** "Phòng làm việc hôm nay" (docs/DECISIONS.md #054) — tự-phục vụ, không cần `clinic_config.*`. */
export async function getRoomOptions(): Promise<ListRoomOptionsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/rooms/options')) as ListRoomOptionsResponse;
}

export async function getMyRoomSession(): Promise<RoomSession | null> {
  return unwrap(await getApiClient().GET('/api/v1/rooms/my-session')) as RoomSession | null;
}

/** "Ca làm việc" (docs/DECISIONS.md #101) — CRUD đầy đủ, `clinic_config.*`, bảng RIÊNG theo tenant (khác `reference_catalog`). */
export async function listWorkShifts(): Promise<ListWorkShiftsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/work-shifts')) as ListWorkShiftsResponse;
}

export async function createWorkShift(body: CreateWorkShiftRequest): Promise<WorkShiftItem> {
  return unwrap(await getApiClient().POST('/api/v1/work-shifts', { body })) as WorkShiftItem;
}

export async function updateWorkShift(id: string, body: UpdateWorkShiftRequest): Promise<WorkShiftItem> {
  return unwrap(await getApiClient().PATCH('/api/v1/work-shifts/{id}', { params: { path: { id } }, body })) as WorkShiftItem;
}

export async function setMyRoomSession(body: SetRoomSessionRequest): Promise<RoomSession> {
  return unwrap(await getApiClient().PUT('/api/v1/rooms/my-session', { body })) as RoomSession;
}

/** "Tầng" (docs/DECISIONS.md #055) — cấp cha tùy chọn của `room`. */
export async function listFloors(): Promise<ListFloorsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/floors')) as ListFloorsResponse;
}

export async function createFloor(body: CreateFloorRequest): Promise<FloorSummary> {
  return unwrap(await getApiClient().POST('/api/v1/floors', { body })) as FloorSummary;
}

export async function updateFloor(id: string, body: UpdateFloorRequest): Promise<FloorSummary> {
  return unwrap(await getApiClient().PATCH('/api/v1/floors/{id}', { params: { path: { id } }, body })) as FloorSummary;
}

/** "Bàn khám / Ghế" (docs/DECISIONS.md #055) — cấp con bắt buộc thuộc 1 `room`. */
export async function listExamStations(roomId: string): Promise<ListExamStationsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/exam-stations', { params: { query: { roomId } } })) as ListExamStationsResponse;
}

export async function createExamStation(body: CreateExamStationRequest): Promise<ExamStationSummary> {
  return unwrap(await getApiClient().POST('/api/v1/exam-stations', { body })) as ExamStationSummary;
}

export async function updateExamStation(id: string, body: UpdateExamStationRequest): Promise<ExamStationSummary> {
  return unwrap(await getApiClient().PATCH('/api/v1/exam-stations/{id}', { params: { path: { id } }, body })) as ExamStationSummary;
}

/** "Tạm nghỉ / Đóng ca" — board điều phối hôm nay (chỉ liệt kê bác sĩ BREAK/ENDED; không có = ACTIVE ngầm định). */
export async function getDoctorAvailabilityToday(): Promise<DoctorAvailabilityBoardResponse> {
  return unwrap(await getApiClient().GET('/api/v1/doctor-availability/today')) as DoctorAvailabilityBoardResponse;
}

/** Tự-phục vụ — không cần `clinic_config.read` (đúng khuôn `getDeferredPaymentStatus`). */
export async function getDoctorAvailabilityPolicy(): Promise<DoctorAvailabilityPolicy> {
  return unwrap(await getApiClient().GET('/api/v1/doctor-availability/policy')) as DoctorAvailabilityPolicy;
}

export async function setDoctorAvailability(doctorId: string, body: SetDoctorAvailabilityRequest): Promise<DoctorAvailability> {
  return unwrap(
    await getApiClient().PUT('/api/v1/doctor-availability/{doctorId}', { params: { path: { doctorId } }, body }),
  ) as DoctorAvailability;
}

/** Popup xác nhận "Đóng ca hôm nay" — tổng hợp ca khám trong ngày (mockup duyệt trước khi code). */
export async function getDoctorShiftSummary(doctorId: string, date?: string): Promise<DoctorShiftSummary> {
  return unwrap(
    await getApiClient().GET('/api/v1/doctor-availability/{doctorId}/shift-summary', { params: { path: { doctorId }, query: date ? { date } : {} } }),
  ) as DoctorShiftSummary;
}

/** Thanh đỉnh của bác sĩ: các ngày chưa đóng ca (chặn khám) + giờ nhắc đóng ca hôm nay theo ca đã xếp. Tính cho chính người gọi. */
export async function getMyClosingState(): Promise<DoctorClosingState> {
  return unwrap(await getApiClient().GET('/api/v1/doctor-availability/me/closing-state')) as DoctorClosingState;
}

/** Dải nhắc của lễ tân/quản trị: bác sĩ ở chi nhánh đang làm việc còn ngày chưa đóng ca. */
export async function getPendingClosuresBoard(): Promise<DoctorPendingClosuresBoard> {
  return unwrap(await getApiClient().GET('/api/v1/doctor-availability/pending-closures')) as DoctorPendingClosuresBoard;
}

/** "Đóng ca ngày trước" — đóng TẤT CẢ ngày còn chưa đóng của bác sĩ (máy chủ tự tính lại danh sách ngày). */
export async function closePendingShifts(doctorId: string, body: ClosePendingRequest): Promise<ClosePendingResponse> {
  return unwrap(
    await getApiClient().POST('/api/v1/doctor-availability/{doctorId}/close-pending', { params: { path: { doctorId } }, body }),
  ) as ClosePendingResponse;
}

/** "Cấu hình mẫu mã phát sinh" (docs/DECISIONS.md #114) — 7 loại mã nghiệp vụ. */
export async function listBusinessCodeTemplates(): Promise<{ items: BusinessCodeTemplateItem[] }> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/code-templates')) as { items: BusinessCodeTemplateItem[] };
}

/** Cấu hình đơn “N”: công tắc và người được kê, chung cả công ty (#356). */
export async function getNarcoticSettings(): Promise<NarcoticSettingsResponse> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/narcotic-prescription')) as NarcoticSettingsResponse;
}

export async function updateNarcoticSettings(body: UpdateNarcoticSettingsRequest): Promise<NarcoticSettingsResponse> {
  return unwrap(await getApiClient().PUT('/api/v1/clinic-settings/narcotic-prescription', { body })) as NarcoticSettingsResponse;
}

/** Bảng ánh xạ loại thuốc → loại đơn Bộ Y tế C/N/H/Y (#242, giai đoạn 2). */
export async function getPrescriptionKindMapping(): Promise<PrescriptionKindMappingResponse> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/prescription-kind-mapping')) as PrescriptionKindMappingResponse;
}

export async function updatePrescriptionKindMapping(body: UpdatePrescriptionKindMappingRequest): Promise<PrescriptionKindMappingResponse> {
  return unwrap(await getApiClient().PATCH('/api/v1/clinic-settings/prescription-kind-mapping', { body })) as PrescriptionKindMappingResponse;
}

/** Mã đơn thuốc chuẩn Bộ Y tế (#242) — chi nhánh nào đã/chưa có mã cơ sở KCB để bật được chế độ chuẩn. */
export async function getPrescriptionStandardReadiness(): Promise<PrescriptionStandardReadinessResponse> {
  return unwrap(await getApiClient().GET('/api/v1/clinic-settings/code-templates/prescription-standard-readiness')) as PrescriptionStandardReadinessResponse;
}

export async function updateBusinessCodeTemplate(codeType: BusinessCodeType, body: UpdateBusinessCodeTemplateRequest): Promise<BusinessCodeTemplateItem> {
  return unwrap(
    await getApiClient().PATCH('/api/v1/clinic-settings/code-templates/{codeType}', { params: { path: { codeType } }, body }),
  ) as BusinessCodeTemplateItem;
}
