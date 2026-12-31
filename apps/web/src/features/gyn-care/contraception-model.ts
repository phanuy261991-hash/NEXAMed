import type { ContraceptiveGroup, ContraceptiveType, InjectionTiming } from '@nexamed/shared';
import { addMonths } from './screening-model';

/** Bản khai lại của `packages/shared/src/contraception.ts` (web chỉ import KIỂU); `obgyn-drift.spec.ts` giữ hai bản khớp. */

export const CONTRACEPTIVE_GROUPS = ['IUD', 'IMPLANT', 'INJECTION'] as const;
export const CONTRACEPTIVE_GROUP_LABELS: Record<ContraceptiveGroup, string> = { IUD: 'Vòng', IMPLANT: 'Que cấy', INJECTION: 'Thuốc tiêm' };

/** Biện pháp không có trong danh mục, chỉ để ghi lại đã dùng gì, không có hạn thay. */
export const OTHER_CONTRACEPTIVES = ['COMBINED_PILL', 'PROGESTIN_PILL', 'PILL', 'CONDOM', 'STERILIZATION', 'OTHER'] as const;
export const OTHER_CONTRACEPTIVE_LABELS: Record<(typeof OTHER_CONTRACEPTIVES)[number], string> = {
  COMBINED_PILL: 'Viên uống kết hợp',
  PROGESTIN_PILL: 'Viên chỉ có progestin',
  /** Dòng ghi trước khi tách loại viên; không cho chọn mới. */
  PILL: 'Thuốc uống',
  CONDOM: 'Bao cao su',
  STERILIZATION: 'Triệt sản',
  OTHER: 'Biện pháp khác',
};

export const INJECTION_EARLY_DAYS = 14;
export const INJECTION_OBSERVE_MINUTES = 30;
export const INJECTION_BACKUP_DAYS = 7;
export const INJECTION_SITES = ['Bắp tay trái', 'Bắp tay phải', 'Mông trái', 'Mông phải'] as const;
export const PREGNANCY_EXCLUSIONS = ['NEGATIVE_TEST', 'NO_SEX', 'BACKUP_METHOD', 'BREASTFEEDING'] as const;
export const PREGNANCY_EXCLUSION_LABELS: Record<(typeof PREGNANCY_EXCLUSIONS)[number], string> = {
  NEGATIVE_TEST: 'Thử thai âm tính',
  NO_SEX: 'Không giao hợp từ sau ngày hẹn tiêm',
  BACKUP_METHOD: 'Có dùng biện pháp hỗ trợ đúng cách',
  BREASTFEEDING: 'Cho con bú hoàn toàn, mới sinh trong 6 tháng, chưa có kinh',
};

/** 120 → "10 năm", 3 → "3 tháng". */
export function contraceptiveDurationText(months: number): string {
  return months % 12 === 0 ? `${months / 12} năm` : `${months} tháng`;
}
export function contraceptiveExpiresOn(type: Pick<ContraceptiveType, 'months'>, startedOn: string): string {
  return addMonths(startedOn, type.months);
}

/** So ngày tiêm với ngày hẹn. `EARLY`, `LATE`: lệch nhưng còn trong mức cho phép; `TOO_LATE`: phải loại trừ thai trước khi tiêm. */
export function injectionTiming(dueOn: string | null, lateDays: number | null, on: string): InjectionTiming {
  if (dueOn === null) return { status: 'FIRST', days: 0 };
  const diff = Math.round((Date.parse(on) - Date.parse(dueOn)) / 86_400_000);
  if (diff === 0) return { status: 'ON_TIME', days: 0 };
  if (diff < 0) return { status: -diff > INJECTION_EARLY_DAYS ? 'TOO_EARLY' : 'EARLY', days: -diff };
  return { status: diff > (lateDays ?? 0) ? 'TOO_LATE' : 'LATE', days: diff };
}

export const CONTRACEPTION_LIMITS = { name: 200, lot: 100, place: 200, text: 500, maxMonths: 240, maxLateDays: 60 } as const;
