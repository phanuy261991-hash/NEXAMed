import { z } from 'zod';
import { importMappingViewSchema } from './excel-import';

/**
 * Nhập/Xuất Excel của hai danh mục hoạt chất (docs/DECISIONS.md #338): "Tương tác thuốc" (chỉ cặp phòng khám tự thêm) và "Hoạt chất". Cùng khuôn "Nhập Excel Dịch vụ kỹ thuật" (#276):
 * `preview` CHỈ đọc + đối chiếu, `commit` đọc lại ĐÚNG file rồi ghi trong một giao dịch; dòng đã có sẵn luôn bị bỏ qua (không ghi đè), dòng lỗi không nhập.
 * Cả hai không tạo mục danh mục mới ngầm nên `newCatalogItems` luôn rỗng (hộp thoại dùng chung vẫn cần trường này).
 */

/** Tối đa dòng/lần nhập — chặn file quá lớn làm nghẽn request. */
export const DRUG_INTERACTION_IMPORT_MAX_ROWS = 2000;
export const ACTIVE_INGREDIENT_IMPORT_MAX_ROWS = 2000;

/** Dòng ví dụ trong file mẫu bắt đầu bằng tiền tố này ở cột đầu — luôn bị bỏ qua (không nhập, không báo lỗi). So khớp không phân biệt hoa thường. */
export const CATALOG_IMPORT_EXAMPLE_PREFIX = 'VD-';

/** Hậu tố đánh dấu một mục là NHÓM dị ứng chéo (khác hoạt chất) trong ô "Bên thứ nhất/hai" của file tương tác; cũng là nhãn hiện ở ô chọn của form. */
export const DRUG_INTERACTION_GROUP_SUFFIX = '(nhóm)';

export const catalogImportRowErrorSchema = z.object({
  sheet: z.string(),
  rowNumber: z.number().int(),
  /** Tên hiển thị của dòng (cặp "A + B" hoặc tên hoạt chất) để người dùng tìm lại trong file. */
  name: z.string(),
  reason: z.string(),
  column: z.string().optional(),
  value: z.string().optional(),
});
export type CatalogImportRowError = z.infer<typeof catalogImportRowErrorSchema>;

export const catalogImportPreviewShape = {
  errorRows: z.array(catalogImportRowErrorSchema),
  newCatalogItems: z.array(z.object({ category: z.string(), name: z.string() })),
  mapping: importMappingViewSchema,
  exampleRowCount: z.number().int(),
};

export const catalogImportCommitResponseSchema = z.object({
  createdCount: z.number().int(),
  duplicateCount: z.number().int(),
  errorCount: z.number().int(),
  newCatalogItemCount: z.number().int(),
});
export type CatalogImportCommitResponse = z.infer<typeof catalogImportCommitResponseSchema>;

// ---------------------------------------------------------------- Tương tác thuốc
export const drugInteractionImportRowSchema = z.object({
  rowNumber: z.number().int(),
  /**
   * Nhãn hai bên của cặp. Dòng hợp lệ: TÊN CHÍNH đã khớp với danh mục (vd. "Cyclosporin" gõ trong file → "Ciclosporin"). Dòng "Đã có sẵn": nhãn của cặp đang có trong hệ thống.
   */
  a: z.string(),
  b: z.string(),
  /** Chữ người dùng gõ trong file — chỉ có khi KHÁC tên chính đã khớp (dòng hợp lệ). */
  aInput: z.string().optional(),
  bInput: z.string().optional(),
  /** Dòng "Đã có sẵn": cặp đang có thuộc tầng nào và còn bật không. */
  matchedTier: z.enum(['BYT', 'CLINIC']).optional(),
  matchedActive: z.boolean().optional(),
  severity: z.enum(['CONTRAINDICATED', 'CAUTION']),
});
export type DrugInteractionImportRow = z.infer<typeof drugInteractionImportRowSchema>;

export const drugInteractionImportPreviewResponseSchema = z.object({
  validRows: z.array(drugInteractionImportRowSchema),
  /** Cặp đã có trong hệ thống (cả cặp Bộ Y tế và cặp phòng khám, kể cả đã tắt) — luôn bỏ qua. */
  duplicateRows: z.array(drugInteractionImportRowSchema),
  ...catalogImportPreviewShape,
});
export type DrugInteractionImportPreviewResponse = z.infer<typeof drugInteractionImportPreviewResponseSchema>;

// ---------------------------------------------------------------- Thuốc cho thai phụ (#364)
const importLevelSchema = z.enum(['CONTRAINDICATED', 'CAUTION']).nullable();
export const pregnancyDrugImportRowSchema = z.object({
  rowNumber: z.number().int(),
  label: z.string(),
  trimester1: importLevelSchema,
  trimester2: importLevelSchema,
  trimester3: importLevelSchema,
  breastfeeding: importLevelSchema,
  /** Dòng "Đã có sẵn": quy tắc đang có là mặc định hay của phòng khám. */
  matchedTier: z.enum(['DEFAULT', 'CLINIC']).optional(),
});
export type PregnancyDrugImportRow = z.infer<typeof pregnancyDrugImportRowSchema>;
export const pregnancyDrugImportPreviewResponseSchema = z.object({
  validRows: z.array(pregnancyDrugImportRowSchema),
  duplicateRows: z.array(pregnancyDrugImportRowSchema),
  ...catalogImportPreviewShape,
});
export type PregnancyDrugImportPreviewResponse = z.infer<typeof pregnancyDrugImportPreviewResponseSchema>;

// ---------------------------------------------------------------- Hoạt chất
export const activeIngredientImportRowSchema = z.object({
  rowNumber: z.number().int(),
  name: z.string(),
  atcCode: z.string().nullable(),
  /** Tên nhóm dị ứng chéo (đã đối chiếu với danh mục); `null` = không thuộc nhóm nào. */
  groupName: z.string().nullable(),
  /** Dòng "Đã có sẵn": tên chính của hoạt chất đang có mà dòng này trùng (theo tên hoặc tên khác) và còn dùng hay đã ẩn. */
  matchedName: z.string().optional(),
  matchedActive: z.boolean().optional(),
});
export type ActiveIngredientImportRow = z.infer<typeof activeIngredientImportRowSchema>;

export const activeIngredientImportPreviewResponseSchema = z.object({
  validRows: z.array(activeIngredientImportRowSchema),
  /** Hoạt chất đã có (trùng tên hoặc trùng một tên khác, không phân biệt hoa/thường/dấu) — luôn bỏ qua. */
  duplicateRows: z.array(activeIngredientImportRowSchema),
  ...catalogImportPreviewShape,
});
export type ActiveIngredientImportPreviewResponse = z.infer<typeof activeIngredientImportPreviewResponseSchema>;
