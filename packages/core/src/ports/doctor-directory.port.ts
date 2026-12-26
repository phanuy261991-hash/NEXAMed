/**
 * Đọc danh sách bác sĩ đang active — dùng cho màn hình Lịch hẹn (S2-09, dựng cột theo bác sĩ) và
 * khu vực Điều phối Bác sĩ/Khoa ở Tiếp nhận (#064). Dữ liệu bác sĩ thuộc module `iam`
 * (`user_account`/`user_role`/`role`/`department`); `appointment`/`reception`/`encounter` không
 * được import thẳng service/repository của `iam` (.claude/docs/coding-standards.md mục "Ranh giới
 * module") nên khai báo port này, cùng mẫu `PatientReaderPort` được nêu làm ví dụ trong tài liệu
 * đó. Adapter thật (`apps/api/src/infrastructure/directory/doctor-directory.adapter.ts`) đọc trực
 * tiếp `user_account`/`department` — đã lọc `tenant_id` theo RLS, không phải no-op.
 */
export interface DoctorDirectoryPort {
  /** `branchId` = chỉ bác sĩ được làm việc ở chi nhánh đó (docs/DECISIONS.md #231); công ty ≤ 1 chi nhánh hoạt động thì mọi bác sĩ. */
  listActiveDoctors(
    tenantId: string,
    branchId: string,
  ): Promise<{ id: string; fullName: string; displayName: string | null; departmentId: string | null; licenseNo: string | null }[]>;
  /**
   * "Hàng đợi ảo" (#064) — server tự suy `departmentId` từ hồ sơ bác sĩ khi Tiếp nhận/Check-in chọn
   * "đích danh bác sĩ", KHÔNG tin giá trị `departmentId` client tự gửi cho nhánh này (chỉ trường
   * hợp chọn "theo Khoa" mới nhận `departmentId` trực tiếp từ client). Trả `null` nếu `doctorId`
   * không tồn tại/không active — caller tự fallback `getDefaultDepartmentId()`.
   */
  getDoctorDepartmentId(tenantId: string, doctorId: string): Promise<string | null>;
  /** Khoa mặc định ("Khoa chung") — luôn tồn tại đúng 1 dòng/tenant, seed lúc tạo tenant (`seedDefaultRolesForTenant`). */
  getDefaultDepartmentId(tenantId: string): Promise<string>;
  /**
   * Tên hiển thị của user theo id — dùng để hiện "Người tiếp nhận" (`encounter.createdBy`, Danh
   * sách tiếp nhận) và mọi chỗ khác cần resolve tên diễn viên từ id thuần UUID (`created_by`/
   * `updated_by`/`actor_id` — không phải chỉ riêng bác sĩ). Id không tìm thấy (tài khoản đã xoá
   * hoặc ngoài tenant) thì bỏ qua thay vì lỗi — caller tự quyết định fallback hiển thị.
   */
  getUserFullNames(tenantId: string, userIds: string[]): Promise<Map<string, string>>;
  /** Số chứng chỉ/giấy phép hành nghề của một tài khoản; `null` = chưa khai (nhắc khi ký đơn, TT 26/2025). */
  getUserLicenseNo(tenantId: string, userId: string): Promise<string | null>;
  /**
   * Tên mọi Khoa/Phòng đang active theo id — dùng cho "Xuất Excel" Danh sách tiếp nhận (đúng dữ
   * liệu `departmentNameById` mà `ReceptionListPage.tsx` đã tự tra qua `GET /departments/options`,
   * chỉ khác là tra ở backend cho file Excel). Không lọc theo id cụ thể — đúng khuôn
   * `listActiveOptions()` phía frontend gọi (luôn lấy toàn bộ, không phải chỉ id đang cần).
   */
  getDepartmentNames(tenantId: string): Promise<Map<string, string>>;
}

export const DOCTOR_DIRECTORY_PORT = Symbol('DOCTOR_DIRECTORY_PORT');
