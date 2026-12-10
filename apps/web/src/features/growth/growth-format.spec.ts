import { describe, expect, it } from 'vitest';
import { addDaysToDate, formatAgeBetween, formatDayMonthYear, formatDecimal, formatPercentile, formatZ, formatZShort, monthsAndDaysBetween } from './growth-format';

describe('growth-format', () => {
  it('số thập phân dùng dấu phẩy và dấu trừ thật; −0,0 không xuất hiện', () => {
    expect(formatDecimal(8.451, 2)).toBe('8,45');
    expect(formatDecimal(-0.34, 1)).toBe('−0,3');
    expect(formatDecimal(-0.04, 1)).toBe('0,0');
  });

  it('Z có dấu và đơn vị SD', () => {
    expect(formatZ(-0.34)).toBe('−0,3 SD');
    expect(formatZ(0.12)).toBe('+0,1 SD');
    expect(formatZ(0.02)).toBe('0,0 SD');
    expect(formatZShort(-2.04)).toBe('−2,0');
    expect(formatZShort(1.5)).toBe('+1,5');
  });

  it('phân vị chặn hai đầu', () => {
    expect(formatPercentile(37.6)).toBe('P38');
    expect(formatPercentile(0.4)).toBe('<P1');
    expect(formatPercentile(99.6)).toBe('>P99');
  });

  it('cộng ngày qua ranh tháng/năm', () => {
    expect(addDaysToDate('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDaysToDate('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('tuổi theo tháng/ngày và theo tuổi từ 36 tháng', () => {
    expect(formatAgeBetween('2026-12-01', '2026-12-01')).toBe('Sơ sinh');
    expect(formatAgeBetween('2026-12-01', '2026-12-13')).toBe('12 ngày');
    expect(formatAgeBetween('2026-01-10', '2026-12-08')).toBe('10 tháng 28 ngày');
    expect(formatAgeBetween('2026-01-10', '2027-01-10')).toBe('12 tháng');
    expect(formatAgeBetween('2020-01-10', '2026-12-08')).toBe('6 tuổi 10 tháng');
    expect(formatAgeBetween('2020-01-10', '2026-01-10')).toBe('6 tuổi');
  });

  it('ngày cuối tháng không bị lệch (31/01 → 28/02)', () => {
    expect(monthsAndDaysBetween('2026-01-31', '2026-02-28')).toEqual({ months: 0, days: 28 });
    expect(monthsAndDaysBetween('2026-01-31', '2026-03-31')).toEqual({ months: 2, days: 0 });
  });

  it('đo trước ngày sinh hoặc ngày sai thì trả rỗng', () => {
    expect(formatAgeBetween('2026-12-01', '2026-11-01')).toBe('');
    expect(formatAgeBetween('abc', '2026-11-01')).toBe('');
  });

  it('định dạng ngày Việt', () => {
    expect(formatDayMonthYear('2026-12-08')).toBe('08/12/2026');
  });
});
