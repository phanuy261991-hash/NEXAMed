import { z } from 'zod';
import { ageDays, doseAgeBoundSchema } from './drug-dose-rule';
import { MAX_VACCINE_DOSES, vaccineIntervalSchema } from './vaccine';

/**
 * Gói tiêm MẪU (docs/DECISIONS.md #341, N4 lát 3a, mockup màn G) — gói dùng chung cả công ty theo độ tuổi, người bán lấy làm điểm bắt đầu
 * để tạo gói riêng cho từng người mua. Mỗi dòng của gói = MỘT mũi (vắc-xin + số mũi trong lịch) + sản phẩm mặc định (hoặc "Chọn khi bán").
 * Giá KHÔNG lưu ở gói mẫu: đơn giá lấy từ mặt hàng kho (giá bán mặc định / bảng giá có thời hạn) lúc xem, dòng "Chọn khi bán" hiện
 * "từ <giá thấp nhất trong các sản phẩm của vắc-xin>" và giá gói khi đó là tạm tính.
 */
export const VACCINE_PACK_NAME_MAX = 200;
export const MAX_VACCINE_PACK_ITEMS = 40;
export const MAX_VACCINE_PACK_VALIDITY_MONTHS = 120;
export const MAX_VACCINE_PACK_FIXED_PRICE = 10_000_000_000;

export const vaccinePackPricingModeSchema = z.enum(['SUM_MINUS_DISCOUNT', 'FIXED']);
export type VaccinePackPricingMode = z.infer<typeof vaccinePackPricingModeSchema>;
export const VACCINE_PACK_PRICING_MODE_LABELS: Record<VaccinePackPricingMode, string> = {
  SUM_MINUS_DISCOUNT: 'Tổng các mũi trừ chiết khấu',
  FIXED: 'Giá cố định',
};

const percentSchema = z.number().int().min(0).max(100);

export const vaccinePackTemplateItemInputSchema = z.object({
  vaccineId: z.string().uuid(),
  doseNo: z.number().int().min(1).max(MAX_VACCINE_DOSES),
  /** `null` = "Chọn khi bán" (chưa cố định hãng). Phải là sản phẩm đã nối với vắc-xin này. */
  defaultDrugId: z.string().uuid().nullable(),
});
export type VaccinePackTemplateItemInput = z.infer<typeof vaccinePackTemplateItemInputSchema>;

const templateFieldsSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên gói.').max(VACCINE_PACK_NAME_MAX),
  fromAge: doseAgeBoundSchema,
  /** `null` = không giới hạn trên (vd "từ 18 tuổi"). */
  toAge: doseAgeBoundSchema.nullable(),
  pricingMode: vaccinePackPricingModeSchema,
  /** Chiết khấu mặc định (%) — chỉ dùng với cách "Tổng các mũi trừ chiết khấu". */
  discountPercent: percentSchema,
  /** Giá gói (đồng) — bắt buộc với cách "Giá cố định", phải `null` với cách còn lại. */
  fixedPrice: z.number().int().min(0).max(MAX_VACCINE_PACK_FIXED_PRICE).nullable(),
  /** Người bán được hạ thêm tối đa (%) so với giá gói. */
  maxExtraDiscountPercent: percentSchema,
  /** Hạn dùng gói (tháng) kể từ ngày thanh toán — cũng là hạn của mũi bảo lưu. */
  validityMonths: z.number().int().min(1).max(MAX_VACCINE_PACK_VALIDITY_MONTHS),
  isActive: z.boolean(),
  items: z.array(vaccinePackTemplateItemInputSchema).min(1, 'Gói cần ít nhất một mũi.').max(MAX_VACCINE_PACK_ITEMS),
});

/** Kiểm chéo các ô: tuổi "đến" không nhỏ hơn "từ"; giá cố định đi đúng cách tính; một mũi chỉ một lần trong gói. */
function refineTemplate(value: z.infer<typeof templateFieldsSchema>, ctx: z.RefinementCtx): void {
  if (value.toAge && ageDays(value.toAge) < ageDays(value.fromAge)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['toAge'], message: 'Tuổi “đến” không được nhỏ hơn tuổi “từ”.' });
  if (value.pricingMode === 'FIXED' && value.fixedPrice === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fixedPrice'], message: 'Nhập giá gói.' });
  if (value.pricingMode !== 'FIXED' && value.fixedPrice !== null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fixedPrice'], message: 'Chỉ nhập giá gói khi chọn cách “Giá cố định”.' });
  const seen = new Set<string>();
  value.items.forEach((item, i) => {
    const key = `${item.vaccineId}#${item.doseNo}`;
    if (seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i, 'doseNo'], message: `Mũi ${item.doseNo} của vắc-xin này đã có trong gói.` });
    seen.add(key);
  });
}

