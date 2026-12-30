import { z } from 'zod';
import { ABORTION_METHODS, CONTRACEPTION_METHODS } from './obgyn-history';
import { PREGNANCY_EPISODE_LIMITS } from './pregnancy-episode';
import { createPregnancyContactRequestSchema, pregnancyContactSchema } from './pregnancy-follow-up';

/**
 * Hồ sơ phá thai an toàn (gói Sản phụ khoa S6, docs/DECISIONS.md #367), theo Quyết định 1359/QĐ-BYT. Toàn bộ là THÔNG TIN HẠN CHẾ: máy chủ chỉ trả nội dung cho người xem được,
 * điều dưỡng chỉ nhận phần tư vấn và theo dõi. `apps/web` chỉ import KIỂU nên khai lại nhãn và hàm ở `abortion-view.ts`, `obgyn-drift.spec.ts` giữ hai bản khớp.
 */
export const ABORTION_CARE_METHODS = ['MEDICAL', 'VACUUM', 'TRANSFER'] as const;
export type AbortionCareMethod = (typeof ABORTION_CARE_METHODS)[number];
export const ABORTION_CARE_METHOD_LABELS: Record<AbortionCareMethod, string> = { MEDICAL: 'Thuốc', VACUUM: 'Hút chân không', TRANSFER: 'Chuyển tuyến' };

/** Tuổi thai tối đa làm tại phòng khám: hết 12 tuần 0 ngày. Đến hết 9 tuần 0 ngày thì dùng thuốc và theo dõi tại nhà, sau đó theo dõi tại cơ sở y tế. */
export const ABORTION_MAX_DAYS = 12 * 7;
export const ABORTION_HOME_MAX_DAYS = 9 * 7;
/** Theo dõi sau thủ thuật ít nhất chừng này phút. */
export const ABORTION_OBSERVE_MINUTES = 30;
/** Misoprostol dùng sau mifepristone trong khoảng giờ này. */
export const ABORTION_DOSE_GAP_HOURS = { min: 24, max: 48 } as const;
export const ABORTION_FOLLOW_UP_DAYS = 14;
export const ABORTION_ADULT_AGE = 18;

export const ABORTION_CONTRAINDICATIONS = ['ADRENAL', 'PORPHYRIA', 'ALLERGY'] as const;
export const ABORTION_CONTRAINDICATION_LABELS: Record<(typeof ABORTION_CONTRAINDICATIONS)[number], string> = {
  ADRENAL: 'Suy tuyến thượng thận mạn',
  PORPHYRIA: 'Rối loạn chuyển hoá porphyrin',
  ALLERGY: 'Dị ứng mifepristone, misoprostol',
};
export const ABORTION_CAUTIONS = ['CORTICOID', 'BLEEDING_DISORDER', 'SEVERE_ANEMIA', 'HEART_ASTHMA', 'GENITAL_INFECTION', 'UTERINE_SCAR', 'MALFORMATION', 'IUD'] as const;
export const ABORTION_CAUTION_LABELS: Record<(typeof ABORTION_CAUTIONS)[number], string> = {
  CORTICOID: 'Dùng corticoid toàn thân lâu dài',
  BLEEDING_DISORDER: 'Rối loạn đông máu, thuốc chống đông',
  SEVERE_ANEMIA: 'Thiếu máu nặng (Hb dưới 70 g/L)',
  HEART_ASTHMA: 'Bệnh tim mạch, hen',
  GENITAL_INFECTION: 'Viêm đường sinh dục cấp',
  UTERINE_SCAR: 'Sẹo mổ trên tử cung',
  MALFORMATION: 'Dị dạng sinh dục',
  IUD: 'Đang có dụng cụ tử cung',
};
export const COUNSELING_TOPICS = ['OPTIONS', 'METHODS', 'PROCESS', 'SELF_CARE', 'DANGER_SIGNS', 'FERTILITY', 'CONTRACEPTION', 'STI'] as const;
export const COUNSELING_TOPIC_LABELS: Record<(typeof COUNSELING_TOPICS)[number], string> = {
  OPTIONS: 'Tiếp tục mang thai hay phá thai',
  METHODS: 'Các phương pháp, hiệu quả, rủi ro',
  PROCESS: 'Quy trình và giảm đau',
  SELF_CARE: 'Tự theo dõi, chăm sóc tại nhà',
  DANGER_SIGNS: 'Dấu hiệu phải quay lại ngay',
  FERTILITY: 'Có thể có thai lại sau 8 đến 10 ngày',
  CONTRACEPTION: 'Biện pháp tránh thai',
  STI: 'Phòng bệnh lây qua đường tình dục',
};
export const ABORTION_ANESTHESIA = ['PARACERVICAL', 'ORAL', 'SEDATION', 'NONE'] as const;
export const ABORTION_ANESTHESIA_LABELS: Record<(typeof ABORTION_ANESTHESIA)[number], string> = { PARACERVICAL: 'Gây tê cạnh cổ tử cung', ORAL: 'Thuốc giảm đau uống', SEDATION: 'Tiền mê', NONE: 'Không dùng' };
export const TISSUE_CHECKS = ['COMPLETE', 'SUSPECT'] as const;
export const TISSUE_CHECK_LABELS: Record<(typeof TISSUE_CHECKS)[number], string> = { COMPLETE: 'Đủ mô thai', SUSPECT: 'Nghi còn sót' };
export const ABORTION_COMPLICATIONS = ['NONE', 'HEMORRHAGE', 'PERFORATION', 'OTHER'] as const;
export const ABORTION_COMPLICATION_LABELS: Record<(typeof ABORTION_COMPLICATIONS)[number], string> = { NONE: 'Không', HEMORRHAGE: 'Băng huyết', PERFORATION: 'Thủng tử cung', OTHER: 'Khác' };
export const OBSERVED_BLEEDINGS = ['NONE', 'LIGHT', 'MODERATE', 'HEAVY'] as const;
export const OBSERVED_BLEEDING_LABELS: Record<(typeof OBSERVED_BLEEDINGS)[number], string> = { NONE: 'Không', LIGHT: 'Ít', MODERATE: 'Vừa', HEAVY: 'Nhiều' };
export const OBSERVED_PAINS = ['NONE', 'MILD', 'MODERATE', 'SEVERE'] as const;
export const OBSERVED_PAIN_LABELS: Record<(typeof OBSERVED_PAINS)[number], string> = { NONE: 'Không', MILD: 'Nhẹ', MODERATE: 'Vừa', SEVERE: 'Nhiều' };

