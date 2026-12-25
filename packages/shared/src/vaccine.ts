import { z } from 'zod';
import { ageDays, doseAgeBoundSchema } from './drug-dose-rule';

/**
 * Danh mục vắc-xin PHÒNG BỆNH + lịch mũi (docs/DECISIONS.md #341, N4 Tiêm chủng lát 2a). Dữ liệu CHUNG cả công ty (không theo chi nhánh).
 * Nguồn `BYT`: nạp theo chương trình Tiêm chủng mở rộng, bác sĩ đối chiếu. Nguồn `CUSTOM`: phòng khám tự thêm.
 * Số mũi cơ bản / nhắc lại KHÔNG lưu: suy ra từ lịch (`isBooster`). Sản phẩm theo hãng và mặt hàng kho đến ở lát 2b.
 */
export const VACCINE_NAME_MAX = 200;
export const VACCINE_DISEASE_MAX = 300;
export const VACCINE_NOTE_MAX = 200;
export const MAX_VACCINE_DOSES = 20;

export const vaccineSourceSchema = z.enum(['BYT', 'CUSTOM']);
export type VaccineSource = z.infer<typeof vaccineSourceSchema>;
export const VACCINE_SOURCE_LABELS: Record<VaccineSource, string> = { BYT: 'BYT', CUSTOM: 'Phòng khám' };

/** Đơn vị khoảng cách so với mũi trước. Tuổi dùng chung `doseAgeUnitSchema` (ngày/tháng/năm). */
export const vaccineIntervalUnitSchema = z.enum(['DAY', 'WEEK', 'MONTH']);
export type VaccineIntervalUnit = z.infer<typeof vaccineIntervalUnitSchema>;
export const VACCINE_INTERVAL_UNIT_LABELS: Record<VaccineIntervalUnit, string> = { DAY: 'ngày', WEEK: 'tuần', MONTH: 'tháng' };

export const vaccineIntervalSchema = z.object({ value: z.number().int().min(1).max(1200), unit: vaccineIntervalUnitSchema });
export type VaccineInterval = z.infer<typeof vaccineIntervalSchema>;

/** Chuỗi rỗng → null (ô ghi chú/phòng bệnh để trống là không có). */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => (v ? v : null));

/** Hai ô liên thông: vắng khoá = giữ nguyên (màn không hiện hai ô khi chưa bật liên thông), rỗng = xoá. */
const interopText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null));

export const vaccineDoseInputSchema = z.object({
  doseNo: z.number().int().min(1).max(MAX_VACCINE_DOSES),
  isBooster: z.boolean().default(false),
  /** Tuổi tối thiểu được tiêm mũi này. */
  minAge: doseAgeBoundSchema,
  /** Tuổi khuyến nghị (nếu khác tuổi tối thiểu). */
  recommendedAge: doseAgeBoundSchema.nullish().transform((v) => v ?? null),
  /** Khoảng cách tối thiểu so với mũi trước; mũi 1 không có. */
  minInterval: vaccineIntervalSchema.nullish().transform((v) => v ?? null),
  note: optionalText(VACCINE_NOTE_MAX),
});
export type VaccineDoseInput = z.infer<typeof vaccineDoseInputSchema>;

/**
 * Kiểm cả lịch: số mũi liên tục từ 1; mũi 1 không có khoảng cách; mũi nhắc lại đứng sau mọi mũi cơ bản;
 * tuổi khuyến nghị không nhỏ hơn tuổi tối thiểu; tuổi tối thiểu không giảm dần theo số mũi.
 * Trả về thông điệp tiếng Việt cụ thể cho mũi sai (`null` = hợp lệ).
 */
export function findVaccineScheduleProblem(doses: readonly VaccineDoseInput[]): string | null {
  const sorted = [...doses].sort((a, b) => a.doseNo - b.doseNo);
  for (let i = 0; i < sorted.length; i++) {
    const d = sorted[i]!;
    if (d.doseNo !== i + 1) return `Số mũi phải liên tục từ 1 (thiếu hoặc trùng mũi ${i + 1}).`;
    if (d.doseNo === 1 && d.minInterval) return 'Mũi 1 không có khoảng cách so với mũi trước.';
    if (d.recommendedAge && ageDays(d.recommendedAge) < ageDays(d.minAge)) return `Mũi ${d.doseNo}: tuổi khuyến nghị không được nhỏ hơn tuổi tối thiểu.`;
    const prev = sorted[i - 1];
    if (prev) {
      if (prev.isBooster && !d.isBooster) return `Mũi ${d.doseNo}: mũi cơ bản phải đứng trước các mũi nhắc lại.`;
      if (ageDays(d.minAge) < ageDays(prev.minAge)) return `Mũi ${d.doseNo}: tuổi tối thiểu không được nhỏ hơn mũi ${prev.doseNo}.`;
    }
  }
  return null;
}

