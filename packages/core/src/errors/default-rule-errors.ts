import { DomainError } from './domain-error';

/** Lỗi chung của các danh mục có bộ quy tắc mặc định phải duyệt: Thuốc cho thai phụ (#364), Liều trẻ em (#366). 422 mặc định. */
export class DefaultRuleReadOnlyError extends DomainError {
  readonly code = 'DEFAULT_RULE_READ_ONLY';

  constructor() {
    super('Quy tắc mặc định chỉ xem, không sửa hoặc xoá được. Cần quy tắc khác thì thêm quy tắc của phòng khám.');
  }
}

/** Người duyệt chuyên môn không phải bác sĩ đang làm việc của công ty. */
export class DefaultRuleReviewerInvalidError extends DomainError {
  readonly code = 'DEFAULT_RULE_REVIEWER_INVALID';

  constructor() {
    super('Người duyệt chuyên môn phải là bác sĩ đang làm việc. Vui lòng chọn lại.');
  }
}

/** Danh sách gửi lên có quy tắc đã duyệt hoặc không còn. */
export class DefaultRuleApprovalStaleError extends DomainError {
  readonly code = 'DEFAULT_RULE_APPROVAL_STALE';

  constructor() {
    super('Bộ quy tắc vừa thay đổi. Vui lòng tải lại trang rồi duyệt lại.');
  }
}

/** Quy tắc liều trẻ em không lưu được: chồng khoảng tuổi, hoạt chất không còn trong danh mục (#366). */
export class IngredientDoseRuleInvalidError extends DomainError {
  readonly code = 'INGREDIENT_DOSE_RULE_INVALID';
}
