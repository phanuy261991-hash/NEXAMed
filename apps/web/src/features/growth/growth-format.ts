/**
 * Định dạng cho biểu đồ tăng trưởng WHO (gói Nhi N2, docs/DECISIONS.md #333) — số thập phân dấu phẩy, dấu trừ thật (−) như bảng WHO, tuổi theo tháng/ngày. Hàm thuần.
 */
const MINUS = '−';

export function formatDecimal(value: number, digits: number): string {
  const text = Math.abs(value).toFixed(digits).replace('.', ',');
  return value < 0 && Number(Math.abs(value).toFixed(digits)) !== 0 ? `${MINUS}${text}` : text;
}

/** "−0,3 SD", "+0,1 SD", "0,0 SD". */
export function formatZ(z: number): string {
  const rounded = Math.round(z * 10) / 10;
  if (rounded === 0) return '0,0 SD';
  return `${rounded > 0 ? '+' : MINUS}${formatDecimal(Math.abs(rounded), 1)} SD`;
}

/** Số Z không đơn vị cho ô bảng: "−0,3", "+0,1", "0,0". */
export function formatZShort(z: number): string {
  const rounded = Math.round(z * 10) / 10;
  if (rounded === 0) return '0,0';
  return `${rounded > 0 ? '+' : MINUS}${formatDecimal(Math.abs(rounded), 1)}`;
}

/** "P38", "<P1", ">P99". */
export function formatPercentile(percentile: number): string {
  if (percentile < 1) return '<P1';
  if (percentile > 99) return '>P99';
  return `P${Math.round(percentile)}`;
}

function parseDay(value: string): { year: number; month: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) } : null;
}

/** Cộng `days` ngày vào ngày `YYYY-MM-DD` (có thể âm). */
export function addDaysToDate(value: string, days: number): string {
  const p = parseDay(value);
  if (!p) return value;
  const d = new Date(Date.UTC(p.year, p.month - 1, p.day + days));
  return d.toISOString().slice(0, 10);
}

/** Số tháng tròn và số ngày lẻ từ `from` đến `to` (cùng cách tính tuổi ở hồ sơ). Null nếu `to` trước `from` hoặc ngày sai. */
export function monthsAndDaysBetween(from: string, to: string): { months: number; days: number } | null {
  const a = parseDay(from);
  const b = parseDay(to);
  if (!a || !b) return null;
  let months = (b.year - a.year) * 12 + (b.month - a.month);
  if (b.day < a.day) months -= 1;
  if (months < 0) return null;
  const anchorIndex = a.year * 12 + (a.month - 1) + months;
  const anchorYear = Math.floor(anchorIndex / 12);
  const anchorMonth = anchorIndex % 12;
  const lastDay = new Date(Date.UTC(anchorYear, anchorMonth + 1, 0)).getUTCDate();
  const anchor = Date.UTC(anchorYear, anchorMonth, Math.min(a.day, lastDay));
  const days = Math.round((Date.UTC(b.year, b.month - 1, b.day) - anchor) / 86_400_000);
  return { months, days };
}

/**
 * Tuổi tại ngày `on` tính từ ngày `from` (ngày sinh, hoặc ngày dự sinh khi tuổi hiệu chỉnh): dưới 36 tháng "N ngày" / "N tháng" / "N tháng M ngày", từ 36 tháng "N tuổi" / "N tuổi M tháng". Sinh đúng ngày: "Sơ sinh".
 */
export function formatAgeBetween(from: string, on: string): string {
  const age = monthsAndDaysBetween(from, on);
  if (!age) return '';
  const { months, days } = age;
  if (months === 0) return days === 0 ? 'Sơ sinh' : `${days} ngày`;
  if (months < 36) return days === 0 ? `${months} tháng` : `${months} tháng ${days} ngày`;
  const years = Math.floor(months / 12);
  const restMonths = months % 12;
  return restMonths === 0 ? `${years} tuổi` : `${years} tuổi ${restMonths} tháng`;
}

/** "08/12/2026" từ "2026-12-08". */
export function formatDayMonthYear(value: string): string {
  const p = parseDay(value);
  return p ? `${String(p.day).padStart(2, '0')}/${String(p.month).padStart(2, '0')}/${p.year}` : value;
}
