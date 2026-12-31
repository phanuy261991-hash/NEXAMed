import type { ObgynPregnancyListKind, ObgynPregnancyRow, ObgynProcedureKind, ObgynScreeningOverdueRow } from '@nexamed/shared';
import { formatDay, formatGestationalAge } from '../../care-episode/pregnancy-view';

/** Phần thuần của trang báo cáo "Sản phụ khoa" (docs/DECISIONS.md #370), dùng chung cho màn hình và bản in. */
export const OBGYN_REPORT_TABS = [
  { id: 'pregnancies', label: 'Thai phụ' },
  { id: 'quality', label: 'Chất lượng theo dõi' },
  { id: 'gynecology', label: 'Phụ khoa' },
  { id: 'packs', label: 'Gói thai sản' },
] as const;
export type ObgynReportTabId = (typeof OBGYN_REPORT_TABS)[number]['id'];

/** Gói thai sản có số tiền: thiếu quyền xem doanh thu thì không có tab này. */
export const obgynReportTabs = (canSeeMoney: boolean) => OBGYN_REPORT_TABS.filter((t) => canSeeMoney || t.id !== 'packs');
export const parseObgynReportTab = (raw: string | null, canSeeMoney: boolean): ObgynReportTabId => obgynReportTabs(canSeeMoney).find((t) => t.id === raw)?.id ?? 'pregnancies';

/** Khai lại từ `packages/shared` (web chỉ import kiểu); `obgyn-drift.spec.ts` giữ khớp. */
export const OBGYN_PROCEDURE_LABELS: Record<ObgynProcedureKind, string> = {
  IUD_INSERT: 'Đặt vòng',
  IUD_REMOVE: 'Tháo vòng',
  IMPLANT_INSERT: 'Cấy que',
  IMPLANT_REMOVE: 'Tháo que',
  COLPOSCOPY: 'Soi, sinh thiết',
  CERVICAL_TREATMENT: 'Điều trị cổ tử cung',
  OTHER: 'Thủ thuật khác',
  INJECTION: 'Tiêm thuốc tránh thai',
};

export interface PregnancyListTarget {
  kind: ObgynPregnancyListKind;
  /** Tháng dự sinh, `NONE` = chưa có ngày dự sinh; vắng = mọi tháng. */
  month?: string;
}
const LIST_TITLES: Record<ObgynPregnancyListKind, string> = { ALL: 'Thai phụ đang theo dõi', HIGH_RISK: 'Thai phụ nguy cơ cao', OVERDUE: 'Quá hẹn khám thai', DUE_SOON: 'Dự sinh trong 30 ngày' };
export const monthText = (month: string | null): string => (month === null || month === 'NONE' ? 'Chưa có ngày dự sinh' : `${month.slice(5)}/${month.slice(0, 4)}`);
export const listTitle = ({ kind, month }: PregnancyListTarget): string => LIST_TITLES[kind] + (month === undefined ? '' : month === 'NONE' ? ', chưa có ngày dự sinh' : `, dự sinh ${monthText(month)}`);

export const percentText = (part: number, whole: number): string => (whole === 0 ? '–' : `${Math.round((part / whole) * 100)}%`);
export const partText = (part: number, whole: number): string => (whole === 0 ? '–' : `${part} trên ${whole}`);
export const partPercentText = (part: number, whole: number): string => (whole === 0 ? '–' : `${partText(part, whole)} (${percentText(part, whole)})`);

const optionalDay = (d: string | null): string => (d === null ? '–' : formatDay(d));
export const gestationText = (r: Pick<ObgynPregnancyRow, 'gestationalDays'>): string => (r.gestationalDays === null ? 'Chưa rõ' : formatGestationalAge(r.gestationalDays));
export const overdueText = (days: number): string => (days > 0 ? `${days} ngày` : '–');

type Texts<T> = readonly { header: string; text: (row: T) => string; right?: boolean }[];
/** Cột của hai danh sách mở ra; cột đầu (tên và mã) vẽ riêng ở màn hình. */
export const PREGNANCY_LIST_COLUMNS: Texts<ObgynPregnancyRow> = [
  { header: 'Người bệnh', text: (r) => `${r.patientName}\n${r.patientCode}` },
  { header: 'Điện thoại', text: (r) => r.phone },
  { header: 'Tuổi thai', text: gestationText },
  { header: 'Dự sinh', text: (r) => optionalDay(r.dueOn) },
  { header: 'Nguy cơ', text: (r) => (r.highRisk ? 'Cao' : '') },
  { header: 'Hẹn gần nhất', text: (r) => optionalDay(r.plannedOn) },
  { header: 'Quá hẹn', text: (r) => overdueText(r.overdueDays), right: true },
];
export const overdueListColumns = (methodLabels: Record<ObgynScreeningOverdueRow['method'], string>): Texts<ObgynScreeningOverdueRow> => [
  { header: 'Người bệnh', text: (r) => `${r.patientName}\n${r.patientCode}` },
  { header: 'Điện thoại', text: (r) => r.phone },
  { header: 'Lần gần nhất', text: (r) => methodLabels[r.method] },
  { header: 'Ngày làm', text: (r) => formatDay(r.performedOn) },
  { header: 'Ngày cần hẹn', text: (r) => formatDay(r.dueOn) },
  { header: 'Quá hạn', text: (r) => overdueText(r.overdueDays), right: true },
];
export const withBranchColumn = <T extends { branchName: string }>(columns: Texts<T>, branchCount: number): Texts<T> => (branchCount > 1 ? [...columns, { header: 'Chi nhánh', text: (r) => r.branchName }] : columns);
