import { z } from 'zod';
import { abdominalGirthSchema, fundalHeightSchema, prePregnancyWeightSchema, urineProteinSchema } from './antenatal-exam';
import { invoiceStatusSchema } from './billing';
import { maternityPackOptOutReasonSchema } from './maternity-pack';
import { patientAllergenItemSchema, patientConditionItemSchema, patientFamilyHistoryItemSchema } from './patient';
import { prescriptionKindSchema } from './business-code';
import { encounterInsuranceBadgeSchema, encounterInsuranceSchema, insuranceCardChoiceSchema } from './insurance-card';
import { pregnancyTagSchema } from './pregnancy-episode';
import { prescriptionResponseSchema } from './prescription';
import { specialtyIdSchema } from './specialty';

/**
 * Lượt khám + Tiếp nhận (Sprint 3, phần 1: REC-01→03) — xem .claude/docs/clinical-workflow.md
 * mục "Tiếp nhận (check-in)", .claude/docs/data-model.md mục "encounter"/"vital_sign".
 */
export const ENCOUNTER_STATUSES = ['SCHEDULED', 'CHECKED_IN', 'IN_CONSULTATION', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const;
export const encounterStatusSchema = z.enum(ENCOUNTER_STATUSES);
export type EncounterStatus = z.infer<typeof encounterStatusSchema>;

/** Prefix mã hiển thị `encounter_no` (Lượt Khám) — cùng khuôn `patient_code`/`booking_code`. */
export const ENCOUNTER_NO_PREFIX = 'LK';

/**
 * Chỉ số sinh hiệu — dùng chung cho lúc "tiếp nhận" (cả 2 luồng, mọi trường tuỳ chọn, không bắt
 * buộc ít nhất 1 như `recordVitalSignRequestSchema` bên dưới, vì cả biểu mẫu tiếp nhận cũng đã
 * tuỳ chọn) và cho endpoint ghi/bổ sung sinh hiệu độc lập (REC-02/03, dành cho lúc khám sau này bổ
 * sung nếu lúc tiếp nhận thiếu). `temperatureC` là độ C thập phân (ví dụ 37.5) — DB lưu
 * `temperature_deci_c` (phần mười độ, số nguyên) theo .claude/docs/data-model.md, quy đổi ở tầng
 * service (`apps/api`), không quy đổi ở Zod schema này.
 */
const intakeVitalSignFieldsSchema = z.object({
  pulse: z.number().int().min(0).max(300).optional(),
  temperatureC: z.number().min(30).max(45).optional(),
  bpSystolic: z.number().int().min(0).max(300).optional(),
  bpDiastolic: z.number().int().min(0).max(200).optional(),
  respiratoryRate: z.number().int().min(0).max(120).optional(),
  spo2: z.number().int().min(0).max(100).optional(),
  weightGram: z.number().int().min(0).max(300_000).optional(),
  heightMm: z.number().int().min(0).max(2_500).optional(),
  // Vòng đầu (mm) — gói Nhi N1 (#330); máy chủ chỉ nhận ở chi nhánh loại Nhi.
  headCircumferenceMm: z.number().int().min(1).max(800).optional(),
  // Khám thai (gói Sản phụ khoa S3, #362); máy chủ chỉ nhận ở lượt loại Sản phụ khoa.
  urineProtein: urineProteinSchema.optional(),
  fundalHeightMm: fundalHeightSchema.optional(),
  abdominalGirthMm: abdominalGirthSchema.optional(),
});

/**
 * Trường "Thông tin tiếp nhận" mở rộng (thiết kế lại theo mockup đã duyệt) — dùng chung cho cả
 * `checkInRequestSchema`/`registerReceptionRequestSchema`. `receptionTypeCode` (Loại tiếp nhận)/
 * `examFormCode` (Hình thức khám) bắt buộc (category `RECEPTION_TYPE`/`EXAM_FORM`).
 * `isPriority`/`priorityReasonCode` (Ưu tiên khám — category `PRIORITY_REASON`, bắt buộc CHỈ khi
 * `isPriority=true`, ràng buộc ở `.superRefine()` bên dưới). "Chỉ định dịch vụ khám" tách riêng
 * thành `services[]` (docs/DECISIONS.md #080) — xem `encounterServiceItemInputSchema`.
 */
const intakeExtendedFieldsSchema = z.object({
  /** Chuyên khoa của lượt khám (#359): vắng = máy chủ tự chọn theo loại chi nhánh đang bật, tuổi và giới. */
  specialty: specialtyIdSchema.optional(),
  receptionTypeCode: z.string().min(1),
  examFormCode: z.string().min(1),
  isPriority: z.boolean().default(false),
  priorityReasonCode: z.string().optional(),
  /**
   * Thẻ BHYT dùng cho lượt khám (S2-04, #243): vắng = máy chủ tự gợi ý thẻ còn hiệu lực mới nhất, `null` = "Không dùng
   * thẻ" (tự chi trả), uuid = đúng thẻ đó (phải thuộc bệnh nhân). Công tắc "Áp dụng BHYT" tắt thì bị bỏ qua.
   */
  insuranceCardId: insuranceCardChoiceSchema,
  /**
   * "Thanh toán sau" (Thu ngân cơ bản, Sprint 5/6) — ý nghĩa thật đã ghi nhận từ #080: `true` =
   * lượt khám được PHÉP vào Hàng đợi khám dù phiếu thu chưa "Đã thu". Chỉ có hiệu lực khi
   * `tenant_setting.deferred_payment_enabled=true` (server tự AND lại 2 điều kiện lúc gate — xem
   * `EncounterService.startConsultation`); web tự ẩn hẳn checkbox này khi tính năng tắt ở cấp
   * phòng khám, luôn gửi `false`. Mặc định `false` (không phải mặc định cho nợ).
   */
  allowsDeferredPayment: z.boolean().default(false),
});

/**
 * "Chỉ định dịch vụ khám" (docs/DECISIONS.md #080) — 1 lượt khám cho phép NHIỀU dịch vụ (đảo
 * ngược #052 điểm 6, khi đó cố ý làm phẳng "Loại giá dịch vụ" để tránh dựng "Price Book"). Web
 * chọn Loại khám (category `EXAM_TYPE`) → lọc `prices[]` của mục đó (bảng `exam_type_price`, #079)
 * còn hiệu lực hôm nay → "Loại giá dịch vụ" chỉ hiện đúng các mức đã cấu hình, "Đơn vị"/"Đơn giá"
 * tự điền theo dòng giá đã chọn. `priceTypeCode`/`unitCode`/`examTypePrice` NULLABLE — dịch vụ
 * chưa được cấu hình đơn giá hiệu lực vẫn thêm được (mục này chỉ lưu để hiển thị, KHÔNG tính viện
 * phí/xuất hoá đơn — ngoài phạm vi v1, CLAUDE.md). Mọi field SNAPSHOT tại thời điểm thêm, không
 * JOIN lại lúc đọc — cùng tinh thần `insuranceSnapshot`.
 */
export const encounterServiceItemInputSchema = z.object({
  examTypeCode: z.string().min(1),
  examTypeName: z.string().min(1),
  priceTypeCode: z.string().optional(),
  unitCode: z.string().optional(),
  examTypePrice: z.number().int().nonnegative().optional(),
  quantity: z.number().int().positive().default(1),
  /** Dịch vụ có trong gói thai sản nhưng chọn thu lẻ (#369): bắt buộc lý do, không trừ lượt. */
  packOptOutReason: maternityPackOptOutReasonSchema.optional(),
});
export type EncounterServiceItemInput = z.infer<typeof encounterServiceItemInputSchema>;

export const encounterServiceItemSchema = encounterServiceItemInputSchema.omit({ packOptOutReason: true }).extend({ id: z.string().uuid() });
export type EncounterServiceItem = z.infer<typeof encounterServiceItemSchema>;

const intakeServiceFieldsSchema = z.object({
  services: z.array(encounterServiceItemInputSchema).min(1, 'Cần chỉ định ít nhất 1 dịch vụ khám.'),
});

/** Bắt buộc `priorityReasonCode` khi `isPriority=true` — dùng chung cho cả 2 request schema bên dưới. */
function requirePriorityReasonWhenPriority(data: { isPriority: boolean; priorityReasonCode?: string }, ctx: z.RefinementCtx) {
  if (data.isPriority && !data.priorityReasonCode) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['priorityReasonCode'],
      message: 'Đã chọn "Ưu tiên khám" thì bắt buộc chọn lý do ưu tiên.',
    });
  }
}