export const replaceVaccineDosesRequestSchema = z
  .object({
    /** Phiên bản của VẮC-XIN (khoá lạc quan) — lưu lịch tăng phiên bản này. */
    version: z.number().int().min(1),
    doses: z.array(vaccineDoseInputSchema).max(MAX_VACCINE_DOSES),
  })
  .superRefine((value, ctx) => {
    const problem = findVaccineScheduleProblem(value.doses);
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['doses'], message: problem });
  });
export type ReplaceVaccineDosesRequest = z.infer<typeof replaceVaccineDosesRequestSchema>;

const vaccineNameSchema = z.string().trim().min(1, 'Nhập tên vắc-xin.').max(VACCINE_NAME_MAX);

/** Dặn dò sau tiêm riêng của vắc-xin (#341 lát 4c) — in thêm dưới đoạn chung trên phiếu xác nhận sau tiêm. */
export const VACCINE_ADVICE_MAX = 2000;

/** Liên thông tiêm chủng quốc gia (#353): phòng khám tự nhập theo tài liệu Sở Y tế, phần mềm không đoán. Độ dài theo Quyết định 96/QĐ-PB. */
export const VACCINE_INTEROP_NAME_MAX = 150;
export const VACCINE_INTEROP_ANTIGEN_MAX = 255;

export const createVaccineRequestSchema = z.object({
  name: vaccineNameSchema,
  disease: optionalText(VACCINE_DISEASE_MAX),
  postVaccinationAdvice: optionalText(VACCINE_ADVICE_MAX),
  interopName: interopText(VACCINE_INTEROP_NAME_MAX),
  interopAntigen: interopText(VACCINE_INTEROP_ANTIGEN_MAX),
});
export type CreateVaccineRequest = z.infer<typeof createVaccineRequestSchema>;

export const updateVaccineRequestSchema = z.object({
  version: z.number().int().min(1),
  name: vaccineNameSchema,
  disease: optionalText(VACCINE_DISEASE_MAX),
  postVaccinationAdvice: optionalText(VACCINE_ADVICE_MAX),
  interopName: interopText(VACCINE_INTEROP_NAME_MAX),
  interopAntigen: interopText(VACCINE_INTEROP_ANTIGEN_MAX),
  isActive: z.boolean(),
});
export type UpdateVaccineRequest = z.infer<typeof updateVaccineRequestSchema>;

export const vaccineDoseItemSchema = z.object({
  id: z.string().uuid(),
  doseNo: z.number().int(),
  isBooster: z.boolean(),
  minAge: doseAgeBoundSchema,
  recommendedAge: doseAgeBoundSchema.nullable(),
  minInterval: vaccineIntervalSchema.nullable(),
  note: z.string().nullable(),
});
export type VaccineDoseItem = z.infer<typeof vaccineDoseItemSchema>;

/** Sản phẩm của vắc-xin = mặt hàng kho loại Vắc-xin đã nối. Hãng/nước sản xuất là MÃ danh mục (giao diện tra tên). */
export const vaccineProductItemSchema = z.object({
  drugId: z.string().uuid(),
  code: z.string(),
  name: z.string(),
  manufacturerCode: z.string().nullable(),
  countryOfOrigin: z.string().nullable(),
  isActive: z.boolean(),
});
export type VaccineProductItem = z.infer<typeof vaccineProductItemSchema>;

export const linkVaccineProductRequestSchema = z.object({ drugId: z.string().uuid() });
export type LinkVaccineProductRequest = z.infer<typeof linkVaccineProductRequestSchema>;

export const vaccineItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  disease: z.string().nullable(),
  postVaccinationAdvice: z.string().nullable(),
  interopName: z.string().nullable(),
  interopAntigen: z.string().nullable(),
  source: vaccineSourceSchema,
  isActive: z.boolean(),
  /** Số mũi cơ bản và nhắc lại — suy ra từ lịch. */
  primaryDoseCount: z.number().int(),
  boosterDoseCount: z.number().int(),
  doses: z.array(vaccineDoseItemSchema),
  /** Mặt hàng kho đã nối (hãng/nước sản xuất khác nhau). */
  products: z.array(vaccineProductItemSchema),
  version: z.number().int(),
});
export type VaccineItem = z.infer<typeof vaccineItemSchema>;

export const listVaccinesResponseSchema = z.object({ items: z.array(vaccineItemSchema) });
export type ListVaccinesResponse = z.infer<typeof listVaccinesResponseSchema>;

/** "3 + 1 nhắc lại", "3 mũi", "Chưa có lịch". */
export function formatVaccineDoseCount(primary: number, booster: number): string {
  if (primary + booster === 0) return 'Chưa có lịch';
  if (booster === 0) return `${primary} mũi`;
  return primary === 0 ? `${booster} nhắc lại` : `${primary} + ${booster} nhắc lại`;
}
