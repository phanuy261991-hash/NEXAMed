/** Hàm phụ thuần dùng chung cho các bản in bệnh án (HTML → PDF) trong thư mục này. Không xuất ra ngoài `packages/core`. */

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
}

/** Giờ Việt Nam là UTC+7 cố định (không có giờ mùa hè). Mọi mốc thời gian in ra giấy phải theo giờ này — `timestamptz` lưu UTC, chỉ đổi ở tầng hiển thị. */
const VN_OFFSET_MS = 7 * 60 * 60_000;

export interface VnDateParts {
  day: string;
  month: string;
  year: string;
  hour: string;
  minute: string;
}

export function vnDateParts(iso: string): VnDateParts {
  const d = new Date(new Date(iso).getTime() + VN_OFFSET_MS);
  const two = (n: number): string => String(n).padStart(2, '0');
  return { day: two(d.getUTCDate()), month: two(d.getUTCMonth() + 1), year: String(d.getUTCFullYear()), hour: two(d.getUTCHours()), minute: two(d.getUTCMinutes()) };
}

export function formatDate(iso: string): string {
  const p = vnDateParts(iso);
  return `${p.day}/${p.month}/${p.year}`;
}

export function formatDateTime(iso: string): string {
  const p = vnDateParts(iso);
  return `${p.day}/${p.month}/${p.year} ${p.hour}:${p.minute}`;
}

/** Tuổi tại thời điểm khám theo ngày Việt Nam: số tháng tròn, và số ngày khi chưa tròn tháng. `dob` là `YYYY-MM-DD`. */
export function ageAt(dob: string, atIso: string): { years: number; months: number; days: number } {
  const born = new Date(dob);
  const p = vnDateParts(atIso);
  const at = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day));
  let months = (Number(p.year) - born.getUTCFullYear()) * 12 + (Number(p.month) - 1 - born.getUTCMonth());
  if (Number(p.day) < born.getUTCDate()) months -= 1;
  months = Math.max(0, months);
  return { years: Math.floor(months / 12), months, days: Math.max(0, Math.round((at - born.getTime()) / 86_400_000)) };
}
