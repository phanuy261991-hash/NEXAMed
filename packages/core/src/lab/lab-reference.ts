import { daysBetweenDates } from '../growth/growth-age';
import { addAge, type DoseAgeUnit } from '../prescription/dose-check';
import { stripVietnameseDiacritics } from '../search/strip-vietnamese-diacritics';

/**
 * Khoảng tham chiếu chỉ số xét nghiệm theo (giới tính × khoảng tuổi) — logic thuần của Cận lâm sàng GĐ1
 * (docs/DECISIONS.md #212), dùng lại ở GĐ4 lúc nhập/in kết quả. Tách khỏi controller/component theo CLAUDE.md.
 */
export type LabReferenceSex = 'ANY' | 'MALE' | 'FEMALE';
export type LabIndicatorValueType = 'NUMBER' | 'TEXT' | 'CHOICE';
export type LabValueFlag = 'LOW' | 'HIGH' | 'NORMAL' | 'ABNORMAL';

/** Đơn vị của mốc tuổi tham chiếu (#339): Ngày / Tháng / Năm. */
export type LabAgeUnit = DoseAgeUnit;

export interface LabReferenceRow {
  sex: LabReferenceSex;
  /** Giá trị mốc bắt đầu, đọc theo `ageFromUnit` (tên `…Years` là tên cũ, giữ để không vỡ ảnh chụp tham chiếu đã lưu). */
  ageFromYears: number;
  /** null = không giới hạn trên; đọc theo `ageToUnit`. Mốc đến tính TRỌN đơn vị ("0–28 ngày" gồm cả ngày thứ 28; "1–5 năm" gồm đến trước sinh nhật 6 tuổi). */
  ageToYears: number | null;
  /** Thiếu (ảnh chụp cũ, dòng cũ) = YEAR. */
  ageFromUnit?: LabAgeUnit;
  ageToUnit?: LabAgeUnit;
  lowValue: number | null;
  highValue: number | null;
  lowInclusive: boolean;
  highInclusive: boolean;
  normalText: string | null;
  displayText: string | null;
}

export interface LabPatientContext {
  /** Giới tính hồ sơ bệnh nhân (`patient.gender`) — 'other'/không rõ chỉ khớp dòng `ANY`. */
  gender: 'male' | 'female' | 'other' | null | undefined;
  /** Tuổi tròn năm; null = chưa biết ngày sinh. */
  ageYears: number | null;
  /** Ngày sinh (YYYY-MM-DD) và ngày tính tuổi (YYYY-MM-DD, giờ Việt Nam) — có đủ thì mốc ngày/tháng được so ĐÚNG THEO LỊCH; thiếu thì so gần đúng theo `ageYears`. */
  dob?: string | null;
  asOf?: string | null;
}

function sexMatches(row: LabReferenceRow, gender: LabPatientContext['gender']): boolean {
  if (row.sex === 'ANY') return true;
  if (row.sex === 'MALE') return gender === 'male';
  return gender === 'female';
}

const REFERENCE_DAY = '2001-01-01';

function ageMatches(row: LabReferenceRow, patient: LabPatientContext): boolean {
  const fromUnit = row.ageFromUnit ?? 'YEAR';
  const toUnit = row.ageToUnit ?? 'YEAR';
  if (patient.ageYears === null && !patient.dob) {
    // Chưa biết tuổi → chỉ chấp nhận dòng không ràng buộc tuổi (0 → không giới hạn).
    return row.ageFromYears === 0 && row.ageToYears === null;
  }
  if (patient.dob && patient.asOf) {
    if (patient.asOf < addAge(patient.dob, { value: row.ageFromYears, unit: fromUnit })) return false;
    return row.ageToYears === null || patient.asOf < addAge(patient.dob, { value: row.ageToYears + 1, unit: toUnit });
  }
  // Không có ngày sinh/ngày tính tuổi: chỉ còn số tuổi tròn năm — dòng tính theo năm so thẳng, dòng ngày/tháng so gần đúng theo ngày.
  const years = patient.ageYears as number;
  const days = (value: number, unit: LabAgeUnit): number => value * (unit === 'DAY' ? 1 : unit === 'MONTH' ? 30.4375 : 365.25);
  const from = days(row.ageFromYears, fromUnit);
  const patientLow = days(years, 'YEAR');
  const patientHigh = days(years + 1, 'YEAR');
  return patientHigh > from && (row.ageToYears === null || patientLow < days(row.ageToYears + 1, toUnit));
}

