import { DomainError } from './domain-error';

/** Công ty chưa bật "gói chức năng bổ sung" mà API yêu cầu (docs/DECISIONS.md #341) — HTTP 409; thông điệp nêu rõ tên gói để màn hình hiện đúng hướng xử lý. */
export class ModuleNotEnabledError extends DomainError {
  readonly code = 'MODULE_NOT_ENABLED';

  constructor(moduleLabel: string) {
    super(`Phòng khám chưa bật gói "${moduleLabel}". Liên hệ nhà cung cấp phần mềm để bật gói này.`);
  }
}
