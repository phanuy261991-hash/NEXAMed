import { z } from 'zod';

/**
 * Thuốc bệnh nhân đang dùng (docs/DECISIONS.md #338) — dùng để kiểm tương tác khi kê đơn. Hai nguồn:
 * (1) thuốc trong các ĐƠN ĐÃ KÝ của phòng khám còn trong số ngày dùng (tự động, chỉ đọc) và (2) thuốc NGOÀI phòng khám do điều dưỡng/bác sĩ nhập tay.
 * Dữ liệu theo BỆNH NHÂN nên dùng chung cả công ty (không theo chi nhánh).
 */
export const EXTERNAL_MEDICATION_NOTE_MAX = 300;
export const EXTERNAL_MEDICATION_NAME_MAX = 200;

const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không đúng dạng.');

/**
 * `POST /patients/:patientId/external-medications` — chọn đúng MỘT trong `drugId` (thuốc trong danh mục) hoặc `activeIngredientCode` (mã hoạt chất).
 * `untilDate` = dùng đến hết ngày đó; `null` = dùng lâu dài.
 */
export const createExternalMedicationRequestSchema = z
  .object({
    drugId: z.string().uuid().optional(),
    activeIngredientCode: z.string().trim().min(1).max(60).optional(),
    untilDate: isoDateSchema.nullable(),
    note: z.string().trim().max(EXTERNAL_MEDICATION_NOTE_MAX).nullable().optional(),
  })
  .refine((v) => (v.drugId === undefined) !== (v.activeIngredientCode === undefined), { message: 'Chọn một thuốc hoặc một hoạt chất.' });
export type CreateExternalMedicationRequest = z.infer<typeof createExternalMedicationRequestSchema>;

/** `POST /patients/:patientId/external-medications/:id/stop` — "Ngừng dùng"; `version` của dòng đang xem. */
export const stopExternalMedicationRequestSchema = z.object({ version: z.number().int().min(1) });
export type StopExternalMedicationRequest = z.infer<typeof stopExternalMedicationRequestSchema>;

/** `GET /patients/:patientId/external-medications/options?q=` — ô tìm "Thuốc hoặc hoạt chất" (khớp cả tên khác của hoạt chất). */
export const externalMedicationOptionSchema = z.object({
  kind: z.enum(['drug', 'ingredient']),
  /** `drugId` khi `kind=drug`; mã hoạt chất khi `kind=ingredient`. */
  value: z.string(),
  name: z.string(),
  /** Chữ phụ: hoạt chất của thuốc / tên khác của hoạt chất. */
  detail: z.string().nullable(),
});
export type ExternalMedicationOption = z.infer<typeof externalMedicationOptionSchema>;
export const externalMedicationOptionsResponseSchema = z.object({ items: z.array(externalMedicationOptionSchema) });
export type ExternalMedicationOptionsResponse = z.infer<typeof externalMedicationOptionsResponseSchema>;

export const externalMedicationSchema = z.object({
  id: z.string().uuid(),
  displayName: z.string(),
  /** `null` = dùng lâu dài. */
  untilDate: isoDateSchema.nullable(),
  note: z.string().nullable(),
  enteredByName: z.string(),
  /** Thời điểm nhập (ISO). */
  enteredAt: z.string(),
  version: z.number().int(),
});
export type ExternalMedication = z.infer<typeof externalMedicationSchema>;

/** Một thuốc trong đơn phòng khám đã ký còn trong số ngày dùng. */
export const signedPrescriptionMedicationSchema = z.object({
  drugName: z.string(),
  prescriptionNo: z.string().nullable(),
  /** Ngày ký (giờ Việt Nam, `YYYY-MM-DD`). */
  signedDate: isoDateSchema,
  /** Số ngày còn lại (≥ 1). */
  remainingDays: z.number().int().min(1),
});
export type SignedPrescriptionMedication = z.infer<typeof signedPrescriptionMedicationSchema>;

export const currentMedicationsResponseSchema = z.object({
  fromPrescriptions: z.array(signedPrescriptionMedicationSchema),
  external: z.array(externalMedicationSchema),
  /** Có quyền thêm/ngừng thuốc ngoài phòng khám (`patient_external_medication.manage`). */
  canManage: z.boolean(),
});
export type CurrentMedicationsResponse = z.infer<typeof currentMedicationsResponseSchema>;
