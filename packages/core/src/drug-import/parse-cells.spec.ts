import { describe, expect, it } from 'vitest';
import {
  IMPORT_DOSE_AGE_UNIT_LABELS,
  IMPORT_DOSE_MODE_LABELS,
  IMPORT_DOSE_RULE_KIND_LABELS,
  IMPORT_DOSE_STEP_LABELS,
  normalizeImportName,
  parseImportControlType,
  parseImportDoseAgeUnit,
  parseImportDoseMode,
  parseImportDoseRuleKind,
  parseImportDoseStep,
  parseImportInteger,
  parseImportItemType,
  parseImportStrength,
  parseImportSupplyUsageNature,
  parseImportYesNo,
} from './parse-cells';

describe('parseImportSupplyUsageNature', () => {
  it('nhận "Dùng 1 lần"/"Tái sử dụng" (có/không dấu), trống → null, lạ → lỗi', () => {
    expect(parseImportSupplyUsageNature('Dùng 1 lần')).toEqual({ ok: true, value: 'SINGLE_USE' });
    expect(parseImportSupplyUsageNature(' dung mot lan ')).toEqual({ ok: true, value: 'SINGLE_USE' });
    expect(parseImportSupplyUsageNature('Tái sử dụng')).toEqual({ ok: true, value: 'REUSABLE' });
    expect(parseImportSupplyUsageNature('')).toEqual({ ok: true, value: null });
    expect(parseImportSupplyUsageNature('Dùng 2 lần')).toEqual({ ok: false });
  });
});

describe('normalizeImportName', () => {
  it('bỏ dấu, viết thường, gộp khoảng trắng', () => {
    expect(normalizeImportName('  Hộp   Lớn ')).toBe('hop lon');
    expect(normalizeImportName('ĐỨC')).toBe('duc');
  });
});

describe('parseImportItemType / ControlType / YesNo', () => {
  it('nhận nhãn tiếng Việt có/không dấu, không phân biệt hoa thường; trống → null; lạ → lỗi', () => {
    expect(parseImportItemType('Thuốc')).toEqual({ ok: true, value: 'MEDICINE' });
    expect(parseImportItemType(' vật tư ')).toEqual({ ok: true, value: 'SUPPLY' });
    expect(parseImportItemType('')).toEqual({ ok: true, value: null });
    expect(parseImportItemType('Hoá chất')).toEqual({ ok: false });
    expect(parseImportControlType('Gây nghiện')).toEqual({ ok: true, value: 'NARCOTIC' });
    expect(parseImportControlType('thuong')).toEqual({ ok: true, value: 'NORMAL' });
    expect(parseImportControlType('Cực độc')).toEqual({ ok: false });
    expect(parseImportYesNo('Có')).toEqual({ ok: true, value: true });
    expect(parseImportYesNo('không')).toEqual({ ok: true, value: false });
    expect(parseImportYesNo(true)).toEqual({ ok: true, value: true });
    expect(parseImportYesNo(undefined)).toEqual({ ok: true, value: null });
    expect(parseImportYesNo('có lẽ')).toEqual({ ok: false });
  });
});

describe('parseImportInteger', () => {
  it('nhận số nguyên, chuỗi số, chuỗi có dấu ngăn nghìn; từ chối số lẻ/âm/chữ', () => {
    expect(parseImportInteger(1500)).toEqual({ ok: true, value: 1500 });
    expect(parseImportInteger('1500')).toEqual({ ok: true, value: 1500 });
    expect(parseImportInteger('1.500')).toEqual({ ok: true, value: 1500 });
    expect(parseImportInteger('1,250,000')).toEqual({ ok: true, value: 1250000 });
    expect(parseImportInteger(0)).toEqual({ ok: true, value: 0 });
    expect(parseImportInteger(null)).toEqual({ ok: true, value: null });
    expect(parseImportInteger(1500.5)).toEqual({ ok: false });
    expect(parseImportInteger('1500.5')).toEqual({ ok: false });
    expect(parseImportInteger(-1)).toEqual({ ok: false });
    expect(parseImportInteger('abc')).toEqual({ ok: false });
    // Số kiểu SỐ lẻ 1.234 KHÔNG bị hiểu nhầm là "1.234" = 1234.
    expect(parseImportInteger(1.234)).toEqual({ ok: false });
  });
});

