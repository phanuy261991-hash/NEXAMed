import { describe, expect, it } from 'vitest';
import type { PatientVitalTrendItem, PatientVitalTrendResponse } from '@nexamed/shared';
import { inProgressRange, progressRangeStart } from './progress-range';
import { flagOf, formatVitalValue, sampleFlag, summarizeVitalMetric, vitalBand, vitalSamples } from './vital-trend-model';

describe('progressRangeStart', () => {
  it('lùi đúng số tháng; "Tất cả" không giới hạn', () => {
    expect(progressRangeStart('12m', '2026-12-01')).toBe('2025-12-01');
    expect(progressRangeStart('3m', '2026-12-01')).toBe('2026-09-01');
    expect(progressRangeStart('all', '2026-12-01')).toBeNull();
  });
  it('qua năm và cuối tháng ngắn thì lấy ngày cuối tháng', () => {
    expect(progressRangeStart('3m', '2026-02-10')).toBe('2025-11-10');
    expect(progressRangeStart('3m', '2026-05-31')).toBe('2026-02-28');
    expect(progressRangeStart('12m', '2028-02-29')).toBe('2027-02-28');
  });
  it('khoảng gồm cả ngày đầu', () => {
    expect(inProgressRange('2025-12-01', '12m', '2026-12-01')).toBe(true);
    expect(inProgressRange('2025-11-30', '12m', '2026-12-01')).toBe(false);
    expect(inProgressRange('2000-01-01', 'all', '2026-12-01')).toBe(true);
  });
});

const ADULT: PatientVitalTrendResponse['ranges'] = {
  pulse: { low: 60, high: 100 },
  temperatureC: { low: 36, high: 38.5 },
  spo2: { low: 95, high: null },
  bpSystolic: { low: 90, high: 140 },
  bpDiastolic: { low: 60, high: 90 },
};

const item = (over: Partial<PatientVitalTrendItem>): PatientVitalTrendItem => ({
  id: over.id ?? 'v',
  encounterId: 'e',
  measuredAt: '2026-11-30T02:00:00.000Z',
  headCircumferenceMm: null,
  weightGram: null,
  heightMm: null,
  bpSystolic: null,
  bpDiastolic: null,
  temperatureC: null,
  pulse: null,
  spo2: null,
  encounterNo: 'LK1',
  doctorName: 'BS. A',
  ...over,
});

describe('flagOf / sampleFlag', () => {
  it('Cao/Thấp/Bình thường theo dải; ranh giới thuộc dải; không dải thì null', () => {
    expect(flagOf(100, 60, 100)).toBe('NORMAL');
    expect(flagOf(101, 60, 100)).toBe('HIGH');
    expect(flagOf(59, 60, 100)).toBe('LOW');
    expect(flagOf(94, 95, null)).toBe('LOW');
    expect(flagOf(99, 95, null)).toBe('NORMAL');
    expect(flagOf(5, null, null)).toBeNull();
  });
  it('huyết áp: một trong hai số ngoài dải thì bất thường, Cao ưu tiên', () => {
    const s = (a: number, b: number) => ({ id: 'x', encounterId: 'e', date: '2026-01-01', value: a, value2: b, encounterNo: null, doctorName: null });
    expect(sampleFlag('bp', s(130, 84), ADULT)).toBe('NORMAL');
    expect(sampleFlag('bp', s(142, 84), ADULT)).toBe('HIGH');
    expect(sampleFlag('bp', s(130, 55), ADULT)).toBe('LOW');
    expect(sampleFlag('bp', s(85, 95), ADULT)).toBe('HIGH');
  });
  it('trẻ em (không có dải): không đánh giá', () => {
    expect(sampleFlag('pulse', { id: 'x', encounterId: 'e', date: '2026-01-01', value: 140, value2: null, encounterNo: null, doctorName: null }, null)).toBeNull();
    expect(vitalBand('pulse', null)).toBeNull();
  });
});

describe('vitalSamples / summarizeVitalMetric', () => {
  const items = [
    item({ id: 'c', measuredAt: '2026-11-30T02:00:00.000Z', pulse: 78, bpSystolic: 130, bpDiastolic: 84, weightGram: 72_000, heightMm: 1_680 }), // mới nhất trước
    item({ id: 'b', measuredAt: '2026-09-15T02:00:00.000Z', pulse: 88, bpSystolic: 138, bpDiastolic: null, weightGram: 73_500 }),
    item({ id: 'a', measuredAt: '2026-05-23T02:00:00.000Z', pulse: 108, bpSystolic: 142, bpDiastolic: 88, temperatureC: 37.2 }),
  ];
  it('xếp cũ → mới, bỏ lần thiếu giá trị; huyết áp thiếu một số thì bỏ cả lần', () => {
    expect(vitalSamples('pulse', items).map((s) => s.value)).toEqual([108, 88, 78]);
    expect(vitalSamples('bp', items).map((s) => [s.value, s.value2])).toEqual([[142, 88], [130, 84]]);
    expect(vitalSamples('weight', items).map((s) => s.value)).toEqual([73.5, 72]);
    expect(vitalSamples('temperature', items).map((s) => s.value)).toEqual([37.2]);
  });
  it('BMI chỉ tính lượt có cả cân nặng và chiều cao', () => {
    expect(vitalSamples('bmi', items).map((s) => s.value)).toEqual([25.5]);
  });
  it('tóm tắt: số lần, lần gần nhất và cờ của lần đó', () => {
    const s = summarizeVitalMetric('pulse', items, ADULT);
    expect(s.count).toBe(3);
    expect(s.latest?.value).toBe(78);
    expect(s.flag).toBe('NORMAL');
    expect(summarizeVitalMetric('weight', items, ADULT).flag).toBeNull(); // cân nặng không có dải
    expect(summarizeVitalMetric('spo2', items, ADULT)).toEqual({ count: 0, latest: null, flag: null });
  });
  it('định dạng giá trị kiểu Việt', () => {
    expect(formatVitalValue('temperature', { value: 36.7, value2: null })).toBe('36,7');
    expect(formatVitalValue('bp', { value: 130, value2: 84 })).toBe('130/84');
    expect(formatVitalValue('pulse', { value: 78, value2: null })).toBe('78');
  });
});
