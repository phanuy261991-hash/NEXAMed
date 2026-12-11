import { z } from 'zod';

/**
 * Tương tác thuốc hai tầng (docs/DECISIONS.md #338). Dữ liệu CHUNG cả công ty.
 * Tầng `BYT`: nạp từ QĐ 5948/QĐ-BYT, luôn mức Chống chỉ định, phòng khám chỉ tạm tắt/bật lại kèm lý do.
 * Tầng `CLINIC`: phòng khám tự thêm/sửa/xoá, mức Chống chỉ định hoặc Thận trọng.
 * Mỗi bên của một cặp = danh sách TÊN hoạt chất và/hoặc mã Nhóm dị ứng chéo (ít nhất một trong hai).
 */
export const drugInteractionTierSchema = z.enum(['BYT', 'CLINIC']);
export type DrugInteractionTierValue = z.infer<typeof drugInteractionTierSchema>;

export const drugInteractionSeveritySchema = z.enum(['CONTRAINDICATED', 'CAUTION']);
export type DrugInteractionSeverityValue = z.infer<typeof drugInteractionSeveritySchema>;

export const DRUG_INTERACTION_SIDE_MAX_ITEMS = 30;
export const DRUG_INTERACTION_LABEL_MAX = 200;
export const DRUG_INTERACTION_TEXT_MAX = 2000;
export const DRUG_INTERACTION_REASON_MAX = 500;

const nameListSchema = z
  .array(z.string().trim().min(1).max(DRUG_INTERACTION_LABEL_MAX))
  .max(DRUG_INTERACTION_SIDE_MAX_ITEMS)
  .transform((list) => {
    const seen = new Set<string>();
    return list.filter((n) => {
      const key = n.toLocaleLowerCase('vi');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  });

const groupCodeListSchema = z
  .array(z.string().trim().min(1).max(100))
  .max(DRUG_INTERACTION_SIDE_MAX_ITEMS)
  .transform((list) => [...new Set(list)]);

export const drugInteractionSideSchema = z.object({
  /** Nhãn hiển thị của bên này (vd "Warfarin" hoặc "Nhóm Penicillin"). */
  label: z.string().trim().min(1).max(DRUG_INTERACTION_LABEL_MAX),
  names: z.array(z.string()),
  groupCodes: z.array(z.string()),
});
export type DrugInteractionSide = z.infer<typeof drugInteractionSideSchema>;

export const drugInteractionItemSchema = z.object({
  id: z.string().uuid(),
  tier: drugInteractionTierSchema,
  /** Mã nguồn trong văn bản Bộ Y tế (chỉ tầng BYT). */
  sourceRef: z.string().nullable(),
  sourceVersion: z.string().nullable(),
  a: drugInteractionSideSchema,
  b: drugInteractionSideSchema,
  severity: drugInteractionSeveritySchema,
  /** Cặp BYT in đậm: chống chỉ định có điều kiện/nên tránh (khác "tuyệt đối"). */
  conditional: z.boolean(),
  mechanism: z.string().nullable(),
  consequence: z.string().nullable(),
  management: z.string().nullable(),
  isActive: z.boolean(),
  disabledReason: z.string().nullable(),
  disabledAt: z.string().nullable(),
  version: z.number().int(),
});
export type DrugInteractionItem = z.infer<typeof drugInteractionItemSchema>;

export const listDrugInteractionsResponseSchema = z.object({ items: z.array(drugInteractionItemSchema) });
export type ListDrugInteractionsResponse = z.infer<typeof listDrugInteractionsResponseSchema>;

const sideInputSchema = z
  .object({
    label: z.string().trim().min(1).max(DRUG_INTERACTION_LABEL_MAX),
    names: nameListSchema.default([]),
    groupCodes: groupCodeListSchema.default([]),
  })
  .refine((s) => s.names.length + s.groupCodes.length > 0, { message: 'Mỗi bên cần ít nhất một hoạt chất hoặc một nhóm dị ứng chéo.' });

const optionalTextSchema = z
  .string()
  .trim()
  .max(DRUG_INTERACTION_TEXT_MAX)
  .nullable()
  .optional()
  .transform((v) => (v === undefined ? undefined : v === null || v === '' ? null : v));

const interactionBodyShape = {
  a: sideInputSchema,
  b: sideInputSchema,
  severity: drugInteractionSeveritySchema,
  mechanism: optionalTextSchema,
  consequence: optionalTextSchema,
  management: optionalTextSchema,
};

/** Thêm cặp của phòng khám (tầng CLINIC). */
export const createDrugInteractionRequestSchema = z.object(interactionBodyShape);
export type CreateDrugInteractionRequest = z.infer<typeof createDrugInteractionRequestSchema>;

/** Sửa cặp của phòng khám — gửi lại đủ nội dung, khoá lạc quan bằng `version`. */
export const updateDrugInteractionRequestSchema = z.object({ ...interactionBodyShape, version: z.number().int().positive() });
export type UpdateDrugInteractionRequest = z.infer<typeof updateDrugInteractionRequestSchema>;

/** Tạm tắt một cặp Bộ Y tế: lý do bắt buộc (ghi nhật ký). */
export const disableDrugInteractionRequestSchema = z.object({
  version: z.number().int().positive(),
  reason: z.string().trim().min(1, 'Cần nhập lý do tạm tắt.').max(DRUG_INTERACTION_REASON_MAX),
});
export type DisableDrugInteractionRequest = z.infer<typeof disableDrugInteractionRequestSchema>;

/** Query của `DELETE /drug-interactions/:id` và `POST /drug-interactions/:id/enable`. */
export const drugInteractionVersionQuerySchema = z.object({ version: z.coerce.number().int().positive() });
export type DrugInteractionVersionQuery = z.infer<typeof drugInteractionVersionQuerySchema>;
