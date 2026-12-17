import { z } from 'zod';
import { patientGenderSchema } from './patient';
import { MAX_VACCINE_DOSES } from './vaccine';
import { MAX_VACCINE_PACK_ITEMS, vaccinePackPricingModeSchema, vaccinePackProductSchema } from './vaccine-pack';

/**
 * BÁN gói tiêm (docs/DECISIONS.md #341 lát 3b mục 5a, mockup H/H2/H3/L) — tư vấn trên gói mẫu cho một người mua (đã có hồ sơ hoặc khách mới),
 * lưu nháp, in danh sách đã chốt, "Chốt gói & chuyển Thu ngân". Gói bán THEO CHI NHÁNH bán; quyền `vaccine_pack.sell`.
 */
export const VACCINE_PACK_CANCEL_REASON_MAX = 500;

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
 * "Gói tiêm đã mua" ở hồ sơ bệnh nhân (docs/DECISIONS.md #341 lát 3b mục 5b, mockup I) — quyền `vaccine_pack.read`. Gói đi theo NGƯỜI BỆNH nên trả gói của MỌI chi nhánh
 * (chờ thu, đã thu, đã hoàn; nháp và gói đã huỷ không có); tiền của chi nhánh người xem không được gán thì che (`amountHidden`: số tiền = 0, đơn giá/hoá đơn = null).
 */
export const patientVaccinePackItemSchema = vaccinePackSaleItemSchema.extend({
  /** Lần "Đổi sản phẩm" đang chờ thu thêm (#341 mục 5c) — sản phẩm mới chỉ áp khi thu xong. `diffAmount`/`invoiceId`/`invoiceNo` = null khi tiền bị che. */
  pendingChange: z
    .object({
      toProduct: vaccinePackProductSchema,
      diffAmount: z.number().int().nullable(),
      invoiceId: z.string().uuid().nullable(),
      invoiceNo: z.string().nullable(),
      /** Ngày lần đổi tự huỷ nếu chưa thu thêm (`YYYY-MM-DD`, mục 6). */
      autoCancelOn: z.string(),
    })
    .nullable(),
  /** Lần đổi đã áp gần nhất — dòng phụ "đổi từ … ngày …". */
  lastChange: z.object({ fromProductName: z.string(), changedAt: z.string() }).nullable(),
  /** Mũi đang có lịch hẹn cả ngày tự đặt còn "Đã đặt" (#341 lát lịch hẹn) — dòng "Đã đặt lịch hẹn" dưới ngày dự kiến. */
  appointmentScheduled: z.boolean(),
});
export type PatientVaccinePackItem = z.infer<typeof patientVaccinePackItemSchema>;

export const patientVaccinePackSchema = vaccinePackDetailSchema.extend({
  branchId: z.string().uuid(),
  amountHidden: z.boolean(),
  items: z.array(patientVaccinePackItemSchema),
  /** Tiền thu thêm do đổi sản phẩm: đang chờ thu / đã thu (0 khi tiền bị che). */
  topUpPendingAmount: z.number().int(),
  topUpPaidAmount: z.number().int(),
});
export type PatientVaccinePack = z.infer<typeof patientVaccinePackSchema>;

export const listPatientVaccinePacksResponseSchema = z.object({
  items: z.array(patientVaccinePackSchema),
  /** Công ty có từ 2 chi nhánh hoạt động — giao diện chỉ ghi tên chi nhánh khi `true`. */
  multiBranch: z.boolean(),
  /** Số ngày trước ngày dự kiến tính là "Sắp đến" (Cấu hình phòng khám › Tiêm chủng). */
  doseSoonDays: z.number().int(),
});
export type ListPatientVaccinePacksResponse = z.infer<typeof listPatientVaccinePacksResponseSchema>;

export const VACCINE_PACK_RESCHEDULE_REASON_MAX = 500;

/** "Đổi ngày" một mũi của gói đã thu — bắt buộc lý do; mũi sau vi phạm khoảng cách tự lùi (#341 mục 5b). */
export const rescheduleVaccinePackDoseRequestSchema = z.object({
  plannedDate: z.string().date('Ngày không hợp lệ.'),
  reason: z.string().trim().min(1, 'Nhập lý do đổi ngày.').max(VACCINE_PACK_RESCHEDULE_REASON_MAX),
  version: z.number().int().min(1),
});
export type RescheduleVaccinePackDoseRequest = z.infer<typeof rescheduleVaccinePackDoseRequestSchema>;

export const rescheduleVaccinePackDosePreviewQuerySchema = z.object({ plannedDate: z.string().date('Ngày không hợp lệ.') });
export type RescheduleVaccinePackDosePreviewQuery = z.infer<typeof rescheduleVaccinePackDosePreviewQuerySchema>;

/** Xem trước khi đổi ngày: lý do chặn (nếu có) hoặc danh sách mũi đổi ngày (mũi đang đổi + mũi sau bị lùi). */
export const rescheduleVaccinePackDosePreviewSchema = z.object({
  /** `null` = đổi được. */
  blockedReason: z.string().nullable(),
  changes: z.array(z.object({ itemId: z.string().uuid(), vaccineName: z.string(), doseNo: z.number().int(), doseCount: z.number().int(), from: z.string(), to: z.string() })),
});
export type RescheduleVaccinePackDosePreview = z.infer<typeof rescheduleVaccinePackDosePreviewSchema>;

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

export const VACCINE_PACK_CHANGE_REASON_MAX = 500;

/** Xem trước "Đổi sản phẩm" (#341 mục 5c): chưa chọn sản phẩm mới thì chỉ trả danh sách sản phẩm chọn được. */
export const vaccinePackChangePreviewQuerySchema = z.object({
  toDrugId: z.string().uuid().optional(),
  includeLater: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
});
export type VaccinePackChangePreviewQuery = z.infer<typeof vaccinePackChangePreviewQuerySchema>;

export const vaccinePackChangeLineSchema = z.object({
  itemId: z.string().uuid(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  fromUnitPrice: z.number().int(),
  toUnitPrice: z.number().int(),
  /** Mới − cũ; ≤ 0 thì đổi ngay, không thu, không hoàn. */
  diffAmount: z.number().int(),
});
export type VaccinePackChangeLine = z.infer<typeof vaccinePackChangeLineSchema>;

export const vaccinePackChangePreviewSchema = z.object({
  /** `null` = đổi được. */
  blockedReason: z.string().nullable(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  packName: z.string(),
  currentProduct: vaccinePackProductSchema.nullable(),
  /** Đơn giá đã chụp của mũi (lúc bán, hoặc giá đã trả sau lần đổi trước). */
  currentUnitPrice: z.number().int().nullable(),
  /** Sản phẩm cùng vắc-xin đang dùng, có giá hôm nay (trừ sản phẩm đang ghi). */
  products: z.array(vaccinePackProductSchema),
  /** Số mũi SAU cùng vắc-xin đổi được kèm (nhãn ô "Đổi cả các mũi sau…"). */
  laterDoses: z.array(z.object({ doseNo: z.number().int(), doseCount: z.number().int() })),
  /** Có khi đã chọn sản phẩm mới. */
  lines: z.array(vaccinePackChangeLineSchema),
  chargeAmount: z.number().int(),
});
export type VaccinePackChangePreview = z.infer<typeof vaccinePackChangePreviewSchema>;

export const changeVaccinePackProductRequestSchema = z.object({
  toDrugId: z.string().uuid('Chọn sản phẩm mới.'),
  includeLater: z.boolean(),
  reason: z.string().trim().min(1, 'Nhập lý do đổi sản phẩm.').max(VACCINE_PACK_CHANGE_REASON_MAX),
  version: z.number().int().min(1),
});
export type ChangeVaccinePackProductRequest = z.infer<typeof changeVaccinePackProductRequestSchema>;

export const changeVaccinePackProductResponseSchema = z.object({
  pack: patientVaccinePackSchema,
  /** Phiếu thu thêm vừa tạo ở Thu ngân; `null` khi không có tiền chênh (đã đổi ngay). */
  invoiceId: z.string().uuid().nullable(),
});
export type ChangeVaccinePackProductResponse = z.infer<typeof changeVaccinePackProductResponseSchema>;

/** "Huỷ đổi" lần đổi đang chờ thu thêm của một mũi — huỷ cả các mũi cùng phiếu thu thêm và phiếu đó. */
export const cancelVaccinePackChangeRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Nhập lý do huỷ đổi.').max(VACCINE_PACK_CHANGE_REASON_MAX),
  version: z.number().int().min(1),
});
export type CancelVaccinePackChangeRequest = z.infer<typeof cancelVaccinePackChangeRequestSchema>;

/**
 * Lịch hẹn Tiêm chủng tự đặt từ gói (#341 lát lịch hẹn) — mũi gắn với lịch cả ngày của một ngày ở chi nhánh đang làm việc, cho panel "Tiêm chủng cả ngày" và chi tiết lịch hẹn.
 * Quyền `appointment.read`. Lịch đặt tay (tiêm lẻ) không có mũi.
 */
export const vaccineAppointmentDosesQuerySchema = z.object({ date: z.string().date('Ngày không hợp lệ.') });
export type VaccineAppointmentDosesQuery = z.infer<typeof vaccineAppointmentDosesQuerySchema>;

export const vaccineAppointmentDoseSchema = z.object({
  itemId: z.string().uuid(),
  packId: z.string().uuid(),
  packName: z.string(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  /** Tên sản phẩm (null khi mũi chưa chọn sản phẩm). */
  productName: z.string().nullable(),
});
export type VaccineAppointmentDose = z.infer<typeof vaccineAppointmentDoseSchema>;

export const vaccineAppointmentDosesResponseSchema = z.object({
  items: z.array(z.object({ appointmentId: z.string().uuid(), patientId: z.string().uuid(), dob: z.string(), doses: z.array(vaccineAppointmentDoseSchema) })),
});
export type VaccineAppointmentDosesResponse = z.infer<typeof vaccineAppointmentDosesResponseSchema>;

/**
 * "Dời lịch" một lịch tự đặt = "Đổi ngày" mọi mũi của lịch (cùng kiểm tuổi tối thiểu / khoảng cách / hạn gói, mũi sau lùi thì lịch của chúng dời theo). Quyền `vaccine_pack.sell`,
 * bắt buộc lý do; `version` là của LỊCH HẸN.
 */
export const rescheduleVaccineAppointmentRequestSchema = z.object({
  plannedDate: z.string().date('Ngày không hợp lệ.'),
  reason: z.string().trim().min(1, 'Nhập lý do dời lịch.').max(VACCINE_PACK_RESCHEDULE_REASON_MAX),
  version: z.number().int().min(1),
});
export type RescheduleVaccineAppointmentRequest = z.infer<typeof rescheduleVaccineAppointmentRequestSchema>;

export const rescheduleVaccineAppointmentResponseSchema = z.object({
  /** Lịch hẹn mới của ngày đã dời tới (`null` khi ngày mới đã qua — không đặt lịch cho ngày quá khứ). */
  appointmentId: z.string().uuid().nullable(),
});
export type RescheduleVaccineAppointmentResponse = z.infer<typeof rescheduleVaccineAppointmentResponseSchema>;
