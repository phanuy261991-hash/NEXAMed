import { z } from 'zod';

/**
 * Hồ sơ hành chính bệnh nhân (S2-01, PAT-01) — xem .claude/docs/data-model.md,
 * .claude/docs/clinical-workflow.md mục "Edge case cần xử lý đúng" (CCCD tuỳ chọn).
 */
export const PATIENT_GENDERS = ['male', 'female', 'other'] as const;
export const patientGenderSchema = z.enum(PATIENT_GENDERS);
export type PatientGender = z.infer<typeof patientGenderSchema>;

/** Nơi thường trú / nơi tạm trú / nơi ở hiện tại (Phụ lục I–III, Thông tư 26/2025/TT-BYT). */
export const RESIDENCE_TYPES = ['PERMANENT', 'TEMPORARY', 'CURRENT'] as const;
export type ResidenceType = (typeof RESIDENCE_TYPES)[number];

/**
 * Địa chỉ — cấu trúc tối thiểu cho v1 (chưa dùng mã địa giới hành chính chuẩn, xem
 * docs/product/future-modules-reference.md mục 2.1, để dành cho v3+ khi làm XML BHYT).
 * `neighborhood` (Khu phố) thêm ở docs/DECISIONS.md #034. `district` (Quận/Huyện) giữ lại để
 * tương thích ngược với dữ liệu cũ nhưng không còn input trên UI (đã sáp nhập 2 cấp Tỉnh→Xã).
 */
export const patientAddressSchema = z.object({
  street: z.string().min(1).optional(),
  ward: z.string().min(1).optional(),
  neighborhood: z.string().min(1).optional(),
  district: z.string().min(1).optional(),
  province: z.string().min(1).optional(),
  /** Loại nơi cư trú ghi trên đơn thuốc (TT 26/2025); bỏ trống = chưa phân loại. */
  residenceType: z.enum(RESIDENCE_TYPES).optional(),
});
export type PatientAddress = z.infer<typeof patientAddressSchema>;

/**
 * Quan hệ huyết thống cho Tiền sử gia đình có cấu trúc (Sprint 5) — khớp enum DB `FamilyRelation`.
 * `FAMILY_RELATION_LABELS` là nhãn tiếng Việt dùng chung web (Combobox/hiển thị tóm tắt).
 */
export const FAMILY_RELATIONS = [
  'FATHER',
  'MOTHER',
  'SIBLING',
  'PATERNAL_GRANDPARENT',
  'MATERNAL_GRANDPARENT',
] as const;
export const familyRelationSchema = z.enum(FAMILY_RELATIONS);
export type FamilyRelation = z.infer<typeof familyRelationSchema>;
export const FAMILY_RELATION_LABELS: Record<FamilyRelation, string> = {
  FATHER: 'Bố ruột',
  MOTHER: 'Mẹ ruột',
  SIBLING: 'Anh/Chị/Em ruột',
  PATERNAL_GRANDPARENT: 'Ông/Bà nội',
  MATERNAL_GRANDPARENT: 'Ông/Bà ngoại',
};

/**
 * Mở rộng hồ sơ hành chính (docs/DECISIONS.md #034). `ethnicity`/`nationality`/`occupation` đều
 * là mã (`code`) tham chiếu `reference_catalog` (ví dụ "VNM", "1"; `occupation` đảo ngược tiếp
 * sau #034 — không có nguồn dữ liệu chính thức nên không seed cứng), chọn qua dropdown ở web; vẫn
 * khai `z.string()` tự do ở tầng này (không validate khớp danh mục) để không chặn sửa hồ sơ cũ có
 * giá trị dạng tên tự do lưu trước khi đổi. `insuranceNumber` độc lập với module Thẻ BHYT
 * (`insurance_card`, S2-04 chưa làm) — chỉ lưu/hiển thị, không tính chi trả.
 */
