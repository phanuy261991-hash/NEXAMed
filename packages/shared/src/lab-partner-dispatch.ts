import { z } from 'zod';
import { screeningKindSchema, screeningResultSchema } from './cervical-screening';
import { paraclinicalResultValueViewSchema } from './paraclinical-result';

/**
 * "Gửi mẫu đối tác" — hàng đợi gửi mẫu xét nghiệm cho đối tác (docs/DECISIONS.md #291, mockup đã duyệt 06/11/2026).
 * Luồng: dịch vụ xét nghiệm cấu hình "Gửi đối tác" → mẫu đã lấy vào "Chờ gửi" → chọn đối tác, hệ thống áp ĐÚNG giá trả của cặp (dịch vụ × đối tác) và chụp lại → "Đã gửi, chờ kết quả".
 * Giá trả là giá vốn, khách không được thấy: các trường `amount`/`unitCost` chỉ có số khi người xem được phép (`technical_service.update` hoặc `supplier_debt.read`), còn lại là `null`.
 */

export const labPartnerOptionSchema = z.object({
  supplierId: z.string().uuid(),
  supplierCode: z.string(),
  supplierName: z.string(),
  /** Đối tác mặc định của dịch vụ. */
  isDefault: z.boolean(),
  /** Giá trả của cặp (dịch vụ × đối tác); `null` khi người xem không có quyền thấy giá vốn. */
  amount: z.number().int().nonnegative().nullable(),
});
export type LabPartnerOption = z.infer<typeof labPartnerOptionSchema>;

export const labPartnerQueueCountsSchema = z.object({
  pending: z.number().int().nonnegative(),
  sent: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  /** Trong "Đã có kết quả": số mẫu đã nhận PDF nhưng bác sĩ CHƯA duyệt — hiện làm chấm số ở menu cho người có quyền duyệt. */
  awaitingApproval: z.number().int().nonnegative(),
});
export type LabPartnerQueueCounts = z.infer<typeof labPartnerQueueCountsSchema>;

export const listLabPartnerQueueQuerySchema = z.object({
  /** Lọc theo đối tác (tab "Đã gửi"). */
  supplierId: z.string().uuid().optional(),
  /** Tìm theo tên/mã bệnh nhân, mã ống, mã phiếu chỉ định, tên dịch vụ. */
  q: z.string().trim().min(1).max(100).optional(),
});
export type ListLabPartnerQueueQuery = z.infer<typeof listLabPartnerQueueQuerySchema>;

/** Dòng "Chờ gửi": mẫu đã lấy của dịch vụ "Gửi đối tác", chưa có đợt gửi đang hiệu lực. */
export const labPartnerPendingRowSchema = z.object({
  itemId: z.string().uuid(),
  orderNo: z.string(),
  patientId: z.string().uuid(),
  patientName: z.string(),
  patientCode: z.string(),
  serviceCode: z.string(),
  serviceName: z.string(),
  specimenName: z.string().nullable(),
  /** Mã ống mẫu (SID) in trên tem. */
  tubeSid: z.string().nullable(),
  collectedAt: z.string().nullable(),
  collectedByName: z.string().nullable(),
  /** Đối tác đã cấu hình giá cho dịch vụ (đối tác mặc định xếp đầu). Rỗng = dịch vụ chưa có đối tác nào. */
  options: z.array(labPartnerOptionSchema),
});
export type LabPartnerPendingRow = z.infer<typeof labPartnerPendingRowSchema>;

export const listLabPartnerPendingResponseSchema = z.object({
  items: z.array(labPartnerPendingRowSchema),
  counts: labPartnerQueueCountsSchema,
  /** Người xem có được thấy giá trả (giá vốn) hay không — web ẩn cột giá khi `false`. */
  costVisible: z.boolean(),
});
export type ListLabPartnerPendingResponse = z.infer<typeof listLabPartnerPendingResponseSchema>;

