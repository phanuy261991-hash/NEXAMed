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

/**
 * Gói/phiếu thu thêm đã có đổi sản phẩm nên không "Đánh dấu chưa thu" / hoàn riêng được (#341 mục 5c): gói có đổi sản phẩm thì không đánh dấu chưa thu phiếu gói;
 * phiếu thu thêm chỉ hoàn cùng cả gói; mũi đã đổi tiếp sau lần đổi đó thì không đánh dấu chưa thu phiếu thu thêm. HTTP 409.
 */
export class VaccinePackChangeLockedError extends DomainError {
  readonly code = 'VACCINE_PACK_CHANGE_LOCKED';

  constructor(kind: 'PACK_HAS_CHANGES' | 'TOP_UP_REFUND' | 'LATER_CHANGE' | 'HAS_ADMINISTERED') {
    super(
      kind === 'HAS_ADMINISTERED'
        ? 'Gói đã có mũi tiêm nên không hoàn hoặc đánh dấu chưa thu cả gói được.'
        : kind === 'PACK_HAS_CHANGES'
        ? 'Gói đã đổi sản phẩm nên không đánh dấu chưa thu được. Muốn trả tiền cho khách, hãy hoàn cả gói.'
        : kind === 'TOP_UP_REFUND'
          ? 'Phiếu thu thêm đổi sản phẩm được hoàn cùng cả gói. Hãy mở phiếu thu gói để hoàn.'
          : 'Mũi này đã đổi sản phẩm tiếp sau lần đổi đó nên không đánh dấu chưa thu được.',
    );
  }
}
/**
 * Chỉ định tiêm (#341 lát 4a) — dòng không ký/lưu được: mũi gói không còn dùng được (gói đã huỷ/hết hạn/khác chi nhánh, mũi đã nằm trong chỉ định khác), chưa đến
 * ngày được tiêm (tuổi tối thiểu, khoảng cách mũi trước), sản phẩm chưa có giá, mũi lẻ trùng gói mà thiếu lý do. Thông điệp nói rõ dòng nào và cách sửa. HTTP 422.
 */
export class VaccinationOrderItemInvalidError extends DomainError {
  readonly code = 'VACCINATION_ORDER_ITEM_INVALID';

  constructor(message: string) {
    super(message);
  }
}

/** Chỉ định tiêm đã ký không sửa được nữa / dòng đã thu tiền nên không huỷ ở đây được (đi đường hoàn tiền). HTTP 409. */
export class VaccinationOrderLockedError extends DomainError {
  readonly code = 'VACCINATION_ORDER_LOCKED';

  constructor(kind: 'SIGNED' | 'PAID' | 'CANCELLED') {
    super(
      kind === 'SIGNED'
        ? 'Phiếu chỉ định tiêm đã ký, không sửa được nữa. Muốn bỏ mũi nào thì dùng "Huỷ chỉ định".'
        : kind === 'PAID'
          ? 'Mũi tiêm lẻ này đã thu tiền nên không huỷ ở đây được. Nếu không tiêm nữa, điều dưỡng ghi "Không tiêm được" ở Hàng đợi tiêm, rồi Thu ngân hoàn tiền.'
          : 'Dòng chỉ định này đã huỷ trước đó.',
    );
  }
}

/**
 * Hàng đợi tiêm (#341 lát 4b) — thao tác không làm được vì trạng thái đã đổi: mũi chưa thu / đã tiêm / đã huỷ, ca đang ở bàn khác, chưa chọn bàn tiêm hôm nay,
 * bàn đã có người trực. Thông điệp nói rõ lý do. HTTP 409.
 */
export class VaccinationQueueConflictError extends DomainError {
  readonly code = 'VACCINATION_QUEUE_CONFLICT';

  constructor(message: string) {
    super(message);
  }
}

/** Ghi mũi tiêm (#341 lát 4b) — dữ liệu không hợp lệ: lô không đúng sản phẩm/kho, hết tồn, hết hạn, thiếu lý do đổi lô, giờ tiêm ngoài hôm nay. HTTP 422. */
export class VaccinationAdministerInvalidError extends DomainError {
  readonly code = 'VACCINATION_ADMINISTER_INVALID';

  constructor(message: string) {
    super(message);
  }
}

/** Hoàn tất khám khi còn phiếu chỉ định tiêm nháp có mũi (#341 lát 4a, chủ dự án chốt 17/12/2026: chặn và nhắc). */
export class VaccinationOrderDraftPendingError extends DomainError {
  readonly code = 'VACCINATION_ORDER_DRAFT_PENDING';

  constructor() {
    super('Còn chỉ định tiêm chưa ký. Hãy ký hoặc xoá các mũi ở tab "Chỉ định tiêm" trước khi hoàn tất khám.');
  }
}

/**
 * Theo dõi sau tiêm / sổ tiêm (#341 lát 4c) — dữ liệu không hợp lệ: về trước giờ thiếu lý do, ngày tiêm ở tương lai hoặc trước ngày sinh, mũi ngoài lịch của vắc-xin,
 * giờ tiêm đính chính sang ngày khác. HTTP 422.
 */
export class VaccinationRecordInvalidError extends DomainError {
  readonly code = 'VACCINATION_RECORD_INVALID';

  constructor(message: string) {
    super(message);
  }
}

/** Hoàn tiền mũi tiêm lẻ ở Thu ngân (#341 lát 4d) — dòng không hoàn được: đã tiêm, còn chờ tiêm, đã huỷ, đã hoàn, hoặc phiếu chưa thu/đã đóng. Nói rõ dòng nào và vì sao. HTTP 409. */
export class VaccinationRefundBlockedError extends DomainError {
  readonly code = 'VACCINATION_REFUND_BLOCKED';

  constructor(message: string) {
    super(message);
  }
}

/** Hoàn tiền (#341 lát 4d) — phương thức "Hoàn về" đã chọn không đủ tiền để hoàn (đã thu qua phương thức đó ít hơn số cần hoàn, hoặc chưa thu bằng phương thức đó). HTTP 422. */
export class InvoiceRefundMethodInsufficientError extends DomainError {
  readonly code = 'INVOICE_REFUND_METHOD_INSUFFICIENT';

  constructor() {
    super('Phiếu này chưa thu đủ tiền bằng phương thức đã chọn để hoàn. Chọn phương thức khác hoặc "Theo các phương thức đã thu".');
  }
}

/** Theo dõi sau tiêm / sổ tiêm (#341 lát 4c) — trạng thái đã đổi: mũi đã hoàn thành theo dõi, đính chính mũi của chi nhánh khác, chưa có kết quả theo dõi. HTTP 409. */
export class VaccinationRecordConflictError extends DomainError {
  readonly code = 'VACCINATION_RECORD_CONFLICT';

  constructor(message: string) {
    super(message);
  }
}

/** Bảng dự toán vắc-xin đã gửi đặt hàng nên không sửa / đặt lại được — docs/DECISIONS.md #345. HTTP 409. */
export class VaccineEstimateLockedError extends DomainError {
  readonly code = 'VACCINE_ESTIMATE_LOCKED';

  constructor() {
    super('Bảng dự toán này đã đặt hàng nên không sửa được nữa. Hãy lập bảng mới nếu cần thay đổi.');
  }
}
