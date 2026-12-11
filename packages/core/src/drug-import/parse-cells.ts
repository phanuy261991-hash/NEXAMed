import { stripVietnameseDiacritics } from '../search/strip-vietnamese-diacritics';

/**
 * Đọc giá trị ô Excel của "Nhập Excel Thuốc & Vật tư" (docs/DECISIONS.md #210) — hàm THUẦN (không
 * Excel/DB/framework) nên test được độc lập; phía API chỉ lo đọc file rồi đưa chuỗi/số thô vào đây.
 * Mọi hàm `parse*` trả `{ ok: true, value }` (ô trống → `value = null`, người gọi tự áp mặc định) hoặc
 * `{ ok: false }` (giá trị có nhưng sai định dạng → người gọi báo lỗi dòng).
 */
export type ImportParseResult<T> = { ok: true; value: T | null } | { ok: false };

export type ImportItemType = 'MEDICINE' | 'SUPPLY';
export type ImportControlType = 'NORMAL' | 'TOXIC' | 'NARCOTIC' | 'PSYCHOTROPIC' | 'PRECURSOR';

/** Nhãn tiếng Việt dùng cho file mẫu/xuất Excel và đọc ngược lại — MỘT nơi, mẫu và bộ đọc không lệch nhau. */
export const IMPORT_ITEM_TYPE_LABELS: Record<ImportItemType, string> = { MEDICINE: 'Thuốc', SUPPLY: 'Vật tư' };
export const IMPORT_CONTROL_TYPE_LABELS: Record<ImportControlType, string> = {
  NORMAL: 'Thường',
  TOXIC: 'Độc',
  NARCOTIC: 'Gây nghiện',
  PSYCHOTROPIC: 'Hướng thần',
  PRECURSOR: 'Tiền chất',
};
export type ImportSupplyUsageNature = 'SINGLE_USE' | 'REUSABLE';
/** "Tính chất sử dụng" của vật tư (#297) — chỉ là nhãn, đúng chữ hiện ở form Thêm/Sửa vật tư. */
export const IMPORT_SUPPLY_USAGE_NATURE_LABELS: Record<ImportSupplyUsageNature, string> = { SINGLE_USE: 'Dùng 1 lần', REUSABLE: 'Tái sử dụng' };
export const IMPORT_YES_LABEL = 'Có';
export const IMPORT_NO_LABEL = 'Không';

/** Khoá so khớp TÊN không phân biệt hoa thường, dấu tiếng Việt và khoảng trắng thừa ("  Hộp " ≡ "hop"). */
export function normalizeImportName(raw: string): string {
  return stripVietnameseDiacritics(raw.replace(/\s+/g, ' ').trim());
}

function blank(raw: string | number | null | undefined): boolean {
  return raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
}

/** Tra giá trị theo bảng nhãn đã chuẩn hoá (`normalizeImportName`); ô trống → `null`, nhãn lạ → lỗi. Dùng chung cho các chức năng Nhập Excel. */
export function lookup<T>(raw: string | number | null | undefined, table: Record<string, T>): ImportParseResult<T> {
  if (blank(raw)) return { ok: true, value: null };
  const found = table[normalizeImportName(String(raw))];
  return found === undefined ? { ok: false } : { ok: true, value: found };
}

const ITEM_TYPE_TABLE: Record<string, ImportItemType> = {
  thuoc: 'MEDICINE',
  medicine: 'MEDICINE',
  'vat tu': 'SUPPLY',
  'vat tu y te': 'SUPPLY',
  supply: 'SUPPLY',
};

const CONTROL_TYPE_TABLE: Record<string, ImportControlType> = {
  thuong: 'NORMAL',
  normal: 'NORMAL',
  doc: 'TOXIC',
  toxic: 'TOXIC',
  'gay nghien': 'NARCOTIC',
  narcotic: 'NARCOTIC',
  'huong than': 'PSYCHOTROPIC',
  psychotropic: 'PSYCHOTROPIC',
  'tien chat': 'PRECURSOR',
  precursor: 'PRECURSOR',
};

const YES_NO_TABLE: Record<string, boolean> = {
  co: true,
  x: true,
  yes: true,
  y: true,
  true: true,
  '1': true,
  khong: false,
  no: false,
  n: false,
  false: false,
  '0': false,
};

