import { normalizeIngredientName } from '../reference-catalog/active-ingredient-seed';
import { addAge, matchDoseRule, type DoseCheckPatient, type DoseRule } from './dose-check';

/**
 * Liều trẻ em theo HOẠT CHẤT (docs/DECISIONS.md #366). Chỉ áp cho người dưới 16 tuổi và cho thuốc chưa có quy tắc liều riêng (#334).
 * Quy tắc khớp khi thuốc có ĐÚNG bộ hoạt chất đã khai, không thừa không thiếu. Hàm thuần, không gọi CSDL.
 */
export const INGREDIENT_DOSE_MAX_AGE_YEARS = 16;

export interface IngredientDoseRule extends DoseRule {
  readonly tier: 'DEFAULT' | 'CLINIC';
  readonly names: readonly string[];
  /** Hoạt chất dùng để tính liều; với thuốc một hoạt chất là chính nó. */
  readonly basisName: string;
}

export interface DrugIngredientStrength {
  readonly name: string;
  readonly altNames: readonly string[];
  /** Hàm lượng của hoạt chất trong một đơn vị nhỏ nhất. */
  readonly strength: number;
  readonly strengthUnit: string;
}

/** Cách khai liều của thuốc, dùng để đổi mg của hoạt chất sang đơn vị liều. */
export interface DrugDoseUnitInfo {
  readonly ingredients: readonly DrugIngredientStrength[];
  /** "strengthMg mg trong mỗi strengthPer đơn vị liều" (#334); `null` là chưa khai. */
  readonly doseStrengthMg: number | null;
  readonly doseStrengthPer: number | null;
  readonly baseUnitName: string | null;
  /** Đơn vị liều khác đơn vị nhỏ nhất: mỗi đơn vị nhỏ nhất chứa bao nhiêu đơn vị liều; `null` là liều tính theo đơn vị nhỏ nhất. */
  readonly dosePerBaseUnit: number | null;
}

const formsOf = (i: Pick<DrugIngredientStrength, 'name' | 'altNames'>): string[] => [i.name, ...i.altNames].map(normalizeIngredientName);

/** Hoạt chất của thuốc ứng với một tên trong quy tắc (tên chính hoặc tên khác); không đoán theo tên gần giống. */
function findIngredient<T extends Pick<DrugIngredientStrength, 'name' | 'altNames'>>(ingredients: readonly T[], name: string): T | undefined {
  const key = normalizeIngredientName(name);
  return ingredients.find((i) => formsOf(i).includes(key));
}

/** Quy tắc khai đúng bộ hoạt chất của thuốc: mỗi tên ứng một hoạt chất khác nhau và không sót hoạt chất nào. */
export function matchesIngredientSet(ruleNames: readonly string[], ingredients: readonly Pick<DrugIngredientStrength, 'name' | 'altNames'>[]): boolean {
  if (ruleNames.length === 0 || ruleNames.length !== ingredients.length) return false;
  return new Set(ruleNames.map((n) => findIngredient(ingredients, n))).size === ingredients.length && ruleNames.every((n) => findIngredient(ingredients, n) !== undefined);
}

/** Khoá bộ hoạt chất, không kể thứ tự, hoa thường, dấu. */
export const ingredientSetKey = (names: readonly string[]): string => names.map(normalizeIngredientName).sort().join('|');

const MG_PER_UNIT: Readonly<Record<string, number>> = { mg: 1, g: 1000, mcg: 0.001, 'µg': 0.001, 'μg': 0.001 };
/** Chỉ đơn vị nhỏ nhất đếm được theo viên, gói mới chắc hàm lượng là của một đơn vị; chai, lọ, ống, tuýp thì phải khai hàm lượng tính liều. */
const COUNTED_UNIT = /^(vien|nang|goi)( |$)/;

function strengthInMg(i: DrugIngredientStrength): number | null {
  const factor = MG_PER_UNIT[i.strengthUnit.trim().toLowerCase()];
  return factor === undefined || i.strength <= 0 ? null : i.strength * factor;
}

/**
 * mg của hoạt chất `basisName` trong MỘT đơn vị liều. Không đủ căn cứ thì trả `null`, không đoán.
 * Ưu tiên hàm lượng tính liều đã khai ở thuốc; thuốc phối hợp chỉ dùng được khi số mg đã khai trùng hàm lượng của một hoạt chất (khi đó các hoạt chất khác cùng mẫu số).
 */
export function mgPerDoseUnitOf(drug: DrugDoseUnitInfo, basisName: string): number | null {
  const basis = findIngredient(drug.ingredients, basisName);
  if (!basis) return null;
  const { doseStrengthMg: mg, doseStrengthPer: per } = drug;
  const basisMg = strengthInMg(basis);
  if (mg !== null && per !== null && per > 0) {
    if (drug.ingredients.length === 1) return mg / per;
    if (basisMg !== null && drug.ingredients.some((i) => Math.abs((strengthInMg(i) ?? -1) - mg) < 1e-6)) return basisMg / per;
    return null;
  }
  if (basisMg === null || drug.baseUnitName === null || !COUNTED_UNIT.test(normalizeIngredientName(drug.baseUnitName))) return null;
  return drug.dosePerBaseUnit !== null && drug.dosePerBaseUnit > 0 ? basisMg / drug.dosePerBaseUnit : basisMg;
}

export function isIngredientDoseAge(patient: Pick<DoseCheckPatient, 'dob' | 'asOf'>): boolean {
  return patient.asOf < addAge(patient.dob, { value: INGREDIENT_DOSE_MAX_AGE_YEARS, unit: 'YEAR' });
}

export type IngredientRuleChoice<T extends IngredientDoseRule> =
  | { readonly kind: 'RULE'; readonly rule: T }
  /** Có quy tắc theo tuổi nhưng thiếu cân nặng để chọn. */
  | { readonly kind: 'NEEDS_WEIGHT'; readonly rules: readonly T[] }
  | { readonly kind: 'NONE' };

/** Chọn quy tắc cho người bệnh: quy tắc phòng khám trước, không có mới tới quy tắc mặc định. */
export function chooseIngredientDoseRule<T extends IngredientDoseRule>(rules: readonly T[], patient: Pick<DoseCheckPatient, 'dob' | 'asOf' | 'weightKg'>): IngredientRuleChoice<T> {
  for (const tier of ['CLINIC', 'DEFAULT'] as const) {
    const ofTier = rules.filter((r) => r.tier === tier);
    const { rule, ambiguousWithoutWeight } = matchDoseRule(ofTier, patient);
    if (rule) return { kind: 'RULE', rule: rule as T };
    if (ambiguousWithoutWeight) return { kind: 'NEEDS_WEIGHT', rules: ofTier };
  }
  return { kind: 'NONE' };
}

/** "Amoxicilin và Acid clavulanic", "A, B và C". */
export function joinIngredientNames(names: readonly string[]): string {
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} và ${names[names.length - 1]}`;
}
