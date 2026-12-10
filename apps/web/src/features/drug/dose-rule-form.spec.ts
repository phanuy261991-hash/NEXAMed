import { describe, expect, it } from 'vitest';
import {
  buildDoseRule,
  describeAge,
  describeDose,
  describeFrequency,
  describeMax,
  describeWeight,
  findOverlappingRow,
  newDoseRuleRow,
  parsePositive,
  previewRuleText,
  ruleRowFromItem,
  validateDoseRules,
  validateRuleRow,
} from './dose-rule-form';

const paracetamol = () =>
  newDoseRuleRow({
    label: 'Trẻ 1 tháng – dưới 12 tuổi',
    ageFromValue: '1',
    ageFromUnit: 'MONTH',
    ageToValue: '12',
    ageToUnit: 'YEAR',
    kind: 'PER_KG_PER_DOSE',
    doseLow: '10',
    doseHigh: '15',
    minIntervalHours: '4',
    dosesPerDayMax: '4',
    maxPerDay: '60',
  });

describe('parsePositive', () => {
  it('nhận số kiểu Việt, từ chối trống/âm/quá 3 chữ số thập phân', () => {
    expect(parsePositive('2,5')).toBe(2.5);
    expect(parsePositive('120')).toBe(120);
    expect(parsePositive('')).toBeNull();
    expect(parsePositive('0')).toBeNull();
    expect(parsePositive('-1')).toBeNull();
    expect(parsePositive('abc')).toBeNull();
    expect(parsePositive('1,2345')).toBeNull();
  });
});

describe('buildDoseRule', () => {
  it('đổi chuỗi form thành tải gửi máy chủ', () => {
    expect(buildDoseRule(paracetamol())).toEqual({
      label: 'Trẻ 1 tháng – dưới 12 tuổi',
      ageFrom: { value: 1, unit: 'MONTH' },
      ageTo: { value: 12, unit: 'YEAR' },
      weightFromKg: null,
      weightToKg: null,
      kind: 'PER_KG_PER_DOSE',
      doseLow: 10,
      doseHigh: 15,
      dosesPerDayMin: null,
      dosesPerDayMax: 4,
      minIntervalHours: 4,
      maxPerDoseMg: null,
      maxPerDay: 60,
    });
  });

  it('"Không dùng" bỏ hết liều và trần', () => {
    const rule = buildDoseRule(newDoseRuleRow({ kind: 'CONTRAINDICATED', ageToValue: '1', ageToUnit: 'MONTH', doseLow: '5', maxPerDay: '9' }));
    expect(rule).toMatchObject({ kind: 'CONTRAINDICATED', doseLow: null, doseHigh: null, maxPerDay: null, ageTo: { value: 1, unit: 'MONTH' } });
  });
});

describe('validateRuleRow', () => {
  it('dòng đầy đủ hợp lệ', () => {
    expect(validateRuleRow(paracetamol())).toEqual({});
  });
  it('thiếu liều thấp/cao', () => {
    const errors = validateRuleRow(newDoseRuleRow({ kind: 'FIXED_PER_DOSE' }));
    expect(errors.doseLow).toBeTruthy();
    expect(errors.doseHigh).toBeTruthy();
  });
  it('liều cao nhỏ hơn liều thấp', () => {
    expect(validateRuleRow(newDoseRuleRow({ doseLow: '15', doseHigh: '10' })).doseHigh).toBeTruthy();
  });
  it('tuổi đến phải lớn hơn tuổi từ (so theo ngày, khác đơn vị)', () => {
    expect(validateRuleRow(newDoseRuleRow({ doseLow: '1', doseHigh: '1', ageFromValue: '2', ageFromUnit: 'YEAR', ageToValue: '24', ageToUnit: 'MONTH' })).ageTo).toBeTruthy();
    expect(validateRuleRow(newDoseRuleRow({ doseLow: '1', doseHigh: '1', ageFromValue: '1', ageFromUnit: 'MONTH', ageToValue: '1', ageToUnit: 'YEAR' })).ageTo).toBeUndefined();
  });
  it('"Không dùng" cần khoảng tuổi, không đòi liều', () => {
    expect(validateRuleRow(newDoseRuleRow({ kind: 'CONTRAINDICATED' })).ageFrom).toBeTruthy();
    expect(validateRuleRow(newDoseRuleRow({ kind: 'CONTRAINDICATED', ageToValue: '1', ageToUnit: 'MONTH' }))).toEqual({});
  });
  it('cân nặng đến phải lớn hơn cân nặng từ', () => {
    expect(validateRuleRow(newDoseRuleRow({ doseLow: '1', doseHigh: '1', weightFrom: '20', weightTo: '10' })).weightTo).toBeTruthy();
  });
});

