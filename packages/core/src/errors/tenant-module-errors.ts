import { DomainError } from './domain-error';

/** Công ty chưa bật "gói chức năng bổ sung" mà API yêu cầu (docs/DECISIONS.md #341) — HTTP 409; thông điệp nêu rõ tên gói để màn hình hiện đúng hướng xử lý. */
export class ModuleNotEnabledError extends DomainError {
  readonly code = 'MODULE_NOT_ENABLED';

  constructor(moduleLabel: string) {
    super(`Phòng khám chưa bật gói "${moduleLabel}". Liên hệ nhà cung cấp phần mềm để bật gói này.`);
  }
}

/** Dịch vụ thuộc gói chưa bật nên không làm tại phòng khám được (docs/DECISIONS.md #378). Cùng mã với `ModuleNotEnabledError`, thông điệp nêu tên dịch vụ. */
export class ServiceModuleNotEnabledError extends DomainError {
  readonly code = 'MODULE_NOT_ENABLED';

  constructor(serviceName: string, moduleLabel: string) {
    super(`"${serviceName}" cần gói "${moduleLabel}", phòng khám chưa bật gói này. Chuyển sang chỉ định ra ngoài.`);
  }
}

/** Không tắt được gói vì còn việc dở dang (docs/DECISIONS.md #378). Chỉ nêu số lượng, không nêu người bệnh: nhà vận hành đọc thông điệp này. */
export class ModulePackInUseError extends DomainError {
  readonly code = 'MODULE_IN_USE';

  constructor(moduleLabel: string, openOrders: number, openMaternityPacks: number) {
    const left = [openOrders > 0 && `${openOrders} phiếu chưa xong`, openMaternityPacks > 0 && `${openMaternityPacks} gói thai sản chưa dùng hết`].filter(Boolean).join(', ');
    super(`Chưa tắt được gói ${moduleLabel}: còn ${left}. Báo phòng khám hoàn tất hoặc huỷ trước.`);
  }
}
