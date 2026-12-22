import { addDaysToDateString, diffDateStrings } from '../encounter/follow-up-date';

/**
 * Công thức THUẦN của "Kế hoạch vắc-xin" (docs/DECISIONS.md #345): nhu cầu theo mặt hàng, chia theo khoảng 30 ngày, ngày hết hàng, số "còn bán được". Mọi số là LIỀU (đơn vị cơ sở).
 */
export const VACCINE_PLAN_SINGLE_LOOKBACK_DAYS = 90;
export const VACCINE_PLAN_MAX_DAYS = 366;
const SLICE_DAYS = 30;
/** Kỳ dài hơn 180 ngày thì chia khoảng 60 ngày để bảng và bản in không quá nhiều cột. */
const LONG_PERIOD_DAYS = 180;

export interface VaccinePlanSlice {
  from: string;
  to: string;
}

export function vaccinePlanSliceDays(from: string, to: string): number {
  return (diffDateStrings(from, to) ?? 0) + 1 > LONG_PERIOD_DAYS ? SLICE_DAYS * 2 : SLICE_DAYS;
}

/** Chia kỳ thành các khoảng liền nhau; khoảng cuối có thể ngắn hơn. */
export function buildVaccinePlanSlices(from: string, to: string, sliceDays: number = vaccinePlanSliceDays(from, to)): VaccinePlanSlice[] {
  const slices: VaccinePlanSlice[] = [];
  for (let start = from; start <= to; start = addDaysToDateString(start, sliceDays)!) {
    const end = addDaysToDateString(start, sliceDays - 1)!;
    slices.push({ from: start, to: end < to ? end : to });
  }
  return slices;
}

/** Tồn của một hạn dùng; `expiryDate` là ngày cuối còn dùng được, `null` = không có hạn. */
export interface VaccineStockLot {
  expiryDate: string | null;
  quantity: number;
}

/** Bản sao các lô, hết hạn trước đứng trước (FEFO, như gợi ý chọn lô lúc tiêm). */
const fefo = (lots: readonly VaccineStockLot[]): VaccineStockLot[] => lots.map((l) => ({ ...l })).sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999'));
const lotTotal = (lots: readonly VaccineStockLot[]) => lots.reduce((s, l) => s + l.quantity, 0);

/** Bỏ các lô đã hết hạn trước ngày `date` (sửa `lots`, đang xếp FEFO); trả số liều bị bỏ. */
function dropExpired(lots: VaccineStockLot[], date: string): number {
  let dropped = 0;
  while (lots[0]?.expiryDate && lots[0].expiryDate < date) dropped += lots.shift()!.quantity;
  return dropped;
}

/** Lấy `quantity` liều từ lô hết hạn trước (sửa `lots`); trả số còn thiếu. */
function takeDoses(lots: VaccineStockLot[], quantity: number): number {
  let missing = quantity;
  while (missing > 0 && lots[0]) {
    const used = Math.min(missing, lots[0].quantity);
    lots[0].quantity -= used;
    missing -= used;
    if (lots[0].quantity === 0) lots.shift();
  }
  return missing;
}

export interface VaccinePlanInput {
  /** Ngày đầu kỳ, luôn là hôm nay (tồn kho là tồn lúc này). */
  from: string;
  to: string;
  slices: readonly VaccinePlanSlice[];
  /** Tồn dùng được hôm nay, theo hạn dùng. */
  lots: readonly VaccineStockLot[];
  /** Hàng đang đặt nhà cung cấp. Ngày đã qua hoặc chưa hẹn (`null`) tính như về hôm nay; về sau kỳ thì không tính. Chưa biết hạn dùng nên coi như dùng được tới hết kỳ. */
  incoming: readonly { date: string | null; quantity: number }[];
  /** Ngày dự kiến của từng mũi gói đã bán; mũi quá hạn tính vào hôm nay, mũi sau kỳ bỏ qua. */
  packDates: readonly string[];
  /** Số mũi tiêm lẻ trong 90 ngày qua; `0` = không tính tiêm lẻ. */
  singleLast90Days: number;
  reservePercent: number;
}

export interface VaccinePlanSliceResult extends VaccinePlanSlice {
  opening: number;
  arriving: number;
  pack: number;
  single: number;
  /** Liều hết hạn trong khoảng này khi chưa dùng tới. */
  expiring: number;
  closing: number;
  /** Thiếu cộng dồn tới cuối khoảng. */
  shortage: number;
}

