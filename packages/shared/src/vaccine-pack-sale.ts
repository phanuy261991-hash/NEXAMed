import { z } from 'zod';
import { patientGenderSchema } from './patient';
import { MAX_VACCINE_DOSES } from './vaccine';
import { MAX_VACCINE_PACK_ITEMS, vaccinePackPricingModeSchema, vaccinePackProductSchema } from './vaccine-pack';

/**
 * BÁN gói tiêm (docs/DECISIONS.md #341 lát 3b mục 5a, mockup H/H2/H3/L) — tư vấn trên gói mẫu cho một người mua (đã có hồ sơ hoặc khách mới),
 * lưu nháp, in danh sách đã chốt, "Chốt gói & chuyển Thu ngân". Gói bán THEO CHI NHÁNH bán; quyền `vaccine_pack.sell`.
 */
export const VACCINE_PACK_CANCEL_REASON_MAX = 500;
/** Số ngày gói nháp / chờ thanh toán tự huỷ khi chưa thu (mặc định; mục 6 đưa vào khối "Tiêm chủng" của Cấu hình phòng khám). */
export const VACCINE_PACK_AUTO_CANCEL_DAYS_DEFAULT = 7;

export const vaccinePackStatusSchema = z.enum(['DRAFT', 'PENDING_PAYMENT', 'PAID', 'CANCELLED', 'REFUNDED']);
export type VaccinePackStatus = z.infer<typeof vaccinePackStatusSchema>;
export const VACCINE_PACK_STATUS_LABELS: Record<VaccinePackStatus, string> = {
  DRAFT: 'Nháp',
  PENDING_PAYMENT: 'Chờ thu',
  PAID: 'Đã thanh toán',
  CANCELLED: 'Đã huỷ',
  REFUNDED: 'Đã hoàn tiền',
};

/** Khách mới: 5 ô tối thiểu; hồ sơ bệnh nhân chỉ tạo lúc "Chốt gói". */
export const vaccinePackNewBuyerSchema = z.object({
  fullName: z.string().trim().min(1, 'Nhập họ tên.').max(200),
  dob: z.string().date('Ngày sinh không hợp lệ.'),
  gender: patientGenderSchema,
  guardianName: z.string().trim().min(1, 'Nhập người giám hộ.').max(200),
  phone: z.string().trim().min(8, 'Số điện thoại từ 8 đến 15 số.').max(15, 'Số điện thoại từ 8 đến 15 số.'),
});
export type VaccinePackNewBuyer = z.infer<typeof vaccinePackNewBuyerSchema>;

export const vaccinePackBuyerSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('PATIENT'), patientId: z.string().uuid() }),
  vaccinePackNewBuyerSchema.extend({ kind: z.literal('NEW') }),
]);
export type VaccinePackBuyer = z.infer<typeof vaccinePackBuyerSchema>;

export const vaccinePackItemInputSchema = z.object({
  vaccineId: z.string().uuid(),
  doseNo: z.number().int().min(1).max(MAX_VACCINE_DOSES),
  /** `null` = chưa chọn sản phẩm (chỉ lưu nháp được; chốt gói bắt buộc chọn). */
  drugId: z.string().uuid().nullable(),
  /** Ngày người bán chỉnh tay; `null` = tự tính từ ngày sinh + lịch mũi. */
  manualPlannedDate: z.string().date().nullable(),
});
export type VaccinePackItemInput = z.infer<typeof vaccinePackItemInputSchema>;

const saveFieldsSchema = z.object({
  templateId: z.string().uuid(),
  buyer: vaccinePackBuyerSchema,
  /** % người bán hạ thêm (0..mức tối đa của gói mẫu — máy chủ kiểm). */
  extraDiscountPercent: z.number().int().min(0).max(100),
  items: z.array(vaccinePackItemInputSchema).min(1, 'Gói cần ít nhất một mũi.').max(MAX_VACCINE_PACK_ITEMS),
  /** `false` = Lưu nháp; `true` = Chốt gói & chuyển Thu ngân (tạo hồ sơ nếu khách mới, tạo hoá đơn chờ thu). */
  confirm: z.boolean(),
});

function refineItems(value: { items: VaccinePackItemInput[] }, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  value.items.forEach((item, i) => {
    const key = `${item.vaccineId}#${item.doseNo}`;
    if (seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i, 'doseNo'], message: `Mũi ${item.doseNo} của vắc-xin này đã có trong gói.` });
    seen.add(key);
  });
}

export const createVaccinePackRequestSchema = saveFieldsSchema.superRefine(refineItems);
export type CreateVaccinePackRequest = z.infer<typeof createVaccinePackRequestSchema>;

export const updateVaccinePackRequestSchema = saveFieldsSchema.extend({ version: z.number().int().min(1) }).superRefine(refineItems);
export type UpdateVaccinePackRequest = z.infer<typeof updateVaccinePackRequestSchema>;

export const cancelVaccinePackRequestSchema = z.object({
  version: z.number().int().min(1),
  reason: z.string().trim().min(1, 'Nhập lý do huỷ.').max(VACCINE_PACK_CANCEL_REASON_MAX),
});
export type CancelVaccinePackRequest = z.infer<typeof cancelVaccinePackRequestSchema>;

