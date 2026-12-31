import type { ContraceptiveTypeView, ContraceptiveUse, GynFollowUpItem, GynFollowUpTab, GynProcedureSummary, GynTopic, InjectionTiming, ScreeningEntry, ScreeningKind, ScreeningPoint } from '@nexamed/shared';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { contactCell } from '../antenatal/follow-up-view';
import { formatDay } from '../care-episode/pregnancy-view';
import { CONTRACEPTIVE_GROUP_LABELS, OTHER_CONTRACEPTIVE_LABELS } from './contraception-model';
import { SCREENING_ACTION_LABELS, SCREENING_METHOD_LABELS, isScreeningAbnormal, screeningActionText, screeningResultText, suggestScreeningStep } from './screening-model';

/** Chữ hiển thị của phần phụ khoa ngoài thai kỳ (gói Sản phụ khoa S7, docs/DECISIONS.md #368), tách khỏi React để kiểm được. */
const DAY_MS = 86_400_000;
export const daysUntil = (today: string, on: string): number => Math.round((Date.parse(on) - Date.parse(today)) / DAY_MS);
export const GYN_SOON_DAYS = 30;
export const lowerFirst = (s: string): string => (/^\p{Lu}[\p{Lu}\d]/u.test(s) ? s : s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1));
export const upperFirst = (s: string): string => s.charAt(0).toLocaleUpperCase('vi-VN') + s.slice(1);

// ---------------------------------------------------------------- tầm soát

/** "HPV, 30/12/2026: dương tính týp 16". */
export const screeningLine = (e: ScreeningEntry): string => `${SCREENING_METHOD_LABELS[e.method]}, ${formatDay(e.performedOn)}: ${lowerFirst(screeningResultText(e))}`;

/** Việc tiếp theo đã xác nhận, kèm ngày hẹn. */
export function nextStepText(e: ScreeningEntry): string {
  if (!e.next) return '';
  const action = screeningActionText(e.next.action, e);
  return e.next.dueOn ? `${action} ${formatDay(e.next.dueOn)}` : action;
}
/** Dòng dưới của một lần ở màn khám. */
export function screeningSubLine(e: ScreeningEntry): string {
  if (e.next) return e.next.action === 'STOP' ? SCREENING_ACTION_LABELS.STOP : e.next.dueOn && screeningActionText(e.next.action, e) === 'Tầm soát lại' ? `Hẹn lại ${formatDay(e.next.dueOn)}` : `Việc tiếp theo: ${lowerFirst(nextStepText(e))}`;
  if (e.awaitingHistology) return 'Chờ kết quả giải phẫu bệnh';
  if (e.suggestion?.action) return `Việc tiếp theo: ${lowerFirst(SCREENING_ACTION_LABELS[e.suggestion.action])}`;
  return e.suggestion ? e.suggestion.text : '';
}
/** Lần mới nhất chưa ai xác nhận việc tiếp theo. */
export const needsConfirmation = (e: ScreeningEntry | undefined): e is ScreeningEntry => e !== undefined && e.next === null && e.suggestion !== null && !e.awaitingHistology;
export const isAbnormalEntry = (e: ScreeningEntry): boolean => isScreeningAbnormal(e);
/** Tên hiện ở cột Phương pháp: tên dịch vụ của phòng khám, làm nơi khác thì tên phương pháp. */
export const screeningName = (e: ScreeningEntry): string => e.serviceName ?? SCREENING_METHOD_LABELS[e.method];

export interface ScreeningDraft {
  outcome: string;
  hpvTypes: ScreeningEntry['hpvTypes'];
}
export const EMPTY_SCREENING: ScreeningDraft = { outcome: '', hpvTypes: [] };
/** `null` = chưa chọn kết quả. */
export const toScreeningResult = (method: ScreeningKind, d: ScreeningDraft) => (d.outcome === '' ? null : { method, outcome: d.outcome, hpvTypes: method === 'HPV' && d.outcome === 'POSITIVE' ? d.hpvTypes : [] });

/** Gợi ý hiện ở màn nhập kết quả, đọc cùng các lần trước của người bệnh. */
export function suggestionAfterApproval(method: ScreeningKind, d: ScreeningDraft, performedOn: string, ageYears: number, itemId: string, entries: readonly ScreeningEntry[]): string | null {
  const result = toScreeningResult(method, d);
  if (!result) return null;
  const earlier: Omit<ScreeningPoint, 'id'>[] = entries.filter((e) => e.orderItemId !== itemId);
  return suggestScreeningStep({ ...result, performedOn, awaitingHistology: false }, earlier, ageYears).text;
}

