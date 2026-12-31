import { z } from 'zod';
import { patientAddressSchema, patientGenderSchema } from './patient';

/**
 * Gói thai sản trả trước (gói Sản phụ khoa S8, docs/DECISIONS.md #369). Gói MẪU chung cả công ty; gói ĐÃ BÁN thuộc chi nhánh bán, gắn đúng một hồ sơ thai kỳ, lượt dùng được ở mọi
 * chi nhánh. Chỉ gồm dịch vụ khám và cận lâm sàng có số lượt; thuốc, vắc-xin bán riêng. Khoảng tuần thai chỉ để nhắc, làm sớm hay muộn vẫn trừ lượt.
 */
export const MATERNITY_PACK_LIMITS = { nameMax: 200, items: 60, quantity: 50, weekMax: 42, fixedPrice: 10_000_000_000, reasonMax: 500 } as const;

export const maternityPackPricingModeSchema = z.enum(['SUM_MINUS_DISCOUNT', 'FIXED']);
export type MaternityPackPricingMode = z.infer<typeof maternityPackPricingModeSchema>;

export const maternityPackItemKindSchema = z.enum(['EXAM_TYPE', 'TECHNICAL_SERVICE']);
export type MaternityPackItemKind = z.infer<typeof maternityPackItemKindSchema>;

/** `ref` = mã loại khám hoặc id dịch vụ kỹ thuật. */
const serviceRefSchema = z.object({ kind: maternityPackItemKindSchema, ref: z.string().min(1).max(100) });
export type MaternityServiceRef = z.infer<typeof serviceRefSchema>;

const windowShape = {
  /** Tuần thai trọn, gồm cả hai đầu; `null` cả hai khi là dòng sau sinh. */
  fromWeek: z.number().int().min(0).max(MATERNITY_PACK_LIMITS.weekMax).nullable(),
  toWeek: z.number().int().min(0).max(MATERNITY_PACK_LIMITS.weekMax).nullable(),
  /** Trong 6 tuần sau sinh. */
  postpartum: z.boolean(),
};
const percentSchema = z.number().int().min(0).max(100);
const reasonSchema = (message: string) => z.string().trim().min(1, message).max(MATERNITY_PACK_LIMITS.reasonMax);

export const maternityPackItemInputSchema = serviceRefSchema.extend({ ...windowShape, quantity: z.number().int().min(1).max(MATERNITY_PACK_LIMITS.quantity) });
export type MaternityPackItemInput = z.infer<typeof maternityPackItemInputSchema>;

type WindowedInput = Pick<MaternityPackItemInput, 'fromWeek' | 'toWeek' | 'postpartum'>;

/** Kiểm từng dòng: khoảng tuần đủ và đúng chiều; một dịch vụ không lặp lại cùng một khoảng tuần. */
function refineItems(items: readonly (WindowedInput & { kind: string; ref: string | null })[], ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  items.forEach((item, i) => {
    if (item.postpartum ? item.fromWeek !== null || item.toWeek !== null : item.fromWeek === null || item.toWeek === null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i, 'fromWeek'], message: 'Nhập từ tuần và đến tuần.' });
    } else if (!item.postpartum && item.toWeek! < item.fromWeek!) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i, 'toWeek'], message: 'Đến tuần không được nhỏ hơn từ tuần.' });
    }
    if (item.ref === null) return;
    const key = `${item.kind}:${item.ref}#${item.postpartum ? 'P' : item.fromWeek}`;
    if (seen.has(key)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['items', i, 'ref'], message: 'Dịch vụ này đã có trong gói ở cùng khoảng tuần.' });
    seen.add(key);
  });
}

// ---------- Gói mẫu ----------

/** Dòng của gói kèm phần mềm có thể chưa chọn dịch vụ (`ref = null`, chỉ có tên gợi ý); chưa bật bán được. */
export const maternityPackTemplateItemInputSchema = maternityPackItemInputSchema.extend({ ref: z.string().min(1).max(100).nullable(), label: z.string().trim().min(1).max(300) });
export type MaternityPackTemplateItemInput = z.infer<typeof maternityPackTemplateItemInputSchema>;

