import type { PregnancyContactResult, PregnancyFollowUpItem, PregnancyFollowUpTab, PregnancyTask } from '@nexamed/shared';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';

/** Chữ hiển thị của trang Theo dõi thai kỳ, tách khỏi React để kiểm được. Máy chủ đã xếp việc và thứ tự gọi. */
export const FOLLOW_UP_TAB_LABELS: Record<PregnancyFollowUpTab, string> = { call: 'Cần gọi', missed: 'Lỡ hẹn', milestone: 'Sắp tới mốc', due: 'Sắp sinh', all: 'Tất cả' };
export const FOLLOW_UP_TABS = Object.keys(FOLLOW_UP_TAB_LABELS) as PregnancyFollowUpTab[];
export const parseFollowUpTab = (value: string | null): PregnancyFollowUpTab => FOLLOW_UP_TABS.find((t) => t === value) ?? 'call';

export const CONTACT_RESULT_LABELS: Record<PregnancyContactResult, string> = { REACHED: 'Đã nghe máy', NO_ANSWER: 'Không nghe máy', CALL_BACK: 'Hẹn gọi lại' };
export const CONTACT_NOTE_MAX = 500;

const shortDay = (date: string): string => formatDay(date).slice(0, 5);

function taskTitle(t: PregnancyTask): string {
  switch (t.kind) {
    case 'OVERDUE':
      return 'Hỏi kết quả sinh';
    case 'MISSED':
      return `Lỡ hẹn khám ${t.on ? formatDay(t.on) : ''}`.trim();
    case 'MILESTONE':
      return t.name ?? '';
    case 'DUE':
      return 'Sắp sinh';
  }
}

/** Cột "Việc cần hẹn": việc gấp nhất ở dòng trên, việc kế tiếp hoặc hạn ở dòng dưới. */
export function taskCell({ tasks, nextVisitOn }: Pick<PregnancyFollowUpItem, 'tasks' | 'nextVisitOn'>): { main: string; sub: string } {
  const visit = nextVisitOn ? `Hẹn khám ${formatDay(nextVisitOn)}` : '';
  const [first, second] = tasks;
  if (!first) return { main: visit || 'Chưa có hẹn khám', sub: '' };
  const main = taskTitle(first);
  if (second) {
    const more = tasks.length > 2 ? ` và ${tasks.length - 2} việc nữa` : '';
    return { main, sub: `${taskTitle(second)}${second.kind === 'MILESTONE' && second.on ? `, hạn ${formatDay(second.on)}` : ''}${more}` };
  }
  if (first.kind === 'OVERDUE') return { main, sub: 'Dự sinh đã qua' };
  if (first.kind === 'MILESTONE') return { main, sub: first.on ? `Hạn ${formatDay(first.on)}` : '' };
  return { main, sub: visit || (first.kind === 'DUE' && first.on ? `Dự sinh ${formatDay(first.on)}` : '') };
}

export function contactCell(c: PregnancyFollowUpItem['lastContact']): { main: string; sub: string } | null {
  if (!c) return null;
  return { main: `${CONTACT_RESULT_LABELS[c.result]}${c.callBackOn ? ` ${shortDay(c.callBackOn)}` : ''}`, sub: [shortDay(c.contactedOn), c.byName].filter(Boolean).join(', ') };
}

export function gestationCell(tag: PregnancyFollowUpItem['tag']): string {
  if (tag.overdue) return 'Quá 42 tuần';
  return tag.gestationalDays === null ? 'Chưa rõ' : formatGestationalAge(tag.gestationalDays);
}
