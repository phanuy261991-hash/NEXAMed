import type { CreateIngredientDoseRuleRequest, DoseAgeBound, DoseRuleKind, IngredientDoseRuleItem } from '@nexamed/shared';
import { foldText } from '../../shared/format/fold-text';
import { isPendingRule } from '../default-rule/default-rule-view';
import { AGE_UNIT_WORD, ageDays, buildDoseRule, fmt, newDoseRuleRow, ruleRowFromItem, validateRuleRow, type DoseRuleRow, type RuleErrors } from '../drug/dose-rule-form';

/** Mô hình thuần của danh mục Liều trẻ em theo hoạt chất (docs/DECISIONS.md #366): câu chữ mô tả quy tắc và phép kiểm của form. */
export const KIND_CARDS: { kind: DoseRuleKind; title: string; description: string }[] = [
  { kind: 'PER_KG_PER_DAY', title: 'mg/kg/ngày chia N lần', description: 'Tổng liều cả ngày theo cân nặng.' },
  { kind: 'PER_KG_PER_DOSE', title: 'mg/kg/lần, cách giờ', description: 'Liều mỗi lần theo cân nặng.' },
  { kind: 'FIXED_PER_DOSE', title: 'Liều cố định mỗi lần', description: 'Không phụ thuộc cân nặng.' },
  { kind: 'CONTRAINDICATED', title: 'Không dùng', description: 'Chống chỉ định theo tuổi.' },
];

type Rule = Pick<IngredientDoseRuleItem, 'names' | 'basisName' | 'ageFrom' | 'ageTo' | 'weightFromKg' | 'weightToKg' | 'kind' | 'doseLow' | 'doseHigh' | 'dosesPerDayMin' | 'dosesPerDayMax' | 'minIntervalHours' | 'maxPerDoseMg' | 'maxPerDay'>;

export const ruleName = (rule: Pick<Rule, 'names'>): string => rule.names.join(' + ');

const age = (b: DoseAgeBound) => `${b.value} ${AGE_UNIT_WORD[b.unit]}`;
const range = (low: number | null, high: number | null) => (low === high ? fmt(low) : `${fmt(low)} đến ${fmt(high)}`);

/** "1 tháng đến dưới 12 tuổi", "2 đến dưới 16 tuổi", "Dưới 2 tuổi". */
export function ruleAge({ ageFrom, ageTo }: Pick<Rule, 'ageFrom' | 'ageTo'>): string {
  if (!ageFrom || ageFrom.value === 0) return `Dưới ${age(ageTo)}`;
  return `${ageFrom.unit === ageTo.unit ? ageFrom.value : age(ageFrom)} đến dưới ${age(ageTo)}`;
}

/** "Từ 5 đến dưới 20 kg"; rỗng nếu quy tắc không giới hạn cân nặng. */
export function ruleWeight({ weightFromKg: from, weightToKg: to }: Pick<Rule, 'weightFromKg' | 'weightToKg'>): string {
  if (from !== null && to !== null) return `Từ ${fmt(from)} đến dưới ${fmt(to)} kg`;
  if (from !== null) return `Từ ${fmt(from)} kg`;
  return to !== null ? `Dưới ${fmt(to)} kg` : '';
}

const DOSE_UNIT: Record<Exclude<DoseRuleKind, 'CONTRAINDICATED'>, string> = { PER_KG_PER_DAY: 'mg/kg/ngày', PER_KG_PER_DOSE: 'mg/kg/lần', FIXED_PER_DOSE: 'mg/lần' };

/** "10 đến 15 mg/kg/lần", "40 đến 50 mg/kg/ngày, chia 2 lần (tính theo Amoxicilin)", "Không dùng". */
export function ruleDose(rule: Pick<Rule, 'names' | 'basisName' | 'kind' | 'doseLow' | 'doseHigh' | 'dosesPerDayMax'> & { dosesPerDayMin?: number | null }): string {
  if (rule.kind === 'CONTRAINDICATED') return 'Không dùng';
  const { dosesPerDayMin: min = null, dosesPerDayMax: max } = rule;
  const split = rule.kind === 'PER_KG_PER_DAY' && max !== null ? `, chia ${min === null ? max : range(min, max)} lần` : '';
  return `${range(rule.doseLow, rule.doseHigh)} ${DOSE_UNIT[rule.kind]}${split}${rule.names.length > 1 ? ` (tính theo ${rule.basisName})` : ''}`;
}

