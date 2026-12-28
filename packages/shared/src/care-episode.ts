import { z } from 'zod';
import { PREGNANCY_EPISODE_LIMITS, datingInputSchema, pregnancyEpisodeFields, pregnancyTagSchema } from './pregnancy-episode';

/**
 * Hồ sơ quản lý dài hạn (gói Sản phụ khoa S0, docs/DECISIONS.md #359): một hồ sơ có mở, có đóng, gom nhiều lượt khám. Dữ liệu theo BỆNH NHÂN, dùng chung cả
 * công ty. Mỗi người bệnh tối đa một hồ sơ đang mở cho mỗi loại. Loại đầu tiên: thai kỳ.
 */
export const CARE_EPISODE_KINDS = ['PREGNANCY'] as const;
export const careEpisodeKindSchema = z.enum(CARE_EPISODE_KINDS);
export type CareEpisodeKind = z.infer<typeof careEpisodeKindSchema>;

export const CARE_EPISODE_TITLE_MAX = 100;
export const CARE_EPISODE_TEXT_MAX = 500;

const dateOnlySchema = z.string().date('Ngày không hợp lệ.');
const noteSchema = z.string().trim().max(CARE_EPISODE_TEXT_MAX).optional();

export const careEpisodeSchema = z.object({
  id: z.string().uuid(),
  kind: careEpisodeKindSchema,
  title: z.string(),
  /** `YYYY-MM-DD`. */
  openedOn: z.string(),
  note: z.string().nullable(),
  /** `null` = đang mở. */
  closedOn: z.string().nullable(),
  closedByName: z.string().nullable(),
  closeNote: z.string().nullable(),
  /** Lý do của lần mở lại gần nhất. */
  reopenReason: z.string().nullable(),
  /** Số lượt khám đang gắn, mọi chi nhánh, không tính lượt đã huỷ. */
  encounterCount: z.number().int(),
  /** Trong đó số lượt đã hoàn tất (có bệnh án). */
  completedCount: z.number().int(),
  /** Phần thai kỳ (S2, #361). */
  ...pregnancyEpisodeFields,
  version: z.number().int(),
});
export type CareEpisode = z.infer<typeof careEpisodeSchema>;

/** Mới mở trước, hồ sơ đang mở đứng đầu. */
export const careEpisodeListResponseSchema = z.object({ items: z.array(careEpisodeSchema) });
export type CareEpisodeListResponse = z.infer<typeof careEpisodeListResponseSchema>;

/** Nhãn cho người chỉ có `patient.read`: tuổi thai và mức nguy cơ, không có tên hồ sơ, ngày dự sinh, lý do nguy cơ, ghi chú hay lượt khám. */
export const careEpisodeFlagsResponseSchema = z.object({ openKinds: z.array(careEpisodeKindSchema), pregnancy: pregnancyTagSchema.nullable() });
export type CareEpisodeFlagsResponse = z.infer<typeof careEpisodeFlagsResponseSchema>;

export const openCareEpisodeRequestSchema = z.object({
  kind: careEpisodeKindSchema,
  title: z.string().trim().min(1, 'Nhập tên hồ sơ.').max(CARE_EPISODE_TITLE_MAX),
  openedOn: dateOnlySchema,
  note: noteSchema,
  /** Lượt khám gắn luôn vào hồ sơ vừa mở. */
  encounterId: z.string().uuid().optional(),
  /** Cách tính ngày dự sinh; vắng = chưa xác định. */
  dating: datingInputSchema.optional(),
  /** Vắng = một thai. */
  fetusCount: z.number().int().min(PREGNANCY_EPISODE_LIMITS.fetusCount.min).max(PREGNANCY_EPISODE_LIMITS.fetusCount.max).optional(),
});
export type OpenCareEpisodeRequest = z.infer<typeof openCareEpisodeRequestSchema>;

export const reopenCareEpisodeRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Nhập lý do mở lại.').max(CARE_EPISODE_TEXT_MAX),
  version: z.number().int(),
});
export type ReopenCareEpisodeRequest = z.infer<typeof reopenCareEpisodeRequestSchema>;

export const attachCareEpisodeEncountersRequestSchema = z.object({ encounterIds: z.array(z.string().uuid()).min(1, 'Chọn ít nhất một lượt khám.').max(100) });
export type AttachCareEpisodeEncountersRequest = z.infer<typeof attachCareEpisodeEncountersRequestSchema>;

export const detachCareEpisodeEncounterRequestSchema = z.object({ encounterId: z.string().uuid() });
export type DetachCareEpisodeEncounterRequest = z.infer<typeof detachCareEpisodeEncounterRequestSchema>;