/**
 * "Hàng đợi ảo" (#064) — khu vực Điều phối Bác sĩ/Khoa, dùng chung cho cả `checkInRequestSchema`
 * lẫn `registerReceptionRequestSchema`. Chọn "đích danh bác sĩ" (`doctorId`) — server tự suy
 * `departmentId` từ hồ sơ bác sĩ, KHÔNG dùng `departmentId` client gửi cho nhánh này (xem
 * `DoctorDirectoryPort.getDoctorDepartmentId`). Chọn "theo Khoa" (`departmentId`, chưa rõ bác sĩ)
 * — `doctorId` để trống, lượt khám rơi vào hàng chờ chung của Khoa đó. Bắt buộc có ÍT NHẤT một
 * trong hai trường.
 */
const intakeRoutingFieldsSchema = z.object({
  doctorId: z.string().uuid().optional(),
  departmentId: z.string().uuid().optional(),
});

/** Bắt buộc có ÍT NHẤT một trong `doctorId`/`departmentId` — dùng chung cho cả 2 request schema bên dưới. */
function requireDoctorOrDepartment(data: { doctorId?: string; departmentId?: string }, ctx: z.RefinementCtx) {
  if (data.doctorId === undefined && data.departmentId === undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['doctorId'],
      message: 'Phải chọn bác sĩ cụ thể hoặc chọn Khoa.',
    });
  }
}

/**
 * Check-in (`POST /reception/check-in`) — `patientId` đã resolve xong ở web TRƯỚC khi gọi (chọn
 * từ danh sách trùng SĐT, tìm kiếm, hoặc tạo mới qua `POST /patients` riêng — xem
 * docs/DECISIONS.md). `version` là version hiện tại của `appointment` (optimistic locking, cùng
 * quy ước `cancelAppointmentRequestSchema`). Dùng chung 1 biểu mẫu với "Tiếp nhận bệnh nhân"
 * (`docs/DECISIONS.md` #044) — web hiển thị dạng popup trên panel Lịch hẹn thay vì dialog tối
 * giản trước đây, nên nhận thêm đúng các trường loại khám/nguồn khách/sinh hiệu như
 * `registerReceptionRequestSchema`.
 */
export const checkInRequestSchema = z
  .object({
    appointmentId: z.string().uuid(),
    patientId: z.string().uuid(),
    version: z.number().int(),
    chiefComplaint: z.string().optional(),
    patientSourceCode: z.string().optional(),
  })
  .merge(intakeVitalSignFieldsSchema)
  .merge(intakeExtendedFieldsSchema)
  .merge(intakeServiceFieldsSchema)
  .merge(intakeRoutingFieldsSchema)
  .superRefine(requirePriorityReasonWhenPriority)
  .superRefine(requireDoctorOrDepartment);
export type CheckInRequest = z.infer<typeof checkInRequestSchema>;

/**
 * "Tiếp nhận bệnh nhân" (`POST /reception/direct`) — khách đến thẳng phòng khám, KHÔNG qua đặt
 * lịch trước, KHÔNG tạo `appointment` (khác hẳn hướng đã bác bỏ "tạo appointment+encounter cùng
 * lúc" — xem Context trong plan). Tạo thẳng `encounter` với `appointmentId=null`. `patientId` đã
 * resolve xong ở web (giống `checkInRequestSchema`). "Chỉ định dịch vụ khám" là `services[]`
 * (docs/DECISIONS.md #080, xem `encounterServiceItemInputSchema`). `patientSourceCode` (category
 * `PATIENT_SOURCE`) tuỳ chọn. Chỉ số sinh hiệu (tuỳ chọn) nhập cùng lúc — thiếu thì bác sĩ tự bổ
 * sung ở form phiếu khám sau (`docs/DECISIONS.md` #044).
 */
export const registerReceptionRequestSchema = z
  .object({
    patientId: z.string().uuid(),
    checkedInAt: z.string(),
    chiefComplaint: z.string().optional(),
    patientSourceCode: z.string().optional(),
  })
  .merge(intakeVitalSignFieldsSchema)
  .merge(intakeExtendedFieldsSchema)
  .merge(intakeServiceFieldsSchema)
  .merge(intakeRoutingFieldsSchema)
  .superRefine(requirePriorityReasonWhenPriority)
  .superRefine(requireDoctorOrDepartment);
export type RegisterReceptionRequest = z.infer<typeof registerReceptionRequestSchema>;

/** "Bắt đầu khám" — CHECKED_IN → IN_CONSULTATION. `version` là version của `encounter`. */
export const startConsultationRequestSchema = z.object({ version: z.number().int() });
export type StartConsultationRequest = z.infer<typeof startConsultationRequestSchema>;

/**
 * "Khách bỏ về" — `CHECKED_IN → CANCELLED`, và từ #085 cả `IN_CONSULTATION → CANCELLED` (khách bỏ
 * về giữa chừng sau khi bác sĩ đã nhận ca). Bắt buộc lý do (.claude/docs/clinical-workflow.md).
 *
 * Phiếu thu đi kèm được xử lý trong CÙNG transaction: `UNPAID → CANCELLED`; `PAID` giữ nguyên và
 * chờ hoàn tiền riêng qua `POST /billing/invoices/:encounterId/refund` (quyền `invoice.refund`).
 */
export const cancelEncounterRequestSchema = z.object({
  cancelReason: z.string().min(1),
  version: z.number().int(),
});
export type CancelEncounterRequest = z.infer<typeof cancelEncounterRequestSchema>;

/**
 * #085 "Trả về hàng chờ" — `IN_CONSULTATION → CHECKED_IN`, đồng thời nhả `doctorId` về `null` để
 * lượt khám quay lại hàng chờ chung Khoa cho bác sĩ khác nhận ("Hàng đợi ảo" #064). Dùng khi bác
 * sĩ nhận nhầm ca của người khác hoặc bận đột xuất — KHÁC hẳn "Khách bỏ về" (khách vẫn đang chờ
 * khám, không huỷ gì). Không có lý do bắt buộc: đây là thao tác điều phối nội bộ, không đóng ca,
 * không đụng tiền — vết đã đủ ở `audit_log`.
 */
export const releaseEncounterRequestSchema = z.object({ version: z.number().int() });
export type ReleaseEncounterRequest = z.infer<typeof releaseEncounterRequestSchema>;

/**
 * "Trung tâm Điều phối Tiếp nhận" — lễ tân đổi bác sĩ/Khoa phụ trách một lượt khám còn
 * `CHECKED_IN` (chưa vào khám — đã hỏi và chốt qua mockup, không áp dụng cho `IN_CONSULTATION`).
 * Cùng ràng buộc "đích danh bác sĩ hoặc theo Khoa" đã dùng ở Tiếp nhận (`intakeRoutingFieldsSchema`).
 */
export const reassignEncounterRequestSchema = z
  .object({ version: z.number().int() })
  .merge(intakeRoutingFieldsSchema)
  .superRefine(requireDoctorOrDepartment);
export type ReassignEncounterRequest = z.infer<typeof reassignEncounterRequestSchema>;

