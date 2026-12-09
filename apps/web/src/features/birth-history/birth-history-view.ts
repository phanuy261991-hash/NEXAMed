import type { BirthHistory, SaveBirthHistoryRequest } from '@nexamed/shared';

/**
 * Mô hình thuần của "Tiền sử sinh" (gói Nhi N1, docs/DECISIONS.md #330): giá trị ô nhập (chuỗi, đơn vị kg/cm), quy đổi sang gram/mm gửi máy chủ, kiểm khoảng,
 * và các dòng hiển thị. Web chỉ import KIỂU từ `@nexamed/shared`, nên khoảng hợp lệ khai lại ở đây;
 * `birth-history-drift.spec.ts` ở API giữ khớp với `BIRTH_HISTORY_LIMITS`. "Cách sinh" là mã danh mục quản lý được (không có danh sách cố định ở đây).
 */
export const BIRTH_HISTORY_LIMITS = {
  gestationalAgeWeeks: { min: 20, max: 45 },
  birthWeightGram: { min: 300, max: 8000 },
  birthLengthMm: { min: 200, max: 700 },
  birthHeadCircumferenceMm: { min: 150, max: 500 },
  apgar: { min: 0, max: 10 },
  noteMaxLength: 500,
} as const;

export interface BirthHistoryFormValues {
  gestationalAgeWeeks: string;
  /** Mã mục danh mục "Cách sinh"; rỗng = chưa rõ. */
  deliveryMethod: string;
  birthWeightKg: string;
  birthLengthCm: string;
  birthHeadCm: string;
  apgar1: string;
  apgar5: string;
  note: string;
}

export type BirthHistoryFieldErrors = Partial<Record<keyof BirthHistoryFormValues, string>>;

export const EMPTY_BIRTH_HISTORY_FORM: BirthHistoryFormValues = {
  gestationalAgeWeeks: '',
  deliveryMethod: '',
  birthWeightKg: '',
  birthLengthCm: '',
  birthHeadCm: '',
  apgar1: '',
  apgar5: '',
  note: '',
};

/** Số thập phân nhập kiểu Việt ("3,2") hoặc kiểu máy ("3.2"). Rỗng → `null`; không phải số → `NaN`. */
function parseDecimal(raw: string): number | null {
  const text = raw.trim().replace(',', '.');
  if (text === '') return null;
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : Number.NaN;
}

/** Ô trống → `null`; hợp lệ → số nhân hệ số quy đổi làm tròn nguyên; sai → `NaN`. */
function toScaledInt(raw: string, factor: number): number | null {
  const n = parseDecimal(raw);
  return n === null || Number.isNaN(n) ? n : Math.round(n * factor);
}

function toWholeNumber(raw: string): number | null {
  const n = parseDecimal(raw);
  return n === null ? null : Number.isInteger(n) ? n : Number.NaN;
}