export const ABORTION_DRUGS = ['MIFEPRISTONE', 'MISOPROSTOL'] as const;
export type AbortionDrug = (typeof ABORTION_DRUGS)[number];
/** Đơn vị và liều điền sẵn theo Quyết định 1359. */
export const ABORTION_DRUG_INFO: Record<AbortionDrug, { label: string; unit: string; dose: number }> = {
  MIFEPRISTONE: { label: 'Mifepristone', unit: 'mg', dose: 200 },
  MISOPROSTOL: { label: 'Misoprostol', unit: 'mcg', dose: 800 },
};
export const ABORTION_ROUTES = ['ORAL', 'SUBLINGUAL', 'BUCCAL', 'VAGINAL'] as const;
export const ABORTION_ROUTE_LABELS: Record<(typeof ABORTION_ROUTES)[number], string> = { ORAL: 'Uống', SUBLINGUAL: 'Ngậm dưới lưỡi', BUCCAL: 'Ngậm áp má', VAGINAL: 'Đặt âm đạo' };
export const DOSE_PLACES = ['CLINIC', 'HOME'] as const;
export const DOSE_PLACE_LABELS: Record<(typeof DOSE_PLACES)[number], string> = { CLINIC: 'Tại phòng khám', HOME: 'Tại nhà' };

export const ABORTION_REVIEW_OUTCOMES = ['COMPLETE', 'INCOMPLETE', 'ONGOING'] as const;
export type AbortionReviewOutcome = (typeof ABORTION_REVIEW_OUTCOMES)[number];
export const ABORTION_REVIEW_OUTCOME_LABELS: Record<AbortionReviewOutcome, string> = { COMPLETE: 'Đã hoàn toàn', INCOMPLETE: 'Chưa hoàn toàn, sót', ONGOING: 'Thai còn tiến triển' };
export const REVIEW_BLEEDINGS = ['STOPPED', 'LIGHT', 'HEAVY'] as const;
export const REVIEW_BLEEDING_LABELS: Record<(typeof REVIEW_BLEEDINGS)[number], string> = { STOPPED: 'Đã hết', LIGHT: 'Còn ít', HEAVY: 'Còn nhiều' };
export const ABORTION_MANAGEMENTS = ['MORE_MEDICATION', 'VACUUM', 'TRANSFER'] as const;
export const ABORTION_MANAGEMENT_LABELS: Record<(typeof ABORTION_MANAGEMENTS)[number], string> = { MORE_MEDICATION: 'Dùng thêm thuốc', VACUUM: 'Hút chân không', TRANSFER: 'Chuyển tuyến' };

