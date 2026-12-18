import { z } from 'zod';
import { doseAgeBoundSchema } from './drug-dose-rule';
import { vaccineIntervalSchema } from './vaccine';
import { vaccinePackProductSchema } from './vaccine-pack';
import { vaccinationOrderItemKindSchema } from './vaccination-order';
import { vaccinationSiteSchema, VACCINATION_SITE_NOTE_MAX } from './vaccination-queue';

/**
 * Theo dõi sau tiêm + sổ tiêm ở hồ sơ (docs/DECISIONS.md #341 lát 4c, mockup D/M/1/5). Sổ tiêm theo BỆNH NHÂN, chung cả công ty; màn Theo dõi theo CHI NHÁNH.
 * Mũi tại phòng khám chỉ tính "đã tiêm xong" khi có kết quả theo dõi (`vaccination_observation`). Dòng sổ + kết quả theo dõi đã ký là bất biến — đính chính = bản mới.
 */
export const VACCINATION_OBSERVATION_NOTE_MAX = 1000;
export const VACCINATION_EARLY_LEAVE_REASON_MAX = 500;
export const VACCINATION_AMENDMENT_REASON_MAX = 500;
export const VACCINATION_EXTERNAL_PLACE_MAX = 200;
export const VACCINATION_RECORD_NOTE_MAX = 500;
export const VACCINATION_ADVICE_MAX = 2000;

/** Tình trạng sau tiêm. Khác "Bình thường" bắt buộc mô tả. */
export const vaccinationReactionSchema = z.enum(['NORMAL', 'MILD', 'SEVERE']);
export type VaccinationReaction = z.infer<typeof vaccinationReactionSchema>;

export const vaccinationRecordSourceSchema = z.enum(['CLINIC', 'EXTERNAL']);
export type VaccinationRecordSource = z.infer<typeof vaccinationRecordSourceSchema>;

const trimmedOptional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

// ---------- Theo dõi sau tiêm (mockup D) ----------

export const vaccinationWatchRowSchema = z.object({
  recordId: z.string().uuid(),
  patient: z.object({ id: z.string().uuid(), fullName: z.string(), patientCode: z.string() }),
  kind: vaccinationOrderItemKindSchema,
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  product: vaccinePackProductSchema,
  /** ISO. */
  administeredAt: z.string(),
  /** Số phút phải theo dõi (chụp lúc ghi mũi). */
  observationMinutes: z.number().int(),
  roomName: z.string(),
  stationName: z.string(),
  nurseName: z.string(),
});
export type VaccinationWatchRow = z.infer<typeof vaccinationWatchRowSchema>;

export const getVaccinationWatchResponseSchema = z.object({
  /** Giờ máy chủ (ISO) — máy trạm lệch giờ vẫn đếm đúng "Còn lại". */
  serverNow: z.string(),
  /** Số phút theo dõi đang cấu hình (tiêu đề màn); từng mũi giữ số phút chụp lúc ghi. */
  observationMinutes: z.number().int(),
  rooms: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
  /** Phòng đang lọc; `null` = tất cả phòng tiêm của chi nhánh. */
  roomId: z.string().uuid().nullable(),
  rows: z.array(vaccinationWatchRowSchema),
});
export type GetVaccinationWatchResponse = z.infer<typeof getVaccinationWatchResponseSchema>;

export const getVaccinationWatchQuerySchema = z.object({
  /** Bỏ trống = phòng đang trực (chưa trực thì tất cả); `ALL` = tất cả phòng tiêm của chi nhánh. */
  roomId: z.union([z.string().uuid(), z.literal('ALL')]).optional(),
});
export type GetVaccinationWatchQuery = z.infer<typeof getVaccinationWatchQuerySchema>;

export const completeVaccinationObservationRequestSchema = z
  .object({
    reaction: vaccinationReactionSchema,
    reactionNote: trimmedOptional(VACCINATION_OBSERVATION_NOTE_MAX),
    /** Bắt buộc khi chưa đủ số phút theo dõi ("Về trước giờ"). */
    earlyLeaveReason: trimmedOptional(VACCINATION_EARLY_LEAVE_REASON_MAX),
  })
  .refine((v) => v.reaction === 'NORMAL' || v.reactionNote !== undefined, { message: 'Mô tả phản ứng sau tiêm.', path: ['reactionNote'] });