const templateFieldsSchema = z.object({
  name: z.string().trim().min(1, 'Nhập tên gói.').max(MATERNITY_PACK_LIMITS.nameMax),
  pricingMode: maternityPackPricingModeSchema,
  discountPercent: percentSchema,
  fixedPrice: z.number().int().min(0).max(MATERNITY_PACK_LIMITS.fixedPrice).nullable(),
  maxExtraDiscountPercent: percentSchema,
  isActive: z.boolean(),
  items: z.array(maternityPackTemplateItemInputSchema).min(1, 'Gói cần ít nhất một dịch vụ.').max(MATERNITY_PACK_LIMITS.items),
});
function refineTemplate(v: z.infer<typeof templateFieldsSchema>, ctx: z.RefinementCtx): void {
  if ((v.pricingMode === 'FIXED') !== (v.fixedPrice !== null)) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['fixedPrice'], message: v.pricingMode === 'FIXED' ? 'Nhập giá gói.' : 'Chỉ nhập giá gói khi chọn cách "Giá cố định".' });
  refineItems(v.items, ctx);
}
export const createMaternityPackTemplateRequestSchema = templateFieldsSchema.superRefine(refineTemplate);
export type CreateMaternityPackTemplateRequest = z.infer<typeof createMaternityPackTemplateRequestSchema>;
export const updateMaternityPackTemplateRequestSchema = templateFieldsSchema.extend({ version: z.number().int().min(1) }).superRefine(refineTemplate);
export type UpdateMaternityPackTemplateRequest = z.infer<typeof updateMaternityPackTemplateRequestSchema>;
export const deleteMaternityPackTemplateRequestSchema = z.object({ version: z.coerce.number().int().min(1) });
export type DeleteMaternityPackTemplateRequest = z.infer<typeof deleteMaternityPackTemplateRequestSchema>;

/** Dịch vụ chọn được vào gói, kèm giá lẻ hôm nay (`null` = chưa có giá). */
export const maternityServiceSchema = serviceRefSchema.extend({ code: z.string().nullable(), name: z.string(), listPrice: z.number().int().nullable(), isActive: z.boolean() });
export type MaternityService = z.infer<typeof maternityServiceSchema>;

export const maternityPackTemplateItemSchema = z.object({ ...windowShape, kind: maternityPackItemKindSchema, ref: z.string().nullable(), label: z.string(), quantity: z.number().int(), service: maternityServiceSchema.nullable() });
export type MaternityPackTemplateItem = z.infer<typeof maternityPackTemplateItemSchema>;

export const maternityPackTemplateSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  pricingMode: maternityPackPricingModeSchema,
  discountPercent: z.number().int(),
  fixedPrice: z.number().int().nullable(),
  maxExtraDiscountPercent: z.number().int(),
  isActive: z.boolean(),
  /** Kèm phần mềm. */
  isPreset: z.boolean(),
  items: z.array(maternityPackTemplateItemSchema),
  /** Tổng số lượt. */
  useCount: z.number().int(),
  /** Giá gói hôm nay; `null` khi còn dịch vụ chưa có giá. */
  packPrice: z.number().int().nullable(),
  /** Số dịch vụ chưa chọn hoặc chưa có giá. */
  unpricedCount: z.number().int(),
  version: z.number().int(),
});
export type MaternityPackTemplate = z.infer<typeof maternityPackTemplateSchema>;

export const listMaternityPackTemplatesResponseSchema = z.object({ items: z.array(maternityPackTemplateSchema), services: z.array(maternityServiceSchema) });
export type ListMaternityPackTemplatesResponse = z.infer<typeof listMaternityPackTemplatesResponseSchema>;

// ---------- Bán gói ----------

