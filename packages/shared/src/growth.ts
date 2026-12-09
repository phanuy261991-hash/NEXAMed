import { z } from 'zod';

/**
 * Tăng trưởng theo chuẩn WHO (gói Nhi N2, docs/DECISIONS.md #332). Tính toán nằm ở `packages/core/src/growth`;
 * web chỉ nhận kết quả qua API (web không import giá trị từ core/shared).
 */
export const GROWTH_INDICATORS = [
  'WEIGHT_FOR_AGE',
  'LENGTH_HEIGHT_FOR_AGE',
  'HEAD_CIRCUMFERENCE_FOR_AGE',
  'BMI_FOR_AGE',
  'WEIGHT_FOR_LENGTH_HEIGHT',
] as const;
export const growthIndicatorSchema = z.enum(GROWTH_INDICATORS);
export type GrowthIndicator = z.infer<typeof growthIndicatorSchema>;

/** Giới tính theo bảng WHO (chỉ nam/nữ; giá trị `other` của hồ sơ không có chuẩn nên không tính). */
export const growthSexSchema = z.enum(['male', 'female']);
export type GrowthSex = z.infer<typeof growthSexSchema>;

/** Dải tuổi của bảng dùng: chuẩn 2006 (0–5 tuổi, đến ngày 1856) hoặc tham chiếu 2007 (5–19 tuổi). */
export const growthBandSchema = z.enum(['0-5', '5-19']);
export type GrowthBand = z.infer<typeof growthBandSchema>;

/** Màu mức đánh giá: bình thường / cần chú ý / lệch nhiều. */
export const growthToneSchema = z.enum(['normal', 'warning', 'danger']);
export type GrowthTone = z.infer<typeof growthToneSchema>;

export const GROWTH_INDICATOR_LABELS: Record<GrowthIndicator, string> = {
  WEIGHT_FOR_AGE: 'Cân nặng/tuổi',
  LENGTH_HEIGHT_FOR_AGE: 'Chiều dài–cao/tuổi',
  HEAD_CIRCUMFERENCE_FOR_AGE: 'Vòng đầu/tuổi',
  BMI_FOR_AGE: 'BMI/tuổi',
  WEIGHT_FOR_LENGTH_HEIGHT: 'Cân nặng/chiều dài–cao',
};

/** Các mức SD vẽ thành đường trên biểu đồ (theo thứ tự `values` của điểm tham chiếu). */
export const GROWTH_CURVE_Z_LEVELS = [-3, -2, 0, 2, 3] as const;

/** Kết quả một chỉ số cho một lần đo (đã tính ở máy chủ; web chỉ hiển thị). */
export const growthIndicatorResultSchema = z.object({
  indicator: growthIndicatorSchema,
  /** kg, cm hoặc kg/m². */
  value: z.number(),
  z: z.number(),
  /** 0–100. */
  percentile: z.number(),
  label: z.string(),
  tone: growthToneSchema,
  /** Số đo "không thể xảy ra" theo WHO: chỉ cảnh báo kiểm tra lại, không chặn lưu. */
  implausible: z.boolean(),
  band: growthBandSchema,
  /** Chỉ cân nặng/chiều dài–cao: true = bảng chiều dài (đo nằm, dưới 24 tháng). */
  lying: z.boolean().optional(),
});
export type GrowthIndicatorResult = z.infer<typeof growthIndicatorResultSchema>;

export const growthAgeSchema = z.object({
  chronologicalDays: z.number().int(),
  /** Tuổi dùng tra bảng; null = không tính được (đo trước ngày sinh hoặc chưa tới ngày dự sinh). */
  effectiveDays: z.number().int().nullable(),
  corrected: z.boolean(),
  correctionDays: z.number().int(),
});
export type GrowthAgeView = z.infer<typeof growthAgeSchema>;

const growthResultsSchema = z.object({
  WEIGHT_FOR_AGE: growthIndicatorResultSchema.optional(),
  LENGTH_HEIGHT_FOR_AGE: growthIndicatorResultSchema.optional(),
  HEAD_CIRCUMFERENCE_FOR_AGE: growthIndicatorResultSchema.optional(),
  BMI_FOR_AGE: growthIndicatorResultSchema.optional(),
  WEIGHT_FOR_LENGTH_HEIGHT: growthIndicatorResultSchema.optional(),
});

export const growthEvaluationSchema = z.object({
  age: growthAgeSchema,
  bmi: z.number().nullable(),
  results: growthResultsSchema,
});
export type GrowthEvaluation = z.infer<typeof growthEvaluationSchema>;

/** Số đo tối đa trả về cho một bệnh nhân (mới nhất trước); thừa cho 19 năm khám đều đặn. */
export const GROWTH_MEASUREMENTS_LIMIT = 300;

export const getPatientGrowthQuerySchema = z.object({
  /** `false` = xem theo tuổi thực (chỉ có tác dụng với bé sinh non còn trong 24 tháng). */
  useCorrectedAge: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});
export type GetPatientGrowthQuery = z.input<typeof getPatientGrowthQuerySchema>;