export const ABORTION_STATUSES = ['OPEN', 'COMPLETED', 'TRANSFERRED', 'CANCELLED'] as const;
export type AbortionStatus = (typeof ABORTION_STATUSES)[number];
export const ABORTION_STATUS_LABELS: Record<AbortionStatus, string> = { OPEN: 'Đang theo dõi', COMPLETED: 'Đã kết thúc', TRANSFERRED: 'Đã chuyển tuyến', CANCELLED: 'Đã dừng' };

export const ABORTION_LIMITS = { text: 500, shortText: 200, observations: 40, doses: 20, reviews: 20 } as const;

const L = ABORTION_LIMITS;
const day = z.string().date('Ngày không hợp lệ.');
const instant = z.string().datetime({ offset: true, message: 'Ngày giờ không hợp lệ.' });
const text = (max: number = L.text) => z.string().trim().max(max);
const unique = <T extends z.ZodTypeAny>(item: T) => z.array(item).max(20).refine((v) => new Set(v).size === v.length, 'Danh sách bị trùng.');

export const abortionAssessmentInputSchema = z
  .object({
    lmpOn: day.nullable(),
    ultrasoundOn: day.nullable(),
    ultrasoundDays: z.number().int().min(PREGNANCY_EPISODE_LIMITS.ultrasoundDays.min, 'Tuổi thai trên siêu âm không hợp lệ.').max(PREGNANCY_EPISODE_LIMITS.ultrasoundDays.max, 'Tuổi thai trên siêu âm không hợp lệ.').nullable(),
    ultrasoundNote: text(),
    datingBasis: z.enum(['LMP', 'ULTRASOUND']),
    method: z.enum(ABORTION_CARE_METHODS),
    contraindications: unique(z.enum(ABORTION_CONTRAINDICATIONS)),
    cautions: unique(z.enum(ABORTION_CAUTIONS)),
    noneOfAbove: z.boolean(),
    transferTo: text(L.shortText),
    transferNote: text(),
  })
  .superRefine((v, ctx) => {
    const at = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if ((v.ultrasoundOn === null) !== (v.ultrasoundDays === null)) at('ultrasoundDays', 'Nhập đủ ngày siêu âm và tuổi thai trên siêu âm.');
    if (v.datingBasis === 'LMP' && v.lmpOn === null) at('lmpOn', 'Nhập ngày kinh cuối.');
    if (v.datingBasis === 'ULTRASOUND' && v.ultrasoundOn === null) at('ultrasoundOn', 'Nhập ngày siêu âm.');
    if (v.method === 'TRANSFER' && v.transferTo === '') at('transferTo', 'Nhập nơi chuyển đến.');
    const picked = v.contraindications.length + v.cautions.length > 0;
    if (v.noneOfAbove && picked) at('noneOfAbove', 'Đã chọn mục ở trên thì bỏ dấu "không có mục nào".');
    if (v.method === 'MEDICAL' && !v.noneOfAbove && !picked) at('noneOfAbove', 'Hỏi và khám rồi đánh dấu mục có, hoặc "không có mục nào ở trên".');
    if (v.method === 'MEDICAL' && v.contraindications.length > 0) at('method', 'Có chống chỉ định của thuốc, chọn phương pháp khác.');
  });
export type AbortionAssessmentInput = z.infer<typeof abortionAssessmentInputSchema>;
/** `assessedOn` do máy chủ đặt: tuổi thai trên hồ sơ là tuổi thai ở ngày này. */
export type AbortionAssessment = AbortionAssessmentInput & { assessedOn: string };

export const abortionCounselingInputSchema = z.object({
  topics: unique(z.enum(COUNSELING_TOPICS)),
  decisionConfirmed: z.boolean(),
  contraception: z.enum(CONTRACEPTION_METHODS).nullable(),
  counselorId: z.string().uuid('Chọn người tư vấn.'),
  note: text(),
});
export type AbortionCounselingInput = z.infer<typeof abortionCounselingInputSchema>;
export type AbortionCounseling = AbortionCounselingInput & { counselorName: string; counseledAt: string };

export const abortionGuardianSchema = z.object({
  fullName: text(L.shortText),
  relationship: text(50),
  idNumber: text(20),
  phone: text(15),
  present: z.boolean(),
});
export type AbortionGuardian = z.infer<typeof abortionGuardianSchema>;

