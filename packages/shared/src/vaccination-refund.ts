import { z } from 'zod';
import { invoiceStatusSchema } from './billing';
import { vaccinationNotGivenReasonSchema, vaccinationOrderItemStatusSchema } from './vaccination-order';

/**
 * Hoàn tiền mũi tiêm lẻ ở Thu ngân (docs/DECISIONS.md #341 lát 4d, mockup E). Mũi tiêm lẻ đã thu mà điều dưỡng ghi "Không tiêm được" thì dòng tiền chờ hoàn;
 * Thu ngân mở hộp "Hoàn tiền tiêm chủng" ở chi tiết hoá đơn, chọn dòng + nơi hoàn về. MỌI số tiền do máy chủ tính (web không import `@nexamed/core`).
 *
 * Dùng chung quyền `invoice.cancel_service` với "Khách không làm dịch vụ" (chủ dự án chốt 19/12/2026). Mũi trong gói không đi đường này (hoàn cả gói ở hoá đơn "Gói tiêm").
 */

/** Mã đặc biệt của ô "Hoàn về": máy chủ tự chia theo các phương thức đã thu (ví trước, rồi tiền mặt/chuyển khoản). Bản sao `REFUND_METHOD_AUTO` ở `@nexamed/core`. */
export const VACCINATION_REFUND_METHOD_AUTO = 'AUTO';

/** Vì sao một dòng KHÔNG hoàn được — bản sao cục bộ của `VaccinationRefundBlockedReason` ở `@nexamed/core`. */
export const VACCINATION_REFUND_BLOCKED_REASONS = ['INVOICE_UNPAID', 'INVOICE_CLOSED', 'ADMINISTERED', 'NOT_RECORDED', 'CANCELLED', 'ALREADY_REFUNDED', 'NO_MONEY'] as const;
export type VaccinationRefundBlockedReason = (typeof VACCINATION_REFUND_BLOCKED_REASONS)[number];

export const VACCINATION_REFUND_BLOCKED_LABELS: Record<VaccinationRefundBlockedReason, string> = {
  INVOICE_UNPAID: 'Hoá đơn chưa thu',
  INVOICE_CLOSED: 'Hoá đơn đã đóng',
  ADMINISTERED: 'Đã tiêm, không hoàn',
  NOT_RECORDED: 'Chưa ghi "Không tiêm được"',
  CANCELLED: 'Đã huỷ chỉ định',
  ALREADY_REFUNDED: 'Đã hoàn',
  NO_MONEY: 'Không có tiền để hoàn',
};

export const vaccinationRefundPreviewLineSchema = z.object({
  orderItemId: z.string().uuid(),
  /** Tên dòng trên hoá đơn (vd "Tiêm lẻ Cúm"). */
  name: z.string(),
  /** Phần tiền thật còn hoàn được (sau chiết khấu, trừ phần đã hoàn). */
  amount: z.number().int(),
  itemStatus: vaccinationOrderItemStatusSchema,
  /** Lý do điều dưỡng ghi khi "Không tiêm được" — chỉ có khi `itemStatus==='NOT_GIVEN'`. */
  notGivenReason: vaccinationNotGivenReasonSchema.nullable(),
  refundable: z.boolean(),
  blockedReason: z.enum(VACCINATION_REFUND_BLOCKED_REASONS).nullable(),
  blockedLabel: z.string().nullable(),
});
export type VaccinationRefundPreviewLine = z.infer<typeof vaccinationRefundPreviewLineSchema>;

/** Phương thức đã thu còn hoàn được = tổng đã thu − tổng đã hoàn qua phương thức đó. Ô "Hoàn về" chỉ liệt kê phương thức đủ tiền. */
export const vaccinationRefundMethodSchema = z.object({ method: z.string(), remaining: z.number().int() });
export type VaccinationRefundMethod = z.infer<typeof vaccinationRefundMethodSchema>;

export const vaccinationRefundPreviewSchema = z.object({
  invoiceId: z.string().uuid(),
  invoiceNo: z.string(),
  invoiceStatus: invoiceStatusSchema,
  invoiceVersion: z.number().int(),
  patientName: z.string(),
  /** Ngày tiếp nhận của lượt khám (ISO) — dòng tiêu đề "Hoá đơn khám 12/12/2026". */
  encounterDate: z.string().nullable(),
  /** Tổng tiền đã thu thật của hoá đơn (đã thu − đã hoàn). */
  paidAmount: z.number().int(),
  lines: z.array(vaccinationRefundPreviewLineSchema),
  methods: z.array(vaccinationRefundMethodSchema),
});
export type VaccinationRefundPreview = z.infer<typeof vaccinationRefundPreviewSchema>;

export const vaccinationRefundRequestSchema = z.object({
  invoiceId: z.string().uuid(),
  /** Phiên bản hoá đơn lúc mở hộp thoại — lệch thì 409 (có người vừa thu/hoàn). */
  invoiceVersion: z.number().int().min(1),
  orderItemIds: z.array(z.string().uuid()).min(1).max(50),
  /** Mã phương thức thanh toán, hoặc `AUTO` (tự chia theo các phương thức đã thu). */
  method: z.string().min(1).max(30),
  /** Lý do thu ngân nhập (docs/DECISIONS.md #346) — ghi nối sau tên các mũi không tiêm. */
  reason: z.string().trim().min(1).max(300).optional(),
});
export type VaccinationRefundRequest = z.infer<typeof vaccinationRefundRequestSchema>;

export const vaccinationRefundPreviewQuerySchema = z.object({ invoiceId: z.string().uuid() });
