import { z } from 'zod';
import { DEFAULT_APPOINTMENT_DURATION_MINUTES } from './appointment';
import { currencyCodeSchema } from './currency';
import { packageDeclineModeSchema } from './service-decline';
import { timezoneSchema } from './timezone';

/**
 * Cấu hình phòng khám (S2-07, ADM-02 — trừ "mẫu in", lùi lại tới khi làm PRE-04/S4-04) — module
 * `clinic` sở hữu (.claude/docs/architecture.md: "clinic | Tenant, cấu hình phòng khám, phòng,
 * danh mục nội bộ"). Dùng chung permission `clinic_config.read`/`clinic_config.update` cho cả
 * phòng lẫn giờ làm/slot — PRD ADM-02 gộp chung "giờ làm việc, độ dài slot, phòng, mẫu in" làm
 * một yêu cầu, không có lý do tách quyền riêng cho "phòng" ở v1 (1-3 bác sĩ, 1 địa điểm).
 */
/**
 * "Tầng" (docs/DECISIONS.md #055) — cấp cha TÙY CHỌN của `room`. Cùng lý do không phân trang ở
 * `listRoomsResponseSchema` dưới — số tầng của một phòng khám luôn rất nhỏ.
 */
export const createFloorRequestSchema = z.object({
  name: z.string().min(1),
});
export type CreateFloorRequest = z.infer<typeof createFloorRequestSchema>;

export const updateFloorRequestSchema = z.object({
  name: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
  version: z.number().int().positive(),
});
export type UpdateFloorRequest = z.infer<typeof updateFloorRequestSchema>;

export const floorSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  isActive: z.boolean(),
  version: z.number().int(),
});
export type FloorSummary = z.infer<typeof floorSummarySchema>;

export const listFloorsResponseSchema = z.object({
  items: z.array(floorSummarySchema),
});
export type ListFloorsResponse = z.infer<typeof listFloorsResponseSchema>;

/** `floorId: null` = không thuộc tầng nào (hợp lệ — đa số phòng khám 1 tầng không dùng cấp này). */
export const createRoomRequestSchema = z.object({
  name: z.string().min(1),
  floorId: z.string().uuid().nullable().optional(),
  /** Loại phòng (#341 lát 4b): "VACCINATION" = phòng tiêm, chỉ nhận khi bật gói Tiêm chủng. Bỏ trống = phòng khám. */
  roomKind: z.enum(['EXAM', 'VACCINATION']).optional(),
});
export type CreateRoomRequest = z.infer<typeof createRoomRequestSchema>;

export const updateRoomRequestSchema = z.object({
  name: z.string().min(1).optional(),
  floorId: z.string().uuid().nullable().optional(),
  isActive: z.boolean().optional(),
  roomKind: z.enum(['EXAM', 'VACCINATION']).optional(),
  version: z.number().int().positive(),
});
export type UpdateRoomRequest = z.infer<typeof updateRoomRequestSchema>;

export const roomSummarySchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  floorId: z.string().uuid().nullable(),
  floorName: z.string().nullable(),
  examStationCount: z.number().int(),
  roomKind: z.enum(['EXAM', 'VACCINATION']),
  isActive: z.boolean(),
  version: z.number().int(),
});
export type RoomSummary = z.infer<typeof roomSummarySchema>;

/**
 * Không phân trang — số phòng của một phòng khám 1-3 bác sĩ rất nhỏ (không như danh sách bệnh
 * nhân/lịch hẹn), thêm cursor pagination ở đây là dựng abstraction cho quy mô chưa từng xảy ra.
 */
export const listRoomsResponseSchema = z.object({
  items: z.array(roomSummarySchema),
});
export type ListRoomsResponse = z.infer<typeof listRoomsResponseSchema>;

/**
 * "Bàn khám / Ghế" (docs/DECISIONS.md #055) — cấp con BẮT BUỘC thuộc 1 `room`, thuần mô tả
 * (không phải đơn vị điều phối — xem `RoomOption`/`RoomSession` ở dưới, vẫn dừng ở cấp `room`).
 */
export const createExamStationRequestSchema = z.object({
  roomId: z.string().uuid(),
  name: z.string().min(1),
});
export type CreateExamStationRequest = z.infer<typeof createExamStationRequestSchema>;

export const updateExamStationRequestSchema = z.object({
  name: z.string().min(1).optional(),
  isActive: z.boolean().optional(),
  version: z.number().int().positive(),
});
export type UpdateExamStationRequest = z.infer<typeof updateExamStationRequestSchema>;

export const examStationSummarySchema = z.object({
  id: z.string().uuid(),
  roomId: z.string().uuid(),
  name: z.string(),
  isActive: z.boolean(),
  version: z.number().int(),
});
export type ExamStationSummary = z.infer<typeof examStationSummarySchema>;

export const listExamStationsResponseSchema = z.object({
  items: z.array(examStationSummarySchema),
});
export type ListExamStationsResponse = z.infer<typeof listExamStationsResponseSchema>;

export const listExamStationsQuerySchema = z.object({
  roomId: z.string().uuid(),
});
export type ListExamStationsQuery = z.infer<typeof listExamStationsQuerySchema>;

const HHMM_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const timeOfDaySchema = z.string().regex(HHMM_PATTERN, 'Định dạng giờ phải là HH:mm (24 giờ)');

/** `null` = đóng cửa cả ngày hôm đó. */
const dayHoursSchema = z.object({ open: timeOfDaySchema, close: timeOfDaySchema }).nullable();

export const businessHoursSchema = z.object({
  monday: dayHoursSchema,
  tuesday: dayHoursSchema,
  wednesday: dayHoursSchema,
  thursday: dayHoursSchema,
  friday: dayHoursSchema,
  saturday: dayHoursSchema,
  sunday: dayHoursSchema,
});
export type BusinessHours = z.infer<typeof businessHoursSchema>;

/** Ô số ngày ở mục "Tiêm chủng" của Cấu hình phòng khám (#341 mục 6). */
export const vaccineSettingDaysSchema = z.number().int().min(1).max(30);
/** Mặc định khi công ty chưa cấu hình: giữ gói chờ thu 7 ngày, "Sắp đến" trong 7 ngày (#341). */
/** Thời gian theo dõi sau tiêm (#341 lát 4c): 15–120 phút. Dặn dò chung in trên phiếu xác nhận sau tiêm: tối đa 2000 ký tự, trống = không in. */
export const vaccineObservationMinutesSchema = z.number().int().min(15).max(120);
export const vaccinePostAdviceSchema = z.string().trim().max(2000);
/** Kế hoạch vắc-xin (#345): giữ hàng cho mũi gói đến hạn trong số ngày này khi tính "còn bán được" (1–180, mặc định 60). */
export const vaccineStockHoldDaysSchema = z.number().int().min(1).max(180);
export const DEFAULT_VACCINATION_SETTINGS = { vaccinePackHoldDays: 7, vaccineDoseSoonDays: 7, vaccineAutoAppointment: false, vaccineObservationMinutes: 30, vaccinePostAdvice: '', vaccineStockHoldDays: 60 } as const;

/** Gói thai sản (#369): số ngày giữ gói chờ thanh toán và số ngày nhắc trước việc trong gói (1–30). */
/** Mốc điểm EPDS (#370). */
const epdsScoreSettingSchema = z.number().int().min(1, 'Từ 1 đến 30 điểm.').max(30, 'Từ 1 đến 30 điểm.');
export const DEFAULT_MATERNITY_PACK_SETTINGS = { maternityPackHoldDays: 7, maternityPackRemindDays: 14 } as const;

/**
 * `businessHours: null` = chưa cấu hình (chưa từng lưu vào `tenant_setting`).
 * `deferredPaymentEnabled` (Thu ngân cơ bản, Sprint 5/6, pill "Cấu hình thanh toán" ở
 * `/admin/system-config`) — bật/tắt tính năng "Thanh toán sau" CẤP PHÒNG KHÁM, mặc định `false`
 * khi chưa cấu hình (mọi phòng khám mới bắt buộc thu tiền trước khi vào Hàng đợi khám). Tắt thì
 * `ReceptionIntakeForm.tsx` tự ẩn hẳn checkbox "Thanh toán sau", không riêng disable.
 */
