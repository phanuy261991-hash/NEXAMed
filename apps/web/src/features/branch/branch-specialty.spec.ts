import { describe, expect, it } from 'vitest';
import { SPECIALTY_CHOICES, SPECIALTY_ORDER, selectedSpecialty, specialtiesToSubmit, specialtyLabel } from './branch-specialty';

describe('loại phòng khám của chi nhánh', () => {
  it('mọi loại trong thứ tự đều có nhãn, mô tả, biểu tượng và ghi chú xác nhận', () => {
    for (const id of SPECIALTY_ORDER) {
      const c = SPECIALTY_CHOICES[id];
      expect(c.label).not.toBe('');
      expect(c.description).not.toBe('');
      expect(c.confirmNote).not.toBe('');
      expect(c.icon).toBeDefined();
    }
    expect(Object.keys(SPECIALTY_CHOICES).sort()).toEqual([...SPECIALTY_ORDER].sort());
  });

  it('loại đang chọn: mặc định Đa khoa, có Nhi thì Nhi, mã lạ bị bỏ', () => {
    expect(selectedSpecialty(['general'])).toBe('general');
    expect(selectedSpecialty([])).toBe('general');
    expect(selectedSpecialty(['pediatric'])).toBe('pediatric');
    expect(selectedSpecialty(['general', 'pediatric'])).toBe('pediatric');
    expect(selectedSpecialty(['obstetric'])).toBe('general');
  });

  it('chỉ gửi danh sách khi người dùng đổi loại', () => {
    expect(specialtiesToSubmit(['general'], 'general')).toBeUndefined();
    expect(specialtiesToSubmit(['pediatric'], 'pediatric')).toBeUndefined();
    expect(specialtiesToSubmit(['general'], 'pediatric')).toEqual(['pediatric']);
    expect(specialtiesToSubmit(['pediatric'], 'general')).toEqual(['general']);
    // Danh sách nhiều loại (chưa có ở giao diện) không bị ghi đè khi không đổi lựa chọn đang hiện.
    expect(specialtiesToSubmit(['general', 'pediatric'], 'pediatric')).toBeUndefined();
  });

  it('nhãn: mã lạ hiện nguyên mã', () => {
    expect(specialtyLabel('general')).toBe('Đa khoa');
    expect(specialtyLabel('pediatric')).toBe('Nhi khoa');
    expect(specialtyLabel('obstetric')).toBe('obstetric');
  });
});
