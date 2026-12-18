import { z } from 'zod';
import { invoiceStatusSchema } from './billing';
import { MAX_VACCINE_DOSES } from './vaccine';
import { MAX_VACCINE_PACK_ITEMS, vaccinePackProductSchema } from './vaccine-pack';
import { vaccinePackItemInputSchema, vaccinePackStatusSchema } from './vaccine-pack-sale';

/**
 * Chỉ định tiêm ở màn khám (docs/DECISIONS.md #341 lát 4a, mockup A/J/F/K). Một lượt khám có thể nhiều phiếu, tối đa MỘT phiếu nháp: "Lưu nháp" thay toàn bộ dòng của
 * phiếu nháp; "In & ký phiếu chỉ định tiêm" ký phiếu (lượt khám vẫn đang khám), chốt đơn giá tiêm lẻ và ghi tiền vào Thu ngân ngay. Phiếu đã ký bất biến: chỉ "Huỷ
 * chỉ định" từng dòng có lý do (chưa thu tiền); thêm mũi = phiếu bổ sung mới. Hoàn tất khám bị chặn khi còn phiếu nháp có mũi.
 *
 * Mỗi dòng mang nhãn "Trong gói" (`PACK`, trỏ mũi của gói đã mua, 0 đ) hoặc "Tiêm lẻ" (`SINGLE`, có đơn giá). Mũi lẻ trùng vắc-xin với mũi còn lại của gói đã thu thì
 * mặc định gắn vào gói; giữ tiêm lẻ phải ghi lý do (`singleReason`).
 */
export const VACCINATION_ORDER_REASON_MAX = 500;
export const VACCINATION_ORDER_NOTE_MAX = 500;
export const MAX_VACCINATION_ORDER_ITEMS = 30;

export const vaccinationOrderItemKindSchema = z.enum(['PACK', 'SINGLE']);
export type VaccinationOrderItemKind = z.infer<typeof vaccinationOrderItemKindSchema>;

export const vaccinationOrderStatusSchema = z.enum(['DRAFT', 'SIGNED']);
export type VaccinationOrderStatus = z.infer<typeof vaccinationOrderStatusSchema>;

/** ORDERED → ADMINISTERED (đã tiêm, lát 4b) | NOT_GIVEN (không tiêm được) | CANCELLED (bác sĩ huỷ chỉ định). */
export const vaccinationOrderItemStatusSchema = z.enum(['ORDERED', 'CANCELLED', 'ADMINISTERED', 'NOT_GIVEN']);
export type VaccinationOrderItemStatus = z.infer<typeof vaccinationOrderItemStatusSchema>;

/** "Không tiêm được" — lý do (chủ dự án chốt 17/12/2026). `OTHER` bắt buộc ghi chú. Nhãn ở apps/web (`vaccination-labels.ts`). */
export const vaccinationNotGivenReasonSchema = z.enum(['FEVER', 'REFUSED', 'POSTPONED', 'OTHER']);
export type VaccinationNotGivenReason = z.infer<typeof vaccinationNotGivenReasonSchema>;

/** Cột "Theo lịch": mũi gói đến hạn hôm nay / đã quá ngày dự kiến / tiêm sớm hơn ngày dự kiến; mũi lẻ = tư vấn thêm. */
export const vaccinationScheduleTagSchema = z.enum(['DUE', 'OVERDUE', 'EARLY', 'EXTRA']);
export type VaccinationScheduleTag = z.infer<typeof vaccinationScheduleTagSchema>;
export const VACCINATION_SCHEDULE_TAG_LABELS: Record<VaccinationScheduleTag, string> = {
  DUE: 'Đến hạn',
  OVERDUE: 'Quá hạn',
  EARLY: 'Tiêm sớm',
  EXTRA: 'Tư vấn thêm',
};

export const vaccinationOrderItemInputSchema = z
  .object({
    /** Id dòng ĐÃ LƯU muốn giữ; bỏ trống = dòng mới. */
    id: z.string().uuid().optional(),
    kind: vaccinationOrderItemKindSchema,
    /** Mũi của gói đã mua — bắt buộc với `PACK`. */
    packItemId: z.string().uuid().optional(),
    /** Vắc-xin + sản phẩm + mũi thứ mấy — bắt buộc với `SINGLE` (dòng `PACK` lấy theo mũi của gói). */
    vaccineId: z.string().uuid().optional(),
    drugId: z.string().uuid().optional(),
    doseNo: z.number().int().min(1).max(MAX_VACCINE_DOSES).optional(),
    /** Lý do giữ tiêm lẻ khi bệnh nhân còn mũi cùng vắc-xin trong gói đã thu. */
    singleReason: z.string().trim().min(1).max(VACCINATION_ORDER_REASON_MAX).optional(),
    /** "Ghi chú cho điều dưỡng" (vd tiêm đùi trái). */
    note: z.string().trim().max(VACCINATION_ORDER_NOTE_MAX).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.kind === 'PACK') {
      if (v.packItemId === undefined) ctx.addIssue({ code: 'custom', path: ['packItemId'], message: 'Chọn mũi trong gói.' });
      if (v.singleReason !== undefined) ctx.addIssue({ code: 'custom', path: ['singleReason'], message: 'Mũi trong gói không cần lý do tiêm lẻ.' });
    } else {
      if (v.packItemId !== undefined) ctx.addIssue({ code: 'custom', path: ['packItemId'], message: 'Mũi tiêm lẻ không thuộc gói.' });
      if (v.vaccineId === undefined || v.drugId === undefined || v.doseNo === undefined) {
        ctx.addIssue({ code: 'custom', path: ['drugId'], message: 'Chọn vắc-xin, sản phẩm và mũi thứ mấy.' });
      }
    }
  });
