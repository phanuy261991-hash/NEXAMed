import { describe, expect, it } from 'vitest';
import { GROWTH_CURVE_Z_LEVELS } from '@nexamed/shared';
import { assessGrowth, isImplausibleZ } from './growth-assessment';
import { computeGrowthAge, daysBetweenDates, isCorrectionApplicable } from './growth-age';
import { computeZScore, lookupLms, percentileFromZ, valueAtZ } from './growth-z-score';
import { buildReferenceCurve, evaluateGrowthMeasurement } from './evaluate-growth-measurement';
import { selectAgeTable, selectLengthHeightTable } from './who-tables';
import * as W05 from './who-lms/who-0-5.generated';
import * as W519 from './who-lms/who-5-19.generated';

// Mốc đối chiếu bảng WHO gốc: docs/product/who-growth-data-sources.md (đã kiểm 09/12/2026).
describe('dữ liệu LMS WHO sinh từ bảng gốc', () => {
  it('đủ dòng và đúng khoá mỗi bảng', () => {
    const rows = (t: { lms: readonly number[] }) => t.lms.length / 3;
    for (const t of [W05.WFA_BOYS, W05.WFA_GIRLS, W05.LHFA_BOYS, W05.LHFA_GIRLS, W05.HCFA_BOYS, W05.HCFA_GIRLS, W05.BFA_BOYS, W05.BFA_GIRLS]) {
      expect(t.start).toBe(0);
      expect(rows(t)).toBe(1857);
    }
    for (const t of [W05.WFL_BOYS, W05.WFL_GIRLS]) expect([t.start, rows(t)]).toEqual([45, 651]);
    for (const t of [W05.WFH_BOYS, W05.WFH_GIRLS]) expect([t.start, rows(t)]).toEqual([65, 551]);
    for (const t of [W519.BMI_BOYS, W519.BMI_GIRLS, W519.HFA_BOYS, W519.HFA_GIRLS]) expect([t.start, rows(t)]).toEqual([61, 168]);
    for (const t of [W519.WFA_5_10_BOYS, W519.WFA_5_10_GIRLS]) expect([t.start, rows(t)]).toEqual([61, 60]);
  });

  it('khớp các mốc bảng công bố', () => {
    expect(lookupLms(W05.WFA_BOYS, 0)?.m).toBeCloseTo(3.3464, 4);
    expect(valueAtZ(lookupLms(W05.WFA_BOYS, 0)!, -2)).toBeCloseTo(2.459, 2);
    expect(valueAtZ(lookupLms(W05.WFA_BOYS, 1856)!, -2)).toBeCloseTo(14.175, 2);
    expect(lookupLms(W05.HCFA_BOYS, 0)?.m).toBeCloseTo(34.4618, 4);
    // Tệp cân nặng/tuổi 5–10 tuổi tên `hfa-` nhưng nội dung đúng là cân nặng/tuổi.
    expect(lookupLms(W519.WFA_5_10_BOYS, 61)?.m).toBeCloseTo(18.5057, 4);
  });
});

