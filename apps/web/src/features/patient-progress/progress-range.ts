/**
 * Khoảng thời gian của hộp "Diễn biến" ở màn khám (docs/DECISIONS.md #317): mặc định 12 tháng gần nhất, đổi được 3 tháng / 12 tháng / Tất cả. Chỉ LỌC điểm hiển thị trên biểu đồ và bảng,
 * không đổi danh sách chỉ số hay số lần đo ở cột trái. Ngày là chuỗi `YYYY-MM-DD` theo giờ Việt Nam (đã quy đổi ở nơi gọi).
 */
export type ProgressRange = '3m' | '12m' | 'all';

export const PROGRESS_RANGE_ITEMS: ReadonlyArray<{ id: ProgressRange; label: string }> = [
  { id: '3m', label: '3 tháng' },
  { id: '12m', label: '12 tháng' },
  { id: 'all', label: 'Tất cả' },
];

export const PROGRESS_RANGE_LABEL: Record<ProgressRange, string> = {
  '3m': '3 tháng gần nhất',
  '12m': '12 tháng gần nhất',
  all: 'Toàn bộ lịch sử',
};

const MONTHS: Record<Exclude<ProgressRange, 'all'>, number> = { '3m': 3, '12m': 12 };

/** Ngày bắt đầu của khoảng (gồm cả ngày đó) = hôm nay lùi N THÁNG (ngày cuối tháng ngắn hơn thì lấy ngày cuối tháng); `null` = không giới hạn. */
export function progressRangeStart(range: ProgressRange, today: string): string | null {
  if (range === 'all') return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(today);
  if (!m) return null;
  const totalMonths = Number(m[1]) * 12 + (Number(m[2]) - 1) - MONTHS[range];
  const year = Math.floor(totalMonths / 12);
  const month = totalMonths - year * 12; // 0..11
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const day = Math.min(Number(m[3]), daysInMonth);
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function inProgressRange(date: string, range: ProgressRange, today: string): boolean {
  const start = progressRangeStart(range, today);
  return start === null || date >= start;
}
