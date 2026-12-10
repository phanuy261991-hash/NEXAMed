import { describe, expect, it } from 'vitest';
import type { GrowthIndicator, GrowthIndicatorResult, GrowthMeasurement } from '@nexamed/shared';
import { BAND_0_5_MAX_DAYS, buildCards, buildChartPlan, buildTableRows, defaultBand, indicatorNames, itemsInBand, measurementBand, summarizeCards } from './growth-model';

function result(indicator: GrowthIndicator, over: Partial<GrowthIndicatorResult> = {}): GrowthIndicatorResult {
  return { indicator, value: 8.45, z: -0.3, percentile: 38, label: 'Bình thường', tone: 'normal', implausible: false, band: '0-5', ...over };
}

function measurement(over: Partial<GrowthMeasurement> = {}): GrowthMeasurement {
  return {
    vitalSignId: '00000000-0000-4000-8000-000000000001',
    encounterId: '00000000-0000-4000-8000-0000000000e1',
    encounterNo: 'E1',
    branchId: '00000000-0000-4000-8000-0000000000b1',
    branchName: 'Chi nhánh 1',
    measuredAt: '2026-12-08T03:00:00.000Z',
    measuredOn: '2026-12-08',
    weightGram: 8450,
    heightMm: 720,
    headCircumferenceMm: 450,
    bmi: 16.3,
    age: { chronologicalDays: 365, effectiveDays: 365, corrected: false, correctionDays: 0 },
    results: { WEIGHT_FOR_AGE: result('WEIGHT_FOR_AGE') },
    ...over,
  };
}