describe('parseImportStrength', () => {
  it('quy ra số nguyên ×1000, dấu phẩy hoặc chấm làm thập phân, tối đa 3 chữ số lẻ', () => {
    expect(parseImportStrength(500)).toEqual({ ok: true, value: 500000 });
    expect(parseImportStrength('500')).toEqual({ ok: true, value: 500000 });
    expect(parseImportStrength('0,5')).toEqual({ ok: true, value: 500 });
    expect(parseImportStrength('62.5')).toEqual({ ok: true, value: 62500 });
    expect(parseImportStrength(0.25)).toEqual({ ok: true, value: 250 });
    expect(parseImportStrength('0.001')).toEqual({ ok: true, value: 1 });
    expect(parseImportStrength('')).toEqual({ ok: true, value: null });
    expect(parseImportStrength('0.0001')).toEqual({ ok: false });
    expect(parseImportStrength('1.000,5')).toEqual({ ok: false });
    expect(parseImportStrength(-5)).toEqual({ ok: false });
    expect(parseImportStrength('abc')).toEqual({ ok: false });
  });
});

describe('parseImportDoseMode', () => {
  it('Theo buổi / Khi cần không phân biệt hoa thường và dấu; trống → null; lạ → lỗi', () => {
    expect(parseImportDoseMode('Theo buổi')).toEqual({ ok: true, value: 'SCHEDULED' });
    expect(parseImportDoseMode('KHI CẦN')).toEqual({ ok: true, value: 'AS_NEEDED' });
    expect(parseImportDoseMode('')).toEqual({ ok: true, value: null });
    expect(parseImportDoseMode('Mỗi ngày')).toEqual({ ok: false });
    expect(IMPORT_DOSE_MODE_LABELS).toEqual({ SCHEDULED: 'Theo buổi', AS_NEEDED: 'Khi cần' });
  });
});

describe('parseImportDoseStep (#335)', () => {
  it('nhận ¼ ½ 0,1 dưới mọi cách viết; trống → null; lạ → lỗi', () => {
    for (const raw of ['¼', '1/4', '0,25', '0.25', 0.25]) expect(parseImportDoseStep(raw)).toEqual({ ok: true, value: 0.25 });
    for (const raw of ['½', '1/2', '0,5', 0.5]) expect(parseImportDoseStep(raw)).toEqual({ ok: true, value: 0.5 });
    for (const raw of ['0,1', '0.1', 0.1]) expect(parseImportDoseStep(raw)).toEqual({ ok: true, value: 0.1 });
    expect(parseImportDoseStep('')).toEqual({ ok: true, value: null });
    expect(parseImportDoseStep('0,3')).toEqual({ ok: false });
    expect(IMPORT_DOSE_STEP_LABELS).toEqual({ '0.25': '¼', '0.5': '½', '0.1': '0,1' });
  });
});

describe('parseImportDoseRuleKind / parseImportDoseAgeUnit (#335)', () => {
  it('kiểu liều: nhãn ngắn trong Excel và nhãn dài của form đều đọc được', () => {
    expect(parseImportDoseRuleKind('mg/kg/ngày')).toEqual({ ok: true, value: 'PER_KG_PER_DAY' });
    expect(parseImportDoseRuleKind('MG/KG/LẦN')).toEqual({ ok: true, value: 'PER_KG_PER_DOSE' });
    expect(parseImportDoseRuleKind('Cố định mỗi lần')).toEqual({ ok: true, value: 'FIXED_PER_DOSE' });
    expect(parseImportDoseRuleKind('Không dùng')).toEqual({ ok: true, value: 'CONTRAINDICATED' });
    expect(parseImportDoseRuleKind('')).toEqual({ ok: true, value: null });
    expect(parseImportDoseRuleKind('mg/ngày')).toEqual({ ok: false });
    for (const label of Object.values(IMPORT_DOSE_RULE_KIND_LABELS)) expect(parseImportDoseRuleKind(label).ok).toBe(true);
  });

  it('đơn vị tuổi: ngày / tháng / tuổi (nhận cả "năm")', () => {
    expect(parseImportDoseAgeUnit('ngày')).toEqual({ ok: true, value: 'DAY' });
    expect(parseImportDoseAgeUnit('Tháng')).toEqual({ ok: true, value: 'MONTH' });
    expect(parseImportDoseAgeUnit('tuổi')).toEqual({ ok: true, value: 'YEAR' });
    expect(parseImportDoseAgeUnit('năm')).toEqual({ ok: true, value: 'YEAR' });
    expect(parseImportDoseAgeUnit('tuần')).toEqual({ ok: false });
    for (const label of Object.values(IMPORT_DOSE_AGE_UNIT_LABELS)) expect(parseImportDoseAgeUnit(label).ok).toBe(true);
  });
});
