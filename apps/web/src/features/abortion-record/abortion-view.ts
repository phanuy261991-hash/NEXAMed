import type {
  AbortionAssessmentInput,
  AbortionCareMethod,
  AbortionConsentInput,
  AbortionContent,
  AbortionCounseling,
  AbortionDose,
  AbortionDrug,
  AbortionFullView,
  AbortionMedicationInput,
  AbortionObservationInput,
  AbortionProcedure,
  AbortionProcedureInput,
  AbortionRecordView,
  AbortionReview,
  AbortionReviewInput,
  AbortionReviewOutcome,
  AbortionStatus,
  AbortionStep,
} from '@nexamed/shared';
import { formatDateTimeVn, toVnDateAndTime, vnDateAndTimeToIso } from '../../shared/format/time';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { parseWhole } from '../obgyn-history/obgyn-history-view';

/**
 * Mô hình thuần của hồ sơ phá thai (gói Sản phụ khoa S6, docs/DECISIONS.md #367). Web chỉ import KIỂU từ `@nexamed/shared` nên nhãn, mốc và phép tính tuổi thai khai lại ở đây;
 * `obgyn-drift.spec.ts` ở API giữ hai bản khớp. Điều kiện được thực hiện do máy chủ trả (`blockers`), web không tự xét.
 */