export const encounterSummarySchema = z.object({
  id: z.string().uuid(),
  encounterNo: z.string(),
  /** "Số lưu trữ" (#269) — cấp lúc "Hoàn tất khám"; `null` với lượt chưa hoàn tất hoặc hoàn tất trước khi có tính năng. */
  archiveNo: z.string().nullable(),
  patientId: z.string().uuid(),
  /** "Hàng đợi ảo" (#064) — `null` khi lượt khám còn trong hàng chờ chung Khoa, chưa được bác sĩ nào nhận. */
  doctorId: z.string().uuid().nullable(),
  departmentId: z.string().uuid(),
  appointmentId: z.string().uuid().nullable(),
  status: encounterStatusSchema,
  specialty: z.string(),
  /** Hồ sơ quản lý dài hạn đang gắn (#359); tên và ghi chú chỉ có ở `/patients/:id/care-episodes`. */
  careEpisodeId: z.string().uuid().nullable(),
  checkedInAt: z.string(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  chiefComplaint: z.string().nullable(),
  /** Loại khám (snapshot `reference_catalog` category `EXAM_TYPE` lúc tiếp nhận, #052). */
  examTypeName: z.string().nullable(),
  /** Loại tiếp nhận — mã tham chiếu `reference_catalog` category `RECEPTION_TYPE` (vd `KHAM_MOI`=Khám mới, `TAI_KHAM`=Tái khám). Không có cột tên snapshot (khác `examTypeName`) — web tự resolve tên hiển thị qua `GET /reference-catalog/RECEPTION_TYPE`. Hiện ở banner màn khám cạnh SĐT (báo bác sĩ biết khám mới hay tái khám). */
  receptionTypeCode: z.string().nullable(),
  version: z.number().int(),
});
export type EncounterSummary = z.infer<typeof encounterSummarySchema>;

/**
 * Ghi/bổ sung sinh hiệu độc lập (REC-02/03, `POST /reception/encounters/:encounterId/vital-signs`)
 * — dùng khi lúc tiếp nhận chưa nhập hoặc cần bổ sung thêm sau (ví dụ lúc khám). Cùng bộ trường
 * `intakeVitalSignFieldsSchema` nhưng bắt buộc có ÍT NHẤT một chỉ số (không cho lưu bản ghi rỗng)
 * — khác lúc tiếp nhận (cả biểu mẫu đã tuỳ chọn, không cần ràng buộc riêng cho phần sinh hiệu).
 */
export const recordVitalSignRequestSchema = intakeVitalSignFieldsSchema.extend({ /** Lưu ở hồ sơ thai kỳ lượt khám đang gắn. */ prePregnancyWeightGram: prePregnancyWeightSchema.optional() }).refine(
  ({ prePregnancyWeightGram: _prePregnancy, ...vitals }) => Object.values(vitals).some((v) => v !== undefined),
  { message: 'Phải nhập ít nhất một chỉ số sinh hiệu.' },
);
export type RecordVitalSignRequest = z.infer<typeof recordVitalSignRequestSchema>;

/**
 * Cảnh báo ngoài ngưỡng (REC-03) — CHỈ cảnh báo, không bao giờ chặn lưu (xem
 * packages/core/src/vital-sign/vital-sign-thresholds.ts, docs/DECISIONS.md). `kind`
 * phân biệt "ngoài ngưỡng sinh lý theo tuổi" (`out_of_range`) và "giá trị phi lý — nghi nhập nhầm
 * đơn vị" (`implausible`, chỉ áp cho cân nặng/chiều cao — không làm percentile tăng trưởng).
 */
export const vitalSignWarningSchema = z.object({
  field: z.string(),
  kind: z.enum(['out_of_range', 'implausible']),
  message: z.string(),
});
export type VitalSignWarning = z.infer<typeof vitalSignWarningSchema>;

export const vitalSignResponseSchema = z.object({
  id: z.string().uuid(),
  encounterId: z.string().uuid(),
  pulse: z.number().int().nullable(),
  temperatureC: z.number().nullable(),
  bpSystolic: z.number().int().nullable(),
  bpDiastolic: z.number().int().nullable(),
  respiratoryRate: z.number().int().nullable(),
  spo2: z.number().int().nullable(),
  weightGram: z.number().int().nullable(),
  heightMm: z.number().int().nullable(),
  headCircumferenceMm: z.number().int().nullable(),
  urineProtein: urineProteinSchema.nullable(),
  fundalHeightMm: z.number().int().nullable(),
  abdominalGirthMm: z.number().int().nullable(),
  measuredAt: z.string(),
  warnings: z.array(vitalSignWarningSchema),
});
export type VitalSignResponse = z.infer<typeof vitalSignResponseSchema>;

/**
 * `GET /encounters/patient-clinical-summary` — trang "Hồ sơ bệnh nhân" (dải KPI + bảng "Sinh hiệu
 * theo lượt khám"). Rút gọn hơn `vitalSignResponseSchema` — KHÔNG có `warnings` (không cần cảnh báo
 * ngưỡng ở màn hình tổng quan, chỉ ở lúc ghi/xem TRỰC TIẾP một lượt khám).
 */
export const patientVitalSignHistoryItemSchema = z.object({
  id: z.string().uuid(),
  encounterId: z.string().uuid(),
  measuredAt: z.string(),
  weightGram: z.number().int().nullable(),
  heightMm: z.number().int().nullable(),
  headCircumferenceMm: z.number().int().nullable(),
  bpSystolic: z.number().int().nullable(),
  bpDiastolic: z.number().int().nullable(),
  temperatureC: z.number().nullable(),
  pulse: z.number().int().nullable(),
  spo2: z.number().int().nullable(),
});
export type PatientVitalSignHistoryItem = z.infer<typeof patientVitalSignHistoryItemSchema>;

/**
 * `totalCompletedVisits`/`lastCompletedVisitAt` CHỈ tính lượt `status='COMPLETED'` (chốt qua
 * `AskUserQuestion` — đúng nghĩa "lượt khám" thật, không tính lịch hẹn chưa tới/đã huỷ/không tới).
 * `recentVitalSigns` KHÔNG lọc theo trạng thái lượt khám (sinh hiệu có thể đã đo dù ca chưa hoàn
 * tất), sắp mới nhất trước, giới hạn 5 dòng.
 */
export const patientClinicalSummaryResponseSchema = z.object({
  totalCompletedVisits: z.number().int(),
  lastCompletedVisitAt: z.string().nullable(),
  recentVitalSigns: z.array(patientVitalSignHistoryItemSchema),
});
export type PatientClinicalSummaryResponse = z.infer<typeof patientClinicalSummaryResponseSchema>;

/**
 * "Diễn biến" ở màn khám (docs/DECISIONS.md #317, tab Sinh hiệu): sinh hiệu theo THỜI GIAN của bệnh nhân qua mọi lượt khám còn hiệu lực (không tính lượt đã huỷ/không đến), mọi chi nhánh, mới nhất trước.
 * `ranges` là dải bình thường để tô biểu đồ — `null` với bệnh nhân dưới 13 tuổi hoặc chưa biết tuổi (không đánh giá Cao/Thấp, chờ gói Nhi khoa).
 */
export const patientVitalTrendItemSchema = patientVitalSignHistoryItemSchema.extend({
  encounterNo: z.string().nullable(),
  doctorName: z.string().nullable(),
});
export type PatientVitalTrendItem = z.infer<typeof patientVitalTrendItemSchema>;

export const vitalReferenceRangeSchema = z.object({ low: z.number().nullable(), high: z.number().nullable() });
export const patientVitalTrendResponseSchema = z.object({
  items: z.array(patientVitalTrendItemSchema),
  ageYears: z.number().int().nullable(),
  ranges: z
    .object({
      pulse: vitalReferenceRangeSchema,
      temperatureC: vitalReferenceRangeSchema,
      spo2: vitalReferenceRangeSchema,
      bpSystolic: vitalReferenceRangeSchema,
      bpDiastolic: vitalReferenceRangeSchema,
    })
    .nullable(),
});
export type PatientVitalTrendResponse = z.infer<typeof patientVitalTrendResponseSchema>;

/** Ghi nhật ký "In biểu đồ diễn biến" (chỉ đếm số biểu đồ, không chứa giá trị). */
export const recordPatientProgressPrintRequestSchema = z.object({
  kind: z.enum(['LAB', 'VITALS', 'GROWTH']),
  count: z.number().int().min(1).max(50),
});
export type RecordPatientProgressPrintRequest = z.infer<typeof recordPatientProgressPrintRequestSchema>;

export const patientClinicalSummaryQuerySchema = z.object({
  patientId: z.string().uuid(),
});
export type PatientClinicalSummaryQuery = z.infer<typeof patientClinicalSummaryQuerySchema>;

/**
 * "Xuất bệnh án PDF" (S6-06, ADM-05) — `patientId` ở query (không nhạy cảm, chỉ là tham chiếu),
 * `reason` BẮT BUỘC ở BODY (không phải query string) — `.claude/docs/security-audit.md`: "không
 * đưa PII/PHI vào... URL/query string"; lý do xuất do nhân viên gõ tay có thể vô tình chứa tên/chẩn
 * đoán bệnh nhân, không đặt lên URL (sẽ vào access log/lịch sử trình duyệt).
 */
export const exportPatientMedicalRecordQuerySchema = z.object({
  patientId: z.string().uuid(),
});
export type ExportPatientMedicalRecordQuery = z.infer<typeof exportPatientMedicalRecordQuerySchema>;

export const exportPatientMedicalRecordRequestSchema = z.object({
  // Cắt khoảng trắng TRƯỚC khi kiểm: lý do toàn dấu cách không phải là lý do (giao diện đã chặn, máy chủ không được tin giao diện). Dùng chung cho "Xuất toàn bộ bệnh án" và "In bộ hồ sơ" một lượt khám (#269).
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do xuất bệnh án'),
});
export type ExportPatientMedicalRecordRequest = z.infer<typeof exportPatientMedicalRecordRequestSchema>;

const exportDaySchema = z.string().date('Ngày không hợp lệ').optional();
/** "Xuất toàn bộ bệnh án" (#354): khoảng ngày khám theo giờ Việt Nam, tính cả hai đầu; bỏ trống = không giới hạn phía đó. */
export const exportAllMedicalRecordsRequestSchema = exportPatientMedicalRecordRequestSchema
  .extend({ from: exportDaySchema, to: exportDaySchema })
  .refine((v) => !v.from || !v.to || v.from <= v.to, { path: ['to'], message: 'Đến ngày phải từ Từ ngày trở đi' });
export type ExportAllMedicalRecordsRequest = z.infer<typeof exportAllMedicalRecordsRequestSchema>;

/**
 * Danh sách Tiếp nhận (`GET /reception/list`) — CHỈ hồ sơ ĐÃ được tiếp nhận (đã có `encounter`),
 * theo dõi trạng thái từ lúc vào tới lúc khám xong trong ngày: "Đã tiếp nhận" (`CHECKED_IN`) →
 * "Đang khám" (`IN_CONSULTATION`) → "Đã khám xong" (`COMPLETED`); `CANCELLED` ("bỏ về") cũng hiện
 * để lễ tân biết. KHÔNG gồm lịch hẹn `SCHEDULED` chưa tới — check-in một lịch hẹn thực hiện từ
 * panel chi tiết Lịch hẹn (`AppointmentDetailPanel.tsx`), không phải từ trang này (đã hỏi và chốt
 * lại với chủ dự án — xem docs/DECISIONS.md). "Chờ phân phòng"/"chờ kết quả"/"đã thanh toán" theo
 * yêu cầu ban đầu KHÔNG đưa vào v1 — 2 mục sau đụng module ngoài phạm vi (cận lâm sàng LIS v3+,
 * viện phí v2), mục "chờ phân phòng" chưa có trong state machine đã chốt, chủ dự án xác nhận
 * chưa cần ở v1.
 */
export const receptionListItemSchema = z.object({
  encounterId: z.string().uuid(),
  encounterNo: z.string(),
  appointmentId: z.string().uuid().nullable(),
  patientId: z.string().uuid(),
  patientCode: z.string(),
  fullName: z.string(),
  /** "Trung tâm Điều phối Tiếp nhận" — tính "Năm sinh"/tuổi hiển thị gộp cùng tên (đúng thứ tự
   * form Thêm/Sửa bệnh nhân, không đọc `patient.dob` riêng ở web). */
  dob: z.string(),
  phone: z.string(),
  /** "Hàng đợi ảo" (#064) — `null` = đang trong hàng chờ chung Khoa, chưa được bác sĩ nào nhận. */
  doctorId: z.string().uuid().nullable(),
  departmentId: z.string().uuid(),
  isPriority: z.boolean(),
  chiefComplaint: z.string().nullable(),
  /** Người thực hiện tiếp nhận (`encounter.createdBy`, resolve tên qua `DoctorDirectoryPort.getUserFullNames`) — check-in từ lịch hẹn hay "Tiếp nhận bệnh nhân" đều tính là 1 lần tiếp nhận. `null` nếu tài khoản không còn resolve được tên (trường hợp hiếm). */
  receivedByName: z.string().nullable(),
  status: encounterStatusSchema,
  /** "Trung tâm Điều phối Tiếp nhận" — `null` khi lượt khám không phát sinh phiếu thu (không có
   * dòng dịch vụ nào có giá, xem `ReceptionService.createInvoiceForEncounter()`). Ưu tiên hiển
   * thị hơn `status` ở badge Trạng thái khi `UNPAID`: bước lễ tân cần xử lý tiếp theo là thu tiền,
   * không phải "đã tiếp nhận" (đã biết, không lặp lại 2 badge cùng lúc). */
  invoiceStatus: invoiceStatusSchema.nullable(),
  checkedInAt: z.string(),
  startedAt: z.string().nullable(),
  completedAt: z.string().nullable(),
  /** Hàng đợi khám (#221) — số dịch vụ cận lâm sàng tại phòng khám CHƯA có kết quả được duyệt (0 = không chờ gì). */
  paraclinicalPendingCount: z.number().int().nonnegative(),
  /** Hàng đợi khám (#221) — số kết quả cận lâm sàng đã duyệt mà bác sĩ phụ trách chưa mở xem ("Có kết quả mới"). */
  paraclinicalUnseenResultCount: z.number().int().nonnegative(),
  /** Nhãn BHYT gọn (S2-04, #243) — `null` khi công tắc "Áp dụng BHYT" tắt (web không hiện gì). Không chứa số thẻ. */
  insurance: encounterInsuranceBadgeSchema.nullable(),
  /** Tuổi thai và mức nguy cơ (#361); `null` khi người bệnh không có hồ sơ thai kỳ đang mở. */
  pregnancy: pregnancyTagSchema.nullable(),
  /** Người bệnh cần gặp ngay (#370): chỉ `true` với bác sĩ được báo hoặc bác sĩ của lượt; người khác luôn `false`. */
  needsUrgentVisit: z.boolean(),
  version: z.number().int(),
});
export type ReceptionListItem = z.infer<typeof receptionListItemSchema>;

/** Chấm số ở menu "Hàng đợi khám" (#221): số bệnh nhân đang khám của bác sĩ có kết quả cận lâm sàng mới chưa xem. */
export const doctorUnseenResultsResponseSchema = z.object({ patientCount: z.number().int().nonnegative() });
export type DoctorUnseenResultsResponse = z.infer<typeof doctorUnseenResultsResponseSchema>;

/** Số liệu CẢ NGÀY cho dải thẻ KPI (không áp tab/từ khoá) — máy chủ tính một lần, web không đếm lại trên các dòng đã tải (docs/DECISIONS.md #251). */
export const receptionDayCountsSchema = z.object({
  /** Không gồm lượt khám đã huỷ/không đến. */
  total: z.number().int().nonnegative(),
  waiting: z.number().int().nonnegative(),
  inProgress: z.number().int().nonnegative(),
  unpaid: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
});
export type ReceptionDayCounts = z.infer<typeof receptionDayCountsSchema>;

/** Số trên các tab — đã áp từ khoá tìm (`q`) nên khớp với từ khoá; "Tất cả" gồm cả lượt đã huỷ. */
export const receptionTabCountsSchema = z.object({
  all: z.number().int().nonnegative(),
  waiting: z.number().int().nonnegative(),
  inProgress: z.number().int().nonnegative(),
  unpaid: z.number().int().nonnegative(),
  done: z.number().int().nonnegative(),
});
export type ReceptionTabCounts = z.infer<typeof receptionTabCountsSchema>;

export const receptionListResponseSchema = z.object({
  items: z.array(receptionListItemSchema),
  /** Số liệu cả ngày (thẻ KPI). */
  counts: receptionDayCountsSchema,
  /** Số trên tab (đã áp `q`). */
  tabCounts: receptionTabCountsSchema,
  /** Con trỏ lô kế tiếp (gửi lại nguyên văn ở `cursor`); `null` khi đã hết hoặc khi không phân trang (không truyền `limit`). */
  nextCursor: z.string().nullable(),
  /** Mã bác sĩ có ít nhất một lượt khám KHÔNG huỷ trong ngày — bảng "Tải theo Bác sĩ" dùng để vẫn hiện bác sĩ chưa đăng ký ca nhưng có bệnh nhân. */
  doctorIdsWithEncounters: z.array(z.string().uuid()),
});
export type ReceptionListResponse = z.infer<typeof receptionListResponseSchema>;

/**
 * `date` tuỳ chọn (`YYYY-MM-DD`, giờ Việt Nam) — bỏ trống thì server mặc định "hôm nay"
 * (`getVietnamDateString()`, `packages/core`). `doctorId` tuỳ chọn — trang "Hàng đợi khám" lọc
 * theo 1 bác sĩ cụ thể; chỉ có tác dụng khi actor có scope `global` trên `encounter.read` (scope
 * `personal` luôn tự ép về chính actor ở service, bỏ qua giá trị này).
 */
const receptionListBaseQuerySchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'date phải theo định dạng YYYY-MM-DD')
    .optional(),
  doctorId: z.string().uuid().optional(),
  /**
   * "Hàng đợi khám" (#064) — bác sĩ đang xem cờ này để gộp thêm "Hàng chờ chung · Khoa của mình"
   * (`departmentId=Khoa actor AND doctorId IS NULL`) vào cùng kết quả với "Bệnh nhân của tôi". Cờ
   * TƯỜNG MINH do client gửi (không suy diễn ngầm từ vai trò/scope) — mặc định `false` để "Danh
   * sách tiếp nhận" (lễ tân) giữ nguyên hành vi cũ.
   */
  includeDepartmentPool: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .default(false)
    .transform((v) => (typeof v === 'string' ? v === 'true' : v)),
  /**
   * Thu ngân cơ bản (Sprint 5/6) — cờ TƯỜNG MINH riêng cho "Hàng đợi khám" (bác sĩ), cùng tinh
   * thần `includeDepartmentPool`: khi `true`, server loại khỏi kết quả các lượt khám `CHECKED_IN`
   * chưa thu tiền và không được phép nợ (`EncounterRepository.listForDay({requirePaymentCleared})`).
   * "Danh sách tiếp nhận" (lễ tân) KHÔNG set cờ này — vẫn phải thấy đủ mọi lượt khám kể cả chưa
   * thu tiền để xử lý ở Thu ngân. Mặc định `false`.
   */
  queueView: z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .default(false)
    .transform((v) => (typeof v === 'string' ? v === 'true' : v)),
});
/**
 * Tải danh sách THEO LÔ (docs/DECISIONS.md #251) — chỉ khi truyền `limit`; không truyền thì trả TOÀN BỘ như trước (Hàng đợi khám của bác sĩ, form Tiếp nhận, xuất Excel không đổi).
 * `tab`/`q` lọc ở máy chủ trên CẢ NGÀY; `cursor` là `nextCursor` của lô trước. `tab=ACTIVE` (đang chờ + đang khám) dành cho bảng "Tải theo Bác sĩ".
 */
