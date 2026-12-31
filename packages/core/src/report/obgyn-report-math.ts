import { OBGYN_DUE_SOON_DAYS, gestationalDaysOn, type AntenatalSchedule, type MaternityPackStatus, type ObgynPackReport, type ObgynPregnancyListKind, type ObgynPregnancyReport } from '@nexamed/shared';
import { matchMilestoneResults, type MilestoneMark, type MilestoneResult } from '../antenatal/milestones';
import { maternityPackStage } from '../maternity-pack/maternity-pack';
import { addDaysToDateString } from '../encounter/follow-up-date';

/** Tính số của trang báo cáo "Sản phụ khoa" (docs/DECISIONS.md #370); hàm thuần, ngày là chuỗi `YYYY-MM-DD` giờ Việt Nam. */
export interface PregnancyReportRow {
  dueDate: string | null;
  highRisk: boolean;
  /** Ngày hẹn khám ghi ở lần khám gần nhất mà người bệnh chưa quay lại. */
  plannedOn: string | null;
}

const isOverdue = (r: PregnancyReportRow, today: string): boolean => r.plannedOn !== null && r.plannedOn < today;
const isDueSoon = (r: PregnancyReportRow, today: string): boolean => r.dueDate !== null && r.dueDate >= today && r.dueDate <= addDaysToDateString(today, OBGYN_DUE_SOON_DAYS)!;

export function inPregnancyList(r: PregnancyReportRow, kind: ObgynPregnancyListKind, month: string | undefined, today: string): boolean {
  if (month !== undefined && (r.dueDate?.slice(0, 7) ?? 'NONE') !== month) return false;
  return kind === 'ALL' || (kind === 'HIGH_RISK' ? r.highRisk : kind === 'OVERDUE' ? isOverdue(r, today) : isDueSoon(r, today));
}

/** Theo tháng dự sinh, tháng sớm trước; chưa có ngày dự sinh xếp cuối. */
export function summarizePregnancies(rows: readonly PregnancyReportRow[], today: string): Pick<ObgynPregnancyReport, 'summary' | 'months'> {
  const count = (list: readonly PregnancyReportRow[]) => ({ total: list.length, highRisk: list.filter((r) => r.highRisk).length, overdue: list.filter((r) => isOverdue(r, today)).length });
  const months = [...new Set(rows.map((r) => r.dueDate?.slice(0, 7) ?? null))].sort((a, b) => (a ?? '9999').localeCompare(b ?? '9999'));
  return {
    summary: { ...count(rows), dueSoon: rows.filter((r) => isDueSoon(r, today)).length },
    months: months.map((month) => ({ month, ...count(rows.filter((r) => (r.dueDate?.slice(0, 7) ?? null) === month)) })),
  };
}

export interface BirthReportRow {
  dueDate: string | null;
  deliveredOn: string;
  results: readonly MilestoneResult[];
  marks: ReadonlyMap<string, MilestoneMark>;
}

/** Mốc tới sau lúc sinh thì không tính cho ca đó. "Từ chối làm" không tính là đã làm; làm ở nơi khác thì có. */
export function summarizeMilestones(milestones: AntenatalSchedule['milestones'], births: readonly BirthReportRow[]): { milestones: { key: string; name: string; done: number; eligible: number }[]; full: number } {
  const rows = milestones.map((m) => ({ key: m.key, name: m.name, done: 0, eligible: 0 }));
  let full = 0;
  for (const b of births) {
    const bornAt = b.dueDate === null ? null : gestationalDaysOn(b.dueDate, b.deliveredOn);
    const matched = matchMilestoneResults(milestones, b.results.filter((r) => r.signedOn <= b.deliveredOn), b.dueDate);
    let missing = 0;
    milestones.forEach((m, i) => {
      if (bornAt !== null && m.fromDay > bornAt) return;
      rows[i]!.eligible += 1;
      if (matched.has(m.key) || b.marks.get(m.key)?.status === 'ELSEWHERE') rows[i]!.done += 1;
      else missing += 1;
    });
    if (missing === 0 && milestones.length > 0) full += 1;
  }
  return { milestones: rows, full };
}

export interface PackReportRow {
  name: string;
  status: MaternityPackStatus;
  paidOn: string;
  refundedOn: string | null;
  refundAmount: number;
  totalAmount: number;
  /** Tiền thu thêm của các lần đổi đã áp. */
  charges: readonly { on: string; amount: number }[];
  episode: { closedOn: string | null; delivered: boolean } | null;
  /** Lượt đã dùng tính đến cuối kỳ. */
  items: readonly { quantity: number; used: number; packPrice: number }[];
}
type PackFields = ObgynPackReport['summary'];

/**
 * Đã bán, đã thu, đã hoàn là việc xảy ra TRONG kỳ. Lượt đã dùng và số còn phải phục vụ là số dư Ở CUỐI kỳ của mọi gói còn hiệu lực, kể cả gói bán trước kỳ. Gói đã hoàn hoặc quá hạn dùng thì
 * hết nghĩa vụ.
 */
export function summarizeMaternityPacks(rows: readonly PackReportRow[], from: string, to: string): { summary: PackFields; packs: ({ name: string } & PackFields)[] } {
  const inPeriod = (on: string | null): boolean => on !== null && on >= from && on <= to;
  const byName = new Map<string, PackFields>();
  const summary = emptyPack();
  for (const r of rows) {
    const charged = r.charges.reduce((s, c) => s + c.amount, 0);
    const live = r.refundedOn === null || r.refundedOn > to;
    const closedOn = r.episode?.closedOn && r.episode.closedOn <= to ? r.episode.closedOn : null;
    const left = r.items.reduce((s, i) => s + i.quantity - i.used, 0);
    const stage = live ? maternityPackStage('PAID', r.episode && { dueDate: null, closedOn, delivered: r.episode.delivered }, to, left) : 'REFUNDED';
    const active = stage === 'ACTIVE' || stage === 'NEED_REFUND';
    const row: PackFields = {
      sold: inPeriod(r.paidOn) ? 1 : 0,
      collected: (inPeriod(r.paidOn) ? r.totalAmount - charged : 0) + r.charges.reduce((s, c) => s + (inPeriod(c.on) ? c.amount : 0), 0),
      refunded: inPeriod(r.refundedOn) ? r.refundAmount : 0,
      usedTurns: active ? r.items.reduce((s, i) => s + i.used, 0) : 0,
      totalTurns: active ? r.items.reduce((s, i) => s + i.quantity, 0) : 0,
      remaining: active ? r.items.reduce((s, i) => s + (i.quantity - i.used) * i.packPrice, 0) : 0,
    };
    if (Object.values(row).every((v) => v === 0)) continue;
    if (!byName.has(r.name)) byName.set(r.name, emptyPack());
    for (const target of [byName.get(r.name)!, summary]) for (const key of Object.keys(row) as (keyof PackFields)[]) target[key] += row[key];
  }
  const packs = [...byName].map(([name, fields]) => ({ name, ...fields })).sort((a, b) => b.sold - a.sold || a.name.localeCompare(b.name, 'vi'));
  return { summary, packs };
}
const emptyPack = (): PackFields => ({ sold: 0, collected: 0, refunded: 0, usedTurns: 0, totalTurns: 0, remaining: 0 });
