import { z } from 'zod';
import { SPECIMEN_GROUP_ABBREVIATION_MAX, specimenCapColorSchema } from './specimen-tube';

/**
 * Danh mục dùng chung toàn hệ thống (Dân tộc, Quốc tịch — đảo ngược docs/DECISIONS.md #034 phần
 * `ethnicity`/`nationality`). `PATIENT_SOURCE` (Nguồn khách hàng) và `EXAM_TYPE` (Loại khám) —
 * Sprint 3 phần Tiếp nhận, tái dùng nguyên module này thay vì tạo bảng riêng (cùng hình dạng:
 * danh sách tên có sắp xếp, quản lý qua Cấu hình). `RECEPTION_TYPE`/`EXAM_FORM`/`PRIORITY_REASON`/
 * `PRICE_TYPE` — thiết kế lại "Tiếp nhận bệnh nhân" (mockup đã duyệt): Loại tiếp nhận, Hình thức
 * khám, Lý do ưu tiên, Loại giá dịch vụ — cùng lý do tái dùng bảng này thay vì 4 bảng riêng, quản
 * lý qua UI (thêm/sửa/ẩn) như `PATIENT_SOURCE`/`EXAM_TYPE`. `PRICE_TYPE` là danh mục PHẲNG độc
 * lập, dùng làm "nhãn loại giá" cho bảng `exam_type_price` (docs/DECISIONS.md #079, 2026-08-26 —
 * mở rộng phạm vi v1, xem `examTypePriceItemSchema` bên dưới) — bảng giá đa mức THEO TENANT cho
 * từng dịch vụ khám (`EXAM_TYPE`), khác chính bảng `reference_catalog` này (toàn hệ thống).
 * `OCCUPATION` (Nghề nghiệp) — đảo ngược tiếp phần `occupation` của #034 (không có nguồn dữ liệu
 * chính thức như Dân tộc/Quốc tịch, không seed cứng — quản lý qua UI như `PATIENT_SOURCE`).
 * Quản lý được qua API bởi `clinic_admin` (`reference_catalog.manage`), mọi vai trò lâm sàng đọc
 * được (`reference_catalog.read`). Xem `.claude/docs/data-model.md` mục `reference_catalog`.
 */
