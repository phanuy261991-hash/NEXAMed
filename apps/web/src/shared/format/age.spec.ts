import { describe, expect, it } from 'vitest';
import { ageInMonths, ageInYears, formatAgeLabel } from './age';

// Bảng ca khớp `formatPatientAge` ở packages/shared/src/patient.spec.ts và mockup N1-6 (hôm nay 08/12/2026).
const NOW = new Date(2026, 11, 8, 12, 0, 0);

describe('formatAgeLabel (gói Nhi N1-6)', () => {
  const cases: [string, string][] = [
    ['2026-11-26', '12 ngày'],
    ['2026-12-08', '0 ngày'],
    ['2026-03-26', '8 tháng 12 ngày'],
    ['2026-06-08', '6 tháng'],
    ['2025-05-20', '18 tháng'],
    ['2023-09-15', '3 tuổi'],
    ['1992-04-12', '34 tuổi'],
    ['2026-01-31', '10 tháng 8 ngày'],
    ['2025-12-09', '11 tháng 29 ngày'],
    ['2025-12-08', '12 tháng'],
    ['2023-12-08', '3 tuổi'],
    ['2023-12-09', '35 tháng'],
  ];
  for (const [dob, expected] of cases) {
    it(`${dob} → ${expected}`, () => {
      expect(formatAgeLabel(dob, NOW)).toBe(expected);
    });
  }

  it('tháng ngắn: sinh 31/01, hôm nay 01/03 → 1 tháng 1 ngày', () => {
    expect(formatAgeLabel('2026-01-31', new Date(2026, 2, 1, 12))).toBe('1 tháng 1 ngày');
  });

  it('ngày sinh ở tương lai hoặc không hợp lệ → rỗng', () => {
    expect(formatAgeLabel('2027-01-01', NOW)).toBe('');
    expect(formatAgeLabel('khong-phai-ngay', NOW)).toBe('');
  });
});

describe('ageInYears', () => {
  it('chưa tới sinh nhật trong năm thì chưa tăng tuổi', () => {
    expect(ageInYears('2020-12-09', NOW)).toBe(5);
    expect(ageInYears('2020-12-08', NOW)).toBe(6);
    expect(ageInYears('2026-03-26', NOW)).toBe(0);
  });
});

describe('ageInMonths (gợi ý ưu tiên trẻ dưới 2 tháng, #339)', () => {
  it('tính tháng tuổi tròn theo ngày lịch; ngày sinh tương lai → null', () => {
    expect(ageInMonths('2026-12-08', NOW)).toBe(0);
    expect(ageInMonths('2026-11-09', NOW)).toBe(0);
    expect(ageInMonths('2026-11-08', NOW)).toBe(1);
    expect(ageInMonths('2026-10-09', NOW)).toBe(1);
    expect(ageInMonths('2026-10-08', NOW)).toBe(2);
    expect(ageInMonths('2026-12-09', NOW)).toBeNull();
    expect(ageInMonths('khong-phai-ngay', NOW)).toBeNull();
  });
});
