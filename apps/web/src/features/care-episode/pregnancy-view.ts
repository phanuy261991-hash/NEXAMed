import type { CareEpisode, CareEpisodeDating, CloseCareEpisodeRequest, DatingInput, DatingMethod, EpisodeOutcome, Pregnancy, PregnancyPrint, PregnancyRiskFactor, PregnancyRiskLevel, PregnancyTag } from '@nexamed/shared';
import { OBGYN_HISTORY_LIMITS, PREGNANCY_OUTCOME_LABELS, isBirthOutcome, parseWhole } from '../obgyn-history/obgyn-history-view';

/**
 * Mô hình thuần của hồ sơ thai kỳ (gói Sản phụ khoa S2, docs/DECISIONS.md #361). Web chỉ import KIỂU từ `@nexamed/shared` nên nhãn, mốc và phép tính ngày dự sinh khai lại ở
 * đây; `obgyn-drift.spec.ts` ở API giữ hai bản khớp.
 */
export const DATING_METHOD_LABELS: Record<DatingMethod, string> = {
  LMP: 'Ngày kinh cuối',
  ULTRASOUND: 'Siêu âm',
  IUI: 'Bơm tinh trùng (IUI)',
  EMBRYO_TRANSFER: 'Chuyển phôi',
  UNKNOWN: 'Chưa xác định',
};
/** Tên ngắn trong câu và bảng: "Theo siêu âm", "Kinh cuối 25/08/2026". */
const DATING_SOURCE: Record<DatingMethod, string> = { LMP: 'kinh cuối', ULTRASOUND: 'siêu âm', IUI: 'ngày bơm tinh trùng', EMBRYO_TRANSFER: 'ngày chuyển phôi', UNKNOWN: 'chưa xác định' };
export const DATING_DATE_LABELS: Record<Exclude<DatingMethod, 'UNKNOWN'>, string> = { LMP: 'Ngày kinh cuối', ULTRASOUND: 'Ngày siêu âm', IUI: 'Ngày bơm', EMBRYO_TRANSFER: 'Ngày chuyển phôi' };

export const CHORIONICITY_LABELS: Record<NonNullable<CareEpisode['chorionicity']>, string> = {
  DCDA: 'Hai bánh nhau, hai buồng ối',
  MCDA: 'Một bánh nhau, hai buồng ối',
  MCMA: 'Một bánh nhau, một buồng ối',
  OTHER: 'Khác',
};
export const PREGNANCY_RISK_LEVEL_LABELS: Record<PregnancyRiskLevel, string> = { NORMAL: 'Bình thường', HIGH: 'Nguy cơ cao' };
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
export const PREGNANCY_RISK_FACTORS = Object.keys(PREGNANCY_RISK_FACTOR_LABELS) as PregnancyRiskFactor[];
export const EPISODE_OUTCOME_LABELS: Record<EpisodeOutcome, string> = { ...PREGNANCY_OUTCOME_LABELS, TRANSFERRED: 'Chuyển tuyến', LOST: 'Mất theo dõi' };

export const PREGNANCY_EPISODE_LIMITS = {
  fetusCount: { min: 1, max: 5 },
  fetusName: 30,
  ultrasoundDays: { min: 28, max: 294 },
  openingDays: { min: 0, max: 308 },
  infantWeightGram: OBGYN_HISTORY_LIMITS.infantWeightGram,
  text: 500,
  shortText: 200,
} as const;
const L = PREGNANCY_EPISODE_LIMITS;
/** Từ 42 tuần hồ sơ còn mở thì ngừng hiện tuổi thai, nhắc cập nhật kết quả. */
export const OVERDUE_DAYS = 294;
export const TERM_DAYS = 259;
const FULL_TERM_DAYS = 280;
export const OVERDUE_NOTICE = 'Quá ngày dự sinh, cần cập nhật kết quả';

export const isEpisodeBirth = (outcome: EpisodeOutcome): boolean => outcome === 'TERM' || outcome === 'PRETERM';
/** Chuyển tuyến, mất theo dõi: chưa biết kết quả nên không ghi vào tiền sử. */
export const isKnownOutcome = (outcome: EpisodeOutcome): boolean => outcome !== 'TRANSFERRED' && outcome !== 'LOST';

