import type { InvoiceCoveredLine, MaternityPackCoveredLine, MaternityPackDetail, MaternityPackEndedFilter, MaternityPackEpisode, MaternityPackListItem, MaternityPackSaleItem, MaternityPackStage, MaternityPackTab, MaternityPackUpcoming } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { formatShortDateTimeVn } from '../../shared/format/time';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { formatPhone } from '../follow-up/follow-up-model';

/** Nhãn và câu chữ của gói thai sản (docs/DECISIONS.md #369). Web chỉ import KIỂU từ `@nexamed/shared` nên nhãn khai lại ở đây. */
export const STAGE_VIEW: Record<MaternityPackStage, { label: string; tone: StatusBadgeTone }> = {
  DRAFT: { label: 'Nháp', tone: 'dark' },
  PENDING_PAYMENT: { label: 'Chờ thu', tone: 'warning' },
  ACTIVE: { label: 'Đang dùng', tone: 'success' },
  NEED_REFUND: { label: 'Cần hoàn tiền', tone: 'danger' },
  EXPIRED: { label: 'Hết hạn', tone: 'dark' },
  REFUNDED: { label: 'Đã hoàn', tone: 'accent' },
  CANCELLED: { label: 'Đã huỷ', tone: 'neutral' },
};
export const TAB_LABELS: Record<MaternityPackTab, string> = { PENDING: 'Chờ thanh toán', ACTIVE: 'Gói đang dùng', ENDED: 'Đã kết thúc' };
export const ENDED_LABELS: Record<MaternityPackEndedFilter, string> = { NEED_REFUND: 'Cần hoàn tiền', EXPIRED: 'Hết hạn', REFUNDED: 'Đã hoàn', ALL: 'Tất cả' };
export const REFUND_REASONS = ['Kết thúc thai kỳ', 'Chuyển nơi khác', 'Người bệnh không còn nhu cầu', 'Gói hết hạn', 'Lý do khác'] as const;
export const OTHER_REASON = 'Lý do khác';
export const WALLET_METHOD = 'WALLET';

type Window = { fromWeek: number | null; toWeek: number | null; postpartum: boolean };

/** "6 đến 40", "11"; dòng sau sinh "Trong 6 tuần sau sinh". */
export function weeksText({ fromWeek, toWeek, postpartum }: Window): string {
  if (postpartum || fromWeek === null) return 'Trong 6 tuần sau sinh';
  return toWeek === null || toWeek === fromWeek ? String(fromWeek) : `${fromWeek} đến ${toWeek}`;
}
/** Như trên nhưng đứng riêng một dòng: "Tuần 18 đến 20". */
export const windowText = (w: Window): string => (w.postpartum || w.fromWeek === null ? 'Trong 6 tuần sau sinh' : `Tuần ${weeksText(w)}`);

export function upcomingText(u: Pick<MaternityPackUpcoming, 'fromWeek' | 'toWeek' | 'dueBy'>): string {
  return u.dueBy ? `Trước ${formatDay(u.dueBy)}` : windowText({ fromWeek: u.fromWeek, toWeek: u.toWeek, postpartum: u.fromWeek === null });
}

/** "13 tuần 2 ngày", "Đã sinh 12/12/2026". Kết thúc vì lý do khác thì chỉ nói hồ sơ đã đóng. */
export function episodeText(e: MaternityPackEpisode | null): string {
  if (!e) return 'Chưa có hồ sơ thai kỳ';
  if (e.closedOn) return e.delivered ? `Đã sinh ${formatDay(e.closedOn)}` : `Hồ sơ thai kỳ đã đóng ${formatDay(e.closedOn)}`;
  return e.gestationalDays === null ? 'Chưa rõ tuổi thai' : formatGestationalAge(e.gestationalDays);
}
/** Tên viết tắt (HIV, HBsAg) giữ nguyên chữ hoa. */
const lowerFirst = (s: string) => (/^\p{Lu}\p{Lu}/u.test(s) ? s : s.charAt(0).toLocaleLowerCase('vi-VN') + s.slice(1));
/** Phần cuối của dòng người bệnh: "thai 13 tuần 2 ngày", "đã sinh 12/12/2026". */
export const episodeSuffix = (e: MaternityPackEpisode | null): string => (e && !e.closedOn && e.gestationalDays !== null ? `thai ${episodeText(e)}` : lowerFirst(episodeText(e)));
export const episodeOption = (e: MaternityPackEpisode): string => [e.gestationalDays === null ? 'Chưa rõ tuổi thai' : `Thai ${formatGestationalAge(e.gestationalDays)}`, e.dueDate && `dự sinh ${formatDay(e.dueDate)}`].filter(Boolean).join(', ');

/** "6 tuần sau sinh, dự kiến 16/08/2027"; đã sinh thì là ngày thật. */
export function usableUntilText(p: Pick<MaternityPackDetail, 'usableUntil' | 'episode'>): string {
  if (!p.usableUntil) return '6 tuần sau sinh';
  return p.episode?.closedOn ? formatDay(p.usableUntil) : `6 tuần sau sinh, dự kiến ${formatDay(p.usableUntil)}`;
}

