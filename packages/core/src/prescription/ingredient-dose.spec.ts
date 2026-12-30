import { describe, expect, it } from 'vitest';
import { evaluateDoseCheck } from './dose-check';
import { chooseIngredientDoseRule, ingredientSetKey, isIngredientDoseAge, joinIngredientNames, matchesIngredientSet, mgPerDoseUnitOf, type DrugDoseUnitInfo, type IngredientDoseRule } from './ingredient-dose';

const ing = (name: string, strength = 250, strengthUnit = 'mg', altNames: string[] = []) => ({ name, altNames, strength, strengthUnit });
const drug = (patch: Partial<DrugDoseUnitInfo>): DrugDoseUnitInfo => ({ ingredients: [ing('Chất A')], doseStrengthMg: null, doseStrengthPer: null, baseUnitName: 'Gói', dosePerBaseUnit: null, ...patch });
const rule = (patch: Partial<IngredientDoseRule>): IngredientDoseRule => ({
  id: 'r1', tier: 'DEFAULT', names: ['Chất A'], basisName: 'Chất A', label: '', ageFrom: { value: 1, unit: 'MONTH' }, ageTo: { value: 12, unit: 'YEAR' }, weightFromKg: null, weightToKg: null,
  kind: 'PER_KG_PER_DOSE', doseLow: 10, doseHigh: 15, dosesPerDayMin: null, dosesPerDayMax: null, minIntervalHours: null, maxPerDoseMg: null, maxPerDay: 60, ...patch,
});
const kid = { dob: '2023-10-01', asOf: '2026-12-30', weightKg: 14 };

describe('khớp bộ hoạt chất', () => {
  it('đúng bộ mới khớp, không kể thứ tự, dấu, hoa thường và tên khác', () => {
    const combo = [ing('Amoxicilin', 250, 'mg', ['Amoxicillin']), ing('Acid clavulanic')];
    expect(matchesIngredientSet(['acid clavulanic', 'AMOXICILLIN'], combo)).toBe(true);
    expect(matchesIngredientSet(['Amoxicilin'], combo)).toBe(false);
    expect(matchesIngredientSet(['Amoxicilin', 'Acid clavulanic'], [combo[0]!])).toBe(false);
    // Hai tên của cùng một hoạt chất không thay cho hoạt chất còn thiếu.
    expect(matchesIngredientSet(['Amoxicilin', 'Amoxicillin'], combo)).toBe(false);
    expect(matchesIngredientSet([], [])).toBe(false);
    expect(ingredientSetKey(['B', 'Á'])).toBe(ingredientSetKey(['a', 'b']));
  });
});

describe('mgPerDoseUnitOf', () => {
  it('ưu tiên hàm lượng tính liều đã khai ở thuốc', () => {
    expect(mgPerDoseUnitOf(drug({ doseStrengthMg: 250, doseStrengthPer: 5, baseUnitName: 'Chai' }), 'Chất A')).toBe(50);
  });
  it('viên, gói lấy hàm lượng hoạt chất, đổi g và mcg', () => {
    expect(mgPerDoseUnitOf(drug({}), 'Chất A')).toBe(250);
    expect(mgPerDoseUnitOf(drug({ baseUnitName: 'Viên nén', ingredients: [ing('Chất A', 0.5, 'g')] }), 'Chất A')).toBe(500);
    expect(mgPerDoseUnitOf(drug({ baseUnitName: 'Viên', ingredients: [ing('Chất A', 50, 'mcg')] }), 'Chất A')).toBeCloseTo(0.05);
    expect(mgPerDoseUnitOf(drug({ dosePerBaseUnit: 5 }), 'Chất A')).toBe(50);
  });
  it('không đủ căn cứ thì không đoán', () => {
    expect(mgPerDoseUnitOf(drug({ baseUnitName: 'Chai' }), 'Chất A')).toBeNull();
    expect(mgPerDoseUnitOf(drug({ baseUnitName: 'Ống' }), 'Chất A')).toBeNull();
    expect(mgPerDoseUnitOf(drug({ baseUnitName: null }), 'Chất A')).toBeNull();
    expect(mgPerDoseUnitOf(drug({ ingredients: [ing('Chất A', 5, 'IU')] }), 'Chất A')).toBeNull();
    expect(mgPerDoseUnitOf(drug({ ingredients: [ing('Chất A', 0)] }), 'Chất A')).toBeNull();
    expect(mgPerDoseUnitOf(drug({}), 'Chất B')).toBeNull();
  });
  it('thuốc phối hợp tính theo đúng hoạt chất đã chọn', () => {
    const combo = [ing('Chất A', 200), ing('Chất B', 28.5)];
    expect(mgPerDoseUnitOf(drug({ ingredients: combo }), 'Chất B')).toBe(28.5);
    expect(mgPerDoseUnitOf(drug({ ingredients: combo, doseStrengthMg: 200, doseStrengthPer: 5, baseUnitName: 'Chai' }), 'Chất A')).toBe(40);
    expect(mgPerDoseUnitOf(drug({ ingredients: combo, doseStrengthMg: 200, doseStrengthPer: 5, baseUnitName: 'Chai' }), 'Chất B')).toBeCloseTo(5.7);
    // 228,5 là tổng hai chất: không biết của chất nào.
    expect(mgPerDoseUnitOf(drug({ ingredients: combo, doseStrengthMg: 228.5, doseStrengthPer: 5 }), 'Chất A')).toBeNull();
  });
});

