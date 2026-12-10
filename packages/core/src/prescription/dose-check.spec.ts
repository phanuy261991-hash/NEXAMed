import { describe, expect, it } from 'vitest';
import { evaluateDoseCheck, findOverlappingDoseRules, formatDoseAge, formatDoseNumber, isAgeInRule, matchDoseRule, type DoseCheckLine, type DoseCheckPatient, type DoseRule } from './dose-check';

const rule = (patch: Partial<DoseRule>): DoseRule => ({
  id: 'r1',
  label: 'Trẻ nhỏ',
  ageFrom: null,
  ageTo: null,
  weightFromKg: null,
  weightToKg: null,
  kind: 'PER_KG_PER_DOSE',
  doseLow: null,
  doseHigh: null,
  dosesPerDayMin: null,
  dosesPerDayMax: null,
  minIntervalHours: null,
  maxPerDoseMg: null,
  maxPerDay: null,
  ...patch,
});

/** Paracetamol 120 mg/5 mL = 24 mg mỗi mL, bước 0,1 mL. */
const paracetamolLine = (amounts: number[], lineKey = 'l1'): DoseCheckLine => ({
  lineKey,
  drugId: 'para',
  drugName: 'Paracetamol 120 mg/5 mL',
  mgPerDoseUnit: 24,
  doseUnitName: 'mL',
  doseStep: 0.1,
  doseAmounts: amounts,
  dailyKnown: true,
});

const toddlerRule = rule({
  id: 'toddler',
  ageFrom: { value: 1, unit: 'MONTH' },
  ageTo: { value: 12, unit: 'YEAR' },
  doseLow: 10,
  doseHigh: 15,
  dosesPerDayMax: 4,
  minIntervalHours: 4,
  maxPerDay: 60,
});

// Bé trai 18 tháng, 11,3 kg đo hôm nay (đúng ví dụ trong mockup N3).
const patient: DoseCheckPatient = { dob: '2025-06-10', asOf: '2026-12-10', weightKg: 11.3, weightMeasuredOn: '2026-12-10' };

describe('tuổi theo lịch', () => {
  it('khoảng tuổi nửa mở [từ, đến): đủ 1 tháng vào, đủ 12 tuổi ra', () => {
    const r = rule({ ageFrom: { value: 1, unit: 'MONTH' }, ageTo: { value: 12, unit: 'YEAR' } });
    expect(isAgeInRule(r, '2026-01-10', '2026-02-09')).toBe(false);
    expect(isAgeInRule(r, '2026-01-10', '2026-02-10')).toBe(true);
    expect(isAgeInRule(r, '2014-12-10', '2026-12-09')).toBe(true);
    expect(isAgeInRule(r, '2014-12-10', '2026-12-10')).toBe(false);
  });

  it('sinh ngày 31: cộng tháng kẹp cuối tháng, không nhảy sang tháng sau', () => {
    const r = rule({ ageFrom: { value: 1, unit: 'MONTH' } });
    expect(isAgeInRule(r, '2026-01-31', '2026-02-27')).toBe(false);
    expect(isAgeInRule(r, '2026-01-31', '2026-02-28')).toBe(true);
  });

  it('chữ tuổi: ngày, tháng, tuổi', () => {
    expect(formatDoseAge('2026-12-01', '2026-12-10')).toBe('9 ngày');
    expect(formatDoseAge('2025-06-10', '2026-12-10')).toBe('18 tháng');
    expect(formatDoseAge('2020-12-10', '2026-12-10')).toBe('6 tuổi');
  });
});

describe('formatDoseNumber', () => {
  it('dấu phẩy thập phân, dấu chấm hàng nghìn, bỏ số 0 thừa', () => {
    expect(formatDoseNumber(5.9)).toBe('5,9');
    expect(formatDoseNumber(10, 2)).toBe('10');
    expect(formatDoseNumber(4000)).toBe('4.000');
    expect(formatDoseNumber(21.2345)).toBe('21,2');
  });
});

