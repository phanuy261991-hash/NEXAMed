/**
 * Hoàn tiền mũi tiêm lẻ ở Thu ngân (docs/DECISIONS.md #341 lát 4d, mockup E) — hàm THUẦN quyết định dòng nào hoàn được. Không phụ thuộc Prisma/NestJS; `packages/core`
 * không import `@nexamed/shared` nên kiểu khai lại cục bộ (đúng tiền lệ `billing/service-decline.ts`).
 *
 * Luật chốt ở mockup E: tiêm lẻ chỉ hoàn dòng ở tình trạng "Không tiêm" (điều dưỡng đã ghi "Không tiêm được"). Mũi đã tiêm, đang chờ tiêm hay đã huỷ thì không hoàn.
 * Mũi trong gói KHÔNG đi đường này: tiền gói nằm ở hoá đơn "Gói tiêm" (hoàn cả gói khi chưa tiêm mũi nào; đã tiêm từ 1 mũi chỉ bảo lưu).
 */

/** Trạng thái dòng chỉ định tiêm — bản sao cục bộ của `vaccinationOrderItemStatusSchema` ở `@nexamed/shared`. */
export type VaccinationRefundItemStatus = 'ORDERED' | 'CANCELLED' | 'ADMINISTERED' | 'NOT_GIVEN';

/** Mã lý do KHÔNG hoàn được — nhãn tiếng Việt ở `VACCINATION_REFUND_BLOCKED_LABELS` (`@nexamed/shared`). */
export type VaccinationRefundBlockedReason = 'INVOICE_UNPAID' | 'INVOICE_CLOSED' | 'ADMINISTERED' | 'NOT_RECORDED' | 'CANCELLED' | 'ALREADY_REFUNDED' | 'NO_MONEY';

export interface VaccinationRefundCandidate {
  /** Trạng thái hoá đơn chứa dòng — chỉ hoá đơn ĐÃ THU mới có tiền để hoàn. */
  invoiceStatus: 'UNPAID' | 'PAID' | 'CANCELLED' | 'REFUNDED';
  itemStatus: VaccinationRefundItemStatus;
  /** Tiền THẬT của dòng sau chiết khấu (net). */
  lineNet: number;
  /** Tổng đã hoàn của dòng (cộng dồn các lần hoàn). */
  refundedAmount: number;
}

export type VaccinationRefundVerdict = { refundable: true; amount: number } | { refundable: false; reason: VaccinationRefundBlockedReason };

/**
 * Thứ tự kiểm CỐ Ý và xác định — lý do trả về luôn là lý do ĐẦU TIÊN khớp:
 *  0. hoá đơn chưa thu / đã đóng (huỷ, đã hoàn hết) — không có tiền để hoàn;
 *  1. đã tiêm — việc đã làm thì không hoàn;
 *  2. đã huỷ chỉ định;
 *  3. chưa ghi "Không tiêm được" (còn chờ tiêm) — điều dưỡng phải ghi trước, tránh hoàn tiền mũi bệnh nhân còn định tiêm;
 *  4. dòng không có tiền (0 đồng) — không có gì để hoàn;
 *  5. đã hoàn hết phần tiền của dòng.
 */
export function evaluateVaccinationRefund(candidate: VaccinationRefundCandidate): VaccinationRefundVerdict {
  if (candidate.invoiceStatus === 'UNPAID') return { refundable: false, reason: 'INVOICE_UNPAID' };
  if (candidate.invoiceStatus !== 'PAID') return { refundable: false, reason: 'INVOICE_CLOSED' };
  if (candidate.itemStatus === 'ADMINISTERED') return { refundable: false, reason: 'ADMINISTERED' };
  if (candidate.itemStatus === 'CANCELLED') return { refundable: false, reason: 'CANCELLED' };
  if (candidate.itemStatus === 'ORDERED') return { refundable: false, reason: 'NOT_RECORDED' };
  if (candidate.lineNet <= 0) return { refundable: false, reason: 'NO_MONEY' };
  const remaining = BigInt(candidate.lineNet) - BigInt(candidate.refundedAmount);
  if (remaining <= 0n) return { refundable: false, reason: 'ALREADY_REFUNDED' };
  return { refundable: true, amount: Number(remaining) };
}

/** Phương thức đã thu còn hoàn được: `remaining` = tổng đã thu − tổng đã hoàn qua phương thức đó (không âm). */
export interface RefundableMethod {
  method: string;
  remaining: number;
}

/** Mã đặc biệt của ô "Hoàn về": để máy chủ tự chia theo các phương thức đã thu (ví trước) — cùng cách "Khách không làm dịch vụ". */
export const REFUND_METHOD_AUTO = 'AUTO';

/**
 * Phương thức nào đứng một mình hoàn đủ `total`. Rỗng khi phiếu thu hỗn hợp mà không phương thức nào đủ — khi đó chỉ còn lựa chọn tự chia (`AUTO`).
 */
export function methodsCoveringRefund(methods: readonly RefundableMethod[], total: number): string[] {
  return methods.filter((m) => m.remaining >= total && m.remaining > 0).map((m) => m.method);
}
