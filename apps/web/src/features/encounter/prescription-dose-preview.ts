import type { DoseMode } from '@nexamed/shared';
import { padSmallQuantity } from '../../shared/format/pad-small-quantity';

/**
 * Bản sao THUẦN CLIENT của `computePrescriptionQuantity`/`formatDoseSummary`/`formatDoseAmount`
 * (`packages/shared/src/prescription.ts`) — khai lại tại đây thay vì import từ `@nexamed/shared` vì
 * Rollup không dò được các export hàm thuần này qua `__exportStar` lúc `vite build` (dù `tsc`/Node
 * thấy đúng), cùng lỗi bundler đã gặp nhiều lần trong dự án (docs/DECISIONS.md #032/#091/#114). Số
 * lượng THẬT lúc lưu luôn do backend tính lại — các hàm này chỉ dùng để xem trước/hiển thị ở web.
 * Sửa logic ở bản gốc thì PHẢI sửa lại y hệt ở đây.
 *
 * Liều lẻ (#241, #334): lưới 1/20 đơn vị liều (¼ cho viên, 0,1 cho thuốc nước mL), mọi phép cộng/nhân đi qua SỐ NGUYÊN theo đơn vị 1/20.
 */

/** Số nấc của một đơn vị liều — khớp `DOSE_GRID` ở shared. */
export const DOSE_GRID_PREVIEW = 20;
export interface PrescriptionDosePeriodsPreview {
  doseMorning: number;
  doseNoon: number;
  doseAfternoon: number;
  doseEvening: number;
}

/** Liều → số nguyên đơn vị 1/20 (1 đơn vị liều = 20). */
export function doseToUnitsPreview(dose: number): number {
  return Math.round(dose * DOSE_GRID_PREVIEW);
}

/** Tổng theo đơn vị 1/20 (số nguyên) trước khi làm tròn. */
export function computePrescriptionExactUnitsPreview(periods: PrescriptionDosePeriodsPreview, durationDays: number): number {
  const perDay =
    doseToUnitsPreview(periods.doseMorning) +
    doseToUnitsPreview(periods.doseNoon) +
    doseToUnitsPreview(periods.doseAfternoon) +
    doseToUnitsPreview(periods.doseEvening);
  return perDay * durationDays;
}

/** Bao nhiêu "1/20 đơn vị liều" thì tròn 1 đơn vị nhỏ nhất — khớp `unitsPerBaseUnit` ở shared (viên/gói = 20; dung dịch 60 ml/Hộp = 1200). */
export function unitsPerBaseUnitPreview(dosePerBaseUnit?: number | null): number {
  return dosePerBaseUnit && dosePerBaseUnit > 0 ? Math.max(1, Math.round(dosePerBaseUnit * DOSE_GRID_PREVIEW)) : DOSE_GRID_PREVIEW;
}

/** Tổng số nguyên đã LÀM TRÒN LÊN — khớp `computePrescriptionQuantity` ở backend. */
export function computePrescriptionQuantityPreview(periods: PrescriptionDosePeriodsPreview, durationDays: number, dosePerBaseUnit?: number | null): number {
  return Math.ceil(computePrescriptionExactUnitsPreview(periods, durationDays) / unitsPerBaseUnitPreview(dosePerBaseUnit));
}

/** Liều một buổi dạng đọc được: 0,5 → "½", 1,5 → "1½", 2 → "2", 0,25 → "¼". */
export function formatDoseAmountPreview(dose: number): string {
  const units = doseToUnitsPreview(dose);
  // Không nằm trên lưới ¼ (liều 0,1 của thuốc nước): hiện số thập phân. Khớp `formatDoseAmount` ở shared.
  if (units % 5 !== 0) return formatDoseDecimalPreview(dose);
  const whole = Math.floor(units / DOSE_GRID_PREVIEW);
  const frac = ['', '¼', '½', '¾'][(units % DOSE_GRID_PREVIEW) / 5] ?? '';
  if (whole === 0 && frac === '') return '0';
  return `${whole > 0 ? whole : ''}${frac}`;
}

/** Liều dạng số thập phân kiểu Việt cho đơn vị liều không phải viên (ml...): 2.5 → "2,5". Khớp `formatDoseDecimal` ở shared. */
export function formatDoseDecimalPreview(dose: number): string {
  return String(Math.round(dose * 100) / 100).replace('.', ',');
}

/** Liều mỗi lần của kiểu "Khi cần" → chữ trong ô nhập (`null` = dòng "Theo buổi" → ô trống). */
export function singleDoseText(value: number | null): string {
  return value === null ? '' : formatDoseDecimalPreview(value);
}

export function formatDoseSummaryPreview(periods: PrescriptionDosePeriodsPreview, doseUnit?: string | null): string {
  const amount = doseUnit ? formatDoseDecimalPreview : formatDoseAmountPreview;
  const suffix = doseUnit ? ` ${doseUnit}` : '';
  const parts: string[] = [];
  if (periods.doseMorning > 0) parts.push(`Sáng ${amount(periods.doseMorning)}${suffix}`);
  if (periods.doseNoon > 0) parts.push(`Trưa ${amount(periods.doseNoon)}${suffix}`);
  if (periods.doseAfternoon > 0) parts.push(`Chiều ${amount(periods.doseAfternoon)}${suffix}`);
  if (periods.doseEvening > 0) parts.push(`Tối ${amount(periods.doseEvening)}${suffix}`);
  return parts.length > 0 ? parts.join(' - ') : '—';
}