const signedPair = (signed: 'patientSigned' | 'guardianSigned', at: 'patientSignedAt' | 'guardianSignedAt') => (v: Record<string, unknown>, ctx: z.RefinementCtx) => {
  if (v[signed] === true && v[at] === null) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [at], message: 'Nhập ngày giờ ký.' });
};
export const abortionConsentInputSchema = z
  .object({
    patientSigned: z.boolean(),
    patientSignedAt: instant.nullable(),
    guardian: abortionGuardianSchema.nullable(),
    guardianSigned: z.boolean(),
    guardianSignedAt: instant.nullable(),
    documentIds: unique(z.string().uuid()),
  })
  .superRefine(signedPair('patientSigned', 'patientSignedAt'))
  .superRefine(signedPair('guardianSigned', 'guardianSignedAt'));
export type AbortionConsentInput = z.infer<typeof abortionConsentInputSchema>;
export type AbortionConsent = AbortionConsentInput;

export const abortionProcedureInputSchema = z
  .object({
    startedAt: instant,
    endedAt: instant,
    doctorId: z.string().uuid('Chọn bác sĩ thực hiện.'),
    anesthesia: z.enum(ABORTION_ANESTHESIA).nullable(),
    cannulaSize: text(20),
    bloodLossMl: z.number().int().min(0).max(5000, 'Lượng máu mất không hợp lệ.').nullable(),
    tissueCheck: z.enum(TISSUE_CHECKS).nullable(),
    complication: z.enum(ABORTION_COMPLICATIONS),
    complicationNote: text(),
    dischargedAt: instant.nullable(),
    followUpOn: day.nullable(),
  })
  .refine((v) => Date.parse(v.endedAt) >= Date.parse(v.startedAt), { path: ['endedAt'], message: 'Giờ kết thúc phải sau giờ bắt đầu.' })
  .refine((v) => v.complication !== 'OTHER' || v.complicationNote !== '', { path: ['complicationNote'], message: 'Ghi rõ tai biến.' });
export type AbortionProcedureInput = z.infer<typeof abortionProcedureInputSchema>;
export type AbortionProcedure = Omit<AbortionProcedureInput, 'followUpOn'> & { doctorName: string };

export const abortionObservationInputSchema = z.object({
  observedAt: instant,
  pulse: z.number().int().min(20).max(250).nullable(),
  bpSystolic: z.number().int().min(40).max(300).nullable(),
  bpDiastolic: z.number().int().min(20).max(200).nullable(),
  bleeding: z.enum(OBSERVED_BLEEDINGS),
  pain: z.enum(OBSERVED_PAINS),
});
export type AbortionObservationInput = z.infer<typeof abortionObservationInputSchema>;
export type AbortionObservation = AbortionObservationInput & { byName: string };

export const abortionDoseSchema = z.object({
  drug: z.enum(ABORTION_DRUGS),
  dose: z.number().int().min(1, 'Nhập liều.').max(5000, 'Liều không hợp lệ.'),
  route: z.enum(ABORTION_ROUTES),
  takenAt: instant,
  place: z.enum(DOSE_PLACES),
  note: text(),
});
export type AbortionDose = z.infer<typeof abortionDoseSchema>;
export const abortionMedicationInputSchema = z.object({ doses: z.array(abortionDoseSchema).max(L.doses), followUpOn: day.nullable(), emergencyPhone: text(30) });
export type AbortionMedicationInput = z.infer<typeof abortionMedicationInputSchema>;

export const abortionReviewInputSchema = z
  .object({
    outcome: z.enum(ABORTION_REVIEW_OUTCOMES),
    expelledOn: day.nullable(),
    bleeding: z.enum(REVIEW_BLEEDINGS).nullable(),
    ultrasound: text(),
    contraception: z.enum(CONTRACEPTION_METHODS).nullable(),
    management: z.enum(ABORTION_MANAGEMENTS).nullable(),
    transferTo: text(L.shortText),
    followUpOn: day.nullable(),
  })
  .superRefine((v, ctx) => {
    const at = (path: string, message: string) => ctx.addIssue({ code: z.ZodIssueCode.custom, path: [path], message });
    if (v.outcome === 'COMPLETE') {
      if (v.management !== null) at('management', 'Đã hoàn toàn thì không có xử trí.');
      return;
    }
    if (v.management === null) at('management', 'Chọn xử trí.');
    if (v.management === 'TRANSFER' && v.transferTo === '') at('transferTo', 'Nhập nơi chuyển đến.');
    if (v.management !== null && v.management !== 'TRANSFER' && v.followUpOn === null) at('followUpOn', 'Nhập ngày hẹn khám lại.');
  });
