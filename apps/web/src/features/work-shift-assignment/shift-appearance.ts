import type { CSSProperties } from 'react';

/**
 * Diện mạo thẻ ca theo mockup đã duyệt (01/12/2026): nền nhạt = màu ca pha 12% với trắng, chữ = màu ca pha 72% với đen, viền 40%, chữ phụ 60%.
 * Màu ca là hex cố định trong danh mục ca (8 màu) nên dùng `color-mix` thay cho bảng Tailwind riêng từng màu.
 */
export function shiftTintStyle(hex: string): CSSProperties {
  return { background: `color-mix(in srgb, ${hex} 12%, #fff)`, color: `color-mix(in srgb, ${hex} 72%, #000)` };
}

/** Nút/thẻ ca đã đăng ký: nền + chữ như `shiftTintStyle`, thêm viền nhạt cùng màu. */
export function shiftPillStyle(hex: string): CSSProperties {
  return { ...shiftTintStyle(hex), borderColor: `color-mix(in srgb, ${hex} 40%, #fff)` };
}

/** Màu chữ phụ (giờ ca) trên thẻ đã đăng ký. */
export function shiftSubTextColor(hex: string): string {
  return `color-mix(in srgb, ${hex} 60%, #fff)`;
}

/** Vòng avatar chồng trong chế độ "Theo ca": nền 14% màu ca. */
export function shiftAvatarStyle(hex: string): CSSProperties {
  return { background: `color-mix(in srgb, ${hex} 14%, #fff)`, color: `color-mix(in srgb, ${hex} 72%, #000)` };
}

/** "Ca sáng" → "Sáng" (tên ngắn trên chip); tên không bắt đầu bằng "Ca" giữ nguyên. */
export function shiftShortName(name: string): string {
  const trimmed = name.trim().replace(/^ca\s+/i, '');
  if (!trimmed) return name;
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/** Chữ cái đầu của hai từ cuối trong tên ("BS. Nguyễn Thanh Phong" → "TP"); bỏ từ viết tắt có dấu chấm ("BS."). */
export function personInitials(fullName: string): string {
  const words = fullName
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w) && !w.endsWith('.'));
  const picked = words.length > 0 ? words.slice(-2) : fullName.split(/\s+/).slice(-2);
  return picked
    .map((w) => w.charAt(0))
    .join('')
    .toUpperCase();
}

/** Số giờ giữa hai mốc "HH:mm" (làm tròn 1 chữ số thập phân). */
export function hoursBetween(start: string, end: string): number {
  const [sh, sm] = start.split(':').map(Number);
  const [eh, em] = end.split(':').map(Number);
  const minutes = (eh ?? 0) * 60 + (em ?? 0) - ((sh ?? 0) * 60 + (sm ?? 0));
  return Math.round((minutes / 60) * 10) / 10;
}

/** 4 → "4", 4.5 → "4.5". */
export function formatHours(hours: number): string {
  return Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
}