/** Dòng "Đã gửi, chờ kết quả". */
export const labPartnerSentRowSchema = z.object({
  itemId: z.string().uuid(),
  dispatchId: z.string().uuid(),
  dispatchNo: z.string(),
  supplierId: z.string().uuid(),
  supplierName: z.string(),
  orderNo: z.string(),
  patientId: z.string().uuid(),
  patientName: z.string(),
  patientCode: z.string(),
  serviceName: z.string(),
  tubeSid: z.string().nullable(),
  sentAt: z.string(),
  sentByName: z.string().nullable(),
  /** Hạn trả kết quả = giờ gửi + "Thời gian trả kết quả" của dịch vụ; `null` khi dịch vụ chưa đặt. */
  dueAt: z.string().nullable(),
  overdue: z.boolean(),
  /** Giá trả đã chụp lúc gửi; `null` khi người xem không có quyền thấy giá vốn. */
  unitCost: z.number().int().nonnegative().nullable(),
});
export type LabPartnerSentRow = z.infer<typeof labPartnerSentRowSchema>;

export const listLabPartnerSentResponseSchema = z.object({
  items: z.array(labPartnerSentRowSchema),
  counts: labPartnerQueueCountsSchema,
  costVisible: z.boolean(),
});
export type ListLabPartnerSentResponse = z.infer<typeof listLabPartnerSentResponseSchema>;

/** Gửi mẫu đi: MỘT đối tác nhận nhiều mẫu (một đợt). Muốn gửi cho nhiều đối tác thì gọi nhiều lần. */
export const sendLabPartnerSamplesRequestSchema = z.object({
  supplierId: z.string().uuid(),
  itemIds: z.array(z.string().uuid()).min(1).max(100),
  /** Giờ gửi thực tế (ghi bù được); bỏ trống = bây giờ. Không được ở tương lai và không trước giờ lấy mẫu. */
  sentAt: z.string().datetime().optional(),
  note: z.string().trim().max(1000).optional(),
});
export type SendLabPartnerSamplesRequest = z.infer<typeof sendLabPartnerSamplesRequestSchema>;

export const sendLabPartnerSamplesResponseSchema = z.object({
  dispatchId: z.string().uuid(),
  dispatchNo: z.string(),
  supplierId: z.string().uuid(),
  supplierName: z.string(),
  sentAt: z.string(),
  items: z.array(
    z.object({
      itemId: z.string().uuid(),
      /** Giá trả đã chụp; `null` khi người gửi không có quyền thấy giá vốn (giá vẫn được áp và lưu). */
      unitCost: z.number().int().nonnegative().nullable(),
      dueAt: z.string().nullable(),
    }),
  ),
});
export type SendLabPartnerSamplesResponse = z.infer<typeof sendLabPartnerSamplesResponseSchema>;

// ---- Nhận kết quả PDF từ đối tác, đối tác không nhận, bác sĩ duyệt (docs/DECISIONS.md #291 bổ sung 5) ----

/** Tệp kết quả của đối tác: PDF, tối đa 10 MB; một tệp gắn được cho NHIỀU dịch vụ của cùng đối tác trong một lần nhận. */
export const LAB_PARTNER_RESULT_MAX_BYTES = 10 * 1024 * 1024;

/** Nội dung kèm theo tệp (multipart: trường `file` là PDF, trường `data` là JSON của schema này). */
export const receiveLabPartnerResultRequestSchema = z.object({
  /** Các dòng gửi mẫu (`itemId` của hàng đợi "Đã gửi") mà tệp này là kết quả; phải cùng một đối tác. */
  itemIds: z.array(z.string().uuid()).min(1).max(100),
  /** Giờ nhận thực tế (ghi bù được); bỏ trống = bây giờ. Không ở tương lai, không trước giờ gửi. */
  receivedAt: z.string().datetime().optional(),
  note: z.string().trim().max(1000).optional(),
});
export type ReceiveLabPartnerResultRequest = z.infer<typeof receiveLabPartnerResultRequestSchema>;

export const receiveLabPartnerResultResponseSchema = z.object({
  receivedCount: z.number().int().positive(),
  supplierName: z.string(),
  fileName: z.string(),
  receivedAt: z.string(),
});
export type ReceiveLabPartnerResultResponse = z.infer<typeof receiveLabPartnerResultResponseSchema>;

