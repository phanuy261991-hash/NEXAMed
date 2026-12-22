import { z } from 'zod';

// ============ Kế hoạch vắc-xin (docs/DECISIONS.md #345, gói "Tiêm chủng", mockup chủ dự án duyệt 22/12/2026). Mọi số lượng là LIỀU, tiền là đồng. ============

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD.');
const count = z.number().int().nonnegative();

export const vaccinePlanPeriodSchema = z.enum(['1M', '3M', '6M', 'CUSTOM']);
export type VaccinePlanPeriod = z.infer<typeof vaccinePlanPeriodSchema>;
export const VACCINE_PLAN_DEFAULT_RESERVE_PERCENT = 10;
export const VACCINE_ESTIMATE_NAME_MAX = 200;
export const VACCINE_ESTIMATE_NOTE_MAX = 1000;

const planParams = {
  /** Kỳ luôn bắt đầu từ hôm nay (1/3/6 tháng = 30/90/180 ngày); `CUSTOM` thì gửi thêm `to`. */
  period: vaccinePlanPeriodSchema.default('3M'),
  to: isoDate.optional(),
  /** `AVERAGE` = tiêm lẻ dự kiến theo 90 ngày qua. */
  single: z.enum(['AVERAGE', 'NONE']).default('AVERAGE'),
};
export const vaccinePlanQuerySchema = z.object({
  ...planParams,
  reserve: z.coerce.number().int().min(0).max(100).default(VACCINE_PLAN_DEFAULT_RESERVE_PERCENT),
  /** Bỏ trống = chi nhánh đang làm; chi nhánh khác cần `company_report.read`. */
  branchId: z.string().uuid().optional(),
  /** Lọc dòng (và số tổng) theo tình trạng: `NEED` = cần đặt thêm, `ENOUGH` = đủ. */
  status: z.enum(['ALL', 'NEED', 'ENOUGH']).default('ALL'),
});
export type VaccinePlanQuery = z.infer<typeof vaccinePlanQuerySchema>;

export const vaccinePlanSliceSchema = z.object({ from: isoDate, to: isoDate });
export type VaccinePlanSliceDto = z.infer<typeof vaccinePlanSliceSchema>;

export const vaccinePlanRowSchema = z.object({
  drugId: z.string().uuid(),
  drugName: z.string(),
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  stock: count,
  /** Trong `stock`, số liều sẽ hết hạn trong kỳ trước khi dùng tới (không trừ được nhu cầu). */
  expiring: count,
  incoming: count,
  incomingDate: isoDate.nullable(),
  pack: count,
  single: count,
  reserve: count,
  order: count,
  runOutDate: isoDate.nullable(),
  /** Giá nhập gần nhất; `null` = chưa từng nhập mua. */
  unitCost: count.nullable(),
  /** Nhà cung cấp của lần mua gần nhất — gợi ý khi tạo đơn. */
  supplierId: z.string().uuid().nullable(),
});
export type VaccinePlanRow = z.infer<typeof vaccinePlanRowSchema>;

export const vaccinePlanSchema = z.object({
  generatedAt: z.string(),
  from: isoDate,
  to: isoDate,
  branchId: z.string().uuid(),
  branchName: z.string(),
  /** Chỉ lập dự toán và tạo đơn được cho chi nhánh đang làm. */
  isCurrentBranch: z.boolean(),
  summary: z.object({ pack: count, stock: count, expiring: count, incoming: count, single: count, reserve: count, order: count, orderVaccines: count, amount: count, unpricedVaccines: count }),
  rows: z.array(vaccinePlanRowSchema),
});
export type VaccinePlan = z.infer<typeof vaccinePlanSchema>;

export const vaccinePlanDetailSchema = z.object({
  drugId: z.string().uuid(),
  drugName: z.string(),
  vaccineName: z.string(),
  slices: z.array(vaccinePlanSliceSchema.extend({ opening: count, arriving: count, pack: count, single: count, expiring: count, closing: count, shortage: count })),
  /** Liều sẽ hết hạn trong kỳ trước khi dùng tới. */
  expiring: count,
  lots: z.array(z.object({ batchId: z.string().uuid(), batchNo: z.string(), warehouseName: z.string(), expiryDate: isoDate.nullable(), quantity: count })),
  heldTotal: count,
  held: z.array(
    z.object({ packItemId: z.string().uuid(), patientName: z.string(), patientCode: z.string(), doseNo: z.number().int(), packName: z.string(), plannedDate: isoDate, appointmentDate: isoDate.nullable() }),
  ),
});
export type VaccinePlanDetail = z.infer<typeof vaccinePlanDetailSchema>;

// ---- Bảng dự toán ----

export const vaccineEstimateStatusSchema = z.enum(['DRAFT', 'ORDERED']);
export type VaccineEstimateStatus = z.infer<typeof vaccineEstimateStatusSchema>;

export const createVaccineEstimateRequestSchema = z.object({
  ...planParams,
  reserve: z.number().int().min(0).max(100).default(VACCINE_PLAN_DEFAULT_RESERVE_PERCENT),
  /** Bỏ trống = mọi vắc-xin có nhu cầu trong kỳ. */
  drugIds: z.array(z.string().uuid()).min(1).max(300).optional(),
});
export type CreateVaccineEstimateRequest = z.infer<typeof createVaccineEstimateRequestSchema>;

