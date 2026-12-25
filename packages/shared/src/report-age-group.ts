import { z } from 'zod';

/**
 * Nhóm tuổi lọc báo cáo "Mùa bệnh" và "Tỷ lệ quay lại" (gói Nhi N7, docs/DECISIONS.md #352). Tuổi tính tại NGÀY KHÁM theo THÁNG tròn; khoảng `[minMonths, maxMonths)`, `null` = không giới hạn.
 * `ALL` và `UNDER_16Y` là khoảng gộp; sáu nhóm còn lại không chồng nhau và phủ hết mọi tuổi (dùng để chia bảng "Theo nhóm tuổi").
 */
export const REPORT_AGE_GROUP_IDS = ['ALL', 'UNDER_16Y', 'UNDER_2M', 'M2_TO_12M', 'Y1_TO_6Y', 'Y6_TO_12Y', 'Y12_TO_16Y', 'FROM_16Y'] as const;
export const reportAgeGroupSchema = z.enum(REPORT_AGE_GROUP_IDS);
export type ReportAgeGroup = z.infer<typeof reportAgeGroupSchema>;

export interface ReportAgeGroupDef {
  label: string;
  minMonths: number | null;
  maxMonths: number | null;
}

/** Web không import giá trị từ gói này nên có bản nhãn riêng (`report-age-group.ts`); `report-age-group-drift.spec.ts` ở API giữ hai bản khớp. */
export const REPORT_AGE_GROUPS: Record<ReportAgeGroup, ReportAgeGroupDef> = {
  ALL: { label: 'Mọi tuổi', minMonths: null, maxMonths: null },
  UNDER_16Y: { label: 'Dưới 16 tuổi', minMonths: null, maxMonths: 192 },
  UNDER_2M: { label: 'Dưới 2 tháng', minMonths: null, maxMonths: 2 },
  M2_TO_12M: { label: '2 đến dưới 12 tháng', minMonths: 2, maxMonths: 12 },
  Y1_TO_6Y: { label: '1 đến dưới 6 tuổi', minMonths: 12, maxMonths: 72 },
  Y6_TO_12Y: { label: '6 đến dưới 12 tuổi', minMonths: 72, maxMonths: 144 },
  Y12_TO_16Y: { label: '12 đến dưới 16 tuổi', minMonths: 144, maxMonths: 192 },
  FROM_16Y: { label: 'Từ 16 tuổi', minMonths: 192, maxMonths: null },
};

/** Sáu nhóm không chồng nhau, theo thứ tự tuổi. */
export const REPORT_AGE_BANDS = ['UNDER_2M', 'M2_TO_12M', 'Y1_TO_6Y', 'Y6_TO_12Y', 'Y12_TO_16Y', 'FROM_16Y'] as const satisfies readonly ReportAgeGroup[];
export type ReportAgeBand = (typeof REPORT_AGE_BANDS)[number];
