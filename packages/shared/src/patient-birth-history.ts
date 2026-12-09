import { z } from 'zod';

/**
 * Tiền sử sinh của bệnh nhân (gói Nhi khoa N1, docs/DECISIONS.md #329/#330) — bảng 1–1 theo BỆNH NHÂN, dùng chung cả công ty.
 * Mọi trường đều tuỳ chọn (lễ tân nhập trước một phần, bác sĩ bổ sung). Cân nặng lưu gram, chiều dài và vòng đầu lưu mm (số nguyên);
 * giao diện nhập kg/cm rồi quy đổi trước khi gửi. "Cách sinh" là mã danh mục quản lý ở Danh mục dùng chung (máy chủ kiểm mã có trong danh mục). Chi nhánh không phải loại Nhi chỉ ĐỌC; ghi bị máy chủ từ chối (409 `SPECIALTY_NOT_ENABLED`).
 */

/** Mã `reference_catalog` category `BIRTH_DELIVERY_METHOD` (Cách sinh) — danh mục mở, KHÔNG có danh sách cố định ở mã nguồn. */
export const BIRTH_DELIVERY_METHOD_CODE_MAX = 60;

/** Khoảng hợp lệ — khớp CHECK ở migration `20261209090000_pediatric_birth_history`. */
export const BIRTH_HISTORY_LIMITS = {
  gestationalAgeWeeks: { min: 20, max: 45 },
  birthWeightGram: { min: 300, max: 8000 },
  birthLengthMm: { min: 200, max: 700 },
  birthHeadCircumferenceMm: { min: 150, max: 500 },
  apgar: { min: 0, max: 10 },
  noteMaxLength: 500,
} as const;

const L = BIRTH_HISTORY_LIMITS;

/** Các trường nhập — `null` = xoá giá trị; thiếu khoá = giữ nguyên (khi sửa). */
const birthHistoryFieldsSchema = z.object({
  gestationalAgeWeeks: z.number().int().min(L.gestationalAgeWeeks.min).max(L.gestationalAgeWeeks.max).nullable().optional(),
  deliveryMethod: z.string().trim().min(1).max(BIRTH_DELIVERY_METHOD_CODE_MAX).nullable().optional(),
  birthWeightGram: z.number().int().min(L.birthWeightGram.min).max(L.birthWeightGram.max).nullable().optional(),
  birthLengthMm: z.number().int().min(L.birthLengthMm.min).max(L.birthLengthMm.max).nullable().optional(),
  birthHeadCircumferenceMm: z.number().int().min(L.birthHeadCircumferenceMm.min).max(L.birthHeadCircumferenceMm.max).nullable().optional(),
  apgar1: z.number().int().min(L.apgar.min).max(L.apgar.max).nullable().optional(),
  apgar5: z.number().int().min(L.apgar.min).max(L.apgar.max).nullable().optional(),
  note: z.string().trim().max(L.noteMaxLength).nullable().optional(),
});

/** `PUT /patients/:patientId/birth-history` — tạo mới (không `version`) hoặc sửa (`version` của bản đang xem). */
export const saveBirthHistoryRequestSchema = birthHistoryFieldsSchema.extend({
  version: z.number().int().min(1).optional(),
});
export type SaveBirthHistoryRequest = z.infer<typeof saveBirthHistoryRequestSchema>;

export const birthHistorySchema = z.object({
  id: z.string().uuid(),
  patientId: z.string().uuid(),
  gestationalAgeWeeks: z.number().int().nullable(),
  deliveryMethod: z.string().nullable(),
  /** Tên hiện tại của mục danh mục (đổi tên ở danh mục là đổi chữ hiển thị); mục đã bị xoá khỏi danh mục thì trả lại chính mã. */
  deliveryMethodName: z.string().nullable(),
  birthWeightGram: z.number().int().nullable(),
  birthLengthMm: z.number().int().nullable(),
  birthHeadCircumferenceMm: z.number().int().nullable(),
  apgar1: z.number().int().nullable(),
  apgar5: z.number().int().nullable(),
  note: z.string().nullable(),
  updatedAt: z.string(),
  version: z.number().int(),
});
export type BirthHistory = z.infer<typeof birthHistorySchema>;

/** `item = null` khi chưa ghi nhận. `branchAllowsWrite` = chi nhánh đang làm việc là loại Nhi (giao diện còn phải kiểm quyền `patient_birth_history.update` của tài khoản). */
export const birthHistoryResponseSchema = z.object({
  item: birthHistorySchema.nullable(),
  branchAllowsWrite: z.boolean(),
});
export type BirthHistoryResponse = z.infer<typeof birthHistoryResponseSchema>;

/** Có ít nhất một trường có giá trị — bản ghi toàn rỗng không được lưu (thay vào đó không tạo gì). */
export function hasAnyBirthHistoryValue(fields: object): boolean {
  return Object.values(fields).some((v) => v !== null && v !== undefined && v !== '');
}
