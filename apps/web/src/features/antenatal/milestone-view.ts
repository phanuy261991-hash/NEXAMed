import type { AntenatalMilestone, ClinicalOrderDetail, MilestoneStatus } from '@nexamed/shared';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { formatDay } from '../care-episode/pregnancy-view';

export const MILESTONE_BADGES: Record<MilestoneStatus, { label: string; tone: StatusBadgeTone }> = {
  DONE: { label: 'Đã làm', tone: 'success' },
  ELSEWHERE: { label: 'Làm nơi khác', tone: 'teal' },
  DECLINED: { label: 'Từ chối', tone: 'dark' },
  DUE: { label: 'Cần làm', tone: 'info' },
  PASSED: { label: 'Đã qua', tone: 'toxic' },
  UPCOMING: { label: 'Chưa tới', tone: 'dark' },
};

/** 97 → "13 tuần 6 ngày"; 98 → "14". */
const weekText = (days: number): string => (days % 7 === 0 ? String(days / 7) : `${Math.floor(days / 7)} tuần ${days % 7} ngày`);
/** Khoảng tuần thai; bắt đầu từ 0 nghĩa là từ lần khám đầu. */
export function weekRangeText({ fromDay, toDay }: { fromDay: number; toDay: number }): string {
  const end = toDay % 7 === 0 ? `${weekText(toDay)} tuần` : weekText(toDay);
  return fromDay === 0 ? `Đến ${end}` : `${weekText(fromDay)} đến ${end}`;
}
export const weekStartText = (days: number): string => (days === 0 ? 'Lần đầu' : weekText(days));
export const weekEndText = weekText;

/** Ô nhập tuần: "13" hoặc "13+6". Trống ở ô "Từ tuần" = từ lần khám đầu. */
export const weekInput = (days: number): string => (days % 7 === 0 ? String(days / 7) : `${Math.floor(days / 7)}+${days % 7}`);
export function parseWeek(text: string): number | null {
  const m = /^(\d{1,2})(?:\s*\+\s*([0-6]))?$/.exec(text.trim());
  const days = m ? Number(m[1]) * 7 + Number(m[2] ?? 0) : null;
  return days === null || days > 42 * 7 ? null : days;
}
/** Hai ô tuần → khoảng ngày, hoặc câu lỗi. */
export function parseWindow(from: string, to: string): { fromDay: number; toDay: number } | string {
  const [fromDay, toDay] = [from.trim() === '' ? 0 : parseWeek(from), parseWeek(to)];
  if (fromDay === null || toDay === null) return 'Ghi tuần như 13 hoặc 13+6 (13 tuần 6 ngày).';
  return fromDay > toDay ? 'Tuần kết thúc phải sau tuần bắt đầu.' : { fromDay, toDay };
}

const EARLY_DAYS = 7;
/** Dịch vụ của mốc còn chỉ định được ở tuổi thai này. */
export function orderableServices(m: AntenatalMilestone, gestationalDays: number | null) {
  if (m.status !== 'DUE' && m.status !== 'UPCOMING') return [];
  return gestationalDays === null || m.status === 'UPCOMING' ? m.services : m.services.filter((s) => gestationalDays >= s.fromDay - EARLY_DAYS && gestationalDays <= s.toDay);
}

/** Chỉ định còn hiệu lực trong lượt khám này cho một dịch vụ của mốc. */
export function orderedItem(m: AntenatalMilestone, order: ClinicalOrderDetail | null | undefined) {
  const ids = new Set(m.services.map((s) => s.technicalServiceId));
  return order?.items.find((i) => i.technicalServiceId !== null && ids.has(i.technicalServiceId) && i.status !== 'CANCELLED' && i.resultReturnedAt === null);
}

const joinNames = (names: string[]): string => (names.length < 2 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} hoặc ${names.at(-1)}`);

/** Mốc nhiều lựa chọn đã qua tuần của một phần: nói rõ cái nào đã quá, cái nào còn. */
export function remainingText(m: AntenatalMilestone, gestationalDays: number | null): string | null {
  if (m.status !== 'DUE' || gestationalDays === null) return null;
  const passed = m.services.filter((s) => gestationalDays > s.toDay);
  const open = m.services.filter((s) => gestationalDays <= s.toDay);
  if (passed.length === 0 || open.length === 0) return null;
  return `Quá tuần làm ${joinNames(passed.map((s) => s.name))}. Còn ${joinNames(open.map((s) => s.name))}.`;
}

/** Dòng phụ ở khối mốc của màn khám. */
export function milestoneDetail(m: AntenatalMilestone, gestationalDays: number | null): string {
  if (m.status === 'PASSED') return `${weekRangeText(m)}, chưa có kết quả`;
  const remaining = remainingText(m, gestationalDays);
  if (remaining) return `${remaining} Đến ${formatDay(m.toOn!)}`;
  if (!m.fromOn || !m.toOn) return weekRangeText(m);
  return m.fromDay === 0 ? `${weekRangeText(m)}, trước ${formatDay(m.toOn)}` : `${weekRangeText(m)}, từ ${formatDay(m.fromOn)} đến ${formatDay(m.toOn)}`;
}

/** Cột "Kết quả, ghi chú" ở bảng đầy đủ. */
export function milestoneOutcome(m: AntenatalMilestone, gestationalDays: number | null): string {
  if (m.status === 'PASSED') return 'Chưa có kết quả';
  if (m.status === 'DUE' || m.status === 'UPCOMING' || m.status === null) return remainingText(m, gestationalDays) ?? '';
  return [m.doneOn && formatDay(m.doneOn), m.place, m.resultText ?? m.note].filter(Boolean).join(', ');
}

/** Mốc hiện từng dòng ở màn khám: đang cần làm và mốc kế tiếp. Mốc đã qua gộp thành một dòng. */
export function currentMilestones(items: readonly AntenatalMilestone[]): AntenatalMilestone[] {
  const of = (status: MilestoneStatus) => items.filter((m) => m.status === status);
  return [...of('DUE'), ...of('UPCOMING').sort((a, b) => a.fromDay - b.fromDay).slice(0, 1)];
}

/** Hai mốc sau sinh kèm phần mềm và khoảng ngày cho phép; `obgyn-drift.spec.ts` giữ khớp với `packages/shared`. */
export const POSTPARTUM_BUILTIN_KEYS: readonly string[] = ['FIRST_WEEK', 'SIX_WEEKS'];
export const POSTPARTUM_MILESTONE_MAX_DAY = 84;
const POSTPARTUM_REMIND_MAX = 30;
export function postpartumMilestoneErrors(d: { name: string; from: string; to: string; remind: string }): { name?: string; from?: string; to?: string; remind?: string } {
  const whole = (text: string, min: number, max: number) => (/^\d{1,3}$/.test(text.trim()) && Number(text) >= min && Number(text) <= max ? Number(text) : null);
  const [from, to] = [whole(d.from, 1, POSTPARTUM_MILESTONE_MAX_DAY), whole(d.to, 1, POSTPARTUM_MILESTONE_MAX_DAY)];
  const range = `Từ 1 đến ${POSTPARTUM_MILESTONE_MAX_DAY}.`;
  return {
    name: d.name.trim() === '' ? 'Nhập tên mốc.' : undefined,
    from: from === null ? range : undefined,
    to: to === null ? range : from !== null && to <= from ? 'Phải sau ngày bắt đầu.' : undefined,
    remind: whole(d.remind, 0, POSTPARTUM_REMIND_MAX) === null ? `Từ 0 đến ${POSTPARTUM_REMIND_MAX} ngày.` : undefined,
  };
}
