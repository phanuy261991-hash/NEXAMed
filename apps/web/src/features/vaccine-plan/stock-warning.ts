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
  sellable: number;
  short: boolean;
}

/** Các mũi của gói đang bán đến hạn trong số ngày giữ hàng: mũi thứ k (theo ngày) của một sản phẩm là đủ khi k không vượt số còn bán được. */
export function packStockRows(doses: readonly PackStockDose[], availability: VaccineAvailability): PackStockRow[] {
  const sellable = new Map(availability.items.map((i) => [i.drugId, i.sellable]));
  const used = new Map<string, number>();
  return doses
    .filter((d) => d.plannedDate <= availability.until && sellable.has(d.drugId))
    .sort((a, b) => a.plannedDate.localeCompare(b.plannedDate) || a.vaccineName.localeCompare(b.vaccineName, 'vi') || a.doseNo - b.doseNo)
    .map((d) => {
      const nth = (used.get(d.drugId) ?? 0) + 1;
      used.set(d.drugId, nth);
      return { ...d, sellable: sellable.get(d.drugId)!, short: nth > sellable.get(d.drugId)! };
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
