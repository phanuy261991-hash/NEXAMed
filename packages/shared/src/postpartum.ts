import { z } from 'zod';
import { CONTRACEPTIVE_GROUPS } from './contraception';
import { OBGYN_HISTORY_LIMITS } from './obgyn-history';
import { PREGNANCY_EPISODE_LIMITS } from './pregnancy-episode';

/**
 * Khám sau sinh (gói Sản phụ khoa S9, docs/DECISIONS.md #370): phiếu của MỘT lượt khám gắn vào hồ sơ thai kỳ ĐÃ SINH, đến hết 12 tuần. Nhiệt độ, huyết áp, cân nặng lấy từ sinh hiệu.
 * Sàng lọc trầm cảm lưu ở bảng riêng vì là thông tin hạn chế. `apps/web` chỉ import KIỂU nên khai lại nhãn và phép tính ở `postpartum-model.ts`, `obgyn-drift.spec.ts` giữ hai bản khớp.
 */
export const POSTPARTUM_MAX_DAYS = 84;
export const INVOLUTION_LABELS = { GOOD: 'Tốt', SLOW: 'Chậm', NOT_PALPABLE: 'Không sờ thấy trên vệ' } as const;
export const LOCHIA_LABELS = { NORMAL: 'Bình thường', HEAVY: 'Nhiều', FOUL: 'Hôi', ENDED: 'Đã hết' } as const;
export const WOUND_LABELS = { DRY: 'Khô, liền', RED: 'Đỏ, sưng', DISCHARGE: 'Chảy dịch' } as const;
export const BREAST_LABELS = { NORMAL: 'Bình thường', ENGORGED: 'Cương tức', CRACKED: 'Nứt đầu vú', MASTITIS: 'Viêm, áp xe' } as const;
export const EXCRETION_LABELS = { NORMAL: 'Bình thường', ABNORMAL: 'Bất thường' } as const;
export const INFANT_FEEDING_LABELS = { BREAST: 'Bú mẹ hoàn toàn', MIXED: 'Bú mẹ và sữa ngoài', FORMULA: 'Sữa ngoài' } as const;
export const SUCKLING_LABELS = { GOOD: 'Tốt', POOR: 'Kém' } as const;
export const CORD_LABELS = { FALLEN: 'Rụng, khô', ATTACHED: 'Chưa rụng', INFECTED: 'Đỏ, chảy dịch' } as const;
export const JAUNDICE_LABELS = { NONE: 'Không', MILD: 'Nhẹ', LIMBS: 'Lan tay chân' } as const;
export const CONTRACEPTION_COUNSELING_LABELS = { DONE: 'Đã tư vấn', NOT_YET: 'Chưa' } as const;
export const POSTPARTUM_ACTION_LABELS = { TREAT: 'Điều trị tại đây', EARLY_VISIT: 'Hẹn khám lại sớm', TRANSFER: 'Chuyển tuyến' } as const;

export const POSTPARTUM_LIMITS = { infantWeightGram: { min: 300, max: 15_000 }, text: 500, epdsTotal: 30, epdsQuestions: 10 } as const;
const codes = <T extends string>(labels: Record<T, string>) => z.enum(Object.keys(labels) as [T, ...T[]]);
const L = POSTPARTUM_LIMITS;

export const postpartumInfantSchema = z.object({
  /** Dòng bé ở hồ sơ thai kỳ; chỉ bé còn sống. */
  infantId: z.string().uuid(),
  weightGram: z.number().int().min(L.infantWeightGram.min).max(L.infantWeightGram.max).nullable(),
  suckling: codes(SUCKLING_LABELS).nullable(),
  cord: codes(CORD_LABELS).nullable(),
  jaundice: codes(JAUNDICE_LABELS).nullable(),
});
export type PostpartumInfant = z.infer<typeof postpartumInfantSchema>;