export type AbortionReviewInput = z.infer<typeof abortionReviewInputSchema>;
export type AbortionReview = Omit<AbortionReviewInput, 'followUpOn'> & { reviewedOn: string; byName: string };

/** Nội dung lưu nguyên khối ở cột `content`. Số căn cước người giám hộ được mã hoá trước khi lưu. */
export interface AbortionContent {
  assessment: AbortionAssessment;
  counseling: AbortionCounseling | null;
  consent: AbortionConsent | null;
  procedure: AbortionProcedure | null;
  observations: AbortionObservation[];
  /** Các lần thủ thuật trước, khi chưa hoàn toàn phải hút lại. */
  pastProcedures: { procedure: AbortionProcedure; observations: AbortionObservation[] }[];
  doses: AbortionDose[];
  emergencyPhone: string;
  /** Các lần khám lại đã lưu, cũ nhất trước. */
  reviews: AbortionReview[];
  /** Kết quả "Đã hoàn toàn" đang lưu nháp, chưa ký. */
  draftReview: AbortionReview | null;
}

/** Tuổi thai (ngày) ở một ngày lịch theo cách tính bác sĩ chọn. */
export function abortionGestationalDays(a: Pick<AbortionAssessmentInput, 'datingBasis' | 'lmpOn' | 'ultrasoundOn' | 'ultrasoundDays'>, on: string): number | null {
  const from = (reference: string, days: number) => days + (Date.parse(`${on}T00:00:00.000Z`) - Date.parse(`${reference}T00:00:00.000Z`)) / 86_400_000;
  if (a.datingBasis === 'LMP') return a.lmpOn === null ? null : from(a.lmpOn, 0);
  return a.ultrasoundOn === null || a.ultrasoundDays === null ? null : from(a.ultrasoundOn, a.ultrasoundDays);
}

export const ABORTION_STEPS = ['ASSESSMENT', 'COUNSELING', 'CONSENT', 'PERFORM', 'RESULT'] as const;
export type AbortionStep = (typeof ABORTION_STEPS)[number];

export const isCounselingDone = (c: AbortionCounseling | null): boolean => c !== null && c.decisionConfirmed && c.topics.length === COUNSELING_TOPICS.length;
const isGuardianReady = (g: AbortionGuardian | null): boolean => g !== null && g.present && [g.fullName, g.relationship, g.idNumber, g.phone].every((v) => v !== '');

/** Các điều còn thiếu để được thực hiện, theo đúng thứ tự làm. Rỗng = thực hiện được. */
export function abortionBlockers(content: Pick<AbortionContent, 'assessment' | 'counseling' | 'consent' | 'reviews'>, ctx: { minor: boolean; on: string }): string[] {
  const { assessment, counseling, consent } = content;
  const last = content.reviews.at(-1) ?? null;
  const out: string[] = [];
  const days = abortionGestationalDays(assessment, ctx.on);
  // Đang xử trí sót thì thai đã ngừng tiến triển nên không xét lại giới hạn tuổi thai.
  if (last?.outcome !== 'INCOMPLETE' && (days === null || days > ABORTION_MAX_DAYS)) out.push('Tuổi thai quá giới hạn 12 tuần 0 ngày của phòng khám, chỉ chuyển tuyến được.');
  if (assessment.method === 'TRANSFER') out.push('Hồ sơ đã chọn chuyển tuyến.');
  if (!isCounselingDone(counseling)) out.push('Chưa tư vấn đủ và người bệnh chưa khẳng định quyết định.');
  if (!consent?.patientSigned) out.push('Người bệnh chưa ký giấy cam kết.');
  if (ctx.minor) {
    if (!isGuardianReady(consent?.guardian ?? null)) out.push('Thiếu thông tin hoặc sự có mặt của người giám hộ.');
    if (!consent?.guardianSigned) out.push('Thiếu đơn cam kết của người giám hộ.');
  }
  return out;
}

/** Phương pháp đang áp: xử trí ở lần khám lại gần nhất thay phương pháp chọn ban đầu. */
export function currentAbortionMethod(content: Pick<AbortionContent, 'assessment' | 'reviews'>): AbortionCareMethod {
  const management = content.reviews.at(-1)?.management ?? null;
  if (management === 'VACUUM') return 'VACUUM';
  if (management === 'TRANSFER') return 'TRANSFER';
  return management === 'MORE_MEDICATION' ? 'MEDICAL' : content.assessment.method;
}

