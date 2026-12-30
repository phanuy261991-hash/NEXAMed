import { z } from 'zod';
import { withReportScope } from './branch';
import { reportAgeGroupSchema } from './report-age-group';

/**
 * Trang báo cáo "Chuyên môn" (docs/DECISIONS.md #287, danh mục báo cáo đã duyệt 05/11/2026): Cơ cấu chẩn đoán ICD-10, Dịch vụ đã dùng (dẫn sang báo cáo Doanh thu "Theo nhóm và dịch vụ" — cùng
 * số liệu, không làm trùng) và Cận lâm sàng. Quyền xem: `clinical_report.read` (mặc định chỉ quản lý phòng khám). Máy chủ tính mọi số, web chỉ hiển thị. "Lượt khám" = lượt đã HOÀN TẤT theo
 * ngày tiếp nhận giờ Việt Nam. Chẩn đoán lấy mã CHÍNH (`PRIMARY`) hiện hành của lượt khám (bản đã đính chính thay bản gốc).
 */
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const count = z.number().int();
const percent = z.number().nullable();

export const clinicalReportQuerySchema = withReportScope({ from: isoDate, to: isoDate });
export type ClinicalReportQuery = z.infer<typeof clinicalReportQuerySchema>;

const headerFields = {
  generatedAt: z.string(),
  from: isoDate,
  to: isoDate,
  branchCount: count,
};

// ---- Cơ cấu chẩn đoán ICD-10 ----

export const clinicalDiagnosisRowSchema = z.object({
  code: z.string(),
  /** Tên tiếng Việt trong danh mục ICD-10 của Bộ Y tế; rỗng khi mã không còn trong danh mục. */
  name: z.string(),
  visits: count,
  patients: count,
  /** Lượt khám mang mã này trên số lượt đã hoàn tất có chẩn đoán chính. */
  percent: percent,
});
export type ClinicalDiagnosisRow = z.infer<typeof clinicalDiagnosisRowSchema>;

export const clinicalChapterRowSchema = z.object({
  chapterCode: z.string(),
  chapterName: z.string(),
  visits: count,
  percent: percent,
});
export type ClinicalChapterRow = z.infer<typeof clinicalChapterRowSchema>;

export const clinicalDiagnosisReportSchema = z.object({
  ...headerFields,
  summary: z.object({
    /** Lượt đã hoàn tất trong kỳ. */
    completedVisits: count,
    /** Trong đó có chẩn đoán chính. */
    withDiagnosis: count,
    withoutDiagnosis: count,
    distinctCodes: count,
    /** Mã chẩn đoán nhiều nhất; `null` khi chưa có lượt nào có chẩn đoán. */
    topCode: z.string().nullable(),
    topCodeName: z.string(),
  }),
  /** Tối đa `CLINICAL_DIAGNOSIS_LIST_LIMIT` mã nhiều lượt nhất. */
  rows: z.array(clinicalDiagnosisRowSchema),
  /** Tối đa `CLINICAL_CHAPTER_LIST_LIMIT` chương ICD-10 nhiều lượt nhất. */
  chapters: z.array(clinicalChapterRowSchema),
});
export type ClinicalDiagnosisReport = z.infer<typeof clinicalDiagnosisReportSchema>;

export const CLINICAL_DIAGNOSIS_LIST_LIMIT = 50;
export const CLINICAL_CHAPTER_LIST_LIMIT = 10;

// ---- Cận lâm sàng ----

/** Nhóm dịch vụ: `OTHER` = chỉ định ngoài ghi tên tự do (không thuộc danh mục dịch vụ kỹ thuật). */
export const clinicalServiceKindSchema = z.enum(['LAB', 'IMAGING', 'FUNCTIONAL', 'PROCEDURE', 'OTHER']);
export type ClinicalServiceKind = z.infer<typeof clinicalServiceKindSchema>;

export const clinicalKindRowSchema = z.object({
  kind: clinicalServiceKindSchema,
  /** Số chỉ định (không tính dòng đã huỷ), tại phòng khám và ra ngoài. */
  ordered: count,
  inHouse: count,
  external: count,
  /** Chỉ định tại phòng khám đã được bác sĩ duyệt trả kết quả (thời gian trả tính đến lần duyệt đầu tiên). */
  completed: count,
  /** Số phút trung bình từ lúc chỉ định đến lúc trả kết quả; `null` khi chưa đo được. */
  avgMinutes: count.nullable(),
  /** Trả muộn (so với thời gian trả kết quả đặt ở dịch vụ) + đang chờ đã quá hạn. */
  overdue: count,
});
export type ClinicalKindRow = z.infer<typeof clinicalKindRowSchema>;

export const clinicalTopServiceRowSchema = z.object({
  name: z.string(),
  kind: clinicalServiceKindSchema,
  ordered: count,
  completed: count,
  avgMinutes: count.nullable(),
  overdue: count,
});
export type ClinicalTopServiceRow = z.infer<typeof clinicalTopServiceRowSchema>;

export const clinicalOverdueRowSchema = z.object({
  orderItemId: z.string().uuid(),
  encounterId: z.string().uuid(),
  patientCode: z.string(),
  patientName: z.string(),
  serviceName: z.string(),
  kind: clinicalServiceKindSchema,
  branchName: z.string(),
  orderedAt: z.string(),
  /** Thời gian trả kết quả đặt ở dịch vụ (phút). */
  turnaroundMinutes: count,
  /** Số phút đã chờ tính đến lúc xem báo cáo. */
  waitedMinutes: count,
});
export type ClinicalOverdueRow = z.infer<typeof clinicalOverdueRowSchema>;

