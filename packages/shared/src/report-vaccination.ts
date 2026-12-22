import { z } from 'zod';
import { withReportScope } from './branch';
import { vaccinationNotGivenReasonSchema } from './vaccination-order';
import { vaccinationReactionSchema } from './vaccination-record';

/**
 * Trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344, mockup đã duyệt 22/12/2026): Mũi đã tiêm, Sổ tiêm chi tiết, Không tiêm và phản ứng, Gói và mũi đến hạn. Quyền `vaccination_report.read`
 * (mặc định chỉ quản lý phòng khám), chỉ mở khi công ty bật gói "Tiêm chủng". Chỉ tính mũi tiêm TẠI phòng khám (không tính mũi ghi "tiêm nơi khác"); bản đính chính thay bản gốc.
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int();
const money = z.number().int();
const percent = z.number().nullable();

export const vaccinationReportKindSchema = z.enum(['PACK', 'SINGLE']);
export type VaccinationReportKind = z.infer<typeof vaccinationReportKindSchema>;

const periodFields = { from: isoDate, to: isoDate };

/** Bộ lọc của tab "Mũi đã tiêm" và "Không tiêm và phản ứng". */
export const vaccinationReportQuerySchema = withReportScope({ ...periodFields, vaccineId: z.string().uuid().optional() });
export type VaccinationReportQuery = z.infer<typeof vaccinationReportQuerySchema>;