/** Tiền bị che khi xem từ chi nhánh khác. */
export const moneyText = (value: number | null): string => (value === null ? 'Xem tại chi nhánh bán' : formatVnd(value));
export const remainingOf = (p: Pick<MaternityPackDetail, 'useCount' | 'usedCount'>): number => p.useCount - p.usedCount;

export interface ServiceRow {
  key: string;
  itemIds: string[];
  name: string;
  weeks: string;
  quantity: number;
  used: number;
  listPrice: number | null;
  lastUsedOn: string | null;
}
type RowInput = Pick<MaternityPackSaleItem, 'kind' | 'ref' | 'name' | 'fromWeek' | 'toWeek' | 'postpartum' | 'quantity' | 'listPrice'> & Partial<Pick<MaternityPackSaleItem, 'id' | 'used' | 'lastUsedOn'>>;

/** Một dịch vụ khai ở hai khoảng tuần thì hiện và in một dòng: "6 đến 7, 28 đến 32". Dòng sau sinh để riêng. */
export function mergeServiceRows(items: readonly RowInput[]): ServiceRow[] {
  const rows = new Map<string, ServiceRow>();
  for (const i of items) {
    const key = `${i.kind}:${i.ref}${i.postpartum ? '#P' : ''}`;
    const row = rows.get(key);
    if (!row) {
      rows.set(key, { key, itemIds: i.id ? [i.id] : [], name: i.name, weeks: weeksText(i), quantity: i.quantity, used: i.used ?? 0, listPrice: i.listPrice, lastUsedOn: i.lastUsedOn ?? null });
      continue;
    }
    if (i.id) row.itemIds.push(i.id);
    row.weeks += `, ${weeksText(i)}`;
    row.quantity += i.quantity;
    row.used += i.used ?? 0;
    if (i.lastUsedOn && (!row.lastUsedOn || i.lastUsedOn > row.lastUsedOn)) row.lastUsedOn = i.lastUsedOn;
  }
  return [...rows.values()];
}

export const ordinalText = (c: Pick<MaternityPackCoveredLine, 'ordinal' | 'total'>): string => `Lượt ${c.ordinal} trên ${c.total}`;

/** Dòng phụ của việc trong gói ở phiếu chỉ định: chưa tới tuần thì nói rõ làm sớm vẫn được. */
export function coveredNote(c: Pick<MaternityPackCoveredLine, 'ordinal' | 'total' | 'fromWeek' | 'toWeek' | 'postpartum'>, gestationalDays: number | null): string {
  const early = !c.postpartum && c.fromWeek !== null && gestationalDays !== null && gestationalDays < c.fromWeek * 7;
  return early ? `Dự kiến ${lowerFirst(windowText(c))}, làm sớm vẫn được` : ordinalText(c);
}

/** Lượt còn lại của từng dịch vụ trong gói đang dùng; `undefined` = dịch vụ không có trong gói. */
export function packServiceState(pack: MaternityPackDetail | null | undefined, kind: MaternityPackSaleItem['kind'], ref: string): { total: number; used: number; window: Window } | undefined {
  if (pack?.stage !== 'ACTIVE') return undefined;
  const items = pack.items.filter((i) => i.kind === kind && i.ref === ref);
  const first = items.find((i) => i.used < i.quantity) ?? items[0];
  return first && { total: items.reduce((s, i) => s + i.quantity, 0), used: items.reduce((s, i) => s + i.used, 0), window: first };
}

export type DraftCoverage = { state: 'none' } | { state: 'covered'; note: string } | { state: 'exhausted' } | { state: 'opted-out' };
/** Dự báo một dòng CHƯA lưu có được trừ lượt không: cả dòng phải đủ lượt, không trừ một phần. `taken` = số lượt các dòng trước đã giữ. Máy chủ quyết định khi lưu. */
export function previewCoverage(pack: MaternityPackDetail | null | undefined, line: { kind: MaternityPackSaleItem['kind']; ref: string; quantity: number; optOutReason?: string }, taken: number): DraftCoverage {
  const service = packServiceState(pack, line.kind, line.ref);
  if (!service) return { state: 'none' };
  if (line.optOutReason) return { state: 'opted-out' };
  const used = service.used + taken;
  if (service.total - used < line.quantity) return { state: 'exhausted' };
  return { state: 'covered', note: coveredNote({ ...service.window, ordinal: used + line.quantity, total: service.total }, pack?.episode?.gestationalDays ?? null) };
}

/** Tổng của các dịch vụ đã trả bằng gói trên một hoá đơn. */
export const coveredPackNos = (lines: readonly InvoiceCoveredLine[]): string => [...new Set(lines.map((l) => l.packNo))].join(', ');

// ---------- Danh sách: màn hình, bản in cùng một nguồn ----------

