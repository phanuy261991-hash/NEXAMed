import { DomainError } from './domain-error';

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