const patientRequestFieldsSchema = z.object({
  fullName: z.string().min(1),
  dob: z.string().date(),
  gender: patientGenderSchema,
  phone: z.string().min(8).max(15),
  nationalId: z.string().min(9).max(12).optional(),
  nationalIdIssuedAt: z.string().date().optional(),
  nationalIdIssuedPlace: z.string().min(1).optional(),
  ethnicity: z.string().min(1).optional(),
  nationality: z.string().min(1).optional(),
  occupation: z.string().min(1).optional(),
  insuranceNumber: z.string().min(1).optional(),
  address: patientAddressSchema.optional(),
  allergyNote: z.string().optional(),
  // Tiền sử bản thân (docs/DECISIONS.md #068) — GIỮ NGUYÊN làm ghi chú bổ sung tự do cạnh chip
  // bệnh lý nền (Sprint 5, xem conditionCodes), chung mọi lượt khám, sửa tại chỗ.
  personalHistory: z.string().optional(),
  relativeFullName: z.string().min(1).optional(),
  relativeRelationship: z.string().min(1).optional(),
  relativePhone: z.string().min(1).optional(),
  relativeAddress: z.string().min(1).optional(),
  // Dị nguyên đã biết (Sprint 4, chốt 2026-08-25) — liên kết danh mục "Dị nguyên" có sẵn
  // (allergen_catalog) thay vì chỉ đọc `allergyNote` tự do, phục vụ PRE-03 (đối chiếu dị ứng lúc kê
  // đơn) chính xác hơn. THAY THẾ TOÀN BỘ danh sách khi có mặt (không diff từng phần tử, cùng khuôn
  // `saveDiagnosesRequestSchema`) — `allergyNote` GIỮ NGUYÊN làm ghi chú bổ sung tự do, không đổi ý
  // nghĩa/xoá field này.
  allergenIds: z.array(z.string().uuid()).optional(),
  // Bệnh lý nền + thói quen/lối sống, dữ liệu có cấu trúc (Sprint 5) — mã ICD-10 (thói quen dùng
  // Chương XXI Z72.x, KHÔNG tách trường riêng). THAY THẾ TOÀN BỘ khi có mặt, cùng ngữ nghĩa
  // `allergenIds`.
  conditionCodes: z.array(z.string().min(1)).optional(),
  // Tiền sử gia đình có cấu trúc (Sprint 5) — thay `familyHistory` text tự do cũ (cột DB giữ
  // nguyên, không còn nhận từ client). THAY THẾ TOÀN BỘ khi có mặt.
  familyHistoryRows: z
    .array(
      z.object({
        relation: familyRelationSchema,
        icd10Code: z.string().min(1),
        ageOfOnsetYears: z.number().int().min(0).max(120).optional(),
      }),
    )
    .optional(),
});

/** Ngưỡng tuổi trưởng thành — dùng cho ràng buộc CCCD bắt buộc bên dưới (docs/DECISIONS.md #035). */
const ADULT_AGE_THRESHOLD = 18;

const VIETNAM_UTC_OFFSET_MINUTES = 7 * 60;

/** Quy đổi 1 mốc UTC bất kỳ về "ngày lịch Việt Nam" — cùng kỹ thuật `getVietnamDateString()` ở
 * `packages/core/src/date/vietnam-day-range.ts` (không import được từ đây vì `packages/core` phụ
 * thuộc NGƯỢC LẠI `packages/shared`, xem package.json — đành lặp lại đúng 4 dòng tính toán). */
function toVietnamCalendarDay(d: Date): { year: number; month: number; date: number } {
  const shifted = new Date(d.getTime() + VIETNAM_UTC_OFFSET_MINUTES * 60_000);
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth(), date: shifted.getUTCDate() };
}

/**
 * Tuổi tròn năm tính từ `dob` (chuỗi `YYYY-MM-DD`) tới `now` — so sánh theo NGÀY LỊCH VIỆT NAM,
 * KHÔNG theo giờ hệ thống của máy chạy server (CLAUDE.md: "không dùng `new Date()` phía server để
 * cắt mốc ngày"). Bug thật phát hiện 17/09/2026: bản cũ dùng thẳng `now.getMonth()/getDate()` theo
 * giờ LOCAL của tiến trình Node — chỉ tình cờ đúng trên máy dev đặt múi giờ Asia/Saigon, sai đúng
 * vào khung 00:00-07:00 giờ VN mỗi ngày (lúc `new Date()` dựng từ UTC vẫn còn là "hôm qua" nếu múi
 * giờ server khác Asia/Saigon, ví dụ server cloud mặc định UTC) — khiến người vừa đủ 18 tuổi bị
 * tính nhầm thành chưa đủ hoặc ngược lại. Tham số `now` chỉ để test tái lập được.
 */