export type VaccinationOrderItemInput = z.infer<typeof vaccinationOrderItemInputSchema>;

/** Mũi gói đến hạn bác sĩ bỏ tick (mockup J) — mũi giữ ngày dự kiến, lý do ghi nhật ký. */
export const vaccinationSkippedDoseSchema = z.object({
  packItemId: z.string().uuid(),
  reason: z.string().trim().min(1, 'Nhập lý do không tiêm hôm nay.').max(VACCINATION_ORDER_REASON_MAX),
});
export type VaccinationSkippedDose = z.infer<typeof vaccinationSkippedDoseSchema>;

export const saveVaccinationOrderRequestSchema = z
  .object({
    /** Phiên bản phiếu NHÁP đang sửa; `null` khi chưa có phiếu nháp (lần lưu đầu / phiếu bổ sung). */
    version: z.number().int().min(1).nullable(),
    items: z.array(vaccinationOrderItemInputSchema).max(MAX_VACCINATION_ORDER_ITEMS),
    skipped: z.array(vaccinationSkippedDoseSchema).max(MAX_VACCINATION_ORDER_ITEMS).default([]),
  })
  .superRefine((v, ctx) => {
    const packItems = new Set<string>();
    v.items.forEach((item, i) => {
      if (item.packItemId === undefined) return;
      if (packItems.has(item.packItemId)) ctx.addIssue({ code: 'custom', path: ['items', i, 'packItemId'], message: 'Mũi này đã có trong chỉ định.' });
      packItems.add(item.packItemId);
    });
  });
export type SaveVaccinationOrderRequest = z.infer<typeof saveVaccinationOrderRequestSchema>;

/** Ký phiếu nháp hiện tại (đã lưu). */
export const signVaccinationOrderRequestSchema = z.object({ version: z.number().int().min(1) });
export type SignVaccinationOrderRequest = z.infer<typeof signVaccinationOrderRequestSchema>;

export const cancelVaccinationOrderItemRequestSchema = z.object({
  version: z.number().int().min(1),
  reason: z.string().trim().min(1, 'Nhập lý do huỷ chỉ định.').max(VACCINATION_ORDER_REASON_MAX),
});
export type CancelVaccinationOrderItemRequest = z.infer<typeof cancelVaccinationOrderItemRequestSchema>;

/** Gói của dòng / của mũi gợi ý — đủ để hiện "Gói … · mũi k/n" và "chờ thanh toán". */
export const vaccinationPackRefSchema = z.object({
  packId: z.string().uuid(),
  packNo: z.string(),
  name: z.string(),
  status: vaccinePackStatusSchema,
  /** Thứ tự mũi trong gói (1-based) và tổng số mũi của gói — "mũi 2/5". */
  position: z.number().int(),
  itemCount: z.number().int(),
});
export type VaccinationPackRef = z.infer<typeof vaccinationPackRefSchema>;

export const vaccinationOrderItemSchema = z.object({
  id: z.string().uuid(),
  kind: vaccinationOrderItemKindSchema,
  status: vaccinationOrderItemStatusSchema,
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  /** Tổng số mũi trong lịch của vắc-xin — "2/3". */
  doseCount: z.number().int(),
  product: vaccinePackProductSchema,
  pack: vaccinationPackRefSchema.nullable(),
  packItemId: z.string().uuid().nullable(),
  /** Ngày dự kiến của mũi gói (`YYYY-MM-DD`). */
  plannedDate: z.string().nullable(),
  scheduleTag: vaccinationScheduleTagSchema,
  /** Tiêm lẻ: đơn giá đã chốt (đã ký) hoặc giá hôm nay (nháp); `null` = sản phẩm chưa có giá. Trong gói: 0. */
  unitPrice: z.number().int().nullable(),
  singleReason: z.string().nullable(),
  note: z.string().nullable(),
  /** Trạng thái hoá đơn của dòng tiêm lẻ đã ký; `null` = chưa có dòng tiền (nháp / trong gói). */
  invoiceStatus: invoiceStatusSchema.nullable(),
  invoiceNo: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  /** Đã tiêm (lát 4b): giờ tiêm ghi ở sổ tiêm. */
  administeredAt: z.string().nullable(),
  /** Không tiêm được (lát 4b). */
  notGivenReason: vaccinationNotGivenReasonSchema.nullable(),
  notGivenNote: z.string().nullable(),
});
export type VaccinationOrderItem = z.infer<typeof vaccinationOrderItemSchema>;

