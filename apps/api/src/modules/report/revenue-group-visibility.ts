import type { Prisma } from '@prisma/client';
import { isRevenueGroupShown, REVENUE_GROUPS, type RevenueGroup } from '@nexamed/core';
import type { RevenueGroupAmounts } from '@nexamed/shared';
import { readEnabledModulePacks } from '../../infrastructure/persistence/tenant-module.helper';

/** Công ty có bật gói Tiêm chủng không — đọc trong CÙNG transaction của báo cáo (helper nhận `tx`, không mở kết nối riêng). */
export async function isVaccinationEnabled(tx: Prisma.TransactionClient, tenantId: string): Promise<boolean> {
  return (await readEnabledModulePacks(tx, tenantId)).includes('vaccination');
}

/**
 * Các nhóm doanh thu hiện trên báo cáo, theo thứ tự cố định: "Gói tiêm"/"Tiêm lẻ" (#341) chỉ hiện khi bật gói Tiêm chủng hoặc một trong các bộ số có tiền nhóm đó — công
 * ty không dùng tiêm chủng không thấy thêm cột 0.
 */
export function shownRevenueGroups(vaccinationEnabled: boolean, ...amounts: ReadonlyArray<Record<RevenueGroup, number>>): RevenueGroup[] {
  return REVENUE_GROUPS.filter((g) => isRevenueGroupShown(g, vaccinationEnabled, amounts.map((a) => a[g])));
}

/** Các nhóm có trong một bộ số đã lọc (`pickShownGroups`), theo thứ tự cố định — cho bản Excel dựng cột. */
export function presentRevenueGroups(byGroup: RevenueGroupAmounts): RevenueGroup[] {
  return REVENUE_GROUPS.filter((g) => byGroup[g] !== undefined);
}

/** Bộ số theo nhóm, chỉ giữ khoá `VACCINE_PACK`/`VACCINATION`/`MATERNITY_PACK` khi nhóm được hiện. */
export function pickShownGroups(byGroup: Record<RevenueGroup, number>, shown: readonly RevenueGroup[]): RevenueGroupAmounts {
  const { VACCINE_PACK, VACCINATION, MATERNITY_PACK, ...base } = byGroup;
  return { ...base, ...(shown.includes('VACCINE_PACK') ? { VACCINE_PACK } : {}), ...(shown.includes('VACCINATION') ? { VACCINATION } : {}), ...(shown.includes('MATERNITY_PACK') ? { MATERNITY_PACK } : {}) };
}
