import type { ReportAgeGroup } from '@nexamed/shared';

/**
 * Nhóm tuổi lọc báo cáo (docs/DECISIONS.md #352), tuổi tính tại ngày khám. Web không import giá trị từ `@nexamed/shared` nên khai lại nhãn; `report-age-group-drift.spec.ts` ở API giữ hai bản khớp.
 */
export const REPORT_AGE_GROUP_LABEL: Record<ReportAgeGroup, string> = {
  ALL: 'Mọi tuổi',
  UNDER_16Y: 'Dưới 16 tuổi',
  UNDER_2M: 'Dưới 2 tháng',
  M2_TO_12M: '2 đến dưới 12 tháng',
  Y1_TO_6Y: '1 đến dưới 6 tuổi',
  Y6_TO_12Y: '6 đến dưới 12 tuổi',
  Y12_TO_16Y: '12 đến dưới 16 tuổi',
  FROM_16Y: 'Từ 16 tuổi',
};

export const REPORT_AGE_GROUP_OPTIONS = (Object.keys(REPORT_AGE_GROUP_LABEL) as ReportAgeGroup[]).map((value) => ({ value, label: REPORT_AGE_GROUP_LABEL[value] }));