export type CompleteVaccinationObservationRequest = z.infer<typeof completeVaccinationObservationRequestSchema>;

// ---------- Phiếu xác nhận sau tiêm (mockup M) ----------

export const vaccinationObservationSchema = z.object({
  id: z.string().uuid(),
  confirmNo: z.string(),
  /** ISO — lúc hoàn thành theo dõi. */
  observedAt: z.string(),
  observedByName: z.string(),
  reaction: vaccinationReactionSchema,
  reactionNote: z.string().nullable(),
  earlyLeaveReason: z.string().nullable(),
});
export type VaccinationObservation = z.infer<typeof vaccinationObservationSchema>;

export const vaccinationConfirmationSchema = z.object({
  recordId: z.string().uuid(),
  patient: z.object({ fullName: z.string(), patientCode: z.string(), dob: z.string().nullable(), gender: z.string().nullable() }),
  branchName: z.string(),
  roomName: z.string(),
  stationName: z.string(),
  nurseName: z.string(),
  kind: vaccinationOrderItemKindSchema,
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  product: vaccinePackProductSchema,
  batchNo: z.string(),
  /** `YYYY-MM-DD`. */
  expiryDate: z.string().nullable(),
  administeredAt: z.string(),
  siteCode: vaccinationSiteSchema,
  siteNote: z.string().nullable(),
  observationMinutes: z.number().int(),
  observation: vaccinationObservationSchema,
  /** Dặn dò chung (Cấu hình › Tiêm chủng) rồi dặn dò riêng của vắc-xin; đoạn trống bỏ. */
  advice: z.array(z.string()),
});
export type VaccinationConfirmation = z.infer<typeof vaccinationConfirmationSchema>;

export const completeVaccinationObservationResponseSchema = z.object({
  watch: getVaccinationWatchResponseSchema,
  confirmation: vaccinationConfirmationSchema,
});
export type CompleteVaccinationObservationResponse = z.infer<typeof completeVaccinationObservationResponseSchema>;

// ---------- Sổ tiêm ở hồ sơ (mockup 1, 5) ----------

export const vaccinationNextDoseStatusSchema = z.enum(['DUE', 'OVERDUE', 'SOON', 'LATER']);
export type VaccinationNextDoseStatus = z.infer<typeof vaccinationNextDoseStatusSchema>;

export const vaccinationNextDoseSchema = z.object({
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  /** Ngày sớm nhất được tiêm (`YYYY-MM-DD`). */
  fromDate: z.string(),
  /** Mốc quyết định ngày sớm nhất: tuổi tối thiểu hay khoảng cách với mũi trước. */
  basis: z.enum(['MIN_AGE', 'INTERVAL']),
  minAge: doseAgeBoundSchema,
  minInterval: vaccineIntervalSchema.nullable(),
  /** Mũi trước (khi `basis = INTERVAL`). */
  previousDoseNo: z.number().int().nullable(),
  status: vaccinationNextDoseStatusSchema,
});
export type VaccinationNextDose = z.infer<typeof vaccinationNextDoseSchema>;

export const vaccinationRecordHistorySchema = z.object({
  /** ISO — lúc bản đính chính được ghi. */
  at: z.string(),
  byName: z.string(),
  reason: z.string(),
});
export type VaccinationRecordHistory = z.infer<typeof vaccinationRecordHistorySchema>;

export const vaccinationBookRecordSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int(),
  source: vaccinationRecordSourceSchema,
  vaccineId: z.string().uuid(),
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  /** ISO. Mũi nơi khác chỉ có ngày (giờ = 00:00 giờ Việt Nam). */
  administeredAt: z.string(),
  /** Mũi tại phòng khám. */
  kind: vaccinationOrderItemKindSchema.nullable(),
  product: vaccinePackProductSchema.nullable(),
  batchNo: z.string().nullable(),
  expiryDate: z.string().nullable(),
  siteCode: vaccinationSiteSchema.nullable(),
  siteNote: z.string().nullable(),
  branchName: z.string().nullable(),
  roomName: z.string().nullable(),
  stationName: z.string().nullable(),
  nurseName: z.string().nullable(),
  lotChangeReason: z.string().nullable(),
  observationMinutes: z.number().int().nullable(),
  /** Mũi tại phòng khám chưa có kết quả theo dõi = "Đang theo dõi". */
  observation: vaccinationObservationSchema.nullable(),
  /** Mũi tiêm nơi khác. */
  externalPlace: z.string().nullable(),
  note: z.string().nullable(),
  recordedByName: z.string(),
  /** Đính chính được ở chi nhánh đang làm việc (mũi tại phòng khám chỉ ở chi nhánh đã tiêm). */
  amendableHere: z.boolean(),
  /** Các lần đính chính, mới nhất trước. */
  history: z.array(vaccinationRecordHistorySchema),
});
export type VaccinationBookRecord = z.infer<typeof vaccinationBookRecordSchema>;

