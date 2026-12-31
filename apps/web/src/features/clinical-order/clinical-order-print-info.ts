import type { ClinicalOrderListRow, PrintDiagnosis } from '@nexamed/shared';
import { formatDateStringVi } from '../encounter/follow-up-date';

export const PRINT_DIAGNOSIS_ERROR = 'Chưa in được phiếu vì không lấy được chẩn đoán. Kiểm tra kết nối rồi thử lại.';

/** Đang che mà chưa lấy được chẩn đoán đủ thì không in: phiếu của người bệnh phải ghi đủ (#373). */
export const missingPrintDiagnosis = (row: Pick<ClinicalOrderListRow, 'primaryDiagnosis'>, printed: readonly PrintDiagnosis[] | null | undefined): boolean => row.primaryDiagnosis?.code === '' && !printed;

/** `printed` = chẩn đoán đủ máy chủ trả lúc bấm In. Ngày sinh + giới tính của bệnh nhân ở dạng chữ cho bản in phiếu chỉ định (`ClinicalOrderPrintView` nhận chuỗi đã định dạng). */
export function printPatientInfo(row: Pick<ClinicalOrderListRow, 'patientDob' | 'patientGender' | 'primaryDiagnosis'>, printed?: readonly PrintDiagnosis[] | null): { dob: string; gender: string; diagnosisLabel: string | undefined } {
  const full = printed?.find((d) => d.type === 'PRIMARY');
  const primary = full ? { code: full.icd10Code, name: full.icd10Name } : row.primaryDiagnosis;
  return {
    dob: formatDateStringVi(row.patientDob),
    gender: row.patientGender === 'male' ? 'Nam' : row.patientGender === 'female' ? 'Nữ' : 'Khác',
    diagnosisLabel: primary ? [primary.code, primary.name].filter(Boolean).join(' — ') : undefined,
  };
}