export const maternityPackStatusSchema = z.enum(['DRAFT', 'PENDING_PAYMENT', 'PAID', 'CANCELLED', 'REFUNDED']);
export type MaternityPackStatus = z.infer<typeof maternityPackStatusSchema>;

/** Trạng thái hiện ra màn hình: gói đã thu tách theo hồ sơ thai kỳ (không lưu, suy ra lúc đọc). */
export const maternityPackStageSchema = z.enum(['DRAFT', 'PENDING_PAYMENT', 'ACTIVE', 'NEED_REFUND', 'EXPIRED', 'REFUNDED', 'CANCELLED']);
export type MaternityPackStage = z.infer<typeof maternityPackStageSchema>;
export const MATERNITY_PACK_STAGE_LABELS: Record<MaternityPackStage, string> = {
  DRAFT: 'Nháp',
  PENDING_PAYMENT: 'Chờ thu',
  ACTIVE: 'Đang dùng',
  NEED_REFUND: 'Cần hoàn tiền',
  EXPIRED: 'Hết hạn',
  REFUNDED: 'Đã hoàn',
  CANCELLED: 'Đã huỷ',
};

const saveFieldsSchema = z.object({
  patientId: z.string().uuid(),
  templateId: z.string().uuid(),
  extraDiscountPercent: percentSchema,
  items: z.array(maternityPackItemInputSchema).min(1, 'Gói cần ít nhất một dịch vụ.').max(MATERNITY_PACK_LIMITS.items),
  /** `false` = Lưu nháp; `true` = Chốt gói và chuyển Thu ngân. */
  confirm: z.boolean(),
});
export const createMaternityPackRequestSchema = saveFieldsSchema.superRefine((v, ctx) => refineItems(v.items, ctx));
export type CreateMaternityPackRequest = z.infer<typeof createMaternityPackRequestSchema>;
export const updateMaternityPackRequestSchema = saveFieldsSchema.extend({ version: z.number().int().min(1) }).superRefine((v, ctx) => refineItems(v.items, ctx));
export type UpdateMaternityPackRequest = z.infer<typeof updateMaternityPackRequestSchema>;

export const cancelMaternityPackRequestSchema = z.object({ version: z.number().int().min(1), reason: reasonSchema('Nhập lý do huỷ.') });
export type CancelMaternityPackRequest = z.infer<typeof cancelMaternityPackRequestSchema>;

export const maternityPackEpisodeSchema = z.object({
  id: z.string().uuid(),
  dueDate: z.string().nullable(),
  /** Tuổi thai hôm nay tính bằng ngày; `null` khi chưa có ngày dự sinh hoặc hồ sơ đã đóng. */
  gestationalDays: z.number().int().nullable(),
  closedOn: z.string().nullable(),
  /** Đã sinh (đủ tháng hoặc non tháng). Kết thúc vì lý do khác KHÔNG nói rõ lý do ở đây. */
  delivered: z.boolean(),
});
export type MaternityPackEpisode = z.infer<typeof maternityPackEpisodeSchema>;

export const maternityPackBuyerSchema = z.object({
  patientId: z.string().uuid(),
  patientCode: z.string(),
  fullName: z.string(),
  dob: z.string(),
  gender: patientGenderSchema,
  phone: z.string().nullable(),
  address: patientAddressSchema.nullable(),
});
export type MaternityPackBuyer = z.infer<typeof maternityPackBuyerSchema>;

export const maternityPackSaleItemSchema = serviceRefSchema.extend({
  id: z.string().uuid(),
  code: z.string().nullable(),
  name: z.string(),
  ...windowShape,
  quantity: z.number().int(),
  used: z.number().int(),
  /** Giá lẻ và giá trong gói của một lượt; `null` khi chưa có giá hoặc khi tiền bị che. */
  listPrice: z.number().int().nullable(),
  packPrice: z.number().int().nullable(),
  /** Ngày dùng gần nhất (`YYYY-MM-DD`). */
  lastUsedOn: z.string().nullable(),
});
export type MaternityPackSaleItem = z.infer<typeof maternityPackSaleItemSchema>;

