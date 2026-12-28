import { describe, expect, it } from 'vitest';
import { DEFAULT_SPECIALTY_ID, SPECIALTY_IDS, SPECIALTY_OPTIONS, enabledSpecialtiesSchema, enabledSpecialtyIds, specialtyCapabilities, specialtyLabel, suggestEncounterSpecialty } from './specialty';
import { updateBranchRequestSchema } from './branch';

describe('loại phòng khám (specialty)', () => {
  it('mỗi mã đều có nhãn + mô tả ở danh sách chọn, đúng thứ tự khai báo', () => {
    expect(SPECIALTY_OPTIONS.map((o) => o.id)).toEqual([...SPECIALTY_IDS]);
    for (const o of SPECIALTY_OPTIONS) {
      expect(o.label).not.toBe('');
      expect(o.description).not.toBe('');
    }
  });

  it('danh sách bật: phải có ít nhất 1 loại, không trùng, không mã lạ', () => {
    expect(enabledSpecialtiesSchema.safeParse(['general']).success).toBe(true);
    expect(enabledSpecialtiesSchema.safeParse(['pediatric']).success).toBe(true);
    expect(enabledSpecialtiesSchema.safeParse(['general', 'pediatric', 'obstetric']).success).toBe(true);
    expect(enabledSpecialtiesSchema.safeParse(['pediatric', 'obstetric']).success).toBe(true);
    expect(enabledSpecialtiesSchema.safeParse([]).success).toBe(false);
    expect(enabledSpecialtiesSchema.safeParse(['pediatric', 'pediatric']).success).toBe(false);
    expect(enabledSpecialtiesSchema.safeParse(['dental']).success).toBe(false);
  });

  it('danh sách loại đang bật: bỏ mã lạ, xếp theo thứ tự khai báo, rỗng → Đa khoa', () => {
    expect(enabledSpecialtyIds([])).toEqual([DEFAULT_SPECIALTY_ID]);
    expect(enabledSpecialtyIds(['dental'])).toEqual([DEFAULT_SPECIALTY_ID]);
    expect(enabledSpecialtyIds(['obstetric', 'dental', 'general'])).toEqual(['general', 'obstetric']);
  });

  describe('chuyên khoa gợi ý cho lượt khám mới (#359)', () => {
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

  it('biểu đồ tăng trưởng chỉ có ở loại Nhi; hợp các loại đang bật, mã lạ bị bỏ', () => {
    expect(specialtyCapabilities(['general']).growthChart).toBe(false);
    expect(specialtyCapabilities([]).growthChart).toBe(false);
    expect(specialtyCapabilities(['pediatric']).growthChart).toBe(true);
    expect(specialtyCapabilities(['general', 'pediatric']).growthChart).toBe(true);
    expect(specialtyCapabilities(['obstetric']).growthChart).toBe(false);
  });

  it('hồ sơ thai kỳ chỉ có ở loại Sản phụ khoa', () => {
    expect(specialtyCapabilities(['general', 'pediatric']).pregnancyEpisode).toBe(false);
    expect(specialtyCapabilities(['general', 'obstetric']).pregnancyEpisode).toBe(true);
  });

  it('nhãn: mã lạ hiện nguyên mã', () => {
    expect(specialtyLabel('pediatric')).toBe('Nhi khoa');
    expect(specialtyLabel('obstetric')).toBe('Sản phụ khoa');
    expect(specialtyLabel('dental')).toBe('dental');
  });

  it('lệnh sửa chi nhánh nhận danh sách loại hợp lệ và từ chối danh sách rỗng', () => {
    expect(updateBranchRequestSchema.safeParse({ enabledSpecialties: ['pediatric'], version: 1 }).success).toBe(true);
    expect(updateBranchRequestSchema.safeParse({ enabledSpecialties: [], version: 1 }).success).toBe(false);
    expect(updateBranchRequestSchema.safeParse({ version: 1 }).success).toBe(true);
  });
});