// ---------------------------------------------------------------- tránh thai

const startVerb = (u: Pick<ContraceptiveUse, 'group'>): string => (u.group === 'INJECTION' ? 'tiêm' : u.group === null ? 'dùng từ' : u.group === 'IMPLANT' ? 'cấy' : 'đặt');
export const contraceptiveLine = (u: ContraceptiveUse): string => `${u.typeName}, ${startVerb(u)} ${formatDay(u.startedOn)}`;
export const startLabel = (u: Pick<ContraceptiveUse, 'group'>): string => (u.group === 'INJECTION' ? 'Ngày tiêm' : u.group === null ? 'Từ ngày' : u.group === 'IMPLANT' ? 'Ngày cấy' : 'Ngày đặt');
export const dueLabel = (u: Pick<ContraceptiveUse, 'group'>): string => (u.group === 'INJECTION' ? 'Mũi tiếp theo' : 'Hạn thay');

/** Còn lâu thì nói tròn tháng, năm: "10 năm", "4 tháng", dưới 2 tháng thì theo ngày. */
export const spanText = (days: number): string => (days >= 730 ? `${Math.round(days / 365.25)} năm` : days >= 60 ? `${Math.round(days / 30.44)} tháng` : `${days} ngày`);

export function contraceptiveDueLine(u: ContraceptiveUse, today: string): string {
  if (u.expiresOn === null) return '';
  const left = daysUntil(today, u.expiresOn);
  const late = u.group === 'INJECTION' && left < -(u.lateDays ?? 0) ? 'trễ quá mức' : left < 0 ? 'quá' : 'còn';
  return `${dueLabel(u)} ${formatDay(u.expiresOn)}, ${left === 0 ? 'hôm nay' : `${late} ${late === 'còn' ? spanText(left) : `${-left} ngày`}`}`;
}
export function contraceptiveBadge(u: ContraceptiveUse, today: string): { tone: StatusBadgeTone; label: string } {
  const left = u.expiresOn === null ? null : daysUntil(today, u.expiresOn);
  if (left !== null && left < 0) return { tone: 'danger', label: 'Quá hạn' };
  if (left !== null && left <= GYN_SOON_DAYS) return { tone: 'warning', label: 'Sắp tới hạn' };
  return { tone: 'success', label: 'Đang dùng' };
}

export function injectionStrip(t: InjectionTiming, previousOn: string | null, dueOn: string | null, typeName: string, lateDays: number | null): { tone: 'success' | 'danger' | 'warning'; text: string } | null {
  if (t.status === 'FIRST' || dueOn === null) return null;
  const head = previousOn ? `Mũi trước ${formatDay(previousOn)}, hẹn ${formatDay(dueOn)}.` : `Mũi hẹn ${formatDay(dueOn)}.`;
  if (t.status === 'ON_TIME') return { tone: 'success', text: `${head} Tiêm đúng hẹn.` };
  if (t.status === 'EARLY') return { tone: 'success', text: `${head} Tiêm sớm ${t.days} ngày, trong mức cho phép.` };
  if (t.status === 'LATE') return { tone: 'success', text: `${head} Tiêm trễ ${t.days} ngày, trong mức cho phép.` };
  if (t.status === 'TOO_EARLY') return { tone: 'warning', text: `${head} Tiêm sớm ${t.days} ngày, quá 14 ngày cho phép.` };
  return { tone: 'danger', text: `Mũi hẹn ${formatDay(dueOn)}, trễ ${t.days} ngày. ${typeName} chỉ được trễ ${lateDays ?? 0} ngày.` };
}

/** Loại chọn được: đang dùng, đúng nhóm; loại đã lưu mà nay ngừng vẫn giữ lại. */
export const typeOptions = (types: readonly ContraceptiveTypeView[], groups: readonly ContraceptiveTypeView['group'][], current = '') =>
  types.filter((t) => groups.includes(t.group) && (t.isActive || t.code === current)).map((t) => ({ value: t.code, label: t.name }));
export const externalTypeOptions = (types: readonly ContraceptiveTypeView[]) => [...typeOptions(types, ['IUD', 'IMPLANT', 'INJECTION']), ...Object.entries(OTHER_CONTRACEPTIVE_LABELS).flatMap(([value, label]) => (value === 'PILL' ? [] : [{ value, label }]))];