/** Việc trong gói sắp tới tuần hoặc đang trong tuần. */
export const maternityPackUpcomingSchema = z.object({
  itemId: z.string().uuid(),
  name: z.string(),
  fromWeek: z.number().int().nullable(),
  toWeek: z.number().int().nullable(),
  /** Hạn làm của dòng sau sinh khi đã biết ngày sinh. */
  dueBy: z.string().nullable(),
  /** Đang trong tuần hoặc còn không quá số ngày nhắc. */
  soon: z.boolean(),
});
export type MaternityPackUpcoming = z.infer<typeof maternityPackUpcomingSchema>;

export const maternityPackDetailSchema = z.object({
  id: z.string().uuid(),
  packNo: z.string(),
  status: maternityPackStatusSchema,
  stage: maternityPackStageSchema,
  branchId: z.string().uuid(),
  branchName: z.string(),
  /** Người xem đang ở đúng chi nhánh bán: chỉ khi đó mới đổi, huỷ, hoàn được và thấy tiền. */
  atSellingBranch: z.boolean(),
  /** `true` = không trả tiền cho người xem (mọi số tiền là `null`). */
  amountHidden: z.boolean(),
  buyer: maternityPackBuyerSchema,
  episode: maternityPackEpisodeSchema.nullable(),
  templateId: z.string().uuid(),
  name: z.string(),
  isCustomized: z.boolean(),
  pricingMode: maternityPackPricingModeSchema,
  discountPercent: z.number().int(),
  extraDiscountPercent: z.number().int(),
  maxExtraDiscountPercent: z.number().int(),
  subtotalAmount: z.number().int().nullable(),
  basePriceAmount: z.number().int().nullable(),
  extraDiscountAmount: z.number().int().nullable(),
  /** Số phải trả / đã trả, gồm cả phần thu thêm khi đổi. */
  totalAmount: z.number().int().nullable(),
  usedAmount: z.number().int().nullable(),
  refundAmount: z.number().int().nullable(),
  refundedOn: z.string().nullable(),
  sellerName: z.string(),
  savedAt: z.string(),
  confirmedAt: z.string().nullable(),
  paidOn: z.string().nullable(),
  /** Ngày cuối dùng được: đã sinh thì là ngày thật, chưa sinh thì dự kiến theo ngày dự sinh. */
  usableUntil: z.string().nullable(),
  autoCancelOn: z.string().nullable(),
  cancelReason: z.string().nullable(),
  invoiceId: z.string().uuid().nullable(),
  invoiceNo: z.string().nullable(),
  items: z.array(maternityPackSaleItemSchema),
  useCount: z.number().int(),
  usedCount: z.number().int(),
  upcoming: maternityPackUpcomingSchema.nullable(),
  /** Lần đổi đang chờ thu thêm. */
  pendingChange: z
    .object({ id: z.string().uuid(), kind: z.enum(['ITEM', 'PACK']), summary: z.string(), chargeAmount: z.number().int().nullable(), invoiceId: z.string().uuid().nullable(), invoiceNo: z.string().nullable(), autoCancelOn: z.string() })
    .nullable(),
  version: z.number().int(),
});
export type MaternityPackDetail = z.infer<typeof maternityPackDetailSchema>;

/** Dữ liệu để bán cho một người bệnh: thai kỳ đang mở và gói còn hiệu lực (nếu có). */
export const maternityPackContextSchema = z.object({
  buyer: maternityPackBuyerSchema,
  episode: maternityPackEpisodeSchema.nullable(),
  currentPack: z.object({ id: z.string().uuid(), name: z.string(), stage: maternityPackStageSchema, remaining: z.number().int(), atSellingBranch: z.boolean() }).nullable(),
});
export type MaternityPackContext = z.infer<typeof maternityPackContextSchema>;

