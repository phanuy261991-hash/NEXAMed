import { z } from 'zod';
import { workShiftColorSchema } from './work-shift';
import { businessHoursSchema } from './clinic';
import { importMappingViewSchema, importSuspectGroupSchema } from './excel-import';

/**
 * "Đăng ký ca làm việc" — Giai đoạn 2 của danh mục "Ca làm việc" (`work-shift.ts`, #101). MỌI
 * nhân viên (không riêng bác sĩ) tự đăng ký ca cho một ngày cụ thể; quản lý (scope `global`) xem/
 * sửa/xoá toàn bộ. Xem plan lưu ở phiên dựng tính năng này (`docs/DECISIONS.md`).
 */
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const dateSchema = z.string().regex(DATE_PATTERN, 'Định dạng ngày phải là YYYY-MM-DD');
const MONTH_PATTERN = /^\d{4}-\d{2}$/;
const monthSchema = z.string().regex(MONTH_PATTERN, 'Định dạng tháng phải là YYYY-MM');

/** `userId` CHỈ có tác dụng với scope `global` (đăng ký/sửa hộ người khác) — scope `personal` luôn
 * bị ép về chính actor ở tầng Service, bỏ qua giá trị client gửi nếu có. */
export const createWorkShiftAssignmentRequestSchema = z.object({
  workShiftId: z.string().uuid(),
  workDate: dateSchema,
  userId: z.string().uuid().optional(),
});
export type CreateWorkShiftAssignmentRequest = z.infer<typeof createWorkShiftAssignmentRequestSchema>;

/** "Áp dụng cho các ngày đã chọn" (bulk-apply nhiều ngày cùng 1 ca) — bỏ qua (không lỗi) các ngày
 * đã có sẵn đúng ca này, trả về số lượng tạo/bỏ qua qua `bulkCreateWorkShiftAssignmentResponseSchema`. */
export const bulkCreateWorkShiftAssignmentRequestSchema = z.object({
  workShiftId: z.string().uuid(),
  workDates: z.array(dateSchema).min(1).max(62),
  userId: z.string().uuid().optional(),
});
export type BulkCreateWorkShiftAssignmentRequest = z.infer<typeof bulkCreateWorkShiftAssignmentRequestSchema>;

export const workShiftAssignmentBulkResultSchema = z.object({
  createdCount: z.number().int(),
  skippedCount: z.number().int(),
});
export type WorkShiftAssignmentBulkResult = z.infer<typeof workShiftAssignmentBulkResultSchema>;

/** "Sao chép tuần trước"/"Sao chép tháng trước" — CHỈ điền vào `(workDate, workShiftId)` còn TRỐNG
 * ở đích, bỏ qua ngày đích đã có sẵn (không ghi đè). Sao chép tháng ánh xạ theo SỐ NGÀY trong
 * tháng — tháng đích ít ngày hơn tháng nguồn (ví dụ 31→28) thì bỏ qua các ngày dư, không báo lỗi. */
export const copyWorkShiftAssignmentsRequestSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('week'),
    fromWeekStart: dateSchema,
    toWeekStart: dateSchema,
    userId: z.string().uuid().optional(),
  }),
  z.object({
    mode: z.literal('month'),
    fromMonth: monthSchema,
    toMonth: monthSchema,
    userId: z.string().uuid().optional(),
  }),
]);
export type CopyWorkShiftAssignmentsRequest = z.infer<typeof copyWorkShiftAssignmentsRequestSchema>;

/** DELETE có body (NestJS hỗ trợ, chấp nhận đánh đổi lệch REST thuần để giữ optimistic locking
 * đồng nhất mọi thao tác ghi trong hệ thống — cùng khuôn `cancelAppointmentRequestSchema`). */
export const deleteWorkShiftAssignmentRequestSchema = z.object({
  version: z.number().int().positive(),
});
export type DeleteWorkShiftAssignmentRequest = z.infer<typeof deleteWorkShiftAssignmentRequestSchema>;

export const workShiftAssignmentItemSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid(),
  workDate: z.string(),
  workShiftId: z.string().uuid(),
  workShiftName: z.string(),
  workShiftColor: workShiftColorSchema,
  startTime: z.string(),
  endTime: z.string(),
  /** Tự sửa/xoá được không — tính sẵn ở server (scope global: luôn `true`; scope personal: chỉ
   * `true` khi `createdAt` cùng ngày lịch VN với hiện tại) để FE không phải tự so ngày giờ. */
  canEdit: z.boolean(),
  version: z.number().int(),
});
export type WorkShiftAssignmentItem = z.infer<typeof workShiftAssignmentItemSchema>;

