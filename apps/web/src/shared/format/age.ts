/**
 * Tuổi hiển thị (gói Nhi N1-6, docs/DECISIONS.md #330, MỌI công ty — chỉ là định dạng): dưới 1 tháng "N ngày"; 1 đến dưới 12 tháng "X tháng Y ngày"
 * (ngày lẻ 0 thì bỏ); 12 đến dưới 36 tháng "N tháng"; từ 36 tháng "N tuổi".
 *
 * Trùng logic `formatPatientAge` ở `packages/shared/src/patient.ts` — web không import GIÁ TRỊ từ `@nexamed/shared` (build CommonJS làm Rollup không dò được export),
 * nên khai lại; hai bản dùng chung bảng ca ở spec. `dob` là `YYYY-MM-DD` (hoặc ISO), `now` chỉ để test tái lập được.
 */
function calendarParts(value: Date | string): { year: number; month: number; date: number } | null {
  if (typeof value === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (match) return { year: Number(match[1]), month: Number(match[2]) - 1, date: Number(match[3]) };
  }
  const d = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(d.getTime())) return null;
  return { year: d.getFullYear(), month: d.getMonth(), date: d.getDate() };
}

export function formatAgeLabel(dob: string, now: Date = new Date()): string {
  const birth = calendarParts(dob);
  const today = calendarParts(now);
  if (!birth || !today) return '';

  let months = (today.year - birth.year) * 12 + (today.month - birth.month);
  if (today.date < birth.date) months -= 1;
  if (months < 0) return '';
  if (months >= 36) return `${Math.floor(months / 12)} tuổi`;
  if (months >= 12) return `${months} tháng`;

  // Mốc "tròn tháng": cùng ngày của tháng thứ `months` sau ngày sinh, kẹp về cuối tháng nếu tháng đó ngắn hơn (31/1 + 1 tháng = 28/2).
  const anchorIndex = birth.year * 12 + birth.month + months;
  const anchorYear = Math.floor(anchorIndex / 12);
  const anchorMonth = anchorIndex % 12;
  const lastDay = new Date(Date.UTC(anchorYear, anchorMonth + 1, 0)).getUTCDate();
  const anchor = Date.UTC(anchorYear, anchorMonth, Math.min(birth.date, lastDay));
  const days = Math.round((Date.UTC(today.year, today.month, today.date) - anchor) / 86_400_000);
  if (months === 0) return `${days} ngày`;
  return days === 0 ? `${months} tháng` : `${months} tháng ${days} ngày`;
}

/** Số tháng tuổi tròn (theo ngày lịch) — dùng cho mốc "trẻ dưới 2 tháng" của gợi ý ưu tiên ở Tiếp nhận (#339); null nếu ngày sinh sai/ở tương lai. */
export function ageInMonths(dob: string, now: Date = new Date()): number | null {
  const birth = calendarParts(dob);
  const today = calendarParts(now);
  if (!birth || !today) return null;
  let months = (today.year - birth.year) * 12 + (today.month - birth.month);
  if (today.date < birth.date) months -= 1;
  return months < 0 ? null : months;
}

/** Tuổi tròn năm — dùng cho mốc "dưới 6 tuổi" của ô Vòng đầu. Cùng cách tính `calculateAgeYears` ở `features/patient/patient-form.utils.ts`. */
export function ageInYears(dob: string, now: Date = new Date()): number | null {
  const birth = calendarParts(dob);
  const today = calendarParts(now);
  if (!birth || !today) return null;
  let age = today.year - birth.year;
  if (today.month < birth.month || (today.month === birth.month && today.date < birth.date)) age -= 1;
  return age;
}