export const vaccinePackSaleItemSchema = z.object({
  id: z.string().uuid(),
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  /** Tổng số mũi trong lịch của vắc-xin — để hiện "2/3". */
  doseCount: z.number().int(),
  drugId: z.string().uuid().nullable(),
  product: vaccinePackProductSchema.nullable(),
  /** Đơn giá chụp lại lúc lưu (đồng); `null` = chưa chọn sản phẩm / chưa có giá. */
  unitPrice: z.number().int().nullable(),
  fromTemplate: z.boolean(),
  /** Khác gói mẫu ở dòng này (thêm ngoài mẫu, hoặc đổi sản phẩm đã cố định ở mẫu) — tô vàng. */
  differsFromTemplate: z.boolean(),
  plannedDate: z.string().nullable(),
  plannedDateIsManual: z.boolean(),
});
export type VaccinePackSaleItem = z.infer<typeof vaccinePackSaleItemSchema>;

export const vaccinePackBuyerInfoSchema = z.object({
  /** `null` = khách mới còn ở nháp (chưa có hồ sơ). */
  patientId: z.string().uuid().nullable(),
  patientCode: z.string().nullable(),
  fullName: z.string(),
  dob: z.string(),
  gender: patientGenderSchema,
  phone: z.string().nullable(),
  guardianName: z.string().nullable(),
  /** Cân nặng đo gần nhất (gram), `null` = chưa đo lần nào. */
  latestWeightGram: z.number().int().nullable(),
});
export type VaccinePackBuyerInfo = z.infer<typeof vaccinePackBuyerInfoSchema>;

export const vaccinePackDetailSchema = z.object({
  id: z.string().uuid(),
  packNo: z.string(),
  status: vaccinePackStatusSchema,
  branchName: z.string(),
  buyer: vaccinePackBuyerInfoSchema,
  templateId: z.string().uuid(),
  name: z.string(),
  isCustomized: z.boolean(),
  pricingMode: vaccinePackPricingModeSchema,
  discountPercent: z.number().int(),
  maxExtraDiscountPercent: z.number().int(),
  extraDiscountPercent: z.number().int(),
  subtotalAmount: z.number().int(),
  basePriceAmount: z.number().int(),
  extraDiscountAmount: z.number().int(),
  totalAmount: z.number().int(),
  validityMonths: z.number().int(),
  sellerName: z.string(),
  savedAt: z.string(),
  confirmedAt: z.string().nullable(),
  paidAt: z.string().nullable(),
  expiresOn: z.string().nullable(),
  /** Ngày tự huỷ nếu chưa thu (nháp / chờ thu); `null` với trạng thái khác. */
  autoCancelOn: z.string().nullable(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  invoiceId: z.string().uuid().nullable(),
  invoiceNo: z.string().nullable(),
  items: z.array(vaccinePackSaleItemSchema),
  version: z.number().int(),
});
export type VaccinePackDetail = z.infer<typeof vaccinePackDetailSchema>;

export const vaccinePackListTabSchema = z.enum(['pending', 'sold_today']);
export type VaccinePackListTab = z.infer<typeof vaccinePackListTabSchema>;

export const listVaccinePacksQuerySchema = z.object({
  tab: vaccinePackListTabSchema,
  q: z.string().trim().max(100).optional(),
});
export type ListVaccinePacksQuery = z.infer<typeof listVaccinePacksQuerySchema>;

export const vaccinePackListItemSchema = z.object({
  id: z.string().uuid(),
  packNo: z.string(),
  status: vaccinePackStatusSchema,
  buyer: vaccinePackBuyerInfoSchema.omit({ latestWeightGram: true }),
  name: z.string(),
  isCustomized: z.boolean(),
  itemCount: z.number().int(),
  totalAmount: z.number().int(),
  sellerName: z.string(),
  savedAt: z.string(),
  confirmedAt: z.string().nullable(),
  paidAt: z.string().nullable(),
  expiresOn: z.string().nullable(),
  autoCancelOn: z.string().nullable(),
  invoiceId: z.string().uuid().nullable(),
  invoiceNo: z.string().nullable(),
  version: z.number().int(),
});
export type VaccinePackListItem = z.infer<typeof vaccinePackListItemSchema>;

export const listVaccinePacksResponseSchema = z.object({
  items: z.array(vaccinePackListItemSchema),
  /** Số dòng của MỖI tab (hiện trên nhãn tab), tính không theo ô tìm. */
  counts: z.object({ pending: z.number().int(), soldToday: z.number().int() }),
});
export type ListVaccinePacksResponse = z.infer<typeof listVaccinePacksResponseSchema>;

/**
 * Mũi của gói KHÁC còn hiệu lực (chờ thu hoặc đã thu, chưa hết hạn) của cùng người mua — để cảnh báo vàng "Đã có trong gói …" — kèm cân nặng đo gần nhất cho dòng gợi ý
 * "tuổi · giới · kg" ngay khi chọn bệnh nhân.
 */
export const vaccinePackOtherDosesQuerySchema = z.object({
  patientId: z.string().uuid(),
  /** Gói đang sửa — loại ra khỏi kết quả. */
  excludePackId: z.string().uuid().optional(),
});
export type VaccinePackOtherDosesQuery = z.infer<typeof vaccinePackOtherDosesQuerySchema>;

export const vaccinePackOtherDosesResponseSchema = z.object({
  items: z.array(z.object({ packId: z.string().uuid(), packNo: z.string(), name: z.string(), vaccineId: z.string().uuid(), doseCount: z.number().int() })),
  /** Gram; `null` = chưa đo lần nào. */
  latestWeightGram: z.number().int().nullable(),
});
export type VaccinePackOtherDosesResponse = z.infer<typeof vaccinePackOtherDosesResponseSchema>;
