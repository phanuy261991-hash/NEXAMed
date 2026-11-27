import type { LoginHistoryResult } from '@nexamed/shared';

/** Phần thuần của màn "Lịch sử đăng nhập" (docs/DECISIONS.md #306 bổ sung): nhãn, màu, cách hiện địa chỉ máy. Có test, không phụ thuộc React. */

export const LOGIN_RESULT_LABELS: Record<LoginHistoryResult, string> = {
  SUCCESS: 'Thành công',
  FAILED: 'Sai mật khẩu',
  LOCKED: 'Tài khoản bị khoá',
  UNLOCKED_TRUSTED_DEVICE: 'Mở khoá nhờ máy quen',
};

export type LoginResultTone = 'ok' | 'bad' | 'warn';

export const LOGIN_RESULT_TONE: Record<LoginHistoryResult, LoginResultTone> = {
  SUCCESS: 'ok',
  FAILED: 'bad',
  LOCKED: 'warn',
  UNLOCKED_TRUSTED_DEVICE: 'warn',
};

/** Màu viền trái của dòng và màu chữ kết quả theo tín hiệu (xanh = thành công, đỏ = sai mật khẩu, vàng = khoá/mở khoá). */
export const LOGIN_TONE_CLASSES: Record<LoginResultTone, { border: string; text: string }> = {
  ok: { border: 'border-l-emerald-500', text: 'text-emerald-700' },
  bad: { border: 'border-l-rose-600', text: 'text-rose-700' },
  warn: { border: 'border-l-amber-500', text: 'text-amber-700' },
};

export const UNKNOWN_IP_LABEL = 'Không xác định';

/** Địa chỉ máy để hiện: IP thật, hoặc "Không xác định" khi hệ thống không đọc được IP thật (cổng Docker che IP). */
export function describeIp(ip: string | null): { text: string; known: boolean } {
  return ip ? { text: ip, known: true } : { text: UNKNOWN_IP_LABEL, known: false };
}