export const ABORTION_CARE_METHOD_LABELS: Record<AbortionCareMethod, string> = { MEDICAL: 'Thuốc', VACUUM: 'Hút chân không', TRANSFER: 'Chuyển tuyến' };
export const ABORTION_MAX_DAYS = 84;
export const ABORTION_HOME_MAX_DAYS = 63;
export const ABORTION_OBSERVE_MINUTES = 30;
export const ABORTION_DOSE_GAP_HOURS = { min: 24, max: 48 } as const;
export const ABORTION_FOLLOW_UP_DAYS = 14;
export const ABORTION_CONTRAINDICATION_LABELS: Record<AbortionAssessmentInput['contraindications'][number], string> = {
  ADRENAL: 'Suy tuyến thượng thận mạn',
  PORPHYRIA: 'Rối loạn chuyển hoá porphyrin',
  ALLERGY: 'Dị ứng mifepristone, misoprostol',
};
export const ABORTION_CAUTION_LABELS: Record<AbortionAssessmentInput['cautions'][number], string> = {
  CORTICOID: 'Dùng corticoid toàn thân lâu dài',
  BLEEDING_DISORDER: 'Rối loạn đông máu, thuốc chống đông',
  SEVERE_ANEMIA: 'Thiếu máu nặng (Hb dưới 70 g/L)',
  HEART_ASTHMA: 'Bệnh tim mạch, hen',
  GENITAL_INFECTION: 'Viêm đường sinh dục cấp',
  UTERINE_SCAR: 'Sẹo mổ trên tử cung',
  MALFORMATION: 'Dị dạng sinh dục',
  IUD: 'Đang có dụng cụ tử cung',
};
export const COUNSELING_TOPIC_LABELS: Record<AbortionCounseling['topics'][number], string> = {
  OPTIONS: 'Tiếp tục mang thai hay phá thai',
  METHODS: 'Các phương pháp, hiệu quả, rủi ro',
  PROCESS: 'Quy trình và giảm đau',
  SELF_CARE: 'Tự theo dõi, chăm sóc tại nhà',
  DANGER_SIGNS: 'Dấu hiệu phải quay lại ngay',
  FERTILITY: 'Có thể có thai lại sau 8 đến 10 ngày',
  CONTRACEPTION: 'Biện pháp tránh thai',
  STI: 'Phòng bệnh lây qua đường tình dục',
};
export const ABORTION_ANESTHESIA_LABELS: Record<NonNullable<AbortionProcedureInput['anesthesia']>, string> = { PARACERVICAL: 'Gây tê cạnh cổ tử cung', ORAL: 'Thuốc giảm đau uống', SEDATION: 'Tiền mê', NONE: 'Không dùng' };
export const TISSUE_CHECK_LABELS: Record<NonNullable<AbortionProcedureInput['tissueCheck']>, string> = { COMPLETE: 'Đủ mô thai', SUSPECT: 'Nghi còn sót' };
export const ABORTION_COMPLICATION_LABELS: Record<AbortionProcedureInput['complication'], string> = { NONE: 'Không', HEMORRHAGE: 'Băng huyết', PERFORATION: 'Thủng tử cung', OTHER: 'Khác' };
export const OBSERVED_BLEEDING_LABELS: Record<AbortionObservationInput['bleeding'], string> = { NONE: 'Không', LIGHT: 'Ít', MODERATE: 'Vừa', HEAVY: 'Nhiều' };
export const OBSERVED_PAIN_LABELS: Record<AbortionObservationInput['pain'], string> = { NONE: 'Không', MILD: 'Nhẹ', MODERATE: 'Vừa', SEVERE: 'Nhiều' };
export const ABORTION_DRUG_INFO: Record<AbortionDrug, { label: string; unit: string; dose: number }> = {
  MIFEPRISTONE: { label: 'Mifepristone', unit: 'mg', dose: 200 },
  MISOPROSTOL: { label: 'Misoprostol', unit: 'mcg', dose: 800 },
};
export const ABORTION_ROUTE_LABELS: Record<AbortionDose['route'], string> = { ORAL: 'Uống', SUBLINGUAL: 'Ngậm dưới lưỡi', BUCCAL: 'Ngậm áp má', VAGINAL: 'Đặt âm đạo' };
export const DOSE_PLACE_LABELS: Record<AbortionDose['place'], string> = { CLINIC: 'Tại phòng khám', HOME: 'Tại nhà' };
export const ABORTION_REVIEW_OUTCOME_LABELS: Record<AbortionReviewOutcome, string> = { COMPLETE: 'Đã hoàn toàn', INCOMPLETE: 'Chưa hoàn toàn, sót', ONGOING: 'Thai còn tiến triển' };
export const REVIEW_BLEEDING_LABELS: Record<NonNullable<AbortionReviewInput['bleeding']>, string> = { STOPPED: 'Đã hết', LIGHT: 'Còn ít', HEAVY: 'Còn nhiều' };
export const ABORTION_MANAGEMENT_LABELS: Record<NonNullable<AbortionReviewInput['management']>, string> = { MORE_MEDICATION: 'Dùng thêm thuốc', VACUUM: 'Hút chân không', TRANSFER: 'Chuyển tuyến' };
export const ABORTION_STATUS_LABELS: Record<AbortionStatus, string> = { OPEN: 'Đang theo dõi', COMPLETED: 'Đã kết thúc', TRANSFERRED: 'Đã chuyển tuyến', CANCELLED: 'Đã dừng' };
export const ABORTION_LIMITS = { text: 500, shortText: 200, observations: 40, doses: 20, reviews: 20 } as const;

export const ABORTION_STEPS = ['ASSESSMENT', 'COUNSELING', 'CONSENT', 'PERFORM', 'RESULT'] as const satisfies readonly AbortionStep[];
export const ABORTION_STEP_LABELS: Record<AbortionStep, string> = { ASSESSMENT: 'Khám và phương pháp', COUNSELING: 'Tư vấn', CONSENT: 'Cam kết', PERFORM: 'Thực hiện', RESULT: 'Kết quả' };
const STEP_TASKS: Record<AbortionStep, string> = { ASSESSMENT: 'Khám và chọn phương pháp', COUNSELING: 'Tư vấn', CONSENT: 'Ký giấy cam kết', PERFORM: 'Ghi phần thực hiện', RESULT: 'Khám lại và ghi kết quả' };

export const keysOf = <K extends string>(labels: Record<K, string>): K[] => Object.keys(labels) as K[];
export const radioOptions = <K extends string>(labels: Record<K, string>): { value: K; label: string }[] => keysOf(labels).map((value) => ({ value, label: labels[value] }));

