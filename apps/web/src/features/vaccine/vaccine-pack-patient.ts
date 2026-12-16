import type { PatientVaccinePack } from '@nexamed/shared';
import type { StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { addDaysVn } from './vaccine-pack-sale-form';

/** Trạng thái một gói ở hồ sơ bệnh nhân (docs/DECISIONS.md #341 lát 3b mục 5b): chờ thu · đang dùng (đã thu, còn hạn) · hết hạn · đã hoàn. */
export type PatientPackState = 'PENDING' | 'ACTIVE' | 'EXPIRED' | 'REFUNDED';

export function patientPackState(pack: Pick<PatientVaccinePack, 'status' | 'expiresOn'>, today: string): PatientPackState {
  if (pack.status === 'PENDING_PAYMENT') return 'PENDING';
  if (pack.status === 'REFUNDED') return 'REFUNDED';
  return pack.expiresOn !== null && pack.expiresOn < today ? 'EXPIRED' : 'ACTIVE';
}

export const PACK_STATE_BADGE: Record<PatientPackState, { label: string; tone: StatusBadgeTone }> = {
  PENDING: { label: 'Chờ thu', tone: 'warning' },
  ACTIVE: { label: 'Đã thu đủ', tone: 'success' },
  EXPIRED: { label: 'Hết hạn', tone: 'neutral' },
  REFUNDED: { label: 'Đã hoàn tiền', tone: 'info' },
};

/** Gói đang dùng + chờ thu hiện trên cùng; hết hạn / đã hoàn vào mục thu gọn "Gói đã kết thúc". Giữ thứ tự máy chủ trả (mới chốt trước). */
export function splitPatientPacks<T extends Pick<PatientVaccinePack, 'status' | 'expiresOn'>>(packs: readonly T[], today: string): { current: T[]; ended: T[] } {
  const current: T[] = [];
  const ended: T[] = [];
  for (const pack of packs) {
    const state = patientPackState(pack, today);
    (state === 'PENDING' || state === 'ACTIVE' ? current : ended).push(pack);
  }
  return { current, ended };
}

/** Số ngày trước hạn tính là "Sắp đến". */
export const DOSE_SOON_DAYS = 7;

export type DoseState = 'PLANNED' | 'SOON' | 'OVERDUE';

/** Tình trạng một mũi chưa tiêm theo ngày dự kiến (lát này chưa ghi mũi tiêm nên chưa có "Đã tiêm"/"Đang theo dõi"). */
export function doseState(plannedDate: string, today: string): DoseState {
  if (plannedDate < today) return 'OVERDUE';
  return plannedDate <= addDaysVn(`${today}T00:00:00+07:00`, DOSE_SOON_DAYS) ? 'SOON' : 'PLANNED';
}

export const DOSE_STATE_BADGE: Record<DoseState, { label: string; tone: StatusBadgeTone }> = {
  PLANNED: { label: 'Dự kiến', tone: 'neutral' },
  SOON: { label: 'Sắp đến', tone: 'warning' },
  OVERDUE: { label: 'Quá hẹn', tone: 'danger' },
};