export function abortionStepDone(content: AbortionContent, minor: boolean): Record<AbortionStep, boolean> {
  const { consent } = content;
  return {
    ASSESSMENT: true,
    COUNSELING: isCounselingDone(content.counseling),
    CONSENT: consent !== null && consent.patientSigned && (!minor || (consent.guardianSigned && isGuardianReady(consent.guardian))),
    PERFORM: currentAbortionMethod(content) === 'VACUUM' ? content.procedure !== null : content.doses.length > 0,
    RESULT: content.reviews.at(-1)?.outcome === 'COMPLETE',
  };
}

const allProcedures = (content: Pick<AbortionContent, 'procedure' | 'pastProcedures'>): AbortionProcedure[] => [...content.pastProcedures.map((p) => p.procedure), ...(content.procedure ? [content.procedure] : [])];

/** Lúc bắt đầu thực hiện: lần dùng thuốc hoặc thủ thuật đầu tiên. */
export function abortionPerformedAt(content: Pick<AbortionContent, 'procedure' | 'pastProcedures' | 'doses'>): string | null {
  const all = [...content.doses.map((d) => d.takenAt), ...allProcedures(content).map((p) => p.startedAt)];
  return all.length === 0 ? null : all.reduce((a, b) => (Date.parse(a) <= Date.parse(b) ? a : b));
}

/** Phương pháp ghi vào Tiền sử sản phụ khoa: đã hút thì là thủ thuật, còn lại là thuốc. */
export const abortionHistoryMethod = (content: Pick<AbortionContent, 'procedure' | 'pastProcedures'>): (typeof ABORTION_METHODS)[number] => (allProcedures(content).length > 0 ? 'SURGICAL' : 'MEDICAL');

const version = z.number().int().min(1);
/** Phần bác sĩ ghi. `assessment` không kèm `version` = mở hồ sơ mới. */
export const saveAbortionRecordRequestSchema = z
  .discriminatedUnion('section', [
    z.object({ section: z.literal('assessment'), version: version.optional(), data: abortionAssessmentInputSchema }),
    z.object({ section: z.literal('consent'), version, data: abortionConsentInputSchema }),
    z.object({ section: z.literal('procedure'), version, data: abortionProcedureInputSchema }),
    z.object({ section: z.literal('medication'), version, data: abortionMedicationInputSchema }),
    z.object({ section: z.literal('review'), version, data: abortionReviewInputSchema }),
  ]);
export type SaveAbortionRecordRequest = z.infer<typeof saveAbortionRecordRequestSchema>;

/** Phần điều dưỡng ghi được. */
export const saveAbortionSupportRequestSchema = z.discriminatedUnion('section', [
  z.object({ section: z.literal('counseling'), version, data: abortionCounselingInputSchema }),
  z.object({ section: z.literal('observation'), version, data: abortionObservationInputSchema }),
]);
export type SaveAbortionSupportRequest = z.infer<typeof saveAbortionSupportRequestSchema>;

export const signAbortionRecordRequestSchema = z.object({ version, data: abortionReviewInputSchema.refine((v) => v.outcome === 'COMPLETE', 'Chỉ ký khi đã hoàn toàn.') });
export type SignAbortionRecordRequest = z.infer<typeof signAbortionRecordRequestSchema>;

const reason = z.string().trim().min(1, 'Nhập lý do.').max(L.text);
/** Đính chính sau khi ký: mỗi lần một phần, tạo bản mới. Tuổi thai, phương pháp và kết quả không đính chính ở đây vì đã đi vào Tiền sử sản phụ khoa. */
export const amendAbortionRecordRequestSchema = z.discriminatedUnion('section', [
  z.object({ section: z.literal('counseling'), version, amendmentReason: reason, data: abortionCounselingInputSchema }),
  z.object({ section: z.literal('consent'), version, amendmentReason: reason, data: abortionConsentInputSchema }),
  z.object({ section: z.literal('procedure'), version, amendmentReason: reason, data: abortionProcedureInputSchema }),
  z.object({ section: z.literal('medication'), version, amendmentReason: reason, data: abortionMedicationInputSchema }),
  z.object({ section: z.literal('review'), version, amendmentReason: reason, data: abortionReviewInputSchema }),
]);
export type AmendAbortionRecordRequest = z.infer<typeof amendAbortionRecordRequestSchema>;

export const cancelAbortionRecordRequestSchema = z.object({ version, reason });
export type CancelAbortionRecordRequest = z.infer<typeof cancelAbortionRecordRequestSchema>;

