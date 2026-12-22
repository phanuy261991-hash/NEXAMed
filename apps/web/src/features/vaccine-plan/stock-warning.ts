import type { VaccineAvailability } from '@nexamed/shared';

/** Phần THUẦN của cảnh báo thiếu vắc-xin khi bán gói và khi chỉ định tiêm lẻ (docs/DECISIONS.md #345). Chỉ báo, không bao giờ chặn. */
export interface PackStockDose {
  key: string;
  drugId: string;
  vaccineName: string;
  doseNo: number;
  plannedDate: string;
}
export interface PackStockRow extends PackStockDose {
  /** Số liều còn dùng được vào ngày của mũi, trước khi trừ gói đang bán. */
  sellable: number;
  short: boolean;
}

/** Các mũi của gói đang bán đến hạn trong số ngày giữ hàng: theo thứ tự ngày, mỗi mũi lấy một liều ở lô hết hạn sớm nhất mà còn hạn vào ngày đó; không còn liều nào thì thiếu. */
export function packStockRows(doses: readonly PackStockDose[], availability: VaccineAvailability): PackStockRow[] {
  const items = new Map(availability.items.map((i) => [i.drugId, { freeLots: i.freeLots, left: i.freeLots.map((l) => ({ ...l })) }]));
  const usable = (expiryDate: string | null, date: string) => expiryDate === null || expiryDate >= date;
  return doses
    .filter((d) => d.plannedDate <= availability.until && items.has(d.drugId))
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.vaccineName.localeCompare(b.vaccineName, 'vi') || a.doseNo - b.doseNo)
    .map((d) => {
      const { freeLots, left } = items.get(d.drugId)!;
      const lot = left.find((l) => l.quantity > 0 && usable(l.expiryDate, d.plannedDate));
      if (lot) lot.quantity -= 1;
      return { ...d, sellable: freeLots.reduce((s, l) => (usable(l.expiryDate, d.plannedDate) ? s + l.quantity : s), 0), short: !lot };
    });
}

export const shortVaccineCount = (rows: readonly PackStockRow[]): number => new Set(rows.filter((r) => r.short).map((r) => r.drugId)).size;

export interface SingleShortage {
  drugId: string;
  /** Câu chính, in đậm. */
  message: string;
  arrivalDate: string | null;
}

/** Sản phẩm tiêm lẻ có số còn bán được ít hơn số mũi đang chỉ định. `availability` là `null` khi không kiểm được tồn: bỏ qua, không cản việc ký. */
export function singleShortages(singles: readonly { drugId: string; name: string }[], availability: VaccineAvailability | null): SingleShortage[] {
  if (!availability) return [];
  const names = new Map(singles.map((s) => [s.drugId, s.name]));
  return availability.items.flatMap((i) => {
    const needed = singles.filter((s) => s.drugId === i.drugId).length;
    if (i.sellable >= needed) return [];
    const name = names.get(i.drugId) || 'Vắc-xin';
    const message = i.stock === 0 ? `${name} đã hết hàng.` : i.sellable === 0 ? `${name} còn ${i.stock} liều, đều đang giữ cho gói đã bán.` : `${name} còn ${i.stock} liều, ${i.stock - i.sellable} liều đang giữ cho gói đã bán.`;
    return [{ drugId: i.drugId, message, arrivalDate: i.arrivalDate }];
  });
}