export const clinicSettingsSchema = z.object({
  businessHours: businessHoursSchema.nullable(),
  slotDurationMinutes: z.number().int().min(5).max(240),
  deferredPaymentEnabled: z.boolean(),
  /**
   * "Khách không làm dịch vụ" (docs/DECISIONS.md #280, pill "Cấu hình thanh toán") — xử lý thế nào
   * khi khách bỏ MỘT dịch vụ nằm trong gói dịch vụ. Mặc định `BLOCK` (không cho bỏ lẻ) vì gói có giá
   * riêng hoặc giá tổng trừ chiết khấu, bỏ lẻ làm đổi cách tính tiền. Không ảnh hưởng dịch vụ LẺ —
   * dịch vụ lẻ luôn bỏ được bất kể công tắc này.
   */
  packageDeclineMode: packageDeclineModeSchema,
  /**
   * Ngưỡng "chờ lâu" ở Hàng đợi khám (`ReceptionDoctorQueuePage.tsx`) — khách chờ (tính từ
   * `checkedInAt`) vượt số phút này thì hiện cảnh báo (viền/nền đỏ, badge "Chờ lâu"). Trước đây
   * hardcode `WAIT_WARNING_MINUTES=30` ở web, chuyển thành cấu hình được theo yêu cầu chủ dự án
   * (2026-08-28) — pill "Cấu hình khám" ở `/admin/system-config`.
   */
  overdueWaitWarningMinutes: z.number().int().min(1).max(240),
  /**
   * Tự động đánh dấu "Không đến" (S5-07, APP-05) — pill "Lịch hẹn" trong "Cấu hình phòng khám".
   * Tắt (mặc định — an toàn, giữ hành vi trước khi có job này): job nền KHÔNG tự chuyển trạng thái
   * cho tenant này, lễ tân/bác sĩ tự đánh dấu qua `POST /appointments/:id/no-show`. Bật:
   * `noShowThresholdMinutes` mới có ý nghĩa, job nền (mỗi 5 phút) tự chuyển `SCHEDULED` quá giờ
   * hẹn cộng ngưỡng này sang `NO_SHOW`.
   */
  noShowAutoEnabled: z.boolean(),
  noShowThresholdMinutes: z.number().int().min(1).max(1440),
  /**
   * "Tạm nghỉ / Đóng ca" của bác sĩ — pill "Cấu hình khám". `allowEmergencyEndShift` (mặc định
   * BẬT) gate riêng nút "Đóng ca hôm nay" bấm thủ công bất kỳ lúc nào (Trường hợp 1, "đóng đột
   * xuất") — KHÔNG ảnh hưởng nhắc tự động đúng giờ đóng cửa phòng khám (Trường hợp 2, luôn hoạt
   * động, đã hỏi và chốt riêng). `allowReceptionistEndShift` (mặc định TẮT) gate lễ tân/clinic_admin
   * thao tác hộ trạng thái của bác sĩ khác — tắt thì lễ tân chỉ xem badge, không thao tác được.
   */
  allowEmergencyEndShift: z.boolean(),
  allowReceptionistEndShift: z.boolean(),
  /**
   * "Đóng ca ngày trước" (mockup duyệt 28/10/2026) — mặc định BẬT: bác sĩ còn ngày trước chưa đóng ca thì phải đóng mới được "Bắt đầu khám"/"Nhận ca". Phòng khám không có thói quen
   * đóng ca (ví dụ chỉ 1 bác sĩ) tắt ở "Cấu hình khám" thì không còn chặn, không còn dải nhắc và hộp thoại ngày trước.
   */
  requirePreviousShiftClosed: z.boolean(),
  /**
   * "Đăng ký ca làm việc" Giai đoạn 2 — pill "Cấu hình phòng khám" → mục con "Lịch hẹn" (cùng khối
   * với "Tự động đánh dấu Không đến", KHÔNG phải pill "Cấu hình khám" — cả hai đều là quy tắc đặt/
   * xử lý lịch hẹn). Tắt (mặc định — an toàn, giữ nguyên hành vi hiện tại): đặt/dời/sửa lịch không
   * bị giới hạn gì thêm ngoài giờ làm việc chung. Bật: bác sĩ CÓ đăng ký ≥1 ca cho đúng ngày đó thì
   * chỉ đặt được trong khung giờ đã đăng ký; bác sĩ CHƯA đăng ký ca ngày đó thì KHÔNG bị giới hạn gì
   * thêm (tránh khoá cứng toàn bộ lịch hẹn khi mới bật lúc chưa ai kịp đăng ký đủ ca).
   */
  blockBookingOutsideWorkShiftEnabled: z.boolean(),
  /**
   * Công tắc con của "Chặn đặt lịch ngoài ca" (chốt 09/10/2026, đảo ngược một phần #102 điểm 5/#103): bật
   * (và công tắc cha cũng bật) thì ngày phòng khám đã có ít nhất 1 bác sĩ đăng ký ca, bác sĩ KHÔNG có ca
   * nào hôm đó cũng KHÔNG đặt được lịch hẹn và KHÔNG tiếp nhận được (chặn cứng cả Lịch hẹn lẫn Tiếp nhận).
   * Ngày không bác sĩ nào đăng ký ca thì không chặn (phòng khám chưa dùng ca không bị khoá).
   */
  blockBookingWhenNoShiftEnabled: z.boolean(),
  /**
   * Quota "nghỉ tối thiểu N ngày/tuần" khi đăng ký ca tháng (chốt 09/10/2026). `0` = tắt (mặc định). Nhân
   * viên Gửi duyệt cả tháng mà có tuần (Thứ Hai–Chủ nhật, trọn trong tháng) ít ngày nghỉ hơn N thì bị chặn
   * và báo rõ tuần nào. Ngày không có ca = ngày nghỉ.
   */
  minWeeklyDaysOff: z.number().int().min(0).max(6),
  /**
   * "Cấu hình chung" — pill "Cấu hình phòng khám" → mục con mới, dưới "Ca làm việc" (chủ dự án yêu
   * cầu trực tiếp, 02/09/2026, tiếp sau #104). Bật (mặc định — giữ đúng hành vi hiện tại): mọi
   * nhân viên tự đăng ký/xoá ca trên "Lịch làm việc của tôi" như đang có. Tắt: ẩn hết chức năng tự
   * đăng ký (nút "+ Đăng ký ca"/xoá/"Chọn nhiều ngày"/"Sao chép tuần trước"), trang chỉ còn xem
   * lịch ĐÃ ĐƯỢC PHÂN CÔNG từ "Lịch làm việc nhân viên" (read-only) — không ảnh hưởng scope
   * `global` (clinic_admin) ở "Lịch làm việc nhân viên", vẫn tạo/sửa/xoá hộ được bình thường.
   */
  allowStaffSelfScheduleEnabled: z.boolean(),
  /**
   * "Khoá bảng ca" theo tháng (2026-09-03, ngoài kế hoạch — chuẩn bị nền cho chấm công/tính lương
   * v2, chưa xây). Số ngày ân hạn SAU khi sang tháng mới trước khi tháng trước bị khoá TOÀN BỘ
   * (Thêm/Sửa/Xoá) cho mọi actor kể cả `clinic_admin`, trừ ai có quyền
   * `work_shift_assignment.unlock`. Mặc định `0` = khoá ngay khi sang tháng mới. Ví dụ `5`: lịch
   * tháng trước vẫn sửa được tới hết ngày 5 tháng này. Xem `isMonthLocked()`
   * (`packages/core/src/work-shift-assignment/month-lock.ts`).
   */
  workShiftAssignmentLockGraceDays: z.number().int().min(0).max(27),
  /**
   * "Chốt ca" (đối soát tiền mặt/két, ngoài kế hoạch, mockup duyệt 2026-09-03) — chế độ đối soát
   * "Mù" (BẬT, mặc định — khuyến nghị chống gian lận: ẩn số tiền mặt dự kiến tới khi thu ngân đã
   * nhập số đếm thực tế) hay "Mở" (TẮT — hiện luôn số dự kiến). Đặt cạnh "Cấu hình thanh toán".
   */
  cashierShiftBlindCloseEnabled: z.boolean(),
  /**
   * "Yêu cầu mở ca trước khi thu tiền" (2026-09-04, chủ dự án yêu cầu trực tiếp — UX phòng khám
   * nhỏ 1 người kiêm tiếp nhận/thu ngân/khám bệnh). BẬT (mặc định — giữ đúng hành vi hiện tại):
   * `InvoiceDetailPage.handlePay()` chặn "Thu tiền" tới khi có ca thu ngân đang mở, đúng thiết kế
   * gốc của "Chốt ca" (đối soát giữa các người khác nhau dùng chung 1 két). TẮT: bỏ hẳn gate này —
   * "Thu tiền" chạy thẳng không cần mở ca — VÀ ẩn hoàn toàn banner "Chưa mở ca hôm nay"/nút "Chốt
   * ca" khỏi `InvoiceListPage.tsx` (đã hỏi và chốt qua `AskUserQuestion`: ẩn hẳn, không giữ dạng
   * nút nhỏ tuỳ chọn) — phòng khám không có khái niệm nhiều ca/nhiều người đối soát thì tính năng
   * này thuần là ma sát, không có giá trị đối soát thật để giữ lại.
   */
  cashierShiftRequiredEnabled: z.boolean(),
  /**
   * "Đa thu ngân" (2026-09-04, `docs/DECISIONS.md`) — cho phép nhiều thu ngân cùng mở ca RIÊNG,
   * chạy song song (mỗi người 1 két). TẮT (mặc định — giữ đúng hành vi hiện tại): cả tenant chỉ 1
   * ca OPEN tại một thời điểm, tổng kết ca tính theo khoảng thời gian mở→đóng, không phân biệt
   * người thao tác — đúng thiết kế gốc "Chốt ca" cho 1 két dùng chung. BẬT: mỗi thu ngân mở ca độc
   * lập (ràng buộc DB đổi từ theo-tenant sang theo-từng-người), phiếu thu/hoàn tiền tự gắn vào
   * đúng ca đang mở của người xử lý (`payment.cashierShiftId`), tổng kết ca CHỈ gồm giao dịch
   * chính người đó xử lý — không đọc lẫn dữ liệu của người khác dù cùng khung giờ. "Vốn đầu ca"
   * cũng đổi theo: kế thừa từ ca CLOSED gần nhất của CHÍNH người mở ca (không phải toàn tenant).
   * Không có endpoint tự-phục vụ riêng — chỉ backend đọc để rẽ nhánh, admin cấu hình qua
   * `GET/PATCH /clinic-settings` sẵn có.
   */
  cashierShiftMultiCashierEnabled: z.boolean(),
  /**
   * "Thu chi tại quầy" (Sổ quỹ & Thu chi GĐ1) — TẮT (mặc định, giữ đúng hành vi mặc định "thu ngân
   * tự lập phiếu, hiệu lực ngay"). BẬT: phiếu CHI mới lập vào trạng thái `PENDING_APPROVAL` — chưa
   * tính vào tiền mặt dự kiến của ca (`CashierShiftService.computeTotals()` chỉ gộp status=`POSTED`)
   * tới khi `clinic_admin` duyệt (`cash_voucher.approve`). Phiếu THU không bị ảnh hưởng (chỉ chi
   * tiền ra khỏi két mới cần kiểm soát chặt).
   */
  cashVoucherApprovalEnabled: z.boolean(),
  /**
   * "Thủ quỹ riêng" (Sổ quỹ & Thu chi GĐ2) — TẮT (mặc định). BẬT: mỗi thu ngân tự có 1 quỹ `DRAWER`
   * riêng (tự cấp lúc mở ca) — tiền thu khám bằng tiền mặt đi thẳng vào két riêng của người đang
   * thu, không vào Quỹ tiền mặt chung; lúc Chốt ca, hệ thống tự sinh 1 phiếu "Chuyển quỹ" gộp số
   * tiền đã nộp từ két riêng vào Quỹ tiền mặt chung. **Bắt buộc bật cùng `cashierShiftMultiCashierEnabled`**
   * — mô hình 1 két dùng chung/1 ca duy nhất không có khái niệm "két CỦA TỪNG người" để tách (validate
   * ở Service, lỗi `CASHIER_DRAWER_SEPARATE_REQUIRES_MULTI_CASHIER` nếu bật sai thứ tự).
   */
  cashierDrawerSeparateEnabled: z.boolean(),
  /**
   * "Tự động thu gọn menu khi chuyển trang" (2026-09-07, chủ dự án yêu cầu trực tiếp) — pill "Cấu
   * hình phòng khám" → mục con "Cấu hình chung", cùng chỗ với "Cho phép nhân viên tự đăng ký ca".
   * TẮT (mặc định — an toàn, giữ nguyên hành vi hiện tại): sidebar chỉ thu gọn/mở rộng theo đúng
   * thao tác tay của người dùng, trừ màn hình khám (`EncounterConsultationPage.tsx`) vẫn LUÔN tự
   * thu gọn lúc vào + tự khôi phục lúc rời — hành vi CỐ ĐỊNH, không đi qua cờ này (đã hỏi và chốt:
   * trang đó cần không gian rộng do nhiều panel, không phụ thuộc lựa chọn cấu hình chung). BẬT: MỌI
   * lượt điều hướng sang trang khác (qua sidebar hay điều hướng khác) đều ép sidebar thu gọn ngay,
   * kể cả khi người dùng vừa tự mở lại tay ở trang trước đó — không tự khôi phục trạng thái mở lại.
   */
  sidebarAutoCollapseEnabled: z.boolean(),
  /**
   * "Ví tạm ứng" — TẮT (mặc định — mỗi phiếu thu chỉ 1 phương thức, giữ đúng hành vi hiện tại).
   * BẬT: màn Chi tiết thanh toán cho phép trừ TOÀN BỘ số dư ví rồi thu PHẦN CÒN LẠI bằng tiền mặt/
   * chuyển khoản trên CÙNG 1 phiếu (2 dòng `payment`) khi số dư không đủ — không bật thì số dư
   * không đủ chỉ có đường "Nạp thêm" (đủ 100% mới trừ được) hoặc đổi hẳn sang phương thức khác.
   */
  walletMixedPaymentEnabled: z.boolean(),
  /**
   * "Chế độ phòng khám 1 người" (2026-09-14, chủ dự án yêu cầu trực tiếp — mockup Artifact đã
   * duyệt) — TẮT (mặc định, giữ đúng hành vi hiện tại): "Đóng ca hôm nay" (bác sĩ) vẫn là dialog
   * nhỏ riêng, tách biệt hoàn toàn khỏi "Chốt ca" thu ngân + "Duyệt phiếu" (3 thao tác thủ công ở
   * 3 nơi). BẬT: bấm "Đóng ca hôm nay" mở màn hình gộp "Kết thúc ngày làm việc" (Tổng kết ngày →
   * Kiểm đếm tiền mặt → Đối soát → Hoàn tất), tự động Chốt ca thu ngân VÀ Duyệt phiếu luôn (nếu
   * actor có sẵn `cashier_shift.manage`) trong CÙNG 1 lần xác nhận — dành cho phòng khám chỉ 1
   * người tự làm hết Tiếp nhận/Khám/Thu ngân. **Loại trừ lẫn nhau với `cashierShiftMultiCashierEnabled`**
   * (không có ý nghĩa cùng lúc — phòng khám 1 người không thể có nhiều thu ngân song song) — validate
   * ở `ClinicSettingsService.updateSettings()`, lỗi `SOLO_CLINIC_WORKFLOW_CONFLICTS_WITH_MULTI_CASHIER`.
   */
  soloClinicWorkflowEnabled: z.boolean(),
  /**
   * "Cảnh báo hạn dùng" (Kho Thuốc GĐ2) — số ngày trước hạn dùng để tab "Tồn kho theo lô"/"Cảnh báo
   * hạn dùng" bắt đầu hiện badge cảnh báo. Mặc định `30` (khớp hằng số hardcode cũ ở
   * `StockBalanceService` trước khi cấu hình được theo tenant, 2026-09-17). Pill "Cấu hình chung".
   */
  expiryWarningDays: z.number().int().min(1).max(365),
  /**
   * Kho Thuốc GĐ3 (#163) — TẮT (mặc định, giữ đúng hành vi hiện tại): Phiếu xuất kho luôn cộng
   * thẳng vào hoá đơn `SERVICE` đang mở (UNPAID) của lượt khám, đúng nguyên tắc "gộp 1 hoá đơn/lượt
   * khám" hiện có. BẬT: Phiếu xuất kho luôn tự tạo/cộng vào hoá đơn `DRUG` RIÊNG (tách khỏi hoá đơn
   * dịch vụ khám) — dành cho phòng khám có quầy thuốc/dược sĩ thu tiền riêng, tách bạch sổ sách.
   */
  pharmacySeparateInvoiceEnabled: z.boolean(),
  /**
   * "Có kho thuốc" (Kho Thuốc GĐ5) — BẬT (mặc định, giữ nguyên pilot đang chạy): màn Kê đơn hiện
   * cột tồn kho, cảnh báo/chặn vượt tồn, nút "Phát thuốc". TẮT: phòng khám KHÔNG có kho thuốc
   * riêng — bệnh nhân cầm đơn ra ngoài mua, đơn thuốc chỉ để lưu hồ sơ và in, ẩn sạch mọi phần phụ
   * thuộc tồn kho ở màn Kê đơn (không ẩn "Quản lý kho" — trang quản lý kho/nhập-xuất vẫn hoạt động
   * bình thường cho nhu cầu khác nếu tenant có dùng).
   */
  pharmacyStockTrackingEnabled: z.boolean(),
  /**
   * "Chặn kê vượt tồn" (Kho Thuốc GĐ5) — TẮT (mặc định): kê vượt tổng tồn kho toàn phòng khám chỉ
   * CẢNH BÁO MỀM lúc ký đơn, bác sĩ vẫn ký được (cùng khuôn PRE-02/03 hiện có). BẬT: chặn CỨNG,
   * không cho ký đơn khi có dòng thuốc vượt tồn. Không có ý nghĩa khi `pharmacyStockTrackingEnabled=false`.
   */
  prescriptionStockBlockEnabled: z.boolean(),
  /**
   * "Chặn kê liều lẻ cho thuốc không chia được" (#241) — TẮT (mặc định): kê ¼/½ viên cho thuốc có cờ "Cho phép chia
   * nhỏ" = tắt (viên nang, bao tan trong ruột, giải phóng kéo dài) chỉ CẢNH BÁO, bác sĩ có thể "Bỏ qua cảnh báo".
   * BẬT: chặn CỨNG, không cho lưu đơn nháp có liều lẻ cho thuốc đó nên không ký được.
   */
  prescriptionSplitBlockEnabled: z.boolean(),
  /** "Phiếu hướng dẫn dùng thuốc" (#351) — BẬT (mặc định): hiện nút in ở màn khám và quầy phát thuốc. TẮT: ẩn hẳn. */
  medicationGuideEnabled: z.boolean(),
  /** "Kiểm soát liều khi kê đơn" (#334) — BẬT (mặc định): đối chiếu liều trên đơn với quy tắc liều phòng khám nhập ở từng thuốc. */
  prescriptionDoseControlEnabled: z.boolean(),
  /** "Chặn ký khi liều vi phạm quy tắc" (#334) — TẮT (mặc định): chỉ cảnh báo. BẬT: chống chỉ định theo tuổi và liều vượt mức tối đa chặn ký (liều thấp hơn quy tắc luôn chỉ cảnh báo). */
  prescriptionDoseBlockEnabled: z.boolean(),
  /** "Kiểm tương tác thuốc khi kê đơn" (#338) — BẬT (mặc định): đối chiếu các thuốc trong đơn với danh mục Tương tác thuốc. */
  prescriptionInteractionControlEnabled: z.boolean(),
  /** "Chặn ký khi có chống chỉ định tương tác" (#338) — TẮT (mặc định): chỉ cảnh báo, bác sĩ bỏ qua được kèm lý do. BẬT: cặp Chống chỉ định chưa bỏ qua thì không ký được. */
  prescriptionInteractionBlockEnabled: z.boolean(),
  /** "Kiểm cả thuốc bệnh nhân đang dùng" (#338) — BẬT (mặc định): kiểm thêm với thuốc trong các đơn đã ký còn trong số ngày dùng và thuốc ngoài phòng khám nhập tay. */
  prescriptionInteractionCurrentMedsEnabled: z.boolean(),
  /** "Kiểm thuốc cho thai phụ và người cho con bú" (#364) — BẬT (mặc định). TẮT thì không hỏi và không cảnh báo. */
  prescriptionPregnancyControlEnabled: z.boolean(),
  /** "Chặn ký khi có thuốc chống chỉ định" cho thai phụ (#364) — TẮT (mặc định). */
  prescriptionPregnancyBlockEnabled: z.boolean(),
  /** Kiểm cả thuốc người bệnh đang dùng (#364) — BẬT (mặc định). */
  prescriptionPregnancyCurrentMedsEnabled: z.boolean(),
  /**
   * "Kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5, đảo ngược 1 điểm của #190) — TẮT
   * (mặc định, an toàn — giữ nguyên ràng buộc `drugId` bắt buộc). BẬT: bác sĩ thêm được dòng thuốc
   * chỉ có tên tự do (không tính tiền/hoá đơn, không có khái niệm tồn kho, không phát được qua
   * "Phát thuốc" — chỉ ghi bệnh án + in đơn y hệt các dòng khác).
   */
  allowFreeTextPrescriptionEnabled: z.boolean(),
  /**
   * "Cho thực hiện cận lâm sàng trước khi thu tiền" (Cận lâm sàng GĐ4, #212) — TẮT (mặc định): dịch vụ chưa thu tiền nằm ở tab "Chờ thu tiền", chưa lấy mẫu/gọi vào phòng được.
   * BẬT: chưa thu vẫn lấy mẫu/thực hiện được (hàng đợi hiện nhãn "Nợ phí") — đúng tiền lệ "Thanh toán sau" #080.
   */
  paraclinicalBeforePaymentEnabled: z.boolean(),
  /**
   * "Bắt buộc quét đủ ống trước khi xác nhận lấy mẫu" (Lấy mẫu xét nghiệm có tem mã vạch, #220) — TẮT (mặc định): tích tay hoặc quét tem đều được. BẬT (phòng khám đã có máy quét USB): ô "Đã lấy" của từng ống
   * không tích tay được, chỉ quét tem mới tích; server từ chối xác nhận `via=MANUAL`.
   */
  specimenScanRequired: z.boolean(),
  /**
   * "Gợi ý mã ICD-10 từ ô Chẩn đoán" — TẮT (mặc định, giữ nguyên hành vi pilot đang chạy). BẬT: màn
   * khám hiện khối gợi ý (tối đa 3 mã/cụm bệnh, từ danh mục BYT + lịch sử dùng mã của bác sĩ), bác sĩ
   * bấm từng mã mới thêm — hệ thống không bao giờ tự gán mã.
   */
  icd10SuggestionEnabled: z.boolean(),
  /**
   * "Học từ lịch sử chọn mã" — TẮT (mặc định). Chỉ có ý nghĩa khi `icd10SuggestionEnabled=true`: bật
   * thì "Hoàn tất khám" ghi thêm cặp "cụm từ bác sĩ gõ ↔ mã đã bấm chọn từ gợi ý" để xếp hạng lần sau.
   */
  icd10SuggestionLearningEnabled: z.boolean(),
  /**
   * "Áp dụng BHYT" (S2-04, docs/DECISIONS.md #243) — công tắc TỔNG, chung cả công ty, TẮT (mặc định: nhiều phòng khám không dùng BHYT, giao diện giữ nguyên).
   * BẬT: hồ sơ bệnh nhân có khung "Thẻ bảo hiểm y tế", Tiếp nhận chọn/chụp thẻ vào lượt khám, hàng đợi/màn khám/lịch sử khám hiện nhãn BHYT, tìm bệnh nhân theo số thẻ,
   * ba ô tích in (đơn thuốc, phiếu thu, bệnh án PDF) dùng được. TẮT: ẩn hết, máy chủ chặn thêm/sửa thẻ (409), lượt khám mới ghi tự chi trả; thẻ đã nhập giữ nguyên.
   */
  insuranceEnabled: z.boolean(),
  /**
   * "Dùng Hẹn tái khám" (#285) — công tắc chung cả công ty, BẬT (mặc định, giữ nguyên với pilot đang chạy). TẮT: ẩn mục menu và trang "Hẹn tái khám", ẩn khối hẹn tái khám ở Tổng quan lễ tân,
   * máy chủ từ chối các API của trang (409). Bác sĩ vẫn chọn được hướng "Hẹn tái khám" ở kế hoạch điều trị (dữ liệu lâm sàng, in trong bệnh án) — chỉ phần danh sách nhắc của lễ tân bị ẩn.
   */
  followUpEnabled: z.boolean(),
  /**
   * "Chỉ xem chi tiết lịch hẹn do mình tạo" (#323) — chung cả công ty, TẮT (mặc định, giữ nguyên hiện nay). BẬT: mục phạm vi "Do tôi tạo" xuất hiện ở Vai trò & Phân quyền cho
   * `appointment.read/update/cancel`; vai trò được chọn mức đó vẫn thấy ô bận nhưng chỉ mở/sửa được lịch do chính mình tạo (có thể Tiếp nhận lịch người khác). TẮT: mọi vai trò xem như "Toàn bộ"
   * (lựa chọn đã lưu giữ nguyên nhưng không còn hiệu lực, bật lại là có hiệu lực lại).
   */
  appointmentCreatorScopeEnabled: z.boolean(),
  /**
   * "Hiện doanh thu sinh ra trên Tổng quan bác sĩ" (#286) — chung cả công ty, TẮT (mặc định). BẬT: Tổng quan của bác sĩ có thêm ô "Doanh thu sinh ra" (tiền các phiếu thu của lượt khám bác sĩ đó khám hôm nay).
   * TẮT: máy chủ không gửi số tiền, bác sĩ không thấy.
   */
  doctorDashboardMoneyEnabled: z.boolean(),
  /**
   * "Dùng đối tác xét nghiệm" (docs/DECISIONS.md #291) — công tắc chung cả công ty, TẮT (mặc định). BẬT: dịch vụ kỹ thuật có "Nơi thực hiện" (Tại phòng khám / Gửi đối tác), có danh mục đối tác,
   * giá trả theo từng đối tác, hàng đợi "Gửi mẫu đối tác" và công nợ đối tác. TẮT: ẩn hết và máy chủ từ chối các API đối tác (409); dữ liệu đã nhập giữ nguyên.
   */
  labPartnerEnabled: z.boolean(),
  /**
   * "Dùng yêu cầu cấp hàng" (docs/DECISIONS.md #298) — công tắc chung cả công ty, BẬT (mặc định). TẮT: ẩn mục menu và trang "Yêu cầu cấp hàng", máy chủ từ chối các API của trang (409);
   * phiếu đã lập giữ nguyên, phiếu điều chuyển liên kết vẫn xử lý bình thường.
   */
  stockRequestEnabled: z.boolean(),
  /**
   * "Dùng Hình ảnh & Tài liệu" (docs/DECISIONS.md #299 giai đoạn 3) — công tắc chung cả công ty, BẬT (mặc định). TẮT: ẩn tab "Hình ảnh & Tài liệu" ở hồ sơ bệnh nhân, máy chủ từ chối các API của tab (409);
   * tệp đã tải giữ nguyên, bật lại là thấy đủ.
   */
  patientDocumentsEnabled: z.boolean(),
  /**
   * "Dùng tệp DICOM" (docs/DECISIONS.md #299 bổ sung 6) — chung cả công ty, TẮT mặc định. Bật thì kết quả chẩn đoán hình ảnh/thăm dò đính được tệp DICOM gốc (khối "Tệp DICOM gốc") và hệ thống
   * xem được DICOM trong trình duyệt; tắt thì như trước (DICOM chỉ tải lên ở tab hồ sơ và chỉ tải về). Tệp đã đính vẫn giữ nguyên khi tắt.
   */
  dicomEnabled: z.boolean(),
  /**
   * "Bắt buộc CCCD/CMND với bệnh nhân từ 18 tuổi" (docs/DECISIONS.md #313) — chung cả công ty (bệnh nhân dùng chung các chi nhánh), BẬT mặc định (giữ luật #035 cho phòng khám đang chạy).
   * BẬT: tạo hồ sơ bệnh nhân từ 18 tuổi (form thêm, lúc Tiếp nhận, Nhập Excel) phải có CCCD/CMND. TẮT: CCCD luôn tuỳ chọn, máy chủ không chặn. Hồ sơ đã có không bị ảnh hưởng.
   */
  adultNationalIdRequired: z.boolean(),
  /** Tiếp nhận gợi ý "ưu tiên khám" cho trẻ dưới 2 tháng tuổi (#339). Mặc định TẮT: phòng khám nhi khám nhiều trẻ ở tuổi này, ai đến trước khám trước. */
  receptionInfantPrioritySuggestionEnabled: z.boolean(),
  /**
   * Đơn đặt hàng NCC (docs/DECISIONS.md #298 giai đoạn 2) — 3 công tắc chung cả công ty: chi nhánh phụ có được đặt hàng NCC riêng không (BẬT mặc định), đơn của chi nhánh phụ có cần chi nhánh chính duyệt không (TẮT mặc định),
   * có cho nhận vượt số đặt không (TẮT mặc định, chặn).
   */
  branchPurchasingEnabled: z.boolean(),
  branchPurchaseNeedsMainApproval: z.boolean(),
  allowOverReceipt: z.boolean(),
  /**
   * Tiêm chủng (docs/DECISIONS.md #341 mục 6) — chung cả công ty, chỉ hiện khi bật gói Tiêm chủng. `vaccinePackHoldDays`: gói nháp / chờ thu và lần đổi sản phẩm chờ thu thêm
   * quá số ngày này thì tự huỷ (áp ngay cho cả gói đang chờ). `vaccineDoseSoonDays`: mũi còn trong số ngày này tới ngày dự kiến hiện "Sắp đến".
   */
  vaccinePackHoldDays: vaccineSettingDaysSchema,
  vaccineDoseSoonDays: vaccineSettingDaysSchema,
  /**
   * "Tự đặt lịch hẹn thật" (#341 lát lịch hẹn, mặc định TẮT): thu tiền gói xong thì đặt lịch cả ngày cho mỗi ngày tiêm theo ngày dự kiến. Bật lên thì đặt luôn cho các mũi
   * từ hôm nay của gói đã thu; tắt thì giữ lịch đã đặt.
   */
  vaccineAutoAppointment: z.boolean(),
  /** Theo dõi sau tiêm (#341 lát 4c): số phút phải theo dõi (chụp vào mũi lúc ghi) + đoạn dặn dò chung in trên phiếu xác nhận. */
  vaccineObservationMinutes: vaccineObservationMinutesSchema,
  vaccinePostAdvice: z.string(),
  /** Giữ hàng cho gói đã bán (#345): số ngày tính mũi sắp đến hạn vào phần không bán thêm được. */
  vaccineStockHoldDays: vaccineStockHoldDaysSchema,
  /** Gói thai sản (#369), chung cả công ty: tự huỷ gói chờ thanh toán sau số ngày này; việc trong gói còn trong số ngày này thì hiện "Sắp tới". */
  maternityPackHoldDays: vaccineSettingDaysSchema,
  maternityPackRemindDays: vaccineSettingDaysSchema,
  /** Khám sau sinh (#370), chung cả công ty: hai mốc điểm thang EPDS. */
  epdsWatchFrom: epdsScoreSettingSchema,
  epdsHighFrom: epdsScoreSettingSchema,
});
export type ClinicSettings = z.infer<typeof clinicSettingsSchema>;

