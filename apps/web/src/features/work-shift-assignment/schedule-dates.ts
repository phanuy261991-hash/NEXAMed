/**
 * Hàm ngày dùng chung cho "Lịch làm việc của tôi" và "Lịch làm việc nhân viên" (trích ra vì lặp lần hai). Ngày là chuỗi `YYYY-MM-DD` theo giờ Việt Nam,
 * tính bằng UTC thuần (không phụ thuộc múi giờ máy). Tuần bắt đầu Thứ Hai.
 */

export const WEEKDAY_SHORT = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'] as const;
const WEEKDAY_LONG = ['Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy', 'Chủ nhật'] as const;

export function toDateOnlyUtc(dateStr: string): Date {
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export function fromDateOnlyUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(dateStr: string, days: number): string {
  const d = toDateOnlyUtc(dateStr);
  d.setUTCDate(d.getUTCDate() + days);
  return fromDateOnlyUtc(d);
}

/** "Hôm nay" theo giờ Việt Nam. */
export function getTodayDateString(now: Date = new Date()): string {
  return fromDateOnlyUtc(new Date(now.getTime() + 7 * 60 * 60_000));
}

/** Thứ tự trong tuần: 0 = Thứ Hai … 6 = Chủ nhật. */
export function weekdayIndex(dateStr: string): number {
  const utcDay = toDateOnlyUtc(dateStr).getUTCDay();
  return utcDay === 0 ? 6 : utcDay - 1;
}

export function getWeekStart(dateStr: string): string {
  return addDays(dateStr, -weekdayIndex(dateStr));
}

export function weekDays(weekStart: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

/** Tháng đại diện của một tuần (theo Thứ Năm — tuần nằm chủ yếu ở tháng nào). */
export function monthOfWeek(days: readonly string[]): string {
  return (days[3] ?? days[0] ?? '').slice(0, 7);
}

export function formatDDMM(dateStr: string): string {
  const [, m, d] = dateStr.split('-');
  return `${d}/${m}`;
}

/** "30/11 – 06/12" */
export function formatWeekRange(days: readonly string[]): string {
  return `${formatDDMM(days[0]!)} – ${formatDDMM(days[6]!)}`;
}

/** "Thứ Tư, 02/12/2026" */
export function formatDayTitle(dateStr: string): string {
  const [y, m, d] = dateStr.split('-');
  return `${WEEKDAY_LONG[weekdayIndex(dateStr)]}, ${d}/${m}/${y}`;
}

/** `[đầu tháng, cuối tháng]` — khoảng ngày truy vấn cho chế độ Tháng. */
export function getMonthRange(monthStr: string): [string, string] {
  const [year, month] = monthStr.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year ?? 1970, month ?? 1, 0)).getUTCDate();
  return [`${monthStr}-01`, `${monthStr}-${String(daysInMonth).padStart(2, '0')}`];
}

/** Lưới tháng dạng lịch (bắt đầu Thứ Hai), gồm cả ngày đệm mờ của tháng trước/sau cho đủ hàng. */
export function getMonthGridDays(monthStr: string): { date: string; inMonth: boolean }[] {
  const firstOfMonth = `${monthStr}-01`;
  const leading = weekdayIndex(firstOfMonth);
  const gridStart = addDays(firstOfMonth, -leading);
  const [, last] = getMonthRange(monthStr);
  const daysInMonth = Number(last.slice(8, 10));
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;
  return Array.from({ length: totalCells }, (_, i) => {
    const date = addDays(gridStart, i);
    return { date, inMonth: date.slice(0, 7) === monthStr };
  });
}
