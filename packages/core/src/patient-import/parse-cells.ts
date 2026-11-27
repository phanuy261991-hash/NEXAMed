import type { ImportParseResult } from '../drug-import/parse-cells';
import { normalizeImportName } from '../drug-import/parse-cells';

/**
 * Đọc ô Excel của "Nhập Excel Bệnh nhân" (docs/DECISIONS.md #308) — hàm THUẦN (không Excel/DB/framework), cùng quy ước `drug-import/parse-cells.ts`: ô trống →
 * `{ ok: true, value: null }` (người gọi tự quyết bắt buộc hay không), sai định dạng → `{ ok: false }`.
 */
export type PatientImportCell = string | number | null | undefined;

export type ImportPatientGender = 'male' | 'female' | 'other';

const GENDER_TABLE: Record<string, ImportPatientGender> = {
  nam: 'male',
  male: 'male',
  m: 'male',
  'nam gioi': 'male',
  nu: 'female',
  female: 'female',
  f: 'female',
  'nu gioi': 'female',
  khac: 'other',
  other: 'other',
};

/** Năm sinh đứng một mình (1900–2100) trong ô số không phải ngày: số thứ tự ngày của Excel cho người còn sống luôn lớn hơn nhiều mức này. */
const MAX_YEAR_LIKE_NUMBER = 2100;
const MIN_BIRTH_YEAR = 1900;

function isBlank(raw: PatientImportCell): boolean {
  return raw === null || raw === undefined || (typeof raw === 'string' && raw.trim() === '');
}

function toIsoDate(year: number, month: number, day: number): string | null {
  if (year < MIN_BIRTH_YEAR || year > 9999) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Ngày → `YYYY-MM-DD`. Nhận `dd/mm/yyyy` (cũng `d/m/yyyy`, phân cách `/` `-` `.`, thứ tự ngày-tháng-năm của Việt Nam), `yyyy-mm-dd` (kể cả có giờ phía sau), ô ngày đã được bộ đọc đổi
 * sang `yyyy-mm-dd`, và số thứ tự ngày của Excel. Năm hai chữ số, chỉ có năm, ngày không tồn tại (31/02) → lỗi.
 */
export function parseImportDate(raw: PatientImportCell): ImportParseResult<string> {
  if (isBlank(raw)) return { ok: true, value: null };
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw) || raw <= MAX_YEAR_LIKE_NUMBER) return { ok: false };
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(raw) * 86_400_000);
    const iso = toIsoDate(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    return iso === null ? { ok: false } : { ok: true, value: iso };
  }
  const text = String(raw).trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(text);
  if (iso) {
    const value = toIsoDate(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    return value === null ? { ok: false } : { ok: true, value };
  }
  const vn = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(text);
  if (vn) {
    const value = toIsoDate(Number(vn[3]), Number(vn[2]), Number(vn[1]));
    return value === null ? { ok: false } : { ok: true, value };
  }
  return { ok: false };
}

/** Nam / Nữ / Khác (không phân biệt hoa thường, dấu), cũng nhận `male`/`female`/`other`. Giá trị khác → lỗi. */
export function parseImportGender(raw: PatientImportCell): ImportParseResult<ImportPatientGender> {
  if (isBlank(raw)) return { ok: true, value: null };
  const found = GENDER_TABLE[normalizeImportName(String(raw))];
  return found === undefined ? { ok: false } : { ok: true, value: found };
}

/**
 * Số điện thoại → chuỗi chữ số 8–15 (đúng schema form thêm tay). Bỏ khoảng trắng, dấu chấm, gạch, ngoặc; `+84…` và `84…` (11 chữ số) đổi về `0…`. Ô kiểu SỐ chỉ còn 9 chữ số
 * là Excel đã nuốt số 0 đầu → thêm lại. Chứa chữ cái hoặc ký tự lạ → lỗi.
 */
export function parseImportPhone(raw: PatientImportCell): ImportParseResult<string> {
  if (isBlank(raw)) return { ok: true, value: null };
  const fromNumber = typeof raw === 'number';
  let digits = (fromNumber ? String(Math.trunc(raw)) : String(raw).trim()).replace(/[\s.\-()]/g, '');
  if (digits.startsWith('+84')) digits = `0${digits.slice(3)}`;
  else if (digits.startsWith('84') && digits.length === 11) digits = `0${digits.slice(2)}`;
  if (fromNumber && digits.length === 9) digits = `0${digits}`;
  return /^\d{8,15}$/.test(digits) ? { ok: true, value: digits } : { ok: false };
}

/** CCCD 12 chữ số hoặc CMND cũ 9 chữ số. Ô kiểu SỐ thiếu một chữ số 0 đầu (11 → 12, 8 → 9) thì thêm lại. Khác độ dài / có chữ → lỗi. */
export function parseImportNationalId(raw: PatientImportCell): ImportParseResult<string> {
  if (isBlank(raw)) return { ok: true, value: null };
  const fromNumber = typeof raw === 'number';
  let digits = (fromNumber ? String(Math.trunc(raw)) : String(raw).trim()).replace(/[\s.-]/g, '');
  if (fromNumber && (digits.length === 8 || digits.length === 11)) digits = `0${digits}`;
  return /^(\d{9}|\d{12})$/.test(digits) ? { ok: true, value: digits } : { ok: false };
}

/** Khoá so khớp "cùng người": họ tên đã chuẩn hoá (bỏ dấu, viết thường, gộp khoảng trắng) + ngày sinh — cùng luật PAT-03 của form thêm tay. */
export function patientIdentityKey(fullName: string, dob: string): string {
  return `${normalizeImportName(fullName)}|${dob}`;
}