const DAY_MS = 86_400_000;
const toDays = (date: string): number => Date.parse(`${date}T00:00:00.000Z`) / DAY_MS;
const fromDays = (days: number): string => new Date(days * DAY_MS).toISOString().slice(0, 10);
export const formatDay = (date: string): string => date.split('-').reverse().join('/');
const upperFirst = (s: string): string => s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);
const lowerFirst = (s: string): string => s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1);

type Dating = Pick<CareEpisodeDating, 'method' | 'referenceOn' | 'referenceDays' | 'embryoDay'>;

export function datingDueDate(d: Dating): string | null {
  if (d.method === 'UNKNOWN' || !d.referenceOn) return null;
  const from = toDays(d.referenceOn);
  if (Number.isNaN(from)) return null;
  if (d.method === 'LMP') return fromDays(from + FULL_TERM_DAYS);
  if (d.method === 'IUI') return fromDays(from + 266);
  if (d.method === 'ULTRASOUND') return d.referenceDays === null ? null : fromDays(from + FULL_TERM_DAYS - d.referenceDays);
  return d.embryoDay === null ? null : fromDays(from + 266 - d.embryoDay);
}

export const gestationalDaysOn = (dueDate: string, on: string): number => FULL_TERM_DAYS - (toDays(dueDate) - toDays(on));

export function formatGestationalAge(days: number): string {
  const rest = days % 7;
  return `${Math.floor(days / 7)} tuần${rest === 0 ? '' : ` ${rest} ngày`}`;
}

export function ultrasoundToleranceDays(lmpDaysAtScan: number): number {
  if (lmpDaysAtScan < 9 * 7) return 5;
  if (lmpDaysAtScan < 16 * 7) return 7;
  if (lmpDaysAtScan < 22 * 7) return 10;
  if (lmpDaysAtScan < 28 * 7) return 14;
  return 21;
}

export function compareUltrasound(current: { method: DatingMethod; dueDate: string }, scan: { referenceOn: string; dueDate: string }): { differenceDays: number; toleranceDays: number | null; suggestChange: boolean } {
  const differenceDays = Math.abs(toDays(current.dueDate) - toDays(scan.dueDate));
  if (current.method !== 'LMP') return { differenceDays, toleranceDays: null, suggestChange: false };
  const toleranceDays = ultrasoundToleranceDays(gestationalDaysOn(current.dueDate, scan.referenceOn));
  return { differenceDays, toleranceDays, suggestChange: differenceDays > toleranceDays };
}

export const defaultFetusNames = (count: number): string[] => (count < 2 ? [] : Array.from({ length: count }, (_, i) => `Thai ${String.fromCharCode(65 + i)}`));

const formatGram = (g: number): string => `${String(g).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} g`;

/** Lần mang thai sẽ ghi vào Tiền sử sản phụ khoa: xem trước ở hộp Kết thúc, máy chủ tính lại bằng đúng phép này. */
export function toPregnancyRecord(close: Omit<CloseCareEpisodeRequest, 'version'>, gestationalDays: number | null, fetusNames: readonly string[]): Omit<Pregnancy, 'id' | 'deliveryMethodName' | 'careEpisodeId'> | null {
  if (close.outcome === 'TRANSFERRED' || close.outcome === 'LOST') return null;
  const outcome = close.outcome;
  const weeks = gestationalDays === null ? null : Math.floor(gestationalDays / 7);
  const range = OBGYN_HISTORY_LIMITS.gestationalWeeks;
  const birth = isBirthOutcome(outcome);
  const infants = birth ? (close.infants ?? []) : [];
  const names = fetusNames.length === infants.length ? fetusNames : defaultFetusNames(infants.length);
  const weights = infants.length > 1 ? infants.flatMap((b, i) => (b.weightGram === null ? [] : [`${names[i]} ${formatGram(b.weightGram)}`])).join(', ') : '';
  return {
    year: Number(close.closedOn.slice(0, 4)),
    outcome,
    gestationalWeeks: weeks !== null && weeks >= range.min && weeks <= range.max ? weeks : null,
    deliveryMethod: birth ? (close.deliveryMethod ?? null) : null,
    abortionMethod: outcome === 'ABORTION' ? (close.abortionMethod ?? null) : null,
    infantCount: birth ? infants.length : null,
    infantWeightGram: infants.length === 1 ? infants[0]!.weightGram : null,
    livingCount: birth ? infants.filter((b) => b.living).length : null,
    note: [weights, close.closeNote ?? ''].filter(Boolean).join('. ').slice(0, OBGYN_HISTORY_LIMITS.text) || null,
    restricted: outcome === 'ABORTION',
  };
}