export const postpartumExamContentSchema = z.object({
  involution: codes(INVOLUTION_LABELS).nullable(),
  lochia: codes(LOCHIA_LABELS).nullable(),
  /** Vết mổ, hoặc vết khâu tầng sinh môn khi sinh thường. */
  wound: codes(WOUND_LABELS).nullable(),
  breast: codes(BREAST_LABELS).nullable(),
  excretion: codes(EXCRETION_LABELS).nullable(),
  feeding: codes(INFANT_FEEDING_LABELS).nullable(),
  infants: z.array(postpartumInfantSchema).max(PREGNANCY_EPISODE_LIMITS.fetusCount.max),
  conclusion: z.string().trim().min(1, 'Nhập kết luận.').max(L.text),
  contraception: codes(CONTRACEPTION_COUNSELING_LABELS).nullable(),
  /** Bắt buộc trước khi ký nếu có dấu hiệu nguy hiểm. */
  action: codes(POSTPARTUM_ACTION_LABELS).nullable(),
  actionNote: z.string().trim().max(L.text),
});
export type PostpartumExamContent = z.infer<typeof postpartumExamContentSchema>;

const writeFields = {
  ...postpartumExamContentSchema.shape,
  /** Vắng = chưa có phiếu. */
  version: z.number().int().optional(),
};
export const savePostpartumExamRequestSchema = z.object(writeFields);
export type SavePostpartumExamRequest = z.infer<typeof savePostpartumExamRequestSchema>;
export const amendPostpartumExamRequestSchema = z.object({ ...writeFields, amendmentReason: z.string().trim().min(1, 'Nhập lý do đính chính.').max(500) });
export type AmendPostpartumExamRequest = z.infer<typeof amendPostpartumExamRequestSchema>;

// ---------- Sàng lọc trầm cảm

export const MOOD_ANSWER_LABELS = { NO: 'Không', YES: 'Có', DECLINED: 'Không muốn trả lời' } as const;
export const EPDS_LEVELS = ['LOW', 'WATCH', 'HIGH'] as const;
export type EpdsLevel = (typeof EPDS_LEVELS)[number];
export const EPDS_LEVEL_LABELS: Record<EpdsLevel, string> = { LOW: 'Thấp', WATCH: 'Cần lưu ý', HIGH: 'Nguy cơ cao' };
/** Hai mốc sửa được ở Cấu hình; chưa có điểm cắt kiểm định cho người Việt. */
export const DEFAULT_EPDS_SETTINGS = { epdsWatchFrom: 9, epdsHighFrom: 13 } as const;
export interface EpdsThresholds {
  watchFrom: number;
  highFrom: number;
}
export const epdsLevel = (total: number, t: EpdsThresholds): EpdsLevel => (total >= t.highFrom ? 'HIGH' : total >= t.watchFrom ? 'WATCH' : 'LOW');

const itemScore = z.number().int().min(0).max(3);
export const epdsInputSchema = z
  .object({
    /** Điểm từng câu theo thứ tự (đã tính ngược); `null` khi nhập tổng từ bản giấy. */
    answers: z.array(itemScore).length(L.epdsQuestions, 'Trả lời đủ mười câu.').nullable(),
    total: z.number().int().min(0).max(L.epdsTotal),
    /** Điểm câu 10, ý nghĩ tự làm hại bản thân. */
    item10: itemScore,
    /** Ảnh tờ trả lời, tài liệu hạn chế xem. */
    documentId: z.string().uuid().nullable(),
  })
  .refine((v) => v.answers === null || (v.answers.reduce((s, a) => s + a, 0) === v.total && v.answers[9] === v.item10), { message: 'Tổng điểm không khớp câu trả lời.', path: ['total'] })
  .refine((v) => v.total >= v.item10 && v.total <= 27 + v.item10, { message: 'Tổng điểm không khớp điểm câu 10.', path: ['total'] });
export type EpdsInput = z.infer<typeof epdsInputSchema>;

export const savePostpartumScreeningRequestSchema = z
  .object({
    lowMood: codes(MOOD_ANSWER_LABELS).nullable(),
    lowInterest: codes(MOOD_ANSWER_LABELS).nullable(),
    epds: epdsInputSchema.nullable(),
    /** Bắt buộc khi câu 10 có điểm. */
    notifiedDoctorId: z.string().uuid().nullable(),
    version: z.number().int().optional(),
  })
  .refine((v) => v.epds !== null || v.lowMood !== null || v.lowInterest !== null, { message: 'Chọn câu trả lời.', path: ['lowMood'] })
  .refine((v) => (v.epds?.item10 ?? 0) === 0 || v.notifiedDoctorId !== null, { message: 'Chọn bác sĩ được báo.', path: ['notifiedDoctorId'] });