/** Tuổi thai (ngày) ở một ngày lịch theo cách tính bác sĩ chọn. */
export function abortionGestationalDays(a: Pick<AbortionAssessmentInput, 'datingBasis' | 'lmpOn' | 'ultrasoundOn' | 'ultrasoundDays'>, on: string): number | null {
  const from = (reference: string, days: number) => days + (Date.parse(`${on}T00:00:00.000Z`) - Date.parse(`${reference}T00:00:00.000Z`)) / 86_400_000;
  if (a.datingBasis === 'LMP') return a.lmpOn === null ? null : from(a.lmpOn, 0);
  return a.ultrasoundOn === null || a.ultrasoundDays === null ? null : from(a.ultrasoundOn, a.ultrasoundDays);
}

/** Bước đang làm: bước đầu tiên chưa xong. Đã kết thúc thì đứng ở Kết quả. */
export function currentStep(record: Pick<AbortionRecordView, 'steps' | 'status'>): AbortionStep {
  if (record.status === 'COMPLETED') return 'RESULT';
  if (record.status !== 'OPEN') return 'ASSESSMENT';
  return ABORTION_STEPS.find((s) => !record.steps[s]) ?? 'RESULT';
}

const ageText = (days: number): string => (days < 0 ? 'Ngày chưa hợp lệ' : formatGestationalAge(days));
export const gestationText = (days: number | null): string => (days === null || Number.isNaN(days) ? '' : ageText(days));

export function methodText(record: Pick<AbortionFullView, 'method' | 'gestationalDays'>): string {
  const label = ABORTION_CARE_METHOD_LABELS[record.method];
  return record.method === 'MEDICAL' ? `${label}, theo dõi ${record.gestationalDays <= ABORTION_HOME_MAX_DAYS ? 'tại nhà' : 'tại cơ sở y tế'}` : label;
}

export function datingText(a: AbortionContent['assessment'], days: number): string {
  const on = a.datingBasis === 'LMP' ? a.lmpOn : a.ultrasoundOn;
  return `${formatGestationalAge(days)}, theo ${a.datingBasis === 'LMP' ? 'kinh cuối' : 'siêu âm'}${on ? ` ${formatDay(on)}` : ''}`;
}

/** Các dòng của thẻ ở màn khám. Điều dưỡng chỉ có phần tư vấn và việc cần làm. */
export function recordRows(record: AbortionRecordView): [string, string][] {
  const rows: [string, string][] = [];
  if (record.access === 'FULL') {
    rows.push(['Tuổi thai', datingText(record.content.assessment, record.gestationalDays)], ['Phương pháp', methodText(record)]);
    if (record.method === 'TRANSFER') rows.push(['Nơi chuyển đến', record.content.reviews.at(-1)?.transferTo || record.content.assessment.transferTo]);
  }
  if (record.counseling) rows.push(['Đã tư vấn', `${record.counseling.counselorName}, ${formatDateTimeVn(record.counseling.counseledAt)}`]);
  if (record.access === 'FULL') {
    if (record.performedOn) rows.push(['Ngày thực hiện', formatDay(record.performedOn)]);
    if (record.status === 'OPEN' && record.followUpOn) rows.push(['Hẹn khám lại', formatDay(record.followUpOn)]);
    if (record.episodeTitle) rows.push(['Hồ sơ thai kỳ', `${record.episodeTitle}, ${record.status === 'COMPLETED' ? 'đã đóng' : 'đang mở'}`]);
  }
  rows.push(record.status === 'OPEN' ? ['Việc cần làm', STEP_TASKS[currentStep(record)]] : ['Tình trạng', [ABORTION_STATUS_LABELS[record.status], record.access === 'FULL' && record.signedByName ? `${record.signedByName} ký ${formatDateTimeVn(record.signedAt!)}` : ''].filter(Boolean).join(', ')]);
  return rows;
}