export const referenceCatalogCategorySchema = z.enum([
  'ETHNICITY',
  'NATIONALITY',
  'PATIENT_SOURCE',
  'EXAM_TYPE',
  'RECEPTION_TYPE',
  'EXAM_FORM',
  'PRIORITY_REASON',
  'PRICE_TYPE',
  'OCCUPATION',
  // Danh mục quản lý tài khoản nhân sự (mở rộng ADM-01) — Học vị/học hàm, Chức danh (không seed
  // cứng, giống OCCUPATION), Trạng thái làm việc/Hình thức làm việc (seed giá trị mặc định, xem
  // packages/core/src/reference-catalog/data.ts).
  'ACADEMIC_TITLE',
  'STAFF_POSITION',
  'EMPLOYMENT_STATUS',
  'EMPLOYMENT_TYPE',
  // Đơn vị tính (ví dụ "Viên", "Lọ", "Chai") — chủ dự án yêu cầu trực tiếp 2026-08-26. Mã tự
  // sinh (giống 4 category nhân sự ở trên), có thêm `description` (chỉ category này dùng).
  'UNIT',
  // Hình thức thanh toán (Thu ngân, chủ dự án yêu cầu trực tiếp 2026-08-27) — thay Postgres enum
  // cố định trước đây trên `payment.method`/`invoice.pendingPaymentMethod`. Mã tự sinh, seed sẵn
  // 2 dòng mặc định (CASH/BANK_TRANSFER, xem migration `20260827121000_seed_payment_method_catalog`).
  'PAYMENT_METHOD',
  // Loại thu chi (chủ dự án yêu cầu trực tiếp 2026-09-05) — chuẩn bị cho chức năng "Thu chi tại
  // quầy" (Sổ quỹ) sắp làm, mã tự sinh như UNIT/PAYMENT_METHOD. KHÔNG seed cứng (không có nguồn dữ
  // liệu chính thức). Có thêm `direction` (Chi tiền/Thu tiền, 2 giá trị CỐ ĐỊNH — xem
  // `referenceCatalogDirectionSchema` bên dưới), khác các category khác không có trường này.
  'INCOME_EXPENSE_TYPE',
  // Kho Thuốc & Vật tư y tế GĐ1 (docs/DECISIONS.md #146) — Hoạt chất chuẩn (drug_ingredient.
  // active_ingredient_code), Nhóm thuốc, Đường dùng. Không seed cứng, mã tự sinh như UNIT.
  'ACTIVE_INGREDIENT',
  'DRUG_GROUP',
  'DRUG_ROUTE',
  // Mở rộng #151 (rà soát chi tiết theo tài liệu quy chuẩn kho thuốc/VTYT, chủ dự án xác nhận qua
  // nhiều lượt) — Dạng bào chế/Điều kiện bảo quản/Nước sản xuất/Vị trí lưu kho CHỈ có ý nghĩa với
  // `drug.itemType==='MEDICINE'` (VTYT giữ nguyên hoãn). Hãng sản xuất (`MANUFACTURER`) áp dụng cho
  // CẢ 2 loại — kế thừa field `drug.manufacturer` đã có từ S4-03 (nay chuyển sang danh mục, dữ liệu
  // text cũ được backfill thành các dòng danh mục qua migration). Không seed cứng, mã tự sinh như
  // UNIT/DRUG_GROUP — có "thêm nhanh" ngay tại ô chọn trong form Thêm/Sửa thuốc (`Combobox`
  // `allowCreate`).
  'DOSAGE_FORM',
  'STORAGE_CONDITION',
  'MANUFACTURER',
  'COUNTRY_OF_ORIGIN',
  'STORAGE_LOCATION',
  // "Thời điểm dùng thuốc" (docs/DECISIONS.md #155) — chỉ dùng làm gợi ý ghép câu cho ô text tự do
  // `drug.usageInstruction`/`prescriptionItem.instruction` có sẵn, KHÔNG thêm cột mới nào. "Cách
  // dùng" (M01-M99) trong file gốc bị bỏ hẳn vì ~80% trùng lặp với DRUG_ROUTE/DOSAGE_FORM.
  'DRUG_USAGE_TIMING',
  // Từ điển viết tắt chẩn đoán cho "Gợi ý mã ICD-10" (docs/DECISIONS.md #206) — `code` = từ viết tắt
  // (MỘT từ, chữ/số, server chuẩn hoá chữ thường), `name` = cách viết đầy đủ. CHỈ đổi chữ thành
  // chữ, không map ra mã ICD. Nhập tay `code` (không tự sinh), seed sẵn 11 mục bằng migration.
  'ICD10_ABBREVIATION',
  // Cận lâm sàng GĐ1 (docs/DECISIONS.md #212) — Nhóm dịch vụ kỹ thuật (Huyết học/X-quang...) và Mẫu bệnh
  // phẩm (Máu EDTA/Nước tiểu...). Không seed cứng, mã tự sinh.
  'TECH_SERVICE_CATEGORY',
  'SPECIMEN_TYPE',
  // Cận lâm sàng GĐ2 (docs/DECISIONS.md #212) — Đơn vị kết quả xét nghiệm (g/L, mmol/L...), seed sẵn đơn vị phổ biến, mã tự sinh.
  'LAB_RESULT_UNIT',
  // Liên thông đơn thuốc quốc gia GĐ3 (docs/DECISIONS.md #242, mockup 8b) — Hình thức điều trị (đơn loại C). `code` = MÃ SỐ của Bộ Y tế (nhập tay, chỉ chữ số), `name` = tên hiển thị.
  'TREATMENT_FORM',
  // "Khách không làm dịch vụ" (docs/DECISIONS.md #280) — lý do thu ngân chọn khi bỏ một dịch vụ kỹ
  // thuật bác sĩ đã chỉ định. Mã tự sinh như UNIT; seed sẵn 5 lý do hay gặp bằng migration (phòng
  // khám sửa/thêm/ẩn được). Lý do được lưu lên dòng chỉ định và IN ra bệnh án, nên sửa tên ở đây là
  // đổi chữ trên bệnh án in về sau — dòng đã dùng chỉ ẩn, không xoá cứng (đúng khuôn mọi danh mục).
  'SERVICE_DECLINE_REASON',
  // "Phân nhóm VTYT" (docs/DECISIONS.md #297) — danh mục MỞ cho vật tư y tế (dùng lại cột drug.drug_group_code), thêm nhanh ở ô chọn; seed sẵn 3 giá trị khởi tạo.
  'SUPPLY_GROUP',
  // "Cách sinh" của Tiền sử sinh (gói Nhi N1, docs/DECISIONS.md #331) — danh mục MỞ: 3 mã cố định seed sẵn (NORMAL/CESAREAN/ASSISTED), phòng khám thêm/sửa/ẩn được; mã mới tự sinh.
  'BIRTH_DELIVERY_METHOD',
  // Loại lịch hẹn (gói Nhi N-HT, docs/DECISIONS.md #339) — 5 mã seed (KHAM_BENH/TAI_KHAM/DINH_DUONG/TIEM_CHUNG/KHAC), phòng khám thêm/sửa/ẩn được; mã mới tự sinh.
  'APPOINTMENT_TYPE',
  // Nhóm dị ứng chéo (docs/DECISIONS.md #338) — nhóm hoạt chất dị ứng chéo (Penicillin, Cephalosporin...). `code` seed là mã cố định nguồn, mục phòng khám thêm tự sinh mã; `altNames` để khớp dị nguyên viết tên khác.
  'CROSS_ALLERGY_GROUP',
]);
export type ReferenceCatalogCategory = z.infer<typeof referenceCatalogCategorySchema>;

