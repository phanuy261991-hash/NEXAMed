import { describe, expect, it } from 'vitest';
import { suggestEncounterSpecialty } from './encounter-specialty';

/** Cùng bảng ca kiểm với `packages/shared/src/specialty.spec.ts` để hai bản không lệch nhau. */
describe('chuyên khoa gợi ý cho lượt khám mới', () => {
  const child = { ageYears: 3, gender: 'male' };
  const girl15 = { ageYears: 15, gender: 'female' };
  const woman16 = { ageYears: 16, gender: 'female' };
  const man = { ageYears: 40, gender: 'male' };

  it('chi nhánh một loại: mọi người bệnh là loại đó', () => {
    for (const p of [child, girl15, woman16, man]) {
      expect(suggestEncounterSpecialty(['pediatric'], p)).toBe('pediatric');
      expect(suggestEncounterSpecialty(['obstetric'], p)).toBe('obstetric');
      expect(suggestEncounterSpecialty([], p)).toBe('general');
    }
  });

  it('đủ ba loại: dưới 16 tuổi Nhi, nữ từ 16 Sản phụ khoa, còn lại Đa khoa', () => {
    const all = ['general', 'pediatric', 'obstetric'];
    expect(suggestEncounterSpecialty(all, child)).toBe('pediatric');
    expect(suggestEncounterSpecialty(all, girl15)).toBe('pediatric');
    expect(suggestEncounterSpecialty(all, woman16)).toBe('obstetric');
    expect(suggestEncounterSpecialty(all, man)).toBe('general');
    expect(suggestEncounterSpecialty(all, { ageYears: 30, gender: 'other' })).toBe('general');
    expect(suggestEncounterSpecialty(all, { ageYears: null, gender: 'female' })).toBe('general');
  });

  it('chỉ gợi ý trong loại đang bật; không loại nào hợp và không có Đa khoa → để trống', () => {
    expect(suggestEncounterSpecialty(['general', 'obstetric'], child)).toBe('general');
    expect(suggestEncounterSpecialty(['general', 'pediatric'], woman16)).toBe('general');
    expect(suggestEncounterSpecialty(['pediatric', 'obstetric'], man)).toBeNull();
    expect(suggestEncounterSpecialty(['pediatric', 'obstetric'], woman16)).toBe('obstetric');
  });
});
