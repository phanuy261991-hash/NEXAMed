import { addDaysToDateString, diffDateStrings } from '../encounter/follow-up-date';

/**
 * Đơn thuốc "N" chia đợt (Thông tư 26/2025/TT-BYT; docs/product/prescription-tt26-plan.md mục 6): tối đa 3 đợt, mỗi đợt tối đa 10 ngày, các đợt nối tiếp nhau.
 * Hàm THUẦN theo ngày lịch `YYYY-MM-DD` (nơi gọi đã đổi sang giờ Việt Nam). Đợt luôn TÍNH từ ngày bắt đầu và số ngày của từng thuốc, không lưu riêng.
 */
export const NARCOTIC_COURSE_MAX_DAYS = 10;
export const NARCOTIC_COURSE_MAX_COUNT = 3;
/** Đơn có giá trị lĩnh thuốc tối đa 5 ngày kể từ ngày kê, nên đợt 1 không bắt đầu muộn hơn. */
export const NARCOTIC_START_MAX_DAYS_AHEAD = 5;
/** Đợt 2, 3 lĩnh trong 1 đến 3 ngày trước khi đợt đó bắt đầu. */
const PICKUP_EARLIEST_DAYS_BEFORE = 3;
const PICKUP_LATEST_DAYS_BEFORE = 1;

export interface NarcoticCourseLine {
  itemId: string;
  quantity: number;
  durationDays: number;
}

export interface NarcoticCourse {
  no: number;
  from: string;
  to: string;
  days: number;
  /** Ngày được lĩnh thuốc. Đợt 1 lĩnh ngay ngày bắt đầu. */
  pickupFrom: string;
  pickupTo: string;
  /** Thuốc đã hết trước đợt này thì không có dòng. */
  lines: { itemId: string; quantity: number }[];
}

/** Mã chẩn đoán ung thư (C00 đến C97): chỉ người bệnh ung thư mới được kê đơn "N" dài ngày. */
export function isCancerIcd10(code: string): boolean {
  const match = /^C(\d{2})/.exec(code.trim().toUpperCase());
  return match !== null && Number(match[1]) <= 97;
}

/** Số lượng phải phát tính đến hết ngày thứ `day`: làm tròn LÊN theo luỹ kế để người bệnh không thiếu thuốc giữa đợt, tổng các đợt đúng bằng số lượng trên đơn. */
function quantityThrough(line: NarcoticCourseLine, day: number): number {
  return Math.ceil((line.quantity * Math.min(day, line.durationDays)) / line.durationDays);
}

/** Danh sách đợt của đơn; rỗng khi không có dòng nào có số ngày, ngày bắt đầu sai, hoặc đơn dài quá 3 đợt (bước kiểm đơn đã chặn số ngày này). */
export function planNarcoticCourses(startDate: string, lines: readonly NarcoticCourseLine[]): NarcoticCourse[] {
  const valid = lines.filter((l) => Number.isInteger(l.durationDays) && l.durationDays > 0);
  const totalDays = Math.max(0, ...valid.map((l) => l.durationDays));
  if (totalDays > NARCOTIC_COURSE_MAX_DAYS * NARCOTIC_COURSE_MAX_COUNT || addDaysToDateString(startDate, 0) === null) return [];

  const at = (offset: number): string => addDaysToDateString(startDate, offset)!;
  const courses: NarcoticCourse[] = [];
  for (let before = 0; before < totalDays; before += NARCOTIC_COURSE_MAX_DAYS) {
    const through = Math.min(before + NARCOTIC_COURSE_MAX_DAYS, totalDays);
    const first = before === 0;
    courses.push({
      no: courses.length + 1,
      from: at(before),
      to: at(through - 1),
      days: through - before,
      pickupFrom: first ? startDate : at(before - PICKUP_EARLIEST_DAYS_BEFORE),
      pickupTo: first ? startDate : at(before - PICKUP_LATEST_DAYS_BEFORE),
      lines: valid.map((l) => ({ itemId: l.itemId, quantity: quantityThrough(l, through) - quantityThrough(l, before) })).filter((l) => l.quantity > 0),
    });
  }
  return courses;
}

/** Số ngày dùng của một thuốc trong đợt `no` (thuốc đã hết trước đợt đó thì 0). */
export function narcoticCourseDays(durationDays: number, no: number): number {
  return Math.min(NARCOTIC_COURSE_MAX_DAYS, Math.max(0, durationDays - (no - 1) * NARCOTIC_COURSE_MAX_DAYS));
}

/** Ngày bắt đầu áp dụng khi ký vào `today`: ngày bác sĩ đã đặt, hoặc hôm nay nếu chưa đặt hay đã qua. */
export function resolveNarcoticStartDate(chosen: string | null, today: string): string {
  return chosen !== null && chosen > today ? chosen : today;
}

export type NarcoticPickupTiming = 'ON_TIME' | 'EARLY' | 'LATE';

/** Phát thuốc vào `date` có đúng ngày được lĩnh không. Đợt 1 không bị giới hạn ở đây: Thông tư chỉ đặt khoảng 1 đến 3 ngày cho đợt sau. */
export function narcoticPickupTiming(course: Pick<NarcoticCourse, 'no' | 'pickupFrom' | 'pickupTo'>, date: string): NarcoticPickupTiming {
  if (course.no === 1) return 'ON_TIME';
  if ((diffDateStrings(date, course.pickupFrom) ?? 0) > 0) return 'EARLY';
  return (diffDateStrings(course.pickupTo, date) ?? 0) > 0 ? 'LATE' : 'ON_TIME';
}
