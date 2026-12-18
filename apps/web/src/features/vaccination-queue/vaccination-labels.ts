import type { RoomKind, VaccinationNextDoseStatus, VaccinationNotGivenReason, VaccinationReaction, VaccinationSite } from '@nexamed/shared';

/** Nhãn tiếng Việt cho các enum của Hàng đợi tiêm / Ghi mũi tiêm (docs/DECISIONS.md #341 lát 4b). Web chỉ import KIỂU từ shared nên nhãn khai ở đây. */
export const ROOM_KIND_LABELS: Record<RoomKind, string> = { EXAM: 'Phòng khám', VACCINATION: 'Phòng tiêm' };

export const VACCINATION_SITE_LABELS: Record<VaccinationSite, string> = {
  THIGH_LEFT: 'Đùi trái',
  THIGH_RIGHT: 'Đùi phải',
  ARM_LEFT: 'Cánh tay trái',
  ARM_RIGHT: 'Cánh tay phải',
  BUTTOCK_LEFT: 'Mông trái',
  BUTTOCK_RIGHT: 'Mông phải',
  ORAL: 'Uống',
  NASAL: 'Nhỏ mũi',
  OTHER: 'Khác',
};

export const VACCINATION_NOT_GIVEN_REASON_LABELS: Record<VaccinationNotGivenReason, string> = {
  FEVER: 'Sốt',
  REFUSED: 'Người nhà từ chối',
  POSTPONED: 'Hoãn',
  OTHER: 'Khác',
};

/** Tình trạng sau tiêm (lát 4c, mockup D/M). */
export const VACCINATION_REACTION_LABELS: Record<VaccinationReaction, string> = { NORMAL: 'Bình thường', MILD: 'Phản ứng nhẹ', SEVERE: 'Phản ứng cần xử lý' };

/** Tình trạng mũi kế tiếp ở sổ tiêm (lát 4c, mockup 1). */
export const NEXT_DOSE_STATUS_BADGE: Record<VaccinationNextDoseStatus, { label: string; tone: 'warning' | 'danger' | 'info' | 'neutral' }> = {
  DUE: { label: 'Đến hạn', tone: 'warning' },
  OVERDUE: { label: 'Quá hạn', tone: 'danger' },
  SOON: { label: 'Sắp đến', tone: 'info' },
  LATER: { label: 'Chưa đến', tone: 'neutral' },
};
