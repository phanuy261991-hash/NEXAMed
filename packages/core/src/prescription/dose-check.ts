import { daysBetweenDates } from '../growth/growth-age';

/**
 * Kiểm soát liều khi kê đơn (docs/DECISIONS.md #334): đối chiếu liều trên đơn với quy tắc phòng khám nhập ở từng thuốc (khoảng tuổi/cân nặng, mg/kg hoặc liều cố định,
 * trần mỗi lần/mỗi ngày, chống chỉ định theo tuổi) và tính gợi ý liều. Hàm THUẦN: không đọc đồng hồ, không gọi CSDL — ngày hôm nay (`asOf`) do nơi gọi truyền vào.
 * Chỉ CẢNH BÁO và GỢI Ý, kết luận thuộc về bác sĩ. Quy tắc có thể là của riêng thuốc (#334) hoặc theo hoạt chất cho trẻ em (#366, `ingredientNameByDrugId`). Cảnh báo "chặn được" (`blockable`) là loại phòng khám có thể bật chặn ký.
 */

export type DoseRuleKind = 'PER_KG_PER_DAY' | 'PER_KG_PER_DOSE' | 'FIXED_PER_DOSE' | 'CONTRAINDICATED';
export type DoseAgeUnit = 'DAY' | 'MONTH' | 'YEAR';

export interface DoseAgeBound {
  value: number;
  unit: DoseAgeUnit;
}

/** Một dòng quy tắc của một thuốc. Khoảng tuổi nửa mở [từ, đến); trống = không giới hạn. */
export interface DoseRule {
  id: string;
  label: string;
  ageFrom: DoseAgeBound | null;
  ageTo: DoseAgeBound | null;
  weightFromKg: number | null;
  weightToKg: number | null;
  kind: DoseRuleKind;
  /** mg/kg/ngày (PER_KG_PER_DAY), mg/kg/lần (PER_KG_PER_DOSE) hoặc mg/lần (FIXED_PER_DOSE). */
  doseLow: number | null;
  doseHigh: number | null;
  dosesPerDayMin: number | null;
  dosesPerDayMax: number | null;
  minIntervalHours: number | null;
  /** Trần tuyệt đối mỗi lần, mg. */
  maxPerDoseMg: number | null;
  /** Trần mỗi ngày: mg/kg với hai kiểu theo cân nặng, mg với liều cố định. */
  maxPerDay: number | null;
}

/** Hàm lượng của thuốc: `mgPerDoseUnit` = mg hoạt chất trong MỘT đơn vị liều (1 viên, 1 mL...). `null` = thuốc chưa khai hàm lượng (chỉ kiểm tuổi). */
export interface DoseCheckLine {
  lineKey: string;
  drugId: string;
  drugName: string;
  mgPerDoseUnit: number | null;
  doseUnitName: string;
  /** Bước liều nhỏ nhất của thuốc (¼ viên, 0,1 mL...). */
  doseStep: number;
  /** Lượng của TỪNG lần dùng (chỉ các buổi có liều), theo đơn vị liều. */
  doseAmounts: number[];
  /** `false` với kiểu "Khi cần": không biết số lần mỗi ngày nên không kiểm tổng ngày. */
  dailyKnown: boolean;
}

export interface DoseCheckPatient {
  dob: string;
  /** Ngày kê đơn (YYYY-MM-DD, giờ Việt Nam) — do nơi gọi truyền vào. */
  asOf: string;
  weightKg: number | null;
  weightMeasuredOn: string | null;
}

export type DoseFindingCode = 'CONTRAINDICATED_AGE' | 'OVER_MAX_PER_DOSE' | 'OVER_MAX_PER_DAY' | 'ABOVE_RULE_DOSE' | 'BELOW_RULE_DOSE' | 'DOSES_PER_DAY_OUT_OF_RULE';

export interface DoseFinding {
  /** Khoá ổn định để "Bỏ qua cảnh báo này". */
  key: string;
  code: DoseFindingCode;
  drugId: string;
  /** Dòng mà cảnh báo hiện (cảnh báo theo ngày hiện ở dòng CUỐI của thuốc đó). */
  lineKey: string;
  ruleId: string;
  /** `blockable`: phòng khám có thể bật chặn ký (chống chỉ định tuổi, vượt mức tối đa). `warning`: luôn chỉ cảnh báo. */
  severity: 'warning' | 'blockable';
  message: string;
}

