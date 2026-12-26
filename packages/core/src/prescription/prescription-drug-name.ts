/**
 * Tên thuốc ghi trên đơn (Thông tư 26/2025/TT-BYT, Điều 6 khoản 5): thuốc hoá dược một hoạt chất ghi "paracetamol (Panadol) 500mg";
 * nhiều hoạt chất, sinh phẩm, thuốc cổ truyền hoặc thuốc chưa khai hoạt chất ghi tên thương mại. Hàm thuần.
 */
export interface PrescriptionDrugNameInput {
  /** Tên trong danh mục thuốc (tên thương mại). */
  name: string;
  isTraditional: boolean;
  /** Ô "Hàm lượng" của thuốc ("500mg", "250mg/5ml"); trống thì lấy hàm lượng của hoạt chất. */
  concentration: string | null;
  ingredients: readonly { name: string; strengthText: string | null }[];
}

const normalize = (text: string): string => text.normalize('NFC').toLowerCase().replace(/\s+/g, '');
/** "500 mg" → "500mg", "250 mg / 5 ml" → "250mg/5ml". */
const compactStrength = (text: string): string => text.trim().replace(/(\d)\s+(?=[^\d\s])/g, '$1').replace(/\s*\/\s*/g, '/');

/** Bỏ hàm lượng ở cuối tên thương mại ("Panadol 500mg", "Hapacol 150" → "Panadol", "Hapacol") để không in hai lần. */
function withoutStrength(name: string, strength: string): string {
  const targets = [normalize(strength), /^\d+(?:[.,]\d+)?/.exec(strength)?.[0] ?? ''].filter((t) => t !== '');
  const words = name.trim().split(/\s+/);
  for (let i = 1; i < words.length; i += 1) {
    if (targets.includes(normalize(words.slice(i).join('')))) return words.slice(0, i).join(' ');
  }
  return name.trim();
}

/** `prescription`: thứ tự bắt buộc trên đơn, "paracetamol (Panadol) 500mg". `patient`: nhãn thuốc, phiếu hướng dẫn, "Panadol (paracetamol) 500mg". */
export function prescriptionDrugName(input: PrescriptionDrugNameInput, audience: 'prescription' | 'patient' = 'prescription'): string {
  const only = input.ingredients.length === 1 ? input.ingredients[0]! : null;
  if (input.isTraditional || only === null || only.name.trim() === '') return input.name.trim();
  const strength = compactStrength(input.concentration?.trim() || only.strengthText?.trim() || '');
  const inn = only.name.trim().replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLowerCase());
  const brand = withoutStrength(input.name, strength);
  const same = normalize(brand) === normalize(inn);
  const head = same ? inn : audience === 'patient' ? `${brand} (${inn})` : `${inn} (${brand})`;
  return strength === '' ? head : `${head} ${strength}`;
}

/** Tên đường dùng ghi trên đơn: danh mục để tên ngắn viết tắt ("Tiêm IV") hoặc "Khác" thì dùng tên đầy đủ ("Tiêm tĩnh mạch"). */
export function prescriptionRouteName(route: { name: string; fullName: string | null }): string {
  const abbreviated = /(^|\s)\p{Lu}{2,}(\s|$)/u.test(route.name) || route.name === 'Khác';
  return (abbreviated && route.fullName?.trim()) || route.name;
}

/** Thứ tự dòng trên đơn: thuốc độc lên đầu (Điều 6), còn lại giữ thứ tự bác sĩ sắp. */
export function toxicFirst<T>(items: readonly T[], isToxic: (item: T) => boolean): T[] {
  return [...items.filter(isToxic), ...items.filter((i) => !isToxic(i))];
}