export const growthMeasurementSchema = growthEvaluationSchema.extend({
  vitalSignId: z.string().uuid(),
  encounterId: z.string().uuid(),
  encounterNo: z.string().nullable(),
  branchId: z.string().uuid(),
  branchName: z.string(),
  /** Thời điểm đo (ISO UTC). */
  measuredAt: z.string(),
  /** Ngày đo theo lịch Việt Nam. */
  measuredOn: z.string(),
  weightGram: z.number().int().nullable(),
  heightMm: z.number().int().nullable(),
  headCircumferenceMm: z.number().int().nullable(),
});
export type GrowthMeasurement = z.infer<typeof growthMeasurementSchema>;

export const patientGrowthResponseSchema = z.object({
  /** null = hồ sơ chưa có giới tính nam/nữ → không tính được. */
  sex: growthSexSchema.nullable(),
  dob: z.string(),
  /** Tuổi tròn theo năm, tính theo ngày lịch Việt Nam. */
  ageYears: z.number().int(),
  gestationalAgeWeeks: z.number().int().nullable(),
  /** Bé sinh non còn trong 24 tháng tuổi thực tại lần đo mới nhất (hoặc hôm nay nếu chưa có số đo): giao diện cho chuyển tuổi hiệu chỉnh/tuổi thực. */
  correctionApplicable: z.boolean(),
  /** Đang dùng tuổi hiệu chỉnh (khi áp dụng được) hay tuổi thực — lặp lại lựa chọn của yêu cầu. */
  useCorrectedAge: z.boolean(),
  items: z.array(growthMeasurementSchema),
});
export type PatientGrowthResponse = z.infer<typeof patientGrowthResponseSchema>;

/** Tính thử Z cho số đo đang nhập ở hộp sinh hiệu (chưa lưu). Gửi bằng POST vì số đo là dữ liệu sức khoẻ, không đặt vào URL. */
export const previewGrowthRequestSchema = z
  .object({
    /** Ngày đo `YYYY-MM-DD`; bỏ trống = hôm nay (ngày lịch Việt Nam). */
    measuredOn: z.string().date().optional(),
    weightGram: z.number().int().min(1).max(300_000).optional(),
    heightMm: z.number().int().min(1).max(2_500).optional(),
    headCircumferenceMm: z.number().int().min(1).max(800).optional(),
    useCorrectedAge: z.boolean().default(true),
  })
  .refine((v) => v.weightGram !== undefined || v.heightMm !== undefined || v.headCircumferenceMm !== undefined, { message: 'Nhập ít nhất một số đo.' });
export type PreviewGrowthRequest = z.input<typeof previewGrowthRequestSchema>;

export const previewGrowthResponseSchema = z.object({
  /** null = không tính được (thiếu giới tính nam/nữ). */
  evaluation: growthEvaluationSchema.nullable(),
});
export type PreviewGrowthResponse = z.infer<typeof previewGrowthResponseSchema>;

/** Giới hạn số điểm một đường tham chiếu để một yêu cầu không phình. */
export const GROWTH_REFERENCE_MAX_POINTS = 800;

const referenceDomainCommon = {
  indicator: growthIndicatorSchema,
  sex: growthSexSchema,
};
export const getGrowthReferenceCurveQuerySchema = z
  .discriminatedUnion('kind', [
    z.object({
      ...referenceDomainCommon,
      kind: z.literal('age'),
      fromMonths: z.coerce.number().min(0).max(228),
      toMonths: z.coerce.number().min(0).max(228),
      stepMonths: z.coerce.number().min(0.1).max(12),
    }),
    z.object({
      ...referenceDomainCommon,
      kind: z.literal('length'),
      fromCm: z.coerce.number().min(30).max(130),
      toCm: z.coerce.number().min(30).max(130),
      stepCm: z.coerce.number().min(0.1).max(10),
      lying: z.enum(['true', 'false']).transform((v) => v === 'true'),
    }),
  ])
  .refine((q) => (q.kind === 'age' ? q.toMonths >= q.fromMonths && (q.toMonths - q.fromMonths) / q.stepMonths <= GROWTH_REFERENCE_MAX_POINTS : q.toCm >= q.fromCm && (q.toCm - q.fromCm) / q.stepCm <= GROWTH_REFERENCE_MAX_POINTS), {
    message: 'Khoảng vẽ không hợp lệ.',
  });
export type GetGrowthReferenceCurveQuery = z.input<typeof getGrowthReferenceCurveQuerySchema>;

export const growthReferenceCurveResponseSchema = z.object({
  /** Mỗi điểm: `x` (tháng tuổi hoặc cm) và `values` theo thứ tự `GROWTH_CURVE_Z_LEVELS`. */
  points: z.array(z.object({ x: z.number(), values: z.array(z.number()) })),
});
export type GrowthReferenceCurveResponse = z.infer<typeof growthReferenceCurveResponseSchema>;

/** Dạng đã qua `parse` (có mặc định, đã chuyển kiểu) — máy chủ dùng. */
export type PreviewGrowthInput = z.output<typeof previewGrowthRequestSchema>;
export type GrowthReferenceCurveQuery = z.output<typeof getGrowthReferenceCurveQuerySchema>;