/**
 * PATCH từng phần — chỉ field có mặt mới bị ghi đè trong `tenant_setting` (mỗi field một dòng
 * key riêng, xem clinic-settings.repository.ts). `slotDurationMinutes` mặc định khi chưa cấu
 * hình lấy đúng `DEFAULT_APPOINTMENT_DURATION_MINUTES` (packages/shared/src/appointment.ts) —
 * một nguồn sự thật duy nhất cho "15 phút", không khai hằng số thứ hai.
 */
export const updateClinicSettingsRequestSchema = z.object({
  businessHours: businessHoursSchema.optional(),
  slotDurationMinutes: z.number().int().min(5).max(240).optional(),
  deferredPaymentEnabled: z.boolean().optional(),
  packageDeclineMode: packageDeclineModeSchema.optional(),
  overdueWaitWarningMinutes: z.number().int().min(1).max(240).optional(),
  noShowAutoEnabled: z.boolean().optional(),
  noShowThresholdMinutes: z.number().int().min(1).max(1440).optional(),
  allowEmergencyEndShift: z.boolean().optional(),
  allowReceptionistEndShift: z.boolean().optional(),
  requirePreviousShiftClosed: z.boolean().optional(),
  blockBookingOutsideWorkShiftEnabled: z.boolean().optional(),
  blockBookingWhenNoShiftEnabled: z.boolean().optional(),
  minWeeklyDaysOff: z.number().int().min(0).max(6).optional(),
  allowStaffSelfScheduleEnabled: z.boolean().optional(),
  workShiftAssignmentLockGraceDays: z.number().int().min(0).max(27).optional(),
  cashierShiftBlindCloseEnabled: z.boolean().optional(),
  cashierShiftRequiredEnabled: z.boolean().optional(),
  cashierShiftMultiCashierEnabled: z.boolean().optional(),
  cashVoucherApprovalEnabled: z.boolean().optional(),
  cashierDrawerSeparateEnabled: z.boolean().optional(),
  sidebarAutoCollapseEnabled: z.boolean().optional(),
  walletMixedPaymentEnabled: z.boolean().optional(),
  soloClinicWorkflowEnabled: z.boolean().optional(),
  expiryWarningDays: z.number().int().min(1).max(365).optional(),
  pharmacySeparateInvoiceEnabled: z.boolean().optional(),
  pharmacyStockTrackingEnabled: z.boolean().optional(),
  prescriptionStockBlockEnabled: z.boolean().optional(),
  prescriptionSplitBlockEnabled: z.boolean().optional(),
  medicationGuideEnabled: z.boolean().optional(),
  prescriptionDoseControlEnabled: z.boolean().optional(),
  prescriptionDoseBlockEnabled: z.boolean().optional(),
  prescriptionInteractionControlEnabled: z.boolean().optional(),
  prescriptionInteractionBlockEnabled: z.boolean().optional(),
  prescriptionInteractionCurrentMedsEnabled: z.boolean().optional(),
  prescriptionPregnancyControlEnabled: z.boolean().optional(),
  prescriptionPregnancyBlockEnabled: z.boolean().optional(),
  prescriptionPregnancyCurrentMedsEnabled: z.boolean().optional(),
  allowFreeTextPrescriptionEnabled: z.boolean().optional(),
  paraclinicalBeforePaymentEnabled: z.boolean().optional(),
  specimenScanRequired: z.boolean().optional(),
  icd10SuggestionEnabled: z.boolean().optional(),
  icd10SuggestionLearningEnabled: z.boolean().optional(),
  insuranceEnabled: z.boolean().optional(),
  followUpEnabled: z.boolean().optional(),
  appointmentCreatorScopeEnabled: z.boolean().optional(),
  doctorDashboardMoneyEnabled: z.boolean().optional(),
  labPartnerEnabled: z.boolean().optional(),
  stockRequestEnabled: z.boolean().optional(),
  patientDocumentsEnabled: z.boolean().optional(),
  dicomEnabled: z.boolean().optional(),
  adultNationalIdRequired: z.boolean().optional(),
  receptionInfantPrioritySuggestionEnabled: z.boolean().optional(),
  branchPurchasingEnabled: z.boolean().optional(),
  branchPurchaseNeedsMainApproval: z.boolean().optional(),
  allowOverReceipt: z.boolean().optional(),
  vaccinePackHoldDays: vaccineSettingDaysSchema.optional(),
  vaccineDoseSoonDays: vaccineSettingDaysSchema.optional(),
  vaccineAutoAppointment: z.boolean().optional(),
  vaccineObservationMinutes: vaccineObservationMinutesSchema.optional(),
  vaccinePostAdvice: vaccinePostAdviceSchema.optional(),
  vaccineStockHoldDays: vaccineStockHoldDaysSchema.optional(),
  maternityPackHoldDays: vaccineSettingDaysSchema.optional(),
  maternityPackRemindDays: vaccineSettingDaysSchema.optional(),
  epdsWatchFrom: epdsScoreSettingSchema.optional(),
  epdsHighFrom: epdsScoreSettingSchema.optional(),
});
export type UpdateClinicSettingsRequest = z.infer<typeof updateClinicSettingsRequestSchema>;

