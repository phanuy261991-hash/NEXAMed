import { DomainError } from './domain-error';

/** Mặt hàng kho đã nối với một vắc-xin (mỗi mặt hàng chỉ thuộc một vắc-xin) — docs/DECISIONS.md #341. HTTP 409. */
export class VaccineProductAlreadyLinkedError extends DomainError {
  readonly code = 'VACCINE_PRODUCT_ALREADY_LINKED';

  constructor(vaccineName: string) {
    super(`Mặt hàng này đã thuộc vắc-xin "${vaccineName}". Hãy gỡ khỏi vắc-xin đó trước khi nối sang vắc-xin khác.`);
  }
}

/** Tên gói tiêm mẫu đã có trong công ty (không phân biệt hoa/thường) — docs/DECISIONS.md #341 lát 3a. HTTP 409. */
export class VaccinePackTemplateDuplicateNameError extends DomainError {
  readonly code = 'VACCINE_PACK_TEMPLATE_DUPLICATE_NAME';

  constructor() {
    super('Đã có gói mẫu trùng tên này. Hãy chọn tên khác hoặc mở gói đã có để sửa.');
  }
}

/** Tên vắc-xin đã có trong công ty (không phân biệt hoa/thường) — docs/DECISIONS.md #341. HTTP 409. */
export class VaccineDuplicateNameError extends DomainError {
  readonly code = 'VACCINE_DUPLICATE_NAME';

  constructor() {
    super('Đã có vắc-xin trùng tên này. Hãy chọn tên khác hoặc mở vắc-xin đã có để sửa.');
  }
}

/** Hoá đơn "Gói tiêm" không chỉnh chiết khấu ở Thu ngân: giá gói (kể cả phần hạ thêm có mức trần) chốt lúc bán — docs/DECISIONS.md #341 lát 3b. HTTP 409. */
export class VaccinePackInvoiceDiscountError extends DomainError {
  readonly code = 'VACCINE_PACK_INVOICE_DISCOUNT';

  constructor() {
    super('Hoá đơn gói tiêm không chỉnh chiết khấu ở Thu ngân. Muốn đổi giá, hãy sửa gói ở màn Bán gói tiêm.');
  }
}

/** Gói tiêm không ở trạng thái phù hợp với thao tác tiền (đã huỷ, chưa chốt, đã thu/đã hoàn) — docs/DECISIONS.md #341 lát 3b. HTTP 409. */
export class VaccinePackStateError extends DomainError {
  readonly code = 'VACCINE_PACK_STATE';

  constructor() {
    super('Gói tiêm đã đổi trạng thái (đã huỷ, đã thu hoặc đã hoàn). Hãy tải lại để xem trạng thái mới nhất.');
  }
}