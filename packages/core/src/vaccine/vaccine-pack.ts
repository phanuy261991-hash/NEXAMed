import type { DoseAgeBound, VaccineInterval, VaccinePackPricingMode } from '@nexamed/shared';
import { addAge } from '../prescription/dose-check';
import { computeServicePackagePrice } from '../pricing/resolve-effective-price';

/**
 * Gói tiêm ĐÃ BÁN (docs/DECISIONS.md #341 lát 3b) — logic thuần: gói có khác gói mẫu không, giá gói (chiết khấu mẫu + hạ thêm), ngày dự kiến
 * từng mũi, hạn dùng. Ngày dạng `YYYY-MM-DD` theo giờ Việt Nam; tiền là số nguyên đồng, làm tròn half-up ở bước cuối.
 */

/** Mũi xác định bằng (vắc-xin, số mũi). */
const doseKey = (vaccineId: string, doseNo: number) => `${vaccineId}#${doseNo}`;

/**
 * Gói riêng KHÁC gói mẫu khi: thêm/bỏ mũi, hoặc đổi sản phẩm ở dòng mẫu đã cố định sản phẩm. Chọn sản phẩm cho dòng "Chọn khi bán"
 * (`defaultDrugId = null`) và hạ thêm chiết khấu KHÔNG làm gói khác mẫu.
 */
export function isVaccinePackCustomized(
  templateItems: ReadonlyArray<{ vaccineId: string; doseNo: number; defaultDrugId: string | null }>,
  packItems: ReadonlyArray<{ vaccineId: string; doseNo: number; drugId: string | null }>,
): boolean {
  if (templateItems.length !== packItems.length) return true;
  const defaults = new Map(templateItems.map((t) => [doseKey(t.vaccineId, t.doseNo), t.defaultDrugId]));
  return packItems.some((p) => {
    const key = doseKey(p.vaccineId, p.doseNo);
    if (!defaults.has(key)) return true;
    const defaultDrugId = defaults.get(key) ?? null;
    return defaultDrugId !== null && p.drugId !== defaultDrugId;
  });
}

/** Cách tính giá của gói bán: theo gói mẫu; gói riêng khác mẫu luôn "Tổng các mũi trừ chiết khấu" với chiết khấu % của mẫu (#341). */
export function resolveVaccinePackPricing(
  template: { pricingMode: VaccinePackPricingMode; discountPercent: number; fixedPrice: number | null },
  isCustomized: boolean,
): { pricingMode: VaccinePackPricingMode; discountPercent: number; fixedPrice: number | null } {
  if (isCustomized || template.pricingMode !== 'FIXED') return { pricingMode: 'SUM_MINUS_DISCOUNT', discountPercent: template.discountPercent, fixedPrice: null };
  return { pricingMode: 'FIXED', discountPercent: 0, fixedPrice: template.fixedPrice };
}

export interface VaccinePackPriceInput {
  pricingMode: VaccinePackPricingMode;
  discountPercent: number;
  fixedPrice: number | null;
  /** % người bán hạ thêm trên giá gói (0..mức tối đa của mẫu — nơi gọi kiểm mức tối đa). */
  extraDiscountPercent: number;
  /** Đơn giá từng mũi; `null` = mũi chưa có giá (chưa chọn sản phẩm / sản phẩm chưa có giá). */
  unitPrices: ReadonlyArray<number | null>;
}

export interface VaccinePackPrice {
  /** Tổng đơn giá các mũi có giá. */
  subtotal: number;
  /** Giá gói trước hạ thêm: tổng trừ chiết khấu mẫu, hoặc giá cố định. */
  basePrice: number;
  extraDiscountAmount: number;
  /** Giá gói cần thanh toán = basePrice − extraDiscountAmount. */
  total: number;
  /** Số mũi chưa có giá — > 0 thì chưa chốt được gói. */
  unpricedCount: number;
}

