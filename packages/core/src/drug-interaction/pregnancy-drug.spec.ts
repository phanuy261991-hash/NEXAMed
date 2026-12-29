import { describe, expect, it } from 'vitest';
import { findPregnancyDrugFindings, hasPregnancyRuleMatch, pregnancyLevelAt, pregnancyStageOf, type PregnancyDrugRule } from './pregnancy-drug';

const rule = (over: Partial<PregnancyDrugRule>): PregnancyDrugRule => ({ id: 'r', tier: 'CLINIC', label: 'X', names: ['Hoạt chất X'], groupCodes: [], trimester1: null, trimester2: null, trimester3: null, breastfeeding: null, reason: null, alternative: null, source: 'n', ...over });
const line = (name: string, groupCodes: string[] = []) => ({ drugId: name, drugName: name, names: [name], groupCodes });

describe('thuốc cho thai phụ', () => {
  it('ranh giới giai đoạn: 13 tuần 6 ngày, 14 tuần, 27 tuần 6 ngày, 28 tuần', () => {
    expect([0, 97, 98, 195, 196, 293, null].map(pregnancyStageOf)).toEqual(['TRIMESTER_1', 'TRIMESTER_1', 'TRIMESTER_2', 'TRIMESTER_2', 'TRIMESTER_3', 'TRIMESTER_3', 'PREGNANT_UNKNOWN']);
  });

  it('chưa rõ tuổi thai lấy mức nặng nhất trong ba giai đoạn, không tính mức cho con bú', () => {
    expect(pregnancyLevelAt(rule({ trimester1: 'CAUTION', trimester3: 'CONTRAINDICATED' }), 'PREGNANT_UNKNOWN')).toBe('CONTRAINDICATED');
    expect(pregnancyLevelAt(rule({ trimester2: 'CAUTION' }), 'PREGNANT_UNKNOWN')).toBe('CAUTION');
    expect(pregnancyLevelAt(rule({ breastfeeding: 'CONTRAINDICATED' }), 'PREGNANT_UNKNOWN')).toBeNull();
  });

  it('khớp theo hoạt chất hoặc nhóm, chống chỉ định xếp trước, ô chưa khai không báo', () => {
    const rules = [rule({ id: '1', trimester1: 'CAUTION' }), rule({ id: '2', names: [], groupCodes: ['G1'], trimester1: 'CONTRAINDICATED' })];
    const lines = [line('hoat chat x'), line('Khác', ['G1']), line('Không liên quan')];
    expect(findPregnancyDrugFindings(lines, rules, 'TRIMESTER_1').map((f) => [f.rule.id, f.severity])).toEqual([['2', 'CONTRAINDICATED'], ['1', 'CAUTION']]);
    expect(findPregnancyDrugFindings(lines, rules, 'TRIMESTER_2')).toEqual([]);
    expect(hasPregnancyRuleMatch([lines[2]!], rules)).toBe(false);
    expect(hasPregnancyRuleMatch(lines, rules)).toBe(true);
  });
});
