import { describe, expect, it } from 'vitest';
import { ICD10_ITEMS } from './data';
import { RESTRICTED_ICD10_DEFAULTS, isRestrictedIcd10 } from './restricted';

describe('Mã bệnh hạn chế xem (#373)', () => {
  it('mọi mã mặc định có trong danh mục ICD-10', () => {
    const known = new Set(ICD10_ITEMS.map((i) => i.code));
    expect(Object.values(RESTRICTED_ICD10_DEFAULTS).flat().filter((c) => !known.has(c))).toEqual([]);
  });

  it('mã nhóm gồm mã con; sảy thai, thai lưu và bệnh khác không bị che', () => {
    expect(['B20', 'B20.1', 'A51.3', 'O04.9', 'M73.11', 'Z21'].every((c) => isRestrictedIcd10(c))).toBe(true);
    expect(['O03.9', 'O02.1', 'O08.0', 'K29.7', 'A65', 'B25', 'O98.4', 'Z71.1'].some((c) => isRestrictedIcd10(c))).toBe(false);
  });

  it('mã phòng khám thêm che cả mã con', () => {
    expect(isRestrictedIcd10('F32.1')).toBe(false);
    expect(isRestrictedIcd10('F32.1', ['F32'])).toBe(true);
  });
});