describe('Z-score, SD, phân vị', () => {
  const lms = lookupLms(W05.WFA_BOYS, 0)!;

  it('Z = 0 tại M và đảo ngược đúng với SD', () => {
    expect(computeZScore(lms, lms.m, true)).toBeCloseTo(0, 6);
    for (const z of [-3, -2, -1, 1, 2, 3]) expect(computeZScore(lms, valueAtZ(lms, z), true)).toBeCloseTo(z, 5);
  });

  it('|Z| > 3 dùng công thức hiệu chỉnh theo SD3–SD2 khi bật, Z thô khi tắt', () => {
    const sd3 = valueAtZ(lms, 3);
    const sd2 = valueAtZ(lms, 2);
    const x = sd3 + 1;
    expect(computeZScore(lms, x, true)).toBeCloseTo(3 + 1 / (sd3 - sd2), 6);
    expect(computeZScore(lms, x, false)).not.toBeCloseTo(computeZScore(lms, x, true)!, 2);
    const sdNeg3 = valueAtZ(lms, -3);
    const sdNeg2 = valueAtZ(lms, -2);
    expect(computeZScore(lms, sdNeg3 - 0.5, true)).toBeCloseTo(-3 - 0.5 / (sdNeg2 - sdNeg3), 6);
  });

  it('số đo không dương → null', () => {
    expect(computeZScore(lms, 0, true)).toBeNull();
    expect(computeZScore(lms, -1, true)).toBeNull();
  });

  it('nội suy giữa hai dòng, ngoài bảng → null', () => {
    const a = lookupLms(W05.WFA_BOYS, 10)!;
    const b = lookupLms(W05.WFA_BOYS, 11)!;
    expect(lookupLms(W05.WFA_BOYS, 10.5)!.m).toBeCloseTo((a.m + b.m) / 2, 6);
    expect(lookupLms(W05.WFA_BOYS, -1)).toBeNull();
    expect(lookupLms(W05.WFA_BOYS, 1857)).toBeNull();
  });

  it('phân vị theo phân phối chuẩn', () => {
    expect(percentileFromZ(0)).toBeCloseTo(50, 5);
    expect(percentileFromZ(1.96)).toBeCloseTo(97.5, 1);
    expect(percentileFromZ(-2)).toBeCloseTo(2.275, 2);
  });
});

describe('tuổi và tuổi hiệu chỉnh', () => {
  it('số ngày giữa hai ngày lịch', () => {
    expect(daysBetweenDates('2026-01-01', '2026-01-31')).toBe(30);
    expect(daysBetweenDates('2024-02-28', '2024-03-01')).toBe(2);
    expect(daysBetweenDates('2026-02-01', '2026-01-01')).toBe(-31);
  });

  it('sinh non (32 tuần) trừ 56 ngày khi còn trong 24 tháng', () => {
    const age = computeGrowthAge('2026-01-01', '2026-05-14', 32);
    expect(age).toEqual({ chronologicalDays: 133, effectiveDays: 77, corrected: true, correctionDays: 56 });
    expect(isCorrectionApplicable('2026-01-01', '2026-05-14', 32)).toBe(true);
  });

  it('đủ tháng (≥ 37 tuần) hoặc không rõ tuổi thai thì không hiệu chỉnh', () => {
    expect(computeGrowthAge('2026-01-01', '2026-05-14', 37).corrected).toBe(false);
    expect(computeGrowthAge('2026-01-01', '2026-05-14', 40).effectiveDays).toBe(133);
    expect(computeGrowthAge('2026-01-01', '2026-05-14', null).corrected).toBe(false);
    expect(computeGrowthAge('2026-01-01', '2026-05-14', undefined).corrected).toBe(false);
  });

  it('quá 24 tháng hoặc người dùng chọn tuổi thực thì giữ tuổi thực', () => {
    expect(computeGrowthAge('2024-01-01', '2026-06-01', 30).corrected).toBe(false);
    expect(computeGrowthAge('2026-01-01', '2026-05-14', 32, false)).toEqual({ chronologicalDays: 133, effectiveDays: 133, corrected: false, correctionDays: 0 });
  });

  it('tuổi hiệu chỉnh âm (chưa tới ngày dự sinh) hoặc đo trước ngày sinh → không tính', () => {
    expect(computeGrowthAge('2026-01-01', '2026-02-20', 28).effectiveDays).toBeNull();
    expect(computeGrowthAge('2026-01-01', '2025-12-31', null).effectiveDays).toBeNull();
    expect(computeGrowthAge('không-phải-ngày', '2026-01-01', null).effectiveDays).toBeNull();
  });
});

