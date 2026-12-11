import { stripVietnameseDiacritics } from '../search/strip-vietnamese-diacritics';
import { ACTIVE_INGREDIENT_SEED } from './active-ingredient-seed.data';
import type { ActiveIngredientSeed } from './seed-types';

/**
 * Nạp kho hoạt chất mặc định vào công ty đã có sẵn hoạt chất (docs/DECISIONS.md #338): mục trùng chỉ được ĐIỀN phần còn thiếu
 * (ATC, nhóm dị ứng chéo, tên khác), KHÔNG đổi tên/mã đã có, KHÔNG đè giá trị phòng khám đã nhập; mục chưa có thì tạo mới.
 * Hàm thuần — không đụng DB — nên kiểm thử được bằng dữ liệu giả.
 */

/** Hậu tố muối/dạng bào chế hay gặp ở cuối tên (đã bỏ dấu, chữ thường). KHÔNG gồm các este khác nhau về dược lý (propionat, furoat, valerat...). */
const SALT_SUFFIXES: ReadonlySet<string> = new Set([
  'hydroclorid', 'dihydroclorid', 'hydrobromid', 'bromid', 'maleat', 'sulfat', 'bisulfat', 'fumarat', 'tartrat', 'succinat',
  'mesilat', 'besilat', 'phosphat', 'acetat', 'citrat', 'nitrat', 'natri', 'kali', 'calci', 'arginin', 'axetil', 'proxetil',
]);

/** Tên so khớp: bỏ dấu, chữ thường, bỏ ký tự ngoài chữ/số, gộp khoảng trắng. */
export function normalizeIngredientName(name: string): string {
  return stripVietnameseDiacritics(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Tên đã bỏ liên tiếp các hậu tố muối ở cuối; luôn giữ lại ít nhất một từ. */
export function stripSaltSuffixes(normalized: string): string {
  const words = normalized.split(' ');
  while (words.length > 1 && SALT_SUFFIXES.has(words[words.length - 1] as string)) words.pop();
  return words.join(' ');
}

/** Một hoạt chất đã có trong công ty (chỉ các trường cần cho việc khớp/điền). */
export interface ExistingIngredient {
  readonly id: string;
  readonly name: string;
  readonly altNames: readonly string[];
  readonly atcCode: string | null;
  readonly crossAllergyGroupCode: string | null;
}

export interface IngredientFillPatch {
  readonly id: string;
  readonly atcCode?: string;
  readonly crossAllergyGroupCode?: string;
  readonly altNames?: readonly string[];
}

export interface ActiveIngredientSeedPlan {
  /** Mục đã có — chỉ điền phần thiếu; chỉ chứa mục thực sự có gì để điền. */
  readonly fill: readonly IngredientFillPatch[];
  /** Mục chưa có trong công ty — cần tạo mới. */
  readonly create: readonly ActiveIngredientSeed[];
}

/** Số tên gọi khác tối đa mỗi mục (khớp `CATALOG_ALT_NAMES_MAX` ở packages/shared). */
const MAX_ALT_NAMES = 20;

/** Khoá của một hoạt chất đã có: tên (kể cả bỏ muối) và các tên khác (nguyên văn). */
function existingKeys(item: ExistingIngredient): string[] {
  const own = normalizeIngredientName(item.name);
  return [own, stripSaltSuffixes(own), ...item.altNames.map(normalizeIngredientName)].filter((k) => k.length > 0);
}

function seedKeys(seed: ActiveIngredientSeed): string[] {
  const own = normalizeIngredientName(seed.name);
  return [own, stripSaltSuffixes(own), ...seed.altNames.map(normalizeIngredientName)].filter((k) => k.length > 0);
}

export function planActiveIngredientSeed(
  existing: readonly ExistingIngredient[],
  seeds: readonly ActiveIngredientSeed[] = ACTIVE_INGREDIENT_SEED,
): ActiveIngredientSeedPlan {
  const index = new Map<string, ExistingIngredient>();
  for (const item of existing) for (const key of existingKeys(item)) if (!index.has(key)) index.set(key, item);

  const used = new Set<string>();
  const fill: IngredientFillPatch[] = [];
  const create: ActiveIngredientSeed[] = [];
  for (const seed of seeds) {
    const match = seedKeys(seed)
      .map((key) => index.get(key))
      .find((item): item is ExistingIngredient => item !== undefined && !used.has(item.id));
    if (!match) {
      create.push(seed);
      continue;
    }
    used.add(match.id);
    const have = new Set([normalizeIngredientName(match.name), ...match.altNames.map(normalizeIngredientName)]);
    const addedAlt = [seed.name, ...seed.altNames].filter((n) => {
      const key = normalizeIngredientName(n);
      if (have.has(key)) return false;
      have.add(key);
      return true;
    });
    const altNames = [...match.altNames, ...addedAlt].slice(0, MAX_ALT_NAMES);
    const patch: IngredientFillPatch = {
      id: match.id,
      ...(match.atcCode === null && seed.atc !== null ? { atcCode: seed.atc } : {}),
      ...(match.crossAllergyGroupCode === null && seed.group !== null ? { crossAllergyGroupCode: seed.group } : {}),
      ...(addedAlt.length > 0 ? { altNames } : {}),
    };
    if (Object.keys(patch).length > 1) fill.push(patch);
  }
  return { fill, create };
}