export const DEFAULT_SLOT_DURATION_MINUTES = DEFAULT_APPOINTMENT_DURATION_MINUTES;
/** Giữ đúng ngưỡng hardcode cũ (`WAIT_WARNING_MINUTES`) làm mặc định khi tenant chưa cấu hình. */
export const DEFAULT_OVERDUE_WAIT_WARNING_MINUTES = 30;
/** Tắt theo mặc định (an toàn — giữ đúng hành vi "chưa từng có job này" cho tenant chưa cấu hình). */
export const DEFAULT_NO_SHOW_AUTO_ENABLED = false;
/** Khớp PRD APP-05 ("ngưỡng cấu hình, mặc định 60 phút") + hardcode cũ ở FE (`LATE_APPOINTMENT_THRESHOLD_MINUTES`). */
export const DEFAULT_NO_SHOW_THRESHOLD_MINUTES = 60;
/** "Tạm nghỉ / Đóng ca" — bật theo mặc định (tính năng chính, không phải ngoại lệ cần bật thủ công). */
export const DEFAULT_ALLOW_EMERGENCY_END_SHIFT = true;
/** Tắt theo mặc định (an toàn — lễ tân KHÔNG thao tác hộ trạng thái bác sĩ khác tới khi chủ động bật). */
export const DEFAULT_ALLOW_RECEPTIONIST_END_SHIFT = false;
/** Bật theo mặc định (đúng mockup đã duyệt): ngày trước chưa đóng ca thì chưa được nhận bệnh nhân mới. */
export const DEFAULT_REQUIRE_PREVIOUS_SHIFT_CLOSED = true;
/** Tắt theo mặc định (an toàn — giữ nguyên hành vi hiện tại tới khi chủ động bật). */
export const DEFAULT_BLOCK_BOOKING_OUTSIDE_WORK_SHIFT_ENABLED = false;
/** Tắt theo mặc định — chỉ chặn ngày bác sĩ không có ca khi chủ động bật (kèm công tắc cha). */
export const DEFAULT_BLOCK_BOOKING_WHEN_NO_SHIFT_ENABLED = false;
/** 0 = không áp quota ngày nghỉ tối thiểu mỗi tuần. */
export const DEFAULT_MIN_WEEKLY_DAYS_OFF = 0;
/** Bật theo mặc định — giữ đúng hành vi hiện tại (mọi nhân viên tự đăng ký ca) tới khi chủ động tắt. */
export const DEFAULT_ALLOW_STAFF_SELF_SCHEDULE_ENABLED = true;
/** 0 ngày ân hạn — khoá ngay khi sang tháng mới, cho tenant chưa từng cấu hình. */
export const DEFAULT_WORK_SHIFT_ASSIGNMENT_LOCK_GRACE_DAYS = 0;
/** Bật theo mặc định — chế độ Mù được khuyến nghị chống gian lận cho tenant chưa từng cấu hình. */
export const DEFAULT_CASHIER_SHIFT_BLIND_CLOSE_ENABLED = true;
/** Bật theo mặc định — giữ đúng hành vi hiện tại (Thu tiền đòi ca đang mở) tới khi chủ động tắt. */
export const DEFAULT_CASHIER_SHIFT_REQUIRED_ENABLED = true;
/** Tắt theo mặc định (an toàn — giữ nguyên "1 két dùng chung toàn tenant" tới khi chủ động bật). */
export const DEFAULT_CASHIER_SHIFT_MULTI_CASHIER_ENABLED = false;
/** Tắt theo mặc định — thu ngân tự lập phiếu thu/chi, hiệu lực ngay, tới khi chủ động bật. */
export const DEFAULT_CASH_VOUCHER_APPROVAL_ENABLED = false;
/** Tắt theo mặc định — giữ nguyên "1 quỹ tiền mặt chung" tới khi chủ động bật (yêu cầu bật kèm "Đa thu ngân"). */
export const DEFAULT_CASHIER_DRAWER_SEPARATE_ENABLED = false;
/** Tắt theo mặc định — mỗi phiếu thu chỉ 1 phương thức, giữ đúng hành vi hiện tại tới khi chủ động bật. */
export const DEFAULT_WALLET_MIXED_PAYMENT_ENABLED = false;
/** Tắt theo mặc định (an toàn — giữ nguyên hành vi sidebar hiện tại tới khi chủ động bật). */
export const DEFAULT_SIDEBAR_AUTO_COLLAPSE_ENABLED = false;
/** Tắt theo mặc định (an toàn — giữ nguyên 3 thao tác tách biệt hiện tại tới khi chủ động bật). */
export const DEFAULT_SOLO_CLINIC_WORKFLOW_ENABLED = false;
/** Giữ đúng ngưỡng hardcode cũ (`DEFAULT_EXPIRY_WARNING_DAYS` ở `StockBalanceService`) làm mặc định
 * khi tenant chưa cấu hình. */
