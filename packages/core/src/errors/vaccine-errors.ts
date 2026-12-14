import { DomainError } from './domain-error';

/** Mặt hàng kho đã nối với một vắc-xin (mỗi mặt hàng chỉ thuộc một vắc-xin) — docs/DECISIONS.md #341. HTTP 409. */
export class VaccineProductAlreadyLinkedError extends DomainError {
  readonly code = 'VACCINE_PRODUCT_ALREADY_LINKED';

  constructor(vaccineName: string) {
    super(`Mặt hàng này đã thuộc vắc-xin "${vaccineName}". Hãy gỡ khỏi vắc-xin đó trước khi nối sang vắc-xin khác.`);
  }
}

/** Tên vắc-xin đã có trong công ty (không phân biệt hoa/thường) — docs/DECISIONS.md #341. HTTP 409. */
export class VaccineDuplicateNameError extends DomainError {
  readonly code = 'VACCINE_DUPLICATE_NAME';

  constructor() {
    super('Đã có vắc-xin trùng tên này. Hãy chọn tên khác hoặc mở vắc-xin đã có để sửa.');
  }
}
