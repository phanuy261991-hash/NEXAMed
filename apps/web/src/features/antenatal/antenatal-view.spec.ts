import { describe, expect, it } from 'vitest';
import type { AntenatalExamResponse, AntenatalVisit, AntenatalVitals } from '@nexamed/shared';
import { alertSentence, antenatalAlerts, antenatalDraft, antenatalRows, contentFromDraft, gainAdvice, hasAntenatalErrors, measuresOf, parseMeasure, validateAntenatal, weightText } from './antenatal-view';
import { bloodPressureSeries, fundalHeightChart, weightGainChart } from './progress-model';

const vitals: AntenatalVitals = {
  weightGram: 56_800, heightMm: 1560, bpSystolic: 144, bpDiastolic: 92, pulse: 82, urineProtein: 'PLUS_1', fundalHeightMm: 140, abdominalGirthMm: null, measuredAt: '2026-12-28T01:22:00.000Z', byName: 'Lê Thị Thu',
};
const pregnancy: NonNullable<AntenatalExamResponse['pregnancy']> = { careEpisodeId: 'e', gestationalDays: 117, fetusCount: 1, fetusNames: [], prePregnancyWeightGram: 54_000 };
const context = { gestationalDays: 117, fetusCount: 1, prePregnancyWeightGram: 54_000, heightMm: 1560 };

describe('soạn phiếu khám thai', () => {
  it('số thập phân nhận dấu phẩy và dấu chấm', () => {
    expect([parseMeasure('56,8', 1000), parseMeasure(' 56.8 ', 1000), parseMeasure('', 10), parseMeasure('5a', 10)]).toEqual([56_800, 56_800, null, Number.NaN]);
  });
  it('phiếu mới điền sẵn số điều dưỡng ghi, phiếu đã lưu giữ số của bác sĩ', () => {
    const draft = antenatalDraft({ item: null, vitals, pregnancy });
    expect(draft).toMatchObject({ urineProtein: 'PLUS_1', fundalHeight: '14', abdominalGirth: '', prePregnancyWeight: '54', fetuses: [{ name: null }] });
    const content = contentFromDraft({ ...draft, urineProtein: 'NEGATIVE', hemoglobin: '11,8' });
    expect(content).toMatchObject({ urineProtein: 'NEGATIVE', hemoglobinGPerL: 118, fundalHeightMm: 140 });
    const item = { ...content, id: 'x', signedAt: null, amendmentReason: null, version: 1 };
    expect(contentFromDraft(antenatalDraft({ item, vitals, pregnancy }))).toEqual(content);
  });
  it('đổi số thai thì phiếu có đúng số dòng, tên theo hồ sơ', () => {
    expect(antenatalDraft({ item: null, vitals: null, pregnancy: { ...pregnancy, fetusCount: 2, fetusNames: ['Thai A', 'Thai B'] } }).fetuses.map((f) => f.name)).toEqual(['Thai A', 'Thai B']);
  });
  it('báo ô gõ nhầm', () => {
    const draft = antenatalDraft({ item: null, vitals, pregnancy });
    expect(hasAntenatalErrors(validateAntenatal(draft))).toBe(false);
    expect(validateAntenatal({ ...draft, fundalHeight: '320' }).fundalHeight).toBe('Từ 1 đến 60 cm.');
    expect(hasAntenatalErrors(validateAntenatal({ ...draft, fetuses: [{ ...draft.fetuses[0]!, heartRate: '14x' }] }))).toBe(true);
  });
});

describe('hiển thị', () => {
  it('câu cảnh báo và dòng đỏ', () => {
    const alerts = antenatalAlerts(measuresOf(null, vitals, context));
    expect(alertSentence(alerts)).toBe('Huyết áp 144/92, protein niệu 1+. Xem lại mức nguy cơ thai kỳ.');
    const rows = antenatalRows(null, vitals, context);
    expect(rows.map((r) => [r.label, r.value, r.alert])).toEqual([
      ['Cân nặng', '56,8 kg, tăng 2,8 kg', false],
      ['Huyết áp', '144/92 mmHg', true],
      ['Protein niệu', '1+', true],
      ['Bề cao tử cung', '14 cm', false],
    ]);
  });
  it('lời khuyên tăng cân; đa thai chỉ nói BMI', () => {
    expect(gainAdvice(54_000, 1560, 1)).toBe('BMI trước mang thai 22,2. Cả thai kỳ nên tăng 11,5 đến 16 kg.');
    expect(gainAdvice(54_000, 1560, 2)).toBe('BMI trước mang thai 22,2.');
    expect(gainAdvice(null, 1560, 1)).toBeNull();
    expect(weightText(53_000, 54_000)).toBe('53,0 kg, giảm 1,0 kg');
  });
});

describe('biểu đồ diễn biến', () => {
  const visit = (gestationalDays: number | null, v: Partial<AntenatalVitals>): AntenatalVisit => ({ encounterId: String(gestationalDays), visitOn: '2026-12-28', gestationalDays, doctorName: null, exam: null, vitals: { ...vitals, ...v } });
  const items = [visit(240, { weightGram: 68_800, fundalHeightMm: 320 }), visit(117, {}), visit(null, {})];
  const data = { items, fetusCount: 1, prePregnancyWeightGram: 54_000, heightMm: 1560 };

  it('xếp theo tuần tăng dần, bỏ lần chưa rõ tuổi thai, đánh dấu điểm vượt mức', () => {
    const gain = weightGainChart(data)!;
    expect(gain.series[0]!.points.map((p) => [Math.round(p.week * 10) / 10, p.value, p.alert])).toEqual([[16.7, 2.8, false], [34.3, 14.8, true]]);
    expect(gain.band?.at(-1)).toEqual({ week: 42, low: 11.5, high: 16 });
    expect(bloodPressureSeries(items)!.series.map((s) => s.points.length)).toEqual([2, 2]);
    expect(fundalHeightChart(data)!.band).toHaveLength(2);
  });
  it('trục giãn ra khi số đo vượt khung, thiếu dữ liệu thì không vẽ', () => {
    expect(weightGainChart({ ...data, items: [visit(240, { weightGram: 76_000 })] })!.max).toBeGreaterThanOrEqual(22);
    expect(weightGainChart({ ...data, items: [visit(80, { weightGram: 51_000 })] })!.min).toBe(-3);
    expect(weightGainChart({ ...data, prePregnancyWeightGram: null })).toBeNull();
    expect(weightGainChart({ ...data, fetusCount: 2 })!.band).toBeUndefined();
    expect(bloodPressureSeries([])).toBeNull();
  });
});
