import type { AntenatalSchedule, PregnancyContactResult, PregnancyFollowUpTab, PregnancyTask } from '@nexamed/shared';
import { addDaysToDateString } from '../encounter/follow-up-date';
import { dateOfGestation, milestoneStatus, type MilestoneMark } from './milestones';

/** Mốc sắp tới trong khoảng này đã cần gọi để hẹn. */
const SOON_DAYS = 7;
const TERM_DAYS = 259;
const OVERDUE_DAYS = 294;

export interface PregnancyFollowUpInput {
  dueDate: string | null;
  /** Tuổi thai hôm nay. */
  days: number | null;
  today: string;
  /** Ngày hẹn khám gần nhất từ hôm nay trở đi. */
  nextVisitOn: string | null;
  /** Ngày hẹn đã qua mà người bệnh chưa quay lại. */
  missedOn: string | null;
  milestones: AntenatalSchedule['milestones'];
  done: ReadonlySet<string>;
  marks: ReadonlyMap<string, MilestoneMark>;
}

/**
 * Việc cần gọi của một thai kỳ, gấp nhất trước. Mốc chỉ tính khi đang trong tuần hoặc sắp tới mà người bệnh CHƯA có hẹn khám trước hạn: đã có hẹn thì việc đó làm ở lần khám.
 */
export function pregnancyTasks(p: PregnancyFollowUpInput): PregnancyTask[] {
  if (p.days !== null && p.days >= OVERDUE_DAYS) return [{ kind: 'OVERDUE', name: null, on: p.dueDate }];
  const tasks: PregnancyTask[] = [];
  if (p.missedOn !== null && p.nextVisitOn === null) tasks.push({ kind: 'MISSED', name: null, on: p.missedOn });
  if (p.dueDate !== null && p.days !== null) {
    const { dueDate, days } = p;
    const milestones = p.milestones.flatMap((m) => {
      const status = milestoneStatus(m, days, p.done.has(m.key), p.marks.get(m.key));
      const on = dateOfGestation(dueDate, m.toDay);
      const wanted = status === 'DUE' || (status === 'UPCOMING' && m.fromDay - days <= SOON_DAYS);
      return wanted && (p.nextVisitOn === null || p.nextVisitOn > on) ? [{ kind: 'MILESTONE' as const, name: m.name, on }] : [];
    });
    tasks.push(...milestones.sort((a, b) => a.on.localeCompare(b.on)));
    if (days >= TERM_DAYS) tasks.push({ kind: 'DUE', name: null, on: dueDate });
  }
  return tasks;
}

export function inPregnancyTab(tab: PregnancyFollowUpTab, tasks: readonly PregnancyTask[]): boolean {
  if (tab === 'all') return true;
  if (tab === 'call') return tasks.length > 0;
  const kind = { missed: 'MISSED', milestone: 'MILESTONE', due: 'DUE' }[tab];
  return tasks.some((t) => t.kind === kind);
}

interface Sortable {
  tasks: readonly PregnancyTask[];
  lastContact: { contactedOn: string; result: PregnancyContactResult; callBackOn: string | null } | null;
}

const KIND_ORDER: Record<PregnancyTask['kind'], number> = { OVERDUE: 0, MISSED: 1, MILESTONE: 2, DUE: 3 };
/** Tới ngày gọi lại lên đầu, rồi người chưa gọi, hẹn gọi lại sắp tới (trong một ngày), đã gọi; người không có việc ở cuối. */
function callRank(item: Sortable, today: string): number {
  if (item.tasks.length === 0) return 4;
  if (item.lastContact === null) return 1;
  const { callBackOn } = item.lastContact;
  if (callBackOn === null) return 3;
  return callBackOn <= today ? 0 : callBackOn === addDaysToDateString(today, 1) ? 2 : 3;
}

export function comparePregnancyFollowUps(a: Sortable, b: Sortable, today: string): number {
  const first = (x: Sortable) => x.tasks[0];
  return (
    callRank(a, today) - callRank(b, today) ||
    (a.lastContact?.contactedOn ?? '').localeCompare(b.lastContact?.contactedOn ?? '') ||
    (first(a) ? KIND_ORDER[first(a)!.kind] : 9) - (first(b) ? KIND_ORDER[first(b)!.kind] : 9) ||
    (first(a)?.on ?? '').localeCompare(first(b)?.on ?? '')
  );
}