const lowerFirst = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);
/** Gộp các điều còn thiếu thành một câu. */
export const blockersText = (blockers: readonly string[]): string => `Chưa đủ để thực hiện: ${blockers.map((b) => lowerFirst(b.replace(/\.$/, ''))).join('; ')}.`;

// ---------------------------------------------------------------- ngày giờ

export interface DateTimeDraft {
  date: string;
  time: string;
}
export const toDateTimeDraft = (iso: string | null): DateTimeDraft => (iso === null ? { date: '', time: '' } : toVnDateAndTime(iso));
export const nowDraft = (): DateTimeDraft => toVnDateAndTime();
export const fromDateTimeDraft = (d: DateTimeDraft): string | null => vnDateAndTimeToIso(d.date, d.time);
export const daysBetween = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) / 86_400_000);
export const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);

/** Giờ bắt buộc và không được sau bây giờ (cho lệch vài phút như máy chủ). */
export function pastTimeError(d: DateTimeDraft, required = true): string | undefined {
  const iso = fromDateTimeDraft(d);
  if (iso === null) return required || d.date !== '' || d.time !== '' ? 'Nhập đủ ngày và giờ.' : undefined;
  return Date.parse(iso) > Date.now() + 5 * 60_000 ? 'Không được sau bây giờ.' : undefined;
}

// ---------------------------------------------------------------- bước 1

export interface AssessmentDraft {
  lmpOn: string;
  ultrasoundOn: string;
  ultrasoundWeeks: string;
  ultrasoundRest: string;
  ultrasoundNote: string;
  datingBasis: AbortionAssessmentInput['datingBasis'];
  method: AbortionCareMethod | '';
  contraindications: AbortionAssessmentInput['contraindications'];
  cautions: AbortionAssessmentInput['cautions'];
  noneOfAbove: boolean;
  transferTo: string;
  transferNote: string;
}

export function toAssessmentDraft(a: AbortionContent['assessment'] | null, suggestion: { lmpOn: string | null; ultrasoundOn: string | null; ultrasoundDays: number | null } | null): AssessmentDraft {
  const dates = a ?? suggestion;
  const days = dates?.ultrasoundDays ?? null;
  return {
    lmpOn: dates?.lmpOn ?? '',
    ultrasoundOn: dates?.ultrasoundOn ?? '',
    ultrasoundWeeks: days === null ? '' : String(Math.floor(days / 7)),
    ultrasoundRest: days === null ? '' : String(days % 7),
    ultrasoundNote: a?.ultrasoundNote ?? '',
    datingBasis: a?.datingBasis ?? (days === null ? 'LMP' : 'ULTRASOUND'),
    method: a?.method ?? '',
    contraindications: a?.contraindications ?? [],
    cautions: a?.cautions ?? [],
    noneOfAbove: a?.noneOfAbove ?? false,
    transferTo: a?.transferTo ?? '',
    transferNote: a?.transferNote ?? '',
  };
}

/** Tuổi thai trên siêu âm: ô ngày để trống tính là 0; `null` = chưa nhập hoặc sai. */
export function ultrasoundDaysOf(d: Pick<AssessmentDraft, 'ultrasoundWeeks' | 'ultrasoundRest'>): number | null {
  const weeks = parseWhole(d.ultrasoundWeeks);
  const rest = d.ultrasoundRest.trim() === '' ? 0 : parseWhole(d.ultrasoundRest);
  return weeks === null || rest === null || Number.isNaN(weeks) || Number.isNaN(rest) || rest > 6 ? null : weeks * 7 + rest;
}

export function assessmentAges(d: AssessmentDraft, today: string): { lmp: number | null; ultrasound: number | null; used: number | null } {
  const source = { lmpOn: d.lmpOn || null, ultrasoundOn: d.ultrasoundOn || null, ultrasoundDays: ultrasoundDaysOf(d) };
  const at = (datingBasis: AssessmentDraft['datingBasis']) => abortionGestationalDays({ ...source, datingBasis }, today);
  return { lmp: at('LMP'), ultrasound: at('ULTRASOUND'), used: at(d.datingBasis) };
}

