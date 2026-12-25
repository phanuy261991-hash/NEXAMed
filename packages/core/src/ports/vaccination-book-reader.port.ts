import type { MedicalRecordVaccineCount } from '../medical-record/render-ms15-form-html';

/**
 * Đọc số mũi đã tiêm của một bệnh nhân để đưa vào "Tiền sử bản thân" của bệnh án (docs/DECISIONS.md #348). `encounter` không import module tiêm chủng — adapter đăng ký ở module
 * `@Global()` `VaccinationBookReaderModule`. Sổ tiêm theo BỆNH NHÂN, chung cả công ty. Tự mở transaction đọc riêng nên PHẢI gọi ngoài transaction chính.
 */
export interface VaccinationBookReaderPort {
  /** Số mũi theo vắc-xin (thứ tự mũi đầu tiên), chỉ tính mũi tiêm TRƯỚC `before`. Công ty chưa bật gói Tiêm chủng → danh sách rỗng. */
  countDosesBefore(tenantId: string, patientId: string, before: Date): Promise<MedicalRecordVaccineCount[]>;
}

export const VACCINATION_BOOK_READER_PORT = Symbol('VACCINATION_BOOK_READER_PORT');
