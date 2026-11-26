import { z } from 'zod';
import { dataScopeSchema } from './data-scope';
import { branchLiteSchema } from './branch';

/**
 * Request/response đăng nhập — dùng chung controller (validate) và web (S1-09).
 * tenantId bắt buộc trong request: username chỉ unique theo tenant (không unique toàn hệ
 * thống), và RLS cần biết tenant_id trước khi tra user_account — xem docs/DECISIONS.md #020.
 */
export const loginRequestSchema = z.object({
  tenantId: z.string().uuid(),
  username: z.string().min(1),
  password: z.string().min(1),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

/**
 * Danh tính + vai trò của user đang đăng nhập — dùng chung cho `loginResponseSchema.user` và
 * `GET /auth/me` (S1-08, docs/DECISIONS.md #022) để web quyết định ẩn/hiện menu theo vai trò mà
 * không cần đoán/hardcode. `roles` có thể rỗng (user chưa được gán vai trò nào).
 *
 * `roles` là TÊN vai trò dạng chuỗi tự do (không còn giới hạn `userRoleSchema` 5 giá trị) — kể từ
 * ADM-07 (`role.ts`), `clinic_admin` tạo được vai trò tuỳ biến ngoài 5 vai trò hệ thống, tên vai
 * trò đó có thể xuất hiện ở đây.
 *
 * `permissions` (2026-09-04) là NGUỒN SỰ THẬT để web quyết định ẩn/hiện menu, nút, chế độ sửa —
 * KHÔNG dùng `roles` cho việc đó nữa. Trước đây web so khớp TÊN vai trò cứng (`BILLING_ROLES
 * .includes(role)`...), nên `clinic_admin` thu hồi quyền qua "Vai trò & Phân quyền" thì backend
 * chặn đúng nhưng giao diện vẫn mời người dùng bấm vào (bug thật chủ dự án phát hiện 2026-09-04:
 * lễ tân bị gỡ hết quyền thu ngân vẫn thấy menu "Thu ngân"), và vai trò tuỳ biến không bao giờ có
 * đúng menu tương ứng (giới hạn đã biết từ ADM-07 #057, nay gỡ bỏ hẳn). `roles` vẫn giữ cho
 * trường hợp thật sự cần biết DANH TÍNH vai trò (ví dụ "tôi có phải bác sĩ không"), không phải
 * cho phân quyền.
 */
export const currentUserSchema = z.object({
  id: z.string().uuid(),
  username: z.string(),
  fullName: z.string(),
  /** Tên hiển thị (ADM-01 mở rộng #082) — null cho tài khoản cũ chưa từng cập nhật. */
  displayName: z.string().nullable(),
  /** Kho Thuốc GĐ4 (docs/DECISIONS.md #170) — Khoa/Phòng của actor (`user_account.department_id`,
   * có sẵn từ #063). Web dùng để tự lọc dropdown kho theo Khoa khi scope `department` (ví dụ
   * `stock_count.create`) — `null` cho tài khoản chưa gán Khoa/Phòng. */
  departmentId: z.string().uuid().nullable(),
  roles: z.array(z.string()),
  /**
   * Quyền THẬT của actor, gộp qua mọi vai trò đang giữ: khoá `"<module>.<action>"` → `data_scope`
   * rộng nhất. Chỉ chứa quyền thật sự được cấp — quyền `none`/bị thu hồi KHÔNG có mặt (khớp đúng
   * cách `PermissionGuard` quyết định ở backend, xem `findAllPermissionsForUser`).
   */
  permissions: z.record(z.string(), dataScopeSchema),
  /**
   * Bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp (mở rộng ADM-01) — web đọc cờ này để chặn điều
   * hướng tới mọi trang khác ngoài `/change-password` cho tới khi đổi xong, xem
   * `changePasswordRequestSchema` dưới.
   */
  mustChangePassword: z.boolean(),
  /**
   * Chi nhánh tài khoản được làm việc + chi nhánh đang chọn của PHIÊN (docs/DECISIONS.md #231). Công ty 1 chi nhánh: `branches` có đúng 1
   * phần tử, `currentBranchId` luôn có giá trị — web ẩn mọi giao diện chi nhánh. Được gán nhiều chi nhánh mà chưa chọn: `currentBranchId = null`
   * → web hiện màn "Chọn chi nhánh làm việc".
   */
  branches: z.array(branchLiteSchema),
  currentBranchId: z.string().uuid().nullable(),
  /**
   * Công ty có từ 2 chi nhánh hoạt động trở lên không (Đợt 2 chi nhánh, #233) — KHÁC `branches.length` (số chi nhánh TÀI KHOẢN được gán). Nhân viên chỉ thuộc một chi
   * nhánh nhưng công ty có nhiều chi nhánh vẫn cần thấy nhãn chi nhánh trên chứng từ liên chi nhánh (vd. tab "Phiếu đến" của điều chuyển kho). Công ty 1 chi nhánh: `false`.
   */
  multiBranchCompany: z.boolean(),
});

export type CurrentUser = z.infer<typeof currentUserSchema>;

export const loginResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int().positive(),
  user: currentUserSchema,
});

