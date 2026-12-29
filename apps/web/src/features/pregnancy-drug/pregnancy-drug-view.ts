import type { PregnancyDrugRuleItem, PregnancyStatusValue, PrescriptionPregnancyCheck, PrescriptionWarning, SavePregnancyStatusRequest } from '@nexamed/shared';
import { datingDueDate, formatDay, formatGestationalAge, gestationalDaysOn, OVERDUE_DAYS } from '../care-episode/pregnancy-view';
import { splitDateTimeVn, toVnDateAndTime } from '../../shared/format/time';

/** Mô hình thuần của phần thuốc cho thai phụ và người cho con bú (docs/DECISIONS.md #364): nhãn, câu chữ và phép tính của hộp "Đang mang thai". */
export type RuleLevel = PregnancyDrugRuleItem['trimester1'];
export const LEVEL_LABEL: Record<NonNullable<RuleLevel>, string> = { CONTRAINDICATED: 'Chống chỉ định', CAUTION: 'Thận trọng' };

export const RULE_STAGES = [
  { key: 'trimester1', label: '3 tháng đầu', range: '3 tháng đầu (đến 13 tuần 6 ngày)' },
  { key: 'trimester2', label: '3 tháng giữa', range: '3 tháng giữa (14 đến 27 tuần 6 ngày)' },
  { key: 'trimester3', label: '3 tháng cuối', range: '3 tháng cuối (từ 28 tuần)' },
  { key: 'breastfeeding', label: 'Cho con bú', range: 'Cho con bú' },
] as const satisfies readonly { key: keyof PregnancyDrugRuleItem; label: string; range: string }[];
export type RuleStageKey = (typeof RULE_STAGES)[number]['key'];

export const isPendingRule = (rule: Pick<PregnancyDrugRuleItem, 'tier' | 'approval'>): boolean => rule.tier === 'DEFAULT' && rule.approval === null;

// ---- Cảnh báo trong đơn

const CONTRAINDICATED_TITLE: Record<NonNullable<PrescriptionWarning['pregnancy']>['stage'], string> = {
  TRIMESTER_1: 'Không dùng cho thai 3 tháng đầu',
  TRIMESTER_2: 'Không dùng cho thai 3 tháng giữa',
  TRIMESTER_3: 'Không dùng cho thai 3 tháng cuối',
  PREGNANT_UNKNOWN: 'Không dùng khi mang thai',
  BREASTFEEDING: 'Không dùng khi cho con bú',
};

type PregnancyWarning = Pick<PrescriptionWarning, 'severity' | 'pregnancy' | 'drugNames'>;

export function pregnancyWarningTitle(w: PregnancyWarning): string {
  const stage = w.pregnancy?.stage ?? 'PREGNANT_UNKNOWN';
  if (w.severity === 'CONTRAINDICATED') return CONTRAINDICATED_TITLE[stage];
  return stage === 'BREASTFEEDING' ? 'Thận trọng khi cho con bú' : 'Thận trọng khi mang thai';
}

const sentence = (text: string): string => `${text.trim().replace(/[.;,\s]+$/, '')}.`;

/** "Lý do. Thay bằng: X. Nguồn: Y." */
export function pregnancyWarningDetail(w: PregnancyWarning): string {
  const p = w.pregnancy;
  if (!p) return '';
  return [p.reason && sentence(p.reason), p.alternative && sentence(`Thay bằng: ${p.alternative}`), sentence(`Nguồn: ${p.source}`)].filter(Boolean).join(' ');
}

/** Thuốc đang dùng ghi kèm lấy từ đâu, để bác sĩ biết thuốc đó không nằm trong đơn đang kê. */
export const pregnancyWarningDrug = (w: PregnancyWarning): string => `${w.drugNames.join(', ')}${w.pregnancy?.note ? ` (${w.pregnancy.note})` : ''}`;

/** Câu cạnh nút ký khi phòng khám bật chặn; rỗng là không chặn. */
export function pregnancySignBlock(check: PrescriptionPregnancyCheck | null, warnings: readonly PrescriptionWarning[]): string {
  if (!check?.blockEnabled || !warnings.some((w) => w.kind === 'pregnancy' && w.severity === 'CONTRAINDICATED' && w.acknowledged === null)) return '';
  return `Có thuốc không dùng cho ${check.subject?.status === 'BREASTFEEDING' ? 'người cho con bú' : 'thai phụ'}. Đổi thuốc hoặc bỏ qua kèm lý do.`;
}

// ---- Tình trạng người bệnh

type Subject = NonNullable<PrescriptionPregnancyCheck['subject']>;

function trimesterText(days: number): string {
  return days < 98 ? '3 tháng đầu' : days < 196 ? '3 tháng giữa' : '3 tháng cuối';
}

