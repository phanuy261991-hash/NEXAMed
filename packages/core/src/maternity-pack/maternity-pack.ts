import type { MaternityPackItemKind, MaternityPackPricingMode, MaternityPackStage, MaternityPackStatus } from '@nexamed/shared';
import { addDaysToDateString } from '../encounter/follow-up-date';
import { computeServicePackagePrice } from '../pricing/resolve-effective-price';

/**
 * Gói thai sản trả trước (docs/DECISIONS.md #369): logic thuần. Ngày dạng `YYYY-MM-DD` giờ Việt Nam; tiền là số nguyên đồng, làm tròn half-up ở bước cuối. Tuổi thai tính bằng ngày.
 */
export const MATERNITY_POSTPARTUM_DAYS = 42;

export interface MaternityWindow {
  fromWeek: number | null;
  toWeek: number | null;
  postpartum: boolean;
}
export interface MaternityItem extends MaternityWindow {
  kind: MaternityPackItemKind;
  ref: string;
  quantity: number;
}

export const maternityServiceKey = (item: { kind: MaternityPackItemKind; ref: string }): string => `${item.kind}:${item.ref}`;
const itemKey = (item: MaternityItem) => `${maternityServiceKey(item)}#${item.postpartum ? 'P' : item.fromWeek}-${item.toWeek ?? ''}`;
const roundDiv = (value: number, divisor: number) => Math.floor((value * 2 + divisor) / (divisor * 2));

/** Gói bán khác gói mẫu: thêm, bớt dòng hoặc đổi số lượt. */
export function isMaternityPackCustomized(template: readonly MaternityItem[], items: readonly MaternityItem[]): boolean {
  const wanted = new Map(template.map((t) => [itemKey(t), t.quantity]));
  return wanted.size !== items.length || items.some((i) => wanted.get(itemKey(i)) !== i.quantity);
}

/** Số lượt gợi ý khi mua ở tuổi thai `gestDays`: khoảng tuần đã qua thì 0; đang ở giữa thì chia theo số tuần còn lại, làm tròn lên. */
export function lateMaternityQuantity(item: MaternityWindow & { quantity: number }, gestDays: number | null): number {
  if (item.postpartum || gestDays === null || item.fromWeek === null || item.toWeek === null) return item.quantity;
  const week = Math.floor(gestDays / 7);
  if (week <= item.fromWeek) return item.quantity;
  if (week > item.toWeek) return 0;
  return Math.ceil((item.quantity * (item.toWeek - week + 1)) / (item.toWeek - item.fromWeek + 1));
}

export interface MaternityPackPrice {
  subtotal: number;
  basePrice: number;
  extraDiscountAmount: number;
  total: number;
  /** Số dòng chưa có giá; > 0 thì chưa chốt được. */
  unpricedCount: number;
}

/** Giá gói. Gói đã sửa khác mẫu giá cố định thì cộng giá lẻ, vì số cố định chỉ đúng với danh sách của mẫu. */
export function computeMaternityPackPrice(input: {
  pricingMode: MaternityPackPricingMode;
  discountPercent: number;
  fixedPrice: number | null;
  extraDiscountPercent: number;
  items: ReadonlyArray<{ quantity: number; listPrice: number | null }>;
}): MaternityPackPrice {
  const computed = computeServicePackagePrice({
    mode: input.pricingMode,
    fixedPrice: input.fixedPrice,
    discountType: input.pricingMode === 'FIXED' ? null : 'PERCENT',
    discountValue: input.pricingMode === 'FIXED' ? null : input.discountPercent,
    items: input.items.map((i) => ({ quantity: i.quantity, unitPrice: i.listPrice })),
  });
  const basePrice = computed.price ?? 0;
  const extraDiscountAmount = Math.min(basePrice, roundDiv(basePrice * Math.min(100, Math.max(0, input.extraDiscountPercent)), 100));
  return { subtotal: computed.retailTotal, basePrice, extraDiscountAmount, total: basePrice - extraDiscountAmount, unpricedCount: computed.unpricedItemCount };
}

/** Cách tính giá của gói bán theo mẫu và việc có sửa hay không. */
export function resolveMaternityPricing(
  template: { pricingMode: MaternityPackPricingMode; discountPercent: number; fixedPrice: number | null },
  customized: boolean,
): { pricingMode: MaternityPackPricingMode; discountPercent: number; fixedPrice: number | null } {
  if (template.pricingMode === 'FIXED' && !customized) return { pricingMode: 'FIXED', discountPercent: 0, fixedPrice: template.fixedPrice };
  return { pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: template.pricingMode === 'FIXED' ? 0 : template.discountPercent, fixedPrice: null };
}

/** Giá trong gói của một lượt: giá lẻ nhân tỉ lệ giá gói trên tổng giá lẻ, không vượt giá lẻ. */
export function maternityPackUnitPrice(listPrice: number, packTotal: number, subtotal: number): number {
  return subtotal <= 0 ? 0 : Math.min(listPrice, roundDiv(listPrice * packTotal, subtotal));
}