/** Mã ATC (WHO) — 7 ký tự (1 chữ, 2 số, 2 chữ, 2 số), KHÔNG bắt buộc (#338). Cùng quy tắc CHECK `reference_catalog_atc_code_chk` ở DB. */
export const ATC_CODE_PATTERN = /^[A-Z][0-9]{2}[A-Z]{2}[0-9]{2}$/;
export const atcCodeSchema = z.string().trim().toUpperCase().regex(ATC_CODE_PATTERN, 'Mã ATC gồm 7 ký tự, ví dụ J01CA04.');

/** Mỗi mục `ACTIVE_INGREDIENT`/`CROSS_ALLERGY_GROUP` có tối đa bấy nhiêu tên gọi khác, mỗi tên tối đa 120 ký tự. */
export const CATALOG_ALT_NAMES_MAX = 20;
export const catalogAltNamesSchema = z.array(z.string().trim().min(1).max(120)).max(CATALOG_ALT_NAMES_MAX);

/**
 * `code` của category `ICD10_ABBREVIATION` phải là ĐÚNG MỘT từ (chữ/số, không khoảng trắng/dấu câu) —
 * bộ tách cụm của "Gợi ý mã ICD-10" khớp NGUYÊN TỪ nên "t.h.a" hay "tăng HA" không bao giờ khớp được.
 */
export const ICD10_ABBREVIATION_CODE_PATTERN = /^[\p{L}\p{N}]+$/u;

/** Dạng lưu/so khớp của từ viết tắt: viết thường + NFC (cùng cách `tokenizeVietnamese` ở `packages/core` chuẩn hoá từng từ). */
export function normalizeIcd10AbbreviationCode(raw: string): string {
  return raw.trim().toLowerCase().normalize('NFC');
}