describe('chọn bảng', () => {
  it('đổi sang bảng 5–19 tuổi sau ngày 1856', () => {
    expect(selectAgeTable('LENGTH_HEIGHT_FOR_AGE', 'male', 1856)?.band).toBe('0-5');
    const next = selectAgeTable('LENGTH_HEIGHT_FOR_AGE', 'male', 1857);
    expect(next?.band).toBe('5-19');
    expect(next?.key).toBeGreaterThanOrEqual(61);
  });

  it('vòng đầu chỉ có đến 5 tuổi, cân nặng/tuổi đến 10 tuổi, BMI và chiều cao đến 19 tuổi', () => {
    expect(selectAgeTable('HEAD_CIRCUMFERENCE_FOR_AGE', 'female', 2000)).toBeNull();
    expect(selectAgeTable('WEIGHT_FOR_AGE', 'female', 119 * 30.4375)).not.toBeNull();
    expect(selectAgeTable('WEIGHT_FOR_AGE', 'female', 121 * 30.4375)).toBeNull();
    expect(selectAgeTable('BMI_FOR_AGE', 'female', 227 * 30.4375)).not.toBeNull();
    expect(selectAgeTable('LENGTH_HEIGHT_FOR_AGE', 'male', 229 * 30.4375)).toBeNull();
    expect(selectAgeTable('WEIGHT_FOR_LENGTH_HEIGHT', 'male', 100)).toBeNull();
  });

  it('tư thế đo suy theo tuổi: dưới 24 tháng bảng chiều dài, từ 24 tháng bảng chiều cao', () => {
    expect(selectLengthHeightTable('male', 729)?.lying).toBe(true);
    expect(selectLengthHeightTable('male', 731)?.lying).toBe(false);
    expect(selectLengthHeightTable('male', 1900)).toBeNull();
  });
});

describe('đánh giá một lần đo', () => {
  it('sơ sinh nam đúng chuẩn WHO → mọi chỉ số bình thường, Z ≈ 0', () => {
    const r = evaluateGrowthMeasurement({ sex: 'male', dob: '2026-01-01', measuredOn: '2026-01-01', weightGram: 3346, headCircumferenceMm: 345 });
    expect(r.results.WEIGHT_FOR_AGE?.z).toBeCloseTo(0, 1);
    expect(r.results.WEIGHT_FOR_AGE?.label).toBe('Bình thường');
    expect(r.results.HEAD_CIRCUMFERENCE_FOR_AGE?.tone).toBe('normal');
    expect(r.results.LENGTH_HEIGHT_FOR_AGE).toBeUndefined();
    expect(r.bmi).toBeNull();
  });

  it('thiếu số đo thì bỏ chỉ số đó; có cân nặng + chiều cao thì có BMI và cân nặng/chiều dài', () => {
    const r = evaluateGrowthMeasurement({ sex: 'female', dob: '2025-06-01', measuredOn: '2026-06-01', weightGram: 9000, heightMm: 740 });
    expect(r.bmi).toBeCloseTo(9 / 0.74 ** 2, 6);
    expect(Object.keys(r.results).sort()).toEqual(['BMI_FOR_AGE', 'LENGTH_HEIGHT_FOR_AGE', 'WEIGHT_FOR_AGE', 'WEIGHT_FOR_LENGTH_HEIGHT']);
    expect(r.results.WEIGHT_FOR_LENGTH_HEIGHT?.lying).toBe(true);
    expect(r.results.HEAD_CIRCUMFERENCE_FOR_AGE).toBeUndefined();
  });

  it('bé sinh non dùng tuổi hiệu chỉnh: cùng số đo cho Z cao hơn tuổi thực', () => {
    const base = { sex: 'male' as const, dob: '2026-01-01', measuredOn: '2026-05-14', gestationalAgeWeeks: 32, weightGram: 5000 };
    const corrected = evaluateGrowthMeasurement(base);
    const chrono = evaluateGrowthMeasurement({ ...base, useCorrectedAge: false });
    expect(corrected.age.corrected).toBe(true);
    expect(chrono.age.corrected).toBe(false);
    expect(corrected.results.WEIGHT_FOR_AGE!.z).toBeGreaterThan(chrono.results.WEIGHT_FOR_AGE!.z);
  });

  it('chưa tới ngày dự sinh (tuổi hiệu chỉnh âm) → không có chỉ số nào', () => {
    const r = evaluateGrowthMeasurement({ sex: 'male', dob: '2026-01-01', measuredOn: '2026-02-20', gestationalAgeWeeks: 28, weightGram: 2000 });
    expect(r.results).toEqual({});
    expect(r.age.effectiveDays).toBeNull();
  });

  it('trẻ 5–19 tuổi: chiều cao, BMI (và cân nặng/tuổi đến 10 tuổi), không có vòng đầu và cân nặng/chiều cao', () => {
    const young = evaluateGrowthMeasurement({ sex: 'male', dob: '2018-01-01', measuredOn: '2026-01-01', weightGram: 26000, heightMm: 1280, headCircumferenceMm: 520 });
    expect(Object.keys(young.results).sort()).toEqual(['BMI_FOR_AGE', 'LENGTH_HEIGHT_FOR_AGE', 'WEIGHT_FOR_AGE']);
    expect(young.results.BMI_FOR_AGE?.band).toBe('5-19');
    const teen = evaluateGrowthMeasurement({ sex: 'female', dob: '2012-01-01', measuredOn: '2026-01-01', weightGram: 48000, heightMm: 1560 });
    expect(Object.keys(teen.results).sort()).toEqual(['BMI_FOR_AGE', 'LENGTH_HEIGHT_FOR_AGE']);
  });

  it('số đo không thể xảy ra bị cờ (vẫn tính Z)', () => {
    const r = evaluateGrowthMeasurement({ sex: 'male', dob: '2026-01-01', measuredOn: '2026-01-01', weightGram: 30000 });
    expect(r.results.WEIGHT_FOR_AGE?.implausible).toBe(true);
    expect(r.results.WEIGHT_FOR_AGE?.z).toBeGreaterThan(5);
  });

  it('nhãn và màu theo số đo thật: bé trai 12 tháng', () => {
    const at = (weightGram: number) => evaluateGrowthMeasurement({ sex: 'male', dob: '2025-01-01', measuredOn: '2026-01-01', weightGram }).results.WEIGHT_FOR_AGE!;
    expect(at(7200)).toMatchObject({ label: 'Nhẹ cân', tone: 'warning' });
    expect(at(6500)).toMatchObject({ label: 'Nhẹ cân nặng', tone: 'danger' });
    expect(at(9600).tone).toBe('normal');
  });
});

