import { z } from 'zod';
import { importMappingViewSchema } from './excel-import';
import { referenceCatalogCategorySchema } from './reference-catalog';

/**
 * Nhập/Xuất Excel "Thuốc & Vật tư y tế" (docs/DECISIONS.md #210) — cùng khuôn "Nhập Excel lịch làm
 * việc" (`work-shift-assignment.ts`): `preview` CHỈ đọc + đối chiếu (không ghi gì) trả các nhóm để
 * người dùng tự xem, rồi `commit` đọc lại ĐÚNG file đó và ghi. File gồm 3 sheet liên kết theo Mã
 * thuốc ("Thuốc & Vật tư" 1 dòng/mặt hàng, "Hoạt chất", "Quy đổi đơn vị"); trong file người dùng điền
 * TÊN (Đơn vị/Hãng sản xuất/Hoạt chất/...) — hệ thống tự đối chiếu với danh mục dùng chung, tên chưa
 * có thì TỰ TẠO MỚI lúc commit (chủ dự án chốt 2026-10-01; xem `newCatalogItems` ở response).
 */

/** Tối đa mặt hàng/lần nhập — chặn file quá lớn làm nghẽn request (đọc cả file trong bộ nhớ). */
export const DRUG_IMPORT_MAX_ROWS = 2000;

/** Dòng có Mã bắt đầu bằng tiền tố này là DÒNG VÍ DỤ trong file mẫu — luôn bị bỏ qua (không nhập,
 * không báo lỗi), để người dùng quên xoá cũng không sinh dữ liệu rác. Do đó mã mặt hàng THẬT không
 * được bắt đầu bằng tiền tố này. So khớp không phân biệt hoa thường. */
export const DRUG_IMPORT_EXAMPLE_CODE_PREFIX = 'VD-';

/** Lỗi một dòng — `sheet` là tên sheet trong file ("Thuốc & Vật tư"/"Hoạt chất"/"Quy đổi đơn vị"/"Liều mẫu"/"Quy tắc liều"). */
export const drugImportRowErrorSchema = z.object({
  sheet: z.string(),
  rowNumber: z.number().int(),
  code: z.string(),
  reason: z.string(),
  /** Cột bị lỗi (nhãn cột trong file) và giá trị gốc ở ô đó — để bảng lỗi chỉ đúng ô cần sửa; vắng khi lỗi ở mức cả dòng. */
  column: z.string().optional(),
  value: z.string().optional(),
});
export type DrugImportRowError = z.infer<typeof drugImportRowErrorSchema>;

export const drugImportValidRowSchema = z.object({
  rowNumber: z.number().int(),
  code: z.string(),
  name: z.string(),
  itemType: z.enum(['MEDICINE', 'SUPPLY']),
  ingredientCount: z.number().int(),
  unitCount: z.number().int(),
  /** Số dòng "Quy tắc liều" của mặt hàng (#335); 0 khi không có. */
  doseRuleCount: z.number().int(),
});
export type DrugImportValidRow = z.infer<typeof drugImportValidRowSchema>;

/**
 * Thuốc ĐÃ CÓ trong hệ thống mà file mang dữ liệu kiểm soát liều (#335): commit chỉ thay hàm lượng, bước liều và bộ quy tắc liều của thuốc đó (không đổi thông tin khác).
 * `doseRuleCount` = số dòng quy tắc trong file sẽ thay cả bộ cũ; 0 khi file chỉ đổi hàm lượng/bước liều.
 */
export const drugImportDoseUpdateRowSchema = z.object({
  rowNumber: z.number().int(),
  code: z.string(),
  name: z.string(),
  doseRuleCount: z.number().int(),
});
export type DrugImportDoseUpdateRow = z.infer<typeof drugImportDoseUpdateRowSchema>;

/** Mục danh mục dùng chung SẼ ĐƯỢC TẠO MỚI khi commit (tên có trong file nhưng chưa có trong danh mục). */
export const drugImportNewCatalogItemSchema = z.object({
  category: referenceCatalogCategorySchema,
  name: z.string(),
});
export type DrugImportNewCatalogItem = z.infer<typeof drugImportNewCatalogItemSchema>;

export const drugImportPreviewResponseSchema = z.object({
  validRows: z.array(drugImportValidRowSchema),
  /** Mã đã có trong hệ thống — luôn bỏ qua (không ghi đè). */
  duplicateRows: z.array(drugImportValidRowSchema),
  /** Thuốc đã có sẵn nhưng file có hàm lượng/bước liều/quy tắc liều: sẽ cập nhật phần kiểm soát liều khi commit (#335). */
  doseUpdateRows: z.array(drugImportDoseUpdateRowSchema),
  errorRows: z.array(drugImportRowErrorSchema),
  newCatalogItems: z.array(drugImportNewCatalogItemSchema),
  /** Bước "Ghép tên": các tên chưa khớp danh mục và lựa chọn hiện có (#306 GĐ3). */
  mapping: importMappingViewSchema,
  /** Số dòng ví dụ (Mã bắt đầu bằng `VD-`) đã bỏ qua, cộng cả 3 sheet. */
  exampleRowCount: z.number().int(),
});
export type DrugImportPreviewResponse = z.infer<typeof drugImportPreviewResponseSchema>;

export const drugImportCommitResponseSchema = z.object({
  createdCount: z.number().int(),
  duplicateCount: z.number().int(),
  /** Số thuốc có sẵn đã cập nhật phần kiểm soát liều (#335). */
  doseUpdatedCount: z.number().int(),
  errorCount: z.number().int(),
  newCatalogItemCount: z.number().int(),
});
export type DrugImportCommitResponse = z.infer<typeof drugImportCommitResponseSchema>;