export type SavePostpartumScreeningRequest = z.infer<typeof savePostpartumScreeningRequestSchema>;

export const postpartumScreeningSchema = z.object({
  id: z.string().uuid(),
  version: z.number().int(),
  lowMood: codes(MOOD_ANSWER_LABELS).nullable(),
  lowInterest: codes(MOOD_ANSWER_LABELS).nullable(),
  epds: z
    .object({ answers: z.array(z.number().int()).nullable(), total: z.number().int(), item10: z.number().int(), documentId: z.string().uuid().nullable(), level: z.enum(EPDS_LEVELS) })
    .nullable(),
  notifiedDoctor: z.object({ id: z.string().uuid(), name: z.string() }).nullable(),
  recordedAt: z.string(),
  byName: z.string(),
  signed: z.boolean(),
});
export type PostpartumScreening = z.infer<typeof postpartumScreeningSchema>;

/** `HIDDEN`: đã ghi nhưng người xem không có quyền thấy. */
export const postpartumScreeningResponseSchema = z.object({
  state: z.enum(['NONE', 'HIDDEN', 'VISIBLE']),
  item: postpartumScreeningSchema.nullable(),
  thresholds: z.object({ watchFrom: z.number().int(), highFrom: z.number().int() }),
  doctors: z.array(z.object({ id: z.string().uuid(), name: z.string() })),
});
export type PostpartumScreeningResponse = z.infer<typeof postpartumScreeningResponseSchema>;

// ---------- Dấu hiệu nguy hiểm

/** Ngưỡng cảnh báo. Chờ bác sĩ sản thẩm định. */
export const POSTPARTUM_ALERT_THRESHOLDS = { temperatureC: 38, bpSystolic: 140, bpDiastolic: 90 } as const;
export const POSTPARTUM_ALERT_FIELDS = ['temperature', 'bloodPressure', 'lochia', 'wound', 'breast', 'infant', 'selfHarm'] as const;
export interface PostpartumAlert {
  field: (typeof POSTPARTUM_ALERT_FIELDS)[number];
  /** Ghép thành câu ở dải đỏ: "sản dịch hôi". */
  text: string;
}
export interface PostpartumMeasures {
  temperatureC: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  exam: Pick<PostpartumExamContent, 'lochia' | 'wound' | 'breast' | 'infants'> | null;
  /** Tên bé theo thứ tự `exam.infants`; một bé thì "bé". */
  infantNames: readonly string[];
  cesarean: boolean;
  /** Điểm câu 10; `null` khi chưa làm hoặc người xem không được thấy. */
  epdsItem10: number | null;
}
export function postpartumAlerts(m: PostpartumMeasures): PostpartumAlert[] {
  const T = POSTPARTUM_ALERT_THRESHOLDS;
  const alerts: PostpartumAlert[] = [];
  if (m.temperatureC !== null && m.temperatureC >= T.temperatureC) alerts.push({ field: 'temperature', text: `nhiệt độ ${String(m.temperatureC).replace('.', ',')} °C` });
  const { lochia, wound, breast, infants = [] } = m.exam ?? {};
  if (lochia === 'FOUL') alerts.push({ field: 'lochia', text: 'sản dịch hôi' });
  if (lochia === 'HEAVY') alerts.push({ field: 'lochia', text: 'sản dịch nhiều' });
  if ((m.bpSystolic ?? 0) >= T.bpSystolic || (m.bpDiastolic ?? 0) >= T.bpDiastolic) alerts.push({ field: 'bloodPressure', text: `huyết áp ${m.bpSystolic ?? '?'}/${m.bpDiastolic ?? '?'} mmHg` });
  if (wound === 'RED' || wound === 'DISCHARGE') alerts.push({ field: 'wound', text: `${woundName(m.cesarean).toLocaleLowerCase('vi-VN')} ${wound === 'RED' ? 'đỏ, sưng' : 'chảy dịch'}` });
  if (breast === 'MASTITIS') alerts.push({ field: 'breast', text: 'vú viêm, áp xe' });
  infants.forEach((b, i) => {
    const signs = [b.suckling === 'POOR' && 'bú kém', b.cord === 'INFECTED' && 'rốn đỏ, chảy dịch', b.jaundice === 'LIMBS' && 'vàng da lan tay chân'].filter(Boolean);
    if (signs.length > 0) alerts.push({ field: 'infant', text: `${m.infantNames[i] ?? 'bé'} ${signs.join(', ')}` });
  });
  if ((m.epdsItem10 ?? 0) > 0) alerts.push({ field: 'selfHarm', text: 'có ý nghĩ tự làm hại bản thân' });
  return alerts;
}
export const woundName = (cesarean: boolean): string => (cesarean ? 'Vết mổ' : 'Vết khâu tầng sinh môn');