export const listWorkShiftAssignmentsQuerySchema = z.object({
  from: dateSchema,
  to: dateSchema,
  userId: z.string().uuid().optional(),
});
export type ListWorkShiftAssignmentsQuery = z.infer<typeof listWorkShiftAssignmentsQuerySchema>;

export const listWorkShiftAssignmentsResponseSchema = z.object({
  items: z.array(workShiftAssignmentItemSchema),
});
export type ListWorkShiftAssignmentsResponse = z.infer<typeof listWorkShiftAssignmentsResponseSchema>;

/**
 * `GET /appointments/doctor-work-shifts?date=` — chiếu tối thiểu TỰ-PHỤC VỤ cho lưới Lịch hẹn
 * (gắn quyền `appointment.read`, không phải `work_shift_assignment.read` — đúng khuôn `GET
 * /appointments/doctors`/`GET /departments/options`, #030/#064, tránh lỗ hổng "lễ tân không có
 * quyền đọc module khác" đã gặp 2 lần). Key = `doctorId`.
 */
export const doctorWorkShiftBlockSchema = z.object({
  name: z.string(),
  color: workShiftColorSchema,
  startTime: z.string(),
  endTime: z.string(),
});
export type DoctorWorkShiftBlock = z.infer<typeof doctorWorkShiftBlockSchema>;

/**
 * "Đơn xin nghỉ" (#224) — khung nghỉ của bác sĩ trong ngày (đơn `PENDING` + `APPROVED`), kèm trong
 * cùng response để lưới Lịch hẹn, picker Đặt lịch và Tiếp nhận dùng chung 1 request. Phút kể từ
 * 00:00 giờ VN, khoảng nửa mở; `PENDING` chỉ hiện nhãn, `APPROVED` mới chặn đặt lịch.
 */
export const doctorLeaveBlockSchema = z.object({
  status: z.enum(['PENDING', 'APPROVED']),
  startMinute: z.number().int(),
  endMinute: z.number().int(),
  isWholeDay: z.boolean(),
  /** Tên ca; `null` = nghỉ cả ngày. */
  workShiftName: z.string().nullable(),
});
export type DoctorLeaveBlock = z.infer<typeof doctorLeaveBlockSchema>;

export const doctorWorkShiftsForDateResponseSchema = z.object({
  byDoctorId: z.record(z.string().uuid(), z.array(doctorWorkShiftBlockSchema)),
  leaveByDoctorId: z.record(z.string().uuid(), z.array(doctorLeaveBlockSchema)),
});
export type DoctorWorkShiftsForDateResponse = z.infer<typeof doctorWorkShiftsForDateResponseSchema>;

/**
 * Nhập/Xuất Excel cho "Lịch làm việc nhân viên" (chỉ scope `global`/clinic_admin, đúng phạm vi đã chốt — KHÔNG áp dụng cho "Lịch làm việc của tôi"). File dạng BẢNG NGANG: mỗi dòng một nhân
 * viên (cột Mã nhân viên và/hoặc Họ tên), mỗi cột một ngày trong tháng (tiêu đề "1", "1 (T2)", "Ngày 1"...), ô giao = mã hoặc ký hiệu ca (nhiều ca/ngày cách nhau dấu phẩy). Cột được nhận theo TÊN, không
 * theo vị trí; `month` là tham số do người dùng xác nhận ở bước 1 (hộp thoại đoán sẵn từ tên sheet/dòng ghi chú).
 *
 * `POST .../import/preview` CHỈ đọc + đối chiếu, KHÔNG ghi gì. Ký hiệu ca/nhân viên chưa khớp vào bước "Ghép tên" (được nhớ cho tháng sau). Nhân viên + ngày ĐÃ có ca khác trong hệ thống vào nhóm "Trùng
 * lịch đã có": người nhập chọn giữ lịch đang có (mặc định), thay bằng ca trong file, hoặc cộng thêm — hệ thống không tự ghi đè. `POST .../import/commit` đọc lại ĐÚNG file + `month` + lựa chọn rồi ghi trong MỘT
 * giao dịch.
 */
export const workShiftAssignmentMonthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, 'Định dạng tháng phải là YYYY-MM');
/** Ô lỗi: `column` là cột + ngày ("D (ngày 12)"), `value` là chữ trong ô, `reason` nói rõ cách sửa (cùng dạng các chức năng nhập Excel khác, #306). */
export const importWorkShiftAssignmentRowErrorSchema = z.object({
  sheet: z.string(),
  rowNumber: z.number().int(),
  reason: z.string(),
  column: z.string().optional(),
  value: z.string().optional(),
});
export type ImportWorkShiftAssignmentRowError = z.infer<typeof importWorkShiftAssignmentRowErrorSchema>;