export const createVaccinePackTemplateRequestSchema = templateFieldsSchema.superRefine(refineTemplate);
export type CreateVaccinePackTemplateRequest = z.infer<typeof createVaccinePackTemplateRequestSchema>;

export const updateVaccinePackTemplateRequestSchema = templateFieldsSchema.extend({ version: z.number().int().min(1) }).superRefine(refineTemplate);
export type UpdateVaccinePackTemplateRequest = z.infer<typeof updateVaccinePackTemplateRequestSchema>;

export const vaccinePackProductSchema = z.object({
  drugId: z.string().uuid(),
  name: z.string(),
  manufacturerCode: z.string().nullable(),
  countryOfOrigin: z.string().nullable(),
  isActive: z.boolean(),
  /** Giá bán 1 liều hôm nay (đơn vị cơ sở, sau bảng giá có thời hạn); `null` = mặt hàng chưa có giá. */
  unitPrice: z.number().int().nullable(),
});
export type VaccinePackProduct = z.infer<typeof vaccinePackProductSchema>;

export const vaccinePackTemplateItemSchema = z.object({
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  /** Tổng số mũi trong lịch của vắc-xin (cơ bản + nhắc lại) — để hiện "1/2". */
  doseCount: z.number().int(),
  /** Mốc của mũi theo lịch; `null` = mũi này không còn trong lịch (lịch vắc-xin đã sửa). */
  minAge: doseAgeBoundSchema.nullable(),
  isBooster: z.boolean(),
  doseNote: z.string().nullable(),
  /** `null` = "Chọn khi bán". */
  defaultProduct: vaccinePackProductSchema.nullable(),
  /** Đơn giá hiện: giá sản phẩm mặc định, hoặc giá thấp nhất trong các sản phẩm của vắc-xin khi "Chọn khi bán"; `null` = chưa có giá. */
  unitPrice: z.number().int().nullable(),
  /** `true` khi đơn giá là "từ …" (dòng "Chọn khi bán"). */
  priceIsFrom: z.boolean(),
});
export type VaccinePackTemplateItem = z.infer<typeof vaccinePackTemplateItemSchema>;

export const vaccinePackTemplateSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  fromAge: doseAgeBoundSchema,
  toAge: doseAgeBoundSchema.nullable(),
  pricingMode: vaccinePackPricingModeSchema,
  discountPercent: z.number().int(),
  fixedPrice: z.number().int().nullable(),
  maxExtraDiscountPercent: z.number().int(),
  validityMonths: z.number().int(),
  isActive: z.boolean(),
  items: z.array(vaccinePackTemplateItemSchema),
  /** Tổng đơn giá các mũi có giá. */
  retailTotal: z.number().int(),
  /** Giá gói hôm nay; `null` = chưa tính được (giá cố định chưa nhập). */
  packPrice: z.number().int().nullable(),
  /** Có dòng "Chọn khi bán" hoặc dòng chưa có giá → tổng và giá gói chỉ là tạm tính. */
  isEstimate: z.boolean(),
  unpricedItemCount: z.number().int(),
  version: z.number().int(),
});
export type VaccinePackTemplate = z.infer<typeof vaccinePackTemplateSchema>;

/** Vắc-xin chọn được khi soạn gói: lịch mũi + sản phẩm kèm giá hôm nay (giao diện tính lại tổng khi đổi dòng). */
export const vaccinePackCatalogVaccineSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  isActive: z.boolean(),
  doses: z.array(
    z.object({
      doseNo: z.number().int(),
      isBooster: z.boolean(),
      minAge: doseAgeBoundSchema,
      /** Khoảng cách tối thiểu tới mũi trước; `null` = mũi đầu / không quy định (màn Bán gói tính lịch dự kiến). */
      minInterval: vaccineIntervalSchema.nullable(),
      note: z.string().nullable(),
    }),
  ),
  products: z.array(vaccinePackProductSchema),
});
export type VaccinePackCatalogVaccine = z.infer<typeof vaccinePackCatalogVaccineSchema>;

export const listVaccinePackTemplatesResponseSchema = z.object({
  items: z.array(vaccinePackTemplateSchema),
  /** Danh mục vắc-xin (kể cả đang tạm tắt, để gói cũ vẫn hiện đúng) kèm giá sản phẩm hôm nay. */
  vaccines: z.array(vaccinePackCatalogVaccineSchema),
});
export type ListVaccinePackTemplatesResponse = z.infer<typeof listVaccinePackTemplatesResponseSchema>;
