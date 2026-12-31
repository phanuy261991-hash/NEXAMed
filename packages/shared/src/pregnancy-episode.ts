import { z } from 'zod';
import { ABORTION_METHODS, OBGYN_HISTORY_LIMITS, PREGNANCY_OUTCOMES, isBirthOutcome, type Pregnancy, type PregnancyOutcome } from './obgyn-history';

/**
 * Hồ sơ thai kỳ (gói Sản phụ khoa S2, docs/DECISIONS.md #361): ngày dự sinh, tuổi thai, số thai, nguy cơ, kết quả. Mọi phép tính theo NGÀY LỊCH `YYYY-MM-DD`; tuổi thai là số
 * ngày tính từ ngày kinh cuối quy đổi (ngày dự sinh trừ 280). `apps/web` chỉ import KIỂU nên khai lại hàm ở `pregnancy-view.ts`, `obgyn-drift.spec.ts` giữ hai bản khớp.
 */
export const DATING_METHODS = ['LMP', 'ULTRASOUND', 'IUI', 'EMBRYO_TRANSFER', 'UNKNOWN'] as const;
export type DatingMethod = (typeof DATING_METHODS)[number];
export const DATING_METHOD_LABELS: Record<DatingMethod, string> = {
  LMP: 'Ngày kinh cuối',
  ULTRASOUND: 'Siêu âm',
  IUI: 'Bơm tinh trùng (IUI)',
  EMBRYO_TRANSFER: 'Chuyển phôi',
  UNKNOWN: 'Chưa xác định',
};

export const CHORIONICITIES = ['DCDA', 'MCDA', 'MCMA', 'OTHER'] as const;
export const CHORIONICITY_LABELS: Record<(typeof CHORIONICITIES)[number], string> = {
  DCDA: 'Hai bánh nhau, hai buồng ối',
  MCDA: 'Một bánh nhau, hai buồng ối',
  MCMA: 'Một bánh nhau, một buồng ối',
  OTHER: 'Khác',
};

export const PREGNANCY_RISK_LEVELS = ['NORMAL', 'HIGH'] as const;
export type PregnancyRiskLevel = (typeof PREGNANCY_RISK_LEVELS)[number];
export const PREGNANCY_RISK_LEVEL_LABELS: Record<PregnancyRiskLevel, string> = { NORMAL: 'Bình thường', HIGH: 'Nguy cơ cao' };

export const PREGNANCY_RISK_FACTORS = [
  'AGE_35',
  'PRIOR_CESAREAN',
  'HYPERTENSION',
  'DIABETES',
  'HEART_DISEASE',
  'THYROID_DISEASE',
  'RH_NEGATIVE',
  'MULTIPLE',
  'RECURRENT_MISCARRIAGE',
  'PRIOR_PRETERM',
  'PRIOR_STILLBIRTH',
  'LOW_PLACENTA',
] as const;
export type PregnancyRiskFactor = (typeof PREGNANCY_RISK_FACTORS)[number];
export const PREGNANCY_RISK_FACTOR_LABELS: Record<PregnancyRiskFactor, string> = {
  AGE_35: 'Tuổi từ 35',
  PRIOR_CESAREAN: 'Mổ lấy thai cũ',
  HYPERTENSION: 'Tăng huyết áp',
  DIABETES: 'Đái tháo đường',
  HEART_DISEASE: 'Bệnh tim',
  THYROID_DISEASE: 'Bệnh tuyến giáp',
  RH_NEGATIVE: 'Nhóm máu Rh âm',
  MULTIPLE: 'Đa thai',
  RECURRENT_MISCARRIAGE: 'Sẩy thai từ 2 lần',
  PRIOR_PRETERM: 'Tiền sử sinh non',
  PRIOR_STILLBIRTH: 'Tiền sử thai lưu',
  LOW_PLACENTA: 'Thai làm tổ thấp, nhau tiền đạo',
};
export const RISK_AGE_YEARS = 35;

