import { z } from 'zod';
import { catalogImportPreviewShape } from './drug-catalog-import';
import { ruleApprovalSchema, ruleTierSchema } from './default-rule';
import { ageDays, checkDoseRule, clearContraindicatedDose, doseAgeBoundSchema, doseRuleShape, drugDoseRuleItemSchema } from './drug-dose-rule';

/**
 * Liều trẻ em theo hoạt chất (docs/DECISIONS.md #366), CHUNG cả công ty. Áp cho người dưới 16 tuổi, với thuốc chưa có quy tắc liều riêng (#334).
 * `names` là ĐÚNG bộ hoạt chất của thuốc; thuốc phối hợp khai thêm `basisName` là hoạt chất dùng để tính liều.
 */
export const INGREDIENT_DOSE_MAX_AGE = { value: 16, unit: 'YEAR' } as const;
export const INGREDIENT_DOSE_MAX_INGREDIENTS = 10;
export const INGREDIENT_DOSE_IMPORT_MAX_ROWS = 2000;
const SOURCE_MAX = 2000;

const ruleBody = z.object({
  ...doseRuleShape,
  ageTo: doseAgeBoundSchema,
  names: z
    .array(z.string().trim().min(1).max(300))
    .min(1, 'Cần chọn hoạt chất.')
    .max(INGREDIENT_DOSE_MAX_INGREDIENTS)
    .transform((list) => [...new Map(list.map((n) => [n.toLocaleLowerCase('vi'), n])).values()]),
  basisName: z.string().trim().min(1, 'Cần chọn hoạt chất tính liều.').max(300),
  source: z.string().trim().min(1, 'Cần nhập nguồn.').max(SOURCE_MAX),
});
type RuleBody = z.infer<typeof ruleBody>;

function check(r: RuleBody, ctx: z.RefinementCtx): void {
  checkDoseRule(r, ctx);
  if (ageDays(r.ageTo) > ageDays(INGREDIENT_DOSE_MAX_AGE)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Tuổi “đến” tối đa 16 tuổi.', path: ['ageTo'] });
  if (!r.names.includes(r.basisName)) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Hoạt chất tính liều phải nằm trong các hoạt chất đã chọn.', path: ['basisName'] });
}

export const createIngredientDoseRuleRequestSchema = ruleBody.superRefine(check).transform(clearContraindicatedDose);
export type CreateIngredientDoseRuleRequest = z.infer<typeof createIngredientDoseRuleRequestSchema>;
export const updateIngredientDoseRuleRequestSchema = ruleBody.extend({ version: z.number().int().positive() }).superRefine(check).transform(clearContraindicatedDose);
export type UpdateIngredientDoseRuleRequest = z.infer<typeof updateIngredientDoseRuleRequestSchema>;

export const ingredientDoseRuleItemSchema = drugDoseRuleItemSchema.omit({ sortOrder: true, label: true }).extend({
  tier: ruleTierSchema,
  /** Bản quy tắc, chỉ có ở quy tắc mặc định. */
  sourceVersion: z.string().nullable(),
  ageTo: doseAgeBoundSchema,
  names: z.array(z.string()),
  basisName: z.string(),
  source: z.string(),
  approval: ruleApprovalSchema,
  version: z.number().int(),
});
export type IngredientDoseRuleItem = z.infer<typeof ingredientDoseRuleItemSchema>;
export const listIngredientDoseRulesResponseSchema = z.object({ items: z.array(ingredientDoseRuleItemSchema) });
export type ListIngredientDoseRulesResponse = z.infer<typeof listIngredientDoseRulesResponseSchema>;

export const ingredientDoseImportRowSchema = z.object({
  rowNumber: z.number().int(),
  rule: ingredientDoseRuleItemSchema.pick({ names: true, basisName: true, ageFrom: true, ageTo: true, kind: true, doseLow: true, doseHigh: true, dosesPerDayMax: true }),
  /** Dòng "Đã có sẵn": quy tắc đang có là mặc định hay của phòng khám. */
  matchedTier: ruleTierSchema.optional(),
});
export type IngredientDoseImportRow = z.infer<typeof ingredientDoseImportRowSchema>;
export const ingredientDoseImportPreviewResponseSchema = z.object({
  validRows: z.array(ingredientDoseImportRowSchema),
  duplicateRows: z.array(ingredientDoseImportRowSchema),
  ...catalogImportPreviewShape,
});
export type IngredientDoseImportPreviewResponse = z.infer<typeof ingredientDoseImportPreviewResponseSchema>;