/** Cột "Liều dùng" cho nơi chỉ đọc — khớp `formatPrescriptionDose` ở shared ("Sáng 5 ml - Tối 5 ml" / "Mỗi lần 1,5 gói, khi cần"). */
export function formatPrescriptionDosePreview(
  item: PrescriptionDosePeriodsPreview & { doseMode?: 'SCHEDULED' | 'AS_NEEDED' | null; singleDose?: number | null; doseUnitName?: string | null; unitName?: string | null },
): string {
  if (item.doseMode === 'AS_NEEDED') {
    const dose = item.singleDose ?? 0;
    if (dose <= 0) return 'Khi cần';
    const unit = item.doseUnitName ?? item.unitName?.trim().toLocaleLowerCase('vi-VN') ?? '';
    return `Mỗi lần ${formatDoseDecimalPreview(dose)}${unit ? ` ${unit}` : ''}, khi cần`;
  }
  return formatDoseSummaryPreview(item, item.doseUnitName);
}

/** Cột "Số ngày" trên đơn in và bảng đơn đã ký: hai chữ số, dòng "Khi cần" ghi "tối đa 03" (TT 26/2025). */
export function formatDurationPreview(item: { durationDays: number | null; doseMode?: DoseMode | null }): string {
  if (item.durationDays === null) return '—';
  const days = padSmallQuantity(item.durationDays);
  return item.doseMode === 'AS_NEEDED' ? `tối đa ${days}` : days;
}

/**
 * Khớp `formatPatientDose` ở shared. Liều ghi cho NGƯỜI BỆNH đọc trên đơn in, bệnh án, nhãn thuốc và bảng đơn đã ký: mỗi buổi kèm đơn vị, "Sáng 1 viên, Tối ½ viên" (TT 26/2025: ghi rõ liều mỗi lần).
 * Khác `formatPrescriptionDosePreview` (chuỗi gọn, dùng ở gói liên thông, nhật ký) ở đơn vị và dấu phẩy. Không biết đơn vị thì chỉ ghi số.
 */
export function formatPatientDosePreview(item: Parameters<typeof formatPrescriptionDosePreview>[0]): string {
  // "Giọt" → "giọt"; giữ nguyên ký hiệu như "ml", "IU".
  const doseUnitName = item.doseUnitName?.replace(/^\p{Lu}(?=\p{Ll})/u, (c) => c.toLocaleLowerCase('vi-VN'));
  if (item.doseMode === 'AS_NEEDED') return formatPrescriptionDosePreview({ ...item, doseUnitName });
  const unit = doseUnitName ?? item.unitName?.trim().toLocaleLowerCase('vi-VN') ?? '';
  const amount = item.doseUnitName ? formatDoseDecimalPreview : formatDoseAmountPreview;
  const periods: Array<[string, number]> = [
    ['Sáng', item.doseMorning],
    ['Trưa', item.doseNoon],
    ['Chiều', item.doseAfternoon],
    ['Tối', item.doseEvening],
  ];
  const parts = periods.filter(([, dose]) => dose > 0).map(([label, dose]) => `${label} ${amount(dose)} ${unit}`.trim());
  return parts.length > 0 ? parts.join(', ') : '—';
}

/** Có liều lẻ (không phải số nguyên viên) ở ít nhất một buổi. */
export function hasFractionalDosePreview(periods: PrescriptionDosePeriodsPreview): boolean {
  return [periods.doseMorning, periods.doseNoon, periods.doseAfternoon, periods.doseEvening].some((d) => doseToUnitsPreview(d) % DOSE_GRID_PREVIEW !== 0);
}

/** Số thập phân kiểu Việt cho tổng lẻ: 10 → "2,5". */
export function formatUnitTotalVi(units: number): string {
  return String(Math.round((units / DOSE_GRID_PREVIEW) * 100) / 100).replace('.', ',');
}

const GLYPH_VALUE: Record<string, number> = { '¼': 0.25, '½': 0.5, '¾': 0.75 };

function isMultipleOfPreview(dose: number, step: number): boolean {
  return Math.abs(dose / step - Math.round(dose / step)) < 1e-9;
}

/** Liều có nằm trên lưới của thuốc không — khớp `isDoseOnDrugGrid` ở shared: ¼ luôn hợp lệ, bước 0,1 nhận thêm bội của 0,1. */
export function isDoseOnDrugGridPreview(dose: number, doseStep?: number | null): boolean {
  return isMultipleOfPreview(dose, 0.25) || (doseStep === 0.1 && isMultipleOfPreview(dose, 0.1));
}

/**
 * Đọc liều người dùng gõ: `0,5` / `0.5` / `1/2` / `1 1/2` / `½` / `1½` (thuốc bước 0,1 nhận thêm `0,1`, `2,3`...). Trả `''` nếu để trống, `null` nếu không hợp lệ
 * (không nằm trên lưới của thuốc hoặc sai định dạng) — nơi gọi quay về giá trị cũ.
 */
export function parseDoseInput(text: string, doseStep?: number | null): number | '' | null {
  const t = text.trim().replace(',', '.');
  if (t === '') return '';
  let value: number;
  let m: RegExpMatchArray | null;
  if ((m = t.match(/^(\d+)?\s*([¼½¾])$/))) {
    value = (m[1] ? Number(m[1]) : 0) + (GLYPH_VALUE[m[2]!] ?? 0);
  } else if ((m = t.match(/^(?:(\d+)\s+)?(\d+)\s*\/\s*(\d+)$/))) {
    if (Number(m[3]) === 0) return null;
    value = (m[1] ? Number(m[1]) : 0) + Number(m[2]) / Number(m[3]);
  } else if (/^\d*\.?\d+$/.test(t)) {
    value = parseFloat(t);
  } else {
    return null;
  }
  if (!Number.isFinite(value) || value > 99.75) return null;
  return isDoseOnDrugGridPreview(value, doseStep) ? value : null;
}
