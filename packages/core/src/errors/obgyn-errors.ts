import { DomainError } from './domain-error';

/** Tiền sử sản phụ khoa hoặc phiếu khám phụ khoa có giá trị không hợp lệ so với người bệnh (giới tính, ngày sinh, hôm nay) hoặc để trống (gói Sản phụ khoa S1, #360). 400. */
export class ObgynInvalidError extends DomainError {
  readonly code = 'OBGYN_INVALID';

  constructor(message: string) {
    super(message);
  }
}

/** Lượt khám không phải loại Sản phụ khoa hoặc người bệnh không phải nữ nên không có phiếu khám phụ khoa. 409. */
export class GynecologicalExamNotApplicableError extends DomainError {
  readonly code = 'GYNECOLOGICAL_EXAM_NOT_APPLICABLE';

  constructor() {
    super('Phiếu khám phụ khoa chỉ có ở lượt khám Sản phụ khoa của người bệnh nữ.');
  }
}

/** Lượt khám không phải loại Sản phụ khoa hoặc chưa gắn vào hồ sơ thai kỳ nên không có phiếu khám thai (S3, #362). 409. */
export class AntenatalExamNotApplicableError extends DomainError {
  readonly code = 'ANTENATAL_EXAM_NOT_APPLICABLE';

  constructor() {
    super('Phiếu khám thai chỉ có ở lượt khám Sản phụ khoa đã gắn vào hồ sơ thai kỳ.');
  }
}

/** Lượt khám không gắn hồ sơ đã sinh hoặc đã quá 12 tuần sau sinh nên không có phiếu khám sau sinh (S9, #370). 409. */
export class PostpartumNotApplicableError extends DomainError {
  readonly code = 'POSTPARTUM_NOT_APPLICABLE';

  constructor(message = 'Phiếu khám sau sinh chỉ dùng cho lượt khám Sản phụ khoa đến hết 12 tuần sau sinh.') {
    super(message);
  }
}

/** Có dấu hiệu nguy hiểm sau sinh mà chưa ghi hướng xử trí nên chưa hoàn tất khám được (S9, #370). 409. */
export class PostpartumActionRequiredError extends DomainError {
  readonly code = 'POSTPARTUM_ACTION_REQUIRED';

  constructor(signs: readonly string[]) {
    super(`Ghi hướng xử trí ở phiếu khám sau sinh trước khi hoàn tất: ${signs.join('; ')}.`);
  }
}

/** Lượt khám hoặc hồ sơ không còn ở trạng thái ghi được: chi nhánh chưa bật, đã ký, đã dừng, chưa bắt đầu khám (S6, #367). 409. */
export class AbortionRecordConflictError extends DomainError {
  readonly code = 'ABORTION_RECORD_CONFLICT';

  constructor(message: string) {
    super(message);
  }
}

/** Phiếu thủ thuật, lần tầm soát hoặc biện pháp tránh thai không còn ở trạng thái ghi được (S7, #368). 409. */
export class GynCareConflictError extends DomainError {
  readonly code = 'GYN_CARE_CONFLICT';

  constructor(message: string) {
    super(message);
  }
}

/** Chưa đủ điều kiện thực hiện: quá tuổi thai, thiếu tư vấn, thiếu cam kết, thiếu người giám hộ (S6, #367). 409. */
export class AbortionNotAllowedError extends DomainError {
  readonly code = 'ABORTION_NOT_ALLOWED';

  constructor(reasons: readonly string[]) {
    super(`Chưa đủ để thực hiện. ${reasons.join(' ')}`);
  }
}