export interface VaccinePlanResult {
  pack: number;
  single: number;
  reserve: number;
  /** Hàng về trong kỳ. */
  incoming: number;
  /** Ngày hàng về sớm nhất trong kỳ có hẹn ngày. */
  incomingDate: string | null;
  need: number;
  /** Trong tồn hiện có, số liều sẽ hết hạn trong kỳ trước khi dùng tới. */
  expiring: number;
  order: number;
  /** Từ ngày này kho hết hàng mà vẫn còn mũi cần tiêm trong kỳ; `null` = đủ cho cả kỳ (chưa kể dự phòng). */
  runOutDate: string | null;
  slices: VaccinePlanSliceResult[];
}

export function computeVaccinePlan(input: VaccinePlanInput): VaccinePlanResult {
  const days = (diffDateStrings(input.from, input.to) ?? -1) + 1;
  const dayIndex = (date: string) => Math.max(0, diffDateStrings(input.from, date) ?? 0);
  const packByDay = new Array<number>(days).fill(0);
  const arriveByDay = new Array<number>(days).fill(0);
  for (const date of input.packDates) if (date <= input.to) packByDay[dayIndex(date)]! += 1;
  let incomingDate: string | null = null;
  for (const i of input.incoming) {
    if (i.date !== null && i.date > input.to) continue;
    arriveByDay[i.date === null ? 0 : dayIndex(i.date)]! += i.quantity;
    if (i.date !== null && (incomingDate === null || i.date < incomingDate)) incomingDate = i.date;
  }
  // Làm tròn trên số CỘNG DỒN nên tổng các khoảng luôn bằng tổng cả kỳ.
  const singleUntil = (dayCount: number) => Math.floor((input.singleLast90Days * dayCount) / VACCINE_PLAN_SINGLE_LOOKBACK_DAYS + 0.5);

  const lots = fefo(input.lots);
  const stock = lotTotal(lots);
  /** Mũi đã tới ngày mà chưa có hàng, chờ hàng về bù. */
  let missing = 0;
  let zeroSince: string | null = null;
  let runOutDate: string | null = null;
  let day = 0;
  const slices = input.slices.map((slice) => {
    const r = { ...slice, opening: lotTotal(lots), arriving: 0, pack: 0, single: 0, expiring: 0, closing: 0, shortage: 0 };
    const end = (diffDateStrings(input.from, slice.to) ?? 0) + 1;
    for (; day < end; day += 1) {
      const single = singleUntil(day + 1) - singleUntil(day);
      const arriving = arriveByDay[day]!;
      const pack = packByDay[day]!;
      const date = addDaysToDateString(input.from, day)!;
      r.expiring += dropExpired(lots, date);
      const kept = Math.max(0, arriving - missing);
      missing -= arriving - kept;
      if (kept > 0) lots.push({ expiryDate: null, quantity: kept });
      if (lots.length > 0) zeroSince = null;
      else zeroSince ??= date;
      missing += takeDoses(lots, pack + single);
      if (lots.length === 0) zeroSince ??= date;
      if (missing > 0) runOutDate ??= zeroSince;
      r.arriving += arriving;
      r.pack += pack;
      r.single += single;
    }
    r.closing = lotTotal(lots);
    r.shortage = missing;
    return r;
  });

  const sum = (key: 'pack' | 'single' | 'arriving' | 'expiring') => slices.reduce((s, x) => s + x[key], 0);
  const pack = sum('pack');
  const single = sum('single');
  const incoming = sum('arriving');
  const expiring = sum('expiring');
  const reserve = Math.ceil(((pack + single) * input.reservePercent) / 100);
  const need = pack + single + reserve;
  return { pack, single, reserve, incoming, incomingDate, need, expiring, order: Math.max(0, need - (stock - expiring) - incoming), runOutDate, slices };
}

/**
 * Các lô "còn bán được" sau khi giữ hàng cho mũi gói sắp đến hạn và mũi đã chỉ định chưa tiêm. Mỗi mũi giữ lấy lô hết hạn sớm nhất mà còn dùng được vào ngày của mũi đó;
 * lô hết hạn trước ngày của mũi thì không giữ được cho mũi đó nên vẫn bán được trước hạn.
 */
export function freeVaccineLots(lots: readonly VaccineStockLot[], heldDates: readonly string[]): VaccineStockLot[] {
  const free = fefo(lots);
  for (const date of [...heldDates].sort()) {
    const lot = free.find((l) => l.quantity > 0 && (l.expiryDate === null || l.expiryDate >= date));
    if (lot) lot.quantity -= 1;
  }
  return free.filter((l) => l.quantity > 0);
}
