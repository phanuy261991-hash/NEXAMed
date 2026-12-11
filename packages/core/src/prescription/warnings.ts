import { stripVietnameseDiacritics } from '../search/strip-vietnamese-diacritics';

/**
 * Kê đơn (Sprint 4, S4-01/02) — cảnh báo MỀM, không bao giờ chặn ký (đã hỏi và chốt với chủ dự án:
 * v1 không có nguồn dữ liệu cho "chặn ký cứng" — chống chỉ định/liều theo tuổi để dành PRE-06, P2).
 * Hai hàm thuần dưới đây tính PRE-02 (trùng hoạt chất) và PRE-03 (đối chiếu dị ứng) — dùng chung ở
 * cả `apps/web` (hiển thị realtime lúc bác sĩ thêm dòng thuốc) lẫn `apps/api` (tính lại lúc lưu/ký,
 * xem `.claude/docs/coding-standards.md`: logic nghiệp vụ thuần đặt ở `packages/core`).
 */

export interface PrescriptionDrugLine {
  /** `null` = dòng "kê thuốc tự do, không qua danh mục" (mở rộng Kho Thuốc GĐ5) — không có
   * `activeIngredient` nên tự động bị PRE-02 bỏ qua, nhưng VẪN tham gia PRE-03 (so khớp dị ứng
   * theo `drugName` tự do). */
  drugId: string | null;
  drugName: string;
  activeIngredient: string | null;
  /**
   * Tên hoạt chất CHUẨN theo cấu trúc (`drug_ingredient` → danh mục `ACTIVE_INGREDIENT`, Kho Thuốc GĐ1) — thuốc nhiều
   * hoạt chất có nhiều phần tử. Có giá trị (không rỗng) thì PRE-02 so theo danh sách này THAY cho `activeIngredient`
   * text cũ; thuốc nhập trước GĐ1 chưa có cấu trúc thì để trống/bỏ qua → vẫn so theo `activeIngredient` như trước.
   */
  ingredientNames?: string[];
  /**
   * Tên GỌI KHÁC của các hoạt chất có cấu trúc + tên và tên khác của NHÓM DỊ ỨNG CHÉO của chúng (#338) — chỉ dùng cho PRE-03: dị nguyên "Penicillin" khớp mọi
   * thuốc có hoạt chất trong nhóm Penicillin, dị nguyên "Sulfonamide" khớp nhóm Sulfonamid (tên khác của nhóm). Khớp theo CẢ TỪ (xem `matchesAlias`), không theo chuỗi con.
   */
  ingredientAliases?: string[];
  /**
   * Chi tiết TỪNG hoạt chất có cấu trúc (tên, tên khác, nhóm dị ứng chéo) — chỉ để viết LỜI GIẢI THÍCH vì sao cảnh báo dị nguyên khớp (#338). Không có thì cảnh báo vẫn
   * hiện như cũ, chỉ thiếu lời giải thích.
   */
  ingredientDetails?: AllergyIngredientDetail[];
}

export interface AllergyIngredientDetail {
  name: string;
  altNames: string[];
  groupName: string | null;
  groupAltNames: string[];
}

export interface DuplicateActiveIngredientWarning {
  /** Khoá chuẩn hoá (bỏ dấu, viết thường) của hoạt chất — định danh cảnh báo để "Bỏ qua cảnh báo này" (#228). */
  key: string;
  activeIngredient: string;
  drugIds: (string | null)[];
  drugNames: string[];
}

/** Các hoạt chất của một dòng: ưu tiên danh sách có cấu trúc, không có thì dùng `activeIngredient` text (thuốc cũ). */
function ingredientLabelsOf(line: PrescriptionDrugLine): string[] {
  const structured = (line.ingredientNames ?? []).map((n) => n.trim()).filter((n) => n.length > 0);
  if (structured.length > 0) return structured;
  const legacy = line.activeIngredient?.trim();
  return legacy ? [legacy] : [];
}

/**
 * PRE-02 — trùng hoạt chất giữa các dòng trong đơn. So khớp tên hoạt chất đã chuẩn hoá (bỏ dấu + viết thường):
 * theo hoạt chất CÓ CẤU TRÚC của thuốc (nhiều hoạt chất → mỗi hoạt chất so riêng, nên thuốc phối hợp A+B trùng với
 * thuốc đơn B vẫn báo B) hoặc `activeIngredient` text với thuốc chưa có cấu trúc. Dòng không có hoạt chất bị bỏ qua.
 * Trả về nhóm CÓ từ 2 thuốc khác nhau trở lên cùng hoạt chất.
 */
