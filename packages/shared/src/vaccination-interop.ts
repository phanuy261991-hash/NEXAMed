import { z } from 'zod';
import { interopActionResultSchema, interopGatewayUrlSchema } from './prescription-interop';

/**
 * Liên thông Hệ thống tiêm chủng quốc gia (gói Nhi N9, docs/DECISIONS.md #353; Quyết định 96/QĐ-PB). Công tắc và địa chỉ máy chủ CHUNG cả công ty; tài khoản và hàng gửi THEO
 * CHI NHÁNH; thông tin bổ sung của bệnh nhân CHUNG cả công ty (đi theo hồ sơ).
 */
export const DEFAULT_VACCINATION_GATEWAY_URL = 'https://api-tcdv.vncdc.gov.vn';

export const vaccinationInteropSettingsSchema = z.object({
  /** "Có liên thông", mặc định TẮT; tắt thì ẩn mọi phần liên thông tiêm chủng. */
  enabled: z.boolean(),
  /** "Bật, tự gửi sau khi ký", mặc định TẮT. Chỉ bật được khi có ít nhất một chi nhánh đã đăng nhập thử thành công. */
  sendEnabled: z.boolean(),
  gatewayUrl: z.string(),
});
export type VaccinationInteropSettings = z.infer<typeof vaccinationInteropSettingsSchema>;
export const DEFAULT_VACCINATION_INTEROP_SETTINGS: VaccinationInteropSettings = { enabled: false, sendEnabled: false, gatewayUrl: DEFAULT_VACCINATION_GATEWAY_URL };

export const updateVaccinationInteropSettingsRequestSchema = z.object({ enabled: z.boolean(), sendEnabled: z.boolean(), gatewayUrl: interopGatewayUrlSchema });
export type UpdateVaccinationInteropSettingsRequest = z.infer<typeof updateVaccinationInteropSettingsRequestSchema>;

/** `canEnableSend` = đã có chi nhánh đăng nhập thử thành công với địa chỉ và tài khoản hiện tại. */
export const vaccinationInteropSettingsResponseSchema = vaccinationInteropSettingsSchema.extend({ canEnableSend: z.boolean() });
export type VaccinationInteropSettingsResponse = z.infer<typeof vaccinationInteropSettingsResponseSchema>;

export const vaccinationInteropStatusSchema = z.object({ enabled: z.boolean() });
export type VaccinationInteropStatus = z.infer<typeof vaccinationInteropStatusSchema>;

export const VACCINATION_FACILITY_NAME_MAX = 255;
export const vaccinationInteropAccountSchema = z.object({
  branchId: z.string().uuid(),
  branchName: z.string(),
  isDefault: z.boolean(),
  facilityName: z.string().nullable(),
  username: z.string().nullable(),
  /** Mật khẩu KHÔNG BAO GIỜ trả về. */
  hasPassword: z.boolean(),
  /** Lần đăng nhập thành công gần nhất với tài khoản hiện tại; `null` = chưa kết nối. */
  verifiedAt: z.string().nullable(),
});
export type VaccinationInteropAccount = z.infer<typeof vaccinationInteropAccountSchema>;
export const listVaccinationInteropAccountsResponseSchema = z.object({ items: z.array(vaccinationInteropAccountSchema) });
export type ListVaccinationInteropAccountsResponse = z.infer<typeof listVaccinationInteropAccountsResponseSchema>;

/** Mật khẩu: lần đầu bắt buộc, sau đó bỏ trống = giữ nguyên. */
export const saveVaccinationInteropAccountRequestSchema = z.object({
  facilityName: z.string().trim().min(1, 'Nhập tên cơ sở tiêm chủng.').max(VACCINATION_FACILITY_NAME_MAX),
  username: z.string().trim().min(1, 'Nhập tài khoản.').max(100),
  password: z.string().min(1).max(200).optional(),
});
export type SaveVaccinationInteropAccountRequest = z.infer<typeof saveVaccinationInteropAccountRequestSchema>;

export const vaccinationInteropActionResultSchema = interopActionResultSchema;

// ---------- Thông tin tiêm chủng quốc gia của bệnh nhân ----------

/** `PATIENT` = bổ sung ở hồ sơ bệnh nhân; `VACCINE` = nhập ở danh mục Vắc-xin. */
export const vaccinationInteropMissingSchema = z.object({ code: z.string(), scope: z.enum(['PATIENT', 'VACCINE']), message: z.string() });
export type VaccinationInteropMissing = z.infer<typeof vaccinationInteropMissingSchema>;

export const immunizationPlaceSchema = z.object({
  /** "Như nơi ở": luôn lấy theo địa chỉ hiện tại của hồ sơ, không chép ra. */
  sameAsCurrent: z.boolean(),
  provinceCode: z.string().max(20).nullable(),
  wardCode: z.string().max(20).nullable(),
  detail: z.string().trim().max(500).nullable(),
});
export type ImmunizationPlace = z.infer<typeof immunizationPlaceSchema>;
export const EMPTY_IMMUNIZATION_PLACE: ImmunizationPlace = { sameAsCurrent: false, provinceCode: null, wardCode: null, detail: null };

const personIdSchema = z.string().trim().regex(/^[A-Za-z0-9]{9,15}$/, 'Số định danh gồm 9 đến 15 ký tự.');
export const immunizationParentSchema = z.object({
  fullName: z.string().trim().max(255).nullable(),
  birthYear: z.number().int().min(1900).max(2100).nullable(),
  nationalId: personIdSchema.nullable(),
});
export type ImmunizationParent = z.infer<typeof immunizationParentSchema>;

