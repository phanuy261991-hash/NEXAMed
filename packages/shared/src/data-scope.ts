import { z } from 'zod';

/**
 * Phạm vi dữ liệu (Data Scope) — xem .claude/docs/security-audit.md.
 * Khớp 1-1 với enum DataScope trong apps/api/prisma/schema.prisma.
 * Không có mức "branch" ở v1 — xem docs/DECISIONS.md #013.
 * `created` (docs/DECISIONS.md #323): CHỈ dùng cho `appointment.read/update/cancel` — chỉ xem chi tiết lịch hẹn do chính mình tạo,
 * lịch người khác tạo chỉ hiện ô bận. Có hiệu lực khi công tắc `appointmentCreatorScopeEnabled` BẬT; TẮT thì coi như `global`.
 */
export const DATA_SCOPES = ['none', 'created', 'personal', 'department', 'global'] as const;

export const dataScopeSchema = z.enum(DATA_SCOPES);

export type DataScope = z.infer<typeof dataScopeSchema>;

/** Quyền được phép gán phạm vi `created` (#323). Máy chủ chặn gán cho quyền khác; web có bản sao riêng (web chỉ import kiểu từ shared). */
export const CREATED_SCOPE_PERMISSION_KEYS: ReadonlySet<string> = new Set(['appointment.read', 'appointment.update', 'appointment.cancel']);
