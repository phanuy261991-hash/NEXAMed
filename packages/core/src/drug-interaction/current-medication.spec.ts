import { describe, expect, it } from 'vitest';
import { isExternalMedicationActive, remainingCourseDays } from './current-medication';

describe('remainingCourseDays (#338)', () => {
  it('ký 08/12 kê 7 ngày: 12/12 còn 3 ngày, 14/12 còn 1, 15/12 hết (0), quá hạn âm', () => {
    expect(remainingCourseDays('2026-12-08', 7, '2026-12-12')).toBe(3);
    expect(remainingCourseDays('2026-12-08', 7, '2026-12-14')).toBe(1);
    expect(remainingCourseDays('2026-12-08', 7, '2026-12-15')).toBe(0);
    expect(remainingCourseDays('2026-12-08', 7, '2026-12-20')).toBeLessThan(0);
  });
  it('cùng ngày ký còn đủ số ngày kê; qua ranh giới tháng/năm vẫn đúng', () => {
    expect(remainingCourseDays('2026-12-12', 5, '2026-12-12')).toBe(5);
    expect(remainingCourseDays('2026-12-30', 5, '2027-01-02')).toBe(2);
  });
  it('dòng "Khi cần" (không có số ngày) → null', () => {
    expect(remainingCourseDays('2026-12-08', null, '2026-12-12')).toBeNull();
    expect(remainingCourseDays('2026-12-08', 0, '2026-12-12')).toBeNull();
  });
});

describe('isExternalMedicationActive (#338)', () => {
  it('dùng lâu dài còn hiệu lực cho tới khi ngừng', () => {
    expect(isExternalMedicationActive({ untilDate: null, stopped: false }, '2026-12-12')).toBe(true);
    expect(isExternalMedicationActive({ untilDate: null, stopped: true }, '2026-12-12')).toBe(false);
  });
  it('"đến hết" một ngày: còn trong ngày đó, hết từ hôm sau', () => {
    expect(isExternalMedicationActive({ untilDate: '2026-12-20', stopped: false }, '2026-12-20')).toBe(true);
    expect(isExternalMedicationActive({ untilDate: '2026-12-20', stopped: false }, '2026-12-21')).toBe(false);
  });
});