/** Độ rộng khoảng tuổi (ngày, gần đúng theo lịch tham chiếu) để chọn dòng HẸP hơn; không giới hạn trên = vô hạn. */
function ageWidthDays(row: LabReferenceRow): number {
  if (row.ageToYears === null) return Number.POSITIVE_INFINITY;
  const start = addAge(REFERENCE_DAY, { value: row.ageFromYears, unit: row.ageFromUnit ?? 'YEAR' });
  const end = addAge(REFERENCE_DAY, { value: row.ageToYears + 1, unit: row.ageToUnit ?? 'YEAR' });
  return daysBetweenDates(start, end);
}

/**
 * Chọn dòng tham chiếu áp dụng cho bệnh nhân. Dòng CỤ THỂ hơn thắng: giới tính cụ thể (MALE/FEMALE) hơn `ANY`,
 * rồi tới khoảng tuổi HẸP hơn (không giới hạn trên = rộng nhất); hoà thì dòng đứng trước trong danh sách thắng.
 * Trả null nếu không dòng nào khớp.
 */
export function selectLabReference(rows: readonly LabReferenceRow[], patient: LabPatientContext): LabReferenceRow | null {
  let best: LabReferenceRow | null = null;
  let bestKey: [number, number] | null = null;
  for (const row of rows) {
    if (!sexMatches(row, patient.gender) || !ageMatches(row, patient)) continue;
    const sexSpecific = row.sex === 'ANY' ? 0 : 1;
    const ageWidth = ageWidthDays(row);
    // So khoảng cách: ưu tiên sexSpecific lớn hơn; cùng nhau thì ageWidth nhỏ hơn.
    if (
      bestKey === null ||
      sexSpecific > bestKey[0] ||
      (sexSpecific === bestKey[0] && ageWidth < bestKey[1])
    ) {
      best = row;
      bestKey = [sexSpecific, ageWidth];
    }
  }
  return best;
}

/** Chuẩn hoá số nhập tay: chấp nhận dấu phẩy thập phân kiểu Việt ("5,3"). Trả null nếu không phải số hữu hạn. */
export function parseLabNumber(raw: string | number): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function normalizeText(value: string): string {
  return stripVietnameseDiacritics(value).trim().replace(/\s+/g, ' ');
}

/**
 * Gắn cờ kết quả so với khoảng tham chiếu. NUMBER: so ngưỡng (tôn trọng bao gồm/không bao gồm từng đầu);
 * TEXT/CHOICE: so khớp `normalText` (không phân biệt hoa/thường/dấu). Không có tham chiếu/ngưỡng → null (không kết luận).
 */
export function evaluateLabValue(valueType: LabIndicatorValueType, raw: string | number, reference: LabReferenceRow | null): LabValueFlag | null {
  if (reference === null) return null;

  if (valueType === 'NUMBER') {
    const value = parseLabNumber(raw);
    if (value === null) return null;
    const { lowValue, highValue } = reference;
    if (lowValue === null && highValue === null) return null;
    if (lowValue !== null && (value < lowValue || (value === lowValue && !reference.lowInclusive))) return 'LOW';
    if (highValue !== null && (value > highValue || (value === highValue && !reference.highInclusive))) return 'HIGH';
    return 'NORMAL';
  }

  if (reference.normalText === null || reference.normalText.trim() === '') return null;
  const text = String(raw);
  if (text.trim() === '') return null;
  return normalizeText(text).toLowerCase() === normalizeText(reference.normalText).toLowerCase() ? 'NORMAL' : 'ABNORMAL';
}

function formatNumber(n: number, decimals: number | null | undefined): string {
  if (decimals !== null && decimals !== undefined) return n.toFixed(decimals);
  return String(n);
}

/**
 * Chữ khoảng tham chiếu để IN: ưu tiên `displayText` người dùng tự gõ (có thể nhiều dòng); trống thì tự sinh từ
 * ngưỡng ("4 - 10", "< 0.03", "≥ 90"); chỉ số chữ thì dùng `normalText`.
 */
export function formatLabReferenceText(reference: LabReferenceRow | null, decimals?: number | null): string {
  if (reference === null) return '';
  if (reference.displayText !== null && reference.displayText.trim() !== '') return reference.displayText;

  const { lowValue, highValue } = reference;
  if (lowValue !== null && highValue !== null) {
    return `${formatNumber(lowValue, decimals)} - ${formatNumber(highValue, decimals)}`;
  }
  if (highValue !== null) return `${reference.highInclusive ? '≤' : '<'} ${formatNumber(highValue, decimals)}`;
  if (lowValue !== null) return `${reference.lowInclusive ? '≥' : '>'} ${formatNumber(lowValue, decimals)}`;
  return reference.normalText ?? '';
}
