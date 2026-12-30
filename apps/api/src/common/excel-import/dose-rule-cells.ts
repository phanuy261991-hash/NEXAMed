import { IMPORT_DOSE_AGE_UNIT_LABELS, IMPORT_DOSE_RULE_KIND_LABELS, parseImportDoseAgeUnit, parseImportDoseRuleKind, parseImportInteger, parseImportStrength } from '@nexamed/core';
import type { DoseRuleFields } from '../dose-rule-columns';
import type { Cell, ImportColumnBase, ImportRecord } from './excel-import';

/** Phần Excel của một quy tắc liều, dùng chung cho sheet "Quy tắc liều" của file Thuốc (#334) và file "Liều trẻ em" (#366). */
export const DOSE_RULE_FIELD_COLUMNS: (ImportColumnBase & { requirement: 'required' | 'optional' })[] = [
  { key: 'ageFrom', label: 'Tuổi từ', requirement: 'optional', width: 9, guide: 'Số nguyên 0..1200, tính từ mốc này (bao gồm). Để trống = không giới hạn dưới. Điền cùng cột "Đơn vị tuổi từ".' },
  { key: 'ageFromUnit', label: 'Đơn vị tuổi từ', requirement: 'optional', width: 12, guide: 'ngày / tháng / tuổi.' },
  { key: 'ageTo', label: 'Tuổi đến', requirement: 'optional', width: 9, guide: 'Mốc tuổi KHÔNG TÍNH (khoảng nửa mở: 12 tuổi nghĩa là đến 11 tuổi 11 tháng). Phải lớn hơn "Tuổi từ". Để trống = không giới hạn trên.' },
  { key: 'ageToUnit', label: 'Đơn vị tuổi đến', requirement: 'optional', width: 12, guide: 'ngày / tháng / tuổi.' },
  { key: 'weightFrom', label: 'Cân nặng từ kg', requirement: 'optional', width: 12, guide: 'Cân nặng tối thiểu, kg (tối đa 3 chữ số thập phân). Để trống = không giới hạn.' },
  { key: 'weightTo', label: 'Cân nặng đến kg', requirement: 'optional', width: 12, guide: 'Cân nặng KHÔNG TÍNH, kg; phải lớn hơn "Cân nặng từ kg". Để trống = không giới hạn.' },
  { key: 'kind', label: 'Kiểu liều', requirement: 'required', width: 18, guide: 'mg/kg/ngày (tổng liều cả ngày theo cân nặng) · mg/kg/lần · Cố định mỗi lần (mg) · Không dùng (chống chỉ định theo tuổi — cần khoảng tuổi, bỏ qua mọi cột liều).' },
  { key: 'doseLow', label: 'Liều thấp', requirement: 'optional', width: 10, guide: 'Bắt buộc trừ kiểu "Không dùng". Đơn vị theo kiểu liều: mg/kg/ngày, mg/kg/lần hoặc mg/lần. Số dương, tối đa 3 chữ số thập phân.' },
  { key: 'doseHigh', label: 'Liều cao', requirement: 'optional', width: 10, guide: 'Bắt buộc trừ kiểu "Không dùng"; không nhỏ hơn "Liều thấp".' },
  { key: 'dosesPerDayMin', label: 'Số lần ngày tối thiểu', requirement: 'optional', width: 14, guide: 'Số lần dùng mỗi ngày ít nhất (1..24), tuỳ chọn.' },
  { key: 'dosesPerDayMax', label: 'Số lần ngày tối đa', requirement: 'optional', width: 14, guide: 'Số lần dùng mỗi ngày nhiều nhất (1..24), không nhỏ hơn mức tối thiểu; tuỳ chọn.' },
  { key: 'minIntervalHours', label: 'Cách nhau tối thiểu giờ', requirement: 'optional', width: 14, guide: 'Khoảng cách tối thiểu giữa hai lần dùng, giờ (1..72), tuỳ chọn.' },
  { key: 'maxPerDoseMg', label: 'Trần mỗi lần mg', requirement: 'optional', width: 13, guide: 'Trần liều một lần, mg, tuỳ chọn.' },
  { key: 'maxPerDay', label: 'Trần mỗi ngày', requirement: 'optional', width: 13, guide: 'Trần cả ngày, tuỳ chọn: mg/kg với hai kiểu theo cân nặng, mg với kiểu cố định.' },
];