export type FieldErrors<T> = Partial<Record<keyof T, string>>;

export function validateAssessment(d: AssessmentDraft, today: string): FieldErrors<AssessmentDraft> {
  const e: FieldErrors<AssessmentDraft> = {};
  const scan = ultrasoundDaysOf(d);
  const hasScan = d.ultrasoundOn !== '' || d.ultrasoundWeeks !== '' || d.ultrasoundRest !== '';
  if (d.lmpOn > today) e.lmpOn = 'Không được sau hôm nay.';
  else if (d.datingBasis === 'LMP' && d.lmpOn === '') e.lmpOn = 'Nhập ngày kinh cuối.';
  if (d.ultrasoundOn > today) e.ultrasoundOn = 'Không được sau hôm nay.';
  else if (d.ultrasoundOn === '' && (hasScan || d.datingBasis === 'ULTRASOUND')) e.ultrasoundOn = 'Nhập ngày siêu âm.';
  if ((hasScan || d.datingBasis === 'ULTRASOUND') && (scan === null || scan < 28 || scan > 294)) e.ultrasoundWeeks = 'Nhập tuổi thai từ 4 đến 42 tuần.';
  const { used } = assessmentAges(d, today);
  if (used !== null && used < 0) e.datingBasis = 'Tuổi thai tính ra không hợp lệ.';
  if (d.method === '') e.method = 'Chọn phương pháp.';
  if (d.method === 'MEDICAL') {
    if (d.contraindications.length > 0) e.method = 'Có chống chỉ định của thuốc, chọn phương pháp khác.';
    if (!d.noneOfAbove && d.contraindications.length + d.cautions.length === 0) e.noneOfAbove = 'Đánh dấu mục có, hoặc "không có mục nào ở trên".';
  }
  if (d.method === 'TRANSFER' && d.transferTo.trim() === '') e.transferTo = 'Nhập nơi chuyển đến.';
  return e;
}

export function toAssessmentInput(d: AssessmentDraft): AbortionAssessmentInput {
  return {
    lmpOn: d.lmpOn || null,
    ultrasoundOn: d.ultrasoundOn || null,
    ultrasoundDays: d.ultrasoundOn === '' ? null : ultrasoundDaysOf(d),
    ultrasoundNote: d.ultrasoundNote.trim(),
    datingBasis: d.datingBasis,
    method: d.method as AbortionCareMethod,
    contraindications: d.contraindications,
    cautions: d.cautions,
    noneOfAbove: d.noneOfAbove,
    transferTo: d.method === 'TRANSFER' ? d.transferTo.trim() : '',
    transferNote: d.method === 'TRANSFER' ? d.transferNote.trim() : '',
  };
}

// ---------------------------------------------------------------- bước 3

export interface ConsentDraft {
  patientSigned: boolean;
  patientSignedAt: DateTimeDraft;
  guardian: { fullName: string; relationship: string; idNumber: string; phone: string; present: boolean };
  guardianSigned: boolean;
  guardianSignedAt: DateTimeDraft;
}
export const GUARDIAN_RELATIONS = ['Mẹ', 'Cha', 'Người giám hộ', 'Ông', 'Bà', 'Anh', 'Chị'];

export function toConsentDraft(c: AbortionConsentInput | null): ConsentDraft {
  return {
    patientSigned: c?.patientSigned ?? false,
    patientSignedAt: toDateTimeDraft(c?.patientSignedAt ?? null),
    guardian: c?.guardian ?? { fullName: '', relationship: '', idNumber: '', phone: '', present: false },
    guardianSigned: c?.guardianSigned ?? false,
    guardianSignedAt: toDateTimeDraft(c?.guardianSignedAt ?? null),
  };
}

