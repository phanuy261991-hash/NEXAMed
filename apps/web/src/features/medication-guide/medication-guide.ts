import type { MedicationGuide, MedicationGuideItem } from '@nexamed/shared';
import { ageInYears, formatAgeLabel } from '../../shared/format/age';
import { formatWeightKg } from '../../shared/format/weight';
import { formatDateStringVi, vietnameseWeekdayLabel } from '../encounter/follow-up-date';
import { formatDrugUsage } from '../encounter/prescription-usage';
import { formatDoseAmountPreview, formatDoseDecimalPreview } from '../encounter/prescription-dose-preview';

/** Ghép chữ lên "Phiếu hướng dẫn dùng thuốc" (docs/DECISIONS.md #351). Hàm thuần: mọi liều, số ngày, cách dùng lấy nguyên từ đơn đã ký, không suy diễn thêm. */

/** Dưới 16 tuổi thì phiếu ghi "Bé", còn lại "Bệnh nhân" (chủ dự án chốt). */
const CHILD_UNDER_YEARS = 16;

export const GUIDE_PERIODS = ['Sáng', 'Trưa', 'Chiều', 'Tối'] as const;

export interface GuideScheduledDrug {
  id: string;
  no: number;
  name: string;
  days: number | null;
  /** Liều từng buổi theo thứ tự `GUIDE_PERIODS`, `null` = buổi không dùng. Cả mảng `null` khi đơn không ghi liều buổi nào. */
  doses: (string | null)[] | null;
  instruction: string | null;
}

export interface GuideAsNeededDrug {
  id: string;
  no: number;
  name: string;
  /** Số ngày dùng tối đa; `null` với đơn cũ chưa ghi. */
  maxDays: number | null;
  dose: string | null;
  instruction: string | null;
}

export interface GuideText {
  isChild: boolean;
  /** ", 14 tháng, 9,8 kg" ghép sau tên bệnh nhân. */
  ageText: string;
  weightText: string | null;
  dateText: string;
  followUpText: string | null;
  scheduled: GuideScheduledDrug[];
  asNeeded: GuideAsNeededDrug[];
}

/** "Giọt" trong danh mục đứng sau con số thì viết thường; ký hiệu như "mL", "IU" giữ nguyên. */
function midSentence(unit: string): string {
  return /^\p{Lu}\P{Lu}+$/u.test(unit) ? unit.toLocaleLowerCase('vi-VN') : unit;
}

/** "5 ml", "½ viên". Đơn vị liều chụp trên đơn thì viết số thập phân, còn lại (viên, gói) viết phân số như trên đơn. */
function doseText(dose: number, item: MedicationGuideItem, unitName: (code: string) => string): string {
  if (item.doseUnitName) return `${formatDoseDecimalPreview(dose)} ${midSentence(item.doseUnitName)}`;
  const unit = item.unitCode ? unitName(item.unitCode).trim().toLocaleLowerCase('vi-VN') : '';
  return `${formatDoseAmountPreview(dose)} ${unit}`.trim();
}

export function buildGuideText(guide: MedicationGuide, unitName: (code: string) => string): GuideText {
  const signedAt = new Date(guide.signedAt);
  const weight = formatWeightKg(guide.weightGram, 10);
  // Đánh số liền: thuốc uống theo buổi trước, thuốc chỉ dùng khi cần sau.
  const scheduled = guide.items.filter((i) => i.doseMode !== 'AS_NEEDED');
  const asNeeded = guide.items.filter((i) => i.doseMode === 'AS_NEEDED');
  return {
    isChild: (ageInYears(guide.patientDob, signedAt) ?? CHILD_UNDER_YEARS) < CHILD_UNDER_YEARS,
    ageText: formatAgeLabel(guide.patientDob, signedAt),
    weightText: weight === null ? null : `${weight} kg`,
    dateText: signedAt.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric' }),
    followUpText: guide.followUpDate ? `${vietnameseWeekdayLabel(guide.followUpDate)}, ${formatDateStringVi(guide.followUpDate)}` : null,
    scheduled: scheduled.map((item, index) => {
      const doses = [item.doseMorning, item.doseNoon, item.doseAfternoon, item.doseEvening].map((dose) => (dose > 0 ? doseText(dose, item, unitName) : null));
      return {
        id: item.id,
        no: index + 1,
        name: item.patientName,
        days: item.durationDays,
        doses: doses.some((d) => d !== null) ? doses : null,
        instruction: formatDrugUsage(item) || null,
      };
    }),
    asNeeded: asNeeded.map((item, index) => ({
      id: item.id,
      no: scheduled.length + index + 1,
      name: item.patientName,
      maxDays: item.durationDays,
      dose: item.singleDose !== null && item.singleDose > 0 ? doseText(item.singleDose, item, unitName) : null,
      instruction: formatDrugUsage(item) || null,
    })),
  };
}