function trimNumber(n: number): string {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

const L = BIRTH_HISTORY_LIMITS;

export function birthHistoryToFormValues(item: BirthHistory | null): BirthHistoryFormValues {
  if (!item) return { ...EMPTY_BIRTH_HISTORY_FORM };
  return {
    gestationalAgeWeeks: item.gestationalAgeWeeks === null ? '' : String(item.gestationalAgeWeeks),
    deliveryMethod: item.deliveryMethod ?? '',
    birthWeightKg: item.birthWeightGram === null ? '' : trimNumber(item.birthWeightGram / 1000),
    birthLengthCm: item.birthLengthMm === null ? '' : trimNumber(item.birthLengthMm / 10),
    birthHeadCm: item.birthHeadCircumferenceMm === null ? '' : trimNumber(item.birthHeadCircumferenceMm / 10),
    apgar1: item.apgar1 === null ? '' : String(item.apgar1),
    apgar5: item.apgar5 === null ? '' : String(item.apgar5),
    note: item.note ?? '',
  };
}

/** Có ít nhất một ô có giá trị (thiếu cả thì không có gì để lưu). */
export function hasAnyBirthHistoryInput(values: BirthHistoryFormValues): boolean {
  return Object.values(values).some((v) => v.trim() !== '');
}

/** Lỗi theo từng ô (rỗng = hợp lệ). Mọi ô đều tuỳ chọn; ô đã nhập phải là số hợp lệ trong khoảng. */
export function validateBirthHistory(values: BirthHistoryFormValues): BirthHistoryFieldErrors {
  const errors: BirthHistoryFieldErrors = {};
  const check = (key: keyof BirthHistoryFormValues, n: number | null, min: number, max: number, message: string) => {
    if (n !== null && (Number.isNaN(n) || n < min || n > max)) errors[key] = message;
  };
  const apgarMessage = `Apgar từ ${L.apgar.min} đến ${L.apgar.max}.`;
  check('gestationalAgeWeeks', toWholeNumber(values.gestationalAgeWeeks), L.gestationalAgeWeeks.min, L.gestationalAgeWeeks.max, `Tuổi thai từ ${L.gestationalAgeWeeks.min} đến ${L.gestationalAgeWeeks.max} tuần.`);
  check('birthWeightKg', toScaledInt(values.birthWeightKg, 1000), L.birthWeightGram.min, L.birthWeightGram.max, `Cân nặng từ ${trimNumber(L.birthWeightGram.min / 1000)} đến ${trimNumber(L.birthWeightGram.max / 1000)} kg.`);
  check('birthLengthCm', toScaledInt(values.birthLengthCm, 10), L.birthLengthMm.min, L.birthLengthMm.max, `Chiều dài từ ${L.birthLengthMm.min / 10} đến ${L.birthLengthMm.max / 10} cm.`);
  check('birthHeadCm', toScaledInt(values.birthHeadCm, 10), L.birthHeadCircumferenceMm.min, L.birthHeadCircumferenceMm.max, `Vòng đầu từ ${L.birthHeadCircumferenceMm.min / 10} đến ${L.birthHeadCircumferenceMm.max / 10} cm.`);
  check('apgar1', toWholeNumber(values.apgar1), L.apgar.min, L.apgar.max, apgarMessage);
  check('apgar5', toWholeNumber(values.apgar5), L.apgar.min, L.apgar.max, apgarMessage);
  if (values.note.length > L.noteMaxLength) errors.note = `Ghi chú tối đa ${L.noteMaxLength} ký tự.`;
  return errors;
}

/** Gửi ĐỦ mọi trường (ô trống = `null` để xoá giá trị cũ); `version` có khi sửa bản đã có. Gọi sau khi `validateBirthHistory` không còn lỗi. */
export function birthHistoryToRequest(values: BirthHistoryFormValues, version?: number): SaveBirthHistoryRequest {
  const note = values.note.trim();
  return {
    gestationalAgeWeeks: toWholeNumber(values.gestationalAgeWeeks),
    deliveryMethod: values.deliveryMethod === '' ? null : values.deliveryMethod,
    birthWeightGram: toScaledInt(values.birthWeightKg, 1000),
    birthLengthMm: toScaledInt(values.birthLengthCm, 10),
    birthHeadCircumferenceMm: toScaledInt(values.birthHeadCm, 10),
    apgar1: toWholeNumber(values.apgar1),
    apgar5: toWholeNumber(values.apgar5),
    note: note === '' ? null : note,
    ...(version !== undefined ? { version } : {}),
  };
}

export interface BirthHistoryRow {
  label: string;
  value: string;
  /** Ghi chú là câu dài — hiện chữ thường, không in đậm. */
  long?: boolean;
}

/** Các dòng hiển thị theo đúng thứ tự mockup N1-3/N1-5. Ô chưa nhập hiện "—". */
export function birthHistoryRows(item: BirthHistory): BirthHistoryRow[] {
  const apgar1 = item.apgar1 === null ? '—' : String(item.apgar1);
  const apgar5 = item.apgar5 === null ? '—' : String(item.apgar5);
  return [
    { label: 'Tuổi thai', value: item.gestationalAgeWeeks === null ? '—' : `${item.gestationalAgeWeeks} tuần` },
    { label: 'Cách sinh', value: item.deliveryMethodName ?? '—' },
    { label: 'Cân nặng lúc sinh', value: item.birthWeightGram === null ? '—' : `${trimNumber(item.birthWeightGram / 1000)} kg` },
    { label: 'Chiều dài lúc sinh', value: item.birthLengthMm === null ? '—' : `${trimNumber(item.birthLengthMm / 10)} cm` },
    { label: 'Vòng đầu lúc sinh', value: item.birthHeadCircumferenceMm === null ? '—' : `${trimNumber(item.birthHeadCircumferenceMm / 10)} cm` },
    { label: 'Apgar 1 / 5 phút', value: item.apgar1 === null && item.apgar5 === null ? '—' : `${apgar1} / ${apgar5}` },
    { label: 'Ghi chú', value: item.note ?? '—', long: true },
  ];
}
