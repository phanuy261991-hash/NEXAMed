import { z } from 'zod';
import { pregnancyTagSchema } from './pregnancy-episode';

/** Trang "Theo dõi thai kỳ" (gói Sản phụ khoa S3, docs/DECISIONS.md #362): thai phụ đang có hồ sơ mở, việc cần hẹn và nhật ký cuộc gọi. Không chứa lý do nguy cơ, ghi chú, kết quả. */
export const PREGNANCY_FOLLOW_UP_TABS = ['call', 'missed', 'milestone', 'due', 'all'] as const;
export const pregnancyFollowUpTabSchema = z.enum(PREGNANCY_FOLLOW_UP_TABS);
export type PregnancyFollowUpTab = z.infer<typeof pregnancyFollowUpTabSchema>;

/** OVERDUE: quá 42 tuần chưa ghi kết quả sinh; MISSED: lỡ hẹn khám; MILESTONE: mốc sàng lọc chưa có hẹn; DUE: từ 37 tuần. */
export const pregnancyTaskKindSchema = z.enum(['OVERDUE', 'MISSED', 'MILESTONE', 'DUE']);
export type PregnancyTaskKind = z.infer<typeof pregnancyTaskKindSchema>;

export const pregnancyContactResultSchema = z.enum(['REACHED', 'NO_ANSWER', 'CALL_BACK']);
export type PregnancyContactResult = z.infer<typeof pregnancyContactResultSchema>;
export const PREGNANCY_CONTACT_NOTE_MAX = 500;

export const pregnancyTaskSchema = z.object({
  kind: pregnancyTaskKindSchema,
  /** Tên mốc, chỉ có ở MILESTONE. */
  name: z.string().nullable(),
  /** Ngày hẹn đã lỡ, hạn làm mốc, hoặc ngày dự sinh. */
  on: z.string().nullable(),
});
export type PregnancyTask = z.infer<typeof pregnancyTaskSchema>;

export const pregnancyFollowUpItemSchema = z.object({
  careEpisodeId: z.string().uuid(),
  patientId: z.string().uuid(),
  patientCode: z.string(),
  patientName: z.string(),
  phone: z.string(),
  tag: pregnancyTagSchema,
  /** Việc cần hẹn, gấp nhất trước; rỗng = chưa cần gọi. */
  tasks: z.array(pregnancyTaskSchema),
  /** Hẹn khám gần nhất từ hôm nay trở đi. */
  nextVisitOn: z.string().nullable(),
  lastContact: z.object({ contactedOn: z.string(), result: pregnancyContactResultSchema, callBackOn: z.string().nullable(), byName: z.string() }).nullable(),
});
export type PregnancyFollowUpItem = z.infer<typeof pregnancyFollowUpItemSchema>;

export const listPregnancyFollowUpsQuerySchema = z.object({
  tab: pregnancyFollowUpTabSchema.default('call'),
  /** Tên (không dấu), mã bệnh nhân hoặc số điện thoại. */
  q: z.string().trim().max(100).optional(),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListPregnancyFollowUpsQuery = z.infer<typeof listPregnancyFollowUpsQuerySchema>;

export const listPregnancyFollowUpsResponseSchema = z.object({
  items: z.array(pregnancyFollowUpItemSchema),
  counts: z.object({ call: z.number().int(), missed: z.number().int(), milestone: z.number().int(), due: z.number().int(), all: z.number().int() }),
  nextOffset: z.number().int().nullable(),
});
export type ListPregnancyFollowUpsResponse = z.infer<typeof listPregnancyFollowUpsResponseSchema>;

export const pregnancyContactSchema = z.object({
  id: z.string().uuid(),
  contactedAt: z.string(),
  result: pregnancyContactResultSchema,
  callBackOn: z.string().nullable(),
  note: z.string().nullable(),
  byName: z.string(),
});
export const listPregnancyContactsResponseSchema = z.object({ items: z.array(pregnancyContactSchema) });
export type ListPregnancyContactsResponse = z.infer<typeof listPregnancyContactsResponseSchema>;

export const createPregnancyContactRequestSchema = z
  .object({
    result: pregnancyContactResultSchema,
    callBackOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    note: z.string().trim().max(PREGNANCY_CONTACT_NOTE_MAX).nullable(),
  })
  .refine((v) => (v.result === 'CALL_BACK') === (v.callBackOn !== null), { message: 'Nhập ngày gọi lại.', path: ['callBackOn'] });
export type CreatePregnancyContactRequest = z.infer<typeof createPregnancyContactRequestSchema>;
