import { describe, expect, it } from 'vitest';
import {
  antenatalAlerts,
  bmiOf,
  formatAntenatalExamText,
  fundalHeightBandMm,
  gainBandGram,
  isEmptyAntenatalExam,
  recommendedGainGram,
  saveAntenatalExamRequestSchema,
  type AntenatalExamContent,
  type AntenatalMeasures,
} from './antenatal-exam';

const empty: AntenatalExamContent = {
  edema: null, anemia: null, urineProtein: null, hemoglobinGPerL: null, pelvis: null, fundalHeightMm: null, abdominalGirthMm: null,
  fetuses: [{ name: null, heartRate: null, presentation: null, movement: null }],
  counseling: [], counselingNote: '', conclusion: '', birthPrognosis: null, nextVisitNote: '',
};
const normal: AntenatalMeasures = {
  gestationalDays: 34 * 7 + 2, fetusCount: 1, prePregnancyWeightGram: 50_000, heightMm: 1560, weightGram: 61_000, bpSystolic: 112, bpDiastolic: 70,
  urineProtein: 'NEGATIVE', fundalHeightMm: 330, fetalHeartRates: [142],
};
const fields = (m: Partial<AntenatalMeasures>) => antenatalAlerts({ ...normal, ...m }).map((a) => a.field);

describe('mức tăng cân (Quyết định 1139)', () => {
  it('BMI theo ngưỡng IDI & WPRO', () => {
    expect(bmiOf(54_000, 1560)).toBe(22.2);
    expect(bmiOf(null, 1560)).toBeNull();
    expect([18.4, 18.5, 22.9, 23, 24.9, 25].map((b) => recommendedGainGram(b))).toEqual([
      { min: 12_500, max: 18_000 }, { min: 11_500, max: 16_000 }, { min: 11_500, max: 16_000 }, { min: 7_000, max: 11_500 }, { min: 7_000, max: 11_500 }, { min: 5_000, max: 9_000 },
    ]);
  });
  it('khoảng theo tuần: 0 ở đầu, 0,5 đến 2 kg ở tuần 13, tới tổng ở tuần 40, sau đó giữ nguyên', () => {
    const total = { min: 11_500, max: 16_000 };
    expect(gainBandGram(0, total)).toEqual({ min: 0, max: 0 });
    expect(gainBandGram(91, total)).toEqual({ min: 500, max: 2_000 });
    expect(gainBandGram(280, total)).toEqual(total);
    expect(gainBandGram(290, total)).toEqual(total);
  });
  it('bề cao tử cung chỉ xét tuần 20 đến 36', () => {
    expect(fundalHeightBandMm(139)).toBeNull();
    expect(fundalHeightBandMm(140)).toEqual({ min: 170, max: 230 });
    expect(fundalHeightBandMm(36 * 7 + 6)).not.toBeNull();
    expect(fundalHeightBandMm(37 * 7)).toBeNull();
  });
});

describe('cảnh báo', () => {
  it('bình thường thì không có', () => expect(fields({})).toEqual([]));
  it('đúng ngưỡng mới báo', () => {
    expect(fields({ bpSystolic: 139, bpDiastolic: 89 })).toEqual([]);
    expect(fields({ bpSystolic: 140 })).toEqual(['bloodPressure']);
    expect(fields({ bpDiastolic: 90 })).toEqual(['bloodPressure']);
    expect(fields({ urineProtein: 'TRACE' })).toEqual([]);
    expect(fields({ urineProtein: 'PLUS_1' })).toEqual(['urineProtein']);
    expect(fields({ fetalHeartRates: [110, 160] })).toEqual([]);
    expect(fields({ fetalHeartRates: [142, 165] })).toEqual(['fetalHeartRate']);
    expect(fields({ fundalHeightMm: 280 })).toEqual(['fundalHeight']);
    expect(fields({ weightGram: 66_000 })).toEqual(['weightGain']);
    expect(fields({ weightGram: 51_000 })).toEqual(['weightGain']);
  });
  it('chưa đủ số đo hoặc đa thai thì không xét tăng cân và bề cao tử cung', () => {
    const odd = { weightGram: 80_000, fundalHeightMm: 450 };
    expect(fields({ ...odd, fetusCount: 2 })).toEqual([]);
    expect(fields({ ...odd, gestationalDays: null })).toEqual([]);
    expect(fields({ weightGram: 80_000, prePregnancyWeightGram: null })).toEqual([]);
  });
  it('câu và lý do', () => {
    expect(antenatalAlerts({ ...normal, bpSystolic: 144, bpDiastolic: 92, urineProtein: 'PLUS_1' })).toEqual([
      { field: 'bloodPressure', text: 'huyết áp 144/92', hint: 'Từ 140/90' },
      { field: 'urineProtein', text: 'protein niệu 1+', hint: 'Dương tính' },
    ]);
  });
});

describe('phiếu khám thai', () => {
  it('phiếu trống không tính tên thai là thông tin', () => {
    expect(isEmptyAntenatalExam({ ...empty, fetuses: [{ ...empty.fetuses[0]!, name: 'Thai A' }] })).toBe(true);
    expect(isEmptyAntenatalExam({ ...empty, edema: 'NONE' })).toBe(false);
    expect(isEmptyAntenatalExam({ ...empty, fetuses: [{ ...empty.fetuses[0]!, heartRate: 148 }] })).toBe(false);
  });
  it('từ chối số gõ nhầm', () => {
    expect(saveAntenatalExamRequestSchema.safeParse(empty).success).toBe(true);
    expect(saveAntenatalExamRequestSchema.safeParse({ ...empty, fundalHeightMm: 3200 }).success).toBe(false);
    expect(saveAntenatalExamRequestSchema.safeParse({ ...empty, fetuses: [] }).success).toBe(false);
  });
  it('đoạn in vào bệnh án: số ở phiếu thắng số ở sinh hiệu, thiếu thì lấy sinh hiệu', () => {
    const text = formatAntenatalExamText(
      { ...empty, edema: 'NONE', urineProtein: 'NEGATIVE', fetuses: [{ name: null, heartRate: 148, presentation: 'CEPHALIC', movement: 'NORMAL' }], conclusion: 'Thai phát triển bình thường' },
      { urineProtein: 'PLUS_1', fundalHeightMm: 145, abdominalGirthMm: null },
    );
    expect(text).toBe('Khám thai: Phù: không; Protein niệu: âm tính; Bề cao tử cung: 14,5 cm; Thai: tim thai 148 lần/phút, ngôi đầu, cử động bình thường; Kết luận: Thai phát triển bình thường.');
    expect(formatAntenatalExamText(empty, null)).toBe('');
  });
});