export const clinicalParaclinicalReportSchema = z.object({
  ...headerFields,
  summary: z.object({
    ordered: count,
    inHouse: count,
    external: count,
    completed: count,
    /** Chỉ định tại phòng khám chưa trả kết quả. */
    pending: count,
    avgMinutes: count.nullable(),
    /** Đã trả muộn + đang chờ quá hạn (chỉ tính dịch vụ có đặt thời gian trả kết quả). */
    overdue: count,
    overdueOpen: count,
    lateCompleted: count,
  }),
  byKind: z.array(clinicalKindRowSchema),
  /** Tối đa `CLINICAL_TOP_SERVICE_LIMIT` dịch vụ được chỉ định nhiều nhất. */
  topServices: z.array(clinicalTopServiceRowSchema),
  /** Chỉ định đang chờ đã quá hạn, chờ lâu nhất trước, tối đa `CLINICAL_OVERDUE_LIST_LIMIT` dòng. */
  overdueItems: z.array(clinicalOverdueRowSchema),
});
export type ClinicalParaclinicalReport = z.infer<typeof clinicalParaclinicalReportSchema>;

export const CLINICAL_TOP_SERVICE_LIMIT = 15;
export const CLINICAL_OVERDUE_LIST_LIMIT = 50;

// ---- Mùa bệnh (gói Nhi N7, docs/DECISIONS.md #352) ----

/** Gom theo khối ICD-10 của Bộ Y tế (`BLOCK`, ví dụ J00-J06) hoặc từng mã bệnh (`CODE`). */
export const clinicalSeasonGroupBySchema = z.enum(['BLOCK', 'CODE']);
export type ClinicalSeasonGroupBy = z.infer<typeof clinicalSeasonGroupBySchema>;

export const clinicalSeasonQuerySchema = withReportScope({ from: isoDate, to: isoDate, ageGroup: reportAgeGroupSchema.default('ALL'), groupBy: clinicalSeasonGroupBySchema.default('BLOCK') });
export type ClinicalSeasonQuery = z.infer<typeof clinicalSeasonQuerySchema>;

const seasonCounts = {
  /** Lượt khám từng tháng, cùng thứ tự `months` của báo cáo. */
  months: z.array(count),
  /** Cùng kỳ năm trước, cùng vị trí với `months`; `null` khi chưa có số liệu năm trước. */
  previousMonths: z.array(count).nullable(),
  total: count,
  previousTotal: count.nullable(),
  /** Thay đổi so với cùng kỳ (%); `null` khi năm trước chưa có, chưa đủ kỳ hoặc bằng 0. */
  changePercent: percent,
};

export const clinicalSeasonRowSchema = z.object({ code: z.string(), name: z.string(), ...seasonCounts });
export type ClinicalSeasonRow = z.infer<typeof clinicalSeasonRowSchema>;

export const clinicalSeasonReportSchema = z.object({
  ...headerFields,
  ageGroup: reportAgeGroupSchema,
  groupBy: clinicalSeasonGroupBySchema,
  /** Các tháng `YYYY-MM` của kỳ, theo lịch Việt Nam. */
  months: z.array(z.string()),
  previous: z.object({
    from: isoDate,
    to: isoDate,
    /** `FULL` so sánh được; `PARTIAL` phòng khám bắt đầu có lượt khám giữa cùng kỳ (không tính % thay đổi); `NONE` chưa có số liệu năm trước. */
    state: z.enum(['FULL', 'PARTIAL', 'NONE']),
    /** Ngày có lượt khám hoàn tất đầu tiên trong phạm vi chi nhánh; `null` khi chưa có lượt nào. */
    firstVisitDate: isoDate.nullable(),
  }),
  summary: z.object({
    /** Lượt đã hoàn tất có chẩn đoán chính, đúng nhóm tuổi. */
    visits: count,
    previousVisits: count.nullable(),
    changePercent: percent,
    /** Lượt đã hoàn tất chưa ghi chẩn đoán chính: không nằm trong bảng. */
    withoutDiagnosis: count,
    peakMonth: z.object({ month: z.string(), visits: count }).nullable(),
    topGroup: z.object({ name: z.string(), percent: percent }).nullable(),
    /** Nhóm tăng nhiều nhất so với cùng kỳ, chỉ xét nhóm có từ `CLINICAL_SEASON_MIN_PREVIOUS` lượt ở cùng kỳ. */
    fastestGroup: z.object({ name: z.string(), changePercent: z.number() }).nullable(),
  }),
  /** Nhiều lượt nhất trước; màn hình và bản in lấy `CLINICAL_SEASON_ROW_LIMIT` nhóm, Excel lấy đủ. */
  rows: z.array(clinicalSeasonRowSchema),
  /** Các nhóm còn lại gộp một dòng; `null` khi `rows` đã đủ. */
  other: z.object({ groupCount: count, ...seasonCounts }).nullable(),
  totals: z.object(seasonCounts),
});
export type ClinicalSeasonReport = z.infer<typeof clinicalSeasonReportSchema>;

export const CLINICAL_SEASON_ROW_LIMIT = 8;
export const CLINICAL_SEASON_MIN_PREVIOUS = 10;