export const EPISODE_OUTCOMES = [...PREGNANCY_OUTCOMES, 'TRANSFERRED', 'LOST'] as const;
export type EpisodeOutcome = (typeof EPISODE_OUTCOMES)[number];
export const EPISODE_OUTCOME_LABELS: Record<EpisodeOutcome, string> = {
  TERM: 'Sinh đủ tháng',
  PRETERM: 'Sinh non',
  MISCARRIAGE: 'Sẩy thai',
  ABORTION: 'Phá thai',
  ECTOPIC: 'Thai ngoài tử cung',
  TRANSFERRED: 'Chuyển tuyến',
  LOST: 'Mất theo dõi',
};
export const isEpisodeBirth = (outcome: EpisodeOutcome): boolean => outcome === 'TERM' || outcome === 'PRETERM';

/** Khoảng hợp lệ — khớp CHECK ở migration `20270101100000_pregnancy_episode`. */
export const PREGNANCY_EPISODE_LIMITS = {
  fetusCount: { min: 1, max: 5 },
  fetusName: 30,
  /** Tuổi thai đọc trên siêu âm, tính bằng ngày: 4 tuần đến 42 tuần. */
  ultrasoundDays: { min: 28, max: 294 },
  /** Tuổi thai ở ngày mở hồ sơ: 0 đến 44 tuần. */
  openingDays: { min: 0, max: 308 },
  infantWeightGram: OBGYN_HISTORY_LIMITS.infantWeightGram,
  text: 500,
  shortText: 200,
} as const;
const L = PREGNANCY_EPISODE_LIMITS;

/** Từ mốc này hồ sơ còn mở thì ngừng hiện tuổi thai, thay bằng nhắc cập nhật kết quả. */
export const OVERDUE_DAYS = 42 * 7;
/** Đủ tháng từ 37 tuần. */
export const TERM_DAYS = 37 * 7;
const FULL_TERM_DAYS = 280;

const DAY_MS = 86_400_000;
const toDays = (date: string): number => Date.parse(`${date}T00:00:00.000Z`) / DAY_MS;
const fromDays = (days: number): string => new Date(days * DAY_MS).toISOString().slice(0, 10);

export interface Dating {
  method: DatingMethod;
  /** Ngày kinh cuối, ngày siêu âm, ngày bơm hoặc ngày chuyển phôi. */
  referenceOn: string | null;
  /** Tuổi thai (ngày) đọc được lúc siêu âm. */
  referenceDays: number | null;
  /** Tuổi phôi lúc chuyển: ngày 3 hoặc ngày 5. */
  embryoDay: number | null;
}

/** Ngày dự sinh theo cách tính; `null` khi chưa xác định hoặc chưa nhập đủ. */
export function datingDueDate(d: Dating): string | null {
  if (d.method === 'UNKNOWN' || !d.referenceOn) return null;
  const from = toDays(d.referenceOn);
  if (Number.isNaN(from)) return null;
  if (d.method === 'LMP') return fromDays(from + FULL_TERM_DAYS);
  if (d.method === 'IUI') return fromDays(from + 266);
  if (d.method === 'ULTRASOUND') return d.referenceDays === null ? null : fromDays(from + FULL_TERM_DAYS - d.referenceDays);
  return d.embryoDay === null ? null : fromDays(from + 266 - d.embryoDay);
}

/** Tuổi thai tính bằng ngày ở một ngày lịch; số âm khi ngày đó trước ngày kinh cuối quy đổi. */
export const gestationalDaysOn = (dueDate: string, on: string): number => FULL_TERM_DAYS - (toDays(dueDate) - toDays(on));

/** "16 tuần 5 ngày"; tròn tuần thì "16 tuần". */
export function formatGestationalAge(days: number): string {
  const rest = days % 7;
  return `${Math.floor(days / 7)} tuần${rest === 0 ? '' : ` ${rest} ngày`}`;
}

