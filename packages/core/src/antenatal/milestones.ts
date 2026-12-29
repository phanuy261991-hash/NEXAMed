import { gestationalDaysOn, type AntenatalSchedule, type MilestoneStatus } from '@nexamed/shared';
import { addDaysToDateString } from '../encounter/follow-up-date';

/** Xét nghiệm, siêu âm làm sớm trong khoảng này vẫn tính cho mốc (ngày dự sinh có thể vừa chỉnh). */
const EARLY_DAYS = 7;
const TERM = 280;

export interface MilestoneResult {
  technicalServiceId: string;
  signedOn: string;
}
export interface MilestoneMark {
  status: 'ELSEWHERE' | 'DECLINED';
}

/** Ngày dương lịch ứng với một tuổi thai. */
export const dateOfGestation = (dueDate: string, days: number): string => addDaysToDateString(dueDate, days - TERM)!;

/**
 * Kết quả nào thuộc mốc nào. Một dịch vụ có thể gắn hai mốc (công thức máu lần 1 và lần 2): kết quả tính cho mốc có khoảng tuần GẦN nhất. Làm muộn vẫn tính; làm sớm hơn
 * một tuần thì không. Trả về kết quả MỚI nhất của từng mốc.
 */
export function matchMilestoneResults<R extends MilestoneResult>(milestones: AntenatalSchedule['milestones'], results: readonly R[], dueDate: string | null): Map<string, R> {
  const matched = new Map<string, R>();
  for (const result of results) {
    const at = dueDate === null ? null : gestationalDaysOn(dueDate, result.signedOn);
    const candidates = milestones.flatMap((m) =>
      m.services
        .filter((s) => s.technicalServiceId === result.technicalServiceId && (at === null || at >= s.fromDay - EARLY_DAYS))
        .map((s) => ({ key: m.key, distance: at === null ? s.fromDay : Math.max(s.fromDay - at, at - s.toDay, 0) })),
    );
    const nearest = Math.min(...candidates.map((c) => c.distance));
    for (const { key, distance } of candidates) {
      if (distance !== nearest) continue;
      const previous = matched.get(key);
      if (!previous || previous.signedOn < result.signedOn) matched.set(key, result);
    }
  }
  return matched;
}

/** Có kết quả tại phòng khám thắng dấu tích tay; còn lại theo tuổi thai hôm nay. */
export function milestoneStatus(window: { fromDay: number; toDay: number }, today: number | null, hasResult: boolean, mark: MilestoneMark | undefined): MilestoneStatus | null {
  if (hasResult) return 'DONE';
  if (mark) return mark.status;
  if (today === null) return null;
  if (today < window.fromDay) return 'UPCOMING';
  return today <= window.toDay ? 'DUE' : 'PASSED';
}

/** Lần khám kế tiếp theo lịch: bỏ lần đang tới trong vòng một tuần (chính là lần khám này), hẹn vào giữa khoảng tuần. */
export function suggestNextAntenatalVisit(visits: AntenatalSchedule['visits'], dueDate: string | null, today: number | null) {
  if (dueDate === null || today === null) return null;
  const next = [...visits].sort((a, b) => a.fromDay - b.fromDay).find((v) => v.fromDay >= today + EARLY_DAYS);
  return next ? { on: dateOfGestation(dueDate, Math.floor((next.fromDay + next.toDay) / 2)), ...next } : null;
}