/**
 * "Loại" của một mục `INCOME_EXPENSE_TYPE` — CHỈ 2 giá trị cố định, không quản lý/mở rộng được qua
 * UI (khác `code`/`name` của chính category này) — đại diện dòng tiền ra (`EXPENSE`, "Chi tiền")
 * hay vào (`INCOME`, "Thu tiền") khi mục này được chọn ở chức năng Thu chi tại quầy.
 */
export const referenceCatalogDirectionSchema = z.enum(['EXPENSE', 'INCOME']);
export type ReferenceCatalogDirection = z.infer<typeof referenceCatalogDirectionSchema>;

/**
 * 1 dòng "Đơn giá dịch vụ" (`exam_type_price`, docs/DECISIONS.md #079, 2026-08-26) — thuộc về
 * MỘT tenant + MỘT mục `reference_catalog` category `EXAM_TYPE` (`examTypeCode`). `priceTypeCode`/
 * `unitCode` là mã tham chiếu `reference_catalog` (category `PRICE_TYPE`/`UNIT`), lưu thẳng
 * string — không FK thật (cùng cách `patient.ethnicity` tham chiếu category `ETHNICITY`). Cùng
 * (examTypeCode, priceTypeCode) KHÔNG được có 2 dòng còn hiệu lực với khoảng ngày chồng lấn nhau
 * (C20, ép ở DB bằng exclusion constraint — không chỉ validate tầng ứng dụng).
 */
export const examTypePriceInputSchema = z
  .object({
    priceTypeCode: z.string().min(1),
    amount: z.number().int().nonnegative(),
    unitCode: z.string().min(1),
    /** Định dạng "YYYY-MM-DD" (không giờ — đây là ngày lịch, không phải mốc thời gian). */
    effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    effectiveTo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  })
  .refine((v) => v.effectiveTo === undefined || v.effectiveTo >= v.effectiveFrom, {
    message: 'Ngày kết thúc phải sau hoặc bằng Ngày hiệu lực',
    path: ['effectiveTo'],
  });
export type ExamTypePriceInput = z.infer<typeof examTypePriceInputSchema>;

export const examTypePriceItemSchema = examTypePriceInputSchema.and(z.object({ id: z.string().uuid() }));
export type ExamTypePriceItem = z.infer<typeof examTypePriceItemSchema>;

/**
 * `price` (đồng) — CHỈ có ý nghĩa với category `EXAM_TYPE` (giá tham khảo của loại khám), `null`
 * với các category khác. v1 chỉ LƯU để hiển thị, không tính toán/xuất hoá đơn (viện phí ngoài
 * phạm vi CLAUDE.md) — xem docs/DECISIONS.md. `unit` (Đơn vị, ví dụ "Lượt"/"Buổi") — cùng bản chất
 * `price`, chỉ có ý nghĩa với `EXAM_TYPE`. `description` (Mô tả tự do) — chỉ có ý nghĩa với
 * category `UNIT` (Đơn vị tính, 2026-08-26), cùng bản chất `price`/`unit`.
 */