describe('chọn quy tắc', () => {
  it('áp dưới 16 tuổi, đúng ngày sinh nhật 16 thì thôi', () => {
    expect(isIngredientDoseAge({ dob: '2010-12-31', asOf: '2026-12-30' })).toBe(true);
    expect(isIngredientDoseAge({ dob: '2010-12-30', asOf: '2026-12-30' })).toBe(false);
  });
  it('quy tắc phòng khám trước, ngoài khoảng tuổi của nó thì tới mặc định', () => {
    const rules = [rule({}), rule({ id: 'c', tier: 'CLINIC', ageFrom: null, ageTo: { value: 2, unit: 'YEAR' } }), rule({ id: 'c2', tier: 'CLINIC', ageFrom: { value: 3, unit: 'YEAR' }, ageTo: { value: 6, unit: 'YEAR' } })];
    expect(chooseIngredientDoseRule(rules, kid)).toMatchObject({ kind: 'RULE', rule: { id: 'c2' } });
    expect(chooseIngredientDoseRule(rules, { ...kid, dob: '2019-01-01' })).toMatchObject({ kind: 'RULE', rule: { id: 'r1' } });
    expect(chooseIngredientDoseRule(rules, { ...kid, dob: '2013-01-01' })).toEqual({ kind: 'NONE' });
  });
  it('cần cân nặng để chọn mà chưa có thì nói cần cân nặng', () => {
    const rules = [rule({ weightToKg: 10 }), rule({ id: 'r2', weightFromKg: 10 })];
    expect(chooseIngredientDoseRule(rules, { ...kid, weightKg: null }).kind).toBe('NEEDS_WEIGHT');
    expect(chooseIngredientDoseRule(rules, kid)).toMatchObject({ rule: { id: 'r2' } });
  });
  it('nối tên hoạt chất', () => {
    expect(joinIngredientNames(['A'])).toBe('A');
    expect(joinIngredientNames(['A', 'B'])).toBe('A và B');
    expect(joinIngredientNames(['A', 'B', 'C'])).toBe('A, B và C');
  });
});

describe('câu chữ khi kiểm theo hoạt chất', () => {
  const run = (doseAmounts: number[], patch: Partial<IngredientDoseRule> = {}, dailyKnown = true) =>
    evaluateDoseCheck({
      lines: [{ lineKey: 'l', drugId: 'd', drugName: 'Thuốc X', mgPerDoseUnit: 150, doseUnitName: 'gói', doseStep: 0.5, doseAmounts, dailyKnown }],
      rulesByDrugId: { d: [rule(patch)] },
      patient: { ...kid, weightMeasuredOn: '2026-12-30' },
      ingredientNameByDrugId: { d: 'Chất A' },
    });
  it('cao hơn, thấp hơn, vượt tối đa', () => {
    expect(run([2], {}, false).findings.map((f) => f.message)).toEqual(['Chất A: 21,4 mg/kg/lần, cao hơn mức 10 đến 15 mg/kg/lần cho trẻ từ 1 tháng đến dưới 12 tuổi.']);
    expect(run([0.5]).findings[0]!.message).toBe('Chất A: 5,4 mg/kg/lần, thấp hơn mức 10 đến 15 mg/kg/lần cho trẻ từ 1 tháng đến dưới 12 tuổi.');
    expect(run([2, 2, 2, 2]).findings.map((f) => [f.severity, f.message])).toContainEqual(['blockable', 'Chất A: 85,7 mg/kg/ngày, vượt mức tối đa 60 mg/kg/ngày.']);
    expect(run([2], { maxPerDoseMg: 200 }).findings[0]!.message).toBe('Chất A: 300 mg/lần, vượt mức tối đa 200 mg/lần.');
  });
  it('trong khoảng (cả kiểu Khi cần), gợi ý và không dùng theo tuổi', () => {
    const ok = run([1], {}, false);
    expect(ok.inRule[0]!.message).toBe('10,7 mg/kg/lần, trong khoảng quy tắc của hoạt chất Chất A.');
    expect(ok.suggestions).toEqual([]);
    expect(run([2], {}, false).suggestions[0]).toMatchObject({ applyValue: 1, text: 'Gợi ý: 1 gói mỗi lần (10,7 mg/kg).' });
    const contra = run([1], { kind: 'CONTRAINDICATED', doseLow: null, doseHigh: null, maxPerDay: null, ageFrom: null, ageTo: { value: 6, unit: 'YEAR' } });
    expect(contra.findings[0]!.message).toBe('Chất A: không dùng cho trẻ dưới 6 tuổi (bệnh nhân 3 tuổi).');
  });
  it('kiểu theo ngày mà Khi cần thì không xác nhận trong khoảng', () => {
    expect(run([1], { kind: 'PER_KG_PER_DAY', doseLow: 5, doseHigh: 60, maxPerDay: null }, false).inRule).toEqual([]);
  });
});