/** Lưu dở được: chỉ báo lỗi ô sai, thiếu gì để thực hiện thì máy chủ trả ở `blockers`. */
export function validateConsent(d: ConsentDraft, minor: boolean): FieldErrors<Pick<ConsentDraft, 'patientSignedAt' | 'guardianSignedAt'>> {
  return {
    ...(d.patientSigned && pastTimeError(d.patientSignedAt) ? { patientSignedAt: pastTimeError(d.patientSignedAt) } : {}),
    ...(minor && d.guardianSigned && pastTimeError(d.guardianSignedAt) ? { guardianSignedAt: pastTimeError(d.guardianSignedAt) } : {}),
  };
}

export const isGuardianComplete = (g: ConsentDraft['guardian']): boolean => g.present && [g.fullName, g.relationship, g.idNumber, g.phone].every((v) => v.trim() !== '');

export function toConsentInput(d: ConsentDraft, minor: boolean, documentIds: string[]): AbortionConsentInput {
  const { guardian: g } = d;
  return {
    patientSigned: d.patientSigned,
    patientSignedAt: d.patientSigned ? fromDateTimeDraft(d.patientSignedAt) : null,
    guardian: minor ? { ...g, fullName: g.fullName.trim(), idNumber: g.idNumber.replace(/\s/g, ''), phone: g.phone.trim() } : null,
    guardianSigned: minor && d.guardianSigned,
    guardianSignedAt: minor && d.guardianSigned ? fromDateTimeDraft(d.guardianSignedAt) : null,
    documentIds,
  };
}

// ---------------------------------------------------------------- bước 4

export interface ProcedureDraft {
  startedAt: DateTimeDraft;
  endedAt: DateTimeDraft;
  doctorId: string;
  anesthesia: string;
  cannulaSize: string;
  bloodLossMl: string;
  tissueCheck: string;
  complication: AbortionProcedureInput['complication'];
  complicationNote: string;
  discharged: boolean;
  dischargedAt: DateTimeDraft;
  followUpOn: string;
}

export function toProcedureDraft(p: AbortionProcedure | null, followUpOn: string | null, today: string, doctorId: string): ProcedureDraft {
  return {
    startedAt: p ? toDateTimeDraft(p.startedAt) : nowDraft(),
    endedAt: p ? toDateTimeDraft(p.endedAt) : nowDraft(),
    doctorId: p?.doctorId ?? doctorId,
    anesthesia: p?.anesthesia ?? '',
    cannulaSize: p?.cannulaSize ?? '',
    bloodLossMl: p?.bloodLossMl === null || p === null ? '' : String(p.bloodLossMl),
    tissueCheck: p?.tissueCheck ?? '',
    complication: p?.complication ?? 'NONE',
    complicationNote: p?.complicationNote ?? '',
    discharged: (p?.dischargedAt ?? null) !== null,
    dischargedAt: toDateTimeDraft(p?.dischargedAt ?? null),
    followUpOn: followUpOn ?? addDays(today, ABORTION_FOLLOW_UP_DAYS),
  };
}

export function validateProcedure(d: ProcedureDraft): FieldErrors<ProcedureDraft> {
  const e: FieldErrors<ProcedureDraft> = {};
  const [start, end, out] = [d.startedAt, d.endedAt, d.dischargedAt].map((x) => Date.parse(fromDateTimeDraft(x) ?? '')) as [number, number, number];
  const startError = pastTimeError(d.startedAt);
  const endError = pastTimeError(d.endedAt);
  if (startError) e.startedAt = startError;
  if (endError) e.endedAt = endError;
  else if (end < start) e.endedAt = 'Phải sau giờ bắt đầu.';
  if (d.doctorId === '') e.doctorId = 'Chọn bác sĩ thực hiện.';
  const blood = parseWhole(d.bloodLossMl);
  if (blood !== null && (Number.isNaN(blood) || blood > 5000)) e.bloodLossMl = 'Nhập số từ 0 đến 5000.';
  if (d.complication === 'OTHER' && d.complicationNote.trim() === '') e.complicationNote = 'Ghi rõ tai biến.';
  if (d.discharged) {
    const outError = pastTimeError(d.dischargedAt);
    if (outError) e.dischargedAt = outError;
    else if (out - end < ABORTION_OBSERVE_MINUTES * 60_000) e.dischargedAt = `Theo dõi ít nhất ${ABORTION_OBSERVE_MINUTES} phút sau khi xong thủ thuật.`;
  }
  return e;
}