/** Huỷ gói: phần đã dùng theo giá trong gói, không quá số đã trả; dùng hết mọi lượt thì không còn gì để hoàn. */
export function computeMaternityRefund(paid: number, items: ReadonlyArray<{ quantity: number; used: number; packPrice: number }>): { used: number; refund: number } {
  const allUsed = items.every((i) => i.used >= i.quantity);
  const used = allUsed ? paid : Math.min(paid, items.reduce((sum, i) => sum + i.used * i.packPrice, 0));
  return { used, refund: paid - used };
}

export interface MaternityEpisodeState {
  dueDate: string | null;
  closedOn: string | null;
  delivered: boolean;
}

/** Ngày cuối dùng được: đã sinh thì ngày sinh + 42; đang mang thai thì dự kiến theo ngày dự sinh; kết thúc khác thì không có. */
export function maternityUsableUntil(episode: MaternityEpisodeState | null): string | null {
  const from = !episode ? null : episode.closedOn === null ? episode.dueDate : episode.delivered ? episode.closedOn : null;
  return from === null ? null : (addDaysToDateString(from, MATERNITY_POSTPARTUM_DAYS) ?? null);
}

/** Gói đã thu: đang dùng / hết hạn / cần hoàn, suy ra từ hồ sơ thai kỳ. Đã dùng hết thì không vào danh sách cần hoàn. */
export function maternityPackStage(status: MaternityPackStatus, episode: MaternityEpisodeState | null, today: string, remaining: number): MaternityPackStage {
  if (status !== 'PAID') return status;
  if (!episode || episode.closedOn === null) return 'ACTIVE';
  if (!episode.delivered) return remaining > 0 ? 'NEED_REFUND' : 'EXPIRED';
  return today <= maternityUsableUntil(episode)! ? 'ACTIVE' : 'EXPIRED';
}

type Candidate = MaternityWindow & { id: string; used: number; quantity: number };

/**
 * Chọn dòng để trừ `count` lượt của MỘT dịch vụ: dòng đang trong tuần trước, rồi dòng gần tới nhất, cuối cùng dòng đã qua. Không đủ lượt thì `null` (cả dòng thu lẻ, không trừ một
 * phần). `gestDays = null` khi đã sinh hoặc chưa biết ngày dự sinh. Trả một id cho mỗi lượt.
 */
export function pickMaternityItems(items: readonly Candidate[], count: number, gestDays: number | null, delivered: boolean): string[] | null {
  const rank = (i: Candidate): number => {
    if (i.postpartum) return delivered ? 0 : 5000;
    if (delivered || gestDays === null) return 1000 + (i.fromWeek ?? 0);
    const from = (i.fromWeek ?? 0) * 7;
    const to = (i.toWeek ?? 0) * 7 + 6;
    return gestDays < from ? 1000 + from - gestDays : gestDays <= to ? 0 : 10_000 + gestDays - to;
  };
  const picked: string[] = [];
  for (const item of [...items].sort((a, b) => rank(a) - rank(b))) {
    for (let left = item.quantity - item.used; left > 0 && picked.length < count; left -= 1) picked.push(item.id);
  }
  return picked.length === count && count > 0 ? picked : null;
}

/**
 * Việc trong gói tới gần nhất: dòng còn lượt chưa quá tuần, ưu tiên khoảng tuần kết thúc sớm nhất. `soon` khi đang trong khoảng hoặc còn không quá `remindDays` ngày. Dòng trải gần cả
 * thai kỳ (khám thai, thử nước tiểu mỗi lần) không tính là việc phải nhắc, trừ khi không còn dòng nào khác.
 */
export function nextMaternityItem(
  items: ReadonlyArray<Candidate & { name: string }>,
  episode: MaternityEpisodeState | null,
  gestDays: number | null,
  remindDays: number,
): { itemId: string; name: string; fromWeek: number | null; toWeek: number | null; dueBy: string | null; soon: boolean } | null {
  const left = items.filter((i) => i.used < i.quantity);
  const result = (i: (typeof left)[number], soon: boolean, dueBy: string | null = null) => ({ itemId: i.id, name: i.name, fromWeek: i.fromWeek, toWeek: i.toWeek, dueBy, soon });
  const postpartum = left.find((i) => i.postpartum);
  if (episode?.delivered) return postpartum ? result(postpartum, true, maternityUsableUntil(episode)) : null;
  if (gestDays === null) return null;
  const ahead = left.filter((i) => !i.postpartum && gestDays <= i.toWeek! * 7 + 6).sort((a, b) => a.toWeek! - b.toWeek! || a.fromWeek! - b.fromWeek!);
  const next = ahead.find((i) => i.toWeek! - i.fromWeek! <= 12) ?? ahead[0];
  if (next) return result(next, gestDays >= next.fromWeek! * 7 - remindDays);
  return postpartum ? result(postpartum, false) : null;
}

export interface MaternityPlanItem extends MaternityItem {
  code: string | null;
  name: string;
  listPrice: number;
  packPrice: number;
}

