import { z } from 'zod';
import { DRUG_INTERACTION_LABEL_MAX, DRUG_INTERACTION_SIDE_MAX_ITEMS, DRUG_INTERACTION_TEXT_MAX, drugInteractionSeveritySchema } from './drug-interaction';

/**
 * Thuốc cho thai phụ và người cho con bú (docs/DECISIONS.md #364). Quy tắc CHUNG cả công ty: tầng `DEFAULT` nạp sẵn, duyệt xong mới áp dụng và không sửa được;
 * tầng `CLINIC` phòng khám tự thêm, sửa, xoá. Ô để trống là chưa khai, không có nghĩa là an toàn.
 */
export const pregnancyDrugTierSchema = z.enum(['DEFAULT', 'CLINIC']);
export type PregnancyDrugTier = z.infer<typeof pregnancyDrugTierSchema>;

const levelSchema = drugInteractionSeveritySchema.nullable();
const levelShape = { trimester1: levelSchema, trimester2: levelSchema, trimester3: levelSchema, breastfeeding: levelSchema };

export const pregnancyDrugRuleItemSchema = z.object({
  id: z.string().uuid(),
  tier: pregnancyDrugTierSchema,
  /** Bản quy tắc, chỉ có ở quy tắc mặc định. */
  sourceVersion: z.string().nullable(),
  label: z.string(),
  names: z.array(z.string()),
  groupCodes: z.array(z.string()),
  ...levelShape,
  reason: z.string().nullable(),
  alternative: z.string().nullable(),
  source: z.string(),
  /** Quy tắc mặc định đã duyệt; `null` là chờ duyệt (chưa áp dụng) hoặc quy tắc phòng khám. */
  approval: z.object({ at: z.string(), reviewerName: z.string(), note: z.string().nullable() }).nullable(),
  version: z.number().int(),
});
export type PregnancyDrugRuleItem = z.infer<typeof pregnancyDrugRuleItemSchema>;

export const listPregnancyDrugRulesResponseSchema = z.object({ items: z.array(pregnancyDrugRuleItemSchema) });
export type ListPregnancyDrugRulesResponse = z.infer<typeof listPregnancyDrugRulesResponseSchema>;

const uniqueList = (max: number) =>
  z
    .array(z.string().trim().min(1).max(max))
    .max(DRUG_INTERACTION_SIDE_MAX_ITEMS)
    .default([])
    .transform((list) => [...new Map(list.map((n) => [n.toLocaleLowerCase('vi'), n])).values()]);

const optionalText = z
  .string()
  .trim()
  .max(DRUG_INTERACTION_TEXT_MAX)
  .nullish()
  .transform((v) => v || null);

const ruleBody = z.object({
  label: z.string().trim().min(1).max(DRUG_INTERACTION_LABEL_MAX),
  names: uniqueList(DRUG_INTERACTION_LABEL_MAX),
  groupCodes: uniqueList(100),
  ...levelShape,
  reason: optionalText,
  alternative: optionalText,
  source: z.string().trim().min(1, 'Cần nhập nguồn.').max(DRUG_INTERACTION_TEXT_MAX),
});
type RuleBody = z.infer<typeof ruleBody>;
const hasTarget = (b: RuleBody): boolean => b.names.length + b.groupCodes.length > 0;
const hasLevel = (b: RuleBody): boolean => [b.trimester1, b.trimester2, b.trimester3, b.breastfeeding].some((v) => v !== null);
const TARGET_MESSAGE = { message: 'Cần chọn ít nhất một hoạt chất hoặc một nhóm.', path: ['names'] };
const LEVEL_MESSAGE = { message: 'Cần khai mức cho ít nhất một giai đoạn.', path: ['trimester1'] };