export function calculateAgeYears(dob: string, now: Date = new Date()): number {
  const birth = toVietnamCalendarDay(new Date(dob));
  const today = toVietnamCalendarDay(now);
  let age = today.year - birth.year;
  const hasHadBirthdayThisYear = today.month > birth.month || (today.month === birth.month && today.date >= birth.date);
  if (!hasHadBirthdayThisYear) age -= 1;
  return age;
}

/** Số tháng tuổi tròn (theo lịch Asia/Saigon, cùng cách `calculateAgeYears`) — dùng cho mốc "trẻ dưới 72 tháng" trên đơn thuốc (Thông tư 26/2025). `now` chỉ để test tái lập được. */
export function calculateAgeMonths(dob: string, now: Date = new Date()): number {
  const birth = toVietnamCalendarDay(new Date(dob));
  const today = toVietnamCalendarDay(now);
  let months = (today.year - birth.year) * 12 + (today.month - birth.month);
  if (today.date < birth.date) months -= 1;
  return Math.max(0, months);
}

/**
 * Tuổi hiển thị (gói Nhi N1-6, docs/DECISIONS.md #330, MỌI công ty): dưới 1 tháng "N ngày"; 1 đến dưới 12 tháng "X tháng Y ngày" (ngày lẻ 0 thì bỏ);
 * 12 đến dưới 36 tháng "N tháng"; từ 36 tháng "N tuổi". Theo ngày lịch Việt Nam. Bản web ở `apps/web/src/shared/format/age.ts` (web không import giá trị từ gói này) — hai bản dùng chung bảng ca trong spec.
 */
export function formatPatientAge(dob: string, now: Date = new Date()): string {
  const birth = toVietnamCalendarDay(new Date(dob));
  const today = toVietnamCalendarDay(now);
  let months = (today.year - birth.year) * 12 + (today.month - birth.month);
  if (today.date < birth.date) months -= 1;
  if (months < 0) return '';
  if (months >= 36) return `${Math.floor(months / 12)} tuổi`;
  if (months >= 12) return `${months} tháng`;
  // Mốc "tròn tháng": cùng ngày của tháng thứ `months` sau ngày sinh, kẹp về cuối tháng nếu tháng đó ngắn hơn (31/1 + 1 tháng = 28/2).
  const anchorIndex = birth.year * 12 + birth.month + months;
  const anchorYear = Math.floor(anchorIndex / 12);
  const anchorMonth = anchorIndex % 12;
  const lastDay = new Date(Date.UTC(anchorYear, anchorMonth + 1, 0)).getUTCDate();
  const anchor = Date.UTC(anchorYear, anchorMonth, Math.min(birth.date, lastDay));
  const days = Math.round((Date.UTC(today.year, today.month, today.date) - anchor) / 86_400_000);
  if (months === 0) return `${days} ngày`;
  return days === 0 ? `${months} tháng` : `${months} tháng ${days} ngày`;
}

/**
 * PAT-01 mở rộng (docs/DECISIONS.md #035, yêu cầu chủ dự án): bệnh nhân từ 18 tuổi bắt buộc có
 * CCCD; dưới 18 vẫn tuỳ chọn (khớp edge case "trẻ em/người không giấy tờ" đã có ở
 * .claude/docs/clinical-workflow.md). **Chỉ áp cho TẠO MỚI** — không áp lại cho sửa hồ sơ (tránh
 * chặn sửa các hồ sơ người lớn đã tạo trước khi có ràng buộc này mà chưa có CCCD).
 */
export const createPatientRequestSchema = patientRequestFieldsSchema.superRefine((data, ctx) => {
  if (isAdultNationalIdMissing(data.dob, data.nationalId)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['nationalId'], message: ADULT_NATIONAL_ID_MESSAGE });
  }
});