export const RECEPTION_LIST_MAX_PAGE_SIZE = 200;
export const receptionListTabSchema = z.enum(['ALL', 'WAITING', 'IN_PROGRESS', 'UNPAID', 'DONE', 'ACTIVE']);
export type ReceptionListTabValue = z.infer<typeof receptionListTabSchema>;
export const receptionListPagingQuerySchema = z.object({
  tab: receptionListTabSchema.optional(),
  q: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(RECEPTION_LIST_MAX_PAGE_SIZE).optional(),
  cursor: z
    .string()
    .max(300)
    .regex(/^[A-Za-z0-9_-]+$/, 'cursor không hợp lệ')
    .optional(),
});

export const receptionListQuerySchema = receptionListBaseQuerySchema.merge(receptionListPagingQuerySchema);
export type ReceptionListQuery = z.infer<typeof receptionListQuerySchema>;

/**
 * Khám bệnh (S3-05→07) — xem .claude/docs/clinical-workflow.md mục "Khám bệnh". Ký hồ sơ (ENC-04,
 * Sprint 5 S5-02/03): "Hoàn tất khám" (`completeConsultationRequestSchema`) tự động ký NGAY mọi
 * `diagnosis`/`clinical_note` đang hiệu lực của lượt khám (1 giao dịch, không thêm nút riêng) — sau
 * đó bất biến (trigger C8), sửa phải qua `amendDiagnosesRequestSchema`/`amendClinicalNoteRequestSchema`
 * (đính chính, bắt buộc lý do).
 */
