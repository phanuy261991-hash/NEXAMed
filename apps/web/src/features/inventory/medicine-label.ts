import type { MedicineLabelItem } from '@nexamed/shared';
import { padSmallQuantity } from '../../shared/format/pad-small-quantity';
import { formatPatientDosePreview } from '../encounter/prescription-dose-preview';
import { formatDrugUsage } from '../encounter/prescription-usage';

/**
 * Ghép chữ lên "Nhãn dán bì thuốc" (docs/DECISIONS.md #267, mockup đã chốt 28/10/2026) từ dữ liệu thô của `GET /inventory/issues/:id/medicine-labels`.
 * Hàm thuần, đặt riêng để test được và dùng chung cho tờ in lẫn bảng xem trước.
 */

export { padSmallQuantity };

/** "05 Gói", "01 Hộp" — đơn vị để trống thì chỉ có số. */
export function formatLabelQuantity(quantity: number, unitName: string | null | undefined): string {
  return `${padSmallQuantity(quantity)} ${unitName ?? ''}`.trim();
}

function compact(text: string): string {
  return text.toLocaleLowerCase('vi-VN').replace(/\s+/g, '');
}

/**
 * Tên thuốc trên nhãn. Thuốc một hoạt chất: máy chủ đã ghép "Panadol (paracetamol) 500mg" (`labelName`). Còn lại ghép tên kèm hoạt chất/hàm lượng: "Zyrtec Sol 60ml (Cetirizin dihydroclorid 1mg/ml)". Phần nào đã nằm sẵn trong tên thuốc (so không phân biệt hoa/thường và khoảng trắng) thì bỏ — tránh in lặp.
 */
export function buildMedicineLabelTitle(item: Pick<MedicineLabelItem, 'drugName' | 'labelName' | 'activeIngredient' | 'concentration'>): string {
  if (item.labelName) return item.labelName;
  const name = item.drugName.trim();
  const haystack = compact(name);
  const details = [item.activeIngredient, item.concentration]
    .map((d) => d?.trim() ?? '')
    .filter((d) => d !== '' && !haystack.includes(compact(d)));
  return details.length > 0 ? `${name} (${details.join(' ')})` : name;
}

/**
 * Câu dặn trên nhãn. "Theo buổi": liều theo buổi (kèm đơn vị liều, vd "Sáng 5 ml, Tối 5 ml") + số ngày, rồi hướng dẫn bác sĩ gõ. "Khi cần" (#267): bác sĩ đã soạn câu dặn đầy đủ nên in đúng câu đó;
 * chưa soạn thì rơi về "Mỗi lần 1,5 gói, khi cần". Hàng không theo đơn không có câu dặn (`null`).
 * Ví dụ: "Sáng 1 viên, Tối 1 viên, 5 ngày. Uống sau ăn." / "Uống 1,5 gói khi sốt cao…".
 * `unitName` = tên đơn vị nhỏ nhất của thuốc ("Viên"), để người bệnh đọc được mỗi lần dùng bao nhiêu.
 */
export function buildMedicineLabelInstruction(
  item: Pick<MedicineLabelItem, 'doseMorning' | 'doseNoon' | 'doseAfternoon' | 'doseEvening' | 'durationDays' | 'doseMode' | 'singleDose' | 'doseUnitName' | 'routeName' | 'usageTiming' | 'instruction'> & { unitName?: string | null },
): string | null {
  const written = item.instruction?.trim() ?? '';
  const usage = formatDrugUsage(item);
  if (item.doseMode === 'AS_NEEDED') {
    // Số ngày dùng tối đa phải tới tay người bệnh (TT 26/2025); câu dặn bác sĩ soạn không có phần này.
    const maxDays = item.durationDays ? `tối đa ${item.durationDays} ngày` : '';
    if (written !== '') return maxDays ? `${/[.!?…]$/.test(usage) ? usage : `${usage}.`} Dùng ${maxDays}.` : usage;
    const dose = (item.singleDose ?? 0) > 0 ? formatPatientDosePreview(item) : 'Khi cần';
    const text = item.routeName ? `${item.routeName} ${dose.charAt(0).toLocaleLowerCase('vi-VN')}${dose.slice(1)}` : dose;
    return `${[text, maxDays].filter((s) => s !== '').join(', ')}.`;
  }
  const doses = formatPatientDosePreview(item);
  const hasDose = doses !== '—';
  const dosePart = hasDose ? `${doses}${item.durationDays ? `, ${item.durationDays} ngày` : ''}` : '';
  if (dosePart && usage) return `${dosePart}. ${usage}`;
  if (dosePart) return `${dosePart}.`;
  return usage !== '' ? usage : null;
}

/** "Lô A123 · HSD 06/2028" — nhiều lô thì nối bằng "; ". Không lô nào thì `null`. */
export function formatLabelLots(batches: MedicineLabelItem['batches']): string | null {
  if (batches.length === 0) return null;
  return batches
    .map((b) => {
      const expiry = b.expiryDate ? `${b.expiryDate.slice(5, 7)}/${b.expiryDate.slice(0, 4)}` : null;
      return `Lô ${b.batchNo}${expiry ? ` · HSD ${expiry}` : ''}`;
    })
    .join('; ');
}
