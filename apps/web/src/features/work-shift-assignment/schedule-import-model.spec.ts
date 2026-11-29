import { describe, expect, it } from 'vitest';
import { addMonths, formatMonthLabel, monthOptionsAround } from './schedule-import-model';

describe('addMonths', () => {
  it('cộng/trừ tháng qua ranh giới năm', () => {
    expect(addMonths('2026-11', 1)).toBe('2026-12');
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-03', -14)).toBe('2025-01');
    expect(addMonths('2026-03', 0)).toBe('2026-03');
  });
});

describe('monthOptionsAround', () => {
  it('có tháng đang chọn ở giữa, đủ 25 tháng, nhãn "Tháng M/YYYY"', () => {
    const options = monthOptionsAround('2026-11');
    expect(options).toHaveLength(25);
    expect(options[12]).toEqual({ value: '2026-11', label: 'Tháng 11/2026' });
    expect(options[0]!.value).toBe('2025-11');
    expect(options[24]!.value).toBe('2027-11');
    expect(formatMonthLabel('2027-02')).toBe('Tháng 02/2027');
  });
});
