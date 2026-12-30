import { z } from 'zod';

/**
 * Kiểm soát liều khi kê đơn (docs/DECISIONS.md #334) — quy tắc liều của MỘT thuốc, phòng khám tự nhập (hệ thống KHÔNG nạp sẵn).
 * Hợp đồng API dùng đơn vị đời thường (mg, mg/kg, kg, giờ); CSDL lưu số nguyên ×1000 (số liệu y tế, như `drug_ingredient.strength_value`).
 * Khoảng tuổi nửa mở [từ, đến). Chồng khoảng giữa các dòng cùng thuốc kiểm ở service (`findOverlappingDoseRules`, packages/core).
 */
export const MAX_DRUG_DOSE_RULES = 12;

export const doseRuleKindSchema = z.enum(['PER_KG_PER_DAY', 'PER_KG_PER_DOSE', 'FIXED_PER_DOSE', 'CONTRAINDICATED']);
export type DoseRuleKind = z.infer<typeof doseRuleKindSchema>;

export const doseAgeUnitSchema = z.enum(['DAY', 'MONTH', 'YEAR']);
export type DoseAgeUnit = z.infer<typeof doseAgeUnitSchema>;

export const doseAgeBoundSchema = z.object({ value: z.number().int().min(0).max(1200), unit: doseAgeUnitSchema });
export type DoseAgeBound = z.infer<typeof doseAgeBoundSchema>;

/** Số dương, tối đa 3 chữ số thập phân (lưu ×1000). */
const amount = (max: number) =>
  z
    .number()
    .positive('Nhập số lớn hơn 0.')
    .max(max)
    .refine((v) => Math.abs(v * 1000 - Math.round(v * 1000)) < 1e-6, { message: 'Tối đa 3 chữ số thập phân.' });

const DAYS = { DAY: 1, MONTH: 30.4375, YEAR: 365.25 } as const;
/** Tuổi → số ngày (tháng 30,4375 ngày, năm 365,25 ngày) — dùng để so sánh/sắp xếp mốc tuổi, không để hiển thị. */
export const ageDays = (b: DoseAgeBound) => b.value * DAYS[b.unit];

/** Các ô của một quy tắc liều, dùng chung cho quy tắc theo thuốc (#334) và theo hoạt chất (#366). */
export const doseRuleShape = {
  ageFrom: doseAgeBoundSchema.nullable().default(null),
  ageTo: doseAgeBoundSchema.nullable().default(null),
  weightFromKg: amount(500).nullable().default(null),
  weightToKg: amount(500).nullable().default(null),
  kind: doseRuleKindSchema,
  /** mg/kg/ngày, mg/kg/lần hoặc mg/lần tuỳ `kind`; `null` với "Không dùng". */
  doseLow: amount(1_000_000).nullable().default(null),
  doseHigh: amount(1_000_000).nullable().default(null),
  dosesPerDayMin: z.number().int().min(1).max(24).nullable().default(null),
  dosesPerDayMax: z.number().int().min(1).max(24).nullable().default(null),
  minIntervalHours: z.number().int().min(1).max(72).nullable().default(null),
  /** Trần mỗi lần, mg. */
  maxPerDoseMg: amount(1_000_000).nullable().default(null),
  /** Trần mỗi ngày: mg/kg với hai kiểu theo cân nặng, mg với liều cố định. */
  maxPerDay: amount(1_000_000).nullable().default(null),
};
type DoseRuleFields = z.infer<z.ZodObject<typeof doseRuleShape>>;

export function checkDoseRule(r: DoseRuleFields, ctx: z.RefinementCtx): void {
  const issue = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, message, path: [path] });
  if (r.ageFrom && r.ageTo && ageDays(r.ageFrom) >= ageDays(r.ageTo)) issue('ageTo', 'Tuổi “đến” phải lớn hơn tuổi “từ”.');
  if (r.ageTo && r.ageTo.value === 0) issue('ageTo', 'Tuổi “đến” phải lớn hơn 0.');
  if (r.weightFromKg !== null && r.weightToKg !== null && r.weightFromKg >= r.weightToKg) issue('weightToKg', 'Cân nặng “đến” phải lớn hơn cân nặng “từ”.');
  if (r.dosesPerDayMin !== null && r.dosesPerDayMax !== null && r.dosesPerDayMin > r.dosesPerDayMax) issue('dosesPerDayMax', 'Số lần tối đa phải không nhỏ hơn số lần tối thiểu.');
  if (r.kind === 'CONTRAINDICATED') {
    if (!r.ageFrom && !r.ageTo) issue('ageFrom', 'Quy tắc “Không dùng” cần khoảng tuổi (từ hoặc đến).');
    return;
  }
  if (r.doseLow === null) issue('doseLow', 'Nhập liều thấp.');
  if (r.doseHigh === null) issue('doseHigh', 'Nhập liều cao.');
  if (r.doseLow !== null && r.doseHigh !== null && r.doseLow > r.doseHigh) issue('doseHigh', 'Liều cao phải không nhỏ hơn liều thấp.');
}

/** "Không dùng" không mang liều/trần: dọn sạch để khớp CHECK của bảng. */
export function clearContraindicatedDose<T extends DoseRuleFields>(r: T): T {
  return r.kind === 'CONTRAINDICATED' ? { ...r, doseLow: null, doseHigh: null, dosesPerDayMin: null, dosesPerDayMax: null, minIntervalHours: null, maxPerDoseMg: null, maxPerDay: null } : r;
}

export const drugDoseRuleInputSchema = z
  .object({ label: z.string().trim().max(60).default(''), ...doseRuleShape })
  .superRefine(checkDoseRule)
  .transform(clearContraindicatedDose);
export type DrugDoseRuleInput = z.infer<typeof drugDoseRuleInputSchema>;

export const drugDoseRuleItemSchema = z.object({
  id: z.string().uuid(),
  sortOrder: z.number().int(),
  label: z.string(),
  ageFrom: doseAgeBoundSchema.nullable(),
  ageTo: doseAgeBoundSchema.nullable(),
  weightFromKg: z.number().nullable(),
  weightToKg: z.number().nullable(),
  kind: doseRuleKindSchema,
  doseLow: z.number().nullable(),
  doseHigh: z.number().nullable(),
  dosesPerDayMin: z.number().int().nullable(),
  dosesPerDayMax: z.number().int().nullable(),
  minIntervalHours: z.number().int().nullable(),
  maxPerDoseMg: z.number().nullable(),
  maxPerDay: z.number().nullable(),
});
export type DrugDoseRuleItem = z.infer<typeof drugDoseRuleItemSchema>;

/** Hàm lượng: "strengthMg mg trong mỗi strengthPer đơn vị liều" — CÙNG có hoặc CÙNG không. */
export const doseStrengthSchema = amount(1_000_000);

/** Bước liều của thuốc (#334): nấc nhỏ nhất ở các ô liều trên đơn — ¼ (mặc định), 0,5 hoặc 0,1 (thuốc nước tính theo mL). */
export const DOSE_STEP_VALUES = [0.25, 0.5, 0.1] as const;
export const doseStepSchema = z.union([z.literal(0.25), z.literal(0.5), z.literal(0.1)]);
export type DoseStepValue = z.infer<typeof doseStepSchema>;