const profileFields = {
  permanent: immunizationPlaceSchema,
  hometown: immunizationPlaceSchema,
  birth: immunizationPlaceSchema,
  birthRegistration: immunizationPlaceSchema,
  father: immunizationParentSchema,
  mother: immunizationParentSchema,
};

export const immunizationProfileResponseSchema = z.object({
  patientId: z.string().uuid(),
  /** `version` của hồ sơ bệnh nhân (số định danh, dân tộc, quốc tịch lưu ở đó). */
  patientVersion: z.number().int(),
  /** `null` = chưa lưu thông tin tiêm chủng lần nào. */
  profileVersion: z.number().int().nullable(),
  nationalId: z.string().nullable(),
  ethnicity: z.string().nullable(),
  nationality: z.string().nullable(),
  /** Nơi ở hiện tại lấy theo hồ sơ, sửa ở hồ sơ. */
  current: z.object({ provinceCode: z.string().nullable(), wardCode: z.string().nullable(), detail: z.string().nullable() }),
  ...profileFields,
  missing: z.array(vaccinationInteropMissingSchema),
});
export type ImmunizationProfileResponse = z.infer<typeof immunizationProfileResponseSchema>;

export const saveImmunizationProfileRequestSchema = z.object({
  patientVersion: z.number().int().positive(),
  profileVersion: z.number().int().positive().nullable(),
  nationalId: z.string().trim().regex(/^[A-Za-z0-9]{9,12}$/, 'Số định danh gồm 9 đến 12 ký tự.').nullable(),
  ethnicity: z.string().min(1).max(50).nullable(),
  nationality: z.string().min(1).max(50).nullable(),
  ...profileFields,
});
export type SaveImmunizationProfileRequest = z.infer<typeof saveImmunizationProfileRequestSchema>;

// ---------- Hàng gửi ----------

/** `NEEDS_INFO` tính lúc xem (đang chờ nhưng thiếu dữ liệu), không lưu ở CSDL. */
export const VACCINATION_SUBMISSION_STATUSES = ['NEEDS_INFO', 'PENDING', 'FAILED', 'SENT', 'AMENDED'] as const;
export const vaccinationSubmissionStatusSchema = z.enum(VACCINATION_SUBMISSION_STATUSES);
export type VaccinationSubmissionStatus = z.infer<typeof vaccinationSubmissionStatusSchema>;

/** Khoảng ngày xem tối đa (tính cả hai đầu). */
export const VACCINATION_SUBMISSION_MAX_DAYS = 93;
const dateSchema = z.string().date('Ngày không hợp lệ.');
export const listVaccinationSubmissionsQuerySchema = z
  .object({
    status: vaccinationSubmissionStatusSchema.optional(),
    search: z.string().trim().max(100).optional(),
    dateFrom: dateSchema,
    dateTo: dateSchema,
    limit: z.coerce.number().int().min(1).max(500).default(30),
  })
  .refine((v) => v.dateFrom <= v.dateTo, { message: 'Từ ngày phải trước hoặc bằng đến ngày.', path: ['dateTo'] })
  .refine((v) => (Date.parse(v.dateTo) - Date.parse(v.dateFrom)) / 86_400_000 < VACCINATION_SUBMISSION_MAX_DAYS, { message: `Chọn khoảng tối đa ${VACCINATION_SUBMISSION_MAX_DAYS} ngày.`, path: ['dateTo'] });
export type ListVaccinationSubmissionsQuery = z.infer<typeof listVaccinationSubmissionsQuerySchema>;

export const vaccinationSubmissionRowSchema = z.object({
  id: z.string().uuid(),
  administeredAt: z.string(),
  patient: z.object({ id: z.string().uuid(), fullName: z.string(), patientCode: z.string() }),
  /** Tên sản phẩm đã tiêm (không có thì tên vắc-xin phòng bệnh). */
  vaccineName: z.string(),
  doseNo: z.number().int(),
  batchNo: z.string().nullable(),
  status: vaccinationSubmissionStatusSchema,
  attempts: z.number().int(),
  lastAttemptAt: z.string().nullable(),
  nextAttemptAt: z.string().nullable(),
  sentAt: z.string().nullable(),
  /** Nguyên văn lỗi hệ thống quốc gia trả về, hoặc lý do chưa gửi được. */
  errors: z.array(z.string()),
  missing: z.array(vaccinationInteropMissingSchema),
});
export type VaccinationSubmissionRow = z.infer<typeof vaccinationSubmissionRowSchema>;

export const listVaccinationSubmissionsResponseSchema = z.object({
  items: z.array(vaccinationSubmissionRowSchema),
  /** Số dòng của trạng thái đang lọc. */
  total: z.number().int(),
  /** Số mũi theo từng trạng thái trong khoảng ngày và ô tìm (không phụ thuộc trạng thái đang lọc). */
  counts: z.object({ ALL: z.number().int(), NEEDS_INFO: z.number().int(), PENDING: z.number().int(), FAILED: z.number().int(), SENT: z.number().int(), AMENDED: z.number().int() }),
  sendEnabled: z.boolean(),
});
export type ListVaccinationSubmissionsResponse = z.infer<typeof listVaccinationSubmissionsResponseSchema>;

export const vaccinationSubmissionActionResponseSchema = z.object({
  row: vaccinationSubmissionRowSchema,
  outcome: z.enum(['SENT', 'REJECTED', 'UNREACHABLE', 'NOT_CONFIGURED', 'NOT_READY']),
  message: z.string(),
});
export type VaccinationSubmissionActionResponse = z.infer<typeof vaccinationSubmissionActionResponseSchema>;
