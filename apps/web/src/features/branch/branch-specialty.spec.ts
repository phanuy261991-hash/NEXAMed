import { describe, expect, it } from 'vitest';
import { SPECIALTY_CHOICES, SPECIALTY_ORDER, enabledSpecialtyIds, specialtiesToSubmit, specialtyChangeNote, specialtyLabel } from './branch-specialty';

describe('loại phòng khám của chi nhánh', () => {
  it('mọi loại trong thứ tự đều có nhãn và biểu tượng', () => {
    for (const id of SPECIALTY_ORDER) {
      const c = SPECIALTY_CHOICES[id];
      expect(c.label).not.toBe('');
      expect(c.icon).toBeDefined();
    }
    expect(Object.keys(SPECIALTY_CHOICES).sort()).toEqual([...SPECIALTY_ORDER].sort());
  });

  it('loại đang bật: bỏ mã lạ, theo thứ tự hiện, rỗng → Đa khoa', () => {
    expect(enabledSpecialtyIds(['obstetric', 'dental', 'general'])).toEqual(['general', 'obstetric']);
    expect(enabledSpecialtyIds(['dental'])).toEqual(['general']);
    expect(enabledSpecialtyIds([])).toEqual(['general']);
  });

  it('chỉ gửi danh sách khi người dùng đổi loại', () => {
    expect(specialtiesToSubmit(['general'], ['general'])).toBeUndefined();
    // Khác thứ tự tích không tính là đổi.
    expect(specialtiesToSubmit(['pediatric', 'general'], ['general', 'pediatric'])).toBeUndefined();
    expect(specialtiesToSubmit(['general'], ['obstetric', 'general'])).toEqual(['general', 'obstetric']);
    expect(specialtiesToSubmit(['general', 'pediatric'], ['pediatric'])).toEqual(['pediatric']);
  });

  it('ghi chú xác nhận: bỏ một loại thì nói dữ liệu đã có giữ nguyên', () => {
    expect(specialtyChangeNote(['general'], ['general', 'obstetric'])).toBe('Chỉ áp cho lượt khám mới.');
    expect(specialtyChangeNote(['general', 'pediatric'], ['general', 'obstetric'])).toContain('dữ liệu đã có giữ nguyên');
  });

  it('nhãn: mã lạ hiện nguyên mã', () => {
    expect(specialtyLabel('general')).toBe('Khám tổng quát');
    expect(specialtyLabel('pediatric')).toBe('Nhi khoa');
    expect(specialtyLabel('obstetric')).toBe('Sản phụ khoa');
    expect(specialtyLabel('dental')).toBe('dental');
  });
});
