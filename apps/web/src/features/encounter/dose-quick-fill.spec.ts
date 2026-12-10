import { describe, expect, it } from 'vitest';
import { describeSlots, gapHoursFromTimes, inferQuickFill, spreadDose, timesFromGapHours, withGapSentence } from './dose-quick-fill';

describe('spreadDose — rải liều vào bốn buổi (#335)', () => {
  it('1 lần = Sáng; 2 lần = Sáng + Tối; 3 lần = Sáng + Trưa + Tối; 4 lần = cả bốn buổi', () => {
    expect(spreadDose(1, 1)).toEqual([1, 0, 0, 0]);
    expect(spreadDose(0.5, 2)).toEqual([0.5, 0, 0, 0.5]);
    expect(spreadDose(1, 3)).toEqual([1, 1, 0, 1]);
    expect(spreadDose(4.5, 4)).toEqual([4.5, 4.5, 4.5, 4.5]);
  });
  it('số lần ngoài 1–4 hoặc liều không dương thì không rải', () => {
    expect(spreadDose(1, 0)).toBeNull();
    expect(spreadDose(1, 5)).toBeNull();
    expect(spreadDose(0, 2)).toBeNull();
  });
});

describe('inferQuickFill — dải nhập nhanh hiện lại từ bốn liều', () => {
  it('nhận ra liều đều nhau theo đúng mẫu chia buổi', () => {
    expect(inferQuickFill([1, 1, 0, 1])).toEqual({ perDose: 1, times: 3 });
    expect(inferQuickFill([0.5, 0, 0, 0.5])).toEqual({ perDose: 0.5, times: 2 });
    expect(inferQuickFill([2.5, 0, 0, 0])).toEqual({ perDose: 2.5, times: 1 });
  });
  it('liều lệch tay (khác nhau, hoặc buổi không đúng mẫu) thì không suy ra', () => {
    expect(inferQuickFill([2, 0, 0, 1])).toBeNull();
    expect(inferQuickFill([0, 1, 0, 1])).toBeNull();
    expect(inferQuickFill([1, 0, 1, 0])).toBeNull();
    expect(inferQuickFill([0, 0, 0, 0])).toBeNull();
  });
});

describe('timesFromGapHours / gapHoursFromTimes', () => {
  it('24, 12, 8, 6 tiếng chia đều ra 1, 2, 3, 4 lần', () => {
    expect(timesFromGapHours(24)).toEqual({ kind: 'ok', times: 1 });
    expect(timesFromGapHours(12)).toEqual({ kind: 'ok', times: 2 });
    expect(timesFromGapHours(8)).toEqual({ kind: 'ok', times: 3 });
    expect(timesFromGapHours(6)).toEqual({ kind: 'ok', times: 4 });
  });
  it('dưới 6 tiếng cần hơn 4 lần: gợi ý "Khi cần" với số lần tối đa mỗi ngày', () => {
    expect(timesFromGapHours(4)).toEqual({ kind: 'tooMany', gap: 4, maxPerDay: 6 });
    expect(timesFromGapHours(5)).toEqual({ kind: 'tooMany', gap: 5, maxPerDay: 4 });
  });
  it('không chia đều 24 tiếng', () => {
    expect(timesFromGapHours(7)).toEqual({ kind: 'uneven', gap: 7, maxPerDay: 3 });
    expect(timesFromGapHours(9)).toEqual({ kind: 'uneven', gap: 9, maxPerDay: 2 });
  });
  it('không phải số nguyên 1–24 thì bỏ qua', () => {
    expect(timesFromGapHours(0)).toBeNull();
    expect(timesFromGapHours(25)).toBeNull();
    expect(timesFromGapHours(6.5)).toBeNull();
  });
  it('đổi ngược số lần ra số tiếng', () => {
    expect([1, 2, 3, 4].map(gapHoursFromTimes)).toEqual([24, 12, 8, 6]);
    expect(gapHoursFromTimes(5)).toBeNull();
  });
});

describe('withGapSentence', () => {
  it('hướng dẫn trống: chỉ có câu cách nhau', () => {
    expect(withGapSentence('', 12)).toBe('Uống cách nhau 12 tiếng');
  });
  it('đặt câu ở đầu, bỏ chữ "Uống" thừa của phần còn lại', () => {
    expect(withGapSentence('Uống sau ăn', 12)).toBe('Uống cách nhau 12 tiếng, sau ăn');
    expect(withGapSentence('lắc kỹ chai', 8)).toBe('Uống cách nhau 8 tiếng, lắc kỹ chai');
  });
  it('đã có câu cũ thì đổi số tiếng tại chỗ, không chèn thêm', () => {
    expect(withGapSentence('Uống cách nhau 12 tiếng, sau ăn', 8)).toBe('Uống cách nhau 8 tiếng, sau ăn');
  });
});

describe('describeSlots', () => {
  it('tên các buổi theo số lần', () => {
    expect([1, 2, 3, 4].map(describeSlots)).toEqual(['Sáng', 'Sáng · Tối', 'Sáng · Trưa · Tối', 'Sáng · Trưa · Chiều · Tối']);
    expect(describeSlots(5)).toBe('');
  });
});
