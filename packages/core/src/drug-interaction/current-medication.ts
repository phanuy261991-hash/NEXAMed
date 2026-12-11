/**
 * "Thuốc bệnh nhân đang dùng" (docs/DECISIONS.md #338) — hàm thuần tính xem một thuốc còn đang dùng hay không, dùng khi kiểm tương tác lúc kê đơn.
 * Mọi ngày là chuỗi `YYYY-MM-DD` theo giờ Việt Nam (quy đổi ở tầng gọi, xem `getVietnamDateString`) — không dùng `Date` của máy chủ để cắt mốc ngày.
 */

import { daysBetweenDates } from '../growth/growth-age';

/**
 * Số ngày CÒN LẠI của một đợt thuốc kê trong đơn đã ký. Đơn ký ngày D kê N ngày dùng hết ngày D+N-1 (ngày ký tính là ngày đầu), nên ngày D+N đã hết đợt:
 * ký 08/12 kê 7 ngày → 12/12 còn 3 ngày, 15/12 còn 0 (hết). Dòng "Khi cần" không có số ngày → `null` (không theo dõi được).
 */
export function remainingCourseDays(signedDate: string, durationDays: number | null, today: string): number | null {
  if (durationDays === null || durationDays <= 0) return null;
  return durationDays - daysBetweenDates(signedDate, today);
}

/** Thuốc ngoài phòng khám còn đang dùng: chưa bấm "Ngừng dùng" và (dùng lâu dài hoặc hôm nay chưa quá ngày kết thúc — tính hết ngày đó). */
export function isExternalMedicationActive(med: { untilDate: string | null; stopped: boolean }, today: string): boolean {
  if (med.stopped) return false;
  return med.untilDate === null || med.untilDate >= today;
}