/** Giá gói: khớp ràng buộc `vaccine_pack_amount_check` (total = base − hạ thêm). Giá cố định thiếu số tiền tính như 0. */
export function computeVaccinePackPrice(input: VaccinePackPriceInput): VaccinePackPrice {
  const computed = computeServicePackagePrice({
    mode: input.pricingMode,
    fixedPrice: input.fixedPrice,
    discountType: input.pricingMode === 'FIXED' ? null : 'PERCENT',
    discountValue: input.pricingMode === 'FIXED' ? null : input.discountPercent,
    items: input.unitPrices.map((unitPrice) => ({ quantity: 1, unitPrice })),
  });
  const basePrice = computed.price ?? 0;
  const extra = Math.min(100, Math.max(0, input.extraDiscountPercent));
  const extraDiscountAmount = Math.min(basePrice, Math.floor((basePrice * extra + 50) / 100));
  return { subtotal: computed.retailTotal, basePrice, extraDiscountAmount, total: basePrice - extraDiscountAmount, unpricedCount: computed.unpricedItemCount };
}

/** Cộng khoảng cách tối thiểu giữa hai mũi (ngày / tuần / tháng) vào một ngày. */
export function addVaccineInterval(date: string, interval: VaccineInterval): string {
  if (interval.unit === 'WEEK') return addAge(date, { value: interval.value * 7, unit: 'DAY' });
  return addAge(date, { value: interval.value, unit: interval.unit });
}

export interface VaccinePackScheduleItem {
  /** Khoá của dòng ở nơi gọi (id mũi, hoặc chỉ số dòng). */
  key: string;
  vaccineId: string;
  doseNo: number;
  /** Tuổi tối thiểu của mũi theo lịch; `null` = mũi không còn trong lịch. */
  minAge: DoseAgeBound | null;
  /** Khoảng cách tối thiểu so với mũi trước; `null` = mũi 1 hoặc lịch không ghi. */
  minInterval: VaccineInterval | null;
  /** Ngày người bán chỉnh tay (giữ nếu không sớm hơn mốc sớm nhất hợp lệ); `null` = tự tính. */
  manualDate: string | null;
}

export interface VaccinePackPlannedDate {
  date: string;
  /** `true` khi giữ ngày chỉnh tay. */
  isManual: boolean;
  /** Mốc sớm nhất hợp lệ của mũi (để báo khi ngày chỉnh tay bị bỏ vì sớm quá). */
  earliest: string;
}

/**
 * Ngày dự kiến từng mũi (#341, chủ dự án chốt 14/12/2026): mũi đầu của mỗi vắc-xin trong gói = muộn nhất của (ngày sinh + tuổi tối thiểu,
 * ngày bắt đầu); mũi sau = muộn nhất của (ngày sinh + tuổi tối thiểu, ngày bắt đầu, mũi trước TRONG GÓI + khoảng cách tối thiểu).
 * Ngày chỉnh tay giữ nếu không sớm hơn mốc đó, mũi sau tính tiếp từ ngày thật của mũi trước. `startDate` = hôm nay lúc tư vấn, ngày thu lúc thanh toán.
 */
export function planVaccinePackDates(input: { dob: string; startDate: string; items: readonly VaccinePackScheduleItem[] }): Map<string, VaccinePackPlannedDate> {
  const result = new Map<string, VaccinePackPlannedDate>();
  const byVaccine = new Map<string, VaccinePackScheduleItem[]>();
  for (const item of input.items) byVaccine.set(item.vaccineId, [...(byVaccine.get(item.vaccineId) ?? []), item]);
  for (const doses of byVaccine.values()) {
    let previous: string | null = null;
    for (const item of [...doses].sort((a, b) => a.doseNo - b.doseNo)) {
      let earliest = input.startDate;
      if (item.minAge) earliest = maxDate(earliest, addAge(input.dob, item.minAge));
      if (previous && item.minInterval) earliest = maxDate(earliest, addVaccineInterval(previous, item.minInterval));
      const keepManual = item.manualDate !== null && item.manualDate >= earliest;
      const date = keepManual && item.manualDate ? item.manualDate : earliest;
      result.set(item.key, { date, isManual: keepManual, earliest });
      previous = date;
    }
  }
  return result;
}