export const vaccinationOrderSchema = z.object({
  id: z.string().uuid(),
  orderNo: z.string(),
  status: vaccinationOrderStatusSchema,
  signedAt: z.string().nullable(),
  signedByName: z.string().nullable(),
  items: z.array(vaccinationOrderItemSchema),
  version: z.number().int(),
});
export type VaccinationOrder = z.infer<typeof vaccinationOrderSchema>;

/** Mũi gói có thể chỉ định (chưa nằm trong chỉ định còn hiệu lực nào). `eligibleFrom` = ngày sớm nhất được tiêm (tuổi tối thiểu, khoảng cách mũi trước). */
export const vaccinationPackDoseOptionSchema = z.object({
  packItemId: z.string().uuid(),
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  product: vaccinePackProductSchema.nullable(),
  pack: vaccinationPackRefSchema,
  plannedDate: z.string().nullable(),
  scheduleTag: vaccinationScheduleTagSchema,
  /** Hôm nay tiêm được chưa; `false` thì `eligibleFrom` là ngày sớm nhất. */
  eligibleToday: z.boolean(),
  eligibleFrom: z.string().nullable(),
});
export type VaccinationPackDoseOption = z.infer<typeof vaccinationPackDoseOptionSchema>;

/** Vắc-xin chọn được cho mũi tiêm lẻ: sản phẩm đang dùng kèm giá hôm nay, mũi kế tiếp gợi ý (= số mũi đã có trong sổ + 1). */
export const vaccinationCatalogVaccineSchema = z.object({
  vaccineId: z.string().uuid(),
  name: z.string(),
  disease: z.string().nullable(),
  doseCount: z.number().int(),
  suggestedDoseNo: z.number().int(),
  products: z.array(vaccinePackProductSchema),
});
export type VaccinationCatalogVaccine = z.infer<typeof vaccinationCatalogVaccineSchema>;

export const getVaccinationOrderResponseSchema = z.object({
  /** Các phiếu của lượt khám theo thứ tự tạo; phiếu nháp (nếu có) luôn ở cuối. */
  orders: z.array(vaccinationOrderSchema),
  /** Mũi gói còn lại của bệnh nhân ở chi nhánh này (gói chờ thu hoặc đã thu, còn hạn), kể cả mũi đến hạn hôm nay (mockup J). */
  packDoses: z.array(vaccinationPackDoseOptionSchema),
  catalog: z.array(vaccinationCatalogVaccineSchema),
});
export type GetVaccinationOrderResponse = z.infer<typeof getVaccinationOrderResponseSchema>;

/**
 * "Tạo gói nhanh tại đây" (mockup K): chốt gói cho bệnh nhân của lượt khám (→ "Chờ thanh toán", hoá đơn ở Thu ngân) và thêm các mũi hôm nay vào chỉ định — một
 * transaction. Gửi kèm danh sách chỉ định đang soạn (`order`) để không mất dòng chưa lưu; máy chủ nối mũi gói mới vào sau rồi lưu nháp.
 */
export const vaccinationQuickPackRequestSchema = z
  .object({
    templateId: z.string().uuid(),
    extraDiscountPercent: z.number().int().min(0).max(100),
    items: z.array(vaccinePackItemInputSchema).min(1, 'Gói cần ít nhất một mũi.').max(MAX_VACCINE_PACK_ITEMS),
    /** Chỉ số (trong `items`) các mũi tiêm hôm nay. */
    todayIndexes: z.array(z.number().int().min(0)).max(MAX_VACCINE_PACK_ITEMS),
    order: saveVaccinationOrderRequestSchema,
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.items.forEach((item, i) => {
      const key = `${item.vaccineId}#${item.doseNo}`;
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['items', i, 'doseNo'], message: `Mũi ${item.doseNo} của vắc-xin này đã có trong gói.` });
      seen.add(key);
    });
    v.todayIndexes.forEach((index, i) => {
      if (index >= v.items.length) ctx.addIssue({ code: 'custom', path: ['todayIndexes', i], message: 'Mũi hôm nay không có trong gói.' });
    });
  });
export type VaccinationQuickPackRequest = z.infer<typeof vaccinationQuickPackRequestSchema>;