export interface PackColumn {
  header: string;
  align?: 'left' | 'center' | 'right';
  /** `\n` = xuống dòng phụ. */
  text: (p: MaternityPackListItem) => string;
}
const dayMonth = (iso: string) => formatDay(iso).slice(0, 5);
const NO: PackColumn = { header: 'Số phiếu', text: (p) => p.packNo };
const buyer = (extra: (p: MaternityPackListItem) => string): PackColumn => ({ header: 'Người mua', text: (p) => `${p.buyer.fullName}\n${[p.buyer.patientCode, extra(p)].filter(Boolean).join(' · ')}` });
const withPhone = buyer((p) => (p.buyer.phone ? formatPhone(p.buyer.phone) : ''));
const PRICE: PackColumn = { header: 'Giá gói', align: 'right', text: (p) => moneyText(p.totalAmount) };
const remainText = (p: MaternityPackListItem) => `${remainingOf(p)} trên ${p.useCount}`;

function pendingStatus(p: MaternityPackListItem): string {
  return p.autoCancelOn ? `Tự huỷ ${dayMonth(p.autoCancelOn)}` : '';
}
function endedStatus(p: MaternityPackListItem): string {
  if (p.stage === 'NEED_REFUND') return p.episode ? episodeText(p.episode) : '';
  if (p.stage === 'EXPIRED') return p.usableUntil ? formatDay(p.usableUntil) : '';
  return p.refundedOn ? formatDay(p.refundedOn) : '';
}
export const statusNote = (p: MaternityPackListItem): string => (p.status === 'DRAFT' || p.status === 'PENDING_PAYMENT' ? pendingStatus(p) : endedStatus(p));
function refundText(p: MaternityPackListItem): string {
  if (p.stage === 'NEED_REFUND') return 'Chưa hoàn';
  return p.stage === 'REFUNDED' ? moneyText(p.refundAmount) : '';
}

export const PACK_COLUMNS: Record<MaternityPackTab, readonly PackColumn[]> = {
  PENDING: [
    NO,
    buyer((p) => episodeSuffix(p.episode)),
    { header: 'Gói', text: (p) => `${p.name}\n${p.isCustomized ? 'Đã sửa' : 'Theo mẫu'}, ${p.useCount} lượt` },
    PRICE,
    { header: 'Trạng thái', text: (p) => `${STAGE_VIEW[p.stage].label}\n${pendingStatus(p)}` },
    { header: 'Người bán', text: (p) => `${p.sellerName}\n${p.status === 'PENDING_PAYMENT' && p.confirmedAt ? `Chốt ${formatShortDateTimeVn(p.confirmedAt)}` : `Lưu ${formatShortDateTimeVn(p.savedAt)}`}` },
  ],
  ACTIVE: [
    NO,
    withPhone,
    { header: 'Gói', text: (p) => p.name },
    { header: 'Tuổi thai', text: (p) => episodeText(p.episode) },
    { header: 'Còn lượt', align: 'center', text: remainText },
    { header: 'Việc trong gói sắp tới', text: (p) => (p.upcoming ? `${p.upcoming.name}\n${upcomingText(p.upcoming)}` : '') },
    PRICE,
  ],
  ENDED: [
    NO,
    withPhone,
    { header: 'Gói', text: (p) => p.name },
    { header: 'Trạng thái', text: (p) => `${STAGE_VIEW[p.stage].label}\n${endedStatus(p)}` },
    { header: 'Chưa dùng', align: 'center', text: remainText },
    { header: 'Tiền hoàn', align: 'right', text: refundText },
  ],
};

export interface PackDraftLine {
  kind: MaternityPackSaleItem['kind'];
  ref: string;
  quantity: number;
  optOutReason?: string;
}
/** Dự báo lần lượt từng dòng chưa lưu, theo đúng thứ tự máy chủ trừ. `released` = số lượt sắp trả về gói (dòng đã lưu mà vừa gỡ hoặc đổi số lượng). */
export function previewLines(pack: MaternityPackDetail | null | undefined, lines: readonly PackDraftLine[], released: readonly PackDraftLine[] = []): DraftCoverage[] {
  const taken = new Map<string, number>();
  const add = (l: PackDraftLine, amount: number) => taken.set(`${l.kind}:${l.ref}`, (taken.get(`${l.kind}:${l.ref}`) ?? 0) + amount);
  for (const l of released) add(l, -l.quantity);
  return lines.map((l) => {
    const result = previewCoverage(pack, l, taken.get(`${l.kind}:${l.ref}`) ?? 0);
    if (result.state === 'covered') add(l, l.quantity);
    return result;
  });
}

/** "còn 6 lượt khám thai, 1 lượt khám hậu sản" của gói, chỉ tính dịch vụ khám. */
export function examRemainingText(pack: Pick<MaternityPackDetail, 'items'>): string {
  const left = mergeServiceRows(pack.items.filter((i) => i.kind === 'EXAM_TYPE')).filter((r) => r.quantity > r.used);
  return left.length === 0 ? 'đã dùng hết lượt khám' : `còn ${left.map((r) => `${r.quantity - r.used} lượt ${lowerFirst(r.name)}`).join(', ')}`;
}