describe('matchDoseRule', () => {
  const infant = rule({ id: 'infant', ageTo: { value: 12, unit: 'MONTH' }, weightToKg: 8 });
  const heavyInfant = rule({ id: 'heavy', ageTo: { value: 12, unit: 'MONTH' }, weightFromKg: 8 });

  it('chọn theo tuổi rồi cân nặng', () => {
    const p = { dob: '2026-01-01', asOf: '2026-06-01' };
    expect(matchDoseRule([infant, heavyInfant], { ...p, weightKg: 6 }).rule?.id).toBe('infant');
    expect(matchDoseRule([infant, heavyInfant], { ...p, weightKg: 9 }).rule?.id).toBe('heavy');
  });

  it('chưa có cân nặng mà còn nhiều quy tắc khớp tuổi: không chọn, báo cần cân nặng', () => {
    const m = matchDoseRule([infant, heavyInfant], { dob: '2026-01-01', asOf: '2026-06-01', weightKg: null });
    expect(m.rule).toBeNull();
    expect(m.ambiguousWithoutWeight).toBe(true);
  });

  it('chưa có cân nặng nhưng chỉ một quy tắc khớp tuổi: dùng quy tắc đó', () => {
    expect(matchDoseRule([toddlerRule], { ...patient, weightKg: null }).rule?.id).toBe('toddler');
  });
});

describe('findOverlappingDoseRules', () => {
  it('cùng khoảng tuổi nhưng khác dải cân nặng không chồng', () => {
    expect(findOverlappingDoseRules([rule({ id: 'a', weightToKg: 8 }), rule({ id: 'b', weightFromKg: 8 })])).toEqual([]);
  });
  it('tuổi giao nhau và không giới hạn cân nặng thì chồng', () => {
    const a = rule({ id: 'a', ageTo: { value: 12, unit: 'YEAR' } });
    const b = rule({ id: 'b', ageFrom: { value: 10, unit: 'YEAR' } });
    expect(findOverlappingDoseRules([a, b])).toEqual([['a', 'b']]);
  });
  it('liền kề (đến 12 tuổi / từ 12 tuổi, hoặc 144 tháng) không chồng', () => {
    const a = rule({ id: 'a', ageTo: { value: 12, unit: 'YEAR' } });
    expect(findOverlappingDoseRules([a, rule({ id: 'b', ageFrom: { value: 12, unit: 'YEAR' } })])).toEqual([]);
    expect(findOverlappingDoseRules([a, rule({ id: 'c', ageFrom: { value: 144, unit: 'MONTH' } })])).toEqual([]);
  });
});

describe('evaluateDoseCheck — mg/kg/lần (ví dụ mockup, bé 11,3 kg)', () => {
  const run = (amounts: number[]) => evaluateDoseCheck({ lines: [paracetamolLine(amounts)], rulesByDrugId: { para: [toddlerRule] }, patient });

  it('trong quy tắc: không cảnh báo, có dòng xác nhận và gợi ý làm tròn VÀO TRONG khoảng', () => {
    const r = run([5.9, 5.9, 5.9]);
    expect(r.findings).toEqual([]);
    expect(r.inRule[0]!.message).toBe('Trong quy tắc “Trẻ nhỏ”: 12,5 mg/kg/lần (10 – 15), 3 lần = 37,6 mg/kg/ngày (tối đa 60).');
    const s = r.suggestions[0]!;
    expect([s.low, s.high, s.applyValue]).toEqual([4.8, 7, 5.9]);
    expect(s.text).toBe('Gợi ý theo 11,3 kg: 4,8 – 7 mL/lần (10 – 15 mg/kg/lần)');
    expect(r.weightNotice).toBeNull();
  });

  it('gợi ý nằm trong khoảng quy tắc dù làm tròn theo bước', () => {
    const s = run([5.9]).suggestions[0]!;
    expect(s.low * 24 / 11.3).toBeGreaterThanOrEqual(10);
    expect(s.high * 24 / 11.3).toBeLessThanOrEqual(15);
  });

  it('vượt: 10 mL × 4 → vượt liều/lần (cảnh báo) và vượt trần ngày (chặn được)', () => {
    const r = run([10, 10, 10, 10]);
    const above = r.findings.find((f) => f.code === 'ABOVE_RULE_DOSE')!;
    const day = r.findings.find((f) => f.code === 'OVER_MAX_PER_DAY')!;
    expect(above.severity).toBe('warning');
    expect(above.message).toBe('Liều vượt quy tắc: 10 mL = 21,2 mg/kg/lần (quy tắc 10 – 15).');
    expect(day.severity).toBe('blockable');
    expect(day.message).toBe('Cả ngày 85 mg/kg vượt mức tối đa 60 mg/kg/ngày.');
    expect(r.findings.filter((f) => f.code === 'ABOVE_RULE_DOSE')).toHaveLength(1); // 4 buổi cùng liều chỉ báo một lần
    expect(r.inRule).toEqual([]);
  });

  it('liều thấp hơn quy tắc luôn chỉ là cảnh báo', () => {
    const r = run([2]);
    expect(r.findings.map((f) => [f.code, f.severity])).toEqual([['BELOW_RULE_DOSE', 'warning']]);
  });

  it('quá số lần tối đa/ngày theo quy tắc', () => {
    const r = run([5, 5, 5, 5, 5]);
    expect(r.findings.some((f) => f.code === 'DOSES_PER_DAY_OUT_OF_RULE' && f.severity === 'warning')).toBe(true);
  });

  it('cộng dồn các dòng cùng thuốc khi so trần ngày; cảnh báo ở dòng cuối', () => {
    const r = evaluateDoseCheck({
      lines: [paracetamolLine([8, 8], 'l1'), paracetamolLine([8, 8], 'l2')],
      rulesByDrugId: { para: [toddlerRule] },
      patient,
    });
    const day = r.findings.find((f) => f.code === 'OVER_MAX_PER_DAY')!;
    expect(day.lineKey).toBe('l2');
  });
});