export function toProcedureInput(d: ProcedureDraft): AbortionProcedureInput {
  return {
    startedAt: fromDateTimeDraft(d.startedAt)!,
    endedAt: fromDateTimeDraft(d.endedAt)!,
    doctorId: d.doctorId,
    anesthesia: (d.anesthesia || null) as AbortionProcedureInput['anesthesia'],
    cannulaSize: d.cannulaSize.trim(),
    bloodLossMl: parseWhole(d.bloodLossMl),
    tissueCheck: (d.tissueCheck || null) as AbortionProcedureInput['tissueCheck'],
    complication: d.complication,
    complicationNote: d.complication === 'NONE' ? '' : d.complicationNote.trim(),
    dischargedAt: d.discharged ? fromDateTimeDraft(d.dischargedAt) : null,
    followUpOn: d.followUpOn || null,
  };
}

/** Lần dùng thuốc kế tiếp nên hiện sẵn trong bảng: chưa có gì thì mifepristone, có mifepristone rồi thì misoprostol sau 24 đến 48 giờ. */
export function plannedDose(doses: readonly AbortionDose[], homeCare: boolean): { drug: AbortionDrug; route: AbortionDose['route']; place: AbortionDose['place']; from: string | null; to: string | null } | null {
  const last = doses.at(-1);
  if (!last) return { drug: 'MIFEPRISTONE', route: 'ORAL', place: 'CLINIC', from: null, to: null };
  if (last.drug !== 'MIFEPRISTONE') return null;
  const at = (hours: number) => new Date(Date.parse(last.takenAt) + hours * 3_600_000).toISOString();
  return { drug: 'MISOPROSTOL', route: 'SUBLINGUAL', place: homeCare ? 'HOME' : 'CLINIC', from: at(ABORTION_DOSE_GAP_HOURS.min), to: at(ABORTION_DOSE_GAP_HOURS.max) };
}

/** "Hẹn 31/12 08:50 đến 01/01 08:50". */
export function doseWindowText(from: string, to: string): string {
  const short = (iso: string) => formatDateTimeVn(iso).replace(/\/\d{4} /, ' ');
  return `Hẹn ${short(from)} đến ${short(to)}`;
}

/** Khoảng cách từ lần dùng mifepristone gần nhất trước đó; `null` khi không so được. */
export function doseGap(dose: { drug: AbortionDrug; takenAt: string | null }, others: readonly AbortionDose[]): { text: string; ok: boolean } | null {
  if (dose.drug !== 'MISOPROSTOL' || dose.takenAt === null) return null;
  const at = Date.parse(dose.takenAt);
  const before = others.filter((d) => d.drug === 'MIFEPRISTONE' && Date.parse(d.takenAt) <= at).at(-1);
  if (!before) return null;
  const minutes = Math.round((at - Date.parse(before.takenAt)) / 60_000);
  const { min, max } = ABORTION_DOSE_GAP_HOURS;
  const ok = minutes >= min * 60 && minutes <= max * 60;
  const rest = minutes % 60;
  return { ok, text: `Cách lần dùng mifepristone ${Math.floor(minutes / 60)} giờ${rest === 0 ? '' : ` ${rest} phút`}, ${ok ? 'trong' : 'ngoài'} khoảng ${min} đến ${max} giờ.` };
}

export const isAbortionDrugName = (item: { drugName: string; activeIngredient: string | null }): boolean => /mifepriston|misoprostol/i.test(`${item.activeIngredient ?? ''} ${item.drugName}`);

