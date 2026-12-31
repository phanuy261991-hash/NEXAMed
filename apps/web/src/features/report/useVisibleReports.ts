import { useFilterByPermission, useHasPermission } from '../auth/usePermission';
import { useBranchSpecialties } from '../branch/specialty-capabilities';
import { useModulePackEnabled } from '../module-pack/module-pack.queries';
import { reportsOfEnabledPacks, type ReportCatalogItem } from './report-catalog';

/** Báo cáo người đang đăng nhập mở được ở chi nhánh này: đúng quyền, gói chức năng đã bật và loại phòng khám. */
export function useVisibleReports(): ReportCatalogItem[] {
  const vaccination = useModulePackEnabled('vaccination').enabled;
  const specialties = useBranchSpecialties();
  const canSeeRevenue = useHasPermission('revenue_report', 'read');
  return useFilterByPermission(reportsOfEnabledPacks(vaccination ? ['vaccination'] : []).filter((r) => (!r.specialty || specialties.includes(r.specialty)) && (!r.needsRevenue || canSeeRevenue)));
}