describe('evaluateDoseCheck — mg/kg/ngày chia N lần', () => {
  const amox = (amounts: number[]): DoseCheckLine => ({ lineKey: 'a', drugId: 'amox', drugName: 'Amoxicillin 250 mg/5 mL', mgPerDoseUnit: 50, doseUnitName: 'mL', doseStep: 0.1, doseAmounts: amounts, dailyKnown: true });
  const perDay = rule({ id: 'amox-r', label: 'Trẻ em', kind: 'PER_KG_PER_DAY', doseLow: 40, doseHigh: 90, dosesPerDayMin: 2, dosesPerDayMax: 3 });
  const p: DoseCheckPatient = { ...patient, weightKg: 10.6, weightMeasuredOn: '2026-11-02' };

  it('gợi ý chia theo số buổi đang có liều; cân nặng cũ thì nhắc cân lại nhưng vẫn gợi ý', () => {
    const r = evaluateDoseCheck({ lines: [amox([6, 6])], rulesByDrugId: { amox: [perDay] }, patient: p });
    expect(r.findings).toEqual([]);
    expect(r.suggestions[0]!.text).toBe('Gợi ý theo 10,6 kg: 4,3 – 9,5 mL/lần (chia 2 lần (40 – 90 mg/kg/ngày))');
    expect(r.weightNotice?.code).toBe('WEIGHT_STALE');
    expect(r.weightNotice?.message).toBe('Đang tính theo cân nặng 10,6 kg đo ngày 02/11/2026 (38 ngày trước), nên cân lại.');
  });

  it('cả ngày ngoài khoảng quy tắc → cảnh báo; chưa chọn buổi nào thì gợi ý chia theo số lần ít nhất', () => {
    expect(evaluateDoseCheck({ lines: [amox([12, 12])], rulesByDrugId: { amox: [perDay] }, patient: p }).findings[0]!.code).toBe('ABOVE_RULE_DOSE');
    expect(evaluateDoseCheck({ lines: [amox([])], rulesByDrugId: { amox: [perDay] }, patient: p }).suggestions[0]!.text).toContain('chia 2 lần');
  });

  it('hạn cân nặng cũ: người từ 2 tuổi chờ tới 90 ngày', () => {
    const older: DoseCheckPatient = { dob: '2018-01-01', asOf: '2026-12-10', weightKg: 25, weightMeasuredOn: '2026-10-01' };
    expect(evaluateDoseCheck({ lines: [amox([10, 10])], rulesByDrugId: { amox: [perDay] }, patient: older }).weightNotice).toBeNull();
    expect(evaluateDoseCheck({ lines: [amox([10, 10])], rulesByDrugId: { amox: [perDay] }, patient: { ...older, weightMeasuredOn: '2026-08-01' } }).weightNotice?.code).toBe('WEIGHT_STALE');
  });
});

