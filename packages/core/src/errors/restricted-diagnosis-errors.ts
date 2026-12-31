import { DomainError } from './domain-error';

/** Người lưu không thấy hết chẩn đoán đang có (#373). 403. */
export class RestrictedDiagnosisLockedError extends DomainError {
  readonly code = 'RESTRICTED_DIAGNOSIS_LOCKED';

  constructor() {
    super('Lượt khám có chẩn đoán hạn chế xem. Mở xem phần hạn chế rồi mới sửa được chẩn đoán.');
  }
}

/** Mã không có trong danh mục hoặc đã hạn chế rồi. Mặc định 422. */
export class RestrictedIcd10InvalidError extends DomainError {
  readonly code = 'RESTRICTED_ICD10_INVALID';
}
