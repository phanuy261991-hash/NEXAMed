import { normalizeIngredientName, stripSaltSuffixes } from '../reference-catalog/active-ingredient-seed';

/**
 * Tương tác thuốc – thuốc khi kê đơn (docs/DECISIONS.md #338). Hàm thuần, dùng ở API (tính lúc lưu/ký đơn) — không đụng DB.
 * Mỗi bên của một quy tắc là danh sách TÊN hoạt chất (so khớp với tên/tên khác hoạt chất của thuốc) và/hoặc mã Nhóm dị ứng chéo.
 */

export type DrugInteractionSeverity = 'CONTRAINDICATED' | 'CAUTION';
export type DrugInteractionTier = 'BYT' | 'CLINIC';

export interface InteractionRuleSide {
  readonly label: string;
  readonly names: readonly string[];
  readonly groupCodes: readonly string[];
}

export interface InteractionRule {
  readonly id: string;
  readonly tier: DrugInteractionTier;
  readonly severity: DrugInteractionSeverity;
  /** Cặp BYT có hoạt chất in đậm: chống chỉ định có điều kiện/nên tránh (không phải tuyệt đối). */
  readonly conditional: boolean;
  readonly a: InteractionRuleSide;
  readonly b: InteractionRuleSide;
  /** Nội dung giải thích hiển thị cho bác sĩ (có thể rỗng). */
  readonly mechanism?: string | null;
  readonly consequence?: string | null;
  readonly management?: string | null;
}

/** Thuốc đến từ đâu: dòng của đơn đang kê (mặc định), đơn phòng khám đã ký còn trong số ngày dùng, hay thuốc nhập tay ngoài phòng khám. */
export type InteractionLineOrigin = 'prescription' | 'signed' | 'external';

/** Một dòng thuốc trong đơn (hoặc thuốc đang dùng): tên hoạt chất + tên khác của chúng, và mã nhóm dị ứng chéo. Dòng không có hoạt chất có cấu trúc → `names` rỗng, không kiểm được. */
export interface InteractionDrugLine {
  readonly drugId: string | null;
  readonly drugName: string;
  readonly names: readonly string[];
  readonly groupCodes: readonly string[];
  /** Mặc định `prescription`. Cặp mà CẢ HAI thuốc đều đã dùng từ trước (`signed`/`external`) không được báo — chỉ báo cặp có ít nhất một thuốc của đơn đang kê. */
  readonly origin?: InteractionLineOrigin;
}

export interface DrugInteractionMatch {
  readonly rule: InteractionRule;
  readonly first: InteractionDrugLine;
  readonly second: InteractionDrugLine;
}

/** Tên ngắn hơn bấy nhiêu ký tự chỉ khớp khi trùng hẳn, không khớp theo tiền tố cụm từ ("ca", "na"...). */
const PREFIX_MIN_LENGTH = 5;

interface NameForms {
  readonly spaced: string;
  readonly stripped: string;
  readonly despaced: string;
}

function formsOf(name: string): NameForms | null {
  const spaced = normalizeIngredientName(name);
  if (spaced === '') return null;
  return { spaced, stripped: stripSaltSuffixes(spaced), despaced: spaced.replace(/ /g, '') };
}

/** `shorter` là TIỀN TỐ theo ranh giới từ của `longer` ("ketorolac" trong "ketorolac tromethamin"). */
function isWordPrefix(shorter: string, longer: string): boolean {
  return shorter.length >= PREFIX_MIN_LENGTH && longer.startsWith(shorter + ' ');
}

function formsMatch(x: NameForms, y: NameForms): boolean {
  if (x.spaced === y.spaced || x.stripped === y.stripped || x.despaced === y.despaced) return true;
  return isWordPrefix(x.stripped, y.stripped) || isWordPrefix(y.stripped, x.stripped);
}

function toForms(names: readonly string[]): NameForms[] {
  return names.map(formsOf).filter((f): f is NameForms => f !== null);
}

function lineMatchesSide(lineForms: readonly NameForms[], line: InteractionDrugLine, side: InteractionRuleSide, sideForms: readonly NameForms[]): boolean {
  if (side.groupCodes.length > 0 && line.groupCodes.some((g) => side.groupCodes.includes(g))) return true;
  return lineForms.some((lf) => sideForms.some((sf) => formsMatch(lf, sf)));
}

/** Một thuốc có khớp một bên của quy tắc không (theo tên hoạt chất hoặc nhóm dị ứng chéo). */
export function matchesRuleSide(line: InteractionDrugLine, side: InteractionRuleSide): boolean {
  return lineMatchesSide(toForms(line.names), line, side, toForms(side.names));
}

/**
 * Tìm mọi cặp thuốc KHÁC NHAU trong `lines` khớp một quy tắc (một thuốc khớp bên A, thuốc kia khớp bên B). Mỗi cặp thuốc mỗi quy tắc chỉ một lần.
 * Một thuốc phối hợp tự chứa cả hai bên không tạo tương tác với chính nó. Kết quả theo thứ tự quy tắc rồi thứ tự dòng.
 */
export function findDrugInteractions(lines: readonly InteractionDrugLine[], rules: readonly InteractionRule[]): DrugInteractionMatch[] {
  if (lines.length < 2 || rules.length === 0) return [];
  const lineForms = lines.map((l) => toForms(l.names));
  const matches: DrugInteractionMatch[] = [];
  for (const rule of rules) {
    const aForms = toForms(rule.a.names);
    const bForms = toForms(rule.b.names);
    const seen = new Set<string>();
    for (let i = 0; i < lines.length; i += 1) {
      for (let j = 0; j < lines.length; j += 1) {
        if (i === j) continue;
        const first = lines[i] as InteractionDrugLine;
        const second = lines[j] as InteractionDrugLine;
        if ((first.origin ?? 'prescription') !== 'prescription' && (second.origin ?? 'prescription') !== 'prescription') continue;
        if (!lineMatchesSide(lineForms[i] as NameForms[], first, rule.a, aForms)) continue;
        if (!lineMatchesSide(lineForms[j] as NameForms[], second, rule.b, bForms)) continue;
        const pairKey = i < j ? `${i}:${j}` : `${j}:${i}`;
        if (seen.has(pairKey)) continue;
        seen.add(pairKey);
        matches.push({ rule, first, second });
      }
    }
  }
  return matches;
}
