import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { DomainError } from '@nexamed/core';
import type { ZodError } from 'zod';

/**
 * Map lỗi sang response `{ error: { code, message, details } }` — theo .claude/docs/
 * architecture.md. Đây là bộ khung tối thiểu (DomainError + ZodError + HttpException) đủ cho
 * S1-04; mở rộng thêm mã lỗi (404 khác tenant, 403 thiếu quyền theo data_scope...) khi các
 * module sau có nhu cầu, không đổi hình dạng response.
 */
// 423 (Locked, WebDAV/RFC 4918) không có trong enum HttpStatus của NestJS — dùng number thuần.
const DOMAIN_ERROR_STATUS: Record<string, number> = {
  AUTH_INVALID_CREDENTIALS: HttpStatus.UNAUTHORIZED,
  AUTH_ACCOUNT_LOCKED: 423,
  AUTH_ACCOUNT_LOCKED_PERMANENT: 423,
  AUTH_ACCOUNT_DISABLED: HttpStatus.FORBIDDEN,
  AUTH_REFRESH_TOKEN_INVALID: HttpStatus.UNAUTHORIZED,
  AUTH_REFRESH_TOKEN_REUSED: HttpStatus.UNAUTHORIZED,
  // Đợt 4 SaaS (docs/DECISIONS.md #237) — công ty tạm ngưng (403), không có công ty ứng với địa chỉ (404), mã công ty trùng/đã tạm ngưng/đang hoạt động là xung đột trạng thái (409); mã sai định dạng rơi về 422.
  TENANT_SUSPENDED: HttpStatus.FORBIDDEN,
  TENANT_NOT_FOUND: HttpStatus.NOT_FOUND,
  PLATFORM_TENANT_CODE_TAKEN: HttpStatus.CONFLICT,
  PLATFORM_TENANT_CODE_RESERVED: HttpStatus.CONFLICT,
  PLATFORM_TENANT_CODE_UNCHANGED: HttpStatus.UNPROCESSABLE_ENTITY,
  PLATFORM_TENANT_ALREADY_SUSPENDED: HttpStatus.CONFLICT,
  PLATFORM_TENANT_NOT_SUSPENDED: HttpStatus.CONFLICT,
  PLATFORM_OTP_INVALID: HttpStatus.UNAUTHORIZED,
  PLATFORM_TENANT_ADMIN_NOT_FOUND: HttpStatus.CONFLICT,
  // Xung đột với trạng thái hiện có (trùng CCCD, mất optimistic lock) — 409, không phải 422
  // (422 dành cho vi phạm quy tắc nghiệp vụ không liên quan tới trạng thái đồng thời).
  PATIENT_DUPLICATE_NATIONAL_ID: HttpStatus.CONFLICT,
  // S5-06 (PAT-04) — hồ sơ đã gộp vào hồ sơ khác, cùng nhóm xung đột trạng thái hiện có.
  PATIENT_ALREADY_MERGED: HttpStatus.CONFLICT,
  // Khoá chống ghi trùng (docs/DECISIONS.md #257) — khoá sai định dạng là lỗi input (400); dùng lại khoá cho nội dung khác là không xử lý được (422);
  // lần gửi đầu còn đang chạy / đã xong nhưng không lưu được kết quả là xung đột trạng thái (409).
  // Khoá mã hoá hệ thống không khớp dữ liệu (#262) — trạng thái hệ thống không cho ghi trường mã hoá: 409.
  ENCRYPTION_KEY_MISMATCH: HttpStatus.CONFLICT,
  IDEMPOTENCY_KEY_INVALID: HttpStatus.BAD_REQUEST,
  IDEMPOTENCY_KEY_REUSED: HttpStatus.UNPROCESSABLE_ENTITY,
  IDEMPOTENCY_IN_PROGRESS: HttpStatus.CONFLICT,
  IDEMPOTENCY_REPLAY_UNAVAILABLE: HttpStatus.CONFLICT,
  // Sai định dạng/kích thước ảnh — lỗi input của client, không phải xung đột trạng thái.
  PATIENT_INVALID_PHOTO: HttpStatus.BAD_REQUEST,
  CLINIC_INVALID_LOGO: HttpStatus.BAD_REQUEST,
  USER_ACCOUNT_INVALID_SIGNATURE: HttpStatus.BAD_REQUEST,
  CONCURRENT_MODIFICATION: HttpStatus.CONFLICT,
  // Chi nhánh (docs/DECISIONS.md #231) — chưa chọn chi nhánh / trùng tên / ngưng chi nhánh mặc định là xung đột trạng thái (409); không được gán chi nhánh là 403;
  // BRANCH_INVALID_REFERENCE và USER_BRANCH_REQUIRED không có trong bảng nên rơi về mặc định 422.
  BRANCH_NOT_SELECTED: HttpStatus.CONFLICT,
  BRANCH_DUPLICATE_NAME: HttpStatus.CONFLICT,
  BRANCH_DEFAULT_IMMUTABLE: HttpStatus.CONFLICT,
  BRANCH_NOT_ASSIGNED: HttpStatus.FORBIDDEN,
  APPOINTMENT_SLOT_CONFLICT: HttpStatus.CONFLICT,
  APPOINTMENT_NOT_CANCELLABLE: HttpStatus.CONFLICT,
  // Lịch Tiêm chủng cả ngày (#341 lát lịch hẹn): sửa giờ/bác sĩ hoặc dời lịch theo gói qua đường thường = xung đột trạng thái; APPOINTMENT_ALL_DAY_INVALID / _DOCTOR_REQUIRED là lỗi nhập (422 mặc định).
  APPOINTMENT_ALL_DAY_NOT_EDITABLE: HttpStatus.CONFLICT,
  APPOINTMENT_MANAGED_BY_VACCINE_PACK: HttpStatus.CONFLICT,
  USER_ACCOUNT_DUPLICATE_USERNAME: HttpStatus.CONFLICT,
  REFERENCE_CATALOG_DUPLICATE_CODE: HttpStatus.CONFLICT,
  // "Đơn giá dịch vụ" (docs/DECISIONS.md #079) — C20 chặn chồng lấn ngày hiệu lực, cùng nhóm
  // APPOINTMENT_SLOT_CONFLICT ở trên (exclusion constraint DB, không phải lỗi input).
  EXAM_TYPE_PRICE_OVERLAP: HttpStatus.CONFLICT,
  // Cận lâm sàng GĐ1 (docs/DECISIONS.md #212) — cùng nhóm exclusion constraint / xung đột trạng thái ở trên.
  TECHNICAL_SERVICE_PRICE_OVERLAP: HttpStatus.CONFLICT,
  LAB_INDICATOR_VALUE_TYPE_LOCKED: HttpStatus.CONFLICT,
  // Cận lâm sàng GĐ3 — gỡ/đổi dòng chỉ định đã thu tiền/đã thực hiện: xung đột trạng thái, không phải lỗi input.
  CLINICAL_ORDER_ITEM_LOCKED: HttpStatus.CONFLICT,
  // "Khách không làm dịch vụ" (#280): dòng không bỏ được ở quầy = xung đột trạng thái; lý do ngoài danh mục = lỗi nhập (422 mặc định).
  SERVICE_DECLINE_BLOCKED: HttpStatus.CONFLICT,
  PARACLINICAL_ITEM_INVALID_STATE: HttpStatus.CONFLICT,
  BACKUP_NOT_AVAILABLE: HttpStatus.CONFLICT,
  PARACLINICAL_PAYMENT_REQUIRED: HttpStatus.CONFLICT,
  SPECIMEN_TUBE_INVALID_STATE: HttpStatus.CONFLICT,
  SPECIMEN_SCAN_REQUIRED: HttpStatus.CONFLICT,
  PARACLINICAL_RESULT_INCOMPLETE: HttpStatus.UNPROCESSABLE_ENTITY,
  // Sprint 3, Tiếp nhận — chuyển trạng thái/tạo encounter xung đột trạng thái hiện có, không phải
  // lỗi input (422 mặc định không phù hợp), cùng nhóm APPOINTMENT_* ở trên.
  ENCOUNTER_INVALID_TRANSITION: HttpStatus.CONFLICT,
  ENCOUNTER_ALREADY_EXISTS: HttpStatus.CONFLICT,
  ENCOUNTER_NOT_CHECKED_IN: HttpStatus.CONFLICT,
  // S3-05→07 — lưu SOAP/chẩn đoán ngoài IN_CONSULTATION, cùng nhóm ENCOUNTER_NOT_CHECKED_IN ở trên.
  ENCOUNTER_NOT_IN_CONSULTATION: HttpStatus.CONFLICT,
  ENCOUNTER_NOT_COMPLETED: HttpStatus.CONFLICT,
  MEDICAL_RECORD_NOTHING_TO_EXPORT: HttpStatus.CONFLICT,
  // "Hàng đợi ảo" (#064) — "Nhận ca" chậm chân, cùng nhóm ENCOUNTER_NOT_CHECKED_IN ở trên.
  ENCOUNTER_ALREADY_CLAIMED: HttpStatus.CONFLICT,
  // "Trung tâm Điều phối Tiếp nhận" — "Đổi bác sĩ" ngoài trạng thái CHECKED_IN, cùng nhóm trên.
  ENCOUNTER_NOT_REASSIGNABLE: HttpStatus.CONFLICT,
  // ADM-07 — trùng tên/còn tài khoản gán là xung đột với trạng thái hiện có (409). ROLE_IMMUTABLE
  // và ROLE_INVALID_REFERENCE không có trong bảng này nên rơi về mặc định 422 (vi phạm quy tắc
  // nghiệp vụ, không phải xung đột trạng thái đồng thời).
  ROLE_DUPLICATE_NAME: HttpStatus.CONFLICT,
  // Điều trị & Hẹn tái khám (docs/DECISIONS.md #222) — trùng tên mẫu lời dặn là xung đột (409); FOLLOW_UP_DATE_INVALID không có trong bảng nên rơi về mặc định 422.
  ADVICE_TEMPLATE_DUPLICATE_NAME: HttpStatus.CONFLICT,
  // Gói chức năng bổ sung chưa bật cho công ty (#341) — trạng thái cấu hình hiện có không cho thao tác: 409.
  MODULE_NOT_ENABLED: HttpStatus.CONFLICT,
  MODULE_IN_USE: HttpStatus.CONFLICT,
  // Danh mục vắc-xin (docs/DECISIONS.md #341) — tên trùng là xung đột trạng thái hiện có.
  VACCINE_DUPLICATE_NAME: HttpStatus.CONFLICT,
  VACCINE_PRODUCT_ALREADY_LINKED: HttpStatus.CONFLICT,
  VACCINE_PACK_TEMPLATE_DUPLICATE_NAME: HttpStatus.CONFLICT,
  VACCINE_PACK_INVOICE_DISCOUNT: HttpStatus.CONFLICT,
  VACCINE_PACK_STATE: HttpStatus.CONFLICT,
  // Gói thai sản (#369) — MATERNITY_PACK_INVALID rơi về mặc định 422.
  MATERNITY_PACK_STATE: HttpStatus.CONFLICT,
  MATERNITY_PACK_CONFLICT: HttpStatus.CONFLICT,
  VACCINE_PACK_CHANGE_LOCKED: HttpStatus.CONFLICT,
  VACCINATION_ORDER_LOCKED: HttpStatus.CONFLICT,
  VACCINATION_QUEUE_CONFLICT: HttpStatus.CONFLICT,
  VACCINATION_REFUND_BLOCKED: HttpStatus.CONFLICT,
  VACCINATION_ADMINISTER_INVALID: HttpStatus.UNPROCESSABLE_ENTITY,
  VACCINATION_ORDER_DRAFT_PENDING: HttpStatus.CONFLICT,
  VACCINATION_RECORD_INVALID: HttpStatus.UNPROCESSABLE_ENTITY,
  VACCINATION_RECORD_CONFLICT: HttpStatus.CONFLICT,
  VACCINE_ESTIMATE_LOCKED: HttpStatus.CONFLICT,
  ROLE_IN_USE: HttpStatus.CONFLICT,
  // Mở rộng ADM-01 — xung đột giữa Trạng thái làm việc tự-vô-hiệu-hoá và isActive:true yêu cầu.
  ACCOUNT_CANNOT_REACTIVATE_WHILE_RESIGNED: HttpStatus.CONFLICT,
  // Danh mục "Dị nguyên" (docs/DECISIONS.md #069) — trùng mã tự sinh (retry hết lượt), cùng nhóm
  // REFERENCE_CATALOG_DUPLICATE_CODE ở trên. ALLERGEN_GROUP_INVALID_REFERENCE không có trong bảng
  // này nên rơi về mặc định 422 (vi phạm quy tắc nghiệp vụ, không phải xung đột trạng thái).
  ALLERGEN_GROUP_DUPLICATE_CODE: HttpStatus.CONFLICT,
  ALLERGEN_DUPLICATE_CODE: HttpStatus.CONFLICT,
  // Kê đơn (Sprint 4) — sửa đơn đã ký (lớp phòng thủ, DB trigger C8 chặn cứng hơn) và trùng mã
  // thuốc là xung đột với trạng thái/dữ liệu hiện có, không phải lỗi input. PRESCRIPTION_REQUIRES_
  // DIAGNOSIS/PRESCRIPTION_EMPTY không có trong bảng này nên rơi về mặc định 422 (vi phạm quy tắc
  // nghiệp vụ, không phải xung đột trạng thái đồng thời).
  PRESCRIPTION_ALREADY_SIGNED: HttpStatus.CONFLICT,
  // Liên thông đơn thuốc quốc gia (#242 GĐ3) — sửa ô liên thông sau khi đã gửi / gửi khi công tắc tắt / đơn không ở trạng thái gửi được là xung đột trạng thái (409); thiếu quyền sửa hồ sơ bệnh nhân là 403.
  INTEROP_INFO_LOCKED: HttpStatus.CONFLICT,
  INTEROP_SEND_DISABLED: HttpStatus.CONFLICT,
  // Liên thông tiêm chủng quốc gia (#353).
  VACCINATION_INTEROP_SEND_LOCKED: HttpStatus.CONFLICT,
  VACCINATION_INTEROP_SEND_DISABLED: HttpStatus.CONFLICT,
  VACCINATION_INTEROP_DISABLED: HttpStatus.CONFLICT,
  VACCINATION_SUBMISSION_NOT_SENDABLE: HttpStatus.CONFLICT,
  // Thẻ BHYT (S2-04, #243) — công tắc "Áp dụng BHYT" tắt là xung đột trạng thái cấu hình (409), khuôn INTEROP_SEND_DISABLED.
  INSURANCE_DISABLED: HttpStatus.CONFLICT,
  // Gói Nhi N1 (#330) — chi nhánh không có loại phòng khám cần thiết để ghi vòng đầu/tiền sử sinh: xung đột trạng thái cấu hình (409).
  SPECIALTY_NOT_ENABLED: HttpStatus.CONFLICT,
  // Gói Sản phụ khoa S0 (#359): hồ sơ dài hạn và chuyên khoa của lượt khám.
  CARE_EPISODE_ALREADY_OPEN: HttpStatus.CONFLICT,
  CARE_EPISODE_CLOSED: HttpStatus.CONFLICT,
  CARE_EPISODE_ENCOUNTER_CONFLICT: HttpStatus.CONFLICT,
  CARE_EPISODE_INVALID: HttpStatus.BAD_REQUEST,
  OBGYN_INVALID: HttpStatus.BAD_REQUEST,
  GYNECOLOGICAL_EXAM_NOT_APPLICABLE: HttpStatus.CONFLICT,
  ANTENATAL_EXAM_NOT_APPLICABLE: HttpStatus.CONFLICT,
  POSTPARTUM_NOT_APPLICABLE: HttpStatus.CONFLICT,
  POSTPARTUM_ACTION_REQUIRED: HttpStatus.CONFLICT,
  ABORTION_RECORD_CONFLICT: HttpStatus.CONFLICT,
  GYN_CARE_CONFLICT: HttpStatus.CONFLICT,
  ABORTION_NOT_ALLOWED: HttpStatus.CONFLICT,
  ENCOUNTER_SPECIALTY_REQUIRED: HttpStatus.BAD_REQUEST,
  ENCOUNTER_SPECIALTY_NOT_ENABLED: HttpStatus.CONFLICT,
  // Hình ảnh & Tài liệu của bệnh nhân (#299): tệp sai định dạng/vượt dung lượng là 400; trùng tên thư mục, thư mục còn tệp, tệp tham chiếu chỉ đọc là xung đột trạng thái (409).
  PATIENT_DOCUMENT_INVALID_FILE: HttpStatus.BAD_REQUEST,
  PATIENT_DOCUMENT_FOLDER_NAME_TAKEN: HttpStatus.CONFLICT,
  PATIENT_DOCUMENT_NAME_TAKEN: HttpStatus.CONFLICT,
  PATIENT_DOCUMENT_FOLDER_NOT_EMPTY: HttpStatus.CONFLICT,
  PATIENT_DOCUMENT_READ_ONLY: HttpStatus.CONFLICT,
  PATIENT_DOCUMENTS_DISABLED: HttpStatus.CONFLICT,
  DICOM_DISABLED: HttpStatus.CONFLICT,
  // "Dùng Hẹn tái khám" tắt (#285) — xung đột trạng thái cấu hình (409), cùng khuôn INSURANCE_DISABLED.
  FOLLOW_UP_DISABLED: HttpStatus.CONFLICT,
  // "Gửi mẫu đối tác" (#291) — công tắc tắt / đối tác còn giá trả là xung đột trạng thái (409).
  LAB_PARTNER_DISABLED: HttpStatus.CONFLICT,
  LAB_PARTNER_IN_USE: HttpStatus.CONFLICT,
  INTEROP_SUBMISSION_NOT_SENDABLE: HttpStatus.CONFLICT,
  INTEROP_GUARDIAN_EDIT_FORBIDDEN: HttpStatus.FORBIDDEN,
  RESTRICTED_DIAGNOSIS_LOCKED: HttpStatus.FORBIDDEN,
  DRUG_DUPLICATE_CODE: HttpStatus.CONFLICT,
  // Mặt hàng "Chỉ dùng nội bộ" (#297) không kê đơn được — xung đột với cấu hình mặt hàng (409).
  DRUG_INTERNAL_USE_ONLY: HttpStatus.CONFLICT,
  // "Quản lý mẫu in" (#211) — trùng khổ giấy / xoá bản mặc định là xung đột trạng thái hiện có (409); khổ giấy không được mở rơi về mặc định 422.
  PRINT_TEMPLATE_DUPLICATE_PAPER: HttpStatus.CONFLICT,
  PRINT_TEMPLATE_DEFAULT_CANNOT_DELETE: HttpStatus.CONFLICT,
  // Kho Thuốc GĐ5 — trùng gõ tắt tìm thuốc, cùng nhóm DRUG_DUPLICATE_CODE ở trên.
  DRUG_DUPLICATE_SHORTCUT_CODE: HttpStatus.CONFLICT,
  // Guard chặn đổi `isBatchManaged` khi còn tồn (21/09/2026) — xung đột với trạng thái tồn kho
  // hiện có, không phải lỗi input.
  DRUG_BATCH_MANAGEMENT_CHANGE_BLOCKED: HttpStatus.CONFLICT,
  // Guard chặn đổi `baseUnitCode` khi còn tồn (#275) — cùng nhóm với dòng trên.
  DRUG_BASE_UNIT_CHANGE_BLOCKED: HttpStatus.CONFLICT,
  // Ký hồ sơ khám (Sprint 5, S5-02/03) — sửa diagnosis/clinical_note đã ký phải qua đính chính,
  // cùng nhóm PRESCRIPTION_ALREADY_SIGNED ở trên.
  CLINICAL_RECORD_ALREADY_SIGNED: HttpStatus.CONFLICT,
  // Thu ngân cơ bản (Sprint 5/6) — chặn "Nhận ca"/"Bắt đầu khám" khi lượt khám chưa thu tiền và
  // không được phép nợ, cùng nhóm ENCOUNTER_NOT_CHECKED_IN ở trên (xung đột trạng thái, không phải
  // lỗi input). INVOICE_ALREADY_PAID/INVOICE_NOT_FOUND cùng nhóm CONFLICT (thao tác lại trên phiếu
  // thu đã đổi trạng thái).
  ENCOUNTER_PAYMENT_REQUIRED: HttpStatus.CONFLICT,
  INVOICE_ALREADY_PAID: HttpStatus.CONFLICT,
  INVOICE_NOT_PAID: HttpStatus.CONFLICT,
  // #085 (huỷ lượt khám + hoàn tiền) — cùng nhóm CONFLICT: đều là "trạng thái hiện tại của phiếu
  // thu/lượt khám không cho phép thao tác này", không phải lỗi input.
  INVOICE_CLOSED: HttpStatus.CONFLICT,
  INVOICE_NOT_REFUNDABLE: HttpStatus.CONFLICT,
  // Hoàn tiền MỘT PHẦN (#203) — đã có hoàn thì không "Đánh dấu chưa thu" được (xung đột trạng thái). 3 lỗi input còn lại (dòng không hoàn được / vượt số lượng / 0đ) để mặc định 422.
  INVOICE_HAS_REFUNDS: HttpStatus.CONFLICT,
  // Chiết khấu — chỉ sửa được khi phiếu còn UNPAID, cùng nhóm CONFLICT ở trên.
  INVOICE_DISCOUNT_NOT_ALLOWED: HttpStatus.CONFLICT,
  // "Tạm nghỉ / Đóng ca" — thao tác bị cấu hình phòng khám chặn (không phải thiếu permission RBAC,
  // đã kiểm ở PermissionGuard trước đó), cùng ngữ nghĩa 403 với PERMISSION_DENIED.
  DOCTOR_AVAILABILITY_RECEPTION_DISABLED: HttpStatus.FORBIDDEN,
  DOCTOR_AVAILABILITY_EMERGENCY_DISABLED: HttpStatus.FORBIDDEN,
  // Phiên trước chưa đóng ca → chưa được "Bắt đầu khám"/"Nhận ca": xung đột với trạng thái hiện có, không phải thiếu quyền.
  DOCTOR_SHIFT_NOT_CLOSED: HttpStatus.CONFLICT,
  // "Đăng ký ca làm việc" Giai đoạn 2 — trùng đăng ký/khoá theo ngày là xung đột với trạng thái
  // hiện có, cùng nhóm CONFLICT ở trên; đặt lịch ngoài ca đã đăng ký cũng là xung đột nghiệp vụ,
  // không phải lỗi input (422 mặc định không phù hợp).
  WORK_SHIFT_ASSIGNMENT_DUPLICATE: HttpStatus.CONFLICT,
  WORK_SHIFT_ASSIGNMENT_LOCKED: HttpStatus.CONFLICT,
  WORK_SHIFT_ASSIGNMENT_MONTH_LOCKED: HttpStatus.CONFLICT,
  WORK_SHIFT_ASSIGNMENT_PAST_DATE: HttpStatus.CONFLICT,
  // "Duyệt đăng ký ca theo tháng" (#225) — xung đột với trạng thái/quy tắc hiện có.
  WORK_SHIFT_ASSIGNMENT_MONTH_NOT_OPEN: HttpStatus.CONFLICT,
  WORK_SHIFT_ASSIGNMENT_SUBMISSION_LOCKED: HttpStatus.CONFLICT,
  SCHEDULE_SUBMISSION_INVALID_STATUS: HttpStatus.CONFLICT,
  // "Đổi ca" (#225).
  SHIFT_SWAP_BLOCKED: HttpStatus.CONFLICT,
  SHIFT_SWAP_INVALID_STATUS: HttpStatus.CONFLICT,
  SHIFT_SWAP_EXPIRED: HttpStatus.CONFLICT,
  SHIFT_SWAP_NOT_ALLOWED_ACTOR: HttpStatus.FORBIDDEN,
  APPOINTMENT_OUTSIDE_WORK_SHIFT: HttpStatus.CONFLICT,
  // "Đơn xin nghỉ" (#224) — xung đột với trạng thái hiện có (bác sĩ đã nghỉ/đơn trùng/sai trạng thái).
  APPOINTMENT_DOCTOR_ON_LEAVE: HttpStatus.CONFLICT,
  // Công tắc con "Chặn cả khi bác sĩ không có ca nào trong ngày" + quota nghỉ tối thiểu/tuần (09/10/2026).
  DOCTOR_NO_SHIFT_ON_DATE: HttpStatus.CONFLICT,
  SCHEDULE_SUBMISSION_MIN_DAYS_OFF: HttpStatus.CONFLICT,
  LEAVE_REQUEST_OVERLAP: HttpStatus.CONFLICT,
  LEAVE_REQUEST_INVALID_STATUS: HttpStatus.CONFLICT,
  LEAVE_REQUEST_SELF_APPROVE: HttpStatus.FORBIDDEN,
  LEAVE_REQUEST_NOT_OWNER: HttpStatus.FORBIDDEN,
  // "Cấu hình chung" — tự đăng ký ca bị tắt, cùng nhóm DOCTOR_AVAILABILITY_*_DISABLED ở trên (thao
  // tác bị cấu hình phòng khám chặn, không phải thiếu quyền RBAC).
  WORK_SHIFT_ASSIGNMENT_SELF_SCHEDULE_DISABLED: HttpStatus.FORBIDDEN,
  // "Chốt ca" (2026-09-03) — cùng nhóm CONFLICT: trạng thái hiện tại của ca (đang mở/đã chốt) không
  // cho phép thao tác này, không phải lỗi input.
  CASHIER_SHIFT_ALREADY_OPEN: HttpStatus.CONFLICT,
  CASHIER_SHIFT_NOT_OPEN: HttpStatus.CONFLICT,
  CASHIER_SHIFT_NOT_CLOSED: HttpStatus.CONFLICT,
  // Thiếu lý do giải trình chênh lệch — lỗi input (client phải gửi kèm), không phải xung đột trạng thái.
  CASHIER_SHIFT_DISCREPANCY_REASON_REQUIRED: HttpStatus.BAD_REQUEST,
  // "Cấu hình mẫu mã phát sinh" (docs/DECISIONS.md #114) — cú pháp khuôn mẫu sai là lỗi input;
  // sửa "Số bắt đầu đếm" khi đã khoá là xung đột trạng thái (loại mã đó đã phát sinh mã đầu tiên).
  BUSINESS_CODE_TEMPLATE_INVALID: HttpStatus.BAD_REQUEST,
  BUSINESS_CODE_TEMPLATE_STARTING_VALUE_LOCKED: HttpStatus.CONFLICT,
  // Mã đơn thuốc chuẩn Bộ Y tế (#242): thiếu mã cơ sở KCB/chế độ không hỗ trợ là điều kiện chưa đủ, không phải xung đột trạng thái.
  PRESCRIPTION_FACILITY_CODE_MISSING: HttpStatus.UNPROCESSABLE_ENTITY,
  PRESCRIPTION_STANDARD_MODE_NOT_READY: HttpStatus.UNPROCESSABLE_ENTITY,
  BUSINESS_CODE_MODE_UNSUPPORTED: HttpStatus.BAD_REQUEST,
  // "Thu chi tại quầy" (Sổ quỹ & Thu chi GĐ1) — cùng nhóm CONFLICT: trạng thái hiện tại của phiếu
  // (đã duyệt/không còn chờ duyệt) không cho phép thao tác này, không phải lỗi input.
  CASH_VOUCHER_NOT_EDITABLE: HttpStatus.CONFLICT,
  CASH_VOUCHER_NOT_PENDING_APPROVAL: HttpStatus.CONFLICT,
  // "Thủ quỹ riêng" (Sổ quỹ & Thu chi GĐ2) — bật công tắc này khi "Đa thu ngân" đang tắt là input
  // không hợp lệ (thiếu ràng buộc phụ thuộc), không phải xung đột trạng thái — dùng đúng mặc định
  // UNPROCESSABLE_ENTITY của filter (khai tường minh ở đây cho dễ tra).
  CASHIER_DRAWER_SEPARATE_REQUIRES_MULTI_CASHIER: HttpStatus.UNPROCESSABLE_ENTITY,
  // "Chế độ phòng khám 1 người" ⇄ "Đa thu ngân" loại trừ lẫn nhau — cùng nhóm input không hợp lệ
  // (thiếu ràng buộc phụ thuộc) với CASHIER_DRAWER_SEPARATE_REQUIRES_MULTI_CASHIER ở trên.
  SOLO_CLINIC_WORKFLOW_CONFLICTS_WITH_MULTI_CASHIER: HttpStatus.UNPROCESSABLE_ENTITY,
  // Ví tạm ứng — số dư không đủ (chưa bật/không kèm trả hỗn hợp) và ví đã khoá là xung đột với
  // trạng thái hiện có (số dư/trạng thái ví), không phải lỗi input.
  WALLET_INSUFFICIENT_BALANCE: HttpStatus.CONFLICT,
  WALLET_CLOSED: HttpStatus.CONFLICT,
  // Kho Thuốc GĐ2 — trạng thái hiện tại của phiếu nhập kho (không còn Nháp / tồn đã bị dùng bớt)
  // không cho phép thao tác này, không phải lỗi input.
  STOCK_RECEIPT_NOT_DRAFT: HttpStatus.CONFLICT,
  STOCK_RECEIPT_VOID_NOT_ALLOWED: HttpStatus.CONFLICT,
  // Kho Thuốc GĐ3 — trạng thái hiện tại của phiếu xuất/hoá đơn liên quan không cho phép huỷ, không
  // phải lỗi input. 3 lỗi còn lại (vượt kê đơn/OTC sai loại/thiếu tồn) dùng mặc định 422 — đúng
  // #146 điểm 4 (chặn cứng, không chỉ cảnh báo mềm như PRE-02/03).
  STOCK_ISSUE_VOID_NOT_ALLOWED: HttpStatus.CONFLICT,
  CONTROLLED_DRUG_RETURN_ALREADY_DESTROYED: HttpStatus.CONFLICT,
  // Kho Thuốc GĐ4, "Phiếu xuất kho mở rộng" — trạng thái hiện tại của phiếu xuất (loại Nháp→Duyệt)
  // không cho phép thao tác này, không phải lỗi input.
  STOCK_ISSUE_NOT_DRAFT: HttpStatus.CONFLICT,
  // Kho Thuốc GĐ4 — trạng thái hiện tại của phiếu kiểm kê không cho phép thao tác này.
  STOCK_COUNT_NOT_DRAFT: HttpStatus.CONFLICT,
  // Kho Thuốc GĐ4, phần "Điều chuyển kho" — trạng thái hiện tại của phiếu không cho phép thao tác
  // này, không phải lỗi input. 3 lỗi còn lại (thiếu tồn/nhận vượt/thiếu ghi chú chênh lệch) dùng mặc
  // định 422 — đúng tinh thần chặn cứng của `stock_issue`.
  STOCK_TRANSFER_NOT_DRAFT: HttpStatus.CONFLICT,
  STOCK_TRANSFER_NOT_IN_TRANSIT: HttpStatus.CONFLICT,
  STOCK_TRANSFER_NOT_VARIANCE_PENDING: HttpStatus.CONFLICT,
  STOCK_TRANSFER_NOT_RETURNING: HttpStatus.CONFLICT,
  // Yêu cầu cấp hàng (#298) — công tắc tắt / trạng thái phiếu không cho phép thao tác là xung đột trạng thái, không phải lỗi input; không có kho cấp trên, thiếu tồn, số cấp sai dùng mặc định 422.
  STOCK_REQUEST_DISABLED: HttpStatus.CONFLICT,
  STOCK_REQUEST_INVALID_STATE: HttpStatus.CONFLICT,
  // Đơn đặt hàng NCC (#298 giai đoạn 2) — sai trạng thái / chi nhánh không được đặt riêng là xung đột trạng thái; sai phía duyệt là 403; phiếu nhập lệch đơn / nhận vượt dùng mặc định 422.
  PURCHASE_ORDER_INVALID_STATE: HttpStatus.CONFLICT,
  BRANCH_PURCHASING_DISABLED: HttpStatus.CONFLICT,
  PURCHASE_ORDER_APPROVER_BRANCH: HttpStatus.FORBIDDEN,
  // "Công nợ nhà cung cấp" (docs/DECISIONS.md #180/#182) — NCC đã có bút toán rồi (Q7: chỉ khai nợ
  // đầu kỳ được 1 lần) là xung đột với trạng thái hiện có, không phải lỗi input.
  SUPPLIER_DEBT_OPENING_BALANCE_ALREADY_EXISTS: HttpStatus.CONFLICT,
  // Phần D "Luồng xử lý sai sót" — Duyệt/Từ chối lại phiếu đã xử lý, và số dư lệch sổ trước khi
  // Thanh toán/Thu tiền hoàn lại — cùng nhóm CONFLICT (trạng thái hiện có không cho phép), không
  // phải lỗi input.
  SUPPLIER_DEBT_ADJUSTMENT_NOT_PENDING: HttpStatus.CONFLICT,
  SUPPLIER_DEBT_INTEGRITY_MISMATCH: HttpStatus.CONFLICT,
  // Phần E "Đối chiếu & chốt công nợ theo kỳ" — cùng nhóm CONFLICT (trạng thái/kỳ hiện có không cho
  // phép), không phải lỗi input.
  SUPPLIER_DEBT_RECONCILIATION_AS_OF_DATE_TOO_EARLY: HttpStatus.CONFLICT,
  SUPPLIER_DEBT_RECONCILIATION_NOT_READY: HttpStatus.CONFLICT,
  SUPPLIER_DEBT_PERIOD_LOCKED: HttpStatus.CONFLICT,
};

