import { addDaysToDateString, getVietnamDateString, maternityPackStage, maternityUsableUntil, nextMaternityItem, type MaternityEpisodeState, type MaternityPackPlan } from '@nexamed/core';
import {
  gestationalDaysOn,
  type MaternityPackBuyer,
  type MaternityPackDetail,
  type MaternityPackEpisode,
  type MaternityPackListItem,
  type MaternityPackPricingMode,
  type MaternityPackStatus,
  type PatientAddress,
  type PatientGender,
} from '@nexamed/shared';
import { serviceOf, type MaternityPackRow } from './maternity-pack.repository';

const day = (value: Date): string => value.toISOString().slice(0, 10);
const amount = (value: bigint | null): number | null => (value === null ? null : Number(value));

export interface MaternityViewContext {
  /** Chi nhánh người xem đang làm việc. */
  branchId: string;
  today: string;
  holdDays: number;
  remindDays: number;
  names: ReadonlyMap<string, string>;
  /** Màn khám, Tiếp nhận: không trả tiền gói dù đang ở chi nhánh bán. */
  hideAmounts?: boolean;
}

export function episodeState(episode: { dueDate: Date | null; closedOn: Date | null; outcome: string | null } | null): MaternityEpisodeState | null {
  return episode && { dueDate: episode.dueDate && day(episode.dueDate), closedOn: episode.closedOn && day(episode.closedOn), delivered: episode.closedOn !== null && (episode.outcome === 'TERM' || episode.outcome === 'PRETERM') };
}
export const gestationalDays = (episode: MaternityEpisodeState | null, today: string): number | null => (episode?.dueDate && episode.closedOn === null ? gestationalDaysOn(episode.dueDate, today) : null);

export function toEpisode(episode: Parameters<typeof episodeState>[0] & { id: string }, today: string): MaternityPackEpisode {
  const state = episodeState(episode)!;
  return { id: episode.id, dueDate: state.dueDate, gestationalDays: gestationalDays(state, today), closedOn: state.closedOn, delivered: state.delivered };
}

export function toBuyer(patient: MaternityPackRow['patient']): MaternityPackBuyer {
  return {
    patientId: patient.id,
    patientCode: patient.patientCode,
    fullName: patient.fullName,
    dob: day(patient.dob),
    gender: patient.gender as PatientGender,
    phone: patient.phone || null,
    address: patient.addressJson as PatientAddress | null,
  };
}

/** Số lượt đã dùng của từng dòng gói, theo thứ tự `row.items`. */
export const usedByItem = (row: Pick<MaternityPackRow, 'items' | 'usages'>): number[] => row.items.map((i) => row.usages.filter((u) => u.itemId === i.id).length);

export function stageOf(row: MaternityPackRow, today: string) {
  return maternityPackStage(row.status as MaternityPackStatus, episodeState(row.careEpisode), today, row.items.reduce((sum, i) => sum + i.quantity, 0) - row.usages.length);
}

/** Nội dung đang có của gói đã chốt giá, để tính đổi và để lùi. */
export function planOf(row: MaternityPackRow): MaternityPackPlan {
  return {
    templateId: row.templateId,
    name: row.name,
    isCustomized: row.isCustomized,
    pricingMode: row.pricingMode as MaternityPackPricingMode,
    discountPercent: row.discountPercent,
    extraDiscountPercent: row.extraDiscountPercent,
    subtotal: Number(row.subtotalAmount),
    basePrice: Number(row.basePriceAmount),
    extraDiscountAmount: Number(row.extraDiscountAmount),
    adjustment: Number(row.adjustmentAmount),
    total: Number(row.totalAmount),
    items: row.items.map((i) => ({ ...serviceOf(i), code: i.code, name: i.name, fromWeek: i.fromWeek, toWeek: i.toWeek, postpartum: i.isPostpartum, quantity: i.quantity, listPrice: Number(i.listPrice), packPrice: Number(i.packPrice) })),
  };
}

