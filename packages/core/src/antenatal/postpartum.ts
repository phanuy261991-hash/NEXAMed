import { POSTPARTUM_MAX_DAYS, isEpisodeBirth, type AntenatalSchedule, type EpisodeOutcome, type PostpartumTaskStatus } from '@nexamed/shared';
import { addDaysToDateString } from '../encounter/follow-up-date';

const DAY_MS = 86_400_000;
type Milestones = AntenatalSchedule['postpartum'];

/** Số ngày sau sinh ở ngày khám, tính cả khi quá 12 tuần; `null` khi hồ sơ chưa sinh hoặc ngày khám không sau ngày sinh (khám thai buổi sáng, sinh buổi chiều vẫn là lượt khám thai). */
export function daysAfterBirth(episode: { outcome: string | null; closedOn: string | null }, visitOn: string): number | null {
  if (episode.closedOn === null || episode.outcome === null || !isEpisodeBirth(episode.outcome as EpisodeOutcome)) return null;
  const days = Math.round((Date.parse(visitOn) - Date.parse(episode.closedOn)) / DAY_MS);
  return days > 0 ? days : null;
}
export const isWithinPostpartum = (days: number | null): days is number => days !== null && days <= POSTPARTUM_MAX_DAYS;

const byDay = (milestones: Milestones): Milestones => milestones.filter((m) => m.isActive).sort((a, b) => a.fromDay - b.fromDay);
const remindFrom = (m: Milestones[number]): number => m.fromDay - m.remindDays;

/** Mốc mà một lần khám ở ngày `day` đáp ứng: mốc muộn nhất đã bắt đầu nhắc. */
export function postpartumMilestoneAt(milestones: Milestones, day: number): Milestones[number] | null {
  return byDay(milestones).filter((m) => remindFrom(m) <= day).at(-1) ?? null;
}

export interface PostpartumTask {
  key: string;
  name: string;
  dueOn: string;
  status: PostpartumTaskStatus;
  overdueDays: number;
}
/**
 * Việc khám lại đang chờ của một người đã sinh. Mốc trước chưa khám mà đã tới lúc nhắc mốc sau thì chỉ nhắc mốc sau. Quá 12 tuần hoặc xong mốc cuối thì `null` (rời danh sách).
 * `handledDays`: số ngày sau sinh của các lần đã khám ở đây hoặc báo đã khám nơi khác.
 */
export function postpartumTask(p: { deliveredOn: string; today: string; milestones: Milestones; handledDays: readonly number[] }): PostpartumTask | null {
  const day = Math.round((Date.parse(p.today) - Date.parse(p.deliveredOn)) / DAY_MS);
  if (day < 0 || day > POSTPARTUM_MAX_DAYS) return null;
  const list = byDay(p.milestones);
  const done = new Set(p.handledDays.flatMap((d) => postpartumMilestoneAt(list, d)?.key ?? []));
  const current = postpartumMilestoneAt(list, day);
  const start = current === null ? 0 : list.indexOf(current);
  const next = list.slice(start).find((m) => !done.has(m.key));
  if (!next) return null;
  const overdueDays = Math.max(0, day - next.toDay);
  return { key: next.key, name: next.name, dueOn: addDaysToDateString(p.deliveredOn, next.toDay)!, status: overdueDays > 0 ? 'OVERDUE' : remindFrom(next) <= day ? 'DUE' : 'UPCOMING', overdueDays };
}

const STATUS_ORDER: Record<PostpartumTaskStatus, number> = { OVERDUE: 0, DUE: 1, UPCOMING: 2 };
export const comparePostpartumTasks = (a: Pick<PostpartumTask, 'status' | 'dueOn'>, b: Pick<PostpartumTask, 'status' | 'dueOn'>): number => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.dueOn.localeCompare(b.dueOn);
