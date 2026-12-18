import type { VaccinationBookRecord, VaccinationNextDose } from '@nexamed/shared';
import { formatDobDisplay } from '../../shared/format/date';

/** Định dạng thuần cho sổ tiêm / theo dõi sau tiêm (docs/DECISIONS.md #341 lát 4c). */

/** Số phút đã theo dõi (làm tròn xuống), không âm. */
export function observedMinutes(administeredAt: string, at: string | number): number {
  const end = typeof at === 'number' ? at : new Date(at).getTime();
  return Math.max(0, Math.floor((end - new Date(administeredAt).getTime()) / 60_000));
}

/** Số phút còn lại tới khi đủ thời gian theo dõi (làm tròn lên), 0 khi đã đủ. */
export function remainingMinutes(administeredAt: string, observationMinutes: number, nowMs: number): number {
  const due = new Date(administeredAt).getTime() + observationMinutes * 60_000;
  return Math.max(0, Math.ceil((due - nowMs) / 60_000));
}

const AGE_UNIT: Record<string, string> = { DAY: 'ngày', MONTH: 'tháng', YEAR: 'tuổi' };
const INTERVAL_UNIT: Record<string, string> = { DAY: 'ngày', WEEK: 'tuần', MONTH: 'tháng' };

/** Cột "Từ ngày (tối thiểu)" của mũi kế tiếp — mockup 1: "12/12/2026 (cách mũi 1 từ 4 tuần)", "Từ 9 tháng tuổi (30/12/2026)". */
export function nextDoseFromText(d: VaccinationNextDose): { main: string; sub: string | null } {
  if (d.basis === 'INTERVAL' && d.minInterval && d.previousDoseNo !== null) {
    return { main: formatDobDisplay(d.fromDate), sub: `cách mũi ${d.previousDoseNo} từ ${d.minInterval.value} ${INTERVAL_UNIT[d.minInterval.unit] ?? ''}`.trim() };
  }
  const age = d.minAge.value === 0 ? 'Từ sơ sinh' : d.minAge.unit === 'YEAR' ? `Từ ${d.minAge.value} tuổi` : `Từ ${d.minAge.value} ${AGE_UNIT[d.minAge.unit] ?? ''} tuổi`;
  return { main: age, sub: formatDobDisplay(d.fromDate) };
}

/** Cột "Nơi tiêm" của sổ: phòng — chi nhánh, hoặc "Nơi khác (ghi tay): …". */
export function bookPlaceText(r: VaccinationBookRecord, multiBranch: boolean): string {
  if (r.source === 'EXTERNAL') return `Nơi khác (ghi tay): ${r.externalPlace ?? ''}`;
  return [r.roomName, multiBranch ? r.branchName : null].filter(Boolean).join(' — ') || '—';
}

/** Người thực hiện: điều dưỡng tiêm (tại phòng khám); mũi nơi khác không có (người ghi sổ xem ở "Xem"). */
export function bookPerformerText(r: VaccinationBookRecord): string {
  return r.source === 'CLINIC' ? (r.nurseName ?? '—') : '—';
}