export function toMaternityPackDetail(row: MaternityPackRow, ctx: MaternityViewContext): MaternityPackDetail {
  const episode = episodeState(row.careEpisode);
  const used = usedByItem(row);
  const atSellingBranch = row.branchId === ctx.branchId;
  const amountHidden = !atSellingBranch || !!ctx.hideAmounts;
  const money = (value: bigint | null) => (amountHidden ? null : amount(value));
  const items = row.items.map((i, n) => ({ id: i.id, ...serviceOf(i), code: i.code, name: i.name, fromWeek: i.fromWeek, toWeek: i.toWeek, postpartum: i.isPostpartum, quantity: i.quantity, used: used[n]! }));
  const stage = stageOf(row, ctx.today);
  const change = row.changes[0];
  const invoice = row.invoiceLines[0]?.invoice;
  const holdFrom = row.status === 'DRAFT' ? row.updatedAt : row.status === 'PENDING_PAYMENT' ? row.confirmedAt : null;
  const autoCancelOn = (from: Date) => addDaysToDateString(getVietnamDateString(from), ctx.holdDays)!;
  return {
    id: row.id,
    packNo: row.packNo,
    status: row.status as MaternityPackStatus,
    stage,
    branchId: row.branchId,
    branchName: row.branch.name,
    atSellingBranch,
    amountHidden,
    buyer: toBuyer(row.patient),
    episode: row.careEpisode && toEpisode(row.careEpisode, ctx.today),
    templateId: row.templateId,
    name: row.name,
    isCustomized: row.isCustomized,
    pricingMode: row.pricingMode as MaternityPackPricingMode,
    discountPercent: row.discountPercent,
    extraDiscountPercent: row.extraDiscountPercent,
    maxExtraDiscountPercent: row.template.maxExtraDiscountPercent,
    subtotalAmount: money(row.subtotalAmount),
    basePriceAmount: money(row.basePriceAmount),
    extraDiscountAmount: money(row.extraDiscountAmount),
    totalAmount: money(row.totalAmount),
    usedAmount: money(row.usedAmount),
    refundAmount: money(row.refundAmount),
    refundedOn: row.refundedAt && getVietnamDateString(row.refundedAt),
    sellerName: ctx.names.get(row.createdBy) ?? '',
    savedAt: row.updatedAt.toISOString(),
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    paidOn: row.paidAt && getVietnamDateString(row.paidAt),
    usableUntil: maternityUsableUntil(episode),
    autoCancelOn: holdFrom && autoCancelOn(holdFrom),
    cancelReason: row.cancelReason,
    invoiceId: atSellingBranch ? (invoice?.id ?? null) : null,
    invoiceNo: atSellingBranch ? (invoice?.invoiceNo ?? null) : null,
    items: items.map((i, n) => {
      const last = row.usages.filter((u) => u.itemId === i.id).at(-1);
      return { ...i, listPrice: money(row.items[n]!.listPrice), packPrice: money(row.items[n]!.packPrice), lastUsedOn: last ? getVietnamDateString(last.createdAt) : null };
    }),
    useCount: items.reduce((sum, i) => sum + i.quantity, 0),
    usedCount: row.usages.length,
    upcoming: stage === 'ACTIVE' ? nextMaternityItem(items, episode, gestationalDays(episode, ctx.today), ctx.remindDays) : null,
    pendingChange: change
      ? {
          id: change.id,
          kind: change.kind as 'ITEM',
          summary: change.summary,
          chargeAmount: money(change.chargeAmount),
          invoiceId: atSellingBranch ? (change.invoiceLines[0]?.invoice.id ?? null) : null,
          invoiceNo: atSellingBranch ? (change.invoiceLines[0]?.invoice.invoiceNo ?? null) : null,
          autoCancelOn: autoCancelOn(change.updatedAt),
        }
      : null,
    version: row.version,
  };
}

export function toMaternityPackListItem(row: MaternityPackRow, ctx: MaternityViewContext): MaternityPackListItem {
  const { id, packNo, status, stage, buyer, episode, name, isCustomized, totalAmount, refundAmount, refundedOn, sellerName, savedAt, confirmedAt, usableUntil, autoCancelOn, invoiceId, useCount, usedCount, upcoming, version } = toMaternityPackDetail(row, ctx);
  return { id, packNo, status, stage, buyer, episode, name, isCustomized, totalAmount, refundAmount, refundedOn, sellerName, savedAt, confirmedAt, usableUntil, autoCancelOn, invoiceId, useCount, usedCount, upcoming, version };
}
