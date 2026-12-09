import { describe, expect, it } from 'vitest';
import { DEFAULT_SPECIALTY_ID, SPECIALTY_IDS, SPECIALTY_OPTIONS, enabledSpecialtiesSchema, resolveEncounterSpecialty, specialtyCapabilities, specialtyLabel } from './specialty';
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
    expect(enabledSpecialtiesSchema.safeParse(['general', 'pediatric']).success).toBe(true);
    expect(enabledSpecialtiesSchema.safeParse([]).success).toBe(false);
    expect(enabledSpecialtiesSchema.safeParse(['pediatric', 'pediatric']).success).toBe(false);
    expect(enabledSpecialtiesSchema.safeParse(['obstetric']).success).toBe(false);
  });

  it('chuyên khoa đóng dấu vào lượt khám mới: loại đầu khác Đa khoa, mặc định Đa khoa, mã lạ bị bỏ', () => {
    expect(resolveEncounterSpecialty(['general'])).toBe(DEFAULT_SPECIALTY_ID);
    expect(resolveEncounterSpecialty([])).toBe('general');
    expect(resolveEncounterSpecialty(['pediatric'])).toBe('pediatric');
    expect(resolveEncounterSpecialty(['general', 'pediatric'])).toBe('pediatric');
    expect(resolveEncounterSpecialty(['obstetric'])).toBe('general');
    expect(resolveEncounterSpecialty(['obstetric', 'pediatric'])).toBe('pediatric');
  });

  it('biểu đồ tăng trưởng chỉ có ở loại Nhi; hợp các loại đang bật, mã lạ bị bỏ', () => {
    expect(specialtyCapabilities(['general']).growthChart).toBe(false);
    expect(specialtyCapabilities([]).growthChart).toBe(false);
    expect(specialtyCapabilities(['pediatric']).growthChart).toBe(true);
    expect(specialtyCapabilities(['general', 'pediatric']).growthChart).toBe(true);
    expect(specialtyCapabilities(['obstetric']).growthChart).toBe(false);
  });

  it('nhãn: mã lạ hiện nguyên mã', () => {
    expect(specialtyLabel('pediatric')).toBe('Nhi khoa');
    expect(specialtyLabel('obstetric')).toBe('obstetric');
  });

  it('lệnh sửa chi nhánh nhận danh sách loại hợp lệ và từ chối danh sách rỗng', () => {
    expect(updateBranchRequestSchema.safeParse({ enabledSpecialties: ['pediatric'], version: 1 }).success).toBe(true);
    expect(updateBranchRequestSchema.safeParse({ enabledSpecialties: [], version: 1 }).success).toBe(false);
    expect(updateBranchRequestSchema.safeParse({ version: 1 }).success).toBe(true);
  });
});
