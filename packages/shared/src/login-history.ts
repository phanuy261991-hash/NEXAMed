import { z } from 'zod';

/**
 * Lịch sử đăng nhập của một tài khoản (docs/DECISIONS.md #306 bổ sung, mockup chốt 27/11/2026). Nguồn là nhật ký kiểm toán (`auth.login_success`, `auth.login_failed`,
 * `auth.account_locked_permanently`, `auth.account_unlocked_by_trusted_device`). Địa chỉ máy là `null` khi hệ thống không đọc được IP thật (cổng Docker che IP).
 */
export const LOGIN_HISTORY_ADMIN_PAGE_SIZE = 50;
export const LOGIN_HISTORY_OWN_LIMIT = 10;

export const loginHistoryResultSchema = z.enum(['SUCCESS', 'FAILED', 'LOCKED', 'UNLOCKED_TRUSTED_DEVICE']);
export type LoginHistoryResult = z.infer<typeof loginHistoryResultSchema>;

export const loginHistoryItemSchema = z.object({
  id: z.string().uuid(),
  occurredAt: z.string(),
  result: loginHistoryResultSchema,
  ip: z.string().nullable(),
  /** "Chrome 142 · Windows"; `null` khi không nhận ra trình duyệt. */
  browser: z.string().nullable(),
});
export type LoginHistoryItem = z.infer<typeof loginHistoryItemSchema>;

export const listLoginHistoryQuerySchema = z.object({
  /** `failed` = chỉ các lần thất bại (sai mật khẩu và bị khoá). */
  filter: z.enum(['all', 'failed']).default('all'),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
});
export type ListLoginHistoryQuery = z.infer<typeof listLoginHistoryQuerySchema>;

export const loginHistoryLastSuccessSchema = z.object({ occurredAt: z.string(), ip: z.string().nullable(), browser: z.string().nullable() });

export const loginHistoryResponseSchema = z.object({
  items: z.array(loginHistoryItemSchema),
  nextCursor: z.string().uuid().nullable(),
  counts: z.object({ all: z.number().int(), failed: z.number().int() }),
  lastSuccess: loginHistoryLastSuccessSchema.nullable(),
  /** Số lần thất bại trong 7 ngày gần nhất. */
  failedLast7Days: z.number().int(),
});
export type LoginHistoryResponse = z.infer<typeof loginHistoryResponseSchema>;
