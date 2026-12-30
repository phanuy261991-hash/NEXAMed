import type { DoseAgeBound, DoseAgeUnit, DoseRuleKind, DrugDoseRuleInput, DrugDoseRuleItem } from '@nexamed/shared';

/**
 * Quy tắc liều của thuốc ở form Thuốc (docs/DECISIONS.md #334, mockup đã duyệt 10/12/2026). Hàm thuần: đổi giữa chuỗi người dùng gõ (có thể gõ dở, "2,5") và dữ liệu gửi lên máy chủ,
 * kiểm hợp lệ sớm tại form (khớp luật máy chủ: `drugDoseRuleInputSchema` + chồng khoảng ở `findOverlappingDoseRules`), mô tả một dòng cho bảng và tính "Xem thử".
 * `apps/web` không import giá trị từ `@nexamed/shared`/`@nexamed/core` nên các hằng/hàm dưới đây khai báo tại chỗ; `dose-rule-form.spec.ts` giữ chúng khớp luật máy chủ.
 */
export const MAX_DOSE_RULES = 12;

export const AGE_UNIT_OPTIONS: { value: DoseAgeUnit; label: string }[] = [
  { value: 'DAY', label: 'ngày' },
  { value: 'MONTH', label: 'tháng' },
  { value: 'YEAR', label: 'tuổi' },
];
export const AGE_UNIT_WORD: Record<DoseAgeUnit, string> = { DAY: 'ngày', MONTH: 'tháng', YEAR: 'tuổi' };

export const RULE_KIND_CARDS: { kind: DoseRuleKind; title: string; description: string; chip: string }[] = [
  { kind: 'PER_KG_PER_DAY', title: 'mg/kg/ngày chia N lần', description: 'Nhập tổng liều cả ngày theo cân nặng, chia 2–3 lần.', chip: 'mg/kg/ngày' },
  { kind: 'PER_KG_PER_DOSE', title: 'mg/kg/lần, cách giờ', description: 'Nhập liều mỗi lần theo cân nặng và khoảng cách giữa hai lần.', chip: 'mg/kg/lần' },
  { kind: 'FIXED_PER_DOSE', title: 'Liều cố định mỗi lần', description: 'Dùng cho người lớn, không phụ thuộc cân nặng.', chip: 'Liều cố định/lần' },
  { kind: 'CONTRAINDICATED', title: 'Không dùng (chống chỉ định theo tuổi)', description: 'Chỉ cần khoảng tuổi, không nhập liều.', chip: 'Không dùng' },
];
export const RULE_KIND_CHIP: Record<DoseRuleKind, string> = Object.fromEntries(RULE_KIND_CARDS.map((c) => [c.kind, c.chip])) as Record<DoseRuleKind, string>;

/** Một dòng quy tắc trong form — giữ CHUỖI để gõ dở không bị mất. `key` ổn định cho React. */
export interface DoseRuleRow {
  key: string;
  label: string;
  ageFromValue: string;
  ageFromUnit: DoseAgeUnit;
  ageToValue: string;
  ageToUnit: DoseAgeUnit;
  weightFrom: string;
  weightTo: string;
  kind: DoseRuleKind;
  doseLow: string;
  doseHigh: string;
  minIntervalHours: string;
  dosesPerDayMax: string;
  maxPerDose: string;
  maxPerDay: string;
}

export const EMPTY_DOSE_RULE_ROW: Omit<DoseRuleRow, 'key'> = {
  label: '',
  ageFromValue: '',
  ageFromUnit: 'YEAR',
  ageToValue: '',
  ageToUnit: 'YEAR',
  weightFrom: '',
  weightTo: '',
  kind: 'PER_KG_PER_DOSE',
  doseLow: '',
  doseHigh: '',
  minIntervalHours: '',
  dosesPerDayMax: '',
  maxPerDose: '',
  maxPerDay: '',
};

let rowSeq = 0;
export function newDoseRuleRow(patch: Partial<DoseRuleRow> = {}): DoseRuleRow {
  rowSeq += 1;
  return { ...EMPTY_DOSE_RULE_ROW, key: `rule-${rowSeq}`, ...patch };
}

/** 2,5 → "2,5"; 1000 → "1000" (kiểu số Việt, gõ lại được). */
const toText = (v: number | null): string => (v === null ? '' : String(v).replace('.', ','));

