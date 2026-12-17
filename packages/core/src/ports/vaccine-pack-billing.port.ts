/**
 * Hoá đơn "Gói tiêm" (docs/DECISIONS.md #341 lát 3b) — Thu ngân báo cho module tiêm chủng biết tiền của gói đã vào/ra để đổi trạng thái gói. `billing` KHÔNG import
 * `VaccineModule`; adapter thật đăng ký ở module `@Global()` riêng bên `vaccine`, cùng khuôn `ClinicalOrderCancellationPort`.
 *
 * Việc này PHẢI nằm trong CÙNG transaction với thao tác tiền (thu/huỷ thu/hoàn và đổi trạng thái gói là một khối nguyên tử), nên `tx` được truyền vào dưới
 * dạng mờ (`unknown`) — chỉ adapter ở `apps/api` mới ép về `Prisma.TransactionClient`. Adapter KHÔNG tự mở transaction.
 */
export interface VaccinePackBillingPort {
  /**
   * Thu đủ hoá đơn gói: gói "Chờ thanh toán" → "Đã thanh toán", ghi ngày thu + hạn dùng, tính lại ngày dự kiến từng mũi tính từ ngày thu (`paidOn`,
   * `YYYY-MM-DD` giờ Việt Nam). Gói không ở trạng thái đúng của từng thao tác → ném `VaccinePackStateError` (cả transaction lùi).
   */
  onPaid(tx: unknown, tenantId: string, packId: string, paidAt: Date, paidOn: string, actorId: string): Promise<void>;
  /** "Đánh dấu chưa thu" (thu nhầm): gói "Đã thanh toán" → "Chờ thanh toán", bỏ ngày thu + hạn dùng. Gói đã có đổi sản phẩm → `VaccinePackChangeLockedError`. */
  onPaymentReverted(tx: unknown, tenantId: string, packId: string, actorId: string): Promise<void>;
  /**
   * Hoàn tiền cả gói: gói "Đã thanh toán" → "Đã hoàn tiền"; lần đổi sản phẩm đã thu thêm → "Đã hoàn", lần đổi còn chờ thu → huỷ (Thu ngân đã hoàn/huỷ các
   * phiếu thu thêm của gói trong cùng thao tác, #341 mục 5c).
   */
  onRefunded(tx: unknown, tenantId: string, packId: string, actorId: string, reason: string): Promise<void>;
  /** Thu đủ phiếu "thu thêm đổi sản phẩm" (#341 mục 5c): các mũi của phiếu áp sản phẩm mới. Lần đổi/gói không ở đúng trạng thái → `VaccinePackStateError`. */
  onChangesPaid(tx: unknown, tenantId: string, changeIds: readonly string[], paidAt: Date, actorId: string): Promise<void>;
  /** "Đánh dấu chưa thu" phiếu thu thêm: các mũi về sản phẩm cũ, lần đổi về "Chờ thu thêm". Mũi đã đổi tiếp → `VaccinePackChangeLockedError`. */
  onChangesPaymentReverted(tx: unknown, tenantId: string, changeIds: readonly string[], actorId: string): Promise<void>;
}

export const VACCINE_PACK_BILLING_PORT = Symbol('VACCINE_PACK_BILLING_PORT');