export const DEFAULT_EXPIRY_WARNING_DAYS = 30;
/** Tắt theo mặc định (Kho Thuốc GĐ3, #163) — Phiếu xuất kho cộng thẳng vào hoá đơn SERVICE đang mở. */
export const DEFAULT_PHARMACY_SEPARATE_INVOICE_ENABLED = false;
/** Bật theo mặc định (Kho Thuốc GĐ5) — giữ đúng hành vi pilot đang chạy (tồn kho/cảnh báo vượt
 * tồn/nút "Phát thuốc" hiện đầy đủ ở màn Kê đơn). Tắt cho phòng khám KHÔNG có kho thuốc riêng
 * (bệnh nhân ra ngoài mua) — ẩn cột tồn kho, cảnh báo vượt tồn, nút "Phát thuốc". */
export const DEFAULT_PHARMACY_STOCK_TRACKING_ENABLED = true;
/** Tắt theo mặc định (Kho Thuốc GĐ5) — kê vượt tồn chỉ CẢNH BÁO MỀM lúc ký đơn (cùng khuôn PRE-02/
 * 03). Bật thì chặn CỨNG, không cho ký khi có dòng thuốc vượt tổng tồn kho toàn phòng khám. Chỉ có
 * ý nghĩa khi `pharmacyStockTrackingEnabled=true`. */
