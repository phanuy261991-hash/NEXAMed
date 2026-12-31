import { DomainError } from './domain-error';

/** Gói thai sản không ở trạng thái phù hợp với thao tác (docs/DECISIONS.md #369). HTTP 409. */
export class MaternityPackStateError extends DomainError {
  readonly code = 'MATERNITY_PACK_STATE';
  constructor() {
    super('Gói thai sản vừa đổi trạng thái (đã huỷ, đã thu, đã hoàn hoặc hết hạn). Tải lại để xem trạng thái mới nhất.');
  }
}

/** Thao tác bị chặn vì một lý do cụ thể của gói (đang có gói khác, đã dùng lượt, đang chờ thu thêm…). HTTP 409. */
export class MaternityPackConflictError extends DomainError {
  readonly code = 'MATERNITY_PACK_CONFLICT';
  constructor(message: string) {
    super(message);
  }
}

/** Dữ liệu gói chưa hợp lệ, có lời nói rõ dòng nào. HTTP 422. */
export class MaternityPackInvalidError extends DomainError {
  readonly code = 'MATERNITY_PACK_INVALID';
  constructor(message: string) {
    super(message);
  }
}