/** Mở hồ sơ thai kỳ ngay ở màn bán gói: chỉ cần ngày đầu kỳ kinh cuối, bác sĩ xác nhận lại sau. */
export const openMaternityEpisodeRequestSchema = z.object({ lastPeriodOn: z.string().date('Ngày không hợp lệ.') });
export type OpenMaternityEpisodeRequest = z.infer<typeof openMaternityEpisodeRequestSchema>;

export const maternityPackTabSchema = z.enum(['PENDING', 'ACTIVE', 'ENDED']);
export type MaternityPackTab = z.infer<typeof maternityPackTabSchema>;
export const maternityPackEndedFilterSchema = z.enum(['NEED_REFUND', 'EXPIRED', 'REFUNDED', 'ALL']);
export type MaternityPackEndedFilter = z.infer<typeof maternityPackEndedFilterSchema>;
export const listMaternityPacksQuerySchema = z.object({ tab: maternityPackTabSchema, ended: maternityPackEndedFilterSchema.default('ALL'), q: z.string().trim().max(100).optional() });
export type ListMaternityPacksQuery = z.infer<typeof listMaternityPacksQuerySchema>;

export const maternityPackListItemSchema = maternityPackDetailSchema
  .pick({ id: true, packNo: true, status: true, stage: true, buyer: true, episode: true, name: true, isCustomized: true, totalAmount: true, refundAmount: true, refundedOn: true, sellerName: true, savedAt: true, confirmedAt: true, usableUntil: true, autoCancelOn: true, invoiceId: true, useCount: true, usedCount: true, upcoming: true, version: true })
  .strict();
export type MaternityPackListItem = z.infer<typeof maternityPackListItemSchema>;
export const listMaternityPacksResponseSchema = z.object({
  items: z.array(maternityPackListItemSchema),
  counts: z.object({ pending: z.number().int(), active: z.number().int(), needRefund: z.number().int() }),
  truncated: z.boolean(),
});
export type ListMaternityPacksResponse = z.infer<typeof listMaternityPacksResponseSchema>;

// ---------- Dùng lượt ----------

/** Một dòng dịch vụ của lượt khám đã được gói trả. */
export const maternityPackCoveredLineSchema = z.object({
  usageId: z.string().uuid(),
  source: z.enum(['SERVICE_ITEM', 'ORDER_ITEM']),
  sourceId: z.string().uuid(),
  packId: z.string().uuid(),
  packNo: z.string(),
  packName: z.string(),
  name: z.string(),
  quantity: z.number().int(),
  /** Giá lẻ của cả dòng. */
  listAmount: z.number().int().nullable(),
  /** Lượt thứ mấy trên tổng số lượt của dịch vụ này trong gói. */
  ordinal: z.number().int(),
  total: z.number().int(),
  fromWeek: z.number().int().nullable(),
  toWeek: z.number().int().nullable(),
  postpartum: z.boolean(),
  /** Còn trả lượt được (dịch vụ chưa làm). */
  releasable: z.boolean(),
});
export type MaternityPackCoveredLine = z.infer<typeof maternityPackCoveredLineSchema>;

/** Gói đang dùng của người bệnh, cho màn khám, Tiếp nhận và Chỉ định. Không có số tiền gói. */
export const patientMaternityPackSchema = z.object({
  pack: maternityPackDetailSchema.nullable(),
  /** Dòng của lượt khám đang mở đã tính vào gói. */
  covered: z.array(maternityPackCoveredLineSchema),
});
export type PatientMaternityPack = z.infer<typeof patientMaternityPackSchema>;
export const patientMaternityPackQuerySchema = z.object({ encounterId: z.string().uuid().optional() });

export const releaseMaternityUsageRequestSchema = z.object({ reason: reasonSchema('Nhập lý do.') });
export type ReleaseMaternityUsageRequest = z.infer<typeof releaseMaternityUsageRequestSchema>;

/** Dòng chọn thu lẻ thay vì trừ lượt; bắt buộc lý do. Dùng ở Tiếp nhận và Chỉ định. */
export const maternityPackOptOutReasonSchema = reasonSchema('Nhập lý do thu lẻ.');