/** Đối tác không nhận mẫu: mẫu về "Chờ gửi" để chọn đối tác khác, lần gửi này giữ làm lịch sử và không tính tiền. */
export const rejectLabPartnerItemRequestSchema = z.object({ reason: z.string().trim().min(2).max(500) });
export type RejectLabPartnerItemRequest = z.infer<typeof rejectLabPartnerItemRequestSchema>;

/**
 * Số chỉ số người nhận kết quả gõ từ PDF của đối tác (docs/DECISIONS.md #316, tuỳ chọn): mỗi dòng một chỉ số của danh mục phòng khám; `valueText` trống/`null` = để trống chỉ số đó.
 * Chỉ gửi các dòng cần lưu — chỉ số không có mặt trong danh sách giữ nguyên giá trị đã lưu.
 */
export const labPartnerIndicatorValueInputSchema = z.object({
  indicatorId: z.string().uuid(),
  valueText: z.string().trim().max(200).nullable(),
});
export type LabPartnerIndicatorValueInput = z.infer<typeof labPartnerIndicatorValueInputSchema>;

export const saveLabPartnerIndicatorsRequestSchema = z.object({ values: z.array(labPartnerIndicatorValueInputSchema).max(200) });
export type SaveLabPartnerIndicatorsRequest = z.infer<typeof saveLabPartnerIndicatorsRequestSchema>;

/** Bác sĩ duyệt kết quả đối tác (ký); nhận xét/kết luận là tuỳ chọn; `values` là số chỉ số bác sĩ sửa lại cho khớp PDF (cùng khuôn lưu chỉ số), ghi trước khi ký. */
export const approveLabPartnerResultRequestSchema = z.object({
  conclusionText: z.string().trim().max(2000).optional(),
  values: z.array(labPartnerIndicatorValueInputSchema).max(200).optional(),
  /** Bắt buộc `true` khi `isFetal` (#363). */
  noFetalSexConfirmed: z.boolean().optional(),
  /** Bắt buộc khi dịch vụ có phân loại tầm soát (#368). */
  screening: screeningResultSchema.optional(),
});
export type ApproveLabPartnerResultRequest = z.infer<typeof approveLabPartnerResultRequestSchema>;

/**
 * Bảng chỉ số của MỘT dịch vụ đã nhận kết quả đối tác: danh sách chỉ số của danh mục phòng khám kèm khoảng tham chiếu chọn theo giới tính × tuổi bệnh nhân, giá trị đã lưu và cờ ↑ ↓.
 * `editable` = chưa duyệt (đã duyệt là bản ký, chỉ đọc). Dịch vụ chưa khai chỉ số nào thì `indicators` rỗng — kết quả vẫn duyệt bằng PDF.
 */
export const labPartnerIndicatorSheetSchema = z.object({
  itemId: z.string().uuid(),
  serviceName: z.string(),
  editable: z.boolean(),
  indicators: z.array(paraclinicalResultValueViewSchema),
  /** Người nhập số lần gần nhất và giờ lưu; `null` khi chưa ai nhập. */
  enteredByName: z.string().nullable(),
  enteredAt: z.string().nullable(),
  screeningKind: screeningKindSchema.nullable(),
  screening: screeningResultSchema.nullable(),
});
export type LabPartnerIndicatorSheet = z.infer<typeof labPartnerIndicatorSheetSchema>;

/** Tóm tắt cột "Chỉ số" ở danh sách "Đã có kết quả": `total` = số chỉ số của danh mục, `filled` = số chỉ số đã có giá trị. */
export const labPartnerIndicatorSummarySchema = z.object({ total: z.number().int().nonnegative(), filled: z.number().int().nonnegative() });
export type LabPartnerIndicatorSummary = z.infer<typeof labPartnerIndicatorSummarySchema>;

/** Trả lại kỹ thuật viên (sai tệp, thiếu trang): bỏ kết quả đã nhận, mẫu về "Đã gửi chờ kết quả", đảo bút toán công nợ. Chỉ khi chưa duyệt. */
export const returnLabPartnerResultRequestSchema = z.object({ reason: z.string().trim().min(2).max(500) });
export type ReturnLabPartnerResultRequest = z.infer<typeof returnLabPartnerResultRequestSchema>;

