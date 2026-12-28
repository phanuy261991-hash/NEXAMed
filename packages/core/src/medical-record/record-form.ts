import type { SpecialtyId } from '@nexamed/shared';
import type { EncounterMedicalRecordDocument, MedicalRecordPrintOptions } from './render-patient-medical-record-html';
import { renderMs15FormPages } from './render-ms15-form-html';

/**
 * Chọn mẫu bệnh án in theo chuyên khoa ĐÓNG DẤU trên lượt khám (docs/DECISIONS.md #359), khai báo MỘT chỗ. Phụ lục XXVIII Thông tư 32/2023/TT-BYT chỉ có bốn
 * mẫu ngoại trú (15 chung, 16 Răng Hàm Mặt, 19 Y học cổ truyền, 29 Phục hồi chức năng); MS 04, 05 của phụ khoa và sản khoa là mẫu nội trú nên không dùng.
 */
export const DEFAULT_RECORD_FORM_CODE = '15/BV-01';

const RECORD_FORM_BY_SPECIALTY: Record<SpecialtyId, string> = {
  general: DEFAULT_RECORD_FORM_CODE,
  pediatric: DEFAULT_RECORD_FORM_CODE,
  obstetric: DEFAULT_RECORD_FORM_CODE,
};

/** Mã mẫu lưu vào lượt khám lúc "Hoàn tất khám". Chuyên khoa lạ (dữ liệu cũ) → mẫu chung. */
export function recordFormCodeForSpecialty(specialty: string): string {
  return RECORD_FORM_BY_SPECIALTY[specialty as SpecialtyId] ?? DEFAULT_RECORD_FORM_CODE;
}

type FormRenderer = (doc: EncounterMedicalRecordDocument, options: MedicalRecordPrintOptions) => string;
const RENDERERS: ReadonlyMap<string, FormRenderer> = new Map([[DEFAULT_RECORD_FORM_CODE, renderMs15FormPages]]);

/** Dựng các trang mẫu theo mã đã lưu; `null` (lượt hoàn tất trước khi có cột) → mẫu chung. */
export function renderRecordFormPages(formCode: string | null | undefined, doc: EncounterMedicalRecordDocument, options: MedicalRecordPrintOptions): string {
  return (RENDERERS.get(formCode ?? DEFAULT_RECORD_FORM_CODE) ?? renderMs15FormPages)(doc, options);
}