describe('evaluateDoseCheck — chống chỉ định, liều cố định, thiếu cân nặng', () => {
  it('chống chỉ định theo tuổi (chặn được), nói rõ tuổi bệnh nhân', () => {
    const cipro: DoseCheckLine = { lineKey: 'c', drugId: 'cipro', drugName: 'Ciprofloxacin 250 mg', mgPerDoseUnit: 250, doseUnitName: 'viên', doseStep: 0.25, doseAmounts: [1, 1], dailyKnown: true };
    const r = evaluateDoseCheck({ lines: [cipro], rulesByDrugId: { cipro: [rule({ id: 'ci', kind: 'CONTRAINDICATED', ageTo: { value: 18, unit: 'YEAR' } })] }, patient });
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0]).toMatchObject({ code: 'CONTRAINDICATED_AGE', severity: 'blockable', lineKey: 'c' });
    expect(r.findings[0]!.message).toBe('Quy tắc của phòng khám: Ciprofloxacin 250 mg không dùng dưới 18 tuổi (bệnh nhân 18 tháng).');
    expect(r.weightNotice).toBeNull();
  });

  it('người lớn: liều cố định, trần mg/ngày; không cần cân nặng', () => {
    const adult = rule({ id: 'ad', kind: 'FIXED_PER_DOSE', ageFrom: { value: 12, unit: 'YEAR' }, doseLow: 500, doseHigh: 1000, maxPerDay: 4000 });
    const tab: DoseCheckLine = { ...paracetamolLine([2, 2, 2, 2, 2]), mgPerDoseUnit: 500, doseUnitName: 'viên', doseStep: 0.25 };
    const grownUp: DoseCheckPatient = { dob: '1990-01-01', asOf: '2026-12-10', weightKg: null, weightMeasuredOn: null };
    const r = evaluateDoseCheck({ lines: [tab], rulesByDrugId: { para: [adult] }, patient: grownUp });
    expect(r.findings.some((f) => f.code === 'OVER_MAX_PER_DAY' && f.message === 'Cả ngày 5.000 mg vượt mức tối đa 4.000 mg/ngày.')).toBe(true);
    expect(r.weightNotice).toBeNull();
  });

  it('quy tắc theo cân nặng mà chưa có cân nặng: không kiểm mg/kg, báo thiếu cân nặng, không cảnh báo sai', () => {
    const r = evaluateDoseCheck({ lines: [paracetamolLine([10, 10])], rulesByDrugId: { para: [toddlerRule] }, patient: { ...patient, weightKg: null, weightMeasuredOn: null } });
    expect(r.findings).toEqual([]);
    expect(r.suggestions).toEqual([]);
    expect(r.weightNotice?.code).toBe('WEIGHT_MISSING');
  });

  it('quy tắc không đặt tên nhóm: dòng xác nhận không có ngoặc kép rỗng', () => {
    const r = evaluateDoseCheck({ lines: [paracetamolLine([5.9])], rulesByDrugId: { para: [{ ...toddlerRule, label: '' }] }, patient });
    expect(r.inRule[0]!.message.startsWith('Trong quy tắc: ')).toBe(true);
  });

  it('thuốc không có quy tắc, hoặc quy tắc không khớp tuổi: không bị kiểm', () => {
    expect(evaluateDoseCheck({ lines: [paracetamolLine([99])], rulesByDrugId: {}, patient })).toEqual({ findings: [], inRule: [], suggestions: [], weightNotice: null });
    const adultOnly = rule({ id: 'ad', ageFrom: { value: 18, unit: 'YEAR' }, doseLow: 1, doseHigh: 2 });
    expect(evaluateDoseCheck({ lines: [paracetamolLine([99])], rulesByDrugId: { para: [adultOnly] }, patient }).findings).toEqual([]);
  });

  it('kiểu "Khi cần" (không biết số lần/ngày): chỉ kiểm từng lần, không kiểm tổng ngày', () => {
    const asNeeded = { ...paracetamolLine([10]), dailyKnown: false };
    const codes = evaluateDoseCheck({ lines: [asNeeded], rulesByDrugId: { para: [toddlerRule] }, patient }).findings.map((f) => f.code);
    expect(codes).toContain('ABOVE_RULE_DOSE');
    expect(codes).not.toContain('OVER_MAX_PER_DAY');
  });

  it('trần tuyệt đối mỗi lần (mg) là loại chặn được', () => {
    const capped = rule({ ...toddlerRule, id: 'cap', maxPerDoseMg: 150 });
    const r = evaluateDoseCheck({ lines: [paracetamolLine([7.1])], rulesByDrugId: { para: [capped] }, patient });
    expect(r.findings.find((f) => f.code === 'OVER_MAX_PER_DOSE')?.severity).toBe('blockable');
  });
});