/** Số ngày lệch được chấp nhận giữa kinh cuối và siêu âm, theo tuổi thai tính từ kinh cuối ở ngày siêu âm (ACOG Committee Opinion 700, bảng 1). */
export function ultrasoundToleranceDays(lmpDaysAtScan: number): number {
  if (lmpDaysAtScan < 9 * 7) return 5;
  if (lmpDaysAtScan < 16 * 7) return 7;
  if (lmpDaysAtScan < 22 * 7) return 10;
  if (lmpDaysAtScan < 28 * 7) return 14;
  return 21;
}

export interface UltrasoundComparison {
  /** Số ngày hai ngày dự sinh lệch nhau, không dấu. */
  differenceDays: number;
  /** `null` khi ngày đang dùng không tính theo kinh cuối: giữ nguyên, không so mức lệch. */
  toleranceDays: number | null;
  suggestChange: boolean;
}

/** So ngày dự sinh đang dùng với siêu âm. Chỉ gợi ý đổi khi đang tính theo kinh cuối và lệch QUÁ mức. */
export function compareUltrasound(current: { method: DatingMethod; dueDate: string }, scan: { referenceOn: string; dueDate: string }): UltrasoundComparison {
  const differenceDays = Math.abs(toDays(current.dueDate) - toDays(scan.dueDate));
  if (current.method !== 'LMP') return { differenceDays, toleranceDays: null, suggestChange: false };
  const toleranceDays = ultrasoundToleranceDays(gestationalDaysOn(current.dueDate, scan.referenceOn));
  return { differenceDays, toleranceDays, suggestChange: differenceDays > toleranceDays };
}

/** Nhãn thai kỳ cho mọi người xem được hồ sơ bệnh nhân (lễ tân, điều dưỡng, hàng đợi): không có ngày dự sinh, lý do nguy cơ hay ghi chú. */
export const pregnancyTagSchema = z.object({
  /** `null` = chưa xác định, hoặc đã quá 42 tuần (xem `overdue`). */
  gestationalDays: z.number().int().nullable(),
  overdue: z.boolean(),
  fetusCount: z.number().int(),
  highRisk: z.boolean(),
});
export type PregnancyTag = z.infer<typeof pregnancyTagSchema>;

export function toPregnancyTag(p: { dueDate: string | null; fetusCount: number; riskLevel: string | null }, on: string): PregnancyTag {
  const days = p.dueDate === null ? null : gestationalDaysOn(p.dueDate, on);
  const overdue = days !== null && days >= OVERDUE_DAYS;
  return { gestationalDays: days === null || days < 0 || overdue ? null : days, overdue, fetusCount: p.fetusCount, highRisk: p.riskLevel === 'HIGH' };
}

/** Dòng "Tuổi thai" trên phiếu chỉ định, đơn thuốc: tính ở NGÀY KHÁM nên in lại vẫn ra số cũ. `dueDate` chỉ có khi người in xem được hồ sơ thai kỳ. */
export const pregnancyPrintSchema = z.object({ gestationalDays: z.number().int(), dueDate: z.string().nullable() });
export type PregnancyPrint = z.infer<typeof pregnancyPrintSchema>;

export function toPregnancyPrint(p: { dueDate: string | null; closedOn: string | null } | null, visitOn: string, canSeeDueDate: boolean): PregnancyPrint | null {
  if (!p || p.dueDate === null || (p.closedOn !== null && visitOn >= p.closedOn)) return null;
  const days = gestationalDaysOn(p.dueDate, visitOn);
  return days < 0 || days >= OVERDUE_DAYS ? null : { gestationalDays: days, dueDate: canSeeDueDate ? p.dueDate : null };
}

/** "Thai A", "Thai B"... cho đa thai; một thai thì không đặt tên. */
export const defaultFetusNames = (count: number): string[] => (count < 2 ? [] : Array.from({ length: count }, (_, i) => `Thai ${String.fromCharCode(65 + i)}`));

