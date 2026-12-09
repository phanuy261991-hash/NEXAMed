/**
 * Tuổi cho đồ thị tăng trưởng (gói Nhi N2, docs/DECISIONS.md #332). Mọi hàm nhận NGÀY LỊCH `YYYY-MM-DD`
 * (ngày sinh, ngày đo) — không dùng đồng hồ máy chủ, quy đổi ngày giờ về ngày lịch Việt Nam do nơi gọi làm.
 */

/** Số ngày trung bình một tháng, dùng đổi ngày ↔ tháng cho bảng 5–19 tuổi (tính theo tháng). */
export const GROWTH_DAYS_PER_MONTH = 30.4375;

/** Trẻ sinh dưới số tuần này được hiệu chỉnh tuổi. */
export const PRETERM_BELOW_WEEKS = 37;
/** Tuổi hiệu chỉnh chỉ áp đến mốc này (24 tháng tuổi thực). */
export const CORRECTION_MAX_AGE_DAYS = 24 * GROWTH_DAYS_PER_MONTH;
/** Tuổi thai đủ tháng làm gốc để trừ. */
const FULL_TERM_WEEKS = 40;

function parseDay(value: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return Number.NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** Số ngày từ `from` đến `to` (âm nếu `to` trước `from`); NaN nếu chuỗi sai dạng. */
export function daysBetweenDates(from: string, to: string): number {
  return Math.round((parseDay(to) - parseDay(from)) / 86_400_000);
}

export interface GrowthAge {
  /** Tuổi thực, tính bằng ngày. */
  chronologicalDays: number;
  /** Tuổi dùng để tra bảng (đã hiệu chỉnh nếu áp dụng); null khi chưa tới ngày dự sinh (hiệu chỉnh âm) hoặc ngày đo trước ngày sinh. */
  effectiveDays: number | null;
  /** Có áp tuổi hiệu chỉnh không. */
  corrected: boolean;
  /** Số ngày đã trừ (0 khi không hiệu chỉnh). */
  correctionDays: number;
}

/**
 * Tuổi hiệu chỉnh trẻ sinh non: sinh dưới 37 tuần thì trừ `(40 − tuổi thai) × 7` ngày khỏi tuổi thực, áp đến 24 tháng tuổi
 * thực. Mốc có tuổi hiệu chỉnh âm không vẽ, không tính (`effectiveDays = null`). `useCorrection = false` để xem tuổi thực.
 */
export function computeGrowthAge(dob: string, measuredOn: string, gestationalAgeWeeks?: number | null, useCorrection = true): GrowthAge {
  const chronologicalDays = daysBetweenDates(dob, measuredOn);
  if (!Number.isFinite(chronologicalDays) || chronologicalDays < 0) {
    return { chronologicalDays, effectiveDays: null, corrected: false, correctionDays: 0 };
  }
  const preterm = gestationalAgeWeeks != null && gestationalAgeWeeks < PRETERM_BELOW_WEEKS;
  if (!useCorrection || !preterm || chronologicalDays > CORRECTION_MAX_AGE_DAYS) {
    return { chronologicalDays, effectiveDays: chronologicalDays, corrected: false, correctionDays: 0 };
  }
  const correctionDays = (FULL_TERM_WEEKS - gestationalAgeWeeks) * 7;
  const effective = chronologicalDays - correctionDays;
  return { chronologicalDays, effectiveDays: effective >= 0 ? effective : null, corrected: true, correctionDays };
}

/** Bé có đủ điều kiện hiệu chỉnh (sinh non, còn trong 24 tháng) tại ngày đo — để giao diện hiện nút chuyển tuổi hiệu chỉnh/tuổi thực. */
export function isCorrectionApplicable(dob: string, measuredOn: string, gestationalAgeWeeks?: number | null): boolean {
  return computeGrowthAge(dob, measuredOn, gestationalAgeWeeks, true).corrected;
}