export interface DoseSuggestion {
  lineKey: string;
  drugId: string;
  ruleId: string;
  text: string;
  /** Khoảng liều mỗi lần theo đơn vị liều, đã làm tròn VÀO TRONG theo bước liều (không vượt khoảng quy tắc). */
  low: number;
  high: number;
  /** Giá trị nút "Áp dụng" (giữa khoảng, làm tròn theo bước liều). */
  applyValue: number;
  unit: string;
}

export interface DoseWeightNotice {
  code: 'WEIGHT_MISSING' | 'WEIGHT_STALE';
  measuredOn: string | null;
  daysAgo: number | null;
  kg: number | null;
  message: string;
}

/** Dòng xác nhận "... trong khoảng quy tắc ..." của thuốc khớp một quy tắc mà không có cảnh báo nào. */
export interface DoseInRule {
  drugId: string;
  lineKey: string;
  ruleId: string;
  message: string;
}

export interface DoseCheckResult {
  findings: DoseFinding[];
  inRule: DoseInRule[];
  suggestions: DoseSuggestion[];
  weightNotice: DoseWeightNotice | null;
}

const DAYS_PER_YEAR_FOR_OVERLAP = 365.25;
const DAYS_PER_MONTH_FOR_OVERLAP = 30.4375;
/** Hạn cân nặng cũ: dưới 2 tuổi 30 ngày, còn lại 90 ngày (chủ dự án chốt 10/12/2026). */
export const DOSE_WEIGHT_STALE_DAYS_UNDER_2Y = 30;
export const DOSE_WEIGHT_STALE_DAYS_OTHER = 90;

// ---------------------------------------------------------------------------- ngày/tuổi

function parseYmd(date: string): [number, number, number] {
  const [y = 0, m = 1, d = 1] = date.split('-').map(Number);
  return [y, m, d];
}

