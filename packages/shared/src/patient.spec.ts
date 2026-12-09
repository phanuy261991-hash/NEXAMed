import { describe, expect, it } from 'vitest';
import { calculateAgeYears, formatPatientAge } from './patient';

describe('calculateAgeYears', () => {
  it('sinh nhật đã qua trong năm → đủ tuổi tròn năm', () => {
    expect(calculateAgeYears('2008-09-17', new Date('2026-09-18T12:00:00Z'))).toBe(18);
  });

  it('sinh nhật đúng hôm nay → tính đủ tuổi (theo lịch Việt Nam)', () => {
    expect(calculateAgeYears('2008-09-17', new Date('2026-09-17T10:00:00Z'))).toBe(18);
  });

  it('sinh nhật chưa tới trong năm → chưa đủ tuổi tròn năm', () => {
    expect(calculateAgeYears('2008-09-18', new Date('2026-09-17T10:00:00Z'))).toBe(17);
  });

  it('BUG THẬT đã sửa (17/09/2026): không lệch ngày quanh khung 00:00–07:00 giờ VN — thời điểm UTC' +
    ' còn là "hôm qua" nhưng giờ Việt Nam đã sang ngày sinh nhật vẫn phải tính ĐỦ tuổi', () => {
    // 2026-09-17T00:30:00+07:00 = 2026-09-16T17:30:00Z — UTC vẫn là 16/09, giờ VN đã là 17/09.
    const nowJustAfterMidnightVn = new Date('2026-09-16T17:30:00Z');
    expect(calculateAgeYears('2008-09-17', nowJustAfterMidnightVn)).toBe(18);
  });

  it('sinh vào giờ UTC muộn nhưng vẫn cùng ngày lịch Việt Nam — không lùi ngày sinh', () => {
    // '2008-09-17' parse thành 2008-09-17T00:00:00Z, +7h vẫn là ngày 17 theo lịch VN.
    expect(calculateAgeYears('2008-09-17', new Date('2026-09-17T10:00:00Z'))).toBe(18);
  });
});

describe('formatPatientAge (gói Nhi N1-6, bảng ca của mockup, hôm nay 08/12/2026)', () => {
  const NOW = new Date('2026-12-08T05:00:00Z');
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
      expect(formatPatientAge(dob, NOW)).toBe(expected);
    });
  }

  it('tháng ngắn: sinh 31/01, hôm nay 01/03 → 1 tháng 1 ngày (mốc tròn tháng kẹp về 28/02)', () => {
    expect(formatPatientAge('2026-01-31', new Date('2026-03-01T05:00:00Z'))).toBe('1 tháng 1 ngày');
  });

  it('ngày sinh ở tương lai → rỗng', () => {
    expect(formatPatientAge('2027-01-01', NOW)).toBe('');
  });
});
