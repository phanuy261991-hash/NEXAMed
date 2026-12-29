import { DomainError } from './domain-error';

/** Sửa hoặc xoá quy tắc mặc định (docs/DECISIONS.md #364). 422 mặc định. */
export class PregnancyDrugDefaultReadOnlyError extends DomainError {
  readonly code = 'PREGNANCY_DRUG_DEFAULT_READ_ONLY';

  constructor() {
    super('Quy tắc mặc định chỉ xem, không sửa hoặc xoá được. Cần quy tắc khác thì thêm quy tắc của phòng khám.');
  }
}

/** Nhóm dị ứng chéo gửi lên không còn trong danh mục của công ty. 422 mặc định. */
export class PregnancyDrugUnknownGroupError extends DomainError {
  readonly code = 'PREGNANCY_DRUG_UNKNOWN_GROUP';

  constructor() {
    super('Có nhóm hoạt chất không còn trong danh mục. Vui lòng chọn lại nhóm.');
  }
}

/** Đã có quy tắc phòng khám cho đúng các hoạt chất, nhóm này. 422 mặc định. */
export class PregnancyDrugDuplicateError extends DomainError {
  readonly code = 'PREGNANCY_DRUG_DUPLICATE';

  constructor(label: string) {
    super(`Phòng khám đã có quy tắc cho ${label}. Hãy sửa quy tắc đó.`);
  }
}

/** Người duyệt chuyên môn không phải bác sĩ đang làm việc của công ty. 422 mặc định. */
export class PregnancyDrugReviewerInvalidError extends DomainError {
  readonly code = 'PREGNANCY_DRUG_REVIEWER_INVALID';

  constructor() {
    super('Người duyệt chuyên môn phải là bác sĩ đang làm việc. Vui lòng chọn lại.');
  }
}

/** Danh sách gửi lên có quy tắc đã duyệt hoặc không còn. 422 mặc định. */
export class PregnancyDrugApprovalStaleError extends DomainError {
  readonly code = 'PREGNANCY_DRUG_APPROVAL_STALE';

  constructor() {
    super('Bộ quy tắc vừa thay đổi. Vui lòng tải lại trang rồi duyệt lại.');
  }
}

/** Trả lời mang thai không hợp lệ với người bệnh hoặc ngày đã nhập. 422 mặc định. */
export class PregnancyStatusInvalidError extends DomainError {
  readonly code = 'PREGNANCY_STATUS_INVALID';
}

/** Bỏ qua cảnh báo chống chỉ định cho thai phụ mà không nêu lý do khi phòng khám bật "Chặn ký". 422 mặc định. */
export class PrescriptionPregnancyReasonRequiredError extends DomainError {
  readonly code = 'PRESCRIPTION_PREGNANCY_REASON_REQUIRED';

  constructor() {
    super('Phòng khám đang bật "Chặn ký": bỏ qua thuốc chống chỉ định cần nhập lý do.');
  }
}

/** Đơn còn thuốc chống chỉ định cho thai phụ hoặc người cho con bú chưa bỏ qua, phòng khám bật "Chặn ký". 422 mặc định. */
export class PrescriptionPregnancyBlockedError extends DomainError {
  readonly code = 'PRESCRIPTION_PREGNANCY_BLOCKED';
  readonly details: { drugNames: string[] };

  constructor(drugNames: string[], breastfeeding: boolean) {
    super(`Không ký được: ${drugNames.join(', ')} không dùng cho ${breastfeeding ? 'người cho con bú' : 'thai phụ'}. Hãy đổi thuốc hoặc bỏ qua cảnh báo kèm lý do.`);
    this.details = { drugNames };
  }
}