const lower = (s: string): string => s.toLocaleLowerCase('vi-VN');
/** "4.900 g, bú tốt, rốn rụng, khô, không vàng da"; chưa ghi gì thì rỗng. */
export function postpartumInfantText(b: Omit<PostpartumInfant, 'infantId'>): string {
  return [
    b.weightGram !== null && `${String(b.weightGram).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} g`,
    b.suckling && `bú ${lower(SUCKLING_LABELS[b.suckling])}`,
    b.cord && `rốn ${lower(CORD_LABELS[b.cord])}`,
    b.jaundice && (b.jaundice === 'NONE' ? 'không vàng da' : `vàng da ${lower(JAUNDICE_LABELS[b.jaundice])}`),
  ]
    .filter(Boolean)
    .join(', ');
}

/** "6 tuần 1 ngày", "4 ngày". */
export function formatPostpartumAge(days: number): string {
  const [weeks, rest] = [Math.floor(days / 7), days % 7];
  return [weeks > 0 && `${weeks} tuần`, (rest > 0 || weeks === 0) && `${rest} ngày`].filter(Boolean).join(' ');
}

/** Đoạn chữ đổ vào mục "Các bộ phận" của bệnh án in. Không có điểm trầm cảm. */
export function formatPostpartumExamText(c: PostpartumExamContent, days: number, cesarean: boolean, infantNames: readonly string[]): string {
  const parts = [
    c.involution && (c.involution === 'NOT_PALPABLE' ? 'tử cung không sờ thấy trên vệ' : `co hồi tử cung ${lower(INVOLUTION_LABELS[c.involution])}`),
    c.lochia && (c.lochia === 'ENDED' ? 'đã hết sản dịch' : `sản dịch ${lower(LOCHIA_LABELS[c.lochia])}`),
    c.wound && `${lower(woundName(cesarean))} ${lower(WOUND_LABELS[c.wound])}`,
    c.breast && `vú ${lower(BREAST_LABELS[c.breast])}`,
    c.excretion && `tiểu tiện, đại tiện ${lower(EXCRETION_LABELS[c.excretion])}`,
    c.feeding && `nuôi con: ${lower(INFANT_FEEDING_LABELS[c.feeding])}`,
  ].filter(Boolean);
  const infants = c.infants.flatMap((b, i) => {
    const text = postpartumInfantText(b);
    return text ? [`${infantNames[i] ?? 'Bé'}: ${text}.`] : [];
  });
  const action = c.action && `Hướng xử trí: ${lower(POSTPARTUM_ACTION_LABELS[c.action])}${c.actionNote ? `, ${c.actionNote}` : ''}.`;
  return [`Khám sau sinh ${formatPostpartumAge(days)}${parts.length > 0 ? `: ${parts.join(', ')}` : ''}.`, ...infants, `Kết luận: ${c.conclusion}.`.replace(/\.\.$/, '.'), action].filter(Boolean).join(' ');
}

// ---------- Phản hồi phiếu

export const postpartumBirthSchema = z.object({
  careEpisodeId: z.string().uuid(),
  deliveredOn: z.string(),
  /** Số ngày sau sinh ở ngày khám. */
  days: z.number().int(),
  deliveryMethod: z.string().nullable(),
  deliveryMethodName: z.string().nullable(),
  cesarean: z.boolean(),
  /** Tuổi thai lúc sinh, tính bằng ngày; người sinh nơi khác chỉ có số tuần. */
  gestationalDays: z.number().int().nullable(),
  birthPlace: z.string().nullable(),
  infants: z.array(z.object({ id: z.string().uuid(), label: z.string().nullable(), weightGram: z.number().int().nullable(), living: z.boolean(), patientId: z.string().uuid().nullable() })),
});
export type PostpartumBirth = z.infer<typeof postpartumBirthSchema>;