describe('nhãn WHO', () => {
  it('cân nặng/tuổi', () => {
    expect(assessGrowth('WEIGHT_FOR_AGE', '0-5', -3.1)).toEqual({ label: 'Nhẹ cân nặng', tone: 'danger' });
    expect(assessGrowth('WEIGHT_FOR_AGE', '0-5', -2.1)).toEqual({ label: 'Nhẹ cân', tone: 'warning' });
    expect(assessGrowth('WEIGHT_FOR_AGE', '0-5', 2.1)).toEqual({ label: 'Cân nặng cao', tone: 'warning' });
    expect(assessGrowth('WEIGHT_FOR_AGE', '5-19', 2.5).tone).toBe('normal');
    expect(assessGrowth('WEIGHT_FOR_AGE', '0-5', -2).label).toBe('Bình thường');
  });
  it('chiều dài–cao/tuổi', () => {
    expect(assessGrowth('LENGTH_HEIGHT_FOR_AGE', '0-5', -3.5).label).toBe('Thấp còi nặng');
    expect(assessGrowth('LENGTH_HEIGHT_FOR_AGE', '5-19', -2.5).label).toBe('Thấp còi');
    expect(assessGrowth('LENGTH_HEIGHT_FOR_AGE', '0-5', 3.5).label).toBe('Rất cao');
    expect(assessGrowth('LENGTH_HEIGHT_FOR_AGE', '5-19', 3.5).label).toBe('Bình thường');
  });
  it('BMI/tuổi và cân nặng/chiều dài–cao: 0–5 tuổi khác 5–19 tuổi', () => {
    for (const ind of ['BMI_FOR_AGE', 'WEIGHT_FOR_LENGTH_HEIGHT'] as const) {
      expect(assessGrowth(ind, '0-5', 1.5).label).toBe('Nguy cơ thừa cân');
      expect(assessGrowth(ind, '0-5', 2.5).label).toBe('Thừa cân');
      expect(assessGrowth(ind, '0-5', 3.5)).toEqual({ label: 'Béo phì', tone: 'danger' });
      expect(assessGrowth(ind, '5-19', 1.5).label).toBe('Thừa cân');
      expect(assessGrowth(ind, '5-19', 2.5)).toEqual({ label: 'Béo phì', tone: 'danger' });
      expect(assessGrowth(ind, '5-19', -2.5).label).toBe('Gầy còm');
      expect(assessGrowth(ind, '5-19', -3.5)).toEqual({ label: 'Gầy còm nặng', tone: 'danger' });
    }
  });
  it('vòng đầu chỉ ghi mốc SD, không đặt tên bệnh', () => {
    expect(assessGrowth('HEAD_CIRCUMFERENCE_FOR_AGE', '0-5', -2.5).label).toBe('Dưới −2 SD');
    expect(assessGrowth('HEAD_CIRCUMFERENCE_FOR_AGE', '0-5', -3.5).label).toBe('Dưới −3 SD');
    expect(assessGrowth('HEAD_CIRCUMFERENCE_FOR_AGE', '0-5', 2.5).label).toBe('Trên +2 SD');
    expect(assessGrowth('HEAD_CIRCUMFERENCE_FOR_AGE', '0-5', 3.5).label).toBe('Trên +3 SD');
  });
  it('ngưỡng "không thể xảy ra" của WHO', () => {
    expect(isImplausibleZ('WEIGHT_FOR_AGE', -6.1)).toBe(true);
    expect(isImplausibleZ('WEIGHT_FOR_AGE', 5.1)).toBe(true);
    expect(isImplausibleZ('WEIGHT_FOR_AGE', 4.9)).toBe(false);
    expect(isImplausibleZ('LENGTH_HEIGHT_FOR_AGE', 6.1)).toBe(true);
    expect(isImplausibleZ('BMI_FOR_AGE', -5.1)).toBe(true);
  });
});

