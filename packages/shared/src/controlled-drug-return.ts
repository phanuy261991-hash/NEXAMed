import { z } from 'zod';
import { identityDocumentNoSchema } from './prescription';

/** Thuốc gây nghiện, hướng thần, tiền chất người bệnh nộp lại (Phụ lục VI, Thông tư 26/2025/TT-BYT). THEO CHI NHÁNH, để riêng chờ huỷ, không cộng vào tồn kho. */

export const returnableControlTypeSchema = z.enum(['NARCOTIC', 'PSYCHOTROPIC', 'PRECURSOR']);
export type ReturnableControlType = z.infer<typeof returnableControlTypeSchema>;
/** Thuốc đã cấp cho người bệnh thì không nhập lại kho để bán. */
export const isReturnableControlType = (controlType: string | null | undefined): boolean => returnableControlTypeSchema.safeParse(controlType).success;
export const controlledDrugReturnReasonSchema = z.enum(['UNUSED', 'DECEASED']);
export type ControlledDrugReturnReason = z.infer<typeof controlledDrugReturnReasonSchema>;
export const controlledDrugReturnerTypeSchema = z.enum(['PATIENT', 'REPRESENTATIVE']);
export const controlledDrugReturnStatusSchema = z.enum(['PENDING_DESTRUCTION', 'DESTROYED']);
export type ControlledDrugReturnStatus = z.infer<typeof controlledDrugReturnStatusSchema>;

/** Một thuốc theo lô; các lần cấp cùng thuốc cùng lô gộp làm một dòng. */
const returnDrugSchema = z.object({
  drugId: z.string().uuid(),
  batchId: z.string().uuid().nullable(),
  /** Tên in trên đơn, vd. "morphin sulfat 10mg". */
  drugName: z.string(),
  dosageForm: z.string().nullable(),
  packagingSpec: z.string().nullable(),
  unitName: z.string().nullable(),
  controlType: returnableControlTypeSchema,
  batchNo: z.string().nullable(),
  expiryDate: z.string().nullable(),
});

const returnPrescriptionSchema = z.object({
  prescriptionId: z.string().uuid(),
  /** Mã đơn Bộ Y tế của phần “N”/“H”; chưa có thì mã đơn nội bộ. */
  prescriptionCode: z.string().nullable(),
  patientId: z.string().uuid(),
  patientName: z.string(),
  patientCode: z.string(),
});

/** `GET /inventory/controlled-returns/prescriptions`: đơn đã cấp còn thuốc nộp lại được. */
export const listReturnablePrescriptionsQuerySchema = z.object({ q: z.string().trim().min(1).max(100).optional() });
export type ListReturnablePrescriptionsQuery = z.infer<typeof listReturnablePrescriptionsQuerySchema>;
export const listReturnablePrescriptionsResponseSchema = z.object({ items: z.array(returnPrescriptionSchema) });
export type ListReturnablePrescriptionsResponse = z.infer<typeof listReturnablePrescriptionsResponseSchema>;

export const returnablePrescriptionDetailSchema = returnPrescriptionSchema.extend({
  /** Lần cấp đầu tiên: giờ giao nhận không được trước mốc này. */
  firstIssuedAt: z.string(),
  lines: z.array(
    returnDrugSchema.extend({
      /** Đã cấp, trừ phần đã hoàn tiền và nhập lại kho. */
      dispensedQuantity: z.number().int(),
      /** Còn nộp lại được: đã cấp trừ phần đã nộp ở các biên bản trước. */
      returnableQuantity: z.number().int(),
    }),
  ),
});
export type ReturnablePrescriptionDetail = z.infer<typeof returnablePrescriptionDetailSchema>;

export const createControlledDrugReturnRequestSchema = z.object({
  prescriptionId: z.string().uuid(),
  reason: controlledDrugReturnReasonSchema,
  returnerType: controlledDrugReturnerTypeSchema,
  returnerName: z.string().trim().min(1, 'Phải nhập họ tên người nộp lại.').max(200),
  returnerIdNo: identityDocumentNoSchema,
  returnerAddress: z.string().trim().max(500).optional(),
  receivedAt: z.string().datetime({ offset: true, message: 'Giờ, ngày giao nhận không hợp lệ.' }),
  receivedPlace: z.string().trim().max(500).optional(),
  lines: z
    .array(
      z.object({
        drugId: z.string().uuid(),
        batchId: z.string().uuid().nullable(),
        quantity: z.number().int().positive('Số lượng nộp lại phải lớn hơn 0.'),
        conditionNote: z.string().trim().min(1, 'Phải ghi tình trạng thuốc.').max(500),
      }),
    )
    .min(1, 'Phải có ít nhất một thuốc nộp lại.')
    .max(100)
    .refine((lines) => new Set(lines.map((l) => `${l.drugId}:${l.batchId}`)).size === lines.length, 'Mỗi thuốc theo lô chỉ ghi một dòng.'),
});
export type CreateControlledDrugReturnRequest = z.infer<typeof createControlledDrugReturnRequestSchema>;

/** `POST /inventory/controlled-returns/:id/destroy`: ghi đã huỷ. */
export const destroyControlledDrugReturnRequestSchema = z.object({
  version: z.number().int(),
  note: z.string().trim().max(500).optional(),
});
export type DestroyControlledDrugReturnRequest = z.infer<typeof destroyControlledDrugReturnRequestSchema>;

const dateString = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const listControlledDrugReturnsQuerySchema = z.object({
  cursor: z.string().uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  /** Tên hoặc mã bệnh nhân, mã đơn, số biên bản. */
  q: z.string().trim().min(1).max(100).optional(),
  from: dateString.optional(),
  to: dateString.optional(),
  status: controlledDrugReturnStatusSchema.optional(),
});
export type ListControlledDrugReturnsQuery = z.infer<typeof listControlledDrugReturnsQuerySchema>;

export const controlledDrugReturnSummarySchema = returnPrescriptionSchema.extend({
  id: z.string().uuid(),
  returnNo: z.string(),
  receivedAt: z.string(),
  returnerName: z.string(),
  status: controlledDrugReturnStatusSchema,
  destroyedAt: z.string().nullable(),
  destroyedByName: z.string().nullable(),
  destructionNote: z.string().nullable(),
  version: z.number().int(),
  lines: z.array(returnDrugSchema.extend({ quantity: z.number().int(), conditionNote: z.string() })),
});
export type ControlledDrugReturnSummary = z.infer<typeof controlledDrugReturnSummarySchema>;
export const listControlledDrugReturnsResponseSchema = z.object({ items: z.array(controlledDrugReturnSummarySchema), nextCursor: z.string().nullable() });
export type ListControlledDrugReturnsResponse = z.infer<typeof listControlledDrugReturnsResponseSchema>;

export const controlledDrugReturnDetailSchema = controlledDrugReturnSummarySchema.extend({
  reason: controlledDrugReturnReasonSchema,
  returnerType: controlledDrugReturnerTypeSchema,
  /** `null` = không giải mã được. */
  returnerIdNo: z.string().nullable(),
  returnerAddress: z.string().nullable(),
  receivedByName: z.string().nullable(),
  receivedPlace: z.string().nullable(),
});
export type ControlledDrugReturnDetail = z.infer<typeof controlledDrugReturnDetailSchema>;