/**
 * Luật "từ 18 tuổi bắt buộc CCCD" nay TUỲ PHÒNG KHÁM (công tắc `adultNationalIdRequired`, docs/DECISIONS.md #313): máy chủ đọc công tắc rồi mới áp. `createPatientFieldsSchema` = mọi luật của
 * form thêm hồ sơ TRỪ luật tuổi; `isAdultNationalIdMissing` là phép kiểm tuổi để áp khi công tắc BẬT (form thêm, Tiếp nhận và Nhập Excel dùng chung một luật).
 */
export const createPatientFieldsSchema = patientRequestFieldsSchema;
export const ADULT_NATIONAL_ID_MESSAGE = `Bệnh nhân từ ${ADULT_AGE_THRESHOLD} tuổi trở lên bắt buộc nhập CCCD/CMND.`;
export function isAdultNationalIdMissing(dob: string, nationalId: string | undefined | null): boolean {
  return calculateAgeYears(dob) >= ADULT_AGE_THRESHOLD && !nationalId;
}
export type CreatePatientRequest = z.infer<typeof createPatientRequestSchema>;

/** Sửa hồ sơ — bắt buộc gửi kèm `version` đang có ở client cho optimistic locking. */
export const updatePatientRequestSchema = patientRequestFieldsSchema.partial().extend({
  version: z.number().int().positive(),
  /** Người sửa đang thấy đủ bệnh nền và tiền sử gia đình (#373). Không gửi thì máy chủ giữ lại các dòng hạn chế xem đang có. */
  sawRestrictedHistory: z.boolean().optional(),
});
export type UpdatePatientRequest = z.infer<typeof updatePatientRequestSchema>;

/**
 * Dòng trong danh sách — không kèm CCCD đầy đủ. `nationalIdMasked` (docs/DECISIONS.md #034, cột
 * CCCD ở màn hình Danh sách bệnh nhân) chỉ lộ 4 số cuối ("••••1234"), không phải giá trị giải mã
 * đầy đủ như `patientDetailSchema.nationalId` — vẫn giữ tinh thần "tránh lộ nguyên CCCD trên màn
 * hình dùng chung" dù server phải giải mã để cắt lấy 4 số cuối.
 */
export const patientSummarySchema = z.object({
  id: z.string().uuid(),
  patientCode: z.string(),
  fullName: z.string(),
  dob: z.string(),
  gender: patientGenderSchema,
  phone: z.string(),
  hasNationalId: z.boolean(),
  nationalIdMasked: z.string().nullable(),
  /** Có CCCD nhưng KHÔNG giải mã được (khoá hệ thống không khớp dữ liệu, #262) — giao diện hiện "Không đọc được" thay vì để trống. */
  nationalIdUnreadable: z.boolean(),
  address: patientAddressSchema.nullable(),
  version: z.number().int(),
});
export type PatientSummary = z.infer<typeof patientSummarySchema>;

/**
 * Chi tiết một hồ sơ — kèm CCCD đã giải mã (chỉ khi xem đúng 1 bản ghi, không phải danh sách).
 * `photoUrl`: signed URL có hạn tính tại thời điểm response (không phải giá trị lưu DB — DB chỉ
 * giữ `photoKey`), null khi chưa có ảnh. Xem `apps/api/src/infrastructure/storage/signed-url.ts`.
 */
/** Một dị nguyên đã gán cho bệnh nhân — `allergenGroupName` denormalized (join ở tầng service), cùng khuôn `AllergenItem`. */
export const patientAllergenItemSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  allergenGroupName: z.string(),
});
export type PatientAllergenItem = z.infer<typeof patientAllergenItemSchema>;

/** Một bệnh lý nền/thói quen đã gán cho bệnh nhân (Sprint 5) — `icd10Name` denormalized (join ở tầng service). */
export const patientConditionItemSchema = z.object({
  icd10Code: z.string(),
  icd10Name: z.string(),
});
export type PatientConditionItem = z.infer<typeof patientConditionItemSchema>;

