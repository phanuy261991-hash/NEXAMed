import type { ReferenceCatalogItem, UsageTiming } from '@nexamed/shared';

/** Thời điểm dùng theo thứ tự hiện trên màn kê đơn (TT 26/2025). */
export const USAGE_TIMING_OPTIONS: readonly { value: UsageTiming; label: string }[] = [
  { value: 'BEFORE_MEAL', label: 'Trước ăn' },
  { value: 'WITH_MEAL', label: 'Trong bữa ăn' },
  { value: 'AFTER_MEAL', label: 'Sau ăn' },
  { value: 'BEFORE_SLEEP', label: 'Trước khi ngủ' },
  { value: 'ANY_TIME', label: 'Không phụ thuộc bữa ăn' },
];

const USAGE_TIMING_TEXT: Record<UsageTiming, string> = {
  BEFORE_MEAL: ' trước ăn',
  WITH_MEAL: ' trong bữa ăn',
  AFTER_MEAL: ' sau ăn',
  BEFORE_SLEEP: ' trước khi ngủ',
  ANY_TIME: ', không phụ thuộc bữa ăn',
};

/** Khớp `formatDrugUsage` ở packages/shared (web chỉ import kiểu): "Uống sau ăn. Uống nhiều nước"; phần gõ thêm đã mở đầu bằng cụm đó thì không lặp. */
export function formatDrugUsage(item: { routeName: string | null; usageTiming: UsageTiming | null; instruction: string | null }): string {
  const timing = item.usageTiming ? USAGE_TIMING_TEXT[item.usageTiming] : '';
  const usage = item.routeName ? `${item.routeName}${timing}` : timing.replace(/^[ ,]+/, '').replace(/^./u, (c) => c.toUpperCase());
  const extra = item.instruction?.trim() ?? '';
  if (usage === '' || extra === '') return usage || extra;
  return extra.toLowerCase().startsWith(usage.toLowerCase()) ? extra : `${usage}. ${extra}`;
}

/** Khớp `prescriptionRouteName` ở packages/core: tên viết tắt ("Tiêm IV") hoặc "Khác" thì hiện tên đầy đủ, để màn hình giống đơn in. */
export function routeDisplayName(route: Pick<ReferenceCatalogItem, 'name' | 'fullName'>): string {
  const abbreviated = /(^|\s)\p{Lu}{2,}(\s|$)/u.test(route.name) || route.name === 'Khác';
  return (abbreviated && route.fullName?.trim()) || route.name;
}
