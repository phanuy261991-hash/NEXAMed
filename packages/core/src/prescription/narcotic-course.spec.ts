import { describe, expect, it } from 'vitest';
import { isCancerIcd10, narcoticCourseDays, narcoticPickupTiming, planNarcoticCourses } from './narcotic-course';

const line = (quantity: number, durationDays: number, itemId = 'i1') => ({ itemId, quantity, durationDays });

describe('isCancerIcd10', () => {
  it.each([['C00', true], ['C34.9', true], ['c50.1', true], ['C79.5*', true], ['C97', true], ['C98', false], ['D05.1', false], ['K29.7', false], ['', false]])('%s → %s', (code, expected) => {
    expect(isCancerIcd10(code)).toBe(expected);
  });
});

describe('planNarcoticCourses', () => {
  it('30 ngày: 3 đợt nối tiếp qua năm mới, đợt 2 và 3 lĩnh trước 1 đến 3 ngày', () => {
    const lines = (quantity: number) => [{ itemId: 'i1', quantity }];
    expect(planNarcoticCourses('2026-12-26', [line(60, 30)])).toEqual([
      { no: 1, from: '2026-12-26', to: '2027-01-04', days: 10, pickupFrom: '2026-12-26', pickupTo: '2026-12-26', lines: lines(20) },
      { no: 2, from: '2027-01-05', to: '2027-01-14', days: 10, pickupFrom: '2027-01-02', pickupTo: '2027-01-04', lines: lines(20) },
      { no: 3, from: '2027-01-15', to: '2027-01-24', days: 10, pickupFrom: '2027-01-12', pickupTo: '2027-01-14', lines: lines(20) },
    ]);
  });

  it('đợt cuối ngắn hơn; đơn cấp tính 7 ngày chỉ có một đợt', () => {
    expect(planNarcoticCourses('2026-12-26', [line(50, 25)]).map((c) => [c.days, c.lines[0]!.quantity])).toEqual([[10, 20], [10, 20], [5, 10]]);
    expect(planNarcoticCourses('2026-12-26', [line(14, 7)])).toMatchObject([{ no: 1, to: '2027-01-01', days: 7, lines: [{ quantity: 14 }] }]);
  });

  it('số lượng lẻ: không đợt nào thiếu thuốc, tổng luôn đúng bằng số lượng trên đơn', () => {
    for (let days = 1; days <= 30; days++) {
      for (let quantity = 1; quantity <= 95; quantity++) {
        const courses = planNarcoticCourses('2026-02-20', [line(quantity, days)]);
        let given = 0;
        let used = 0;
        for (const c of courses) {
          given += c.lines[0]?.quantity ?? 0;
          used += c.days;
          expect(given).toBeGreaterThanOrEqual((quantity * used) / days - 1e-9);
        }
        expect(given).toBe(quantity);
        expect(courses.length).toBe(Math.ceil(days / 10));
      }
    }
  });

  it('hai thuốc khác số ngày: thuốc hết trước không còn dòng ở đợt sau', () => {
    expect(planNarcoticCourses('2026-12-26', [line(60, 30), line(10, 5, 'i2')]).map((c) => c.lines.map((l) => [l.itemId, l.quantity]))).toEqual([[['i1', 20], ['i2', 10]], [['i1', 20]], [['i1', 20]]]);
  });

  it('không chia được: thiếu số ngày, quá 30 ngày, ngày bắt đầu không có thật', () => {
    expect(planNarcoticCourses('2026-12-26', [])).toEqual([]);
    expect(planNarcoticCourses('2026-12-26', [line(10, 0)])).toEqual([]);
    expect(planNarcoticCourses('2026-12-26', [line(62, 31)])).toEqual([]);
    expect(planNarcoticCourses('2026-02-31', [line(20, 10)])).toEqual([]);
  });
});

it('số ngày dùng của thuốc trong từng đợt', () => {
  expect([1, 2, 3].map((no) => narcoticCourseDays(15, no))).toEqual([10, 5, 0]);
  expect(narcoticCourseDays(7, 1)).toBe(7);
});

describe('narcoticPickupTiming', () => {
  const [first, second] = planNarcoticCourses('2026-12-26', [line(60, 30)]);
  it.each([['2027-01-01', 'EARLY'], ['2027-01-02', 'ON_TIME'], ['2027-01-04', 'ON_TIME'], ['2027-01-05', 'LATE']])('đợt 2, ngày %s → %s', (date, expected) => {
    expect(narcoticPickupTiming(second!, date)).toBe(expected);
  });
  it('đợt 1 không đòi lý do', () => expect(narcoticPickupTiming(first!, '2026-12-28')).toBe('ON_TIME'));
});