/** Cột ứng với đường dẫn lỗi của schema quy tắc liều, để báo lỗi đúng ô. */
export const DOSE_RULE_ISSUE_COLUMN: Record<string, string> = {
  label: 'label',
  ageFrom: 'ageFrom',
  ageTo: 'ageTo',
  weightFromKg: 'weightFrom',
  weightToKg: 'weightTo',
  kind: 'kind',
  doseLow: 'doseLow',
  doseHigh: 'doseHigh',
  dosesPerDayMin: 'dosesPerDayMin',
  dosesPerDayMax: 'dosesPerDayMax',
  minIntervalHours: 'minIntervalHours',
  maxPerDoseMg: 'maxPerDoseMg',
  maxPerDay: 'maxPerDay',
};

/** Quy tắc liều → giá trị các ô ở file xuất. */
export function doseRuleRecord(r: DoseRuleFields): ImportRecord {
  return {
    ageFrom: r.ageFrom?.value ?? '',
    ageFromUnit: r.ageFrom ? IMPORT_DOSE_AGE_UNIT_LABELS[r.ageFrom.unit] : '',
    ageTo: r.ageTo?.value ?? '',
    ageToUnit: r.ageTo ? IMPORT_DOSE_AGE_UNIT_LABELS[r.ageTo.unit] : '',
    weightFrom: r.weightFromKg ?? '',
    weightTo: r.weightToKg ?? '',
    kind: IMPORT_DOSE_RULE_KIND_LABELS[r.kind],
    doseLow: r.doseLow ?? '',
    doseHigh: r.doseHigh ?? '',
    dosesPerDayMin: r.dosesPerDayMin ?? '',
    dosesPerDayMax: r.dosesPerDayMax ?? '',
    minIntervalHours: r.minIntervalHours ?? '',
    maxPerDoseMg: r.maxPerDoseMg ?? '',
    maxPerDay: r.maxPerDay ?? '',
  };
}

/** Đọc các ô của một dòng thành giá trị chưa kiểm bằng schema; `null` là có ô sai (đã báo qua `report`). */
export function readDoseRuleCells(c: Record<string, Cell>, report: (reason: string, key: string) => void) {
  let bad = false;
  const fail = (reason: string, key: string): undefined => {
    report(reason, key);
    bad = true;
    return undefined;
  };
  const age = (valueKey: string, unitKey: string): { value: number; unit: 'DAY' | 'MONTH' | 'YEAR' } | null | undefined => {
    const v = parseImportInteger(c[valueKey]);
    const u = parseImportDoseAgeUnit(c[unitKey]);
    if (!v.ok) return fail('Tuổi phải là số nguyên không âm.', valueKey);
    if (!u.ok) return fail('Đơn vị tuổi phải là ngày, tháng hoặc tuổi.', unitKey);
    if (v.value === null && u.value === null) return null;
    if (v.value === null) return fail('Thiếu số tuổi (đã có đơn vị).', valueKey);
    if (u.value === null) return fail('Thiếu đơn vị tuổi (ngày, tháng hoặc tuổi).', unitKey);
    return { value: v.value, unit: u.value };
  };
  const amount = (key: string, label: string): number | null | undefined => {
    const v = parseImportStrength(c[key]);
    if (!v.ok) return fail(`${label} phải là số (tối đa 3 chữ số thập phân).`, key);
    return v.value === null ? null : v.value / 1000;
  };
  const count = (key: string, label: string): number | null | undefined => {
    const v = parseImportInteger(c[key]);
    if (!v.ok) return fail(`${label} phải là số nguyên không âm.`, key);
    return v.value;
  };
  const kind = parseImportDoseRuleKind(c.kind);
  if (!kind.ok) fail('Kiểu liều phải là mg/kg/ngày, mg/kg/lần, Cố định mỗi lần hoặc Không dùng.', 'kind');
  else if (kind.value === null) fail('Thiếu Kiểu liều.', 'kind');
  const fields = {
    ageFrom: age('ageFrom', 'ageFromUnit'),
    ageTo: age('ageTo', 'ageToUnit'),
    weightFromKg: amount('weightFrom', 'Cân nặng từ'),
    weightToKg: amount('weightTo', 'Cân nặng đến'),
    kind: kind.ok ? kind.value : null,
    doseLow: amount('doseLow', 'Liều thấp'),
    doseHigh: amount('doseHigh', 'Liều cao'),
    dosesPerDayMin: count('dosesPerDayMin', 'Số lần ngày tối thiểu'),
    dosesPerDayMax: count('dosesPerDayMax', 'Số lần ngày tối đa'),
    minIntervalHours: count('minIntervalHours', 'Cách nhau tối thiểu'),
    maxPerDoseMg: amount('maxPerDoseMg', 'Trần mỗi lần'),
    maxPerDay: amount('maxPerDay', 'Trần mỗi ngày'),
  };
  return bad ? null : fields;
}
