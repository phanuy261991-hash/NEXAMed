import { z } from 'zod';

/** Phần dùng chung của các danh mục có bộ quy tắc mặc định phải duyệt: Thuốc cho thai phụ (docs/DECISIONS.md #364) và Liều trẻ em (#366). */
export const ruleTierSchema = z.enum(['DEFAULT', 'CLINIC']);
export type RuleTier = z.infer<typeof ruleTierSchema>;

/** Quy tắc mặc định đã duyệt; `null` là chờ duyệt (chưa áp dụng) hoặc quy tắc phòng khám. */
export const ruleApprovalSchema = z.object({ at: z.string(), reviewerName: z.string(), note: z.string().nullable() }).nullable();

export const ruleVersionQuerySchema = z.object({ version: z.coerce.number().int().positive() });

/** Duyệt và kích hoạt các quy tắc mặc định đã chọn. */
export const approveDefaultRulesRequestSchema = z.object({
  ids: z.array(z.string().uuid()).min(1, 'Cần chọn ít nhất một quy tắc.').max(1000),
  reviewerId: z.string().uuid({ message: 'Cần chọn người duyệt chuyên môn.' }),
  note: z
    .string()
    .trim()
    .max(500)
    .nullish()
    .transform((v) => v || null),
});
export type ApproveDefaultRulesRequest = z.infer<typeof approveDefaultRulesRequestSchema>;
export const approveDefaultRulesResponseSchema = z.object({ approvedCount: z.number().int() });

export const ruleReviewersResponseSchema = z.object({ items: z.array(z.object({ id: z.string().uuid(), fullName: z.string() })) });
export type RuleReviewersResponse = z.infer<typeof ruleReviewersResponseSchema>;
