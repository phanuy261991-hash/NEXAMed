import type { GrowthBand, GrowthIndicator, GrowthSex } from '@nexamed/shared';
import { GROWTH_DAYS_PER_MONTH } from './growth-age';
import type { LmsTable } from './lms-table';
import * as W05 from './who-lms/who-0-5.generated';
import * as W519 from './who-lms/who-5-19.generated';

/** Chọn bảng LMS WHO theo chỉ số, giới tính và tuổi (gói Nhi N2, docs/DECISIONS.md #332). */

/** Ngày tuổi cuối của bảng 0–5 tuổi (61 tháng). Quá mốc này dùng bảng tham chiếu 5–19 tuổi tính theo tháng. */
export const WHO_0_5_MAX_AGE_DAYS = 1856;
/** Tháng tuổi đầu và cuối của bảng 5–19 tuổi; cân nặng/tuổi chỉ đến 120 tháng (10 tuổi). */
export const WHO_5_19_MIN_AGE_MONTHS = 61;
export const WHO_5_19_MAX_AGE_MONTHS = 228;
export const WHO_WEIGHT_FOR_AGE_5_10_MAX_MONTHS = 120;
/** Dưới 24 tháng đo NẰM (chiều dài, bảng cân nặng/chiều dài); từ 24 tháng đo ĐỨNG (chiều cao). Tính theo tuổi tra bảng. */
export const LYING_MEASUREMENT_BELOW_AGE_DAYS = 24 * GROWTH_DAYS_PER_MONTH;

type BySex = Record<GrowthSex, LmsTable>;
const pair = (male: LmsTable, female: LmsTable): BySex => ({ male, female });

const TABLES_0_5: Partial<Record<GrowthIndicator, BySex>> = {
  WEIGHT_FOR_AGE: pair(W05.WFA_BOYS, W05.WFA_GIRLS),
  LENGTH_HEIGHT_FOR_AGE: pair(W05.LHFA_BOYS, W05.LHFA_GIRLS),
  HEAD_CIRCUMFERENCE_FOR_AGE: pair(W05.HCFA_BOYS, W05.HCFA_GIRLS),
  BMI_FOR_AGE: pair(W05.BFA_BOYS, W05.BFA_GIRLS),
};
const TABLES_5_19: Partial<Record<GrowthIndicator, BySex>> = {
  WEIGHT_FOR_AGE: pair(W519.WFA_5_10_BOYS, W519.WFA_5_10_GIRLS),
  LENGTH_HEIGHT_FOR_AGE: pair(W519.HFA_BOYS, W519.HFA_GIRLS),
  BMI_FOR_AGE: pair(W519.BMI_BOYS, W519.BMI_GIRLS),
};

export interface AgeTableChoice {
  table: LmsTable;
  /** Khoá tra bảng: ngày tuổi (bảng 0–5) hoặc tháng tuổi (bảng 5–19). */
  key: number;
  band: GrowthBand;
}

/** Bảng theo tuổi cho chỉ số `indicator`; null khi chỉ số không có ở tuổi này (vd. vòng đầu sau 5 tuổi, cân nặng/tuổi sau 10 tuổi). */
export function selectAgeTable(indicator: GrowthIndicator, sex: GrowthSex, effectiveAgeDays: number): AgeTableChoice | null {
  if (!Number.isFinite(effectiveAgeDays) || effectiveAgeDays < 0) return null;
  if (effectiveAgeDays <= WHO_0_5_MAX_AGE_DAYS) {
    const table = TABLES_0_5[indicator]?.[sex];
    return table ? { table, key: effectiveAgeDays, band: '0-5' } : null;
  }
  const months = Math.max(effectiveAgeDays / GROWTH_DAYS_PER_MONTH, WHO_5_19_MIN_AGE_MONTHS);
  if (months > WHO_5_19_MAX_AGE_MONTHS) return null;
  if (indicator === 'WEIGHT_FOR_AGE' && months > WHO_WEIGHT_FOR_AGE_5_10_MAX_MONTHS) return null;
  const table = TABLES_5_19[indicator]?.[sex];
  return table ? { table, key: months, band: '5-19' } : null;
}

/** Bảng cân nặng/chiều dài (dưới 24 tháng) hoặc cân nặng/chiều cao (từ 24 tháng); chỉ có ở 0–5 tuổi. Khoá tra bảng là chiều dài–cao (cm). */
export function selectLengthHeightTable(sex: GrowthSex, effectiveAgeDays: number): { table: LmsTable; lying: boolean } | null {
  if (!Number.isFinite(effectiveAgeDays) || effectiveAgeDays < 0 || effectiveAgeDays > WHO_0_5_MAX_AGE_DAYS) return null;
  const lying = effectiveAgeDays < LYING_MEASUREMENT_BELOW_AGE_DAYS;
  const table = lying ? (sex === 'male' ? W05.WFL_BOYS : W05.WFL_GIRLS) : sex === 'male' ? W05.WFH_BOYS : W05.WFH_GIRLS;
  return { table, lying };
}