export const DIAGNOSIS_TYPES = ['PRIMARY', 'SECONDARY'] as const;
export const diagnosisTypeSchema = z.enum(DIAGNOSIS_TYPES);
export type DiagnosisType = z.infer<typeof diagnosisTypeSchema>;

export const diagnosisItemSchema = z.object({
  id: z.string().uuid(),
  icd10Code: z.string(),
  /** Tên hiển thị — join từ `icd10_catalog` ở tầng service, không lưu denormalized. */
  icd10Name: z.string(),
  type: diagnosisTypeSchema,
  note: z.string().nullable(),
  /** Ký hồ sơ khám (Sprint 5, S5-02/03) — `null` cho tới khi "Hoàn tất khám". */
  signedAt: z.string().nullable(),
  signedBy: z.string().uuid().nullable(),
  supersedesId: z.string().uuid().nullable(),
  amendmentReason: z.string().nullable(),
  version: z.number().int(),
});
export type DiagnosisItem = z.infer<typeof diagnosisItemSchema>;

/**
 * Cặp "cụm từ ↔ mã" bác sĩ đã bấm chọn từ khối gợi ý ICD-10 — chỉ dùng khi tenant bật "Học từ lịch
 * sử chọn mã". `phraseKey` do SERVER sinh ra ở `DiagnosisSuggestionGroup` (không phải cụm gốc bác sĩ
 * gõ); server chỉ ghi khi `icd10Code` vẫn nằm trong chẩn đoán cuối cùng của lượt khám. Gửi kèm "Hoàn
 * tất khám" (`completeConsultationRequestSchema`) hoặc "Đính chính chẩn đoán"
 * (`amendDiagnosesRequestSchema`) — đặt TRƯỚC 2 schema đó vì chúng dùng ngay lúc khai báo.
 */
export const learnedDiagnosisPairSchema = z.object({
  phraseKey: z.string().regex(/^[a-z0-9 ]{1,120}$/),
  icd10Code: z.string().min(1).max(10),
});
export type LearnedDiagnosisPair = z.infer<typeof learnedDiagnosisPairSchema>;

/**
 * "Đính chính chẩn đoán" (`POST /encounters/:id/diagnoses/amend`, Sprint 5, S5-02/03) — CHỈ gọi
 * được khi `encounter.status=COMPLETED` (tức đã ký). Thay thế TOÀN BỘ danh sách (cùng khuôn
 * `saveDiagnosesRequestSchema`) — `supersedesId` từng dòng do server tự ghép theo `(icd10Code,
 * type)` không đổi (xem `pairDiagnosisAmendment`, `packages/core`), không nhận từ client.
 * `learnedPairs` (tuỳ chọn, tối đa 20, #206) — như ở "Hoàn tất khám": mã bác sĩ bấm từ gợi ý ngay
 * trong dialog Đính chính; server bỏ qua khi tenant chưa bật "Học từ lịch sử chọn mã".
 */
export const amendDiagnosesRequestSchema = z
  .object({
    diagnoses: z
      .array(
        z.object({
          icd10Code: z.string().min(1),
          type: diagnosisTypeSchema,
          note: z.string().optional(),
        }),
      )
      .min(1, 'Phải có ít nhất một chẩn đoán.'),
    amendmentReason: z.string().min(1, 'Phải nhập lý do đính chính.'),
    learnedPairs: z.array(learnedDiagnosisPairSchema).max(20).optional(),
  })
  .refine((data) => data.diagnoses.filter((d) => d.type === 'PRIMARY').length === 1, {
    message: 'Phải có đúng một chẩn đoán chính (PRIMARY).',
    path: ['diagnoses'],
  });
export type AmendDiagnosesRequest = z.infer<typeof amendDiagnosesRequestSchema>;

/**
 * `PUT /encounters/:id/diagnoses` — thay thế TOÀN BỘ danh sách chẩn đoán của lượt khám (đơn giản
 * hơn diff từng dòng, khối lượng nhỏ vài dòng/encounter). Bắt buộc đúng 1 phần tử `type='PRIMARY'`
 * (.claude/docs/clinical-workflow.md: "bắt buộc có ít nhất một `diagnosis` với `type=primary`" —
 * ở đây ràng buộc chặt hơn thành ĐÚNG MỘT, khớp C10/docs/ERD.md "unique partial một PRIMARY mỗi
 * encounter"). Validate sớm ở Zod — DB constraint (unique partial index) là lớp phòng thủ thứ hai.
 */
export const saveDiagnosesRequestSchema = z
  .object({
    diagnoses: z
      .array(
        z.object({
          icd10Code: z.string().min(1),
          type: diagnosisTypeSchema,
          note: z.string().optional(),
        }),
      ),
      // Cho phép danh sách RỖNG (bác sĩ gỡ hết mã khi còn đang khám) — nếu không, mã cũ đã lưu ở server
      // không bao giờ bị xoá và "dính lại" sau khi tải lại trang. "Hoàn tất khám" vẫn bắt buộc đúng 1
      // PRIMARY (`DiagnosisPrimaryRequiredError`), nên không thể ký hồ sơ với danh sách rỗng.
  })
  .refine((data) => data.diagnoses.length === 0 || data.diagnoses.filter((d) => d.type === 'PRIMARY').length === 1, {
    message: 'Phải có đúng một chẩn đoán chính (PRIMARY).',
    path: ['diagnoses'],
  });
export type SaveDiagnosesRequest = z.infer<typeof saveDiagnosesRequestSchema>;

export const saveDiagnosesResponseSchema = z.object({ items: z.array(diagnosisItemSchema) });
export type SaveDiagnosesResponse = z.infer<typeof saveDiagnosesResponseSchema>;

