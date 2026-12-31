import { z } from 'zod';
import { withReportScope } from './branch';
import { SCREENING_METHODS } from './cervical-screening';

/**
 * Trang báo cáo "Sản phụ khoa" (gói Sản phụ khoa S9, docs/DECISIONS.md #370): Thai phụ, Chất lượng theo dõi, Phụ khoa, Gói thai sản. Quyền `obgyn_report.read`; tab Gói thai sản có tiền nên cần
 * THÊM `revenue_report.read`. Danh sách có tên chỉ nêu mức nguy cơ và ngày hẹn, không nêu lý do, kết quả tầm soát hay cách thai kỳ kết thúc ngoài sinh.
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int();
const money = z.number().int();

/** Số dòng tối đa của một danh sách trên màn hình và bản in; nhiều hơn thì xuất Excel. */
export const OBGYN_REPORT_LIST_LIMIT = 500;
export const OBGYN_DUE_SOON_DAYS = 30;
export const LOW_BIRTH_WEIGHT_GRAM = 2500;

export const obgynSnapshotQuerySchema = withReportScope({});
export type ObgynSnapshotQuery = z.infer<typeof obgynSnapshotQuerySchema>;
export const obgynPeriodQuerySchema = withReportScope({ from: isoDate, to: isoDate });
export type ObgynPeriodQuery = z.infer<typeof obgynPeriodQuerySchema>;

const headerFields = { generatedAt: z.string(), /** Báo cáo tính đến hôm nay thì hai ngày bằng nhau. */ from: isoDate, to: isoDate, branchCount: count };
const patientFields = { patientId: z.string().uuid(), patientCode: z.string(), patientName: z.string(), phone: z.string(), branchName: z.string() };

// ---- Thai phụ ----

export const obgynPregnancyListKindSchema = z.enum(['ALL', 'HIGH_RISK', 'OVERDUE', 'DUE_SOON']);
export type ObgynPregnancyListKind = z.infer<typeof obgynPregnancyListKindSchema>;
/** `month` là tháng dự sinh, `NONE` = chưa có ngày dự sinh. */
export const obgynPregnancyListQuerySchema = withReportScope({ kind: obgynPregnancyListKindSchema.default('ALL'), month: z.string().regex(/^(\d{4}-\d{2}|NONE)$/).optional() });
export type ObgynPregnancyListQuery = z.infer<typeof obgynPregnancyListQuerySchema>;

const pregnancyCounts = { total: count, highRisk: count, overdue: count };
export const obgynPregnancyReportSchema = z.object({
  ...headerFields,
  summary: z.object({ ...pregnancyCounts, dueSoon: count }),
  months: z.array(z.object({ month: z.string().nullable(), ...pregnancyCounts })),
});
export type ObgynPregnancyReport = z.infer<typeof obgynPregnancyReportSchema>;

export const obgynPregnancyRowSchema = z.object({
  ...patientFields,
  careEpisodeId: z.string().uuid(),
  dueOn: isoDate.nullable(),
  gestationalDays: count.nullable(),
  highRisk: z.boolean(),
  /** Ngày hẹn khám gần nhất. */
  plannedOn: isoDate.nullable(),
  /** 0 = không quá hẹn. */
  overdueDays: count,
});
export type ObgynPregnancyRow = z.infer<typeof obgynPregnancyRowSchema>;
export const obgynPregnancyListSchema = z.object({ ...headerFields, items: z.array(obgynPregnancyRowSchema), total: count });
export type ObgynPregnancyList = z.infer<typeof obgynPregnancyListSchema>;

// ---- Chất lượng theo dõi ----

export const obgynQualityReportSchema = z.object({
  ...headerFields,
  summary: z.object({ ended: count, births: count, fullMilestones: count, postpartumReturn: count }),
  /** `eligible` = số ca sinh có tuổi thai đã tới mốc. */
  milestones: z.array(z.object({ key: z.string(), name: z.string(), done: count, eligible: count })),
  deliveries: z.array(z.object({ code: z.string().nullable(), name: z.string(), count })),
  preterm: count,
  lowBirthWeight: count,
});
export type ObgynQualityReport = z.infer<typeof obgynQualityReportSchema>;

// ---- Phụ khoa ----

export const obgynProcedureKindSchema = z.enum(['IUD_INSERT', 'IUD_REMOVE', 'IMPLANT_INSERT', 'IMPLANT_REMOVE', 'COLPOSCOPY', 'CERVICAL_TREATMENT', 'OTHER', 'INJECTION']);
export type ObgynProcedureKind = z.infer<typeof obgynProcedureKindSchema>;
export const OBGYN_PROCEDURE_LABELS: Record<ObgynProcedureKind, string> = {
  IUD_INSERT: 'Đặt vòng',
  IUD_REMOVE: 'Tháo vòng',
  IMPLANT_INSERT: 'Cấy que',
  IMPLANT_REMOVE: 'Tháo que',
  COLPOSCOPY: 'Soi, sinh thiết',
  CERVICAL_TREATMENT: 'Điều trị cổ tử cung',
  OTHER: 'Thủ thuật khác',
  INJECTION: 'Tiêm thuốc tránh thai',
};
export const obgynGynecologyReportSchema = z.object({
  ...headerFields,
  /** `overdue` tính đến hôm nay, không theo kỳ. `procedures` không gồm mũi tiêm. */
  summary: z.object({ screened: count, abnormal: count, overdue: count, procedures: count }),
  screenings: z.array(z.object({ method: z.enum(SCREENING_METHODS), count, abnormal: count })),
  procedures: z.array(z.object({ kind: obgynProcedureKindSchema, count })),
});
export type ObgynGynecologyReport = z.infer<typeof obgynGynecologyReportSchema>;

export const obgynScreeningOverdueRowSchema = z.object({ ...patientFields, method: z.enum(SCREENING_METHODS), performedOn: isoDate, dueOn: isoDate, overdueDays: count });
export type ObgynScreeningOverdueRow = z.infer<typeof obgynScreeningOverdueRowSchema>;
export const obgynScreeningOverdueListSchema = z.object({ ...headerFields, items: z.array(obgynScreeningOverdueRowSchema), total: count });
export type ObgynScreeningOverdueList = z.infer<typeof obgynScreeningOverdueListSchema>;

// ---- Gói thai sản ----

const packFields = {
  /** Trong kỳ. */
  sold: count,
  collected: money,
  refunded: money,
  /** Mọi gói còn hiệu lực ở cuối kỳ, kể cả gói bán trước kỳ. */
  usedTurns: count,
  totalTurns: count,
  remaining: money,
};
export const obgynPackReportSchema = z.object({ ...headerFields, summary: z.object(packFields), packs: z.array(z.object({ name: z.string(), ...packFields })) });
export type ObgynPackReport = z.infer<typeof obgynPackReportSchema>;