export const doseText = (d: Pick<AbortionDose, 'drug' | 'dose'>): string => `${d.dose} ${ABORTION_DRUG_INFO[d.drug].unit}`;

export const toMedicationInput = (doses: AbortionDose[], followUpOn: string, emergencyPhone: string): AbortionMedicationInput => ({ doses, followUpOn: followUpOn || null, emergencyPhone: emergencyPhone.trim() });

// ---------------------------------------------------------------- bước 5

export interface ReviewDraft {
  outcome: AbortionReviewOutcome | '';
  expelledOn: string;
  bleeding: string;
  ultrasound: string;
  contraception: string;
  management: string;
  transferTo: string;
  followUpOn: string;
}

export function toReviewDraft(r: AbortionReview | null, contraception: AbortionReviewInput['contraception']): ReviewDraft {
  return {
    outcome: r?.outcome ?? '',
    expelledOn: r?.expelledOn ?? '',
    bleeding: r?.bleeding ?? '',
    ultrasound: r?.ultrasound ?? '',
    contraception: (r ? r.contraception : contraception) ?? '',
    management: r?.management ?? '',
    transferTo: r?.transferTo ?? '',
    followUpOn: '',
  };
}

export function validateReview(d: ReviewDraft, ctx: { today: string; performedOn: string; medical: boolean; amend: boolean }): FieldErrors<ReviewDraft> {
  const e: FieldErrors<ReviewDraft> = {};
  if (d.outcome === '') return { outcome: 'Chọn kết quả.' };
  if (d.expelledOn > ctx.today) e.expelledOn = 'Không được sau hôm nay.';
  else if (d.expelledOn !== '' && d.expelledOn < ctx.performedOn) e.expelledOn = 'Không được trước ngày thực hiện.';
  if (d.outcome === 'COMPLETE') {
    if (d.expelledOn === '' && ctx.medical) e.expelledOn = 'Nhập ngày sẩy thai.';
    return e;
  }
  if (d.management === '') e.management = 'Chọn xử trí.';
  if (d.management === 'TRANSFER' && d.transferTo.trim() === '') e.transferTo = 'Nhập nơi chuyển đến.';
  if (d.management !== '' && d.management !== 'TRANSFER' && !ctx.amend) {
    if (d.followUpOn === '') e.followUpOn = 'Nhập ngày hẹn khám lại.';
    else if (d.followUpOn < ctx.today) e.followUpOn = 'Không được trước hôm nay.';
  }
  return e;
}

export function toReviewInput(d: ReviewDraft): AbortionReviewInput {
  const complete = d.outcome === 'COMPLETE';
  return {
    outcome: d.outcome as AbortionReviewOutcome,
    expelledOn: (complete && d.expelledOn) || null,
    bleeding: (d.bleeding || null) as AbortionReviewInput['bleeding'],
    ultrasound: d.ultrasound.trim(),
    contraception: (d.contraception || null) as AbortionReviewInput['contraception'],
    management: (complete ? null : d.management || null) as AbortionReviewInput['management'],
    transferTo: !complete && d.management === 'TRANSFER' ? d.transferTo.trim() : '',
    followUpOn: complete || d.management === 'TRANSFER' ? null : d.followUpOn || null,
  };
}

/** Câu "2026, phá thai bằng thuốc, 7 tuần" sẽ ghi vào tiền sử. */
export function historyLine(record: Pick<AbortionFullView, 'performedOn' | 'content'>): string {
  const on = record.performedOn!;
  const surgical = record.content.procedure !== null || record.content.pastProcedures.length > 0;
  const days = abortionGestationalDays(record.content.assessment, on);
  return [on.slice(0, 4), `phá thai ${surgical ? 'bằng thủ thuật' : 'bằng thuốc'}`, days === null ? '' : `${Math.floor(days / 7)} tuần`].filter(Boolean).join(', ');
}