describe('findOverlappingRow', () => {
  const a = newDoseRuleRow({ doseLow: '1', doseHigh: '1', ageFromValue: '1', ageFromUnit: 'MONTH', ageToValue: '12', ageToUnit: 'YEAR' });
  it('khoảng tuổi nửa mở: [1 tháng, 12 tuổi) và [12 tuổi, ∞) KHÔNG chồng', () => {
    const b = newDoseRuleRow({ doseLow: '1', doseHigh: '1', ageFromValue: '12', ageFromUnit: 'YEAR' });
    expect(findOverlappingRow(b, [a])).toBeNull();
  });
  it('chồng tuổi nhưng cân nặng tách nhau thì không chồng', () => {
    const light = newDoseRuleRow({ ...a, key: 'x', weightToKg: undefined, weightTo: '10' } as never);
    const heavy = newDoseRuleRow({ ...a, key: 'y', weightFrom: '10' } as never);
    expect(findOverlappingRow(heavy, [light])).toBeNull();
  });
  it('chồng cả tuổi và cân nặng thì báo dòng bị chồng', () => {
    const b = newDoseRuleRow({ doseLow: '1', doseHigh: '1', ageFromValue: '6', ageFromUnit: 'YEAR', ageToValue: '15', ageToUnit: 'YEAR' });
    expect(findOverlappingRow(b, [a])).toBe(a);
  });
  it('không tự chồng với chính mình', () => {
    expect(findOverlappingRow(a, [a])).toBeNull();
  });
});

describe('validateDoseRules', () => {
  it('quy tắc theo mg cần hàm lượng', () => {
    expect(validateDoseRules([paracetamol()], '', '').length).toBeGreaterThan(0);
    expect(validateDoseRules([paracetamol()], '120', '5')).toEqual([]);
  });
  it('chỉ có "Không dùng" thì không cần hàm lượng', () => {
    expect(validateDoseRules([newDoseRuleRow({ kind: 'CONTRAINDICATED', ageToValue: '1', ageToUnit: 'MONTH' })], '', '')).toEqual([]);
  });
  it('hàm lượng khai nửa vời bị chặn', () => {
    expect(validateDoseRules([], '120', '').length).toBe(1);
  });
  it('nêu dòng chồng khoảng', () => {
    const rows = [paracetamol(), newDoseRuleRow({ ...paracetamol(), key: 'k2', label: 'Trùng' })];
    expect(validateDoseRules(rows, '120', '5').some((m) => m.includes('chồng'))).toBe(true);
  });
});

describe('mô tả cho bảng', () => {
  const item = { ...buildDoseRule(paracetamol()), id: 'id', sortOrder: 0 };
  it('tuổi', () => {
    expect(describeAge(item)).toBe('1 tháng – dưới 12 tuổi');
    expect(describeAge({ ageFrom: null, ageTo: { value: 1, unit: 'MONTH' } })).toBe('Dưới 1 tháng');
    expect(describeAge({ ageFrom: { value: 12, unit: 'YEAR' }, ageTo: null })).toBe('Từ 12 tuổi');
    expect(describeAge({ ageFrom: null, ageTo: null })).toBe('Mọi lứa tuổi');
  });
  it('cân nặng, liều, số lần, trần', () => {
    expect(describeWeight(item)).toBe('—');
    expect(describeWeight({ weightFromKg: 40, weightToKg: null })).toBe('Từ 40 kg');
    expect(describeDose(item)).toBe('10 – 15 mg/kg');
    expect(describeFrequency(item)).toBe('Cách ≥ 4 giờ, tối đa 4 lần/ngày');
    expect(describeMax(item)).toBe('60 mg/kg/ngày');
    expect(describeMax({ kind: 'CONTRAINDICATED', maxPerDay: null, maxPerDoseMg: null })).toBe('Chống chỉ định theo tuổi');
  });
  it('đi vòng mục máy chủ → dòng form giữ nguyên', () => {
    expect(buildDoseRule(ruleRowFromItem(item))).toEqual(buildDoseRule(paracetamol()));
  });
});

describe('previewRuleText', () => {
  it('đổi mg theo cân nặng sang đơn vị liều', () => {
    // 20 kg × 10–15 mg/kg = 200–300 mg/lần; 120 mg/5 mL = 24 mg/mL → 8,3 – 12,5 mL
    const text = previewRuleText(paracetamol(), 20, 24, 'mL');
    expect(text).toContain('200 – 300 mg/lần');
    expect(text).toContain('mL/lần');
    expect(text).toContain('tối đa 1.200 mg/ngày');
  });
  it('không có hàm lượng thì chỉ hiện mg', () => {
    expect(previewRuleText(paracetamol(), 20, null, 'mL')).not.toContain('mL');
  });
  it('cân nặng mẫu ngoài khoảng cân nặng của dòng → không xem thử', () => {
    expect(previewRuleText(newDoseRuleRow({ ...paracetamol(), key: 'z', weightFrom: '30' }), 20, 24, 'mL')).toBeNull();
  });
  it('liều cố định / không dùng → không xem thử', () => {
    expect(previewRuleText(newDoseRuleRow({ kind: 'FIXED_PER_DOSE', doseLow: '500', doseHigh: '1000' }), 20, 24, 'mL')).toBeNull();
  });
});
