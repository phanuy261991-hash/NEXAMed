import { z } from 'zod';
import { importMappingViewSchema, importSuspectGroupSchema } from './excel-import';
import { referenceCatalogCategorySchema } from './reference-catalog';

/**
 * Nhập Excel "Bệnh nhân" (docs/DECISIONS.md #308) — cùng khuôn các chức năng nhập khác (#306): `preview` CHỈ đọc + đối chiếu, `commit` đọc lại ĐÚNG file rồi ghi trong MỘT giao dịch.
 * Mã bệnh nhân (`patient_code`) luôn do hệ thống cấp, file KHÔNG tự đặt mã; mã trong sổ cũ lưu ở "Mã hồ sơ cũ". Bệnh nhân dùng chung cả công ty (không theo chi nhánh).
 */

/** Tối đa bệnh nhân/lần nhập — mỗi hồ sơ cần cấp mã, mã hoá CCCD và ghi nhật ký trong cùng một giao dịch. */
export const PATIENT_IMPORT_MAX_ROWS = 2000;

/** Dòng có Họ và tên bắt đầu bằng tiền tố này là DÒNG VÍ DỤ trong file mẫu — luôn bị bỏ qua. So khớp không phân biệt hoa thường. */
export const PATIENT_IMPORT_EXAMPLE_PREFIX = 'VD-';

export const patientImportRowErrorSchema = z.object({
  sheet: z.string(),
  rowNumber: z.number().int(),
  /** Họ tên ở dòng đó (để tìm lại trong file). */
  name: z.string(),
  reason: z.string(),
  column: z.string().optional(),
  value: z.string().optional(),
});
export type PatientImportRowError = z.infer<typeof patientImportRowErrorSchema>;

export const patientImportRowSchema = z.object({
  rowNumber: z.number().int(),
  fullName: z.string(),
  dob: z.string(),
  gender: z.enum(['male', 'female', 'other']),
  phone: z.string(),
  legacyCode: z.string().nullable(),
});
export type PatientImportRow = z.infer<typeof patientImportRowSchema>;

export const patientImportNewCatalogItemSchema = z.object({ category: referenceCatalogCategorySchema, name: z.string() });
export type PatientImportNewCatalogItem = z.infer<typeof patientImportNewCatalogItemSchema>;

export const patientImportPreviewResponseSchema = z.object({
  /** Hồ sơ mới hợp lệ, không nghi trùng — sẽ được nhập. */
  validRows: z.array(patientImportRowSchema),
  /** Luôn rỗng ở chức năng này (khung dùng chung vẫn cần trường); "đã có sẵn" đi qua `suspectGroups`. */
  duplicateRows: z.array(patientImportRowSchema),
  /** Các nhóm nghi trùng cần người nhập chọn (đã có hồ sơ trong hệ thống / trùng nhau trong file). */
  suspectGroups: z.array(importSuspectGroupSchema),
  errorRows: z.array(patientImportRowErrorSchema),
  newCatalogItems: z.array(patientImportNewCatalogItemSchema),
  mapping: importMappingViewSchema,
  exampleRowCount: z.number().int(),
});
export type PatientImportPreviewResponse = z.infer<typeof patientImportPreviewResponseSchema>;

/** Một dòng của bảng đối chiếu mã cũ → mã mới (tải ở bước Kết quả). */
export const patientImportCodeMapEntrySchema = z.object({
  rowNumber: z.number().int(),
  legacyCode: z.string().nullable(),
  patientCode: z.string(),
  fullName: z.string(),
});
export type PatientImportCodeMapEntry = z.infer<typeof patientImportCodeMapEntrySchema>;

export const patientImportCommitResponseSchema = z.object({
  createdCount: z.number().int(),
  /** Dòng bỏ qua vì đã có hồ sơ trong hệ thống (theo phương án mặc định hoặc người nhập chọn). */
  duplicateCount: z.number().int(),
  /** Dòng bỏ qua do người nhập chọn ở nhóm trùng nhau trong file ("chỉ nhập một dòng"). */
  skippedByChoiceCount: z.number().int(),
  errorCount: z.number().int(),
  newCatalogItemCount: z.number().int(),
  firstPatientCode: z.string().nullable(),
  lastPatientCode: z.string().nullable(),
  codeMap: z.array(patientImportCodeMapEntrySchema),
});
export type PatientImportCommitResponse = z.infer<typeof patientImportCommitResponseSchema>;