/** Cộng `value` đơn vị tuổi vào ngày YYYY-MM-DD theo LỊCH (tháng/năm cộng đúng, kẹp cuối tháng) để so biên đúng từng ngày. */
export function addAge(date: string, bound: DoseAgeBound): string {
  const [y, m, d] = parseYmd(date);
  if (bound.unit === 'DAY') {
    const dt = new Date(Date.UTC(y, m - 1, d + bound.value));
    return dt.toISOString().slice(0, 10);
  }
  const months = bound.unit === 'MONTH' ? bound.value : bound.value * 12;
  const total = y * 12 + (m - 1) + months;
  const ty = Math.floor(total / 12);
  const tm = total % 12;
  const lastDay = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${String(ty).padStart(4, '0')}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`;
}

/** Bệnh nhân (sinh `dob`) ở ngày `asOf` có nằm trong khoảng tuổi [từ, đến) của quy tắc không. */
export function isAgeInRule(rule: Pick<DoseRule, 'ageFrom' | 'ageTo'>, dob: string, asOf: string): boolean {
  if (rule.ageFrom && asOf < addAge(dob, rule.ageFrom)) return false;
  if (rule.ageTo && asOf >= addAge(dob, rule.ageTo)) return false;
  return true;
}

/** Tuổi dạng chữ cho thông điệp: dưới 1 tháng theo ngày, dưới 2 tuổi theo tháng, còn lại theo tuổi. */
export function formatDoseAge(dob: string, asOf: string): string {
  if (asOf < addAge(dob, { value: 1, unit: 'MONTH' })) return `${Math.max(0, daysBetweenDates(dob, asOf))} ngày`;
  if (asOf < addAge(dob, { value: 24, unit: 'MONTH' })) {
    let months = 1;
    while (asOf >= addAge(dob, { value: months + 1, unit: 'MONTH' })) months += 1;
    return `${months} tháng`;
  }
  let years = 2;
  while (asOf >= addAge(dob, { value: years + 1, unit: 'YEAR' })) years += 1;
  return `${years} tuổi`;
}

const UNIT_WORD: Record<DoseAgeUnit, string> = { DAY: 'ngày', MONTH: 'tháng', YEAR: 'tuổi' };
const boundText = (b: DoseAgeBound) => `${b.value} ${UNIT_WORD[b.unit]}`;

/** "dưới 18 tuổi" / "từ 12 tuổi" / "từ 1 tháng đến dưới 12 tuổi". */
export function describeRuleAge(rule: Pick<DoseRule, 'ageFrom' | 'ageTo'>): string {
  if (rule.ageFrom && rule.ageTo) return `từ ${boundText(rule.ageFrom)} đến dưới ${boundText(rule.ageTo)}`;
  if (rule.ageTo) return `dưới ${boundText(rule.ageTo)}`;
  if (rule.ageFrom) return `từ ${boundText(rule.ageFrom)}`;
  return 'mọi lứa tuổi';
}

// ---------------------------------------------------------------------------- định dạng số

/** Số kiểu Việt Nam: dấu phẩy thập phân, dấu chấm hàng nghìn; bỏ số 0 thừa. */
export function formatDoseNumber(value: number, maxFraction = 1): string {
  const fixed = Number(value.toFixed(maxFraction));
  const [int = '0', frac] = String(fixed).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return frac ? `${grouped},${frac}` : grouped;
}

const EPS = 1e-9;
const toStep = (value: number, step: number, mode: 'nearest' | 'up' | 'down') => {
  const q = value / step;
  const n = mode === 'up' ? Math.ceil(q - EPS) : mode === 'down' ? Math.floor(q + EPS) : Math.round(q);
  return Number((n * step).toFixed(4));
};

// ---------------------------------------------------------------------------- chọn quy tắc

export interface RuleMatch {
  rule: DoseRule | null;
  /** Có nhiều quy tắc cùng khớp tuổi mà chưa có cân nặng để chọn. */
  ambiguousWithoutWeight: boolean;
}

/** Quy tắc áp cho bệnh nhân: khớp tuổi, rồi cân nặng nếu có cân nặng. Không có cân nặng mà còn >1 quy tắc khớp tuổi thì không chọn được. */
export function matchDoseRule(rules: readonly DoseRule[], patient: Pick<DoseCheckPatient, 'dob' | 'asOf' | 'weightKg'>): RuleMatch {
  const byAge = rules.filter((r) => isAgeInRule(r, patient.dob, patient.asOf));
  const byWeight =
    patient.weightKg === null
      ? byAge
      : byAge.filter((r) => (r.weightFromKg === null || patient.weightKg! >= r.weightFromKg) && (r.weightToKg === null || patient.weightKg! < r.weightToKg));
  if (byWeight.length === 1) return { rule: byWeight[0]!, ambiguousWithoutWeight: false };
  return { rule: null, ambiguousWithoutWeight: patient.weightKg === null && byWeight.length > 1 };
}

const approxDays = (b: DoseAgeBound | null, fallback: number) => (b === null ? fallback : b.unit === 'DAY' ? b.value : b.unit === 'MONTH' ? b.value * DAYS_PER_MONTH_FOR_OVERLAP : b.value * DAYS_PER_YEAR_FOR_OVERLAP);

/** Các cặp quy tắc CHỒNG nhau (cùng lúc khớp một người): khoảng tuổi giao nhau VÀ khoảng cân nặng giao nhau. Dùng khi lưu. */
export function findOverlappingDoseRules(rules: readonly Pick<DoseRule, 'id' | 'ageFrom' | 'ageTo' | 'weightFromKg' | 'weightToKg'>[]): [string, string][] {
  const pairs: [string, string][] = [];
  for (let i = 0; i < rules.length; i++) {
    for (let j = i + 1; j < rules.length; j++) {
      const a = rules[i]!;
      const b = rules[j]!;
      const ageOverlap = approxDays(a.ageFrom, 0) < approxDays(b.ageTo, Infinity) - EPS && approxDays(b.ageFrom, 0) < approxDays(a.ageTo, Infinity) - EPS;
      const weightOverlap = (a.weightFromKg ?? 0) < (b.weightToKg ?? Infinity) - EPS && (b.weightFromKg ?? 0) < (a.weightToKg ?? Infinity) - EPS;
      if (ageOverlap && weightOverlap) pairs.push([a.id, b.id]);
    }
  }
  return pairs;
}

// ---------------------------------------------------------------------------- kiểm tra chính

function weightNoticeFor(patient: DoseCheckPatient): DoseWeightNotice | null {
  if (patient.weightKg === null || patient.weightMeasuredOn === null) {
    return { code: 'WEIGHT_MISSING', measuredOn: null, daysAgo: null, kg: null, message: 'Chưa có cân nặng của bệnh nhân nên chưa kiểm được liều theo mg/kg. Tuổi và trần liều cố định vẫn được kiểm.' };
  }
  const daysAgo = Math.max(0, daysBetweenDates(patient.weightMeasuredOn, patient.asOf));
  const under2 = patient.asOf < addAge(patient.dob, { value: 24, unit: 'MONTH' });
  const limit = under2 ? DOSE_WEIGHT_STALE_DAYS_UNDER_2Y : DOSE_WEIGHT_STALE_DAYS_OTHER;
  if (daysAgo <= limit) return null;
  const [y, m, d] = parseYmd(patient.weightMeasuredOn);
  const dmy = `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
  return { code: 'WEIGHT_STALE', measuredOn: patient.weightMeasuredOn, daysAgo, kg: patient.weightKg, message: `Đang tính theo cân nặng ${formatDoseNumber(patient.weightKg)} kg đo ngày ${dmy} (${daysAgo} ngày trước), nên cân lại.` };
}

