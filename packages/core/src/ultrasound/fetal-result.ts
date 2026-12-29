import { findFetalSexWords, isObstetricKind, type UltrasoundKind } from '@nexamed/shared';

/** Xét nghiệm nhiễm sắc thể thai: phiếu của phòng xét nghiệm thường có sẵn dòng giới tính. */
const FETAL_GENETIC_SERVICE = /nipt|không xâm lấn|khong xam lan|nhiễm sắc thể|nhiem sac the|chọc ối|choc oi/i;

export interface FetalResultInput {
  measureKind: UltrasoundKind | null;
  /** Bộ ô số của các mẫu đang gắn với dịch vụ. */
  templateKinds: readonly (UltrasoundKind | null)[];
  /** Lượt khám gắn hồ sơ thai kỳ. */
  inPregnancy: boolean;
  serviceName: string;
}

/**
 * Kết quả có nói về thai không (gói Sản phụ khoa S4, docs/DECISIONS.md #363): kết quả về thai không được ghi giới tính. Siêu âm phụ khoa, nang noãn thì không; còn lại hễ lượt
 * khám đang theo thai kỳ là tính, vì tệp nào cũng có thể có dòng giới tính.
 */
export function isFetalResult({ measureKind, templateKinds, inPregnancy, serviceName }: FetalResultInput): boolean {
  if (measureKind !== null) return isObstetricKind(measureKind);
  return inPregnancy || FETAL_GENETIC_SERVICE.test(serviceName) || templateKinds.some((kind) => kind !== null && isObstetricKind(kind));
}

/** Tên các mục có chữ chỉ giới tính thai. */
export function fetalSexFields(texts: readonly { label: string; text: string | null | undefined }[]): string[] {
  return [...new Set(texts.filter((t) => findFetalSexWords(t.text).length > 0).map((t) => t.label))];
}
export const fetalSexMessage = (fields: readonly string[]): string => `${fields.join(', ')} có chữ chỉ giới tính thai. Xoá chữ này rồi làm lại.`;
export const FETAL_SEX_UNCONFIRMED_MESSAGE = 'Kiểm ảnh và tệp rồi đánh dấu xác nhận không ghi giới tính thai.';