export const postpartumVitalsSchema = z.object({
  temperatureC: z.number().nullable(),
  bpSystolic: z.number().int().nullable(),
  bpDiastolic: z.number().int().nullable(),
  weightGram: z.number().int().nullable(),
  measuredAt: z.string(),
  byName: z.string().nullable(),
});
export type PostpartumVitals = z.infer<typeof postpartumVitalsSchema>;

export const postpartumVisitSchema = z.object({ encounterId: z.string().uuid(), visitOn: z.string(), days: z.number().int(), milestoneName: z.string().nullable(), doctorName: z.string().nullable(), conclusion: z.string().nullable(), signed: z.boolean() });
export type PostpartumVisit = z.infer<typeof postpartumVisitSchema>;

export const postpartumExamResponseSchema = z.object({
  /** Lượt Sản phụ khoa gắn hồ sơ đã sinh, trong 12 tuần. */
  applicable: z.boolean(),
  birth: postpartumBirthSchema.nullable(),
  /** Mốc mà lần khám này đáp ứng ("Khám 6 tuần"). */
  milestoneName: z.string().nullable(),
  item: postpartumExamContentSchema.extend({ id: z.string().uuid(), signedAt: z.string().nullable(), signedByName: z.string().nullable(), amendmentReason: z.string().nullable(), version: z.number().int() }).nullable(),
  vitals: postpartumVitalsSchema.nullable(),
  screening: postpartumScreeningResponseSchema,
  /** Dấu hiệu nguy hiểm của lượt này; ý nghĩ tự hại chỉ có khi người xem được thấy phần sàng lọc. */
  alerts: z.array(z.object({ field: z.enum(POSTPARTUM_ALERT_FIELDS), text: z.string() })),
  /** Các lần khám sau sinh khác của lần sinh này, mới nhất trước. */
  previous: z.array(postpartumVisitSchema),
});
export type PostpartumExamResponse = z.infer<typeof postpartumExamResponseSchema>;
export const listPostpartumVisitsResponseSchema = z.object({ items: z.array(postpartumVisitSchema) });
export type ListPostpartumVisitsResponse = z.infer<typeof listPostpartumVisitsResponseSchema>;

/** Người sinh nơi khác: tạo hồ sơ thai kỳ ĐÃ SINH, ghi tiền sử và gắn lượt khám đang mở. */
export const createBirthEpisodeRequestSchema = z.object({
  encounterId: z.string().uuid(),
  deliveredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  deliveryMethod: z.string().trim().min(1, 'Chọn cách sinh.').max(60),
  gestationalWeeks: z.number().int().min(20).max(45),
  birthPlace: z.string().trim().min(1, 'Nhập nơi sinh.').max(PREGNANCY_EPISODE_LIMITS.shortText),
  infants: z
    .array(z.object({ weightGram: z.number().int().min(OBGYN_HISTORY_LIMITS.infantWeightGram.min).max(OBGYN_HISTORY_LIMITS.infantWeightGram.max).nullable(), living: z.boolean() }))
    .min(1)
    .max(PREGNANCY_EPISODE_LIMITS.fetusCount.max),
});
export type CreateBirthEpisodeRequest = z.infer<typeof createBirthEpisodeRequestSchema>;

// ---------- Tránh thai sau sinh

/** Thời gian cảnh báo tránh thai sau sinh: 6 tháng. */
export const POSTPARTUM_CONTRACEPTION_DAYS = 183;
export const postpartumContextSchema = z.object({ deliveredOn: z.string(), /** `null` = chưa hỏi. */ breastfeeding: z.boolean().nullable() });
export type PostpartumContext = z.infer<typeof postpartumContextSchema>;

/**
 * Câu cảnh báo khi chọn biện pháp lúc mới sinh hoặc đang cho con bú; `null` = không cần. Chưa hỏi nuôi con thì coi như đang cho con bú. Theo Tiêu chí y tế của WHO (bản 5), chờ bác sĩ thẩm định.
 */