/** Số dương gõ kiểu Việt ("2,5"); trống hoặc sai định dạng = `null`; tối đa 3 chữ số thập phân (lưu ×1000). */
export function parsePositive(text: string): number | null {
  const t = text.trim().replace(',', '.');
  if (t === '' || !/^\d*\.?\d+$/.test(t)) return null;
  const v = Number(t);
  if (!Number.isFinite(v) || v <= 0 || v > 1_000_000) return null;
  return Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6 ? v : null;
}

function parseInteger(text: string, min: number, max: number): number | null {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return null;
  const v = Number(t);
  return v >= min && v <= max ? v : null;
}

export function ruleRowFromItem(item: DrugDoseRuleItem): DoseRuleRow {
  return newDoseRuleRow({
    label: item.label,
    ageFromValue: item.ageFrom ? String(item.ageFrom.value) : '',
    ageFromUnit: item.ageFrom?.unit ?? 'YEAR',
    ageToValue: item.ageTo ? String(item.ageTo.value) : '',
    ageToUnit: item.ageTo?.unit ?? 'YEAR',
    weightFrom: toText(item.weightFromKg),
    weightTo: toText(item.weightToKg),
    kind: item.kind,
    doseLow: toText(item.doseLow),
    doseHigh: toText(item.doseHigh),
    minIntervalHours: item.minIntervalHours === null ? '' : String(item.minIntervalHours),
    dosesPerDayMax: item.dosesPerDayMax === null ? '' : String(item.dosesPerDayMax),
    maxPerDose: toText(item.maxPerDoseMg),
    maxPerDay: toText(item.maxPerDay),
  });
}

export function ruleRowsFromItems(items: readonly DrugDoseRuleItem[] | undefined): DoseRuleRow[] {
  return (items ?? []).map(ruleRowFromItem);
}

function ageBound(value: string, unit: DoseAgeUnit): DoseAgeBound | null {
  const v = parseInteger(value, 0, 1200);
  return v === null ? null : { value: v, unit };
}

/** Dòng form → tải gửi lên máy chủ (đã qua `validateRuleRow` thì chắc hợp lệ). "Không dùng" không mang liều/trần. */
export function buildDoseRule(row: DoseRuleRow): DrugDoseRuleInput {
  const contra = row.kind === 'CONTRAINDICATED';
  return {
    label: row.label.trim(),
    ageFrom: ageBound(row.ageFromValue, row.ageFromUnit),
    ageTo: ageBound(row.ageToValue, row.ageToUnit),
    weightFromKg: parsePositive(row.weightFrom),
    weightToKg: parsePositive(row.weightTo),
    kind: row.kind,
    doseLow: contra ? null : parsePositive(row.doseLow),
    doseHigh: contra ? null : parsePositive(row.doseHigh),
    dosesPerDayMin: null,
    dosesPerDayMax: contra ? null : parseInteger(row.dosesPerDayMax, 1, 24),
    minIntervalHours: contra ? null : parseInteger(row.minIntervalHours, 1, 72),
    maxPerDoseMg: contra ? null : parsePositive(row.maxPerDose),
    maxPerDay: contra ? null : parsePositive(row.maxPerDay),
  };
}

export function buildDoseRules(rows: readonly DoseRuleRow[]): DrugDoseRuleInput[] {
  return rows.map(buildDoseRule);
}

export type RuleField = 'label' | 'ageFrom' | 'ageTo' | 'weightFrom' | 'weightTo' | 'doseLow' | 'doseHigh' | 'minIntervalHours' | 'dosesPerDayMax' | 'maxPerDose' | 'maxPerDay';
export type RuleErrors = Partial<Record<RuleField, string>>;

const DAYS: Record<DoseAgeUnit, number> = { DAY: 1, MONTH: 30.4375, YEAR: 365.25 };
export const ageDays = (b: DoseAgeBound) => b.value * DAYS[b.unit];

