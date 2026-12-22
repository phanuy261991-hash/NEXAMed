import type { VaccinationAgeGroup, VaccinationDueFilter, VaccinationNotGivenMoney, VaccinationNotGivenReason, VaccinationReaction, VaccinationReportKind } from '@nexamed/shared';
import type { ReportKpiSubTone } from '../../../shared/ui/ReportKpiStrip';
import type { StatusBadgeTone } from '../../../shared/ui/StatusBadge';
import { VACCINATION_NOT_GIVEN_REASON_LABELS } from '../../vaccination-queue/vaccination-labels';

/** Phần THUẦN của trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344): nhãn, tab, định dạng — dùng chung cho màn hình và bản in. Web không import giá trị từ `@nexamed/shared` nên nhãn khai ở đây. */
export const VACCINATION_REPORT_TABS = [
  { id: 'doses', label: 'Mũi đã tiêm' },
  { id: 'register', label: 'Sổ tiêm chi tiết' },
  { id: 'not-given', label: 'Không tiêm và phản ứng' },
  { id: 'packs', label: 'Gói và mũi đến hạn' },
] as const;
export type VaccinationReportTabId = (typeof VACCINATION_REPORT_TABS)[number]['id'];
export const VACCINATION_REPORT_DEFAULT_TAB: VaccinationReportTabId = 'doses';

export function parseVaccinationReportTab(raw: string | null): VaccinationReportTabId {
  return VACCINATION_REPORT_TABS.find((t) => t.id === raw)?.id ?? VACCINATION_REPORT_DEFAULT_TAB;
}

export const AGE_GROUP_LABEL: Record<VaccinationAgeGroup, string> = {
  UNDER_2M: 'Dưới 2 tháng',
  M2_TO_12M: 'Từ 2 đến dưới 12 tháng',
  M12_TO_24M: 'Từ 12 đến dưới 24 tháng',
  Y2_TO_5Y: 'Từ 2 đến 5 tuổi',
  Y6_TO_17Y: 'Từ 6 đến 17 tuổi',
  FROM_18Y: 'Từ 18 tuổi',
};

export interface BadgeSpec {
  label: string;
  tone: StatusBadgeTone;
}

export const KIND_BADGE: Record<VaccinationReportKind, BadgeSpec> = { PACK: { label: 'Trong gói', tone: 'teal' }, SINGLE: { label: 'Tiêm lẻ', tone: 'dark' } };

export const MONEY_BADGE: Record<VaccinationNotGivenMoney, BadgeSpec> = {
  PENDING: { label: 'Chờ hoàn', tone: 'warning' },
  REFUNDED: { label: 'Đã hoàn', tone: 'success' },
  RETURNED_TO_PACK: { label: 'Trả về gói', tone: 'teal' },
  NOT_COLLECTED: { label: 'Chưa thu tiền', tone: 'neutral' },
};

const REACTION_BADGE: Record<VaccinationReaction, BadgeSpec> = {
  NORMAL: { label: 'Bình thường', tone: 'success' },
  MILD: { label: 'Phản ứng nhẹ', tone: 'warning' },
  SEVERE: { label: 'Cần xử lý', tone: 'danger' },
};

/** Badge "Sau tiêm"; `null` = chưa hoàn thành theo dõi. */
export function reactionBadge(reaction: VaccinationReaction | null): BadgeSpec {
  return reaction === null ? { label: 'Đang theo dõi', tone: 'info' } : REACTION_BADGE[reaction];
}

/** Tên dòng ở bảng "Tình trạng sau tiêm" (viết đầy đủ hơn badge). */
export function reactionRowLabel(reaction: VaccinationReaction | null): string {
  return reaction === 'SEVERE' ? 'Phản ứng cần xử lý' : reactionBadge(reaction).label;
}

export const reasonLabel = (reason: VaccinationNotGivenReason): string => VACCINATION_NOT_GIVEN_REASON_LABELS[reason];

export const DUE_FILTER_OPTIONS: ReadonlyArray<{ value: VaccinationDueFilter; label: string }> = [
  { value: 'ALL', label: 'Quá hạn và đến hạn' },
  { value: 'OVERDUE', label: 'Quá hạn' },
  { value: 'UPCOMING', label: 'Đến hạn' },
];

/** "Quá hạn 14 ngày" / "Hôm nay" / "Còn 3 ngày". */
export function dueBadge(daysLeft: number): BadgeSpec {
  if (daysLeft < 0) return { label: `Quá hạn ${-daysLeft} ngày`, tone: 'danger' };
  return { label: daysLeft === 0 ? 'Hôm nay' : `Còn ${daysLeft} ngày`, tone: 'warning' };
}

export const vaccineDose = (name: string, doseNo: number): string => `${name}, mũi ${doseNo}`;

/** Số đếm trong bảng: 0 hiện "–" cho dễ đọc. */
export const countOrDash = (value: number): string => (value === 0 ? '–' : value.toLocaleString('vi-VN'));

/** Tỷ lệ luôn một chữ số lẻ để các dòng thẳng nhau: "5,0%"; `null` → "–". */
export const percentFixed = (value: number | null): string => (value === null ? '–' : `${value.toFixed(1).replace('.', ',')}%`);

/** Dòng phụ của ô "Mũi đã tiêm": so với kỳ liền trước cùng độ dài. */
export function describeDoseChange(changePercent: number | null): { text: string; tone: ReportKpiSubTone | undefined } {
  if (changePercent === null) return { text: 'Kỳ trước chưa có mũi nào', tone: undefined };
  if (changePercent === 0) return { text: 'Không đổi so với kỳ trước', tone: undefined };
  const up = changePercent > 0;
  return { text: `${up ? '▲' : '▼'} ${percentFixed(Math.abs(changePercent))} so với kỳ trước`, tone: up ? 'good' : 'bad' };
}

/** Cộng một cột của danh sách dòng. */
export function sumBy<T>(rows: readonly T[], pick: (row: T) => number): number {
  return rows.reduce((total, row) => total + pick(row), 0);
}