export const referenceCatalogItemSchema = z.object({
  id: z.string().uuid(),
  category: referenceCatalogCategorySchema,
  code: z.string(),
  name: z.string(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  price: z.number().int().nonnegative().nullable(),
  unit: z.string().nullable(),
  /** Chỉ có ý nghĩa với category EMPLOYMENT_STATUS — xem docs/DECISIONS.md (mở rộng ADM-01). */
  deactivatesAccount: z.boolean(),
  /** Chỉ có ý nghĩa với category UNIT/ACADEMIC_TITLE/STAFF_POSITION — xem docs/DECISIONS.md. */
  description: z.string().nullable(),
  /** Chỉ có ý nghĩa với category EXAM_TYPE — danh sách đơn giá còn hiệu lực (docs/DECISIONS.md #079). */
  prices: z.array(examTypePriceItemSchema).optional(),
  /**
   * "Chốt ca" (2026-09-03) — CHỈ có ý nghĩa với category PAYMENT_METHOD: hình thức thanh toán này
   * có gộp vào đối soát đếm két tiền mặt không. Tách cột riêng thay vì so khớp cứng code='CASH' —
   * cùng lý do `deactivatesAccount` (code sửa được qua UI).
   */
  countsAsCash: z.boolean(),
  /** Chỉ có ý nghĩa với category INCOME_EXPENSE_TYPE (Loại thu chi, 2026-09-05) — xem
   * `referenceCatalogDirectionSchema`. `null` với category khác. */
  direction: referenceCatalogDirectionSchema.nullable(),
  /** Mã liên thông BHYT (Quyết định 130/QĐ-BYT) — CHỈ có ý nghĩa với category DRUG_GROUP/
   * DRUG_ROUTE/DOSAGE_FORM, `null` với category khác. Chuẩn bị liên thông BHYT sau này (ngoài
   * phạm vi v1) — chỉ đọc, không có ô nhập ở UI. */
  bytCode: z.string().nullable(),
  /** "Tên đầy đủ chuẩn" — CHỈ có ý nghĩa với category DRUG_GROUP/DRUG_ROUTE/DOSAGE_FORM, `null`
   * với category khác. `name` giữ "Tên ngắn UI" gọn cho Combobox, cột này lưu tên đầy đủ theo
   * chuẩn ngành để không mất dữ liệu nguồn. */
  fullName: z.string().nullable(),
  /** Màu nắp ống — CHỈ có ý nghĩa với category SPECIMEN_TYPE (Mẫu bệnh phẩm, docs/DECISIONS.md #220), `null` với category khác. */
  capColor: specimenCapColorSchema.nullable(),
  /** Viết tắt in trên tem ống mẫu (≤ 4 ký tự) — CHỈ có ý nghĩa với category TECH_SERVICE_CATEGORY (Nhóm dịch vụ), `null` với category khác. */
  abbreviation: z.string().nullable(),
  /** Tên hiển thị kín — CHỈ category EXAM_TYPE (#367): có thì hàng đợi, thu ngân, giấy in dùng tên này. Người không có quyền quản lý danh mục nhận tên kín ở `name` và `null` ở đây. */
  discreetName: z.string().nullable(),
  /** Loại giá dịch vụ MẶC ĐỊNH (docs/DECISIONS.md #268) — CHỈ có ý nghĩa với category PRICE_TYPE, tối đa một mục/công ty; Tiếp nhận tự chọn sẵn mức này. Luôn `false` với category khác. */
  isDefault: z.boolean(),
  /** Mã ATC — CHỈ có ý nghĩa với ACTIVE_INGREDIENT, không bắt buộc (#338); `null` = chưa có. */
  atcCode: z.string().nullable(),
  /** Mã Nhóm dị ứng chéo của hoạt chất — CHỈ có ý nghĩa với ACTIVE_INGREDIENT (#338); `null` = không thuộc nhóm nào. */
  crossAllergyGroupCode: z.string().nullable(),
  /** Tên gọi khác — CHỈ có ý nghĩa với ACTIVE_INGREDIENT/CROSS_ALLERGY_GROUP (#338); mảng rỗng nếu không có. */
  altNames: z.array(z.string()),
  /** Khoá lạc quan (docs/DECISIONS.md #207) — gửi lại khi sửa/ẩn/khôi phục để server phát hiện người khác vừa lưu bản mới. */
  version: z.number().int().positive(),
});
export type ReferenceCatalogItem = z.infer<typeof referenceCatalogItemSchema>;

export const listReferenceCatalogResponseSchema = z.object({
  items: z.array(referenceCatalogItemSchema),
});
export type ListReferenceCatalogResponse = z.infer<typeof listReferenceCatalogResponseSchema>;

export const createReferenceCatalogRequestSchema = z.object({
  category: referenceCatalogCategorySchema,
  /**
   * Tuỳ chọn — bỏ trống thì server tự sinh mã ngắn ngẫu nhiên (không nhập tay), dùng cho 4
   * category nhân sự (ACADEMIC_TITLE/STAFF_POSITION/EMPLOYMENT_STATUS/EMPLOYMENT_TYPE, mở rộng
   * ADM-01, yêu cầu chủ dự án 2026-08-20) — web chỉ ẩn ô "Mã" cho 4 category này, backend không
   * hardcode danh sách category, chỉ tự sinh khi thiếu `code` bất kể category nào.
   */
  code: z.string().min(1).optional(),
  name: z.string().min(1),
  sortOrder: z.number().int().default(0),
  price: z.number().int().nonnegative().optional(),
  unit: z.string().min(1).optional(),
  deactivatesAccount: z.boolean().optional(),
  countsAsCash: z.boolean().optional(),
  description: z.string().min(1).optional(),
  /** Cho 5 category "chuẩn BYT" (DRUG_GROUP/DRUG_ROUTE/DOSAGE_FORM/STORAGE_CONDITION/
   * DRUG_USAGE_TIMING, xem `BYT_TAXONOMY_CATEGORIES` ở web) — mục do `clinic_admin` TỰ THÊM
   * (không có trong file nguồn BYT) mới cần 2 trường này; mục seed sẵn từ nguồn chính thức không
   * đi qua đường này nên không đụng tới cơ chế reseed đồng bộ lại theo mã đã có (đảo ngược một
   * phần #152/#153, chốt 17/09/2026) — web CHỈ cho nhập ở TẠO MỚI cho 5 category này, sửa lại vẫn
   * phải qua thao tác khác. Với category KHÔNG có nguồn seed cần bảo vệ (ACTIVE_INGREDIENT, chốt
   * 18/09/2026) thì `updateReferenceCatalogRequestSchema` cũng nhận 2 trường này — sửa tự do sau
   * khi tạo, xem `MANUAL_TAXONOMY_CATEGORIES` ở web.
   */
  bytCode: z.string().min(1).optional(),
  fullName: z.string().min(1).optional(),
  /** Chỉ category SPECIMEN_TYPE gửi field này (màu nắp ống, #220). */
  capColor: specimenCapColorSchema.optional(),
  /** Chỉ category TECH_SERVICE_CATEGORY gửi field này (viết tắt in trên tem, #220). */
  abbreviation: z.string().trim().min(1).max(SPECIMEN_GROUP_ABBREVIATION_MAX).optional(),
  /** Chỉ category EXAM_TYPE gửi field này (#367). */
  discreetName: z.string().trim().min(1).max(200).optional(),
  /** Chỉ category INCOME_EXPENSE_TYPE gửi field này (Loại thu chi, 2026-09-05). */
  direction: referenceCatalogDirectionSchema.optional(),
  /** Chỉ category PRICE_TYPE gửi field này (#268): `true` = đặt làm Loại giá mặc định, mục đang là mặc định khác của công ty tự bỏ cờ trong cùng giao dịch. */
  isDefault: z.boolean().optional(),
  /** Chỉ ACTIVE_INGREDIENT (#338). */
  atcCode: atcCodeSchema.optional(),
  crossAllergyGroupCode: z.string().trim().min(1).optional(),
  /** ACTIVE_INGREDIENT/CROSS_ALLERGY_GROUP (#338). */
  altNames: catalogAltNamesSchema.optional(),
  /** Chỉ ItemFormModal của category UNIT/ACADEMIC_TITLE/STAFF_POSITION gửi field này (select "Đang
   * sử dụng"/"Ngưng sử dụng" ngay trong form, cùng mẫu RoomPane/DepartmentPane) — category khác
   * vẫn quản lý trạng thái qua action Xoá/Khôi phục riêng (deactivate/reactivate), không đổi hành
   * vi cũ. */
  isActive: z.boolean().optional(),
  /**
   * Chỉ category EXAM_TYPE gửi field này (docs/DECISIONS.md #079) — TOÀN BỘ danh sách đơn giá
   * mong muốn sau khi lưu (bulk-replace trong CÙNG transaction tạo dịch vụ, đúng khuôn `PUT
   * .../diagnoses`) — không phải "thêm thêm", bỏ trống mảng là chủ ý xoá hết đơn giá cũ.
   */
  examTypePrices: z.array(examTypePriceInputSchema).optional(),
});
export type CreateReferenceCatalogRequest = z.infer<typeof createReferenceCatalogRequestSchema>;

export const updateReferenceCatalogRequestSchema = z.object({
  /** BẮT BUỘC — `version` của bản ghi lúc form được mở; lệch với DB → 409 `CONCURRENT_MODIFICATION` (docs/DECISIONS.md #207). */
  version: z.number().int().positive(),
  code: z.string().min(1).optional(),
  name: z.string().min(1).optional(),
  sortOrder: z.number().int().optional(),
  price: z.number().int().nonnegative().optional(),
  unit: z.string().min(1).optional(),
  deactivatesAccount: z.boolean().optional(),
  countsAsCash: z.boolean().optional(),
  description: z.string().min(1).optional(),
  /** Sửa được SAU KHI tạo — CHỈ có ý nghĩa với category KHÔNG có nguồn seed chính thức bảo vệ
   * (hiện tại: ACTIVE_INGREDIENT, xem `MANUAL_TAXONOMY_CATEGORIES` ở web, chốt 18/09/2026). Khác
   * 5 category "chuẩn BYT" (DRUG_GROUP/DRUG_ROUTE/DOSAGE_FORM/STORAGE_CONDITION/
   * DRUG_USAGE_TIMING) — web chỉ gửi field này lúc PATCH cho category không có nguồn cần bảo vệ,
   * backend không hardcode danh sách category (đúng nguyên tắc "backend không cần biết field nào
   * ứng với category nào", giống `description`/`countsAsCash`).
   */
  bytCode: z.string().min(1).optional(),
  fullName: z.string().min(1).optional(),
  /** `null` = xoá màu nắp / viết tắt đã đặt (khác `undefined` = không đụng tới). */
  capColor: specimenCapColorSchema.nullable().optional(),
  abbreviation: z.string().trim().min(1).max(SPECIMEN_GROUP_ABBREVIATION_MAX).nullable().optional(),
  /** `null` = bỏ tên kín. */
  discreetName: z.string().trim().min(1).max(200).nullable().optional(),
  direction: referenceCatalogDirectionSchema.optional(),
  /** Chỉ category PRICE_TYPE (#268): `true` = đặt mặc định (mục mặc định cũ tự bỏ cờ), `false` = bỏ cờ (công ty không còn Loại giá mặc định). */
  isDefault: z.boolean().optional(),
  /** #338 — `null` = xoá giá trị đã đặt (khác `undefined` = không đụng tới). */
  atcCode: atcCodeSchema.nullable().optional(),
  crossAllergyGroupCode: z.string().trim().min(1).nullable().optional(),
  altNames: catalogAltNamesSchema.optional(),
  isActive: z.boolean().optional(),
  /** Bulk-replace đơn giá, đúng ngữ nghĩa như `createReferenceCatalogRequestSchema` — `undefined`
   * (không gửi field) = không đụng tới đơn giá hiện có, mảng rỗng = xoá hết. */
  examTypePrices: z.array(examTypePriceInputSchema).optional(),
});
export type UpdateReferenceCatalogRequest = z.infer<typeof updateReferenceCatalogRequestSchema>;

/** Query của `DELETE /reference-catalog/:id` (ẩn) và `POST /reference-catalog/:id/reactivate` — cùng khoá lạc quan như PATCH. */
export const referenceCatalogVersionQuerySchema = z.object({ version: z.coerce.number().int().positive() });
export type ReferenceCatalogVersionQuery = z.infer<typeof referenceCatalogVersionQuerySchema>;
