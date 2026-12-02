import { describe, expect, it } from 'vitest';
import { addDays, formatDayTitle, formatWeekRange, getMonthGridDays, getTodayDateString, getWeekStart, monthOfWeek, weekdayIndex, weekDays } from './schedule-dates';

describe('schedule-dates', () => {
  it('Thứ Hai là đầu tuần, Chủ nhật là cuối tuần', () => {
    expect(weekdayIndex('2026-12-01')).toBe(1); // Thứ Ba
    expect(weekdayIndex('2026-12-06')).toBe(6); // Chủ nhật
    expect(getWeekStart('2026-12-02')).toBe('2026-11-30');
    expect(getWeekStart('2026-12-06')).toBe('2026-11-30');
    expect(getWeekStart('2026-11-30')).toBe('2026-11-30');
  });

  it('tuần kéo qua hai tháng: đủ 7 ngày và tháng đại diện theo Thứ Năm', () => {
    const days = weekDays('2026-11-30');
    expect(days).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(monthOfWeek(days)).toBe('2026-12');
    expect(formatWeekRange(days)).toBe('30/11 – 06/12');
  });

  it('cộng ngày qua ranh giới tháng và năm', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('hôm nay tính theo giờ Việt Nam (UTC+7), không theo giờ máy', () => {
    expect(getTodayDateString(new Date('2026-12-01T18:00:00.000Z'))).toBe('2026-12-02');
    expect(getTodayDateString(new Date('2026-12-01T16:59:00.000Z'))).toBe('2026-12-01');
  });

  it('tiêu đề ngày đầy đủ', () => {
    expect(formatDayTitle('2026-12-02')).toBe('Thứ Tư, 02/12/2026');
    expect(formatDayTitle('2026-12-06')).toBe('Chủ nhật, 06/12/2026');
  });

  it('lưới tháng: bắt đầu Thứ Hai, đủ hàng, ngày đệm đánh dấu ngoài tháng', () => {
    const grid = getMonthGridDays('2026-12'); // 01/12/2026 là Thứ Ba
    expect(grid.length % 7).toBe(0);
    expect(grid[0]).toEqual({ date: '2026-11-30', inMonth: false });
    expect(grid[1]).toEqual({ date: '2026-12-01', inMonth: true });
    expect(grid.filter((g) => g.inMonth)).toHaveLength(31);
  });
});