export const DEFAULT_PRESCRIPTION_STOCK_BLOCK_ENABLED = false;
/** Tắt theo mặc định (#241): kê liều lẻ cho thuốc không chia được chỉ CẢNH BÁO, bác sĩ có thể "Bỏ qua". */
export const DEFAULT_PRESCRIPTION_SPLIT_BLOCK_ENABLED = false;
/** Bật theo mặc định (#351): chỉ thêm một nút in, không đổi luồng nào. */
export const DEFAULT_MEDICATION_GUIDE_ENABLED = true;
/** Bật theo mặc định (#334): kiểm soát liều chỉ chạy với thuốc ĐÃ có quy tắc nên không ảnh hưởng phòng khám chưa nhập quy tắc. */
export const DEFAULT_PRESCRIPTION_DOSE_CONTROL_ENABLED = true;
/** Tắt theo mặc định (#334): vi phạm quy tắc liều chỉ CẢNH BÁO. */
export const DEFAULT_PRESCRIPTION_DOSE_BLOCK_ENABLED = false;
/** Bật theo mặc định (#338): kiểm tương tác chỉ cảnh báo, không chặn. */
export const DEFAULT_PRESCRIPTION_INTERACTION_CONTROL_ENABLED = true;
/** Tắt theo mặc định (#338): cặp Chống chỉ định chỉ CẢNH BÁO, bác sĩ bỏ qua được. */
export const DEFAULT_PRESCRIPTION_INTERACTION_BLOCK_ENABLED = false;
export const DEFAULT_PRESCRIPTION_INTERACTION_CURRENT_MEDS_ENABLED = true;
/** Kiểm thuốc cho thai phụ và người cho con bú (#364). */
export const DEFAULT_PRESCRIPTION_PREGNANCY_CONTROL_ENABLED = true;
export const DEFAULT_PRESCRIPTION_PREGNANCY_BLOCK_ENABLED = false;
export const DEFAULT_PRESCRIPTION_PREGNANCY_CURRENT_MEDS_ENABLED = true;
/** Tắt theo mặc định (mở rộng Kho Thuốc GĐ5, đảo ngược 1 điểm của #190) — giữ nguyên ràng buộc
 * `drugId` bắt buộc tới khi tenant chủ động bật "Kê thuốc tự do, không qua danh mục". */
export const DEFAULT_ALLOW_FREE_TEXT_PRESCRIPTION_ENABLED = false;
/** Tắt theo mặc định (Cận lâm sàng GĐ4) — dịch vụ cận lâm sàng phải thu tiền trước khi lấy mẫu/gọi vào phòng. */
export const DEFAULT_PARACLINICAL_BEFORE_PAYMENT_ENABLED = false;
/** Tắt theo mặc định ("Gợi ý mã ICD-10") — không đổi gì với pilot đang chạy tới khi admin chủ động bật. */
export const DEFAULT_ICD10_SUGGESTION_ENABLED = false;
/** Tắt theo mặc định ("Học từ lịch sử chọn mã") — không ghi thêm dữ liệu nào tới khi chủ động bật. */
export const DEFAULT_ICD10_SUGGESTION_LEARNING_ENABLED = false;
/** Tắt theo mặc định ("Áp dụng BHYT", #243) — phòng khám không dùng BHYT không thấy gì thay đổi tới khi chủ động bật. */
export const DEFAULT_INSURANCE_ENABLED = false;
/** Bật theo mặc định ("Dùng Hẹn tái khám", #285) — pilot đang chạy không đổi gì; phòng khám không dùng chủ động tắt. */
export const DEFAULT_FOLLOW_UP_ENABLED = true;
/** "Chỉ xem chi tiết lịch hẹn do mình tạo" (#323): TẮT mặc định. */
export const DEFAULT_APPOINTMENT_CREATOR_SCOPE_ENABLED = false;
/** Tắt theo mặc định ("Hiện doanh thu sinh ra trên Tổng quan bác sĩ", #286) — bác sĩ không thấy tiền tới khi chủ phòng khám chủ động bật. */
export const DEFAULT_DOCTOR_DASHBOARD_MONEY_ENABLED = false;
/** Tắt theo mặc định ("Dùng đối tác xét nghiệm", #291) — phòng khám không gửi mẫu cho đối tác không thấy gì thay đổi. */
export const DEFAULT_LAB_PARTNER_ENABLED = false;
/** Bật theo mặc định ("Dùng yêu cầu cấp hàng", #298) — chủ dự án chốt 12/11/2026. */
export const DEFAULT_STOCK_REQUEST_ENABLED = true;
/** Bật theo mặc định ("Dùng Hình ảnh & Tài liệu", #299) — mockup đã chốt 13/11/2026; phòng khám không dùng chủ động tắt. */
export const DEFAULT_PATIENT_DOCUMENTS_ENABLED = true;
/** `GET /clinic-settings/follow-up-enabled` — chiếu tối thiểu tự-phục vụ (lễ tân/bác sĩ không có `clinic_config.read`), khuôn `insuranceStatusSchema`. */
export const followUpFeatureStatusSchema = z.object({ enabled: z.boolean() });
export type FollowUpFeatureStatus = z.infer<typeof followUpFeatureStatusSchema>;
/** "Dùng đối tác xét nghiệm" (#291) — chiếu tối thiểu tự-phục vụ để web ẩn/hiện phần đối tác. */
export const labPartnerFeatureStatusSchema = z.object({ enabled: z.boolean() });
export type LabPartnerFeatureStatus = z.infer<typeof labPartnerFeatureStatusSchema>;
/** `GET /clinic-settings/stock-request-enabled` — công tắc "Dùng yêu cầu cấp hàng" (#298), chiếu tối thiểu tự-phục vụ. */
export const stockRequestFeatureStatusSchema = z.object({ enabled: z.boolean() });
export type StockRequestFeatureStatus = z.infer<typeof stockRequestFeatureStatusSchema>;
/** `GET /clinic-settings/patient-documents-enabled` — công tắc "Dùng Hình ảnh & Tài liệu" (#299), chiếu tối thiểu tự-phục vụ để web ẩn/hiện tab. */
export const patientDocumentsFeatureStatusSchema = z.object({ enabled: z.boolean() });
export type PatientDocumentsFeatureStatus = z.infer<typeof patientDocumentsFeatureStatusSchema>;
/** Tắt theo mặc định ("Dùng tệp DICOM", #299 bổ sung 6) — chủ dự án chốt 17/11/2026: tắt thì giữ như hiện tại. */
export const DEFAULT_DICOM_ENABLED = false;
/** `GET /clinic-settings/dicom-enabled` — công tắc "Dùng tệp DICOM", chiếu tối thiểu tự-phục vụ để web ẩn/hiện khối DICOM và trình xem. */
export const dicomFeatureStatusSchema = z.object({ enabled: z.boolean() });
export type DicomFeatureStatus = z.infer<typeof dicomFeatureStatusSchema>;
/** Bật theo mặc định ("Bắt buộc CCCD từ 18 tuổi", #313) — chủ dự án chốt 29/11/2026: giữ luật hiện tại. */
export const DEFAULT_ADULT_NATIONAL_ID_REQUIRED = true;
/** `GET /clinic-settings/adult-national-id-required` — chiếu tối thiểu tự-phục vụ để form bệnh nhân (lễ tân không có `clinic_config.read`) biết có bắt buộc CCCD không. */
export const adultNationalIdRequiredStatusSchema = z.object({ enabled: z.boolean() });
export type AdultNationalIdRequiredStatus = z.infer<typeof adultNationalIdRequiredStatusSchema>;

