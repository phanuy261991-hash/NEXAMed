import type { ClinicalSeasonReport } from '@nexamed/shared';
import { diffDateStrings } from '../encounter/follow-up-date';

/**
 * Phép tính thuần của báo cáo "Mùa bệnh" (gói Nhi N7, docs/DECISIONS.md #352): ghép số đếm theo tháng của kỳ đang xem và cùng kỳ năm trước thành bảng nhóm bệnh × tháng. SQL chỉ gom số đếm.
 */

/** Phòng khám có lượt đầu tiên trong vòng số ngày này kể từ đầu cùng kỳ vẫn coi là đủ kỳ (nghỉ lễ đầu năm). */
export const SEASON_PREVIOUS_GRACE_DAYS = 14;

export interface SeasonRaw {
  /** `YYYY-MM`. */
  month: string;
  code: string;
  name: string;
  visits: number;
}

type Counts = Pick<ClinicalSeasonReport['totals'], 'months' | 'previousMonths' | 'total' | 'previousTotal' | 'changePercent'>;
export type SeasonPreviousState = ClinicalSeasonReport['previous']['state'];

/** Lùi một ngày lịch đúng một năm; 29/02 → 28/02. */
export function sameDateLastYear(date: string): string {
  const [y, m, d] = date.split('-');
  return `${String(Number(y) - 1).padStart(4, '0')}-${m}-${m === '02' && d === '29' ? '28' : d}`;
}

export function seasonPreviousState(previousFrom: string, previousTo: string, firstVisitDate: string | null): SeasonPreviousState {
  if (firstVisitDate === null || firstVisitDate > previousTo) return 'NONE';
  return (diffDateStrings(previousFrom, firstVisitDate) ?? 0) > SEASON_PREVIOUS_GRACE_DAYS ? 'PARTIAL' : 'FULL';
}

/** Tên khối trong danh mục có phần chú trong ngoặc vuông ("… do tiết túc truyền [virus arbo]"): bỏ phần đó cho gọn. */
export function icdBlockDisplayName(name: string): string {
  return name.replace(/\s*\[[^\]]*\]\s*$/, '').trim() || name;
}

const sum = (values: readonly number[]): number => values.reduce((s, v) => s + v, 0);
const roundPercent = (part: number, whole: number): number | null => (whole <= 0 ? null : Math.round((part / whole) * 1000) / 10);

export function buildSeasonTable(input: {
  months: readonly string[];
  current: readonly SeasonRaw[];
  previous: readonly SeasonRaw[];
  previousState: SeasonPreviousState;
  withoutDiagnosis: number;
  /** Số nhóm hiện riêng; `null` = tất cả (Excel). */
  limit: number | null;
  /** Chỉ xét "tăng nhiều nhất" với nhóm có từ ngần này lượt ở cùng kỳ. */
  minPrevious: number;
}): Pick<ClinicalSeasonReport, 'summary' | 'rows' | 'other' | 'totals'> {
  const monthIndex = new Map(input.months.map((m, i) => [m, i]));
  const zeros = () => input.months.map(() => 0);
  const groups = new Map<string, { code: string; name: string; months: number[]; previous: number[] }>();
  const add = (raw: readonly SeasonRaw[], key: 'months' | 'previous', monthOf: (month: string) => string) => {
    for (const r of raw) {
      const i = monthIndex.get(monthOf(r.month));
      if (i === undefined) continue;
      let group = groups.get(r.code);
      if (!group) groups.set(r.code, (group = { code: r.code, name: r.name, months: zeros(), previous: zeros() }));
      group[key][i]! += r.visits;
    }
  };
  add(input.current, 'months', (m) => m);
  if (input.previousState !== 'NONE') add(input.previous, 'previous', (m) => `${String(Number(m.slice(0, 4)) + 1).padStart(4, '0')}${m.slice(4)}`);

  const counts = (months: number[], previous: number[]): Counts => {
    const total = sum(months);
    const before = sum(previous);
    return {
      months,
      previousMonths: input.previousState === 'NONE' ? null : previous,
      total,
      previousTotal: input.previousState === 'NONE' ? null : before,
      changePercent: input.previousState === 'FULL' ? roundPercent(total - before, before) : null,
    };
  };
  const merge = (list: ReadonlyArray<{ months: number[]; previous: number[] }>): Counts =>
    counts(
      input.months.map((_, i) => sum(list.map((g) => g.months[i]!))),
      input.months.map((_, i) => sum(list.map((g) => g.previous[i]!))),
    );

  const sorted = [...groups.values()].sort((a, b) => sum(b.months) - sum(a.months) || sum(b.previous) - sum(a.previous) || a.code.localeCompare(b.code));
  const all = sorted.map((g) => ({ code: g.code, name: g.name, ...counts(g.months, g.previous) }));
  const cut = input.limit === null ? sorted.length : input.limit;
  const totals = merge(sorted);
  const peak = totals.months.reduce((best, v, i) => (v > (totals.months[best] ?? 0) ? i : best), 0);
  const top = all[0];
  const fastest = all
    .filter((g) => (g.previousTotal ?? 0) >= input.minPrevious && (g.changePercent ?? 0) > 0)
    .sort((a, b) => b.changePercent! - a.changePercent! || b.total - a.total)[0];
  return {
    summary: {
      visits: totals.total,
      previousVisits: totals.previousTotal,
      changePercent: totals.changePercent,
      withoutDiagnosis: input.withoutDiagnosis,
      peakMonth: totals.total > 0 ? { month: input.months[peak]!, visits: totals.months[peak]! } : null,
      topGroup: top && top.total > 0 ? { name: top.name, percent: roundPercent(top.total, totals.total) } : null,
      fastestGroup: fastest ? { name: fastest.name, changePercent: fastest.changePercent! } : null,
    },
    rows: all.slice(0, cut),
    other: sorted.length > cut ? { groupCount: sorted.length - cut, ...merge(sorted.slice(cut)) } : null,
    totals,
  };
}