export const labPartnerApprovalSchema = z.enum(['PENDING', 'APPROVED']);
export type LabPartnerApproval = z.infer<typeof labPartnerApprovalSchema>;

/** Dòng "Đã có kết quả": mẫu đã nhận kết quả PDF; `approval` cho biết bác sĩ đã duyệt chưa. */
export const labPartnerDoneRowSchema = z.object({
  itemId: z.string().uuid(),
  dispatchId: z.string().uuid(),
  dispatchNo: z.string(),
  supplierId: z.string().uuid(),
  supplierName: z.string(),
  orderNo: z.string(),
  patientId: z.string().uuid(),
  patientName: z.string(),
  patientCode: z.string(),
  serviceName: z.string(),
  tubeSid: z.string().nullable(),
  sentAt: z.string(),
  receivedAt: z.string(),
  receivedByName: z.string().nullable(),
  /** Hạn trả (giờ gửi + thời gian trả của dịch vụ); `null` khi dịch vụ chưa đặt. */
  dueAt: z.string().nullable(),
  /** Nhận sau hạn trả. */
  late: z.boolean(),
  /** Giá trả đã chụp lúc gửi (= số đã ghi nợ); `null` khi người xem không có quyền thấy giá vốn. */
  unitCost: z.number().int().nonnegative().nullable(),
  approval: labPartnerApprovalSchema,
  approvedAt: z.string().nullable(),
  approvedByName: z.string().nullable(),
  conclusionText: z.string().nullable(),
  fileName: z.string(),
  /** Đường dẫn ký có hạn tới tệp PDF (60 phút). */
  fileUrl: z.string(),
  /** Kết quả về thai (NIPT...): phải xác nhận tệp không ghi giới tính thai mới duyệt được (#363). */
  isFetal: z.boolean(),
  /** Số chỉ số đã nhập từ PDF (xem `labPartnerIndicatorSummarySchema`). */
  indicators: labPartnerIndicatorSummarySchema,
});
export type LabPartnerDoneRow = z.infer<typeof labPartnerDoneRowSchema>;

export const listLabPartnerDoneResponseSchema = z.object({
  items: z.array(labPartnerDoneRowSchema),
  counts: labPartnerQueueCountsSchema,
  costVisible: z.boolean(),
});
export type ListLabPartnerDoneResponse = z.infer<typeof listLabPartnerDoneResponseSchema>;

/**
 * Kết quả đối tác CHỜ BÁC SĨ DUYỆT (docs/DECISIONS.md #291 bổ sung 6): dùng cho khối trong màn khám (`encounterId`) và Tổng quan bác sĩ (`mine`: chỉ lượt khám của chính bác sĩ gọi).
 * Không có bộ lọc = mọi kết quả chờ duyệt của chi nhánh đang làm việc.
 */
export const listLabPartnerAwaitingQuerySchema = z.object({
  encounterId: z.string().uuid().optional(),
  mine: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});
export type ListLabPartnerAwaitingQuery = z.infer<typeof listLabPartnerAwaitingQuerySchema>;

export const listLabPartnerAwaitingResponseSchema = z.object({
  items: z.array(labPartnerDoneRowSchema),
  costVisible: z.boolean(),
});
export type ListLabPartnerAwaitingResponse = z.infer<typeof listLabPartnerAwaitingResponseSchema>;

/**
 * Bảng kê mẫu xét nghiệm gửi đối tác (docs/DECISIONS.md #291 GĐ4) — theo MỘT đối tác (= nhà cung cấp), CHUNG cả công ty (như công nợ NCC: hiện đủ dòng của mọi chi nhánh).
 * `basis`: tính kỳ theo ngày NHẬN kết quả (mặc định, khớp ngày ghi nợ) hoặc ngày GỬI; dòng chưa có ngày nhận luôn rơi theo ngày gửi.
 */
export const labPartnerStatementBasisSchema = z.enum(['RECEIVED', 'SENT']);
export type LabPartnerStatementBasisValue = z.infer<typeof labPartnerStatementBasisSchema>;