export function postpartumContraceptionWarning(p: { typeCode: string; group: (typeof CONTRACEPTIVE_GROUPS)[number] | null; days: number; breastfeeding: boolean | null }): string | null {
  const { typeCode, group, days } = p;
  if (days < 0 || days >= POSTPARTUM_CONTRACEPTION_DAYS) return null;
  const nursing = p.breastfeeding === null ? 'Có thể đang cho con bú' : 'Đang cho con bú';
  if (typeCode === 'COMBINED_PILL') {
    if (p.breastfeeding !== false) return `${nursing}, sau sinh chưa đủ 6 tháng: thuốc có estrogen có thể làm giảm sữa.`;
    return days < 21 ? 'Sau sinh chưa đủ 3 tuần: thuốc có estrogen làm tăng nguy cơ huyết khối.' : null;
  }
  if (group === 'INJECTION' && p.breastfeeding !== false && days < 42) return `${nursing}, sau sinh chưa đủ 6 tuần: chưa nên tiêm thuốc tránh thai.`;
  if (group === 'IUD' && days >= 2 && days < 28) return 'Sau sinh từ 48 giờ đến 4 tuần: đặt vòng dễ tuột, nên chờ đủ 4 tuần.';
  return null;
}

// ---------- Theo dõi sau sinh

export const postpartumContactResultSchema = z.enum(['BOOKED', 'NO_ANSWER', 'SEEN_ELSEWHERE', 'STOPPED']);
export type PostpartumContactResult = z.infer<typeof postpartumContactResultSchema>;
export const POSTPARTUM_CONTACT_LABELS: Record<PostpartumContactResult, string> = { BOOKED: 'Đã hẹn lịch', NO_ANSWER: 'Không nghe máy', SEEN_ELSEWHERE: 'Đã khám nơi khác', STOPPED: 'Không khám nữa' };
export const createPostpartumContactRequestSchema = z.object({ result: postpartumContactResultSchema, note: z.string().trim().max(500).nullable() });
export type CreatePostpartumContactRequest = z.infer<typeof createPostpartumContactRequestSchema>;

export const postpartumTaskStatusSchema = z.enum(['OVERDUE', 'DUE', 'UPCOMING']);
export type PostpartumTaskStatus = z.infer<typeof postpartumTaskStatusSchema>;
export const postpartumFollowUpItemSchema = z.object({
  careEpisodeId: z.string().uuid(),
  patientId: z.string().uuid(),
  patientCode: z.string(),
  patientName: z.string(),
  phone: z.string(),
  /** Hạn khám của mốc. */
  dueOn: z.string(),
  status: postpartumTaskStatusSchema,
  /** Số ngày quá hạn; 0 khi chưa quá. */
  overdueDays: z.number().int(),
  nextVisitOn: z.string().nullable(),
  lastContact: z.object({ contactedOn: z.string(), result: postpartumContactResultSchema, byName: z.string() }).nullable(),
  /** `null` khi người xem không có quyền xem phiếu (lễ tân): chỉ có ngày cần hẹn. */
  clinical: z.object({ deliveredOn: z.string(), cesarean: z.boolean(), days: z.number().int(), taskName: z.string(), lastVisitName: z.string().nullable() }).nullable(),
});
export type PostpartumFollowUpItem = z.infer<typeof postpartumFollowUpItemSchema>;
export const listPostpartumFollowUpsQuerySchema = z.object({ q: z.string().trim().max(100).optional(), offset: z.coerce.number().int().min(0).default(0), limit: z.coerce.number().int().min(1).max(200).default(50) });
export type ListPostpartumFollowUpsQuery = z.infer<typeof listPostpartumFollowUpsQuerySchema>;
export const listPostpartumFollowUpsResponseSchema = z.object({ items: z.array(postpartumFollowUpItemSchema), total: z.number().int(), /** Lễ tân không thấy cột lâm sàng. */ clinical: z.boolean(), nextOffset: z.number().int().nullable() });
export type ListPostpartumFollowUpsResponse = z.infer<typeof listPostpartumFollowUpsResponseSchema>;
export const listPostpartumContactsResponseSchema = z.object({ items: z.array(z.object({ id: z.string().uuid(), contactedAt: z.string(), result: postpartumContactResultSchema, note: z.string().nullable(), byName: z.string() })) });
export type ListPostpartumContactsResponse = z.infer<typeof listPostpartumContactsResponseSchema>;
