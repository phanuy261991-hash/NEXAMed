/**
 * Chính sách mật khẩu khi NGƯỜI DÙNG TỰ ĐỔI (docs/DECISIONS.md #305, mockup "Mật khẩu tạm NEXAMed"). Mật khẩu tạm do hệ thống sinh luôn đạt chính sách này
 * (`generateTempPassword`). Web có BẢN SAO thuần client để hiện danh sách điều kiện lúc gõ (`apps/web/src/features/auth/password-policy-preview.ts`, có test giữ hai bản khớp nhau)
 * — sửa luật ở đây thì PHẢI sửa bản kia.
 */
export const PASSWORD_MIN_LENGTH = 8;

/** Một số mật khẩu quá phổ biến đã qua điều kiện chữ + số. Danh sách ngắn, đủ chặn các trường hợp hay gặp (so sánh không phân biệt hoa thường). */
export const COMMON_PASSWORDS: readonly string[] = [
  'password1',
  'password12',
  'password123',
  'abc12345',
  'abcd1234',
  'qwerty123',
  'qwerty12',
  'qwert12345',
  'admin123',
  'admin1234',
  'admin12345',
  'welcome1',
  'welcome123',
  'letmein123',
  'iloveyou1',
  'iloveyou123',
  'abc123456',
  'a1234567',
  'a12345678',
  '12345678a',
  '123456789a',
  '1q2w3e4r',
  '1qaz2wsx',
  'q1w2e3r4',
  'matkhau1',
  'matkhau123',
  'nexamed1',
  'nexamed123',
  'phongkham1',
  'phongkham123',
];

export type PasswordRequirementId = 'length' | 'mix' | 'notUsername' | 'notCommon';

export interface PasswordRequirement {
  id: PasswordRequirementId;
  label: string;
  ok: boolean;
}

/** Tên đăng nhập quá ngắn (< 3 ký tự) không dùng để loại mật khẩu — tránh chặn nhầm. */
const MIN_USERNAME_LENGTH_FOR_CHECK = 3;

/** Danh sách điều kiện kèm trạng thái đạt/chưa đạt của mật khẩu (thứ tự cố định — web hiện đúng thứ tự này). */
export function checkPasswordRequirements(password: string, username: string): PasswordRequirement[] {
  const lower = password.toLowerCase();
  const user = username.trim().toLowerCase();
  const containsUsername = user.length >= MIN_USERNAME_LENGTH_FOR_CHECK && lower.includes(user);
  return [
    { id: 'length', label: `Từ ${PASSWORD_MIN_LENGTH} ký tự trở lên`, ok: password.length >= PASSWORD_MIN_LENGTH },
    { id: 'mix', label: 'Có cả chữ và số', ok: /\p{L}/u.test(password) && /\d/.test(password) },
    { id: 'notUsername', label: user.length >= MIN_USERNAME_LENGTH_FOR_CHECK ? `Không chứa tên đăng nhập (${username.trim()})` : 'Không chứa tên đăng nhập', ok: !containsUsername },
    { id: 'notCommon', label: 'Không phải mật khẩu quá phổ biến', ok: !COMMON_PASSWORDS.includes(lower) },
  ];
}

/** Thông báo lỗi tiếng Việt cho điều kiện đầu tiên chưa đạt; `null` = mật khẩu hợp lệ. */
export function validateNewPassword(password: string, username: string): string | null {
  const failed = checkPasswordRequirements(password, username).find((r) => !r.ok);
  if (!failed) return null;
  switch (failed.id) {
    case 'length':
      return `Mật khẩu mới cần từ ${PASSWORD_MIN_LENGTH} ký tự trở lên.`;
    case 'mix':
      return 'Mật khẩu mới cần có cả chữ và số.';
    case 'notUsername':
      return 'Mật khẩu mới không được chứa tên đăng nhập.';
    case 'notCommon':
      return 'Mật khẩu mới quá phổ biến, hãy chọn mật khẩu khác.';
  }
}