export interface VaccinePackRescheduleItem extends Omit<VaccinePackScheduleItem, 'manualDate'> {
  /** Ngày dự kiến đang ghi. */
  date: string;
  isManual: boolean;
}

export interface VaccinePackDateChange {
  key: string;
  from: string;
  to: string;
  isManual: boolean;
}

export type VaccinePackRescheduleResult =
  | { ok: true; changes: VaccinePackDateChange[] }
  /** Sớm hơn mốc sớm nhất được phép (tuổi tối thiểu, khoảng cách với mũi trước, không trước hôm nay). */
  | { ok: false; reason: 'TOO_EARLY'; earliest: string }
  /** Mũi `key` (mũi đổi hoặc mũi sau bị lùi) rơi sau hạn dùng gói. */
  | { ok: false; reason: 'AFTER_EXPIRY'; key: string; date: string };

/**
 * "Đổi ngày" một mũi của gói ĐÃ THU (#341 lát 3b mục 5b, chủ dự án chốt 16/12/2026): ngày mới sớm hơn mốc sớm nhất (ngày sinh + tuổi tối thiểu, mũi trước + khoảng
 * cách tối thiểu, hôm nay) → chặn, trả mốc đó. Mũi SAU cùng vắc-xin vi phạm khoảng cách thì tự lùi tới ngày sớm nhất hợp lệ (bỏ cờ chỉnh tay); mũi còn hợp lệ giữ
 * nguyên (kể cả ngày chỉnh tay). Mũi trước và vắc-xin khác không đổi. Ngày nào vượt hạn dùng gói → chặn.
 */
export function rescheduleVaccinePackDose(input: {
  dob: string;
  today: string;
  expiresOn: string | null;
  items: readonly VaccinePackRescheduleItem[];
  targetKey: string;
  newDate: string;
}): VaccinePackRescheduleResult {
  const target = input.items.find((i) => i.key === input.targetKey);
  if (!target) throw new Error('Mũi cần đổi ngày không có trong gói.');
  const doses = input.items.filter((i) => i.vaccineId === target.vaccineId).sort((a, b) => a.doseNo - b.doseNo);
  const earliestOf = (item: VaccinePackRescheduleItem, previous: string | null): string => {
    let earliest = item.minAge ? addAge(input.dob, item.minAge) : input.dob;
    if (previous && item.minInterval) earliest = maxDate(earliest, addVaccineInterval(previous, item.minInterval));
    return earliest;
  };

  const index = doses.indexOf(target);
  const previousDate = index > 0 ? (doses[index - 1]?.date ?? null) : null;
  const targetEarliest = maxDate(earliestOf(target, previousDate), input.today);
  if (input.newDate < targetEarliest) return { ok: false, reason: 'TOO_EARLY', earliest: targetEarliest };

  const changes: VaccinePackDateChange[] = [];
  if (input.newDate !== target.date || !target.isManual) changes.push({ key: target.key, from: target.date, to: input.newDate, isManual: true });
  let previous = input.newDate;
  for (const item of doses.slice(index + 1)) {
    const earliest = earliestOf(item, previous);
    if (item.date < earliest) {
      changes.push({ key: item.key, from: item.date, to: earliest, isManual: false });
      previous = earliest;
    } else {
      previous = item.date;
    }
  }
  if (input.expiresOn) {
    const late = changes.find((c) => c.to > (input.expiresOn as string));
    if (late) return { ok: false, reason: 'AFTER_EXPIRY', key: late.key, date: late.to };
  }
  return { ok: true, changes };
}