/** Lỗi từng ô của một dòng (rỗng = hợp lệ). Khớp `drugDoseRuleInputSchema` ở máy chủ. */
export function validateRuleRow(row: DoseRuleRow): RuleErrors {
  const e: RuleErrors = {};
  const optionalNumber = (text: string, field: RuleField, message: string) => {
    if (text.trim() !== '' && parsePositive(text) === null) e[field] = message;
  };
  const optionalInt = (text: string, field: RuleField, min: number, max: number, message: string) => {
    if (text.trim() !== '' && parseInteger(text, min, max) === null) e[field] = message;
  };
  if (row.ageFromValue.trim() !== '' && ageBound(row.ageFromValue, row.ageFromUnit) === null) e.ageFrom = 'Nhập số nguyên từ 0.';
  if (row.ageToValue.trim() !== '' && ageBound(row.ageToValue, row.ageToUnit) === null) e.ageTo = 'Nhập số nguyên từ 0.';
  const from = ageBound(row.ageFromValue, row.ageFromUnit);
  const to = ageBound(row.ageToValue, row.ageToUnit);
  if (to && to.value === 0) e.ageTo = 'Tuổi “đến” phải lớn hơn 0.';
  if (from && to && !e.ageTo && ageDays(from) >= ageDays(to)) e.ageTo = 'Tuổi “đến” phải lớn hơn tuổi “từ”.';
  optionalNumber(row.weightFrom, 'weightFrom', 'Nhập số dương (tối đa 3 chữ số thập phân).');
  optionalNumber(row.weightTo, 'weightTo', 'Nhập số dương (tối đa 3 chữ số thập phân).');
  const wFrom = parsePositive(row.weightFrom);
  const wTo = parsePositive(row.weightTo);
  if (wFrom !== null && wTo !== null && wFrom >= wTo) e.weightTo = 'Cân nặng “đến” phải lớn hơn cân nặng “từ”.';
  if (row.kind === 'CONTRAINDICATED') {
    if (!from && !to && !e.ageFrom && !e.ageTo) e.ageFrom = 'Quy tắc “Không dùng” cần khoảng tuổi (từ hoặc đến).';
    return e;
  }
  const low = parsePositive(row.doseLow);
  const high = parsePositive(row.doseHigh);
  if (low === null) e.doseLow = row.doseLow.trim() === '' ? 'Nhập liều thấp.' : 'Nhập số dương (tối đa 3 chữ số thập phân).';
  if (high === null) e.doseHigh = row.doseHigh.trim() === '' ? 'Nhập liều cao.' : 'Nhập số dương (tối đa 3 chữ số thập phân).';
  if (low !== null && high !== null && low > high) e.doseHigh = 'Liều cao phải không nhỏ hơn liều thấp.';
  optionalInt(row.minIntervalHours, 'minIntervalHours', 1, 72, 'Nhập số giờ từ 1 đến 72.');
  optionalInt(row.dosesPerDayMax, 'dosesPerDayMax', 1, 24, 'Nhập số lần từ 1 đến 24.');
  optionalNumber(row.maxPerDose, 'maxPerDose', 'Nhập số dương (tối đa 3 chữ số thập phân).');
  optionalNumber(row.maxPerDay, 'maxPerDay', 'Nhập số dương (tối đa 3 chữ số thập phân).');
  return e;
}

/** Khoảng tuổi theo ngày, nửa mở [từ, đến) — cùng cách tính xấp xỉ với `findOverlappingDoseRules` ở packages/core. */
function rangeOverlap(a: DoseRuleRow, b: DoseRuleRow): boolean {
  const aFrom = ageBound(a.ageFromValue, a.ageFromUnit);
  const aTo = ageBound(a.ageToValue, a.ageToUnit);
  const bFrom = ageBound(b.ageFromValue, b.ageFromUnit);
  const bTo = ageBound(b.ageToValue, b.ageToUnit);
  const eps = 1e-9;
  const ageOverlap = (aFrom ? ageDays(aFrom) : 0) < (bTo ? ageDays(bTo) : Infinity) - eps && (bFrom ? ageDays(bFrom) : 0) < (aTo ? ageDays(aTo) : Infinity) - eps;
  const aw = [parsePositive(a.weightFrom) ?? 0, parsePositive(a.weightTo) ?? Infinity] as const;
  const bw = [parsePositive(b.weightFrom) ?? 0, parsePositive(b.weightTo) ?? Infinity] as const;
  return ageOverlap && aw[0] < bw[1] - eps && bw[0] < aw[1] - eps;
}

const ruleName = (r: DoseRuleRow) => (r.label.trim() ? `“${r.label.trim()}”` : `(${describeAge(rowAge(r))})`);

/** Dòng `candidate` chồng khoảng tuổi + cân nặng với dòng nào khác trong `others` — trả về dòng đầu tiên chồng (để nêu tên trong thông báo), hoặc `null`. */
export function findOverlappingRow(candidate: DoseRuleRow, others: readonly DoseRuleRow[]): DoseRuleRow | null {
  return others.find((o) => o.key !== candidate.key && rangeOverlap(candidate, o)) ?? null;
}