export function findDuplicateActiveIngredients(lines: PrescriptionDrugLine[]): DuplicateActiveIngredientWarning[] {
  const groups = new Map<string, { key: string; activeIngredient: string; drugIds: (string | null)[]; drugNames: string[] }>();
  for (const line of lines) {
    for (const label of ingredientLabelsOf(line)) {
      const key = stripVietnameseDiacritics(label);
      const group = groups.get(key) ?? { key, activeIngredient: label, drugIds: [], drugNames: [] };
      if (!group.drugIds.includes(line.drugId)) {
        group.drugIds.push(line.drugId);
        group.drugNames.push(line.drugName);
      }
      groups.set(key, group);
    }
  }
  return [...groups.values()].filter((g) => g.drugIds.length >= 2);
}

export interface AllergyWarning {
  allergenName: string;
  drugIds: (string | null)[];
  drugNames: string[];
  /** Vì sao khớp, khi KHÔNG phải do tên thuốc chứa tên dị nguyên (vd "Amoxicillin thuộc nhóm dị ứng chéo Penicillin."); mỗi thuốc một câu, nối bằng dấu cách. `null` = khớp thẳng theo tên thuốc. */
  explanation: string | null;
}

/**
 * PRE-03 — đối chiếu dị ứng đã biết của bệnh nhân (danh mục "Dị nguyên", không phải
 * `patient.allergyNote` tự do — xem `docs/DECISIONS.md` chốt 2026-08-25) với tên thuốc/hoạt chất
 * trong đơn. So khớp CHUỖI CON hai chiều đã chuẩn hoá (không dấu, viết thường) — cố ý đơn giản
 * (không có bảng ánh xạ thuốc↔dị nguyên chuẩn ở v1, ngoài phạm vi, xem
 * `docs/product/future-modules-reference.md` mục 2.2): "Augmentin" khớp dị nguyên "Amoxicillin" chỉ
 * khi một chuỗi chứa chuỗi kia — bỏ sót là có thể xảy ra với tên thương mại khác hẳn tên hoạt chất,
 * đây là CẢNH BÁO MỀM, không phải kiểm tra dược lý đầy đủ.
 */
/** Tên khác/nhóm ngắn hơn bấy nhiêu ký tự (đã chuẩn hoá) chỉ khớp khi TRÙNG HẲN — tránh "ASA", "BPO" lọt vào chuỗi dài không liên quan. */
const ALIAS_SUBSTRING_MIN_LENGTH = 4;

/** `needle` có trong `haystack` như MỘT CỤM TỪ nguyên (đứng giữa ranh giới chữ/số). Cả hai đã chuẩn hoá. */
function containsWholeWords(haystack: string, needle: string): boolean {
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack);
}

/** Dị nguyên (đã chuẩn hoá) khớp một tên khác/tên nhóm: trùng hẳn, hoặc một bên chứa bên kia như cụm từ nguyên (chỉ khi tên đủ dài). */
function matchesAlias(allergen: string, alias: string): boolean {
  if (alias === allergen) return true;
  if (alias.length < ALIAS_SUBSTRING_MIN_LENGTH || allergen.length < ALIAS_SUBSTRING_MIN_LENGTH) return false;
  return containsWholeWords(alias, allergen) || containsWholeWords(allergen, alias);
}

/** Hai tên (đã chuẩn hoá) khớp kiểu chuỗi con hai chiều — cùng luật với so khớp trực tiếp ở `findAllergyMatches`. */
function containsEither(a: string, b: string): boolean {
  return a.length > 0 && b.length > 0 && (a.includes(b) || b.includes(a));
}

/**
 * Lời giải thích vì sao MỘT dòng thuốc khớp dị nguyên (#338). Thứ tự: khớp thẳng tên thuốc → không cần giải thích; khớp hoạt chất; khớp tên khác của hoạt chất;
 * khớp nhóm dị ứng chéo. Không dựng được lý do (thuốc chưa khai cấu trúc) → `null`, cảnh báo vẫn hiện bình thường.
 */
function explainAllergyMatch(line: PrescriptionDrugLine, allergenRaw: string, allergen: string): string | null {
  if (containsEither(stripVietnameseDiacritics(line.drugName), allergen)) return null;
  const details = line.ingredientDetails ?? [];
  for (const d of details) {
    if (containsEither(stripVietnameseDiacritics(d.name), allergen)) return `${line.drugName} có hoạt chất ${d.name}.`;
  }
  for (const d of details) {
    if (d.altNames.some((n) => matchesAlias(allergen, stripVietnameseDiacritics(n)))) return `${line.drugName} có hoạt chất ${d.name}, tên khác của ${allergenRaw}.`;
  }
  for (const d of details) {
    if (d.groupName !== null && [d.groupName, ...d.groupAltNames].some((n) => matchesAlias(allergen, stripVietnameseDiacritics(n)))) return `${d.name} thuộc nhóm dị ứng chéo ${d.groupName}.`;
  }
  const legacy = line.activeIngredient?.trim();
  if (legacy && containsEither(stripVietnameseDiacritics(legacy), allergen)) return `${line.drugName} có hoạt chất ${legacy}.`;
  return null;
}