export const labPartnerStatementStatusFilterSchema = z.enum(['ALL', 'DONE', 'WAITING', 'LATE', 'REJECTED']);

const statementDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const labPartnerStatementQuerySchema = z.object({
  basis: labPartnerStatementBasisSchema.default('RECEIVED'),
  from: statementDateSchema.optional(),
  to: statementDateSchema.optional(),
  status: labPartnerStatementStatusFilterSchema.default('ALL'),
});
export type LabPartnerStatementQuery = z.infer<typeof labPartnerStatementQuerySchema>;

export const labPartnerStatementRowSchema = z.object({
  itemId: z.string().uuid(),
  dispatchNo: z.string(),
  tubeSid: z.string().nullable(),
  patientName: z.string(),
  patientCode: z.string(),
  serviceName: z.string(),
  sentAt: z.string(),
  receivedAt: z.string().nullable(),
  /** Thời gian trả thực tế (phút) — chỉ có khi đã nhận kết quả. */
  turnaroundMinutes: z.number().int().nonnegative().nullable(),
  state: z.enum(['DONE', 'WAITING', 'REJECTED']),
  /** Nhận sau hạn trả, hoặc còn chờ mà quá hạn. */
  late: z.boolean(),
  /** Giá trả đã chụp lúc gửi. Dòng "Không nhận" hiện 0 vì lần đó không tính tiền. */
  amount: z.number().int().nonnegative(),
  /** Chi nhánh gửi mẫu — chỉ để hiện khi công ty có từ 2 chi nhánh. */
  branchName: z.string().nullable(),
  rejectReason: z.string().nullable(),
});
export type LabPartnerStatementRow = z.infer<typeof labPartnerStatementRowSchema>;

export const labPartnerStatementSummarySchema = z.object({
  doneCount: z.number().int().nonnegative(),
  /** Cộng giá trả các mẫu đã có kết quả = số phát sinh công nợ của kỳ. */
  doneAmount: z.number().int().nonnegative(),
  waitingCount: z.number().int().nonnegative(),
  /** Dự kiến — chưa ghi nợ. */
  waitingAmount: z.number().int().nonnegative(),
  rejectedCount: z.number().int().nonnegative(),
  lateCount: z.number().int().nonnegative(),
  /**
   * Số dư công nợ theo sổ trong cùng khoảng ngày (theo ngày chứng từ). Dương = còn nợ đối tác. Luôn có: đầu kỳ + phát sinh − đã thanh toán = cuối kỳ.
   * `periodPaid` = tiền đã thanh toán thật (phiếu chi); `periodAccrued` = mọi biến động còn lại (ghi nợ xét nghiệm, đảo nợ, điều chỉnh) nên có thể âm.
   */
  openingBalance: z.number().int(),
  periodAccrued: z.number().int(),
  periodPaid: z.number().int().nonnegative(),
  closingBalance: z.number().int(),
});
export type LabPartnerStatementSummary = z.infer<typeof labPartnerStatementSummarySchema>;

export const labPartnerStatementResponseSchema = z.object({
  supplier: z.object({ code: z.string(), name: z.string() }),
  items: z.array(labPartnerStatementRowSchema),
  summary: labPartnerStatementSummarySchema,
  /** `true` khi kỳ có nhiều hơn số dòng tối đa trả về — bảng chỉ có phần đầu. */
  truncated: z.boolean(),
});
export type LabPartnerStatementResponse = z.infer<typeof labPartnerStatementResponseSchema>;

/** Số dòng tối đa của một bảng kê (màn hình, Excel, in). */
export const LAB_PARTNER_STATEMENT_MAX_ROWS = 5000;

/** Mẫu đang chờ kết quả của MỘT đối tác (mọi thời điểm) — hiện ở dải số trên trang chi tiết đối tác. */
export const labPartnerPendingSummarySchema = z.object({
  waitingCount: z.number().int().nonnegative(),
  waitingAmount: z.number().int().nonnegative(),
});
export type LabPartnerPendingSummary = z.infer<typeof labPartnerPendingSummarySchema>;