/** `GET /clinic-settings/reception-infant-priority-suggestion` — chiếu tối thiểu tự-phục vụ để màn Tiếp nhận (lễ tân không có `clinic_config.read`) biết có hiện dải gợi ý hay không (#339). */
export const receptionInfantPrioritySuggestionStatusSchema = z.object({ enabled: z.boolean() });
export type ReceptionInfantPrioritySuggestionStatus = z.infer<typeof receptionInfantPrioritySuggestionStatusSchema>;
export const DEFAULT_RECEPTION_INFANT_PRIORITY_SUGGESTION_ENABLED = false;
/** Trẻ dưới số tháng tuổi này được gợi ý ưu tiên khi công tắc bật. */
export const INFANT_PRIORITY_SUGGESTION_MAX_MONTHS = 2;

/**
 * `GET /clinic-settings/cashier-shift-blind-close-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý
 * do `deferredPaymentStatusSchema` ngay dưới: thu ngân (`receptionist`) cần biết chế độ Mù/Mở để
 * hiện đúng UI popup Chốt ca nhưng không có `clinic_config.read`.
 */
export const cashierShiftBlindCloseStatusSchema = z.object({ enabled: z.boolean() });

/**
 * `GET /clinic-settings/cashier-shift-required-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý do
 * `cashierShiftBlindCloseStatusSchema` ngay trên: `InvoiceDetailPage.tsx`/`InvoiceListPage.tsx`
 * cần biết công tắc này để gate "Thu tiền"/ẩn-hiện banner "Mở ca" đúng, nhưng lễ tân/bác sĩ không
 * có `clinic_config.read`.
 */
export const cashierShiftRequiredStatusSchema = z.object({ enabled: z.boolean() });
export type CashierShiftRequiredStatus = z.infer<typeof cashierShiftRequiredStatusSchema>;

/**
 * `GET /clinic-settings/wallet-mixed-payment-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý do các schema
 * ngay trên: `InvoiceDetailPage.tsx` cần biết công tắc "Trả hỗn hợp (ví + tiền mặt/CK)" để hiện tuỳ chọn, nhưng
 * lễ tân/thu ngân không có `clinic_config.read` — trước đây trang gọi `GET /clinic-settings` (403) nên tuỳ chọn
 * luôn tắt dù quản trị đã bật (docs/DECISIONS.md #208).
 */
export const walletMixedPaymentStatusSchema = z.object({ enabled: z.boolean() });
export type WalletMixedPaymentStatus = z.infer<typeof walletMixedPaymentStatusSchema>;

/**
 * `GET /clinic-settings/deferred-payment-enabled` — chiếu tối thiểu tự-phục vụ (Thu ngân cơ bản,
 * Sprint 5/6), đúng khuôn `GET /appointments/doctors`/`roomOptionSchema` (docs/DECISIONS.md #030):
 * lễ tân (`ReceptionIntakeForm.tsx`) cần biết tính năng "Thanh toán sau" đã bật hay chưa để hiện/ẩn
 * checkbox, nhưng KHÔNG có `clinic_config.read` (chỉ `clinic_admin` mới có) — phát hiện thật lúc
 * kiểm bằng trình duyệt (403), cùng lỗ hổng lớp đã gặp ở #030. Không dùng `GET /clinic-settings`
 * đầy đủ (không lộ `businessHours` không cần thiết cho lễ tân).
 */
export const deferredPaymentStatusSchema = z.object({ enabled: z.boolean() });
export type DeferredPaymentStatus = z.infer<typeof deferredPaymentStatusSchema>;

/**
 * `GET /clinic-settings/allow-staff-self-schedule-enabled` — chiếu tối thiểu tự-phục vụ ("Cấu hình
 * chung"), đúng khuôn `deferredPaymentStatusSchema` ở trên: MỌI nhân viên (không chỉ `clinic_admin`)
 * cần biết công tắc này để `MyWorkSchedulePage.tsx` ẩn/hiện đúng thao tác tự đăng ký, nhưng không
 * có `clinic_config.read`.
 */
export const allowStaffSelfScheduleStatusSchema = z.object({ enabled: z.boolean() });
export type AllowStaffSelfScheduleStatus = z.infer<typeof allowStaffSelfScheduleStatusSchema>;

/**
 * `GET /clinic-settings/sidebar-auto-collapse-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý do
 * `allowStaffSelfScheduleStatusSchema` ở trên: MỌI nhân viên (không chỉ `clinic_admin`) cần biết
 * công tắc này để `Sidebar.tsx` tự thu gọn đúng theo cấu hình, nhưng không có `clinic_config.read`.
 */
export const sidebarAutoCollapseStatusSchema = z.object({ enabled: z.boolean() });
export type SidebarAutoCollapseStatus = z.infer<typeof sidebarAutoCollapseStatusSchema>;

/**
 * `GET /clinic-settings/solo-clinic-workflow-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý do
 * `sidebarAutoCollapseStatusSchema` ở trên: bác sĩ (không chỉ `clinic_admin`) cần biết công tắc
 * này để `TopBar.tsx` mở đúng dialog "Đóng ca hôm nay" (nhỏ, cũ) hay "Kết thúc ngày làm việc" (gộp,
 * mới) khi bấm nút — không có `clinic_config.read`.
 */
export const soloClinicWorkflowStatusSchema = z.object({ enabled: z.boolean() });
export type SoloClinicWorkflowStatus = z.infer<typeof soloClinicWorkflowStatusSchema>;

/**
 * `GET /clinic-settings/pharmacy-stock-tracking-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý do
 * `soloClinicWorkflowStatusSchema` ở trên: bác sĩ/điều dưỡng (không chỉ `clinic_admin`) cần biết
 * công tắc "Có kho thuốc" để màn Kê đơn hiện/ẩn đúng cột tồn kho + cảnh báo vượt tồn.
 */
export const pharmacyStockTrackingStatusSchema = z.object({ enabled: z.boolean() });
export type PharmacyStockTrackingStatus = z.infer<typeof pharmacyStockTrackingStatusSchema>;

/**
 * `GET /clinic-settings/allow-free-text-prescription-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý
 * do `pharmacyStockTrackingStatusSchema` ở trên: bác sĩ cần biết công tắc "Kê thuốc tự do, không
 * qua danh mục" để `DrugPicker.tsx` hiện/ẩn đúng "+ Thêm ... ngoài danh mục".
 */
export const allowFreeTextPrescriptionStatusSchema = z.object({ enabled: z.boolean() });
export type AllowFreeTextPrescriptionStatus = z.infer<typeof allowFreeTextPrescriptionStatusSchema>;

/**
 * `GET /clinic-settings/prescription-split-block-enabled` (#241) — chiếu tối thiểu tự-phục vụ, cùng lý do
 * `allowFreeTextPrescriptionStatusSchema`: bác sĩ cần biết phòng khám đang ở chế độ "Chặn" hay "Cảnh báo" cho thuốc
 * không chia được để màn kê đơn hiện đúng khung (không có `clinic_config.read`).
 */
