import { z } from 'zod';
import { vaccinationInteropMissingSchema } from './vaccination-interop';
import { vaccinePackProductSchema } from './vaccine-pack';
import { vaccinationNotGivenReasonSchema, vaccinationOrderItemKindSchema, vaccinationPackRefSchema } from './vaccination-order';

/**
 * Hàng đợi tiêm + Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b, mockup B/C/2). Hàng đợi THEO CHI NHÁNH, chỉ gồm mũi của phiếu chỉ định ĐÃ KÝ; mũi vào hàng đợi khi đã
 * thu tiền (gói đã thu / dòng tiêm lẻ đã thu), không chờ Hoàn tất khám. Điều dưỡng chọn phòng tiêm + bàn trực hôm nay (một bàn một người); "Gọi vào"/"Tiêm" nhận ca
 * về bàn mình. "Ký & bắt đầu theo dõi" tạo dòng sổ tiêm + Phiếu xuất kho "Xuất tiêm chủng" trừ đúng lô (không thu tiền). Quyền `vaccination.administer`.
 */
export const VACCINATION_LOT_REASON_MAX = 500;
export const VACCINATION_NOT_GIVEN_NOTE_MAX = 500;
export const VACCINATION_SITE_NOTE_MAX = 200;

export const roomKindSchema = z.enum(['EXAM', 'VACCINATION']);
export type RoomKind = z.infer<typeof roomKindSchema>;

/** Vị trí tiêm — danh sách cố định (chủ dự án chốt 17/12/2026). `OTHER` bắt buộc ghi chú. Nhãn ở apps/web (`vaccination-labels.ts`). */
export const vaccinationSiteSchema = z.enum(['THIGH_LEFT', 'THIGH_RIGHT', 'ARM_LEFT', 'ARM_RIGHT', 'BUTTOCK_LEFT', 'BUTTOCK_RIGHT', 'ORAL', 'NASAL', 'OTHER']);
export type VaccinationSite = z.infer<typeof vaccinationSiteSchema>;

// ---------- Phòng / bàn trực (mockup B) ----------

export const vaccinationStationSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  /** Bàn đã có người trực hôm nay (không phải mình) → không chọn được. */
  occupiedByName: z.string().nullable(),
});
export type VaccinationStation = z.infer<typeof vaccinationStationSchema>;

export const vaccinationRoomSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  stations: z.array(vaccinationStationSchema),
});
export type VaccinationRoom = z.infer<typeof vaccinationRoomSchema>;

export const vaccinationSessionSchema = z.object({
  id: z.string().uuid(),
  roomId: z.string().uuid(),
  roomName: z.string(),
  stationId: z.string().uuid(),
  stationName: z.string(),
  userName: z.string(),
});
export type VaccinationSession = z.infer<typeof vaccinationSessionSchema>;

export const getVaccinationStationsResponseSchema = z.object({
  /** Ngày làm việc (`YYYY-MM-DD`, giờ Việt Nam). */
  workDate: z.string(),
  userName: z.string(),
  branchName: z.string(),
  /** Bàn đang trực hôm nay; `null` = chưa chọn (chỉ xem được hàng đợi, chưa tiêm được). */
  session: vaccinationSessionSchema.nullable(),
  /** Lựa chọn lần trước (ngày gần nhất) để chọn sẵn trong hộp. */
  lastChoice: z.object({ roomId: z.string().uuid(), stationId: z.string().uuid() }).nullable(),
  rooms: z.array(vaccinationRoomSchema),
});
export type GetVaccinationStationsResponse = z.infer<typeof getVaccinationStationsResponseSchema>;

export const startVaccinationSessionRequestSchema = z.object({
  roomId: z.string().uuid(),
  stationId: z.string().uuid(),
});
export type StartVaccinationSessionRequest = z.infer<typeof startVaccinationSessionRequestSchema>;

// ---------- Hàng đợi (mockup C) ----------

export const vaccinationQueueDoseStatusSchema = z.enum(['WAITING_PAYMENT', 'READY', 'ADMINISTERED', 'NOT_GIVEN']);
export type VaccinationQueueDoseStatus = z.infer<typeof vaccinationQueueDoseStatusSchema>;

export const vaccinationQueueDoseSchema = z.object({
  itemId: z.string().uuid(),
  orderNo: z.string(),
  kind: vaccinationOrderItemKindSchema,
  status: vaccinationQueueDoseStatusSchema,
  vaccineName: z.string(),
  doseNo: z.number().int(),
  doseCount: z.number().int(),
  product: vaccinePackProductSchema,
  note: z.string().nullable(),
  administeredAt: z.string().nullable(),
  notGivenReason: vaccinationNotGivenReasonSchema.nullable(),
});
export type VaccinationQueueDose = z.infer<typeof vaccinationQueueDoseSchema>;