/** Một mũi của gói đã thu, nhìn từ góc "Đổi sản phẩm". */
export interface VaccinePackChangeItem {
  key: string;
  vaccineId: string;
  doseNo: number;
  drugId: string | null;
  /** Đơn giá đã chụp (đồng) — lúc bán, hoặc giá đã trả sau lần đổi trước. */
  unitPrice: number | null;
  /** Mũi đang có lần đổi chờ thu thêm. */
  hasPendingChange: boolean;
}

export interface VaccinePackChangeLine {
  key: string;
  doseNo: number;
  fromDrugId: string;
  fromUnitPrice: number;
  toUnitPrice: number;
  /** Mới − cũ; ≤ 0 thì không thu, không hoàn (áp ngay). */
  diffAmount: number;
}

export type VaccinePackChangePlan =
  | { ok: true; lines: VaccinePackChangeLine[]; chargeAmount: number }
  /** Mũi đang chờ thu thêm cho lần đổi trước / sản phẩm mới trùng sản phẩm đang ghi / mũi chưa có sản phẩm hoặc giá. */
  | { ok: false; reason: 'PENDING' | 'SAME_PRODUCT' | 'NO_PRODUCT' };

/**
 * "Đổi sản phẩm" một mũi của gói ĐÃ THU (#341 lát 3b mục 5c, chủ dự án chốt 16/12/2026). Tiền chênh mỗi mũi = giá lẻ hôm nay của sản phẩm mới − đơn giá đã chụp,
 * KHÔNG áp chiết khấu gói; chỉ thu phần chênh dương (chênh ≤ 0 đổi ngay, không hoàn). `includeLater`: đổi cả các mũi SAU cùng vắc-xin — bỏ qua mũi đang chờ thu,
 * mũi đã dùng đúng sản phẩm mới, mũi chưa có sản phẩm/giá.
 */
export function planVaccinePackProductChange(input: {
  items: readonly VaccinePackChangeItem[];
  targetKey: string;
  toDrugId: string;
  toUnitPrice: number;
  includeLater: boolean;
}): VaccinePackChangePlan {
  const target = input.items.find((i) => i.key === input.targetKey);
  if (!target) throw new Error('Mũi cần đổi sản phẩm không có trong gói.');
  if (target.hasPendingChange) return { ok: false, reason: 'PENDING' };
  if (target.drugId === null || target.unitPrice === null) return { ok: false, reason: 'NO_PRODUCT' };
  if (target.drugId === input.toDrugId) return { ok: false, reason: 'SAME_PRODUCT' };

  const later = input.includeLater
    ? input.items
        .filter((i) => i.vaccineId === target.vaccineId && i.doseNo > target.doseNo && !i.hasPendingChange && i.drugId !== null && i.unitPrice !== null && i.drugId !== input.toDrugId)
        .sort((a, b) => a.doseNo - b.doseNo)
    : [];
  const lines = [target, ...later].map((i) => ({
    key: i.key,
    doseNo: i.doseNo,
    fromDrugId: i.drugId as string,
    fromUnitPrice: i.unitPrice as number,
    toUnitPrice: input.toUnitPrice,
    diffAmount: input.toUnitPrice - (i.unitPrice as number),
  }));
  return { ok: true, lines, chargeAmount: lines.reduce((sum, l) => sum + Math.max(l.diffAmount, 0), 0) };
}

/** Đơn giá ghi lại cho mũi sau khi áp lần đổi: giá đã trả cho mũi (giá cũ, cộng phần đã thu thêm nếu có) — đổi sang sản phẩm rẻ hơn không làm giảm. */
export function vaccinePackPaidUnitPrice(fromUnitPrice: number, toUnitPrice: number): number {
  return Math.max(fromUnitPrice, toUnitPrice);
}

/** Hạn dùng gói: ngày thu + số tháng của gói mẫu (kẹp cuối tháng). */
export function vaccinePackExpiresOn(paidDate: string, validityMonths: number): string {
  return addAge(paidDate, { value: validityMonths, unit: 'MONTH' });
}

const maxDate = (a: string, b: string) => (a >= b ? a : b);