const dateOnly = z.string().date('Ngày không hợp lệ.');
const optionalText = (max: number) => z.string().trim().max(max).nullable();

export const datingInputSchema = z
  .object({
    method: z.enum(DATING_METHODS),
    referenceOn: dateOnly.nullable(),
    referenceDays: z.number().int().min(L.ultrasoundDays.min).max(L.ultrasoundDays.max).nullable(),
    embryoDay: z.union([z.literal(3), z.literal(5)]).nullable(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if ((v.method === 'UNKNOWN') !== (v.referenceOn === null)) issue('referenceOn', 'Nhập ngày để tính ngày dự sinh.');
    if ((v.method === 'ULTRASOUND') !== (v.referenceDays !== null)) issue('referenceDays', 'Nhập tuổi thai lúc siêu âm.');
    if ((v.method === 'EMBRYO_TRANSFER') !== (v.embryoDay !== null)) issue('embryoDay', 'Chọn tuổi phôi.');
  });
export type DatingInput = z.infer<typeof datingInputSchema>;

const fetusCountSchema = z.number().int().min(L.fetusCount.min).max(L.fetusCount.max);

/** `POST .../care-episodes/:id/pregnancy` — hộp "Cập nhật thai kỳ". Vắng `dating` = giữ ngày dự sinh đang dùng. */
export const updatePregnancyEpisodeRequestSchema = z
  .object({
    dating: datingInputSchema.optional(),
    /** Bắt buộc khi hồ sơ đã có ngày dự sinh. */
    datingReason: optionalText(L.text).optional(),
    fetusCount: fetusCountSchema,
    fetusNames: z.array(z.string().trim().min(1, 'Nhập tên từng thai.').max(L.fetusName)).max(L.fetusCount.max),
    chorionicity: z.enum(CHORIONICITIES).nullable(),
    note: optionalText(L.text),
    /** Có mặt khi bác sĩ bấm "Đổi mức" ngay trong hộp này. */
    riskLevel: z.enum(PREGNANCY_RISK_LEVELS).optional(),
    version: z.number().int(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (v.fetusNames.length !== (v.fetusCount < 2 ? 0 : v.fetusCount)) issue('fetusNames', 'Nhập tên từng thai.');
    if (new Set(v.fetusNames.map((n) => n.toLocaleLowerCase('vi-VN'))).size !== v.fetusNames.length) issue('fetusNames', 'Tên các thai không được trùng nhau.');
    if (v.fetusCount < 2 && v.chorionicity !== null) issue('chorionicity', 'Bánh nhau, buồng ối chỉ dùng cho đa thai.');
    if (v.dating?.method === 'UNKNOWN') issue('dating', 'Chọn cách tính ngày dự sinh.');
  });
export type UpdatePregnancyEpisodeRequest = z.infer<typeof updatePregnancyEpisodeRequestSchema>;

export const savePregnancyRiskRequestSchema = z.object({
  riskFactors: z.array(z.enum(PREGNANCY_RISK_FACTORS)).max(PREGNANCY_RISK_FACTORS.length),
  riskOther: optionalText(L.text),
  riskLevel: z.enum(PREGNANCY_RISK_LEVELS),
  version: z.number().int(),
});
export type SavePregnancyRiskRequest = z.infer<typeof savePregnancyRiskRequestSchema>;

const infantInputSchema = z.object({ weightGram: z.number().int().min(L.infantWeightGram.min).max(L.infantWeightGram.max).nullable(), living: z.boolean() });

/** `POST .../care-episodes/:id/close` — kết thúc thai kỳ. `closedOn` = ngày sinh hoặc ngày có kết quả. */
export const closeCareEpisodeRequestSchema = z
  .object({
    outcome: z.enum(EPISODE_OUTCOMES),
    closedOn: dateOnly,
    /** Mã danh mục "Cách sinh". */
    deliveryMethod: z.string().trim().min(1).max(60).nullable().optional(),
    birthPlace: optionalText(L.shortText).optional(),
    infants: z.array(infantInputSchema).max(L.fetusCount.max).optional(),
    abortionMethod: z.enum(ABORTION_METHODS).nullable().optional(),
    transferTo: optionalText(L.shortText).optional(),
    closeNote: optionalText(L.text).optional(),
    version: z.number().int(),
  })
  .superRefine((v, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: 'custom', path: [path], message });
    if (isEpisodeBirth(v.outcome)) {
      if (!v.infants?.length) issue('infants', 'Nhập thông tin bé.');
    } else if (v.infants?.length || v.deliveryMethod || v.birthPlace) issue('infants', 'Thông tin bé chỉ dùng khi sinh.');
    if (v.outcome !== 'ABORTION' && v.abortionMethod) issue('abortionMethod', 'Phương pháp chỉ dùng cho phá thai.');
    if (v.outcome !== 'TRANSFERRED' && v.transferTo) issue('transferTo', 'Nơi chuyển đến chỉ dùng khi chuyển tuyến.');
  });