export const vaccinationQueueRowSchema = z.object({
  encounterId: z.string().uuid(),
  /** Số thứ tự trong ngày "T01" theo thứ tự vào hàng đợi — chỉ hiển thị, không lưu. */
  ticketNo: z.string(),
  patient: z.object({
    id: z.string().uuid(),
    fullName: z.string(),
    patientCode: z.string(),
    dob: z.string().nullable(),
  }),
  /** Lúc mũi đầu tiên sẵn sàng tiêm (đã ký + đã thu). */
  waitingSince: z.string(),
  /** Bàn đang nhận ca; `mine` = bàn của người đang xem. */
  claim: z.object({ roomName: z.string(), stationName: z.string(), nurseName: z.string(), mine: z.boolean() }).nullable(),
  doses: z.array(vaccinationQueueDoseSchema),
});
export type VaccinationQueueRow = z.infer<typeof vaccinationQueueRowSchema>;

export const getVaccinationQueueResponseSchema = z.object({
  /** Chờ tiêm: còn mũi sẵn sàng, chưa bàn nào nhận. */
  waiting: z.array(vaccinationQueueRowSchema),
  /** Đang tiêm: một bàn đã nhận ca. */
  inProgress: z.array(vaccinationQueueRowSchema),
  /** Hoàn thành hôm nay: không còn mũi sẵn sàng, có ít nhất một mũi đã tiêm / không tiêm được hôm nay. */
  done: z.array(vaccinationQueueRowSchema),
  /** Số bệnh nhân đã có chỉ định ký nhưng chưa thu tiền mũi nào — chưa vào hàng đợi. */
  pendingPaymentCount: z.number().int(),
});
export type GetVaccinationQueueResponse = z.infer<typeof getVaccinationQueueResponseSchema>;

// ---------- Ghi mũi tiêm (mockup 2) ----------

export const vaccinationLotSchema = z.object({
  batchId: z.string().uuid(),
  batchNo: z.string(),
  /** `YYYY-MM-DD`. */
  expiryDate: z.string().nullable(),
  quantityOnHand: z.number().int(),
});
export type VaccinationLot = z.infer<typeof vaccinationLotSchema>;

export const getVaccinationAdministerResponseSchema = z.object({
  itemId: z.string().uuid(),
  patient: z.object({
    id: z.string().uuid(),
    fullName: z.string(),
    patientCode: z.string(),
    dob: z.string().nullable(),
    gender: z.string().nullable(),
    /** Cân nặng gần nhất của lượt khám (gram). */
    weightGram: z.number().int().nullable(),
    allergies: z.array(z.string()),
  }),
  order: z.object({ orderNo: z.string(), signedAt: z.string(), signedByName: z.string().nullable() }),
  dose: z.object({
    kind: vaccinationOrderItemKindSchema,
    vaccineName: z.string(),
    doseNo: z.number().int(),
    doseCount: z.number().int(),
    product: vaccinePackProductSchema,
    note: z.string().nullable(),
    pack: vaccinationPackRefSchema.nullable(),
    /** Ngày thu tiền (gói hoặc dòng tiêm lẻ), ISO. */
    paidAt: z.string().nullable(),
  }),
  session: vaccinationSessionSchema,
  warehouses: z.array(z.object({ id: z.string().uuid(), name: z.string(), isDefault: z.boolean() })),
  warehouseId: z.string().uuid().nullable(),
  /** Lô còn dùng được của ĐÚNG sản phẩm đã chỉ định ở kho đang chọn, FEFO (lô đầu = gợi ý). */
  lots: z.array(vaccinationLotSchema),
  /** Mục còn thiếu để gửi hệ thống tiêm chủng quốc gia (#353); `null` khi chưa bật liên thông. Thiếu vẫn tiêm được. */
  interopMissing: z.array(vaccinationInteropMissingSchema).nullable(),
});
export type GetVaccinationAdministerResponse = z.infer<typeof getVaccinationAdministerResponseSchema>;

export const administerVaccinationRequestSchema = z
  .object({
    warehouseId: z.string().uuid(),
    batchId: z.string().uuid(),
    /** Bắt buộc khi chọn lô khác lô gợi ý (FEFO). */
    lotChangeReason: z.string().trim().max(VACCINATION_LOT_REASON_MAX).optional(),
    /** ISO; trong hôm nay, không ở tương lai. */
    administeredAt: z.string().datetime({ offset: true }),
    siteCode: vaccinationSiteSchema,
    siteNote: z.string().trim().max(VACCINATION_SITE_NOTE_MAX).optional(),
  })
  .refine((v) => v.siteCode !== 'OTHER' || (v.siteNote ?? '') !== '', { message: 'Ghi rõ vị trí tiêm.', path: ['siteNote'] });
export type AdministerVaccinationRequest = z.infer<typeof administerVaccinationRequestSchema>;

export const notGivenVaccinationRequestSchema = z
  .object({
    reason: vaccinationNotGivenReasonSchema,
    note: z.string().trim().max(VACCINATION_NOT_GIVEN_NOTE_MAX).optional(),
  })
  .refine((v) => v.reason !== 'OTHER' || (v.note ?? '') !== '', { message: 'Ghi rõ lý do.', path: ['note'] });
export type NotGivenVaccinationRequest = z.infer<typeof notGivenVaccinationRequestSchema>;