export const getVaccinationBookResponseSchema = z.object({
  patient: z.object({ id: z.string().uuid(), fullName: z.string(), patientCode: z.string(), dob: z.string().nullable(), gender: z.string().nullable(), guardianName: z.string().nullable() }),
  /** Sổ mũi tiêm, mới nhất trước. */
  records: z.array(vaccinationBookRecordSchema),
  nextDoses: z.array(vaccinationNextDoseSchema),
  /** Vắc-xin đang dùng có lịch mũi — chọn khi ghi mũi tiêm nơi khác. */
  vaccines: z.array(z.object({ id: z.string().uuid(), name: z.string(), doseCount: z.number().int() })),
});
export type GetVaccinationBookResponse = z.infer<typeof getVaccinationBookResponseSchema>;

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ.');

export const createExternalVaccinationRequestSchema = z.object({
  vaccineId: z.string().uuid(),
  doseNo: z.number().int().min(1).max(20),
  /** `YYYY-MM-DD`, không ở tương lai, không trước ngày sinh. */
  administeredDate: dateOnly,
  place: z.string().trim().min(1, 'Ghi nơi tiêm.').max(VACCINATION_EXTERNAL_PLACE_MAX),
  note: trimmedOptional(VACCINATION_RECORD_NOTE_MAX),
});
export type CreateExternalVaccinationRequest = z.infer<typeof createExternalVaccinationRequestSchema>;

/**
 * Đính chính một dòng sổ (lý do bắt buộc). Mũi nơi khác: sửa mọi ô (vắc-xin, mũi, ngày, nơi tiêm, ghi chú). Mũi tại phòng khám: chỉ giờ tiêm (trong cùng ngày, không
 * tương lai), vị trí tiêm và tình trạng sau tiêm (khi đã hoàn thành theo dõi) — không đổi vắc-xin/lô vì đã trừ kho.
 */
export const amendVaccinationRecordRequestSchema = z
  .object({
    version: z.number().int().positive(),
    reason: z.string().trim().min(1, 'Ghi lý do đính chính.').max(VACCINATION_AMENDMENT_REASON_MAX),
    external: z
      .object({
        vaccineId: z.string().uuid(),
        doseNo: z.number().int().min(1).max(20),
        administeredDate: dateOnly,
        place: z.string().trim().min(1, 'Ghi nơi tiêm.').max(VACCINATION_EXTERNAL_PLACE_MAX),
        note: trimmedOptional(VACCINATION_RECORD_NOTE_MAX),
      })
      .optional(),
    clinic: z
      .object({
        administeredAt: z.string().datetime({ offset: true }),
        siteCode: vaccinationSiteSchema,
        siteNote: trimmedOptional(VACCINATION_SITE_NOTE_MAX),
        reaction: vaccinationReactionSchema.optional(),
        reactionNote: trimmedOptional(VACCINATION_OBSERVATION_NOTE_MAX),
      })
      .refine((v) => v.siteCode !== 'OTHER' || v.siteNote !== undefined, { message: 'Ghi rõ vị trí tiêm.', path: ['siteNote'] })
      .refine((v) => v.reaction === undefined || v.reaction === 'NORMAL' || v.reactionNote !== undefined, { message: 'Mô tả phản ứng sau tiêm.', path: ['reactionNote'] })
      .optional(),
  })
  .refine((v) => (v.external === undefined) !== (v.clinic === undefined), { message: 'Gửi đúng một phần đính chính theo nguồn của mũi tiêm.', path: ['external'] });
export type AmendVaccinationRecordRequest = z.infer<typeof amendVaccinationRecordRequestSchema>;
