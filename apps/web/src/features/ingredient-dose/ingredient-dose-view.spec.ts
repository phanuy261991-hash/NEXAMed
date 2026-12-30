import { describe, expect, it } from 'vitest';
import type { IngredientDoseRuleItem } from '@nexamed/shared';
import { createIngredientDoseRuleRequestSchema } from '../../../../../packages/shared/src/ingredient-dose-rule';
import { activeRulesFor, formErrors, formFromItem, requestOf, ruleAge, ruleDose, ruleMax, ruleName, ruleWeight, withNames, type IngredientDoseForm } from './ingredient-dose-view';

const rule = (over: Partial<IngredientDoseRuleItem> = {}): IngredientDoseRuleItem => ({
  id: 'r1',
  tier: 'CLINIC',
  sourceVersion: null,
  names: ['Hoạt chất A'],
  basisName: 'Hoạt chất A',
  source: 'Nguồn thử',
  approval: null,
  version: 1,
  ageFrom: { value: 1, unit: 'MONTH' },
  ageTo: { value: 12, unit: 'YEAR' },
  weightFromKg: null,
  weightToKg: null,
  kind: 'PER_KG_PER_DOSE',
  doseLow: 10,
  doseHigh: 15,
  dosesPerDayMin: null,
  dosesPerDayMax: null,
  minIntervalHours: null,
  maxPerDoseMg: null,
  maxPerDay: 60,
  ...over,
});
const form = (over: Partial<IngredientDoseForm> = {}, row: Partial<IngredientDoseForm['row']> = {}): IngredientDoseForm => {
  const base = formFromItem(rule());
  return { ...base, ...over, row: { ...base.row, ...row } };
};

describe('mô tả quy tắc', () => {
  it('tuổi: cùng đơn vị thì ghi đơn vị một lần', () => {
    expect(ruleAge(rule())).toBe('1 tháng đến dưới 12 tuổi');
    expect(ruleAge(rule({ ageFrom: { value: 2, unit: 'YEAR' }, ageTo: { value: 16, unit: 'YEAR' } }))).toBe('2 đến dưới 16 tuổi');
    expect(ruleAge(rule({ ageFrom: null, ageTo: { value: 2, unit: 'YEAR' } }))).toBe('Dưới 2 tuổi');
  });

  it('cân nặng', () => {
    expect(ruleWeight(rule())).toBe('');
    expect(ruleWeight(rule({ weightFromKg: 5, weightToKg: 20 }))).toBe('Từ 5 đến dưới 20 kg');
    expect(ruleWeight(rule({ weightToKg: 12.5 }))).toBe('Dưới 12,5 kg');
  });

  it('liều: chia lần khi tính theo ngày, ghi hoạt chất tính liều khi phối hợp', () => {
    expect(ruleDose(rule())).toBe('10 đến 15 mg/kg/lần');
    expect(ruleDose(rule({ kind: 'FIXED_PER_DOSE', doseLow: 5, doseHigh: 5 }))).toBe('5 mg/lần');
    expect(ruleDose(rule({ kind: 'CONTRAINDICATED', doseLow: null, doseHigh: null }))).toBe('Không dùng');
    const combo = rule({ names: ['Hoạt chất A', 'Hoạt chất B'], kind: 'PER_KG_PER_DAY', doseLow: 40, doseHigh: 50, dosesPerDayMax: 2 });
    expect(ruleName(combo)).toBe('Hoạt chất A + Hoạt chất B');
    expect(ruleDose(combo)).toBe('40 đến 50 mg/kg/ngày, chia 2 lần (tính theo Hoạt chất A)');
    expect(ruleDose({ ...combo, names: ['Hoạt chất A'], dosesPerDayMin: 2, dosesPerDayMax: 3 })).toBe('40 đến 50 mg/kg/ngày, chia 2 đến 3 lần');
  });

  it('tối đa', () => {
    expect(ruleMax(rule({ maxPerDoseMg: 1000, dosesPerDayMax: 4 }))).toBe('1.000 mg/lần, 60 mg/kg/ngày, 4 lần/ngày');
    expect(ruleMax(rule({ maxPerDay: null }))).toBe('—');
  });
});

describe('quy tắc đang áp cho thuốc', () => {
  const a = { name: 'Hoạt chất A', altNames: ['Substance-A'] };
  const b = { name: 'Hoạt chất B', altNames: [] };
  it('khớp đúng bộ hoạt chất, kể cả tên khác, bỏ quy tắc chờ duyệt', () => {
    const rules = [rule(), rule({ id: 'r2', names: ['substance a'] }), rule({ id: 'r3', tier: 'DEFAULT' }), rule({ id: 'r4', names: ['Hoạt chất B', 'Hoạt chất A'] })];
    expect(activeRulesFor(rules, [a]).map((r) => r.id)).toEqual(['r1', 'r2']);
    expect(activeRulesFor(rules, [a, b]).map((r) => r.id)).toEqual(['r4']);
    expect(activeRulesFor(rules, [b])).toEqual([]);
    expect(activeRulesFor(rules, [])).toEqual([]);
  });
});

describe('form', () => {
  it('sửa rồi lưu giữ nguyên quy tắc, máy chủ nhận được', () => {
    const item = rule({ kind: 'PER_KG_PER_DAY', dosesPerDayMin: 2, dosesPerDayMax: 3, weightFromKg: 5.5 });
    const body = requestOf(formFromItem(item), item);
    expect(body).toMatchObject({ dosesPerDayMin: 2, dosesPerDayMax: 3, weightFromKg: 5.5, names: ['Hoạt chất A'], source: 'Nguồn thử' });
    expect(createIngredientDoseRuleRequestSchema.safeParse(body).success).toBe(true);
  });

  it('báo lỗi từng ô', () => {
    expect(formErrors(form())).toBeNull();
    expect(formErrors(formFromItem(undefined))).toMatchObject({ names: 'Chọn hoạt chất.', source: 'Nhập nguồn.', row: { ageTo: 'Nhập tuổi “đến”.', doseLow: 'Nhập liều thấp.' } });
    expect(formErrors(form({}, { ageToValue: '17' }))?.row.ageTo).toBe('Tuổi “đến” tối đa 16 tuổi.');
    expect(formErrors(form({}, { ageToValue: '16' }))).toBeNull();
    expect(formErrors(form({}, { ageToValue: '192', ageToUnit: 'MONTH' }))).toBeNull();
    expect(formErrors(form({ names: ['Hoạt chất A', 'Hoạt chất B'], basisName: '' }))?.basisName).toBe('Chọn hoạt chất dùng để tính liều.');
  });

  it('chọn thêm hoạt chất thì phải chọn hoạt chất tính liều', () => {
    const two = withNames(form(), ['Hoạt chất A', 'Hoạt chất B']);
    expect(two.basisName).toBe('');
    const chosen = { ...two, basisName: 'Hoạt chất A' };
    expect(withNames(chosen, ['Hoạt chất A', 'Hoạt chất B', 'Hoạt chất C']).basisName).toBe('Hoạt chất A');
    expect(withNames(chosen, ['Hoạt chất B', 'Hoạt chất C']).basisName).toBe('');
    expect(withNames(chosen, ['Hoạt chất B']).basisName).toBe('Hoạt chất B');
  });
});