/** Một ô lịch hợp lệ (một nhân viên, một ngày, một ca); `rowNumber` là dòng thật trong Excel. */
export const importWorkShiftAssignmentValidRowSchema = z.object({
  rowNumber: z.number().int(),
  employeeName: z.string(),
  workDate: z.string(),
  workShiftName: z.string(),
});
export type ImportWorkShiftAssignmentValidRow = z.infer<typeof importWorkShiftAssignmentValidRowSchema>;

/**
 * Xem trước nhập lịch (#306 GĐ6): chỉ đối chiếu, KHÔNG ghi gì. `mapping` = bước "Ghép tên" (ký hiệu ca, nhân viên chưa khớp); `suspectGroups` = nhân viên + ngày ĐÃ có ca trong hệ thống, người nhập
 * chọn giữ / thay / cộng thêm (mặc định giữ lịch đang có). `month` là tháng được dùng để đọc các cột ngày.
 */
export const importWorkShiftAssignmentsPreviewResponseSchema = z.object({
  month: workShiftAssignmentMonthSchema,
  validRows: z.array(importWorkShiftAssignmentValidRowSchema),
  errorRows: z.array(importWorkShiftAssignmentRowErrorSchema),
  suspectGroups: z.array(importSuspectGroupSchema),
  exampleRowCount: z.number().int().nonnegative(),
  mapping: importMappingViewSchema,
});
export type ImportWorkShiftAssignmentsPreviewResponse = z.infer<typeof importWorkShiftAssignmentsPreviewResponseSchema>;

/** `createdCount` ô mới ghi, `replacedCount` ca cũ bị thay, `keptCount` ô giữ lịch đang có (không ghi), `errorCount` ô lỗi bị bỏ. */
export const importWorkShiftAssignmentsCommitResponseSchema = z.object({
  createdCount: z.number().int(),
  replacedCount: z.number().int(),
  keptCount: z.number().int(),
  errorCount: z.number().int(),
});
export type ImportWorkShiftAssignmentsCommitResponse = z.infer<typeof importWorkShiftAssignmentsCommitResponseSchema>;

/**
 * `GET .../month-lock-status?month=` — chiếu tối thiểu TỰ-PHỤC VỤ ("Khoá bảng ca" theo tháng,
 * 2026-09-03), đúng khuôn `allowStaffSelfScheduleStatusSchema` (`clinic.ts`): MỌI nhân viên (không
 * chỉ `clinic_admin`) cần biết tháng đang xem có bị khoá hay không để "Lịch làm việc của tôi"/"Lịch
 * làm việc nhân viên" ẩn/hiện đúng nút, kể cả khi tháng đó CHƯA có ca nào (không suy ra được từ
 * `canEdit` của từng dòng item — có thể danh sách rỗng). `locked` là trạng thái TUYỆT ĐỐI của
 * tháng (không tính actor); `canBypass` là quyền `work_shift_assignment.unlock` CỦA ACTOR hiện tại
 * — cho phép FE phân biệt "khoá, bị chặn" (`locked && !canBypass`) với "khoá nhưng bạn mở khoá
 * được" (`locked && canBypass`).
 */
export const workShiftAssignmentMonthLockStatusQuerySchema = z.object({
  month: workShiftAssignmentMonthSchema,
});
export type WorkShiftAssignmentMonthLockStatusQuery = z.infer<typeof workShiftAssignmentMonthLockStatusQuerySchema>;

export const workShiftAssignmentMonthLockStatusResponseSchema = z.object({
  locked: z.boolean(),
  canBypass: z.boolean(),
});
export type WorkShiftAssignmentMonthLockStatusResponse = z.infer<typeof workShiftAssignmentMonthLockStatusResponseSchema>;

/**
 * `GET .../business-hours` — tự-phục vụ, đúng khuôn `month-lock-status` ở trên: "Lịch làm việc của
 * tôi" (lưới theo tuần) cần biết ngày nào phòng khám đóng cửa để hiện "Nghỉ", nhưng KHÔNG dùng
 * `GET /appointments/schedule-config` (gắn `appointment.read` — điều dưỡng tự đăng ký ca không có
 * quyền này, xem `WorkShiftAssignmentService.getBusinessHours()`).
 */
export const workShiftAssignmentBusinessHoursResponseSchema = z.object({
  businessHours: businessHoursSchema.nullable(),
});
export type WorkShiftAssignmentBusinessHoursResponse = z.infer<typeof workShiftAssignmentBusinessHoursResponseSchema>;