export const createPregnancyDrugRuleRequestSchema = ruleBody.refine(hasTarget, TARGET_MESSAGE).refine(hasLevel, LEVEL_MESSAGE);
export type CreatePregnancyDrugRuleRequest = z.infer<typeof createPregnancyDrugRuleRequestSchema>;
export const updatePregnancyDrugRuleRequestSchema = ruleBody.extend({ version: z.number().int().positive() }).refine(hasTarget, TARGET_MESSAGE).refine(hasLevel, LEVEL_MESSAGE);
export type UpdatePregnancyDrugRuleRequest = z.infer<typeof updatePregnancyDrugRuleRequestSchema>;
export const pregnancyDrugVersionQuerySchema = z.object({ version: z.coerce.number().int().positive() });

/** Duyệt và kích hoạt các quy tắc mặc định đã chọn. */
export const approvePregnancyDrugRulesRequestSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'Cần chọn ít nhất một quy tắc.').max(1000),
  reviewerId: z.string().uuid({ message: 'Cần chọn người duyệt chuyên môn.' }),
  note: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
});
export type ApprovePregnancyDrugRulesRequest = z.infer<typeof approvePregnancyDrugRulesRequestSchema>;
export const approvePregnancyDrugRulesResponseSchema = z.object({ approvedCount: z.number().int() });

export const pregnancyDrugReviewersResponseSchema = z.object({ items: z.array(z.object({ id: z.string().uuid(), fullName: z.string() })) });
export type PregnancyDrugReviewersResponse = z.infer<typeof pregnancyDrugReviewersResponseSchema>;

const dateSchema = z.string().date();

/** Câu trả lời của bác sĩ ở lượt khám. `lmp` (ngày đầu kinh cuối) hoặc `gestationalDays` (tuổi thai hôm nay) tuỳ cách tính; không gửi cả hai là chưa rõ tuổi thai. */
export const savePregnancyStatusRequestSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('NONE') }),
  z.object({ status: z.literal('BREASTFEEDING') }),
  z
    .object({
      status: z.literal('PREGNANT'),
      lmp: dateSchema.optional(),
      gestationalDays: z.number().int().min(0).max(293).optional(),
      /** Giữ tuổi thai đã ghi ở lần khám trước (máy chủ tự đọc lại). */
      keepPrevious: z.boolean().optional(),
    })
    .strict(),
]);
export type SavePregnancyStatusRequest = z.infer<typeof savePregnancyStatusRequestSchema>;

export const pregnancyStatusValueSchema = z.enum(['NONE', 'PREGNANT', 'BREASTFEEDING']);
export type PregnancyStatusValue = z.infer<typeof pregnancyStatusValueSchema>;

/**
 * Kết quả kiểm thuốc cho thai phụ ở đơn NHÁP. Cảnh báo từng thuốc nằm trong `warnings` của đơn (kind `pregnancy`).
 * `subject`: đang áp cho ai; `null` là chưa biết hoặc không cần kiểm. `question`: cần hỏi người bệnh (đơn có thuốc cần kiểm mà chưa có câu trả lời).
 */
export const prescriptionPregnancyCheckSchema = z.object({
  blockEnabled: z.boolean(),
  subject: z
    .object({
      status: pregnancyStatusValueSchema,
      source: z.enum(['EPISODE', 'ANSWER']),
      gestationalDays: z.number().int().nullable(),
      /** Chỉ trả cho người có quyền xem hồ sơ thai kỳ khi lấy từ hồ sơ. */
      dueDate: z.string().nullable(),
      answeredByName: z.string().nullable(),
      answeredAt: z.string().nullable(),
    })
    .nullable(),
  question: z.object({ previous: z.object({ status: z.enum(['PREGNANT', 'BREASTFEEDING']), encounterDate: z.string() }).nullable() }).nullable(),
  /** Có bộ quy tắc mặc định nhưng phòng khám chưa duyệt dòng nào. */
  defaultRulesPending: z.boolean(),
  /** Thuốc có hoạt chất nhưng chưa có quy tắc ở giai đoạn này. */
  noRuleDrugNames: z.array(z.string()),
  unverifiedDrugNames: z.array(z.string()),
});
export type PrescriptionPregnancyCheck = z.infer<typeof prescriptionPregnancyCheckSchema>;