/**
 * Đổi từ 4 mục SOAP (S/O/A/P) sang nhóm "Tiền sử"/"Thăm khám" — yêu cầu chủ dự án 2026-08-20 (xem
 * docs/DECISIONS.md). `PLAN` để sẵn cho tab "Kế hoạch điều trị & hẹn tái khám" (chưa xây web).
 * "Tiền sử dị ứng" KHÔNG có ở đây — trùng `patient.allergyNote` đã có sẵn, đọc/ghi thẳng qua
 * `PATCH /patients/:id`, không tạo section riêng (tránh 2 nguồn sự thật cho cùng một dữ liệu).
 * "Tiền sử bản thân"/"Tiền sử gia đình" cũng đã CHUYỂN sang `patient.personalHistory`/
 * `patient.familyHistory` cùng lý do (docs/DECISIONS.md #068) — trước đây gắn theo từng lượt khám
 * (`PERSONAL_HISTORY`/`FAMILY_HISTORY` ở đây) khiến bác sĩ phải nhập lại từ đầu mỗi lượt khám mới
 * dù nội dung hầu như không đổi.
 */
export const CLINICAL_NOTE_SECTIONS = [
  'REASON_FOR_VISIT',
  'ILLNESS_PROGRESS',
  'PRELIMINARY_DIAGNOSIS',
  'GENERAL_EXAM',
  'REGIONAL_EXAM',
  'PLAN',
  // Điều trị & Hẹn tái khám (docs/DECISIONS.md #222): `PLAN` = "Nội dung điều trị", `CONCLUSION` = "Kết luận", `DOCTOR_ADVICE` = "Lời dặn bác sĩ".
  'CONCLUSION',
  'DOCTOR_ADVICE',
  // Hồ sơ bệnh án điện tử (docs/DECISIONS.md #269): "Tóm tắt bệnh án" (= "Quá trình bệnh lý và diễn biến lâm sàng" của Tổng kết bệnh án, MS 15/BV-01) và "Tình trạng người bệnh khi kết thúc khám" — TUỲ CHỌN,
  // không chặn "Hoàn tất khám". Giá trị `PROGNOSIS` giữ tên cũ (đã có trong CSDL) nhưng NHÃN hiển thị là "Tình trạng người bệnh khi kết thúc khám" (chủ dự án chốt 30/10/2026).
  'SUMMARY',
  'PROGNOSIS',
] as const;
export const clinicalNoteSectionSchema = z.enum(CLINICAL_NOTE_SECTIONS);
export type ClinicalNoteSection = z.infer<typeof clinicalNoteSectionSchema>;

/**
 * Hướng điều trị (docs/DECISIONS.md #222) — chọn được NHIỀU hướng cùng lúc; chỉ ghi nhận, không đổi trạng thái lượt khám và không tự tạo lịch hẹn.
 */
export const TREATMENT_DIRECTIONS = ['PRESCRIPTION', 'TRANSFER', 'FOLLOW_UP', 'EMERGENCY'] as const;
export const treatmentDirectionSchema = z.enum(TREATMENT_DIRECTIONS);
export type TreatmentDirection = z.infer<typeof treatmentDirectionSchema>;
export const TREATMENT_DIRECTION_LABELS: Record<TreatmentDirection, string> = {
  PRESCRIPTION: 'Kê đơn thuốc',
  TRANSFER: 'Chuyển viện',
  FOLLOW_UP: 'Hẹn tái khám',
  EMERGENCY: 'Cấp cứu',
};

/**
 * Hướng điều trị + ngày hẹn tái khám. Có hướng `FOLLOW_UP` ⇔ có `followUpDate` (`YYYY-MM-DD`, ngày lịch giờ Việt Nam) — khớp CHECK ở DB; ngày hẹn phải sau ngày khám và không quá
 * 365 ngày (kiểm ở service vì cần ngày khám của lượt khám). `version` vắng = chưa có dòng nào (tạo mới), có = update kèm optimistic lock.
 */
export const treatmentPlanInputSchema = z
  .object({
    directions: z.array(treatmentDirectionSchema).max(TREATMENT_DIRECTIONS.length),
    followUpDate: z.string().date().nullable(),
    version: z.number().int().optional(),
  })
  .refine((v) => new Set(v.directions).size === v.directions.length, { message: 'Hướng điều trị bị trùng.', path: ['directions'] })
  .refine((v) => v.directions.includes('FOLLOW_UP') === (v.followUpDate !== null), {
    message: 'Hẹn tái khám phải có ngày hẹn; bỏ tích thì không có ngày hẹn.',
    path: ['followUpDate'],
  });
export type TreatmentPlanInput = z.infer<typeof treatmentPlanInputSchema>;

/** `version` vắng mặt = section đó chưa có dòng nào (tạo mới); có `version` = update, kiểm optimistic lock. */
const clinicalNoteSectionInputSchema = z.object({
  content: z.string(),
  version: z.number().int().optional(),
});
/** "Lý do khám" và "Chẩn đoán sơ bộ" bắt buộc có nội dung (yêu cầu chủ dự án) — các mục còn lại tuỳ chọn. */
const requiredClinicalNoteSectionInputSchema = z.object({
  content: z.string().min(1, 'Không được để trống.'),
  version: z.number().int().optional(),
});

/** `PUT /encounters/:id/clinical-note` — lưu các mục "Thăm khám" trong một request (khớp form 1 lần bấm Lưu, không autosave). "Tiền sử bản thân/gia đình" không còn ở đây — xem `patient.personalHistory`/`familyHistory`. */
export const saveClinicalNoteRequestSchema = z.object({
  reasonForVisit: requiredClinicalNoteSectionInputSchema,
  illnessProgress: clinicalNoteSectionInputSchema,
  preliminaryDiagnosis: requiredClinicalNoteSectionInputSchema,
  generalExam: clinicalNoteSectionInputSchema,
  regionalExam: clinicalNoteSectionInputSchema,
  plan: clinicalNoteSectionInputSchema,
  // #222 — tuỳ chọn để client cũ vẫn gọi được; web mới luôn gửi (lưu cùng 1 transaction với các mục trên).
  conclusion: clinicalNoteSectionInputSchema.optional(),
  doctorAdvice: clinicalNoteSectionInputSchema.optional(),
  // #269 — Tóm tắt bệnh án + Tiên lượng: tuỳ chọn, cùng khuôn Kết luận/Lời dặn.
  summary: clinicalNoteSectionInputSchema.optional(),
  prognosis: clinicalNoteSectionInputSchema.optional(),
  treatmentPlan: treatmentPlanInputSchema.optional(),
});
export type SaveClinicalNoteRequest = z.infer<typeof saveClinicalNoteRequestSchema>;

const clinicalNoteSectionValueSchema = z
  .object({
    content: z.string(),
    version: z.number().int(),
    /** Ký hồ sơ khám (Sprint 5, S5-02/03) — `null` cho tới khi "Hoàn tất khám". */
    signedAt: z.string().nullable(),
    signedBy: z.string().uuid().nullable(),
    supersedesId: z.string().uuid().nullable(),
    amendmentReason: z.string().nullable(),
  })
  .nullable();

/**
 * "Đính chính ghi chú khám" (`POST /encounters/:id/clinical-note/amend`, Sprint 5, S5-02/03) — CHỈ
 * gọi được khi `encounter.status=COMPLETED`. Khác `diagnosis` (danh sách không "slot" cố định),
 * mỗi section là 1 "slot" cố định nên `supersedesId` ghép 1-1 trực tiếp ở tầng service/repository,
 * không cần thuật toán ghép cặp. `sections` chỉ gồm NHỮNG mục thực sự đổi nội dung (web tự tính
 * diff trước khi gửi) — mục không đổi giữ nguyên bản đã ký, không tạo thêm lịch sử vô ích.
 */
export const amendClinicalNoteRequestSchema = z
  .object({
  amendmentReason: z.string().min(1, 'Phải nhập lý do đính chính.'),
  sections: z
    .array(
      z.object({
        section: clinicalNoteSectionSchema,
        content: z.string(),
        // Vắng = mục này chưa từng có dòng nào (ví dụ Kết luận/Lời dặn của lượt khám hoàn tất trước khi có tính năng) → tạo bản ký mới thay vì thay thế.
        version: z.number().int().optional(),
      }),
    )
    .default([]),
  // #222 — đính chính hướng điều trị/ngày hẹn cùng lý do, cùng transaction với các mục ghi chú (`version` BẮT BUỘC khi đã có bản ký).
  treatmentPlan: treatmentPlanInputSchema.optional(),
})
  .refine((v) => v.sections.length > 0 || v.treatmentPlan !== undefined, { message: 'Phải sửa ít nhất một mục.', path: ['sections'] });
export type AmendClinicalNoteRequest = z.infer<typeof amendClinicalNoteRequestSchema>;