export type CloseCareEpisodeRequest = z.infer<typeof closeCareEpisodeRequestSchema>;

export type PregnancyRecord = Omit<Pregnancy, 'id' | 'deliveryMethodName' | 'careEpisodeId'>;

/** Lần mang thai ghi vào Tiền sử sản phụ khoa khi kết thúc hồ sơ. Chuyển tuyến, mất theo dõi: chưa biết kết quả nên `null`. */
export function toPregnancyRecord(close: Omit<CloseCareEpisodeRequest, 'version'>, gestationalDays: number | null, fetusNames: readonly string[]): PregnancyRecord | null {
  if (close.outcome === 'TRANSFERRED' || close.outcome === 'LOST') return null;
  const outcome: PregnancyOutcome = close.outcome;
  const weeks = gestationalDays === null ? null : Math.floor(gestationalDays / 7);
  const infants = isBirthOutcome(outcome) ? (close.infants ?? []) : [];
  const names = fetusNames.length === infants.length ? fetusNames : defaultFetusNames(infants.length);
  // Một dòng tiền sử chỉ có một ô cân nặng nên đa thai ghi cân nặng từng bé vào ghi chú.
  const weights = infants.length > 1 ? infants.flatMap((b, i) => (b.weightGram === null ? [] : [`${names[i]} ${formatGram(b.weightGram)}`])).join(', ') : '';
  return {
    year: Number(close.closedOn.slice(0, 4)),
    outcome,
    gestationalWeeks: weeks !== null && weeks >= OBGYN_HISTORY_LIMITS.gestationalWeeks.min && weeks <= OBGYN_HISTORY_LIMITS.gestationalWeeks.max ? weeks : null,
    deliveryMethod: isBirthOutcome(outcome) ? (close.deliveryMethod ?? null) : null,
    abortionMethod: outcome === 'ABORTION' ? (close.abortionMethod ?? null) : null,
    infantCount: isBirthOutcome(outcome) ? infants.length : null,
    infantWeightGram: infants.length === 1 ? infants[0]!.weightGram : null,
    livingCount: isBirthOutcome(outcome) ? infants.filter((b) => b.living).length : null,
    note: [weights, close.closeNote ?? ''].filter(Boolean).join('. ').slice(0, OBGYN_HISTORY_LIMITS.text) || null,
    restricted: outcome === 'ABORTION',
  };
}
const formatGram = (g: number): string => `${String(g).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} g`;