/** Toàn bộ nội dung và giá của gói ở một thời điểm; lần đổi giữ hai bản trước và sau để áp và lùi cùng một cách. */
export interface MaternityPackPlan {
  templateId: string;
  name: string;
  isCustomized: boolean;
  pricingMode: MaternityPackPricingMode;
  discountPercent: number;
  extraDiscountPercent: number;
  subtotal: number;
  basePrice: number;
  extraDiscountAmount: number;
  adjustment: number;
  total: number;
  items: MaternityPlanItem[];
}

export type MaternityChangeResult = { ok: true; plan: MaternityPackPlan; newAmount: number; oldAmount: number; charge: number } | { ok: false; reason: string };

/** Đổi `quantity` lượt chưa dùng của dòng thứ `index` sang dịch vụ khác. Rẻ hơn thì giữ nguyên giá gói. */
export function planMaternityItemChange(
  plan: MaternityPackPlan,
  used: readonly number[],
  index: number,
  quantity: number,
  to: { kind: MaternityPackItemKind; ref: string; code: string | null; name: string; listPrice: number | null },
): MaternityChangeResult {
  const from = plan.items[index];
  if (!from) return { ok: false, reason: 'Dịch vụ này không còn trong gói. Tải lại rồi thử lại.' };
  if (maternityServiceKey(from) === maternityServiceKey(to)) return { ok: false, reason: 'Chọn dịch vụ khác với dịch vụ đang có.' };
  const left = from.quantity - (used[index] ?? 0);
  if (quantity > left) return { ok: false, reason: `Chỉ còn ${left} lượt chưa dùng.` };
  if (to.listPrice === null) return { ok: false, reason: `${to.name} chưa có giá.` };
  const unit = maternityPackUnitPrice(to.listPrice, plan.basePrice - plan.extraDiscountAmount, plan.subtotal);
  const newAmount = unit * quantity;
  const oldAmount = from.packPrice * quantity;
  const charge = Math.max(0, newAmount - oldAmount);
  const added: MaternityPlanItem = { kind: to.kind, ref: to.ref, code: to.code, name: to.name, fromWeek: from.fromWeek, toWeek: from.toWeek, postpartum: from.postpartum, quantity, listPrice: to.listPrice, packPrice: Math.max(unit, from.packPrice) };
  const items = plan.items.flatMap((item, i) => (i !== index ? [item] : [...(item.quantity > quantity ? [{ ...item, quantity: item.quantity - quantity }] : []), added]));
  return { ok: true, plan: { ...plan, isCustomized: true, adjustment: plan.adjustment + charge, total: plan.total + charge, items }, newAmount, oldAmount, charge };
}

/** Số lượt mỗi dịch vụ, cộng các dòng khác khoảng tuần. */
export function countByMaternityService(items: ReadonlyArray<{ kind: MaternityPackItemKind; ref: string }>, amount: (index: number) => number): Map<string, number> {
  const result = new Map<string, number>();
  items.forEach((item, i) => result.set(maternityServiceKey(item), (result.get(maternityServiceKey(item)) ?? 0) + amount(i)));
  return result;
}

/** Đổi sang gói khác: thu thêm = giá gói mới − số đã trả; rẻ hơn thì giữ số đã trả. Chặn khi gói mới không chứa đủ lượt đã dùng. */
export function planMaternityPackSwitch(current: MaternityPackPlan, used: readonly number[], next: Omit<MaternityPackPlan, 'adjustment' | 'total'>): MaternityChangeResult {
  const capacity = countByMaternityService(next.items, (i) => next.items[i]!.quantity);
  for (const [key, count] of countByMaternityService(current.items, (i) => used[i] ?? 0)) {
    if (count > (capacity.get(key) ?? 0)) return { ok: false, reason: `Đã dùng ${count} lượt ${current.items.find((i) => maternityServiceKey(i) === key)!.name}, gói mới không đủ số lượt này.` };
  }
  const price = next.basePrice - next.extraDiscountAmount;
  const charge = Math.max(0, price - current.total);
  const adjustment = Math.max(0, current.total - price);
  return { ok: true, plan: { ...next, adjustment, total: price + adjustment }, newAmount: price, oldAmount: current.total, charge };
}

/**
 * Nối lượt đã dùng vào danh sách dòng mới theo dịch vụ, ưu tiên cùng khoảng tuần. Trả vị trí dòng cho từng lượt, `null` khi danh sách mới không chứa đủ (không áp được).
 */
export function relinkMaternityUsages(items: readonly MaternityItem[], usages: ReadonlyArray<{ kind: MaternityPackItemKind; ref: string; fromWeek: number | null; postpartum: boolean }>): number[] | null {
  const left = items.map((i) => i.quantity);
  const result: number[] = [];
  for (const usage of usages) {
    const fits = (exact: boolean) => items.findIndex((i, n) => left[n]! > 0 && maternityServiceKey(i) === maternityServiceKey(usage) && (!exact || (i.fromWeek === usage.fromWeek && i.postpartum === usage.postpartum)));
    const exact = fits(true);
    const index = exact >= 0 ? exact : fits(false);
    if (index < 0) return null;
    left[index]! -= 1;
    result.push(index);
  }
  return result;
}
