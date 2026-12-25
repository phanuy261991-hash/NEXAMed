import { DomainError } from './domain-error';

/** Lưu tài khoản tiêm chủng quốc gia lần đầu mà chưa nhập mật khẩu (#353). 422. */
export class VaccinationInteropPasswordRequiredError extends DomainError {
  readonly code = 'VACCINATION_INTEROP_PASSWORD_REQUIRED';

  constructor() {
    super('Nhập mật khẩu (lần đầu lưu bắt buộc).');
  }
}

/** Bật gửi thật khi chưa có tài khoản nào đăng nhập thử thành công. 409. */
export class VaccinationInteropSendLockedError extends DomainError {
  readonly code = 'VACCINATION_INTEROP_SEND_LOCKED';

  constructor() {
    super('Chưa bật gửi được. Nhập tài khoản của chi nhánh và bấm "Kiểm tra kết nối" thành công trước.');
  }
}

/** Công tắc liên thông hoặc công tắc gửi đang tắt. 409. */
export class VaccinationInteropSendDisabledError extends DomainError {
  readonly code = 'VACCINATION_INTEROP_SEND_DISABLED';

  constructor() {
    super('Chưa bật gửi lên hệ thống tiêm chủng quốc gia ở Cấu hình hệ thống, mục "Liên thông tiêm chủng".');
  }
}

/** Công tắc liên thông tiêm chủng đang tắt nên không xem, không lưu được phần này. 409. */
export class VaccinationInteropDisabledError extends DomainError {
  readonly code = 'VACCINATION_INTEROP_DISABLED';

  constructor() {
    super('Phòng khám chưa bật liên thông tiêm chủng quốc gia.');
  }
}

/** Mũi đã gửi, đã đính chính sau khi gửi, hoặc đang được gửi. 409. */
export class VaccinationSubmissionNotSendableError extends DomainError {
  readonly code = 'VACCINATION_SUBMISSION_NOT_SENDABLE';

  constructor(reason: 'STATE' | 'BUSY') {
    super(reason === 'BUSY' ? 'Mũi tiêm này đang được gửi, thử lại sau ít phút.' : 'Mũi tiêm này đã gửi hoặc đã đính chính sau khi gửi nên không gửi lại được.');
  }
}
