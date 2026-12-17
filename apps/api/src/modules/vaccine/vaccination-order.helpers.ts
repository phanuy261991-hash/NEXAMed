import { rescheduleVaccinePackDose, type VaccinePackRescheduleItem } from '@nexamed/core';
import type { DoseAgeBound, VaccinationScheduleTag, VaccineIntervalUnit, VaccinePackProduct } from '@nexamed/shared';
import type { VaccineDoseRuleRow } from './vaccine-pack.repository';
import { toDateOnly } from './vaccine-pack-detail';

/** Cột "Theo lịch" của mũi gói (mockup A/J): chưa có ngày dự kiến hoặc đúng hôm nay = đến hạn. */
export function scheduleTagOf(plannedDate: string | null, today: string): VaccinationScheduleTag {
  if (plannedDate === null || plannedDate === today) return 'DUE';
  return plannedDate < today ? 'OVERDUE' : 'EARLY';
}

export function productOf(
  drug: { id: string; name: string; manufacturerCode: string | null; countryOfOrigin: string | null; isActive: boolean },
  prices: ReadonlyMap<string, number | null>,
): VaccinePackProduct {
  return {
    drugId: drug.id,
    name: drug.name,
    manufacturerCode: drug.manufacturerCode,
    countryOfOrigin: drug.countryOfOrigin,
    isActive: drug.isActive,
    unitPrice: prices.get(drug.id) ?? null,
  };
}

/**
 * Mũi nào của gói tiêm được HÔM NAY (#341 lát 4a, chủ dự án chốt 17/12/2026: tiêm sớm hơn ngày dự kiến được nếu đủ tuổi tối thiểu và khoảng cách với mũi trước — cùng
 * luật "Đổi ngày"). Trả `itemId → null` (tiêm được) hoặc ngày sớm nhất `YYYY-MM-DD`.
 */
export function packDoseEligibility(
  pack: { patientDob: Date; expiresOn: Date | null; items: readonly { id: string; vaccineId: string; doseNo: number; plannedDate: Date | null; plannedDateIsManual: boolean }[] },
  rules: readonly VaccineDoseRuleRow[],
  today: string,
): Map<string, string | null> {
  const ruleOf = new Map(rules.map((r) => [`${r.vaccineId}#${r.doseNo}`, r]));
  const items: VaccinePackRescheduleItem[] = pack.items.map((item) => {
    const rule = ruleOf.get(`${item.vaccineId}#${item.doseNo}`);
    return {
      key: item.id,
      vaccineId: item.vaccineId,
      doseNo: item.doseNo,
      minAge: rule ? { value: rule.minAgeValue, unit: rule.minAgeUnit as DoseAgeBound['unit'] } : null,
      minInterval: rule?.minIntervalValue != null && rule.minIntervalUnit != null ? { value: rule.minIntervalValue, unit: rule.minIntervalUnit as VaccineIntervalUnit } : null,
      date: item.plannedDate ? toDateOnly(item.plannedDate) : today,
      isManual: item.plannedDateIsManual,
    };
  });
  const dob = toDateOnly(pack.patientDob);
  const out = new Map<string, string | null>();
  for (const item of items) {
    // Hạn dùng gói không xét ở đây (gói hết hạn đã bị lọc); mũi sau bị lùi quá hạn không chặn tiêm hôm nay.
    const result = rescheduleVaccinePackDose({ dob, today, expiresOn: null, items, targetKey: item.key, newDate: today });
    out.set(item.key, !result.ok && result.reason === 'TOO_EARLY' ? result.earliest : null);
  }
  return out;
}

/** `YYYY-MM-DD` → `dd/mm/yyyy` cho thông báo. */
export const vnDate = (date: string): string => date.split('-').reverse().join('/');