const SUPPLY_USAGE_NATURE_TABLE: Record<string, ImportSupplyUsageNature> = {
  'dung 1 lan': 'SINGLE_USE',
  'dung mot lan': 'SINGLE_USE',
  'mot lan': 'SINGLE_USE',
  single_use: 'SINGLE_USE',
  'tai su dung': 'REUSABLE',
  reusable: 'REUSABLE',
};

export function parseImportSupplyUsageNature(raw: string | number | null | undefined): ImportParseResult<ImportSupplyUsageNature> {
  return lookup(raw, SUPPLY_USAGE_NATURE_TABLE);
}

export function parseImportItemType(raw: string | number | null | undefined): ImportParseResult<ImportItemType> {
  return lookup(raw, ITEM_TYPE_TABLE);
}

export function parseImportControlType(raw: string | number | null | undefined): ImportParseResult<ImportControlType> {
  return lookup(raw, CONTROL_TYPE_TABLE);
}

export function parseImportYesNo(raw: string | number | boolean | null | undefined): ImportParseResult<boolean> {
  if (typeof raw === 'boolean') return { ok: true, value: raw };
  return lookup(raw, YES_NO_TABLE);
}

const THOUSAND_GROUPED = /^\d{1,3}([.,]\d{3})+$/;

/**
 * Số nguyên không âm (đồng, tồn tối thiểu/tối đa, hệ số quy đổi). Ô kiểu SỐ phải là số nguyên; ô kiểu
 * CHUỖI nhận "1500" hoặc có dấu ngăn nghìn "1.500"/"1,500". Số lẻ ("1500.5") và số âm → không hợp lệ.
 */
export function parseImportInteger(raw: string | number | null | undefined): ImportParseResult<number> {
  if (blank(raw)) return { ok: true, value: null };
  if (typeof raw === 'number') {
    return Number.isSafeInteger(raw) && raw >= 0 ? { ok: true, value: raw } : { ok: false };
  }
  const text = raw!.replace(/\s/g, '');
  if (/^\d+$/.test(text)) return { ok: true, value: Number(text) };
  if (THOUSAND_GROUPED.test(text)) return { ok: true, value: Number(text.replace(/[.,]/g, '')) };
  return { ok: false };
}

/**
 * Hàm lượng hoạt chất — người dùng gõ giá trị THẬT ("500", "0,5", "62.5"), kết quả là số nguyên ×1000
 * (đúng tiền lệ `vital_sign`/`DrugIngredientInput.strengthValue`, cấm decimal). Tối đa 3 chữ số thập
 * phân; dấu phẩy HOẶC chấm làm dấu thập phân (không hỗ trợ dấu ngăn nghìn — hàm lượng ít khi lớn).
 */
export function parseImportStrength(raw: string | number | null | undefined): ImportParseResult<number> {
  if (blank(raw)) return { ok: true, value: null };
  if (typeof raw === 'number') {
    const scaled = Math.round(raw * 1000);
    return raw >= 0 && Math.abs(scaled / 1000 - raw) < 1e-9 ? { ok: true, value: scaled } : { ok: false };
  }
  const text = raw!.replace(/\s/g, '');
  const match = /^(\d+)(?:[.,](\d{1,3}))?$/.exec(text);
  if (!match) return { ok: false };
  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? '').padEnd(3, '0') || '0');
  return { ok: true, value: whole * 1000 + fraction };
}

export type ImportDoseMode = 'SCHEDULED' | 'AS_NEEDED';

/** "Cách kê liều" của thuốc (#267) — đúng chữ hiện ở form thuốc; một nơi cho file mẫu, file xuất và bộ đọc. */
export const IMPORT_DOSE_MODE_LABELS: Record<ImportDoseMode, string> = { SCHEDULED: 'Theo buổi', AS_NEEDED: 'Khi cần' };

const DOSE_MODE_TABLE: Record<string, ImportDoseMode> = {
  'theo buoi': 'SCHEDULED',
  scheduled: 'SCHEDULED',
  'khi can': 'AS_NEEDED',
  as_needed: 'AS_NEEDED',
};