export function findAllergyMatches(lines: PrescriptionDrugLine[], allergenNames: string[]): AllergyWarning[] {
  const normalizedAllergens = allergenNames.map((name) => ({ raw: name, normalized: stripVietnameseDiacritics(name) })).filter((a) => a.normalized.length > 0);
  if (normalizedAllergens.length === 0) return [];

  const warnings: AllergyWarning[] = [];
  for (const allergen of normalizedAllergens) {
    const matchedLines = lines.filter((line) => {
      // Gồm cả hoạt chất CÓ CẤU TRÚC (như PRE-02): thuốc có cấu trúc mà ô chữ hoạt chất ghi khác ("Amox/Clav") vẫn bị bắt.
      const candidates = [line.drugName, line.activeIngredient ?? '', ...(line.ingredientNames ?? [])].map(stripVietnameseDiacritics).filter((c) => c.length > 0);
      if (candidates.some((c) => c.includes(allergen.normalized) || allergen.normalized.includes(c))) return true;
      // Tên khác của hoạt chất + tên/tên khác của NHÓM dị ứng chéo (#338): dị nguyên là tên nhóm → báo mọi thuốc trong nhóm.
      return (line.ingredientAliases ?? []).map(stripVietnameseDiacritics).some((alias) => alias.length > 0 && matchesAlias(allergen.normalized, alias));
    });
    if (matchedLines.length === 0) continue;
    const reasons = [...new Set(matchedLines.map((l) => explainAllergyMatch(l, allergen.raw, allergen.normalized)).filter((r): r is string => r !== null))];
    warnings.push({
      allergenName: allergen.raw,
      drugIds: [...new Set(matchedLines.map((l) => l.drugId))],
      drugNames: [...new Set(matchedLines.map((l) => l.drugName))],
      explanation: reasons.length > 0 ? reasons.join(' ') : null,
    });
  }
  return warnings;
}

export interface PrescriptionStockLine {
  drugId: string;
  drugName: string;
  quantity: number;
}

export interface StockShortage {
  drugId: string;
  drugName: string;
  required: number;
  onHand: number;
}

/**
 * Kho Thuốc GĐ5 — "kê vượt tổng tồn kho toàn phòng khám" (đã chốt qua AskUserQuestion, KHÔNG theo
 * từng kho). CHỈ gọi khi `pharmacyStockTrackingEnabled=true` (caller ở `EncounterService`). Cộng
 * dồn `quantity` các dòng CÙNG `drugId` trong 1 đơn trước khi so với tồn (phòng vệ — UI hiện tại
 * chặn thêm trùng thuốc qua `excludeDrugIds`, nhưng service không nên phụ thuộc riêng vào đó).
 * `onHand` thiếu key coi như `0` (đúng hợp đồng `StockAvailabilityPort.getOnHandQuantities`).
 */
export function findInsufficientStock(lines: PrescriptionStockLine[], onHand: Record<string, number>): StockShortage[] {
  const requiredByDrug = new Map<string, { drugName: string; required: number }>();
  for (const line of lines) {
    const current = requiredByDrug.get(line.drugId) ?? { drugName: line.drugName, required: 0 };
    current.required += line.quantity;
    requiredByDrug.set(line.drugId, current);
  }
  const shortages: StockShortage[] = [];
  for (const [drugId, { drugName, required }] of requiredByDrug) {
    const available = onHand[drugId] ?? 0;
    if (required > available) {
      shortages.push({ drugId, drugName, required, onHand: available });
    }
  }
  return shortages;
}

export interface NonSplittableDoseLine {
  /** `null` = dòng "kê thuốc tự do" — không có cờ chia nhỏ nên không bao giờ bị cảnh báo. */
  drugId: string | null;
  drugName: string;
  /** `drug.is_splittable`. */
  isSplittable: boolean;
  /** Có liều lẻ (không phải số nguyên viên) ở ít nhất một buổi. */
  hasFractionalDose: boolean;
}

export interface NonSplittableDoseWarning {
  drugId: string;
  drugName: string;
}

/**
 * Cảnh báo "thuốc không chia được nhưng kê liều lẻ" (#241) — viên nang, bao tan trong ruột, giải phóng kéo dài
 * (cờ `is_splittable=false` ở danh mục thuốc) mà bác sĩ kê ¼/½ viên. Mỗi thuốc một cảnh báo.
 * Chặn cứng hay chỉ cảnh báo do công tắc `prescriptionSplitBlockEnabled` của phòng khám quyết định (ở service).
 */
export function findNonSplittableFractionalDoses(lines: NonSplittableDoseLine[]): NonSplittableDoseWarning[] {
  const found = new Map<string, NonSplittableDoseWarning>();
  for (const line of lines) {
    if (line.drugId === null || line.isSplittable || !line.hasFractionalDose) continue;
    found.set(line.drugId, { drugId: line.drugId, drugName: line.drugName });
  }
  return [...found.values()];
}