/**
 * Kiểm tra toàn bộ đơn. Các dòng CÙNG MỘT thuốc được CỘNG DỒN khi so trần mỗi ngày (không lách được bằng cách tách dòng); cảnh báo theo ngày hiện ở dòng cuối của thuốc đó.
 * `rulesByDrugId` chỉ cần có thuốc nào có quy tắc; thuốc không có quy tắc (hoặc không khớp dòng nào) không bị kiểm.
 */
export function evaluateDoseCheck(input: {
  lines: readonly DoseCheckLine[];
  rulesByDrugId: Readonly<Record<string, readonly DoseRule[]>>;
  patient: DoseCheckPatient;
  /** Thuốc đang kiểm theo quy tắc của HOẠT CHẤT (#366): tên hoạt chất dùng tính liều, mở đầu câu cảnh báo. Không có mặt = quy tắc riêng của thuốc. */
  ingredientNameByDrugId?: Readonly<Record<string, string>>;
}): DoseCheckResult {
  const { lines, rulesByDrugId, patient, ingredientNameByDrugId = {} } = input;
  const findings: DoseFinding[] = [];
  const suggestions: DoseSuggestion[] = [];
  const inRule: DoseInRule[] = [];
  /** Có thuốc nào cần/đã dùng cân nặng để kiểm không — quyết định có hiện thông báo thiếu/cũ cân nặng. */
  let weightRelevant = false;

  const groups = new Map<string, DoseCheckLine[]>();
  for (const line of lines) groups.set(line.drugId, [...(groups.get(line.drugId) ?? []), line]);

  for (const [drugId, group] of groups) {
    const rules = rulesByDrugId[drugId];
    if (!rules || rules.length === 0) continue;
    const { rule, ambiguousWithoutWeight } = matchDoseRule(rules, patient);
    if (ambiguousWithoutWeight) {
      weightRelevant = true;
      continue;
    }
    if (!rule) continue;
    const last = group[group.length - 1]!;
    const ingredient = ingredientNameByDrugId[drugId] ?? null;
    const push = (code: DoseFindingCode, severity: DoseFinding['severity'], lineKey: string, message: string) =>
      findings.push({ key: `dose:${code}:${drugId}:${rule.id}`, code, drugId, lineKey, ruleId: rule.id, severity, message });

    if (rule.kind === 'CONTRAINDICATED') {
      push('CONTRAINDICATED_AGE', 'blockable', last.lineKey, `${ingredient === null ? `Quy tắc của phòng khám: ${last.drugName} không dùng` : `${ingredient}: không dùng cho trẻ`} ${describeRuleAge(rule)} (bệnh nhân ${formatDoseAge(patient.dob, patient.asOf)}).`);
      continue;
    }

    const perKg = rule.kind !== 'FIXED_PER_DOSE';
    if (perKg) weightRelevant = true;
    if (perKg && patient.weightKg === null) continue;
    const weight = patient.weightKg ?? 0;

    const findingsBefore = findings.length;
    // Từng lần dùng: mg → so mg/kg (hoặc mg) với khoảng liều của quy tắc.
    let dailyMg = 0;
    let dosesCount = 0;
    let dailyKnown = true;
    for (const line of group) {
      if (line.mgPerDoseUnit === null) continue;
      if (!line.dailyKnown) dailyKnown = false;
      for (const amount of line.doseAmounts) {
        const mg = amount * line.mgPerDoseUnit;
        dailyMg += mg;
        dosesCount += 1;
        const unitText = `${formatDoseNumber(amount, 2)} ${line.doseUnitName}`;
        if (rule.maxPerDoseMg !== null && mg > rule.maxPerDoseMg + EPS) {
          push('OVER_MAX_PER_DOSE', 'blockable', line.lineKey, ingredientText(ingredient, `${formatDoseNumber(mg)} mg/lần, vượt mức tối đa ${formatDoseNumber(rule.maxPerDoseMg)} mg/lần.`) ?? `Mỗi lần ${unitText} (${formatDoseNumber(mg)} mg) vượt mức tối đa ${formatDoseNumber(rule.maxPerDoseMg)} mg/lần.`);
        }
        if (rule.kind === 'PER_KG_PER_DAY') continue;
        const value = rule.kind === 'PER_KG_PER_DOSE' ? mg / weight : mg;
        const unit = rule.kind === 'PER_KG_PER_DOSE' ? 'mg/kg/lần' : 'mg/lần';
        if (rule.doseHigh !== null && value > rule.doseHigh + EPS) {
          push('ABOVE_RULE_DOSE', 'warning', line.lineKey, outOfRange(ingredient, rule, value, unit, 'cao') ?? `Liều vượt quy tắc: ${unitText} = ${formatDoseNumber(value)} ${unit} (quy tắc ${formatDoseNumber(rule.doseLow ?? 0)} – ${formatDoseNumber(rule.doseHigh)}).`);
        } else if (rule.doseLow !== null && value < rule.doseLow - EPS) {
          push('BELOW_RULE_DOSE', 'warning', line.lineKey, outOfRange(ingredient, rule, value, unit, 'thấp') ?? `Liều thấp hơn quy tắc: ${unitText} = ${formatDoseNumber(value)} ${unit} (quy tắc ${formatDoseNumber(rule.doseLow)} – ${formatDoseNumber(rule.doseHigh ?? rule.doseLow)}).`);
        }
      }
    }

    if (dailyKnown && dosesCount > 0) {
      const dailyValue = perKg ? dailyMg / weight : dailyMg;
      const dailyUnit = perKg ? 'mg/kg' : 'mg';
      if (rule.maxPerDay !== null && dailyValue > rule.maxPerDay + EPS) {
        push('OVER_MAX_PER_DAY', 'blockable', last.lineKey, ingredientText(ingredient, `${formatDoseNumber(dailyValue)} ${dailyUnit}/ngày, vượt mức tối đa ${formatDoseNumber(rule.maxPerDay)} ${dailyUnit}/ngày.`) ?? `Cả ngày ${formatDoseNumber(dailyValue)} ${dailyUnit} vượt mức tối đa ${formatDoseNumber(rule.maxPerDay)} ${dailyUnit}/ngày.`);
      }
      if (rule.kind === 'PER_KG_PER_DAY') {
        if (rule.doseHigh !== null && dailyValue > rule.doseHigh + EPS && !(rule.maxPerDay !== null && dailyValue > rule.maxPerDay + EPS)) {
          push('ABOVE_RULE_DOSE', 'warning', last.lineKey, outOfRange(ingredient, rule, dailyValue, 'mg/kg/ngày', 'cao') ?? `Liều cả ngày vượt quy tắc: ${formatDoseNumber(dailyValue)} mg/kg/ngày (quy tắc ${formatDoseNumber(rule.doseLow ?? 0)} – ${formatDoseNumber(rule.doseHigh)}).`);
        } else if (rule.doseLow !== null && dailyValue < rule.doseLow - EPS) {
          push('BELOW_RULE_DOSE', 'warning', last.lineKey, outOfRange(ingredient, rule, dailyValue, 'mg/kg/ngày', 'thấp') ?? `Liều cả ngày thấp hơn quy tắc: ${formatDoseNumber(dailyValue)} mg/kg/ngày (quy tắc ${formatDoseNumber(rule.doseLow)} – ${formatDoseNumber(rule.doseHigh ?? rule.doseLow)}).`);
        }
      }
      const byInterval = rule.minIntervalHours !== null && rule.minIntervalHours > 0 ? Math.floor(24 / rule.minIntervalHours) : null;
      const maxDoses = [rule.dosesPerDayMax, byInterval].filter((n): n is number => n !== null).reduce<number | null>((a, n) => (a === null ? n : Math.min(a, n)), null);
      if ((maxDoses !== null && dosesCount > maxDoses) || (rule.dosesPerDayMin !== null && dosesCount < rule.dosesPerDayMin)) {
        const range = rule.dosesPerDayMin !== null && dosesCount < rule.dosesPerDayMin ? `ít nhất ${rule.dosesPerDayMin}` : `tối đa ${maxDoses}`;
        push('DOSES_PER_DAY_OUT_OF_RULE', 'warning', last.lineKey, `${ingredient === null ? 'Số' : `${ingredient}: số`} lần dùng ${dosesCount}/ngày, quy tắc ${range} lần/ngày${rule.minIntervalHours ? ` (cách ≥ ${formatDoseNumber(rule.minIntervalHours)} giờ)` : ''}.`);
      }
    }

    // Kiểu "Khi cần" không biết tổng ngày nên chỉ xác nhận được liều mỗi lần.
    const confirmed = findings.length === findingsBefore && dosesCount > 0 && (dailyKnown || rule.kind !== 'PER_KG_PER_DAY');
    if (confirmed) {
      inRule.push({ drugId, lineKey: last.lineKey, ruleId: rule.id, message: inRuleMessage(rule, group, dailyMg, weight, ingredient) });
    }

    // Gợi ý theo dòng cuối của thuốc (một gợi ý cho mỗi thuốc). Theo hoạt chất (#366) thì liều đã trong khoảng không gợi ý nữa.
    if (!(ingredient !== null && confirmed) && last.mgPerDoseUnit !== null && last.mgPerDoseUnit > 0 && (rule.doseLow !== null || rule.doseHigh !== null)) {
      const suggestion = buildSuggestion(rule, last, group, patient, ingredient !== null);
      if (suggestion) suggestions.push(suggestion);
    }
  }

  // Cùng một thông điệp lặp ở nhiều buổi (4 buổi cùng liều) chỉ báo một lần.
  const seen = new Set<string>();
  const unique = findings.filter((f) => {
    const id = `${f.key}|${f.lineKey}|${f.message}`;
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
  return { findings: unique, inRule, suggestions, weightNotice: weightRelevant ? weightNoticeFor(patient) : null };
}

const ingredientText = (ingredient: string | null, text: string): string | null => (ingredient === null ? null : `${ingredient}: ${text}`);

/** "Paracetamol: 21,4 mg/kg/lần, cao hơn mức 10 đến 15 mg/kg/lần cho trẻ từ 1 tháng đến dưới 12 tuổi." */
function outOfRange(ingredient: string | null, rule: DoseRule, value: number, unit: string, side: 'cao' | 'thấp'): string | null {
  const low = formatDoseNumber(rule.doseLow ?? rule.doseHigh ?? 0);
  const high = formatDoseNumber(rule.doseHigh ?? rule.doseLow ?? 0);
  return ingredientText(ingredient, `${formatDoseNumber(value)} ${unit}, ${side} hơn mức ${low === high ? low : `${low} đến ${high}`} ${unit} cho trẻ ${describeRuleAge(rule)}.`);
}

function inRuleMessage(rule: DoseRule, group: readonly DoseCheckLine[], dailyMg: number, weight: number, ingredient: string | null): string {
  const firstMg = group.flatMap((l) => l.doseAmounts.map((a) => a * (l.mgPerDoseUnit ?? 0)))[0] ?? 0;
  const value =
    rule.kind === 'PER_KG_PER_DOSE' ? `${formatDoseNumber(firstMg / weight)} mg/kg/lần` : rule.kind === 'PER_KG_PER_DAY' ? `${formatDoseNumber(dailyMg / weight)} mg/kg/ngày` : `${formatDoseNumber(firstMg)} mg mỗi lần`;
  return `${value}, trong khoảng quy tắc ${ingredient === null ? 'riêng của thuốc này' : `của hoạt chất ${ingredient}`}.`;
}

function buildSuggestion(rule: DoseRule, line: DoseCheckLine, group: readonly DoseCheckLine[], patient: DoseCheckPatient, byIngredient: boolean): DoseSuggestion | null {
  const mgPerUnit = line.mgPerDoseUnit!;
  const low = rule.doseLow ?? rule.doseHigh!;
  const high = rule.doseHigh ?? rule.doseLow!;
  let lowMg: number;
  let highMg: number;
  let basis: string;
  if (rule.kind === 'FIXED_PER_DOSE') {
    lowMg = low;
    highMg = high;
    basis = `${formatDoseNumber(low)} – ${formatDoseNumber(high)} mg/lần`;
  } else {
    if (patient.weightKg === null) return null;
    if (rule.kind === 'PER_KG_PER_DOSE') {
      lowMg = low * patient.weightKg;
      highMg = high * patient.weightKg;
      basis = `${formatDoseNumber(low)} – ${formatDoseNumber(high)} mg/kg/lần`;
    } else {
      // mg/kg/ngày chia N lần: N = số buổi đang có liều, chưa có thì số lần ít nhất của quy tắc (mặc định 2).
      const current = group.reduce((n, l) => n + l.doseAmounts.length, 0);
      const times = current > 0 ? current : (rule.dosesPerDayMin ?? rule.dosesPerDayMax ?? 2);
      lowMg = (low * patient.weightKg) / times;
      highMg = (high * patient.weightKg) / times;
      basis = `chia ${times} lần (${formatDoseNumber(low)} – ${formatDoseNumber(high)} mg/kg/ngày)`;
    }
  }
  if (rule.maxPerDoseMg !== null) highMg = Math.min(highMg, rule.maxPerDoseMg);
  const lowUnits = lowMg / mgPerUnit;
  const highUnits = highMg / mgPerUnit;
  let lo = toStep(lowUnits, line.doseStep, 'up');
  let hi = toStep(highUnits, line.doseStep, 'down');
  const mid = toStep((lowUnits + highUnits) / 2, line.doseStep, 'nearest');
  if (lo > hi) {
    // Bước liều quá thô so với khoảng: lấy số gần nhất, không làm tròn vào trong.
    lo = toStep(lowUnits, line.doseStep, 'nearest');
    hi = toStep(highUnits, line.doseStep, 'nearest');
  }
  if (!(hi > 0)) return null;
  const apply = Math.min(Math.max(mid, lo), hi);
  const weightText = rule.kind === 'FIXED_PER_DOSE' ? '' : ` theo ${formatDoseNumber(patient.weightKg!)} kg`;
  const range = lo === hi ? formatDoseNumber(lo, 2) : `${formatDoseNumber(lo, 2)} – ${formatDoseNumber(hi, 2)}`;
  const applyMg = apply * mgPerUnit;
  const applyText = rule.kind === 'FIXED_PER_DOSE' ? `${formatDoseNumber(applyMg)} mg` : `${formatDoseNumber(applyMg / patient.weightKg!)} mg/kg`;
  const text = byIngredient ? `Gợi ý: ${formatDoseNumber(apply, 2)} ${line.doseUnitName} mỗi lần (${applyText}).` : `Gợi ý${weightText}: ${range} ${line.doseUnitName}/lần (${basis})`;
  return { lineKey: line.lineKey, drugId: line.drugId, ruleId: rule.id, text, low: lo, high: hi, applyValue: apply, unit: line.doseUnitName };
}
