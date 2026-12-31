import type { MaternityPackCoveredLine, MaternityPackItemKind } from '@nexamed/shared';

/** Một dòng dịch vụ vừa lưu ở Tiếp nhận hoặc Chỉ định, cần xét có trừ lượt gói không. */
export interface MaternityCoverLine {
  source: 'SERVICE_ITEM' | 'ORDER_ITEM';
  sourceId: string;
  kind: MaternityPackItemKind;
  ref: string;
  quantity: number;
  /** Giá lẻ một đơn vị, chụp vào lượt dùng. */
  listPrice: number | null;
  /** Có lý do = người dùng chọn thu lẻ, không trừ lượt. */
  optOutReason?: string;
}

export interface MaternityCoverContext {
  tenantId: string;
  encounterId: string;
  patientId: string;
  actorId: string;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Gói thai sản trả trước (docs/DECISIONS.md #369) nhìn từ Thu ngân, Tiếp nhận, Chỉ định và Lượt khám. Các module đó KHÔNG import module gói. Mọi hàm chạy trong CÙNG transaction của
 * nơi gọi (`tx` mờ, adapter ép kiểu) và không tự mở transaction, để tiền, lượt và dịch vụ là một khối.
 */
export interface MaternityPackPort {
  /** Thu đủ hoá đơn gói → gói dùng được. Gói sai trạng thái → `MaternityPackStateError`. */
  onPaid(tx: unknown, tenantId: string, packId: string, paidAt: Date, actorId: string): Promise<void>;
  /** "Đánh dấu chưa thu": gói đã dùng lượt hoặc đã đổi thì chặn. */
  onPaymentReverted(tx: unknown, tenantId: string, packId: string, actorId: string): Promise<void>;
  onChangePaid(tx: unknown, tenantId: string, changeId: string, paidAt: Date, actorId: string): Promise<void>;
  onChangePaymentReverted(tx: unknown, tenantId: string, changeId: string, actorId: string): Promise<void>;
  /** Trừ lượt cho các dòng gói trả được. Trả id các dòng KHÔNG phải thu tiền nữa. */
  cover(tx: unknown, ctx: MaternityCoverContext, lines: readonly MaternityCoverLine[]): Promise<ReadonlySet<string>>;
  /** Trả lượt khi dòng dịch vụ bị bỏ. */
  releaseSources(tx: unknown, tenantId: string, sourceIds: readonly string[], actorId: string): Promise<void>;
  /** Trả lượt khi huỷ lượt khám: dịch vụ khám và chỉ định đã đóng vì chưa làm; dịch vụ đang làm hoặc đã có kết quả vẫn tính là đã dùng. */
  releaseCancelledEncounter(tx: unknown, tenantId: string, encounterId: string, actorId: string): Promise<void>;
  /** Các dòng của lượt khám đã tính vào gói. */
  listCovered(tx: unknown, tenantId: string, encounterId: string): Promise<MaternityPackCoveredLine[]>;
}

export const MATERNITY_PACK_PORT = Symbol('MATERNITY_PACK_PORT');