/** "500 mg/lần, 60 mg/kg/ngày, 4 lần/ngày"; "—" nếu không khai. */
export function ruleMax(rule: Pick<Rule, 'kind' | 'maxPerDoseMg' | 'maxPerDay' | 'dosesPerDayMax'>): string {
  if (rule.kind === 'CONTRAINDICATED') return '—';
  const parts = [
    rule.maxPerDoseMg !== null && `${fmt(rule.maxPerDoseMg)} mg/lần`,
    rule.maxPerDay !== null && `${fmt(rule.maxPerDay)} ${rule.kind === 'FIXED_PER_DOSE' ? 'mg' : 'mg/kg'}/ngày`,
    rule.kind !== 'PER_KG_PER_DAY' && rule.dosesPerDayMax !== null && `${rule.dosesPerDayMax} lần/ngày`,
  ].filter(Boolean);
  return parts.join(', ') || '—';
}

export const ruleInterval = (rule: Pick<Rule, 'minIntervalHours'>): string => (rule.minIntervalHours === null ? '—' : `${rule.minIntervalHours} giờ`);

const nameKey = (name: string) => foldText(name).replace(/[^a-z0-9]+/g, ' ').trim();

export interface IngredientNames {
  name: string;
  altNames: readonly string[];
}

/** Quy tắc đang áp dụng cho thuốc có đúng các hoạt chất này (so cả tên khác). Khớp `matchesIngredientSet` ở máy chủ. */
export function activeRulesFor(rules: readonly IngredientDoseRuleItem[], ingredients: readonly IngredientNames[]): IngredientDoseRuleItem[] {
  const forms = ingredients.map((i) => [i.name, ...i.altNames].map(nameKey));
  const indexOf = (name: string) => forms.findIndex((f) => f.includes(nameKey(name)));
  return rules.filter((r) => {
    const found = new Set(r.names.map(indexOf));
    return !isPendingRule(r) && r.names.length === ingredients.length && !found.has(-1) && found.size === ingredients.length;
  });
}

// ---- form

export interface IngredientDoseForm {
  names: string[];
  basisName: string;
  source: string;
  row: DoseRuleRow;
}
export interface IngredientDoseFormErrors {
  names?: string;
  basisName?: string;
  source?: string;
  row: RuleErrors;
}

export function formFromItem(item: IngredientDoseRuleItem | undefined): IngredientDoseForm {
  if (!item) return { names: [], basisName: '', source: '', row: newDoseRuleRow() };
  return { names: item.names, basisName: item.basisName, source: item.source, row: ruleRowFromItem({ ...item, label: '', sortOrder: 0 }) };
}

/** Một hoạt chất thì tính liều theo chính nó; bỏ hoạt chất đang tính liều thì phải chọn lại. */
export function withNames(form: IngredientDoseForm, names: string[]): IngredientDoseForm {
  return { ...form, names, basisName: names.length === 1 ? names[0]! : names.includes(form.basisName) && form.names.length > 1 ? form.basisName : '' };
}

const MAX_AGE: DoseAgeBound = { value: 16, unit: 'YEAR' };

/** `null` là hợp lệ. Khớp `createIngredientDoseRuleRequestSchema` ở máy chủ. */
export function formErrors(form: IngredientDoseForm): IngredientDoseFormErrors | null {
  const row = validateRuleRow(form.row);
  const { ageTo } = buildDoseRule(form.row);
  if (!row.ageTo) {
    if (ageTo === null) row.ageTo = 'Nhập tuổi “đến”.';
    else if (ageDays(ageTo) > ageDays(MAX_AGE)) row.ageTo = 'Tuổi “đến” tối đa 16 tuổi.';
  }
  const errors: IngredientDoseFormErrors = { row };
  if (form.names.length === 0) errors.names = 'Chọn hoạt chất.';
  else if (form.basisName === '') errors.basisName = 'Chọn hoạt chất dùng để tính liều.';
  if (form.source.trim() === '') errors.source = 'Nhập nguồn.';
  return Object.keys(row).length > 0 || errors.names || errors.basisName || errors.source ? errors : null;
}

/** Gọi sau khi `formErrors` trả `null`. Form không có ô "tối thiểu lần/ngày" nên giữ giá trị cũ khi mức tối đa không đổi. */
export function requestOf(form: IngredientDoseForm, item?: IngredientDoseRuleItem): CreateIngredientDoseRuleRequest {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { label, ageTo, ...rule } = buildDoseRule(form.row);
  const keepMin = item !== undefined && rule.dosesPerDayMax !== null && rule.dosesPerDayMax === item.dosesPerDayMax;
  return { ...rule, ageTo: ageTo!, dosesPerDayMin: keepMin ? item.dosesPerDayMin : null, names: form.names, basisName: form.basisName, source: form.source.trim() };
}
