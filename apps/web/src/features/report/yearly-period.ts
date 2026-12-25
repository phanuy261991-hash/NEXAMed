import type { PeriodKind } from './report-period';

/** Kỳ của các báo cáo xem theo năm (Mùa bệnh, Tỷ lệ quay lại; #352). */
export const YEARLY_PERIOD_KINDS: readonly PeriodKind[] = ['year', 'lastYear', 'last12Months', 'custom'];
export const YEARLY_PERIOD_LABELS: Partial<Record<PeriodKind, string>> = { year: 'Năm nay' };
/** Đủ rộng để bốn nút kỳ nằm trên một dòng. */
export const YEARLY_FILTER_WIDTH = 490;