export type LoginResponse = z.infer<typeof loginResponseSchema>;

/** Response của `GET /auth/me` — cùng hình dạng `currentUserSchema` (xem trên). */
export const meResponseSchema = currentUserSchema;

export type MeResponse = z.infer<typeof meResponseSchema>;

/** Response của `POST /auth/refresh` — không kèm `user`, xem docs/DECISIONS.md #022. */
export const refreshResponseSchema = z.object({
  accessToken: z.string(),
  expiresIn: z.number().int().positive(),
});

export type RefreshResponse = z.infer<typeof refreshResponseSchema>;

/** Response của `POST /auth/logout`. */
export const logoutResponseSchema = z.object({
  success: z.boolean(),
});

export type LogoutResponse = z.infer<typeof logoutResponseSchema>;

/**
 * Tự đổi mật khẩu (mở rộng ADM-01) — dùng cho cả luồng bắt buộc lần đầu (`mustChangePassword`)
 * lẫn đổi mật khẩu tự nguyện thông thường sau này. `currentPassword` bắt buộc xác thực lại
 * (cùng cách break-glass #014 làm — không tin phiên đã đăng nhập là đủ cho thao tác nhạy cảm).
 */
export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8),
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const changePasswordResponseSchema = z.object({
  success: z.boolean(),
  /**
   * Phiên MỚI cho thiết bị vừa đổi mật khẩu (#305): mọi phiên cũ đã bị thu hồi nên access token cũ (còn claim `mcp`) không dùng tiếp được; refresh token mới đặt qua cookie.
   * Vắng mặt ở phản hồi cũ (tương thích ngược).
   */
  accessToken: z.string().optional(),
  expiresIn: z.number().int().positive().optional(),
});
export type ChangePasswordResponse = z.infer<typeof changePasswordResponseSchema>;

/**
 * Payload JWT dùng chung cho việc verify ở cả access và refresh token — `typ` phân biệt hai
 * loại vì hệ thống dùng chung một JWT_SECRET (xem docs/DECISIONS.md #019). Refresh token không
 * cần mang sessionId: `user_session` được tra theo hash của chính token (SHA-256), không phải
 * theo claim — tránh vấn đề "cần biết id trước khi id được DB sinh ra" lúc issue token.
 * `jti` (random, chỉ có ở refresh token) đảm bảo mỗi refresh token là một chuỗi duy nhất kể cả
 * khi issue hai token cùng user trong cùng một giây (JWT `iat` chỉ có độ chính xác giây) — nếu
 * không có `jti`, hai token trùng hệt nhau sẽ đụng UNIQUE trên `user_session.refresh_token_hash`.
 */
export const jwtPayloadSchema = z.object({
  sub: z.string().uuid(),
  tenantId: z.string().uuid(),
  typ: z.enum(['access', 'refresh']),
  jti: z.string().uuid().optional(),
  /** Chi nhánh đang làm việc (chỉ access token, #231) — vắng = phiên chưa chọn chi nhánh. */
  bid: z.string().uuid().optional(),
  /**
   * "Phải đổi mật khẩu" (chỉ access token, #305): tài khoản còn `mustChangePassword` thì token mang claim này và `JwtAuthGuard` chặn MỌI route trừ
   * `GET /auth/me` + `POST /auth/change-password` (403 `PASSWORD_CHANGE_REQUIRED`) — không chỉ chuyển hướng ở giao diện.
   */
  mcp: z.boolean().optional(),
});

export type JwtPayload = z.infer<typeof jwtPayloadSchema>;