export const prescriptionSplitBlockStatusSchema = z.object({ enabled: z.boolean() });
export type PrescriptionSplitBlockStatus = z.infer<typeof prescriptionSplitBlockStatusSchema>;

/** `GET /clinic-settings/medication-guide-enabled` (#351) — chiếu tối thiểu tự-phục vụ: bác sĩ và dược sĩ không có `clinic_config.read` vẫn cần biết có hiện nút in hay không. */
export const medicationGuideStatusSchema = z.object({ enabled: z.boolean() });
export type MedicationGuideStatus = z.infer<typeof medicationGuideStatusSchema>;

/**
 * `GET /clinic-settings/icd10-suggestion-enabled` — chiếu tối thiểu tự-phục vụ, cùng lý do
 * `allowFreeTextPrescriptionStatusSchema` ở trên: bác sĩ cần biết công tắc để màn khám hiện/ẩn khối
 * gợi ý mã ICD-10 (không có `clinic_config.read`).
 */
export const icd10SuggestionStatusSchema = z.object({ enabled: z.boolean() });
export type Icd10SuggestionStatus = z.infer<typeof icd10SuggestionStatusSchema>;

/**
 * "Nền tảng mạng xã hội" (mở rộng "Thông tin phòng khám" 2026-09-14) — enum cố định ở tầng Zod
 * (đã hỏi và chốt: chọn Nền tảng + ô Link, không chỉ 1 ô URL tự do). `OTHER` cho nền tảng không có
 * trong danh sách — vẫn hiện được icon chung, không chặn nhập.
 */
export const SOCIAL_PLATFORMS = ['FACEBOOK', 'ZALO', 'TIKTOK', 'YOUTUBE', 'INSTAGRAM', 'OTHER'] as const;
export const socialPlatformSchema = z.enum(SOCIAL_PLATFORMS);
export type SocialPlatform = z.infer<typeof socialPlatformSchema>;

/** 1 dòng "Mạng xã hội" — `url` không kiểm định dạng (đã hỏi và chốt, cùng cách `phone`/`taxCode`
 *  đang xử lý, không ép URL như `email`). */
export const socialLinkSchema = z.object({
  platform: socialPlatformSchema,
  url: z.string().min(1),
});
export type SocialLink = z.infer<typeof socialLinkSchema>;

/**
 * Trang "Thông tin phòng khám" (2026-08-13, `/admin/system-config`) — mở rộng `tenant`
 * (`.claude/docs/data-model.md`, `docs/DECISIONS.md` #041). Dùng lại quyền `clinic_config.read`/
 * `.update` sẵn có, không thêm permission mới. `currency`/`timezone` chỉ lưu giá trị hiển thị,
 * chưa nối vào logic tính toán/ngày giờ hệ thống — xem comment ở `currency.ts`/`timezone.ts`.
 *
 * Mở rộng 2026-09-14 (yêu cầu chủ dự án): `facilityCode`/`professionalInChargeName`/`website`
 * (text tự do), `licenseNo` (cột có sẵn từ trước, chưa từng lộ qua endpoint này — nay mới thêm),
 * `socialLinks` (mảng, không giới hạn số dòng cứng ở API), 3 trường "Thông tin tài khoản & Thanh
 * toán" (`bankAccountName`/`bankAccountNumber`/`bankName`) — tất cả nullable/tự do, không kiểm
 * định dạng.
 */
export const clinicProfileSchema = z.object({
  name: z.string(),
  phone: z.string().nullable(),
  address: z.string().nullable(),
  email: z.string().nullable(),
  currency: currencyCodeSchema,
  taxCode: z.string().nullable(),
  licenseNo: z.string().nullable(),
  timezone: timezoneSchema,
  logoUrl: z.string().nullable(),
  printLogoUrl: z.string().nullable(),
  facilityCode: z.string().nullable(),
  professionalInChargeName: z.string().nullable(),
  website: z.string().nullable(),
  socialLinks: z.array(socialLinkSchema),
  bankAccountName: z.string().nullable(),
  bankAccountNumber: z.string().nullable(),
  bankName: z.string().nullable(),
  version: z.number().int(),
});
export type ClinicProfile = z.infer<typeof clinicProfileSchema>;

/**
 * `GET /clinic-profile/print-header` — chiếu tối thiểu tự-phục vụ cho tiêu đề bản in (tên/địa chỉ/
 * SĐT/logo in), đúng khuôn `deferredPaymentStatusSchema`/`GET /appointments/doctors` (#030): lễ
 * tân (Thu ngân, in phiếu thu) và bác sĩ (kê đơn, in đơn thuốc) đều KHÔNG có `clinic_config.read`
 * (chỉ `clinic_admin`) — phát hiện thật lúc kiểm bằng trình duyệt cho màn Thu ngân, tiện vá luôn
 * `PrescriptionPanel.tsx` (cùng lỗ hổng, trước đó chỉ chưa lộ ra vì luôn kiểm bằng tài khoản admin).
 * Không lộ `currency`/`timezone`/`version`; `taxCode` chỉ để bản mẫu in tuỳ chọn hiện mã số thuế (#211).
 */
export const clinicPrintHeaderSchema = z.object({
  name: z.string(),
  /** Đợt 2 chi nhánh (docs/DECISIONS.md #233): tên chi nhánh của chứng từ — CHỈ có khi công ty có từ 2 chi nhánh hoạt động (1 chi nhánh: luôn `null`, đầu phiếu không đổi). */
  branchName: z.string().nullable(),
  /** Địa chỉ/SĐT: của chi nhánh (nếu công ty ≥ 2 chi nhánh và chi nhánh có khai), không thì của công ty. */
  address: z.string().nullable(),
  phone: z.string().nullable(),
  /** Mã số thuế — chỉ hiện trên bản in khi bản mẫu bật "Mã số thuế" (docs/DECISIONS.md #211). */
  taxCode: z.string().nullable(),
  printLogoUrl: z.string().nullable(),
  /** Logo chính — hiện ở đầu thanh menu cho MỌI vai trò (không có `clinic_config.read` nên không đọc được `GET /clinic-profile`). */
  logoUrl: z.string().nullable(),
});
export type ClinicPrintHeader = z.infer<typeof clinicPrintHeaderSchema>;

/** `GET /clinic-profile/print-header?branchId=` — chi nhánh của chứng từ cần in; bỏ trống = chi nhánh đang làm việc. */
export const clinicPrintHeaderQuerySchema = z.object({ branchId: z.string().uuid().optional() });
export type ClinicPrintHeaderQuery = z.infer<typeof clinicPrintHeaderQuerySchema>;

/** PATCH từng phần, `version` bắt buộc cho optimistic locking (cùng mẫu `updateRoomRequestSchema`). */
export const updateClinicProfileRequestSchema = z.object({
  name: z.string().min(1).optional(),
  phone: z.string().nullable().optional(),
  address: z.string().nullable().optional(),
  email: z.string().email().nullable().optional(),
  currency: currencyCodeSchema.optional(),
  taxCode: z.string().nullable().optional(),
  licenseNo: z.string().nullable().optional(),
  timezone: timezoneSchema.optional(),
  facilityCode: z.string().nullable().optional(),
  professionalInChargeName: z.string().nullable().optional(),
  website: z.string().nullable().optional(),
  socialLinks: z.array(socialLinkSchema).optional(),
  bankAccountName: z.string().nullable().optional(),
  bankAccountNumber: z.string().nullable().optional(),
  bankName: z.string().nullable().optional(),
  version: z.number().int().positive(),
});
export type UpdateClinicProfileRequest = z.infer<typeof updateClinicProfileRequestSchema>;

/**
 * "Phòng làm việc hôm nay" của bác sĩ (docs/DECISIONS.md #054) — mô hình định tuyến theo phòng
 * tham khảo từ chủ dự án, chỉ điều phối/hiển thị UI, KHÔNG đổi `data_scope`/cách lọc hàng đợi
 * khám (vẫn theo `doctor_id`). Chiếu tối thiểu `{id, name}` (khác `roomSummarySchema` đầy đủ) vì
 * endpoint tự-phục vụ (`JwtAuthGuard` thuần, không `@RequirePermission` — mọi user đã đăng nhập
 * đều đọc được, không lộ `isActive`/`version` không cần thiết).
 */
export const roomOptionSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  /** Tên tầng (null khi phòng chưa gán tầng) — hiện dưới tên phòng ở hộp chọn phòng. */
  floorName: z.string().nullable(),
  /** Tên các bác sĩ KHÁC (không gồm chính người gọi) đã chọn phòng này hôm nay ở chi nhánh đang làm — chỉ để tham khảo, không chặn chọn. */
  otherDoctorNames: z.array(z.string()),
});
export type RoomOption = z.infer<typeof roomOptionSchema>;

export const listRoomOptionsResponseSchema = z.object({
  items: z.array(roomOptionSchema),
});
export type ListRoomOptionsResponse = z.infer<typeof listRoomOptionsResponseSchema>;

export const setRoomSessionRequestSchema = z.object({
  roomId: z.string().uuid(),
});
export type SetRoomSessionRequest = z.infer<typeof setRoomSessionRequestSchema>;

/** `null` khi bác sĩ chưa chọn phòng cho ngày hôm nay (giờ Việt Nam). */
export const roomSessionSchema = z.object({
  roomId: z.string().uuid(),
  roomName: z.string(),
  workDate: z.string(),
});
export type RoomSession = z.infer<typeof roomSessionSchema>;