// ---- Chữ hiển thị

/** "Thai 16 tuần 5 ngày, 2 thai"; chưa rõ tuổi thai thì "Đang mang thai". */
export function pregnancyTagText(tag: PregnancyTag): string {
  if (tag.overdue) return OVERDUE_NOTICE;
  return [tag.gestationalDays === null ? 'Đang mang thai' : `Thai ${formatGestationalAge(tag.gestationalDays)}`, tag.fetusCount > 1 ? `${tag.fetusCount} thai` : ''].filter(Boolean).join(', ');
}

/** Dòng trên phiếu chỉ định và đơn thuốc; người in không xem được hồ sơ thai kỳ thì không có ngày dự sinh. */
export const pregnancyPrintText = (p: PregnancyPrint): string => `${formatGestationalAge(p.gestationalDays)}${p.dueDate ? ` (dự sinh ${formatDay(p.dueDate)})` : ''}`;

/** "Theo siêu âm 16/11/2026". */
export const datingSourceText = (method: DatingMethod, referenceOn: string | null): string => (method === 'UNKNOWN' ? '' : `Theo ${DATING_SOURCE[method]}${referenceOn ? ` ${formatDay(referenceOn)}` : ''}`);

/** Cột "Cách tính" của bảng Các lần đổi: "Siêu âm 16/11/2026, thai 10 tuần 5 ngày". */
export function datingHistoryText(d: Dating): string {
  if (d.method === 'UNKNOWN') return DATING_METHOD_LABELS.UNKNOWN;
  const extra = d.referenceDays !== null ? `, thai ${formatGestationalAge(d.referenceDays)}` : d.embryoDay !== null ? `, phôi ngày ${d.embryoDay}` : '';
  return `${upperFirst(DATING_SOURCE[d.method])}${d.referenceOn ? ` ${formatDay(d.referenceOn)}` : ''}${extra}`;
}

/** "Mổ lấy thai cũ, tuổi từ 35". */
export function riskReasonText(e: Pick<CareEpisode, 'riskFactors' | 'riskOther'>): string {
  const text = [...e.riskFactors.map((f) => PREGNANCY_RISK_FACTOR_LABELS[f]), e.riskOther ?? ''].filter(Boolean).map((s, i) => (i === 0 ? s : lowerFirst(s)));
  return text.join(', ');
}

/** Tuổi thai ở một ngày; `null` khi chưa có ngày dự sinh hoặc ngày đó trước kỳ kinh cuối. */
export function episodeGestation(dueDate: string | null, on: string): { days: number; overdue: boolean } | null {
  if (dueDate === null || on === '') return null;
  const days = gestationalDaysOn(dueDate, on);
  return Number.isNaN(days) || days < 0 ? null : { days, overdue: days >= OVERDUE_DAYS };
}

/** "Sinh đủ tháng, 39 tuần". Hồ sơ đóng từ trước khi có phần kết quả thì `null`. */
export function episodeOutcomeText(e: Pick<CareEpisode, 'outcome' | 'dueDate' | 'closedOn'>): string | null {
  if (e.outcome === null) return null;
  const at = e.closedOn ? episodeGestation(e.dueDate, e.closedOn) : null;
  return `${EPISODE_OUTCOME_LABELS[e.outcome]}${at && isKnownOutcome(e.outcome) ? `, ${Math.floor(at.days / 7)} tuần` : ''}`;
}

/** Nhắc khi loại sinh không khớp tuổi thai; chỉ nhắc, bác sĩ quyết. */
export function birthTermHint(outcome: EpisodeOutcome, days: number | null): string | null {
  if (days === null || !isEpisodeBirth(outcome)) return null;
  const expected = days >= TERM_DAYS ? 'TERM' : 'PRETERM';
  return expected === outcome ? null : `Thai ${formatGestationalAge(days)}, thường ghi là ${lowerFirst(EPISODE_OUTCOME_LABELS[expected])}.`;
}

// ---- Ô nhập cách tính ngày dự sinh

export interface DatingFormValues {
  method: DatingMethod;
  referenceOn: string;
  weeks: string;
  days: string;
  embryoDay: string;
}
export const emptyDating = (method: DatingMethod, referenceOn = ''): DatingFormValues => ({ method, referenceOn, weeks: '', days: '', embryoDay: '5' });
export const isDatingBlank = (v: DatingFormValues): boolean => v.method === 'UNKNOWN' || (v.referenceOn === '' && v.weeks.trim() === '' && v.days.trim() === '');

