import { useQuery } from '@tanstack/react-query';
import { useAppConfig } from '../../../app/AppConfigProvider';
import { queryKey } from '../../../shared/api/query-keys';
import type { OperationsPeriodParams } from '../operations/operations.api';
import { getObgynGynecology, getObgynPacks, getObgynPregnancies, getObgynPregnancyList, getObgynQuality, getObgynScreeningOverdue, type ObgynListParams } from './obgyn-report.api';

/** Số chỉ tải khi vào trang, đổi bộ lọc hoặc bấm "Làm mới" (docs/DECISIONS.md #279). */
function useObgynReport<P extends OperationsPeriodParams, T>(name: string, load: (p: P) => Promise<T>, params: P, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'report', 'obgyn', name, JSON.stringify(params)), queryFn: () => load(params), enabled, staleTime: Infinity, refetchOnWindowFocus: false });
}
export const useObgynPregnanciesQuery = (p: OperationsPeriodParams, enabled: boolean) => useObgynReport('pregnancies', getObgynPregnancies, p, enabled);
export const useObgynPregnancyListQuery = (p: ObgynListParams) => useObgynReport('pregnancy-list', getObgynPregnancyList, p, true);
export const useObgynQualityQuery = (p: OperationsPeriodParams, enabled: boolean) => useObgynReport('quality', getObgynQuality, p, enabled);
export const useObgynGynecologyQuery = (p: OperationsPeriodParams, enabled: boolean) => useObgynReport('gynecology', getObgynGynecology, p, enabled);
export const useObgynScreeningOverdueQuery = (p: OperationsPeriodParams) => useObgynReport('screening-overdue', getObgynScreeningOverdue, p, true);
export const useObgynPacksQuery = (p: OperationsPeriodParams, enabled: boolean) => useObgynReport('packs', getObgynPacks, p, enabled);
