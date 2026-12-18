import type { DoseAgeBound, VaccinationNextDoseStatus, VaccineInterval } from '@nexamed/shared';
import { addAge } from '../prescription/dose-check';
import { addVaccineInterval } from './vaccine-pack';

/**
 * "Mũi kế tiếp" ở sổ tiêm của bệnh nhân (docs/DECISIONS.md #341 lát 4c, chủ dự án chốt 18/12/2026) — logic thuần, chỉ GỢI Ý theo lịch của
 * danh mục vắc-xin; bác sĩ quyết định tiêm. Ngày dạng `YYYY-MM-DD` theo giờ Việt Nam.
 */

export interface NextDoseVaccineInput {
  vaccineId: string;
  vaccineName: string;
  doses: readonly { doseNo: number; minAge: DoseAgeBound; recommendedAge: DoseAgeBound | null; minInterval: VaccineInterval | null }[];
}

export interface NextDoseRecordInput {
  vaccineId: string;
  doseNo: number;
  /** Ngày tiêm `YYYY-MM-DD`. */
  date: string;
}

export interface SuggestedNextDose {
  vaccineId: string;
  vaccineName: string;
  doseNo: number;
  doseCount: number;
  fromDate: string;
  basis: 'MIN_AGE' | 'INTERVAL';
  minAge: DoseAgeBound;
  minInterval: VaccineInterval | null;
  previousDoseNo: number | null;
  status: VaccinationNextDoseStatus;
}

const STATUS_ORDER: Record<VaccinationNextDoseStatus, number> = { OVERDUE: 0, DUE: 1, SOON: 2, LATER: 3 };

/**
 * Mỗi vắc-xin có lịch mũi: đã tiêm ít nhất một mũi → mũi sau mũi cao nhất đã tiêm (nếu lịch còn); chưa tiêm mũi nào → mũi 1, chỉ khi đã/sắp
 * đến tuổi tối thiểu (trong `soonDays` ngày). Ngày sớm nhất = muộn nhất của (ngày sinh + tuổi tối thiểu, mũi trước + khoảng cách tối thiểu).
 * Đến hạn: hôm nay ≥ ngày sớm nhất; Quá hạn: đã đến hạn và quá tuổi khuyến nghị; Sắp đến: trong `soonDays` ngày; còn lại: Chưa đến.
 */
export function suggestNextVaccineDoses(input: {
  dob: string;
  today: string;
  soonDays: number;
  vaccines: readonly NextDoseVaccineInput[];
  records: readonly NextDoseRecordInput[];
}): SuggestedNextDose[] {
  const soonLimit = addAge(input.today, { value: input.soonDays, unit: 'DAY' });
  const result: SuggestedNextDose[] = [];
  for (const vaccine of input.vaccines) {
    if (vaccine.doses.length === 0) continue;
    const doses = [...vaccine.doses].sort((a, b) => a.doseNo - b.doseNo);
    const given = input.records.filter((r) => r.vaccineId === vaccine.vaccineId);
    const last = given.reduce<NextDoseRecordInput | null>(
      (best, r) => (!best || r.doseNo > best.doseNo || (r.doseNo === best.doseNo && r.date > best.date) ? r : best),
      null,
    );
    const dose = last ? doses.find((d) => d.doseNo > last.doseNo) : doses[0];
    if (!dose) continue;

    const ageDate = addAge(input.dob, dose.minAge);
    const intervalDate = last && dose.minInterval ? addVaccineInterval(last.date, dose.minInterval) : null;
    const byInterval = intervalDate !== null && intervalDate >= ageDate;
    const fromDate = byInterval && intervalDate ? intervalDate : ageDate;
    const recommendedDate = dose.recommendedAge ? addAge(input.dob, dose.recommendedAge) : null;

    let status: VaccinationNextDoseStatus;
    if (input.today >= fromDate) status = recommendedDate && input.today > recommendedDate ? 'OVERDUE' : 'DUE';
    else if (fromDate <= soonLimit) status = 'SOON';
    else if (last) status = 'LATER';
    else continue;

    result.push({
      vaccineId: vaccine.vaccineId,
      vaccineName: vaccine.vaccineName,
      doseNo: dose.doseNo,
      doseCount: doses.length,
      fromDate,
      basis: byInterval ? 'INTERVAL' : 'MIN_AGE',
      minAge: dose.minAge,
      minInterval: dose.minInterval,
      previousDoseNo: last ? last.doseNo : null,
      status,
    });
  }
  return result.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.fromDate.localeCompare(b.fromDate) || a.vaccineName.localeCompare(b.vaccineName, 'vi'));
}