/** Một dòng Tiền sử gia đình (Sprint 5) — `icd10Name` denormalized, `relationLabel` tiện hiển thị (server tự map từ `FAMILY_RELATION_LABELS`). */
export const patientFamilyHistoryItemSchema = z.object({
  id: z.string().uuid(),
  relation: familyRelationSchema,
  relationLabel: z.string(),
  icd10Code: z.string(),
  icd10Name: z.string(),
  ageOfOnsetYears: z.number().int().nullable(),
});
export type PatientFamilyHistoryItem = z.infer<typeof patientFamilyHistoryItemSchema>;

export const patientDetailSchema = patientSummarySchema.extend({
  /** Mã trong sổ/phần mềm cũ (nhập từ Excel, #308) — chỉ để tra cứu/đối chiếu; `null` nếu không có. */
  legacyCode: z.string().nullable(),
  nationalId: z.string().nullable(),
  nationalIdIssuedAt: z.string().nullable(),
  nationalIdIssuedPlace: z.string().nullable(),
  ethnicity: z.string().nullable(),
  nationality: z.string().nullable(),
  occupation: z.string().nullable(),
  insuranceNumber: z.string().nullable(),
  address: patientAddressSchema.nullable(),
  allergyNote: z.string().nullable(),
  personalHistory: z.string().nullable(),
  relativeFullName: z.string().nullable(),
  relativeRelationship: z.string().nullable(),
  relativePhone: z.string().nullable(),
  relativeAddress: z.string().nullable(),
  allergens: z.array(patientAllergenItemSchema),
  // Bệnh lý nền + thói quen/lối sống, Tiền sử gia đình có cấu trúc (Sprint 5) — thay
  // `familyHistory` text tự do cũ (cột DB giữ nguyên, không còn trả trong response nữa).
  conditions: z.array(patientConditionItemSchema),
  familyHistoryRows: z.array(patientFamilyHistoryItemSchema),
  /** Có bệnh nền hoặc tiền sử gia đình hạn chế xem mà người đang xem không thấy (#373). */
  hasRestrictedHistory: z.boolean(),
  photoUrl: z.string().nullable(),
  mergedIntoId: z.string().uuid().nullable(),
});
export type PatientDetail = z.infer<typeof patientDetailSchema>;

/** Phân trang cursor — không dùng offset, xem .claude/docs/architecture.md. */
export const listPatientsResponseSchema = z.object({
  items: z.array(patientSummarySchema),
  nextCursor: z.string().nullable(),
});
export type ListPatientsResponse = z.infer<typeof listPatientsResponseSchema>;

/**
 * `q` (PAT-02) — tìm theo tên (không dấu), số điện thoại, hoặc mã bệnh nhân, cùng một ô nhập.
 * Không phân biệt tìm theo trường nào — service tự thử khớp cả ba theo kiểu dữ liệu của `q`.
 */
export const listPatientsQuerySchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().min(1).max(100).optional(),
  // Mặc định `created_asc` (giữ nguyên hành vi cũ — Danh sách bệnh nhân không truyền tham số này).
  // `created_desc` phục vụ popup "Tìm kiếm khách hàng" hiện sẵn vài hồ sơ mới tạo gần đây khi chưa
  // gõ tiêu chí tìm (id là UUIDv7 nên sắp theo id tương đương sắp theo thời điểm tạo).
  sort: z.enum(['created_asc', 'created_desc']).default('created_asc'),
});
export type ListPatientsQuery = z.infer<typeof listPatientsQuerySchema>;

/**
 * PAT-03 — chống trùng "mềm": gọi TRƯỚC khi `POST /patients` để cảnh báo nghi trùng tên + ngày
 * sinh (trùng CCCD đã chặn cứng bằng DB constraint ở S2-01, không cần endpoint này). Không chặn
 * tạo mới — chỉ trả danh sách hồ sơ đã có khớp để client tự quyết định tiếp tục hay không.
 */
export const checkPatientDuplicateQuerySchema = z.object({
  fullName: z.string().min(1),
  dob: z.string().date(),
});
export type CheckPatientDuplicateQuery = z.infer<typeof checkPatientDuplicateQuerySchema>;