interface AbortionRecordBase {
  id: string;
  encounterId: string;
  status: AbortionStatus;
  version: number;
  signedAt: string | null;
  steps: Record<AbortionStep, boolean>;
  counseling: AbortionCounseling | null;
  observations: AbortionObservation[];
  /** Giờ xong thủ thuật, để nhắc theo dõi đủ 30 phút. */
  procedureEndedAt: string | null;
}
/** Phần điều dưỡng nhận: không có tuổi thai, phương pháp, giấy cam kết, kết quả. */
export interface AbortionSupportView extends AbortionRecordBase {
  access: 'SUPPORT';
}
export interface AbortionFullView extends AbortionRecordBase {
  access: 'FULL';
  method: AbortionCareMethod;
  content: AbortionContent;
  /** Tuổi thai ở ngày khám chọn phương pháp. */
  gestationalDays: number;
  followUpOn: string | null;
  performedOn: string | null;
  /** Còn thiếu gì để thực hiện hôm nay. */
  blockers: string[];
  episodeTitle: string | null;
  /** `url`: đường dẫn ký, chỉ sống ít phút. */
  documents: { id: string; name: string; uploadedAt: string; url: string }[];
  signedByName: string | null;
  amendmentReason: string | null;
  cancelReason: string | null;
}
export type AbortionRecordView = AbortionSupportView | AbortionFullView;

export interface AbortionEncounterResponse {
  /** Lượt khám có chỗ cho hồ sơ này và người đang xem được thấy: `false` thì giao diện không hiện gì. */
  visible: boolean;
  canEdit: boolean;
  canSupport: boolean;
  /** Mở được hồ sơ mới ở lượt này. */
  canStart: boolean;
  minor: boolean;
  record: AbortionRecordView | null;
  /** Điền sẵn khi mở hồ sơ mới, lấy từ hồ sơ thai kỳ và tiền sử. */
  suggestion: { lmpOn: string | null; ultrasoundOn: string | null; ultrasoundDays: number | null } | null;
  /** Người ghi được tư vấn, chọn ở ô "Người tư vấn"; `doctor` = chọn được ở ô "Bác sĩ thực hiện". */
  staff: { id: string; name: string; doctor: boolean }[];
  /** Hai số PARA trước và sau khi ký, chỉ có khi hồ sơ còn mở và người xem thấy đủ. */
  para: { before: string; after: string } | null;
}

export interface PatientAbortionRecordsResponse {
  /** Có hồ sơ nhưng người xem không được thấy. */
  hasHidden: boolean;
  items: { id: string; encounterId: string; status: AbortionStatus; method: AbortionCareMethod; gestationalDays: number; performedOn: string | null; followUpOn: string | null; branchName: string }[];
}

export const ABORTION_FOLLOW_UP_TABS = ['overdue', 'upcoming', 'all'] as const;
export const listAbortionFollowUpsQuerySchema = z.object({ tab: z.enum(ABORTION_FOLLOW_UP_TABS).default('overdue') });
export type ListAbortionFollowUpsQuery = z.infer<typeof listAbortionFollowUpsQuerySchema>;
export interface AbortionFollowUpItem {
  id: string;
  encounterId: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  phone: string;
  method: AbortionCareMethod;
  performedOn: string;
  followUpOn: string | null;
  lastContact: Pick<z.infer<typeof pregnancyContactSchema>, 'result' | 'callBackOn' | 'byName'> & { contactedOn: string } | null;
}
export interface ListAbortionFollowUpsResponse {
  items: AbortionFollowUpItem[];
  counts: { overdue: number; upcoming: number; all: number };
}
/** Cuộc gọi dùng chung dạng với trang Theo dõi thai kỳ. */
export const createAbortionContactRequestSchema = createPregnancyContactRequestSchema;


