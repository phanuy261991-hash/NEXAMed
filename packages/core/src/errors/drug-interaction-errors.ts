import { DomainError } from './domain-error';

/** Sửa hoặc xoá cặp tương tác tầng Bộ Y tế (docs/DECISIONS.md #338) — phòng khám chỉ được tạm tắt/bật lại. 422 mặc định. */
export class DrugInteractionByTierReadOnlyError extends DomainError {
  readonly code = 'DRUG_INTERACTION_BYT_READ_ONLY';

  constructor() {
    super('Cặp tương tác của Bộ Y tế không sửa hoặc xoá được. Bạn chỉ có thể tạm tắt kèm lý do và bật lại khi cần.');
  }
}

/** Tạm tắt/bật lại một cặp của phòng khám — chỉ cặp Bộ Y tế mới có thao tác này (cặp phòng khám sửa hoặc xoá thẳng). 422 mặc định. */
export class DrugInteractionNotByTierError extends DomainError {
  readonly code = 'DRUG_INTERACTION_NOT_BYT';

  constructor() {
    super('Chỉ cặp tương tác của Bộ Y tế mới tạm tắt hoặc bật lại được. Cặp do phòng khám thêm thì sửa hoặc xoá trực tiếp.');
  }
}

/** Mã Nhóm dị ứng chéo gửi lên không có trong danh mục của công ty (hoặc đã bị ẩn). 422 mặc định. */
export class DrugInteractionUnknownGroupError extends DomainError {
  readonly code = 'DRUG_INTERACTION_UNKNOWN_GROUP';

  constructor() {
    super('Có nhóm dị ứng chéo không còn trong danh mục. Vui lòng chọn lại nhóm.');
  }
}
