/**
 * Bản sao THUẦN CLIENT của `checkPasswordRequirements` (`packages/shared/src/password-policy.ts`) — CHỈ để hiện danh sách điều kiện lúc gõ ở `ChangePasswordPage.tsx`, không phải
 * nguồn sự thật (máy chủ luôn kiểm lại khi đổi mật khẩu, docs/DECISIONS.md #305).
 *
 * Khai lại tại đây thay vì import từ `@nexamed/shared` — bản dist của shared là CommonJS nên web chỉ import KIỂU từ đó (xem `business-code-preview.ts`). Có test
 * `password-policy-preview.spec.ts` giữ hai bản khớp nhau; sửa luật ở bản gốc thì PHẢI sửa lại y hệt ở đây.
 */
export const PASSWORD_MIN_LENGTH_PREVIEW = 8;

export const COMMON_PASSWORDS_PREVIEW: readonly string[] = [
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

export type PasswordRequirementIdPreview = 'length' | 'mix' | 'notUsername' | 'notCommon';

export interface PasswordRequirementPreview {
  id: PasswordRequirementIdPreview;
  label: string;
  ok: boolean;
}

const MIN_USERNAME_LENGTH_FOR_CHECK = 3;

export function checkPasswordRequirementsPreview(password: string, username: string): PasswordRequirementPreview[] {
  const lower = password.toLowerCase();
  const user = username.trim().toLowerCase();
  const containsUsername = user.length >= MIN_USERNAME_LENGTH_FOR_CHECK && lower.includes(user);
  return [
    { id: 'length', label: `Từ ${PASSWORD_MIN_LENGTH_PREVIEW} ký tự trở lên`, ok: password.length >= PASSWORD_MIN_LENGTH_PREVIEW },
    { id: 'mix', label: 'Có cả chữ và số', ok: /\p{L}/u.test(password) && /\d/.test(password) },
    { id: 'notUsername', label: user.length >= MIN_USERNAME_LENGTH_FOR_CHECK ? `Không chứa tên đăng nhập (${username.trim()})` : 'Không chứa tên đăng nhập', ok: !containsUsername },
    { id: 'notCommon', label: 'Không phải mật khẩu quá phổ biến', ok: !COMMON_PASSWORDS_PREVIEW.includes(lower) },
  ];
}