export const updateVaccineEstimateRequestSchema = z.object({
  version: z.number().int(),
  name: z.string().trim().min(1, 'Nhập tên bảng dự toán.').max(VACCINE_ESTIMATE_NAME_MAX),
  note: z.string().trim().max(VACCINE_ESTIMATE_NOTE_MAX).nullable(),
  lines: z.array(z.object({ id: z.string().uuid(), orderQuantity: z.number().int().min(0).max(1_000_000) })).max(300),
});
export type UpdateVaccineEstimateRequest = z.infer<typeof updateVaccineEstimateRequestSchema>;

export const listVaccineEstimatesQuerySchema = z.object({ branchId: z.string().uuid().optional(), status: vaccineEstimateStatusSchema.optional() });
export type ListVaccineEstimatesQuery = z.infer<typeof listVaccineEstimatesQuerySchema>;

export const vaccineEstimateSummarySchema = z.object({
  id: z.string().uuid(),
  estimateNo: z.string(),
  name: z.string(),
  from: isoDate,
  to: isoDate,
  status: vaccineEstimateStatusSchema,
  orderQuantity: count,
  amount: count,
  createdByName: z.string(),
  createdAt: z.string(),
});
export type VaccineEstimateSummary = z.infer<typeof vaccineEstimateSummarySchema>;

export const listVaccineEstimatesResponseSchema = z.object({ branchId: z.string().uuid(), branchName: z.string(), total: count, items: z.array(vaccineEstimateSummarySchema) });
export type ListVaccineEstimatesResponse = z.infer<typeof listVaccineEstimatesResponseSchema>;

export const vaccineEstimateLineSchema = z.object({
  id: z.string().uuid(),
  drugId: z.string().uuid(),
  drugName: z.string(),
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  /** Nhu cầu (mũi gói + tiêm lẻ) theo từng khoảng, cùng thứ tự `slices`. */
  sliceNeeds: z.array(count),
  reserve: count,
  need: count,
  /** Tồn dùng được (đã bỏ phần hết hạn trước khi dùng tới) + đang đặt, lúc lập bảng. */
  supply: count,
  orderQuantity: count,
  unitCost: count.nullable(),
  amount: count,
  supplierId: z.string().uuid().nullable(),
});
export type VaccineEstimateLine = z.infer<typeof vaccineEstimateLineSchema>;

export const vaccineEstimateDetailSchema = vaccineEstimateSummarySchema.extend({
  note: z.string().nullable(),
  branchId: z.string().uuid(),
  branchName: z.string(),
  isCurrentBranch: z.boolean(),
  slices: z.array(vaccinePlanSliceSchema),
  lines: z.array(vaccineEstimateLineSchema),
  version: z.number().int(),
});
export type VaccineEstimateDetail = z.infer<typeof vaccineEstimateDetailSchema>;

// ---- Tạo đơn đặt hàng nhà cung cấp ----

export const createVaccinePlanOrdersRequestSchema = z
  .object({
    /** Tạo từ bảng dự toán: gửi duyệt xong bảng chuyển "Đã đặt hàng". */
    estimateId: z.string().uuid().optional(),
    /** `false` = chỉ lưu nháp các đơn. */
    submit: z.boolean(),
    orders: z
      .array(
        z.object({
          supplierId: z.string().uuid(),
          warehouseId: z.string().uuid(),
          expectedDate: isoDate.nullable(),
          lines: z.array(z.object({ drugId: z.string().uuid(), quantity: z.number().int().positive('Số đặt phải lớn hơn 0.').max(1_000_000), unitCost: count.nullable() })).min(1, 'Đơn phải có ít nhất 1 vắc-xin.'),
        }),
      )
      .min(1)
      .max(50),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.orders.forEach((o, i) =>
      o.lines.forEach((l, j) => {
        if (seen.has(l.drugId)) ctx.addIssue({ code: 'custom', message: 'Mỗi vắc-xin chỉ nằm trong một đơn.', path: ['orders', i, 'lines', j, 'drugId'] });
        seen.add(l.drugId);
      }),
    );
  });
export type CreateVaccinePlanOrdersRequest = z.infer<typeof createVaccinePlanOrdersRequestSchema>;

export const createVaccinePlanOrdersResponseSchema = z.object({ orders: z.array(z.object({ id: z.string().uuid(), orderNo: z.string() })), submitted: z.boolean() });
export type CreateVaccinePlanOrdersResponse = z.infer<typeof createVaccinePlanOrdersResponseSchema>;

// ---- Cảnh báo khi bán gói / chỉ định tiêm lẻ (chỉ báo, không chặn) ----

export const vaccineAvailabilityQuerySchema = z.object({
  /** Danh sách id cách nhau bằng dấu phẩy. */
  drugIds: z
    .string()
    .transform((s) => [...new Set(s.split(',').filter(Boolean))])
    .pipe(z.array(z.string().uuid()).min(1).max(100)),
});
export const vaccineAvailabilitySchema = z.object({
  /** Giữ hàng cho mũi gói đến hạn trong số ngày này (Cấu hình › Tiêm chủng). */
  holdDays: z.number().int(),
  until: isoDate,
  items: z.array(
    z.object({
      drugId: z.string().uuid(),
      stock: count,
      held: count,
      /** Tổng `freeLots`: số liều dùng được hôm nay ngoài phần đang giữ. */
      sellable: count,
      /** Phần còn bán được theo hạn dùng, hết hạn trước đứng trước: mũi hẹn sau hạn không dùng được lô đó. */
      freeLots: z.array(z.object({ expiryDate: isoDate.nullable(), quantity: count })),
      arrivalDate: isoDate.nullable(),
    }),
  ),
});
export type VaccineAvailability = z.infer<typeof vaccineAvailabilitySchema>;