export const treatmentPlanValueSchema = z
  .object({
    directions: z.array(treatmentDirectionSchema),
    followUpDate: z.string().nullable(),
    version: z.number().int(),
    signedAt: z.string().nullable(),
    signedBy: z.string().uuid().nullable(),
    supersedesId: z.string().uuid().nullable(),
    amendmentReason: z.string().nullable(),
  })
  .nullable();
export type TreatmentPlanValue = NonNullable<z.infer<typeof treatmentPlanValueSchema>>;

export const clinicalNoteResponseSchema = z.object({
  reasonForVisit: clinicalNoteSectionValueSchema,
  illnessProgress: clinicalNoteSectionValueSchema,
  preliminaryDiagnosis: clinicalNoteSectionValueSchema,
  generalExam: clinicalNoteSectionValueSchema,
  regionalExam: clinicalNoteSectionValueSchema,
  plan: clinicalNoteSectionValueSchema,
  conclusion: clinicalNoteSectionValueSchema,
  doctorAdvice: clinicalNoteSectionValueSchema,
  /** Tóm tắt bệnh án + Tiên lượng (#269) — `null` nếu bác sĩ chưa ghi. */
  summary: clinicalNoteSectionValueSchema,
  prognosis: clinicalNoteSectionValueSchema,
  /** Hướng điều trị + ngày hẹn tái khám (#222) — `null` nếu chưa lưu lần nào. */
  treatmentPlan: treatmentPlanValueSchema,
});
export type ClinicalNoteResponse = z.infer<typeof clinicalNoteResponseSchema>;

/** Một dòng tiền sử tóm tắt (ENC-01) — danh sách các lần khám TRƯỚC (không gồm lượt khám hiện tại). */
export const encounterHistoryItemSchema = z.object({
  encounterId: z.string().uuid(),
  checkedInAt: z.string(),
  /** Tên bác sĩ đã khám lần đó — `null` nếu lượt khám cũ chưa từng gán bác sĩ (hàng đợi ảo, #064). */
  doctorName: z.string().nullable(),
  chiefComplaint: z.string().nullable(),
  primaryDiagnosisName: z.string().nullable(),
  /** Tên chi nhánh của lượt khám đó khi KHÁC chi nhánh đang làm việc (docs/DECISIONS.md #231); `null` = cùng chi nhánh (không ghi gì). */
  branchName: z.string().nullable(),
});
export type EncounterHistoryItem = z.infer<typeof encounterHistoryItemSchema>;

/** Bệnh nhân — chỉ các trường màn khám cần, không phải toàn bộ `patientDetailSchema`. */
export const consultationPatientSchema = z.object({
  id: z.string().uuid(),
  patientCode: z.string(),
  fullName: z.string(),
  dob: z.string(),
  gender: z.string(),
  phone: z.string(),
  /** Tiền sử bản thân (docs/DECISIONS.md #068) — ghi chú bổ sung tự do, sửa tại chỗ trong màn khám. */
  personalHistory: z.string().nullable(),
  /** Dị nguyên đã biết (Sprint 4, chốt 2026-08-25) — dùng cho PRE-03, xem `patientAllergenItemSchema`. */
  allergens: z.array(patientAllergenItemSchema),
  /** Bệnh lý nền + thói quen/lối sống có cấu trúc (Sprint 5) — CHỈ XEM ở màn khám, sửa qua hồ sơ bệnh nhân/Tiếp nhận, cùng khuôn `familyHistoryRows`. */
  conditions: z.array(patientConditionItemSchema),
  /** Có bệnh nền hoặc tiền sử gia đình hạn chế xem mà người đang xem không thấy (#373). */
  hasRestrictedHistory: z.boolean(),
  /** Tiền sử gia đình có cấu trúc (Sprint 5) — CHỈ XEM ở màn khám, sửa qua hồ sơ bệnh nhân/Tiếp nhận, không còn autosave textarea ở đây. */
  familyHistoryRows: z.array(patientFamilyHistoryItemSchema),
  /** Optimistic lock cho `PATCH /patients/:id` khi bác sĩ cập nhật "Tiền sử bản thân" ngay màn khám. */
  version: z.number().int(),
});
export type ConsultationPatient = z.infer<typeof consultationPatientSchema>;

/**
 * `GET /encounters/:id/consultation` (S3-05) — gộp mọi dữ liệu màn hình khám cần trong MỘT
 * request: tiền sử + dị ứng + sinh hiệu (.claude/docs/data-model.md yêu cầu S3-05 "gộp tiền sử, dị
 * ứng, sinh hiệu trong một request, tối ưu index").
 */
export const consultationDetailResponseSchema = z.object({
  encounter: encounterSummarySchema,
  patient: consultationPatientSchema,
  vitalSigns: vitalSignResponseSchema.nullable(),
  /** Thẻ BHYT đã chụp của lượt khám (S2-04, #243) — `null` khi công tắc "Áp dụng BHYT" tắt. */
  insurance: encounterInsuranceSchema.nullable(),
  history: z.array(encounterHistoryItemSchema),
  diagnoses: z.array(diagnosisItemSchema),
  clinicalNote: clinicalNoteResponseSchema,
  /** Kê đơn (Sprint 4) — đơn thuốc đang hiệu lực của lượt khám này, `null` nếu chưa kê. */
  prescription: prescriptionResponseSchema,
});
export type ConsultationDetailResponse = z.infer<typeof consultationDetailResponseSchema>;

/**
 * "Hoàn tất khám" — IN_CONSULTATION → COMPLETED. `version` là version của `encounter`.
 * `learnedPairs` (tuỳ chọn, tối đa 20) — xem `learnedDiagnosisPairSchema`; server bỏ qua khi tenant
 * chưa bật "Học từ lịch sử chọn mã".
 */
export const completeConsultationRequestSchema = z.object({
  version: z.number().int(),
  learnedPairs: z.array(learnedDiagnosisPairSchema).max(20).optional(),
});
export type CompleteConsultationRequest = z.infer<typeof completeConsultationRequestSchema>;

/**
 * `POST /encounters/:id/diagnosis-suggestions` — gợi ý mã ICD-10 từ nội dung ô "Chẩn đoán" (docs/
 * DECISIONS.md — "Gợi ý mã ICD-10"). POST (không GET) để nội dung chẩn đoán KHÔNG lọt vào URL/access
 * log. Không ghi dữ liệu, không audit. Chỉ đưa ra mã CÓ TRONG danh mục BYT — bác sĩ phải bấm chọn
 * từng mã, hệ thống không tự gán.
 */
export const diagnosisSuggestionRequestSchema = z.object({ text: z.string().max(1000) });
export type DiagnosisSuggestionRequest = z.infer<typeof diagnosisSuggestionRequestSchema>;

/** `PHRASE_HISTORY` = bác sĩ hay chọn mã này cho đúng cụm từ; `HISTORY` = mã bác sĩ hay dùng nói chung; `MATCH` = chỉ khớp tên bệnh. */
export const DIAGNOSIS_SUGGESTION_REASONS = ['PHRASE_HISTORY', 'HISTORY', 'MATCH'] as const;
export const diagnosisSuggestionReasonSchema = z.enum(DIAGNOSIS_SUGGESTION_REASONS);
export type DiagnosisSuggestionReason = z.infer<typeof diagnosisSuggestionReasonSchema>;

export const diagnosisSuggestionItemSchema = z.object({
  icd10Code: z.string(),
  icd10Name: z.string(),
  reason: diagnosisSuggestionReasonSchema,
  /** Số lần dùng đi kèm `reason` (`PHRASE_HISTORY`/`HISTORY`); `null` khi `MATCH`. */
  usageCount: z.number().int().nullable(),
});
export type DiagnosisSuggestionItem = z.infer<typeof diagnosisSuggestionItemSchema>;

export const diagnosisSuggestionGroupSchema = z.object({
  /** Cụm gốc bác sĩ gõ, dùng để hiển thị. */
  phrase: z.string(),
  /** Khoá không dấu của cụm (đã mở rộng viết tắt) — gửi lại ở `learnedPairs` khi hoàn tất khám. */
  phraseKey: z.string(),
  /** Cụm sau khi mở rộng viết tắt ("hiểu là: ..."), `null` nếu không có viết tắt nào được mở rộng. */
  expandedText: z.string().nullable(),
  /** Cụm có tiền tố "TD/Theo dõi/Nghi" — chỉ gắn nhãn, vẫn tra mã theo phần bệnh còn lại. */
  followUp: z.boolean(),
  items: z.array(diagnosisSuggestionItemSchema),
});
export type DiagnosisSuggestionGroup = z.infer<typeof diagnosisSuggestionGroupSchema>;