export function subjectTitle(s: Pick<Subject, 'status' | 'gestationalDays'>): string {
  if (s.status === 'BREASTFEEDING') return 'Đang cho con bú';
  if (s.status === 'NONE') return 'Không mang thai, không cho con bú';
  return s.gestationalDays === null ? 'Đang mang thai, chưa rõ tuổi thai' : `Đang mang thai, ${formatGestationalAge(s.gestationalDays)} (${trimesterText(s.gestationalDays)})`;
}

/** "Theo hồ sơ thai kỳ, dự sinh 06/02/2027" hoặc "BS. A ghi lúc 09:12" (khác ngày thì kèm ngày). */
export function subjectDetail(s: Subject, today: string): string {
  if (s.source === 'EPISODE') return `Theo hồ sơ thai kỳ${s.dueDate ? `, dự sinh ${formatDay(s.dueDate)}` : ''}`;
  if (!s.answeredAt) return s.answeredByName ?? '';
  const { date, time } = toVnDateAndTime(s.answeredAt);
  return `${s.answeredByName ?? 'Bác sĩ'} ghi lúc ${time}${date === today ? '' : ` ngày ${splitDateTimeVn(s.answeredAt).date}`}`;
}

export interface AnswerOption {
  status: PregnancyStatusValue;
  label: string;
  /** Giữ nguyên thông tin lần khám trước, không mở hộp nhập tuổi thai. */
  keep?: boolean;
}
export interface PregnancyQuestion {
  title: string;
  detail: string;
  options: AnswerOption[];
}

const OPTIONS: AnswerOption[] = [
  { status: 'NONE', label: 'Không' },
  { status: 'PREGNANT', label: 'Đang mang thai' },
  { status: 'BREASTFEEDING', label: 'Đang cho con bú' },
];

/** Câu hỏi và các nút trả lời; có câu trả lời ở lần khám trước thì nhắc lại, nút giữ nguyên đứng đầu. */
export function questionOf(previous: NonNullable<PrescriptionPregnancyCheck['question']>['previous']): PregnancyQuestion {
  if (!previous) return { title: 'Người bệnh đang mang thai hoặc cho con bú?', detail: 'Có thuốc trong đơn cần kiểm theo thông tin này.', options: OPTIONS };
  const text = previous.status === 'PREGNANT' ? 'mang thai' : 'cho con bú';
  return {
    title: `Đang ${text}?`,
    detail: `Lần khám ${formatDay(previous.encounterDate)}: đang ${text}.`,
    options: [{ status: previous.status, label: `Vẫn ${text}`, keep: true }, ...OPTIONS.filter((o) => o.status !== previous.status)],
  };
}

// ---- Hộp "Đang mang thai"

export type DatingMode = 'LMP' | 'AGE' | 'UNKNOWN';
export const DATING_MODES: { value: DatingMode; label: string }[] = [
  { value: 'LMP', label: 'Kinh cuối' },
  { value: 'AGE', label: 'Tuổi thai' },
  { value: 'UNKNOWN', label: 'Chưa rõ' },
];
export interface PregnantFormValues {
  mode: DatingMode;
  lmp: string;
  weeks: string;
  days: string;
}
export interface PregnantFormState {
  /** `null` khi còn ô sai. */
  body: SavePregnancyStatusRequest | null;
  days: number | null;
  dueDate: string | null;
  error: string | null;
}

const invalid = (error: string): PregnantFormState => ({ body: null, days: null, dueDate: null, error });
const FULL_TERM_DAYS = 280;
const addDays = (date: string, days: number): string => new Date(Date.parse(`${date}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);

export function pregnantFormState(v: PregnantFormValues, today: string): PregnantFormState {
  if (v.mode === 'UNKNOWN') return { body: { status: 'PREGNANT' }, days: null, dueDate: null, error: null };
  if (v.mode === 'LMP') {
    const dueDate = datingDueDate({ method: 'LMP', referenceOn: v.lmp || null, referenceDays: null, embryoDay: null });
    if (dueDate === null) return invalid('Nhập ngày đầu kinh cuối.');
    const days = gestationalDaysOn(dueDate, today);
    if (days < 0) return invalid('Ngày đầu kinh cuối không được sau hôm nay.');
    if (days >= OVERDUE_DAYS) return invalid('Ngày này cho tuổi thai từ 42 tuần, kiểm tra lại.');
    return { body: { status: 'PREGNANT', lmp: v.lmp }, days, dueDate, error: null };
  }
  const weeks = /^\d{1,2}$/.test(v.weeks.trim()) ? Number(v.weeks) : NaN;
  const rest = v.days.trim() === '' ? 0 : /^[0-6]$/.test(v.days.trim()) ? Number(v.days) : NaN;
  if (Number.isNaN(weeks) || weeks > 41) return invalid('Nhập số tuần từ 0 đến 41.');
  if (Number.isNaN(rest)) return invalid('Số ngày lẻ từ 0 đến 6.');
  const days = weeks * 7 + rest;
  return { body: { status: 'PREGNANT', gestationalDays: days }, days, dueDate: addDays(today, FULL_TERM_DAYS - days), error: null };
}