// ---------- Đổi, hoàn ----------

export const maternityPackChangeRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ITEM'), itemId: z.string().uuid(), quantity: z.number().int().min(1).max(MATERNITY_PACK_LIMITS.quantity), to: serviceRefSchema, reason: reasonSchema('Nhập lý do đổi.'), version: z.number().int().min(1) }),
  z.object({ kind: z.literal('PACK'), templateId: z.string().uuid(), reason: reasonSchema('Nhập lý do đổi.'), version: z.number().int().min(1) }),
]);
export type MaternityPackChangeRequest = z.infer<typeof maternityPackChangeRequestSchema>;

export const maternityPackChangePreviewRequestSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ITEM'), itemId: z.string().uuid(), quantity: z.number().int().min(1).max(MATERNITY_PACK_LIMITS.quantity), to: serviceRefSchema }),
  z.object({ kind: z.literal('PACK'), templateId: z.string().uuid() }),
]);
export type MaternityPackChangePreviewRequest = z.infer<typeof maternityPackChangePreviewRequestSchema>;

export const maternityPackChangePreviewSchema = z.object({
  /** `null` = đổi được. */
  blockedReason: z.string().nullable(),
  /** Đổi lượt: giá trong gói của dịch vụ mới và cũ. Đổi gói: giá gói mới và số đã trả. */
  newAmount: z.number().int(),
  oldAmount: z.number().int(),
  chargeAmount: z.number().int(),
  /** Đổi gói: so sánh từng dịch vụ. */
  rows: z.array(z.object({ name: z.string(), used: z.number().int(), before: z.number().int(), after: z.number().int(), remaining: z.number().int() })),
});
export type MaternityPackChangePreview = z.infer<typeof maternityPackChangePreviewSchema>;

export const maternityPackChangeResponseSchema = z.object({ pack: maternityPackDetailSchema, /** Phiếu thu thêm ở Thu ngân; `null` = đã đổi ngay. */ invoiceId: z.string().uuid().nullable() });
export type MaternityPackChangeResponse = z.infer<typeof maternityPackChangeResponseSchema>;

export const cancelMaternityPackChangeRequestSchema = z.object({ version: z.number().int().min(1), reason: reasonSchema('Nhập lý do huỷ đổi.') });
export type CancelMaternityPackChangeRequest = z.infer<typeof cancelMaternityPackChangeRequestSchema>;

export const maternityPackRefundPreviewSchema = z.object({
  lines: z.array(z.object({ name: z.string(), used: z.number().int(), listPrice: z.number().int(), packPrice: z.number().int(), amount: z.number().int() })),
  paidAmount: z.number().int(),
  usedAmount: z.number().int(),
  refundAmount: z.number().int(),
});
export type MaternityPackRefundPreview = z.infer<typeof maternityPackRefundPreviewSchema>;

export const MATERNITY_PACK_REFUND_REASONS = ['Kết thúc thai kỳ', 'Chuyển nơi khác', 'Người bệnh không còn nhu cầu', 'Gói hết hạn', 'Lý do khác'] as const;
export const refundMaternityPackRequestSchema = z
  .object({
    version: z.number().int().min(1),
    /** Số hoàn người dùng đang thấy; lệch với số máy chủ tính thì từ chối để xem lại. */
    expectedAmount: z.number().int().min(0),
    method: z.string().min(1, 'Chọn cách trả tiền.'),
    reason: z.enum(MATERNITY_PACK_REFUND_REASONS, { error: 'Chọn lý do.' }),
    note: z.string().trim().max(MATERNITY_PACK_LIMITS.reasonMax).optional(),
  })
  .refine((v) => v.reason !== 'Lý do khác' || !!v.note, { path: ['note'], message: 'Ghi rõ lý do.' });
export type RefundMaternityPackRequest = z.infer<typeof refundMaternityPackRequestSchema>;