describe('growth-model', () => {
  it('dải bảng theo tuổi tra bảng: quá 1856 ngày dùng 5–19 tuổi', () => {
    expect(measurementBand(measurement())).toBe('0-5');
    expect(measurementBand(measurement({ age: { chronologicalDays: 1857, effectiveDays: BAND_0_5_MAX_DAYS + 1, corrected: false, correctionDays: 0 } }))).toBe('5-19');
    expect(measurementBand(measurement({ age: { chronologicalDays: 10, effectiveDays: null, corrected: true, correctionDays: 30 } }))).toBe('0-5');
  });

  it('dải mặc định theo lần đo mới nhất, chưa có số đo thì theo tuổi hiện tại', () => {
    expect(defaultBand([], 3)).toBe('0-5');
    expect(defaultBand([], 7)).toBe('5-19');
    expect(defaultBand([measurement({ age: { chronologicalDays: 2500, effectiveDays: 2500, corrected: false, correctionDays: 0 } })], 3)).toBe('5-19');
    expect(itemsInBand([measurement()], '5-19')).toEqual([]);
  });

  it('tên chỉ số đổi "chiều dài" thành "chiều cao" ở dải 5–19', () => {
    expect(indicatorNames('LENGTH_HEIGHT_FOR_AGE', '0-5').name).toBe('Chiều dài / tuổi');
    expect(indicatorNames('LENGTH_HEIGHT_FOR_AGE', '5-19').name).toBe('Chiều cao / tuổi');
  });

  it('thẻ chỉ số: 5 thẻ ở 0–5 tuổi, 3 thẻ ở 5–19 tuổi, thiếu thì nêu lý do', () => {
    const cards = buildCards(measurement({ heightMm: null }), '0-5', null);
    expect(cards).toHaveLength(5);
    expect(cards[0]!.result?.z).toBe(-0.3);
    const length = cards.find((c) => c.indicator === 'LENGTH_HEIGHT_FOR_AGE')!;
    expect(length.result).toBeNull();
    expect(length.missingReason).toBe('Chưa có số đo');
    expect(length.notApplicable).toBe(false);
    expect(buildCards(measurement(), '5-19', null)).toHaveLength(3);
    expect(buildCards(null, '0-5', null).every((c) => c.result === null && c.missingReason === 'Chưa có số đo')).toBe(true);
  });

  it('cân nặng/chiều dài ngoài khoảng WHO là "không áp dụng" kèm lý do', () => {
    const card = buildCards(measurement({ heightMm: 1300, age: { chronologicalDays: 1500, effectiveDays: 1500, corrected: false, correctionDays: 0 } }), '0-5', null).find((c) => c.indicator === 'WEIGHT_FOR_LENGTH_HEIGHT')!;
    expect(card.notApplicable).toBe(true);
    expect(card.missingReason).toContain('ngoài chuẩn WHO (65–120 cm)');
  });

  it('thẻ cho bé sinh non mang Z theo tuổi thực để so sánh', () => {
    const corrected = measurement({ age: { chronologicalDays: 200, effectiveDays: 150, corrected: true, correctionDays: 50 }, results: { WEIGHT_FOR_AGE: result('WEIGHT_FOR_AGE', { z: -0.3 }) } });
    const chronological = measurement({ results: { WEIGHT_FOR_AGE: result('WEIGHT_FOR_AGE', { z: -2 }) } });
    expect(buildCards(corrected, '0-5', chronological)[0]!.chronologicalZ).toBe(-2);
    expect(buildCards(measurement(), '0-5', chronological)[0]!.chronologicalZ).toBeNull();
  });

  it('tóm tắt khung màn khám: mức nặng nhất thắng, nhận biết số đo bất khả thi', () => {
    expect(summarizeCards([result('WEIGHT_FOR_AGE')])).toMatchObject({ tone: 'normal', flagged: [] });
    const sum = summarizeCards([result('WEIGHT_FOR_AGE', { tone: 'warning' }), result('BMI_FOR_AGE', { tone: 'danger', implausible: true })]);
    expect(sum.tone).toBe('danger');
    expect(sum.flagged).toHaveLength(2);
    expect(sum.implausible).toBe(true);
  });

  it('biểu đồ theo tuổi: trục 0–60 tháng, đổi sang 0–24 tháng khi mọi điểm nhỏ và đang hiệu chỉnh', () => {
    const plan = buildChartPlan({ indicator: 'WEIGHT_FOR_AGE', band: '0-5', sex: 'male', items: [measurement()], corrected: true, dob: '2025-12-08' });
    expect(plan.xMax).toBe(60);
    expect(plan.referenceQuery).toMatchObject({ kind: 'age', fromMonths: 0, toMonths: 60 });
    expect(plan.points[0]!.x).toBeCloseTo(12, 1);
    const preterm = buildChartPlan({
      indicator: 'WEIGHT_FOR_AGE',
      band: '0-5',
      sex: 'female',
      items: [measurement({ age: { chronologicalDays: 200, effectiveDays: 150, corrected: true, correctionDays: 50 } })],
      corrected: true,
      dob: '2026-05-22',
    });
    expect(preterm.xMax).toBe(24);
    expect(preterm.title).toContain('hiệu chỉnh');
  });

  it('biểu đồ 5–19 tuổi hiện trục theo năm', () => {
    const plan = buildChartPlan({ indicator: 'BMI_FOR_AGE', band: '5-19', sex: 'female', items: [], corrected: false, dob: '2015-01-01' });
    expect(plan.xMin).toBe(60);
    expect(plan.xMax).toBe(228);
    expect(plan.ticks.map((t) => t.label)).toEqual(['5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', '18', '19']);
  });

  it('cân nặng/chiều dài dùng trục chiều dài: nằm 45–110, đứng 65–120', () => {
    const lying = buildChartPlan({
      indicator: 'WEIGHT_FOR_LENGTH_HEIGHT',
      band: '0-5',
      sex: 'male',
      items: [measurement({ results: { WEIGHT_FOR_LENGTH_HEIGHT: result('WEIGHT_FOR_LENGTH_HEIGHT', { lying: true }) } })],
      corrected: true,
      dob: '2025-12-08',
    });
    expect(lying.referenceQuery).toMatchObject({ kind: 'length', fromCm: 45, toCm: 110, lying: 'true' });
    expect(lying.points[0]!.x).toBe(72);
    const standing = buildChartPlan({ indicator: 'WEIGHT_FOR_LENGTH_HEIGHT', band: '0-5', sex: 'male', items: [], corrected: true, dob: '2022-01-01' });
    expect(standing.xLabel).toContain('nằm');
  });

  it('dòng bảng: tuổi, ghi chú hiệu chỉnh, ô Z theo dải', () => {
    const rows = buildTableRows(
      [measurement({ measuredOn: '2026-12-08', age: { chronologicalDays: 200, effectiveDays: 150, corrected: true, correctionDays: 50 }, results: { WEIGHT_FOR_AGE: result('WEIGHT_FOR_AGE', { z: -2.04, tone: 'warning' }) } })],
      '0-5',
      '2026-05-22',
    );
    const row = rows[0]!;
    expect(row.age).toBe('6 tháng 16 ngày');
    expect(row.ageNote).toMatch(/^hiệu chỉnh /);
    expect(row.weight).toBe('8,45');
    expect(row.length).toBe('72,0');
    expect(row.zs).toHaveLength(5);
    expect(row.zs[0]).toEqual({ indicator: 'WEIGHT_FOR_AGE', text: '−2,0', tone: 'warning' });
    expect(row.zs[1]).toEqual({ indicator: 'LENGTH_HEIGHT_FOR_AGE', text: '—', tone: null });
  });

  it('chưa đến ngày dự sinh: ghi chú WHO chưa có chuẩn', () => {
    const [row] = buildTableRows([measurement({ age: { chronologicalDays: 10, effectiveDays: null, corrected: true, correctionDays: 30 }, results: {} })], '0-5', '2026-11-28');
    expect(row!.ageNote).toBe('trước 40 tuần hiệu chỉnh, WHO chưa có chuẩn');
  });
});