export function overlapMessage(candidate: DoseRuleRow, other: DoseRuleRow): string {
  return `Khoảng tuổi và cân nặng chồng lên dòng ${ruleName(other)}. Sửa lại để hai khoảng không giẫm lên nhau; chưa sửa thì chưa lưu được.`;
}

/** Lỗi toàn bộ quy tắc của thuốc (rỗng = hợp lệ): từng dòng hợp lệ, không chồng khoảng, có hàm lượng khi có quy tắc theo mg. Khớp `assertDoseRulesValid` ở máy chủ. */
export function validateDoseRules(rows: readonly DoseRuleRow[], strengthMg: string, strengthPer: string): string[] {
  const issues: string[] = [];
  const mg = parsePositive(strengthMg);
  const per = parsePositive(strengthPer);
  if (strengthMg.trim() !== '' && mg === null) issues.push('Hàm lượng phải là số dương.');
  if (strengthPer.trim() !== '' && per === null) issues.push('“Trong mỗi” phải là số dương.');
  if ((mg === null) !== (per === null) && issues.length === 0) issues.push(mg === null ? 'Nhập hàm lượng (mg).' : 'Nhập “Trong mỗi” (số đơn vị liều chứa hàm lượng này).');
  if (rows.some((r) => r.kind !== 'CONTRAINDICATED') && (mg === null || per === null) && issues.length === 0) {
    issues.push('Nhập hàm lượng của thuốc (mg trong mỗi đơn vị liều) để hệ thống đổi liều mg sang viên/mL.');
  }
  rows.forEach((row, i) => {
    if (Object.keys(validateRuleRow(row)).length > 0) issues.push(`Dòng quy tắc ${i + 1} còn thiếu hoặc sai thông tin.`);
    const other = rows.slice(0, i).find((o) => rangeOverlap(row, o));
    if (other) issues.push(`Dòng ${ruleName(row)} ${overlapMessage(row, other).charAt(0).toLowerCase()}${overlapMessage(row, other).slice(1)}`);
  });
  return issues;
}

// ---------------------------------------------------------------------------- hiển thị

export const fmt = (v: number | null): string => (v === null ? '' : v.toLocaleString('vi-VN', { maximumFractionDigits: 3 }));
const bound = (b: DoseAgeBound) => `${b.value} ${AGE_UNIT_WORD[b.unit]}`;

function rowAge(r: DoseRuleRow): { ageFrom: DoseAgeBound | null; ageTo: DoseAgeBound | null } {
  return { ageFrom: ageBound(r.ageFromValue, r.ageFromUnit), ageTo: ageBound(r.ageToValue, r.ageToUnit) };
}

/** "1 tháng – dưới 12 tuổi" / "Dưới 1 tháng" / "Từ 12 tuổi" / "Mọi lứa tuổi". */
export function describeAge(rule: { ageFrom: DoseAgeBound | null; ageTo: DoseAgeBound | null }): string {
  if (rule.ageFrom && rule.ageTo) return `${bound(rule.ageFrom)} – dưới ${bound(rule.ageTo)}`;
  if (rule.ageTo) return `Dưới ${bound(rule.ageTo)}`;
  if (rule.ageFrom) return `Từ ${bound(rule.ageFrom)}`;
  return 'Mọi lứa tuổi';
}

/** "Từ 40 kg" / "5 – 20 kg" / "Dưới 12 kg" / "—". */
export function describeWeight(rule: Pick<DrugDoseRuleItem, 'weightFromKg' | 'weightToKg'>): string {
  if (rule.weightFromKg !== null && rule.weightToKg !== null) return `${fmt(rule.weightFromKg)} – ${fmt(rule.weightToKg)} kg`;
  if (rule.weightToKg !== null) return `Dưới ${fmt(rule.weightToKg)} kg`;
  if (rule.weightFromKg !== null) return `Từ ${fmt(rule.weightFromKg)} kg`;
  return '—';
}

const range = (low: number | null, high: number | null): string => (low === null || high === null ? '' : low === high ? fmt(low) : `${fmt(low)} – ${fmt(high)}`);

/** Cột "Liều": "10 – 15 mg/kg" / "500 – 1.000 mg" / "—". */
export function describeDose(rule: Pick<DrugDoseRuleItem, 'kind' | 'doseLow' | 'doseHigh'>): string {
  if (rule.kind === 'CONTRAINDICATED') return '—';
  const unit = rule.kind === 'FIXED_PER_DOSE' ? 'mg' : 'mg/kg';
  return `${range(rule.doseLow, rule.doseHigh)} ${unit}`;
}