/** 28 → "4 tuần", 10 → "10 ngày". */
export const lateText = (days: number | null): string => (days === null ? '' : days > 0 && days % 7 === 0 ? `${days / 7} tuần` : `${days} ngày`);

// ---------------------------------------------------------------- thủ thuật

export const PROCEDURE_STATUS_VIEW: Record<GynProcedureSummary['status'], { tone: StatusBadgeTone; label: string; note: string }> = {
  UNPAID: { tone: 'warning', label: 'Chờ thu tiền', note: 'Chưa thu tiền' },
  WAITING: { tone: 'dark', label: 'Chờ làm', note: 'Đã thu tiền' },
  DRAFT: { tone: 'info', label: 'Đang ghi', note: 'Phiếu chưa ký' },
  SIGNED: { tone: 'success', label: 'Đã làm', note: 'Đã ký phiếu' },
};

// ---------------------------------------------------------------- danh sách theo dõi

export const GYN_TOPIC_LABELS: Record<GynTopic, string> = { SCREENING: 'Tầm soát', CONTRACEPTION: 'Tránh thai' };
export const GYN_TAB_LABELS: Record<GynFollowUpTab, string> = { overdue: 'Quá hạn', abnormal: 'Bất thường chưa làm tiếp', soon: 'Sắp tới hạn', all: 'Tất cả' };
/** Nhóm "Bất thường" chỉ có ở tầm soát; người chỉ hẹn lịch không thấy nhóm này. */
export const tabsOf = (topic: GynTopic, restricted: boolean): GynFollowUpTab[] => (topic === 'SCREENING' && !restricted ? ['overdue', 'abnormal', 'soon', 'all'] : ['overdue', 'soon', 'all']);
export const KIND_OPTIONS: Record<GynTopic, { value: string; label: string }[]> = {
  SCREENING: [{ value: '', label: 'Tất cả phương pháp' }, ...Object.entries(SCREENING_METHOD_LABELS).map(([value, label]) => ({ value, label }))],
  CONTRACEPTION: [{ value: '', label: 'Tất cả biện pháp' }, ...Object.entries(CONTRACEPTIVE_GROUP_LABELS).map(([value, label]) => ({ value, label }))],
};

/** Cột ngày: ngày hẹn ở trên, quá hay còn bao lâu ở dưới. */
export function dueCell(i: Pick<GynFollowUpItem, 'dueOn' | 'lateBy' | 'tooLate'>, topic: GynTopic | null): { main: string; sub: string; late: boolean } {
  if (i.dueOn === null) return { main: 'Chưa xác nhận', sub: '', late: true };
  if (i.lateBy <= 0) return { main: formatDay(i.dueOn), sub: '', late: false };
  return { main: formatDay(i.dueOn), sub: i.tooLate && topic === 'CONTRACEPTION' ? `Trễ ${i.lateBy} ngày, quá mức cho phép` : `Quá ${i.lateBy} ngày`, late: true };
}

/** Các cột chữ của danh sách, dùng chung bảng trên màn và bản in. */
export function followUpColumns(topic: GynTopic, restricted: boolean): { header: string; isDue?: boolean; text: (i: GynFollowUpItem) => string }[] {
  const patient = { header: 'Bệnh nhân', text: (i: GynFollowUpItem) => `${i.patientName}\n${i.patientCode} · ${i.phone}` };
  const due = (header: string) => ({ header, isDue: true, text: (i: GynFollowUpItem) => { const c = dueCell(i, restricted ? null : topic); return c.sub ? `${c.main}\n${c.sub}` : c.main; } });
  const called = { header: 'Đã gọi', text: (i: GynFollowUpItem) => { const c = contactCell(i.lastContact); return c ? `${c.main}\n${c.sub}` : 'Chưa gọi'; } };
  if (restricted) return [patient, { header: 'Việc cần làm', text: (i) => i.taskText }, due('Ngày cần hẹn'), called];
  if (topic === 'SCREENING')
    return [
      patient,
      { header: 'Lần gần nhất', text: (i) => [i.lastText, i.lastOn && formatDay(i.lastOn)].filter(Boolean).join(', ') },
      { header: 'Kết quả', text: (i) => i.resultText ?? '' },
      { header: 'Việc cần làm', text: (i) => i.taskText },
      due('Ngày hẹn'),
      called,
    ];
  return [patient, { header: 'Biện pháp', text: (i) => i.lastText ?? '' }, { header: 'Ngày đặt, tiêm', text: (i) => (i.lastOn ? formatDay(i.lastOn) : '') }, due('Hạn'), called];
}
