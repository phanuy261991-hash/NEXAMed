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
  /** "Đánh dấu chưa thu" (thu nhầm): gói "Đã thanh toán" → "Chờ thanh toán", bỏ ngày thu + hạn dùng. */
  onPaymentReverted(tx: unknown, tenantId: string, packId: string, actorId: string): Promise<void>;
  /** Hoàn tiền hoá đơn gói: gói "Đã thanh toán" → "Đã hoàn tiền". */
  onRefunded(tx: unknown, tenantId: string, packId: string, actorId: string): Promise<void>;
}

export const VACCINE_PACK_BILLING_PORT = Symbol('VACCINE_PACK_BILLING_PORT');