const registerFilterFields = {
  ...periodFields,
  vaccineId: z.string().uuid().optional(),
  kind: vaccinationReportKindSchema.optional(),
  /** Tìm theo số lô, tên (không dấu) hoặc mã bệnh nhân. */
  q: z.string().trim().max(100).optional(),
};
export const vaccinationRegisterQuerySchema = withReportScope({
  ...registerFilterFields,
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type VaccinationRegisterQuery = z.infer<typeof vaccinationRegisterQuerySchema>;
export const vaccinationRegisterExportQuerySchema = withReportScope(registerFilterFields);
export type VaccinationRegisterExportQuery = z.infer<typeof vaccinationRegisterExportQuerySchema>;

/** "Mũi cần gọi": cả hai, chỉ quá hạn, hoặc chỉ mũi đến hạn trong 30 ngày tới. */
export const vaccinationDueFilterSchema = z.enum(['ALL', 'OVERDUE', 'UPCOMING']);
export type VaccinationDueFilter = z.infer<typeof vaccinationDueFilterSchema>;
export const vaccinationPacksQuerySchema = withReportScope({ ...periodFields, due: vaccinationDueFilterSchema.default('ALL') });
export type VaccinationPacksQuery = z.infer<typeof vaccinationPacksQuerySchema>;

const headerFields = { generatedAt: z.string(), from: isoDate, to: isoDate, branchCount: count };

// ---- Vắc-xin cho ô lọc ----

export const vaccinationReportVaccinesSchema = z.object({ items: z.array(z.object({ id: z.string().uuid(), name: z.string() })) });
export type VaccinationReportVaccines = z.infer<typeof vaccinationReportVaccinesSchema>;

// ---- Mũi đã tiêm ----

export const vaccinationAgeGroupSchema = z.enum(['UNDER_2M', 'M2_TO_12M', 'M12_TO_24M', 'Y2_TO_5Y', 'Y6_TO_17Y', 'FROM_18Y']);
export type VaccinationAgeGroup = z.infer<typeof vaccinationAgeGroupSchema>;

const doseSplit = { pack: count, single: count, total: count };

export const vaccinationDoseReportSchema = z.object({
  ...headerFields,
  summary: z.object({
    ...doseSplit,
    /** Số người khác nhau được tiêm trong kỳ. */
    patients: count,
    previousTotal: count,
    /** % thay đổi so với kỳ liền trước; `null` khi kỳ trước không có mũi nào. */
    changePercent: percent,
    packPercent: percent,
    singlePercent: percent,
    dosesPerPatient: z.number().nullable(),
  }),
  byVaccine: z.array(z.object({ vaccineId: z.string().uuid(), vaccineName: z.string(), dose1: count, dose2: count, dose3: count, dose4Plus: count, ...doseSplit })),
  /** Luôn đủ 6 nhóm. Người tiêm qua mốc tuổi trong kỳ được đếm ở từng nhóm, nên cộng cột "Người tiêm" có thể lớn hơn `summary.patients`. */
  byAge: z.array(z.object({ group: vaccinationAgeGroupSchema, patients: count, doses: count, percent })),
  byBranch: z.array(z.object({ branchId: z.string().uuid(), branchName: z.string(), ...doseSplit })),
});
export type VaccinationDoseReport = z.infer<typeof vaccinationDoseReportSchema>;

// ---- Sổ tiêm chi tiết ----

export const vaccinationRegisterRowSchema = z.object({
  recordId: z.string().uuid(),
  administeredAt: z.string(),
  patientId: z.string().uuid(),
  patientCode: z.string(),
  patientName: z.string(),
  patientDob: isoDate,
  vaccineName: z.string(),
  doseNo: count,
  productName: z.string().nullable(),
  batchNo: z.string().nullable(),
  expiryDate: isoDate.nullable(),
  kind: vaccinationReportKindSchema,
  nurseName: z.string().nullable(),
  branchName: z.string(),
  /** `null` = chưa hoàn thành theo dõi sau tiêm. */
  reaction: vaccinationReactionSchema.nullable(),
});
export type VaccinationRegisterRow = z.infer<typeof vaccinationRegisterRowSchema>;

export const vaccinationRegisterResponseSchema = z.object({
  items: z.array(vaccinationRegisterRowSchema),
  nextCursor: z.string().nullable(),
  total: count,
  generatedAt: z.string(),
  branchCount: count,
});
export type VaccinationRegisterResponse = z.infer<typeof vaccinationRegisterResponseSchema>;

// ---- Không tiêm và phản ứng ----

/** Tiền của một mũi không tiêm: chờ hoàn, đã hoàn, trả về gói (mũi trong gói) hoặc chưa thu tiền. */
export const vaccinationNotGivenMoneySchema = z.enum(['PENDING', 'REFUNDED', 'RETURNED_TO_PACK', 'NOT_COLLECTED']);
export type VaccinationNotGivenMoney = z.infer<typeof vaccinationNotGivenMoneySchema>;

const patientFields = { patientId: z.string().uuid(), patientCode: z.string(), patientName: z.string() };

export const vaccinationNotGivenReportSchema = z.object({
  ...headerFields,
  summary: z.object({
    notGiven: count,
    /** Trên số mũi đã được xử lý trong kỳ (đã tiêm + không tiêm). */
    notGivenPercent: percent,
    pendingRefundAmount: money,
    pendingRefundCount: count,
    administered: count,
    mild: count,
    mildPercent: percent,
    severe: count,
    severePercent: percent,
    earlyLeave: count,
  }),
  reasons: z.array(z.object({ reason: vaccinationNotGivenReasonSchema, ...doseSplit })),
  /** `reaction = null` là "Đang theo dõi". */
  reactions: z.array(z.object({ reaction: vaccinationReactionSchema.nullable(), doses: count, percent })),
  /** Mới nhất trước, tối đa `VACCINATION_REPORT_LIST_LIMIT` dòng. */
  notGivenItems: z.array(
    z.object({
      orderItemId: z.string().uuid(),
      date: isoDate,
      ...patientFields,
      vaccineName: z.string(),
      doseNo: count,
      kind: vaccinationReportKindSchema,
      reason: vaccinationNotGivenReasonSchema,
      note: z.string().nullable(),
      money: vaccinationNotGivenMoneySchema,
      amount: money.nullable(),
      branchName: z.string(),
    }),
  ),
  /** Phản ứng nhẹ và cần xử lý, mới nhất trước, tối đa `VACCINATION_REPORT_LIST_LIMIT` dòng. */
  reactionItems: z.array(
    z.object({
      recordId: z.string().uuid(),
      date: isoDate,
      ...patientFields,
      vaccineName: z.string(),
      doseNo: count,
      batchNo: z.string().nullable(),
      reaction: vaccinationReactionSchema,
      note: z.string().nullable(),
      branchName: z.string(),
    }),
  ),
});
export type VaccinationNotGivenReport = z.infer<typeof vaccinationNotGivenReportSchema>;

// ---- Gói và mũi đến hạn ----

export const vaccinationPackReportSchema = z.object({
  ...headerFields,
  /** Hôm nay (giờ Việt Nam) — mốc tính quá hạn/đến hạn; không phụ thuộc kỳ báo cáo. */
  today: isoDate,
  dueUntil: isoDate,
  summary: z.object({ packs: count, amount: money, doses: count, given: count, remaining: count, overdue: count, upcoming: count }),
  packs: z.array(z.object({ name: z.string(), packs: count, amount: money, doses: count, given: count, remaining: count })),
  /** Tổng số mũi khớp bộ lọc "Mũi cần gọi" (có thể lớn hơn số dòng trả về). */
  dueTotal: count,
  /** Quá hạn lâu nhất trước, tối đa `VACCINATION_REPORT_LIST_LIMIT` dòng. */
  dueItems: z.array(
    z.object({
      packItemId: z.string().uuid(),
      ...patientFields,
      patientDob: isoDate,
      guardianName: z.string().nullable(),
      phone: z.string(),
      vaccineName: z.string(),
      doseNo: count,
      packName: z.string(),
      plannedDate: isoDate,
      /** Âm = quá hạn, 0 = hôm nay, dương = còn n ngày. */
      daysLeft: count,
      appointmentDate: isoDate.nullable(),
      branchName: z.string(),
    }),
  ),
});
export type VaccinationPackReport = z.infer<typeof vaccinationPackReportSchema>;

export const VACCINATION_REPORT_LIST_LIMIT = 2000;
export const VACCINATION_DUE_SOON_DAYS = 30;