/**
 * Nhận diện `ZodError` theo cấu trúc thay vì `instanceof` — `loginRequestSchema` (và mọi schema
 * dùng chung khác) được định nghĩa ở `@nexamed/shared`, biên dịch sẵn thành CommonJS, còn file
 * này nằm trong `apps/api`. Hai bên có thể nạp gói `zod` qua hai đường module khác nhau tuỳ
 * bundler/runtime (đã xác nhận qua Vitest + SWC), khiến `err instanceof ZodError` sai dù đúng là
 * ZodError — `.name`/`.issues` thì ổn định qua mọi ranh giới module.
 */
function isZodError(err: unknown): err is ZodError {
  return (
    err instanceof Error &&
    err.name === 'ZodError' &&
    Array.isArray((err as { issues?: unknown }).issues)
  );
}

@Catch()
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(DomainExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();

    if (exception instanceof DomainError) {
      const status = DOMAIN_ERROR_STATUS[exception.code] ?? HttpStatus.UNPROCESSABLE_ENTITY;
      // Ví tạm ứng — `WalletInsufficientBalanceError` mang theo số liệu để FE hiện đúng khối "Cần
      // thu tối thiểu" mà không phải gọi lại API tính riêng, cùng cơ chế duck-type với `lockedUntil`.
      // Kho Thuốc GĐ5 — `PrescriptionStockInsufficientError` mang theo danh sách thuốc thiếu tồn để
      // FE hiện đúng dòng nào vượt tồn bao nhiêu, cùng cơ chế duck-type với `lockedUntil`/`shortfall`.
      const details = 'lockedUntil' in exception
        ? { lockedUntil: (exception as { lockedUntil: Date }).lockedUntil, retryAfterMinutes: (exception as { retryAfterMinutes?: number }).retryAfterMinutes, retryAfterSeconds: (exception as { retryAfterSeconds?: number }).retryAfterSeconds }
        : 'shortfall' in exception
          ? (() => {
              const e = exception as unknown as { balance: number; due: number; shortfall: number };
              return { balance: e.balance, due: e.due, shortfall: e.shortfall };
            })()
          : 'details' in exception
            ? { shortages: (exception as { details: unknown }).details }
            : 'issues' in exception
              ? { issues: (exception as { issues: unknown }).issues }
              : undefined;
      response.status(status).json({ error: { code: exception.code, message: exception.message, details } });
      return;
    }

    if (isZodError(exception)) {
      response.status(HttpStatus.BAD_REQUEST).json({
        error: { code: 'VALIDATION_ERROR', message: 'Dữ liệu gửi lên không hợp lệ.', details: exception.issues },
      });
      return;
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        response.status(status).json({ error: { code: HttpStatus[status] ?? 'ERROR', message: body } });
        return;
      }
      // Cho phép exception ném body dạng object mang thêm field tuỳ biến (ví dụ
      // `breakGlassAvailable` của PermissionGuard) — field lạ ngoài message/code/statusCode/error
      // mặc định của Nest được gói vào `details`, không đổi hình dạng response cho các
      // HttpException thường (không có field lạ thì không có `details`).
      const bodyObj = body as Record<string, unknown>;
      const knownKeys = new Set(['message', 'code', 'statusCode', 'error']);
      const details = Object.fromEntries(Object.entries(bodyObj).filter(([key]) => !knownKeys.has(key)));
      response.status(status).json({
        error: {
          code: typeof bodyObj.code === 'string' ? bodyObj.code : (HttpStatus[status] ?? 'ERROR'),
          message: typeof bodyObj.message === 'string' ? bodyObj.message : exception.message,
          ...(Object.keys(details).length > 0 ? { details } : {}),
        },
      });
      return;
    }

    // Mã/id trong đường dẫn không đúng dạng UUID (gõ tay URL, liên kết hỏng): Prisma báo P2023 trước khi chạm cơ sở dữ liệu. Với người dùng đó là "không có bản ghi này" (404) chứ không phải lỗi máy chủ;
    // trước đây rơi xuống nhánh 500 và ghi log lỗi oan (phát hiện khi quét quyền route có tham số, 27/10/2026).
    if (isInvalidUuidError(exception)) {
      response.status(HttpStatus.NOT_FOUND).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy dữ liệu.' } });
      return;
    }

    // Lỗi 4xx do thư viện Express/body-parser ném (kiểu `http-errors`, `expose: true`) — ví dụ thân yêu cầu quá lớn (413) hay JSON hỏng (400). Trước đây rơi xuống nhánh 500 và ghi log lỗi oan
    // (phát hiện khi kiểm nâng NestJS 11 / Express 5, docs/DECISIONS.md #249).
    const clientStatus = clientErrorStatusOf(exception);
    if (clientStatus !== null) {
      response.status(clientStatus).json({
        error: { code: HttpStatus[clientStatus] ?? 'BAD_REQUEST', message: clientStatus === HttpStatus.PAYLOAD_TOO_LARGE ? 'Dữ liệu gửi lên quá lớn.' : 'Yêu cầu không hợp lệ.' },
      });
      return;
    }

    this.logger.error(exception instanceof Error ? exception.stack : exception);
    response
      .status(HttpStatus.INTERNAL_SERVER_ERROR)
      .json({ error: { code: 'INTERNAL_ERROR', message: 'Có lỗi xảy ra, vui lòng thử lại.' } });
  }
}

/** Mã 4xx của lỗi kiểu `http-errors` (có `status`/`statusCode` 400-499 và `expose: true`); `null` nếu không phải. */
function clientErrorStatusOf(exception: unknown): number | null {
  if (typeof exception !== 'object' || exception === null) return null;
  const e = exception as { status?: unknown; statusCode?: unknown; expose?: unknown };
  const status = typeof e.status === 'number' ? e.status : typeof e.statusCode === 'number' ? e.statusCode : null;
  return status !== null && status >= 400 && status < 500 && e.expose === true ? status : null;
}

/** `PrismaClientKnownRequestError` mã P2023 do chuỗi không phải UUID. Nhận diện theo cấu trúc (không import Prisma vào bộ lọc dùng chung). */
function isInvalidUuidError(exception: unknown): boolean {
  if (typeof exception !== 'object' || exception === null) return false;
  const e = exception as { name?: unknown; code?: unknown; message?: unknown };
  return e.name === 'PrismaClientKnownRequestError' && e.code === 'P2023' && typeof e.message === 'string' && /UUID/i.test(e.message);
}