export interface DatingFormState {
  /** `null` khi còn thiếu hoặc sai. */
  input: DatingInput | null;
  dueDate: string | null;
  errors: { referenceOn?: string; weeks?: string };
}

/** `openedOn`: tuổi thai ở ngày mở hồ sơ phải từ 0 đến 44 tuần, chặn gõ nhầm năm. */
export function readDating(v: DatingFormValues, { today, openedOn }: { today: string; openedOn: string }): DatingFormState {
  if (v.method === 'UNKNOWN') return { input: { method: 'UNKNOWN', referenceOn: null, referenceDays: null, embryoDay: null }, dueDate: null, errors: {} };
  const errors: DatingFormState['errors'] = {};
  if (v.referenceOn === '') errors.referenceOn = 'Nhập ngày.';
  else if (v.referenceOn > today) errors.referenceOn = 'Không được sau hôm nay.';
  let referenceDays: number | null = null;
  if (v.method === 'ULTRASOUND') {
    const [weeks, days] = [parseWhole(v.weeks), parseWhole(v.days) ?? 0];
    if (weeks === null) errors.weeks = 'Nhập tuổi thai.';
    else if (Number.isNaN(weeks) || Number.isNaN(days) || days > 6 || weeks * 7 + days < L.ultrasoundDays.min || weeks * 7 + days > L.ultrasoundDays.max) errors.weeks = 'Từ 4 đến 42 tuần, 0 đến 6 ngày.';
    else referenceDays = weeks * 7 + days;
  }
  if (errors.referenceOn || errors.weeks) return { input: null, dueDate: null, errors };
  const input: DatingInput = { method: v.method, referenceOn: v.referenceOn, referenceDays, embryoDay: v.method === 'EMBRYO_TRANSFER' ? (v.embryoDay === '3' ? 3 : 5) : null };
  const dueDate = datingDueDate(input);
  if (dueDate !== null && openedOn !== '') {
    const at = gestationalDaysOn(dueDate, openedOn);
    if (at < L.openingDays.min || at > L.openingDays.max) return { input: null, dueDate: null, errors: { referenceOn: `Tuổi thai ở ngày mở hồ sơ (${formatDay(openedOn)}) phải từ 0 đến 44 tuần.` } };
  }
  return { input, dueDate, errors };
}

/** Câu so sánh siêu âm với ngày đang dùng. */
export function ultrasoundCompareText(current: { method: DatingMethod; dueDate: string }, scan: { referenceOn: string; dueDate: string }): { text: string; suggestChange: boolean } {
  const c = compareUltrasound(current, scan);
  if (c.differenceDays === 0) return { text: 'Hai cách tính ra cùng ngày dự sinh.', suggestChange: false };
  if (c.toleranceDays === null) return { text: `Lệch ${c.differenceDays} ngày. Ngày đang dùng đã tính theo ${DATING_SOURCE[current.method]} nên không cần đổi.`, suggestChange: false };
  return c.suggestChange
    ? { text: `Lệch ${c.differenceDays} ngày, quá mức ${c.toleranceDays} ngày ở tuần thai này. Nên đổi sang ngày theo siêu âm.`, suggestChange: true }
    : { text: `Lệch ${c.differenceDays} ngày, trong mức cho phép ${c.toleranceDays} ngày. Giữ ngày đang dùng.`, suggestChange: false };
}

// ---- Ô nhập từng bé ở hộp Kết thúc

export interface InfantFormValues {
  weight: string;
  /** '1' còn sống, '0' đã mất, '' chưa chọn. */
  living: string;
}
export const resizeInfants = (rows: readonly InfantFormValues[], count: number): InfantFormValues[] => Array.from({ length: count }, (_, i) => rows[i] ?? { weight: '', living: '' });

export function validateInfants(rows: readonly InfantFormValues[]): { weight?: string; living?: string }[] {
  const { min, max } = L.infantWeightGram;
  return rows.map((r) => {
    const w = parseWhole(r.weight);
    return {
      ...(w !== null && (Number.isNaN(w) || w < min || w > max) ? { weight: `Từ ${min} đến ${formatGram(max)}.` } : {}),
      ...(r.living === '' ? { living: 'Chọn tình trạng.' } : {}),
    };
  });
}