/** Tạo hồ sơ bệnh nhân cho một bé, thông tin lấy từ hồ sơ của mẹ. Ba trường tiền sử sinh chỉ ghi khi chi nhánh có loại Nhi. */
export const registerInfantRequestSchema = z.object({
  fullName: z.string().trim().min(1, 'Nhập tên bé.').max(200),
  gender: z.enum(['male', 'female', 'other']),
  dob: dateOnly,
  guardianName: z.string().trim().min(1, 'Nhập người giám hộ.').max(200),
  guardianRelationship: z.string().trim().min(1, 'Nhập quan hệ.').max(50),
  phone: z.string().trim().min(8, 'Số điện thoại không hợp lệ.').max(15, 'Số điện thoại không hợp lệ.'),
  gestationalAgeWeeks: z.number().int().min(20).max(45).nullable(),
  deliveryMethod: z.string().trim().min(1).max(60).nullable(),
  birthWeightGram: z.number().int().min(300).max(8000).nullable(),
});
export type RegisterInfantRequest = z.infer<typeof registerInfantRequestSchema>;

export const careEpisodeDatingSchema = z.object({
  id: z.string().uuid(),
  /** Ngày chốt. */
  datedOn: z.string(),
  dueDate: z.string().nullable(),
  method: z.enum(DATING_METHODS),
  referenceOn: z.string().nullable(),
  referenceDays: z.number().int().nullable(),
  embryoDay: z.number().int().nullable(),
  reason: z.string().nullable(),
  byName: z.string().nullable(),
});
export type CareEpisodeDating = z.infer<typeof careEpisodeDatingSchema>;

export const careEpisodeInfantSchema = z.object({
  id: z.string().uuid(),
  /** Tên thai lúc theo dõi ("Thai A"); một con thì `null`. */
  label: z.string().nullable(),
  weightGram: z.number().int().nullable(),
  living: z.boolean(),
  /** Hồ sơ bệnh nhân của bé; `null` = chưa tạo. */
  patient: z.object({ id: z.string().uuid(), patientCode: z.string(), fullName: z.string() }).nullable(),
});
export type CareEpisodeInfant = z.infer<typeof careEpisodeInfantSchema>;

/** Phần thai kỳ của một hồ sơ dài hạn, chỉ gửi cho người có `care_episode.read`. */
export const pregnancyEpisodeFields = {
  dueDate: z.string().nullable(),
  datingMethod: z.enum(DATING_METHODS),
  datingReferenceOn: z.string().nullable(),
  /** Mới nhất trước. */
  datings: z.array(careEpisodeDatingSchema),
  fetusCount: z.number().int(),
  fetusNames: z.array(z.string()),
  chorionicity: z.enum(CHORIONICITIES).nullable(),
  /** `null` = chưa đánh giá. */
  riskLevel: z.enum(PREGNANCY_RISK_LEVELS).nullable(),
  riskFactors: z.array(z.enum(PREGNANCY_RISK_FACTORS)),
  riskOther: z.string().nullable(),
  /** Yếu tố phần mềm tìm thấy trong hồ sơ người bệnh; chỉ gợi ý, chỉ có ở hồ sơ đang mở. */
  foundRisks: z.array(z.object({ code: z.enum(PREGNANCY_RISK_FACTORS), detail: z.string() })),
  /** `null` khi đang mở, đóng từ trước khi có phần này, hoặc bị che (`outcomeHidden`). */
  outcome: z.enum(EPISODE_OUTCOMES).nullable(),
  /** Kết quả là thông tin hạn chế mà người đang xem không được thấy: chỉ hiện "Đã kết thúc". */
  outcomeHidden: z.boolean(),
  deliveryMethod: z.string().nullable(),
  deliveryMethodName: z.string().nullable(),
  birthPlace: z.string().nullable(),
  /** Số tuần thai lúc sinh của hồ sơ tạo sau khi sinh ở nơi khác (#370). */
  birthWeeks: z.number().int().nullable(),
  abortionMethod: z.enum(ABORTION_METHODS).nullable(),
  transferTo: z.string().nullable(),
  infants: z.array(careEpisodeInfantSchema),
};
