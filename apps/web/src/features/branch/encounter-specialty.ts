import type { SpecialtyId } from '@nexamed/shared';
import { enabledSpecialtyIds } from './branch-specialty';

/**
 * Chuyên khoa của lượt khám mới ở ô "Chuyên khoa" màn Tiếp nhận (docs/DECISIONS.md #359). Trùng quy tắc `suggestEncounterSpecialty` ở `packages/shared`
 * (web chỉ import kiểu); hai spec dùng cùng bảng ca kiểm.
 */
const ADULT_AGE_YEARS = 16;

/** Một loại → loại đó. Nhiều loại → theo tuổi, giới; không loại nào hợp và không bật Đa khoa → `null` (lễ tân phải chọn). */
export function suggestEncounterSpecialty(enabled: readonly string[], patient: { ageYears: number | null; gender: string }): SpecialtyId | null {
  const ids = enabledSpecialtyIds(enabled);
  if (ids.length === 1) return ids[0]!;
  const { ageYears, gender } = patient;
  if (ageYears !== null && ageYears < ADULT_AGE_YEARS && ids.includes('pediatric')) return 'pediatric';
  if (ageYears !== null && ageYears >= ADULT_AGE_YEARS && gender === 'female' && ids.includes('obstetric')) return 'obstetric';
  return ids.includes('general') ? 'general' : null;
}