describe('đường tham chiếu', () => {
  it('theo tháng tuổi: 5 đường tăng dần, đường giữa là M', () => {
    const pts = buildReferenceCurve('WEIGHT_FOR_AGE', 'male', { kind: 'age', fromMonths: 0, toMonths: 24, stepMonths: 1 });
    expect(pts).toHaveLength(25);
    expect(pts[0]!.values).toHaveLength(GROWTH_CURVE_Z_LEVELS.length);
    expect(pts[0]!.values[2]).toBeCloseTo(3.346, 2);
    for (const p of pts) expect([...p.values].sort((a, b) => a - b)).toEqual(p.values);
  });
  it('theo chiều dài–cao cho cân nặng/chiều dài–cao; dải tuổi ngoài bảng bị bỏ', () => {
    const lying = buildReferenceCurve('WEIGHT_FOR_LENGTH_HEIGHT', 'female', { kind: 'length', fromCm: 45, toCm: 110, stepCm: 1, lying: true });
    expect(lying).toHaveLength(66);
    const standing = buildReferenceCurve('WEIGHT_FOR_LENGTH_HEIGHT', 'female', { kind: 'length', fromCm: 60, toCm: 120, stepCm: 1, lying: false });
    expect(standing[0]!.x).toBe(65);
    expect(buildReferenceCurve('HEAD_CIRCUMFERENCE_FOR_AGE', 'male', { kind: 'age', fromMonths: 70, toMonths: 80, stepMonths: 1 })).toEqual([]);
    expect(buildReferenceCurve('WEIGHT_FOR_AGE', 'male', { kind: 'age', fromMonths: 0, toMonths: 12, stepMonths: 0 })).toEqual([]);
  });
});