export function parseImportDoseMode(raw: string | number | null | undefined): ImportParseResult<ImportDoseMode> {
  return lookup(raw, DOSE_MODE_TABLE);
}

export type ImportDoseStep = 0.25 | 0.5 | 0.1;

/** "Bước liều" của thuốc (#334/#335) — đúng chữ hiện ở form thuốc; một nơi cho file mẫu, file xuất và bộ đọc. */
export const IMPORT_DOSE_STEP_LABELS: Record<`${ImportDoseStep}`, string> = { '0.25': '¼', '0.5': '½', '0.1': '0,1' };

const DOSE_STEP_TABLE: Record<string, ImportDoseStep> = {
  '¼': 0.25,
  '1/4': 0.25,
  '0,25': 0.25,
  '0.25': 0.25,
  '½': 0.5,
  '1/2': 0.5,
  '0,5': 0.5,
  '0.5': 0.5,
  '0,1': 0.1,
  '0.1': 0.1,
};

/** Ô "Bước liều": ¼ / ½ / 0,1 (nhận cả 1/4, 0,25, 0.5...). Ô trống → mặc định ¼ ở nơi gọi. */
export function parseImportDoseStep(raw: string | number | null | undefined): ImportParseResult<ImportDoseStep> {
  return lookup(raw, DOSE_STEP_TABLE);
}

export type ImportDoseRuleKind = 'PER_KG_PER_DAY' | 'PER_KG_PER_DOSE' | 'FIXED_PER_DOSE' | 'CONTRAINDICATED';

/** "Kiểu liều" của quy tắc liều (#334) — nhãn ngắn trong Excel (form dùng nhãn dài hơn). */
export const IMPORT_DOSE_RULE_KIND_LABELS: Record<ImportDoseRuleKind, string> = {
  PER_KG_PER_DAY: 'mg/kg/ngày',
  PER_KG_PER_DOSE: 'mg/kg/lần',
  FIXED_PER_DOSE: 'Cố định mỗi lần',
  CONTRAINDICATED: 'Không dùng',
};

const DOSE_RULE_KIND_TABLE: Record<string, ImportDoseRuleKind> = {
  'mg/kg/ngay': 'PER_KG_PER_DAY',
  'mg/kg/ngay chia n lan': 'PER_KG_PER_DAY',
  per_kg_per_day: 'PER_KG_PER_DAY',
  'mg/kg/lan': 'PER_KG_PER_DOSE',
  'mg/kg/lan, cach gio': 'PER_KG_PER_DOSE',
  per_kg_per_dose: 'PER_KG_PER_DOSE',
  'co dinh moi lan': 'FIXED_PER_DOSE',
  'lieu co dinh moi lan': 'FIXED_PER_DOSE',
  'co dinh': 'FIXED_PER_DOSE',
  fixed_per_dose: 'FIXED_PER_DOSE',
  'khong dung': 'CONTRAINDICATED',
  'khong dung (chong chi dinh theo tuoi)': 'CONTRAINDICATED',
  'chong chi dinh': 'CONTRAINDICATED',
  contraindicated: 'CONTRAINDICATED',
};

export function parseImportDoseRuleKind(raw: string | number | null | undefined): ImportParseResult<ImportDoseRuleKind> {
  return lookup(raw, DOSE_RULE_KIND_TABLE);
}

export type ImportDoseAgeUnit = 'DAY' | 'MONTH' | 'YEAR';

/** Đơn vị tuổi của quy tắc liều — đúng chữ ở hộp "Thêm quy tắc liều" (ngày / tháng / tuổi). */
export const IMPORT_DOSE_AGE_UNIT_LABELS: Record<ImportDoseAgeUnit, string> = { DAY: 'ngày', MONTH: 'tháng', YEAR: 'tuổi' };

const DOSE_AGE_UNIT_TABLE: Record<string, ImportDoseAgeUnit> = {
  ngay: 'DAY',
  day: 'DAY',
  thang: 'MONTH',
  month: 'MONTH',
  tuoi: 'YEAR',
  nam: 'YEAR',
  year: 'YEAR',
};

export function parseImportDoseAgeUnit(raw: string | number | null | undefined): ImportParseResult<ImportDoseAgeUnit> {
  return lookup(raw, DOSE_AGE_UNIT_TABLE);
}