export const checkPatientDuplicateResponseSchema = z.object({
  items: z.array(patientSummarySchema),
});
export type CheckPatientDuplicateResponse = z.infer<typeof checkPatientDuplicateResponseSchema>;

/**
 * Tra trùng SĐT — KHÁC PAT-03 (không chặn/không phải "nghi trùng hồ sơ"): số điện thoại được
 * phép trùng thật sự (ví dụ một phụ huynh dùng chung SĐT cho nhiều con), yêu cầu chủ dự án. Dùng
 * ở 2 nơi: (1) form Thêm/Sửa hồ sơ — cảnh báo mềm liệt kê tên+mã đã dùng SĐT này, không chặn lưu;
 * (2) trang Tiếp nhận — liệt kê để lễ tân CHỌN đúng khách hàng khi tra theo SĐT đã đặt lịch.
 * Khớp CHÍNH XÁC số điện thoại (không phải `startsWith` như tìm kiếm PAT-02) — dùng index có sẵn
 * `(tenant_id, phone)`. `excludePatientId`: bỏ qua chính hồ sơ đang sửa (tránh tự cảnh báo với
 * chính mình khi không đổi SĐT).
 */
export const patientByPhoneQuerySchema = z.object({
  phone: z.string().min(8).max(15),
  excludePatientId: z.string().uuid().optional(),
});
export type PatientByPhoneQuery = z.infer<typeof patientByPhoneQuerySchema>;

export const patientByPhoneResponseSchema = z.object({
  items: z.array(patientSummarySchema),
});
export type PatientByPhoneResponse = z.infer<typeof patientByPhoneResponseSchema>;

/**
 * Tra trùng CCCD — dùng ở màn hình "Tiếp nhận bệnh nhân" (mockup đã duyệt): gõ CCCD tự tra, khớp
 * thì tự điền + khoá 4 field định danh (CCCD/Mã BN/Họ tên/Ngày sinh). KHÁC `by-phone`: CCCD chặn
 * trùng cứng bằng DB constraint C3 (`.claude/docs/data-model.md`) nên tối đa 1 kết quả — vẫn trả
 * `items` mảng (cùng hình dạng `patientByPhoneResponseSchema`) để nơi gọi dùng chung một kiểu xử
 * lý. Băm ở tầng service bằng `hashForLookup` đã có (cùng cơ chế `national_id_hash` lúc tạo/sửa),
 * không lộ CCCD người khác qua endpoint này.
 */
export const patientByNationalIdQuerySchema = z.object({
  nationalId: z.string().min(9).max(12),
  excludePatientId: z.string().uuid().optional(),
});
export type PatientByNationalIdQuery = z.infer<typeof patientByNationalIdQuerySchema>;

export const patientByNationalIdResponseSchema = z.object({
  items: z.array(patientSummarySchema),
});
export type PatientByNationalIdResponse = z.infer<typeof patientByNationalIdResponseSchema>;

/**
 * Gộp hồ sơ trùng (S5-06, PAT-04) — `sourceId` bị gộp VÀO `targetId` (giữ lại). Không xoá `sourceId`,
 * chỉ đặt `merged_into_id`, chuyển toàn bộ `encounter` + 3 bảng tiền sử có cấu trúc (dị nguyên/bệnh
 * lý nền/tiền sử gia đình) sang `targetId`. `.refine` chặn tự gộp chính nó ngay ở tầng validate.
 */
export const mergePatientsRequestSchema = z
  .object({
    sourceId: z.string().uuid(),
    targetId: z.string().uuid(),
  })
  .refine((d) => d.sourceId !== d.targetId, { message: 'Không thể gộp một hồ sơ với chính nó.', path: ['targetId'] });
export type MergePatientsRequest = z.infer<typeof mergePatientsRequestSchema>;

export const mergePatientsResponseSchema = z.object({
  sourceId: z.string().uuid(),
  targetId: z.string().uuid(),
  movedEncounterCount: z.number().int(),
});
export type MergePatientsResponse = z.infer<typeof mergePatientsResponseSchema>;