/** Cột "Số lần / cách giờ": "Cách ≥ 4 giờ, tối đa 4 lần/ngày". */
export function describeFrequency(rule: Pick<DrugDoseRuleItem, 'kind' | 'minIntervalHours' | 'dosesPerDayMax'>): string {
  if (rule.kind === 'CONTRAINDICATED') return '—';
  const parts = [rule.minIntervalHours !== null ? `Cách ≥ ${rule.minIntervalHours} giờ` : null, rule.dosesPerDayMax !== null ? `tối đa ${rule.dosesPerDayMax} lần/ngày` : null].filter(Boolean) as string[];
  if (parts.length === 0) return '—';
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Cột "Tối đa": "60 mg/kg/ngày" / "4.000 mg/ngày" / "Chống chỉ định theo tuổi". */
export function describeMax(rule: Pick<DrugDoseRuleItem, 'kind' | 'maxPerDay' | 'maxPerDoseMg'>): string {
  if (rule.kind === 'CONTRAINDICATED') return 'Chống chỉ định theo tuổi';
  const parts: string[] = [];
  if (rule.maxPerDoseMg !== null) parts.push(`${fmt(rule.maxPerDoseMg)} mg/lần`);
  if (rule.maxPerDay !== null) parts.push(`${fmt(rule.maxPerDay)} ${rule.kind === 'FIXED_PER_DOSE' ? 'mg' : 'mg/kg'}/ngày`);
  return parts.length === 0 ? '—' : parts.join(', ');
}

/** Mục chỉ xem (chi tiết thuốc) từ một dòng form hoặc một mục máy chủ — dùng chung để vẽ bảng. */
export function itemFromRow(row: DoseRuleRow): DrugDoseRuleItem {
  const rule = buildDoseRule(row);
  return { id: row.key, sortOrder: 0, ...rule, label: rule.label };
}

// ---------------------------------------------------------------------------- xem thử

const trimNumber = (v: number, digits = 1) => v.toLocaleString('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: digits });

/**
 * "Xem thử": với cân nặng mẫu, quy tắc theo cân nặng cho khoảng liều mỗi lần (mg → đơn vị liều) và trần mỗi ngày. `mgPerDoseUnit` = hàm lượng mg ÷ "trong mỗi"; `null` nếu chưa khai.
 * Chỉ các dòng theo cân nặng (mg/kg/ngày, mg/kg/lần) và chỉ khi cân nặng mẫu nằm trong khoảng cân nặng của dòng (nếu dòng có giới hạn).
 */
export function previewRuleText(row: DoseRuleRow, weightKg: number, mgPerDoseUnit: number | null, doseUnit: string): string | null {
  if (row.kind === 'CONTRAINDICATED' || row.kind === 'FIXED_PER_DOSE') return null;
  const low = parsePositive(row.doseLow);
  const high = parsePositive(row.doseHigh);
  if (low === null || high === null) return null;
  const wFrom = parsePositive(row.weightFrom);
  const wTo = parsePositive(row.weightTo);
  if ((wFrom !== null && weightKg < wFrom) || (wTo !== null && weightKg >= wTo)) return null;
  const maxDay = parsePositive(row.maxPerDay);
  const maxPerDose = parsePositive(row.maxPerDose);
  const perDose = row.kind === 'PER_KG_PER_DOSE';
  const lowMg = low * weightKg;
  const highMg = Math.min(high * weightKg, perDose ? (maxPerDose ?? Infinity) : Infinity);
  const period = perDose ? 'lần' : 'ngày';
  let text = `${trimNumber(lowMg)} – ${trimNumber(highMg)} mg/${period}`;
  if (mgPerDoseUnit && mgPerDoseUnit > 0) text += ` = ${trimNumber(lowMg / mgPerDoseUnit)} – ${trimNumber(highMg / mgPerDoseUnit)} ${doseUnit}/${period}`;
  if (maxDay !== null) {
    const maxMg = maxDay * weightKg;
    text += `, tối đa ${trimNumber(maxMg)} mg/ngày${mgPerDoseUnit && mgPerDoseUnit > 0 ? ` = ${trimNumber(maxMg / mgPerDoseUnit)} ${doseUnit}/ngày` : ''}`;
  }
  return `${row.label.trim() ? `“${row.label.trim()}”: ` : ''}${text}`;
}