/** `groups` rỗng khi tenant chưa bật tính năng, lượt khám không còn ở trạng thái đang khám, hoặc ô Chẩn đoán trống. */
export const diagnosisSuggestionResponseSchema = z.object({ groups: z.array(diagnosisSuggestionGroupSchema) });
export type DiagnosisSuggestionResponse = z.infer<typeof diagnosisSuggestionResponseSchema>;

/**
 * Tab "Lịch sử khám chữa bệnh" ở hồ sơ bệnh nhân (docs/DECISIONS.md #223) — `GET /encounters/by-patient/:patientId/history`.
 * `status=COMPLETED` (mặc định, khớp KPI "Tổng lượt khám") hoặc `ALL`. Phân trang cursor theo `id` lượt khám, mới nhất trước.
 */
export const PATIENT_ENCOUNTER_HISTORY_FILTERS = ['COMPLETED', 'ALL'] as const;
export const listPatientEncounterHistoryQuerySchema = z.object({
  status: z.enum(PATIENT_ENCOUNTER_HISTORY_FILTERS).default('COMPLETED'),
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Lọc theo hồ sơ dài hạn (#359): id hồ sơ, hoặc `none` = chưa thuộc hồ sơ nào. Cần quyền `care_episode.read`. */
  careEpisodeId: z.union([z.literal('none'), z.string().uuid()]).optional(),
});
export type ListPatientEncounterHistoryQuery = z.infer<typeof listPatientEncounterHistoryQuerySchema>;

export const patientEncounterHistoryClinicalSchema = z.object({
  primaryDiagnosisCode: z.string().nullable(),
  primaryDiagnosisName: z.string().nullable(),
  /** Số chẩn đoán KÈM THEO (không tính chẩn đoán chính). */
  otherDiagnosisCount: z.number().int(),
  conclusion: z.string().nullable(),
  /** `YYYY-MM-DD`, chỉ khi đã chọn hướng "Hẹn tái khám". */
  followUpDate: z.string().nullable(),
  prescriptionNo: z.string().nullable(),
  /** Các đơn pháp lý mang mã chuẩn Bộ Y tế (#242) — có thì web hiện mã chuẩn thay cho mã nội bộ `prescriptionNo`; rỗng với đơn ký trước ngày bật chế độ chuẩn. */
  prescriptionDocuments: z.array(z.object({ kind: prescriptionKindSchema, nationalCode: z.string() })),
  prescriptionItemCount: z.number().int(),
  /** `null` = lượt khám không có dịch vụ cận lâm sàng nào làm tại phòng khám. */
  paraclinical: z.object({ total: z.number().int(), withResult: z.number().int() }).nullable(),
});

export const patientEncounterHistoryBillingSchema = z.object({
  /** Tổng phải thu sau chiết khấu, trừ phần đã hoàn (đồng). */
  netAmount: z.number().int(),
  paymentState: z.enum(['PAID', 'UNPAID', 'REFUNDED']),
});

export const patientEncounterHistoryItemSchema = z.object({
  encounterId: z.string().uuid(),
  encounterNo: z.string(),
  /** "Số lưu trữ" (#269) — `null` với lượt chưa hoàn tất hoặc hoàn tất trước khi có tính năng. */
  archiveNo: z.string().nullable(),
  status: encounterStatusSchema,
  checkedInAt: z.string(),
  examTypeName: z.string().nullable(),
  receptionTypeCode: z.string().nullable(),
  doctorName: z.string().nullable(),
  departmentName: z.string().nullable(),
  /** Lý do khám — `chiefComplaint` của lượt khám; tài khoản có quyền lâm sàng được bù bằng mục "Lý do khám" trong ghi chú khám khi `chiefComplaint` trống. */
  reason: z.string().nullable(),
  /** `null` = tài khoản KHÔNG có quyền `encounter.read_clinical` — máy chủ không gửi nội dung lâm sàng. */
  clinical: patientEncounterHistoryClinicalSchema.nullable(),
  /** `null` = tài khoản không có quyền `invoice.read`, hoặc lượt khám chưa có hoá đơn nào còn hiệu lực, hoặc `billingHidden`. */
  billing: patientEncounterHistoryBillingSchema.nullable(),
  /** Hồ sơ dài hạn đang gắn (#359); `null` = không gắn, hoặc tài khoản không có quyền `care_episode.read`. */
  careEpisodeId: z.string().uuid().nullable(),
  /** Chi nhánh nơi khám (docs/DECISIONS.md #231) — luôn có tên để web hiện cột khi công ty có nhiều chi nhánh. */
  branchName: z.string().nullable(),
  /** Lượt khám ở chi nhánh KHÁC chi nhánh đang làm việc (xem lâm sàng liên chi nhánh). */
  isOtherBranch: z.boolean(),
  /** Tiền là của chi nhánh: tài khoản KHÔNG được gán chi nhánh của lượt khám này thì máy chủ che cột tiền (web hiện gạch ngang). */
  billingHidden: z.boolean(),
  /** Thẻ BHYT đã chụp lúc khám (S2-04, #243) — `null` khi công tắc "Áp dụng BHYT" tắt. Không phải dữ liệu tiền nên không bị che theo chi nhánh. */
  insurance: encounterInsuranceSchema.nullable(),
});
export type PatientEncounterHistoryItem = z.infer<typeof patientEncounterHistoryItemSchema>;

/**
 * `GET /encounters/:id/medical-record/paraclinical` (#269) — kết quả cận lâm sàng ĐÃ DUYỆT của một lượt khám cho mục V "Các xét nghiệm cận lâm sàng" của hồ sơ bệnh án. Không có giá/tiền.
 * Bản nháp, đang nhập hoặc đang đính chính KHÔNG có mặt (chưa phải hồ sơ chính thức).
 */
export const medicalRecordParaclinicalIndicatorSchema = z.object({
  name: z.string(),
  valueText: z.string().nullable(),
  referenceText: z.string(),
  unit: z.string().nullable(),
  /** Vượt khoảng tham chiếu — in ĐẬM + GẠCH CHÂN đúng quy ước phiếu kết quả (#214). */
  abnormal: z.boolean(),
});
export const medicalRecordParaclinicalResultSchema = z.object({
  /** Id dòng chỉ định — mở phiếu kết quả đầy đủ qua `ParaclinicalResultViewDialog`. */
  itemId: z.string().uuid(),
  serviceName: z.string(),
  serviceKind: z.enum(['LAB', 'IMAGING', 'FUNCTIONAL']),
  signedAt: z.string(),
  indicators: z.array(medicalRecordParaclinicalIndicatorSchema),
  descriptionText: z.string().nullable(),
  conclusionText: z.string().nullable(),
  /** Số ảnh đính kèm (không tính tệp PDF). */
  imageCount: z.number().int(),
  /** Số tệp PDF kết quả của đối tác (#291). */
  pdfCount: z.number().int().optional(),
});
/** Dịch vụ bác sĩ đã chỉ định nhưng khách bỏ ở quầy thu ngân (#280) — hiện ở bệnh án trên màn hình, cùng nội dung bản in. */
export const medicalRecordDeclinedItemSchema = z.object({
  orderItemId: z.string().uuid(),
  serviceName: z.string(),
  reasonLabel: z.string(),
  note: z.string().nullable(),
  declinedAt: z.string(),
  declinedByName: z.string().nullable(),
});
export const medicalRecordParaclinicalResponseSchema = z.object({
  results: z.array(medicalRecordParaclinicalResultSchema),
  declined: z.array(medicalRecordDeclinedItemSchema),
});
export type MedicalRecordParaclinicalResponse = z.infer<typeof medicalRecordParaclinicalResponseSchema>;

export const patientEncounterHistoryResponseSchema = z.object({
  items: z.array(patientEncounterHistoryItemSchema),
  nextCursor: z.string().uuid().nullable(),
  /** Số lượt khám cho nút lọc: "Đã hoàn tất N" / "Tất cả N" (không phụ thuộc bộ lọc đang chọn). */
  completedCount: z.number().int(),
  totalCount: z.number().int(),
  /** Cờ quyền do máy chủ tính — web dựa vào đây để hiện/ẩn cột, không tự suy từ vai trò. */
  canViewClinical: z.boolean(),
  canViewBilling: z.boolean(),
  /** Công ty có từ 2 chi nhánh hoạt động trở lên — web chỉ hiện cột "Chi nhánh" khi `true`. */
  multiBranch: z.boolean(),
});
export type PatientEncounterHistoryResponse = z.infer<typeof patientEncounterHistoryResponseSchema>;
