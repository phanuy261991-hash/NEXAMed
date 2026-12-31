import { z } from 'zod';
import { screeningEntrySchema, screeningKindSchema } from './cervical-screening';
import { contraceptiveGroupSchema, contraceptiveTypeSchema, contraceptiveUseSchema, gynStaffSchema } from './contraception';
import { postpartumContextSchema } from './postpartum';
import { pregnancyContactResultSchema } from './pregnancy-follow-up';
import { procedureFormSchema, procedureStatusSchema } from './procedure-record';

/** Phụ khoa ngoài thai kỳ (gói Sản phụ khoa S7, docs/DECISIONS.md #368): số liệu gộp cho màn khám, hồ sơ bệnh nhân và trang "Theo dõi phụ khoa". */
export const gynProcedureSummarySchema = z.object({
  orderItemId: z.string(),
  encounterId: z.string(),
  serviceName: z.string(),
  form: procedureFormSchema,
  status: procedureStatusSchema,
  /** Ngày làm, hoặc ngày chỉ định khi chưa làm. */
  on: z.string(),
});
export type GynProcedureSummary = z.infer<typeof gynProcedureSummarySchema>;

export const gynCareQuerySchema = z.object({ encounterId: z.string().uuid().optional() });
/** Mọi chi nhánh xem được vì đi theo người bệnh; `procedures` là của lượt khám đang mở, vắng `encounterId` thì là các thủ thuật đã ký. */
export const gynCareResponseSchema = z.object({
  screenings: z.array(screeningEntrySchema),
  contraception: z.object({ current: contraceptiveUseSchema.nullable(), past: z.array(contraceptiveUseSchema) }),
  procedures: z.array(gynProcedureSummarySchema),
  pregnant: z.boolean(),
  /** Lần sinh trong 6 tháng gần đây, dùng cho cảnh báo tránh thai (#370). */
  postpartum: postpartumContextSchema.nullable(),
  canUpdate: z.boolean(),
  canSupport: z.boolean(),
  types: z.array(contraceptiveTypeSchema),
  /** Người tiêm được: bác sĩ, điều dưỡng đang làm. */
  staff: z.array(gynStaffSchema),
});
export type GynCareResponse = z.infer<typeof gynCareResponseSchema>;

/** Phần lễ tân thấy ở hồ sơ bệnh nhân: chỉ ngày cần hẹn, không nói vì việc gì. */
export const gynDueResponseSchema = z.object({ dueOn: z.string().nullable() });
export type GynDueResponse = z.infer<typeof gynDueResponseSchema>;

export const GYN_FOLLOW_UP_SOON_DAYS = 30;
export const GYN_TOPICS = ['SCREENING', 'CONTRACEPTION'] as const;
export const gynTopicSchema = z.enum(GYN_TOPICS);
export type GynTopic = z.infer<typeof gynTopicSchema>;
export const GYN_FOLLOW_UP_TABS = ['overdue', 'abnormal', 'soon', 'all'] as const;
export const gynFollowUpTabSchema = z.enum(GYN_FOLLOW_UP_TABS);
export type GynFollowUpTab = z.infer<typeof gynFollowUpTabSchema>;

export const exportGynFollowUpsQuerySchema = z.object({
  topic: gynTopicSchema.default('SCREENING'),
  tab: gynFollowUpTabSchema.default('overdue'),
  /** Phương pháp tầm soát hoặc nhóm tránh thai, theo `topic`. */
  kind: z.union([screeningKindSchema, z.enum(['COLPOSCOPY', 'TREATMENT']), contraceptiveGroupSchema]).optional(),
  q: z.string().trim().max(100).optional(),
});
export type ExportGynFollowUpsQuery = z.infer<typeof exportGynFollowUpsQuerySchema>;
export const listGynFollowUpsQuerySchema = exportGynFollowUpsQuerySchema.extend({
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});
export type ListGynFollowUpsQuery = z.infer<typeof listGynFollowUpsQuerySchema>;

export const gynFollowUpItemSchema = z.object({
  patientId: z.string(),
  patientCode: z.string(),
  patientName: z.string(),
  phone: z.string(),
  /** Lần gần nhất hoặc biện pháp đang dùng; `null` với người không xem được kết quả. */
  lastText: z.string().nullable(),
  lastOn: z.string().nullable(),
  /** Kết quả tầm soát; rỗng ở tab Tránh thai. */
  resultText: z.string().nullable(),
  abnormal: z.boolean(),
  taskText: z.string(),
  /** `null` = bất thường, chưa ai xác nhận việc tiếp theo. */
  dueOn: z.string().nullable(),
  /** Số ngày quá hạn; 0 = chưa quá. */
  lateBy: z.number().int(),
  /** Mũi tiêm trễ quá mức cho phép. */
  tooLate: z.boolean(),
  lastContact: z.object({ contactedOn: z.string(), result: pregnancyContactResultSchema, callBackOn: z.string().nullable(), note: z.string().nullable(), byName: z.string() }).nullable(),
});
export type GynFollowUpItem = z.infer<typeof gynFollowUpItemSchema>;

export const listGynFollowUpsResponseSchema = z.object({
  /** `true` = chỉ thấy ngày cần hẹn, hai nhóm gộp làm một. */
  restricted: z.boolean(),
  items: z.array(gynFollowUpItemSchema),
  counts: z.object({ overdue: z.number().int(), abnormal: z.number().int(), soon: z.number().int(), all: z.number().int() }),
  nextOffset: z.number().int().nullable(),
});
export type ListGynFollowUpsResponse = z.infer<typeof listGynFollowUpsResponseSchema>;