// Dạng phản hồi cho tài liệu OpenAPI; `satisfies` giữ khớp với kiểu ở trên.
const assessmentSchema = abortionAssessmentInputSchema.and(z.object({ assessedOn: z.string() }));
const counselingSchema = abortionCounselingInputSchema.extend({ counselorName: z.string(), counseledAt: z.string() });
const observationSchema = abortionObservationInputSchema.extend({ byName: z.string() });
const procedureSchema = z.object({
  startedAt: z.string(),
  endedAt: z.string(),
  doctorId: z.string(),
  doctorName: z.string(),
  anesthesia: z.enum(ABORTION_ANESTHESIA).nullable(),
  cannulaSize: z.string(),
  bloodLossMl: z.number().nullable(),
  tissueCheck: z.enum(TISSUE_CHECKS).nullable(),
  complication: z.enum(ABORTION_COMPLICATIONS),
  complicationNote: z.string(),
  dischargedAt: z.string().nullable(),
});
const reviewSchema = z.object({
  outcome: z.enum(ABORTION_REVIEW_OUTCOMES),
  expelledOn: z.string().nullable(),
  bleeding: z.enum(REVIEW_BLEEDINGS).nullable(),
  ultrasound: z.string(),
  contraception: z.enum(CONTRACEPTION_METHODS).nullable(),
  management: z.enum(ABORTION_MANAGEMENTS).nullable(),
  transferTo: z.string(),
  reviewedOn: z.string(),
  byName: z.string(),
});
const contentSchema = z.object({
  assessment: assessmentSchema,
  counseling: counselingSchema.nullable(),
  consent: abortionConsentInputSchema.nullable(),
  procedure: procedureSchema.nullable(),
  observations: z.array(observationSchema),
  pastProcedures: z.array(z.object({ procedure: procedureSchema, observations: z.array(observationSchema) })),
  doses: z.array(abortionDoseSchema),
  emergencyPhone: z.string(),
  reviews: z.array(reviewSchema),
  draftReview: reviewSchema.nullable(),
});
const recordBase = {
  id: z.string(),
  encounterId: z.string(),
  status: z.enum(ABORTION_STATUSES),
  version: z.number(),
  signedAt: z.string().nullable(),
  steps: z.object({ ASSESSMENT: z.boolean(), COUNSELING: z.boolean(), CONSENT: z.boolean(), PERFORM: z.boolean(), RESULT: z.boolean() }),
  counseling: counselingSchema.nullable(),
  observations: z.array(observationSchema),
  procedureEndedAt: z.string().nullable(),
};
const recordViewSchema = z.discriminatedUnion('access', [
  z.object({ access: z.literal('SUPPORT'), ...recordBase }),
  z.object({
    access: z.literal('FULL'),
    ...recordBase,
    method: z.enum(ABORTION_CARE_METHODS),
    content: contentSchema,
    gestationalDays: z.number(),
    followUpOn: z.string().nullable(),
    performedOn: z.string().nullable(),
    blockers: z.array(z.string()),
    episodeTitle: z.string().nullable(),
    documents: z.array(z.object({ id: z.string(), name: z.string(), uploadedAt: z.string(), url: z.string() })),
    signedByName: z.string().nullable(),
    amendmentReason: z.string().nullable(),
    cancelReason: z.string().nullable(),
  }),
]);
export const abortionEncounterResponseSchema = z.object({
  visible: z.boolean(),
  canEdit: z.boolean(),
  canSupport: z.boolean(),
  canStart: z.boolean(),
  minor: z.boolean(),
  record: recordViewSchema.nullable(),
  suggestion: z.object({ lmpOn: z.string().nullable(), ultrasoundOn: z.string().nullable(), ultrasoundDays: z.number().nullable() }).nullable(),
  staff: z.array(z.object({ id: z.string(), name: z.string(), doctor: z.boolean() })),
  para: z.object({ before: z.string(), after: z.string() }).nullable(),
}) satisfies z.ZodType<AbortionEncounterResponse>;
export const patientAbortionRecordsResponseSchema = z.object({
  hasHidden: z.boolean(),
  items: z.array(
    z.object({
      id: z.string(),
      encounterId: z.string(),
      status: z.enum(ABORTION_STATUSES),
      method: z.enum(ABORTION_CARE_METHODS),
      gestationalDays: z.number(),
      performedOn: z.string().nullable(),
      followUpOn: z.string().nullable(),
      branchName: z.string(),
    }),
  ),
}) satisfies z.ZodType<PatientAbortionRecordsResponse>;
export const listAbortionFollowUpsResponseSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      encounterId: z.string(),
      patientId: z.string(),
      patientCode: z.string(),
      patientName: z.string(),
      phone: z.string(),
      method: z.enum(ABORTION_CARE_METHODS),
      performedOn: z.string(),
      followUpOn: z.string().nullable(),
      lastContact: pregnancyContactSchema.pick({ result: true, callBackOn: true, byName: true }).extend({ contactedOn: z.string() }).nullable(),
    }),
  ),
  counts: z.object({ overdue: z.number(), upcoming: z.number(), all: z.number() }),
}) satisfies z.ZodType<ListAbortionFollowUpsResponse>;
