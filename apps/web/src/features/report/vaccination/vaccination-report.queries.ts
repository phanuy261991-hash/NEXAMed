import { keepPreviousData, useInfiniteQuery, useMutation, useQuery } from '@tanstack/react-query';
import { useAppConfig } from '../../../app/AppConfigProvider';
import { queryKey } from '../../../shared/api/query-keys';
import { STALE_REFERENCE_MS } from '../../../shared/api/stale-time';
import type { OperationsPeriodParams } from '../operations/operations.api';
import {
  exportVaccinationRegister,
  getVaccinationDoses,
  getVaccinationNotGiven,
  getVaccinationPacks,
  getVaccinationRegister,
  getVaccinationReportVaccines,
  type VaccinationDoseParams,
  type VaccinationPackParams,
  type VaccinationRegisterParams,
} from './vaccination-report.api';

const REGISTER_PAGE_SIZE = 50;

const periodKey = (p: OperationsPeriodParams): string => JSON.stringify([p.from, p.to, p.scope, p.branchIds]);

/** Số chỉ tải khi vào trang, đổi bộ lọc/kỳ/phạm vi hoặc bấm "Làm mới" (docs/DECISIONS.md #279). `enabled=false` khi kỳ tuỳ chọn đang nhập sai. */
const reportOptions = (enabled: boolean) => ({ enabled, staleTime: Infinity, refetchOnWindowFocus: false }) as const;

export function useVaccinationReportVaccinesQuery() {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'report', 'vaccination', 'vaccines'), queryFn: getVaccinationReportVaccines, staleTime: STALE_REFERENCE_MS });
}

export function useVaccinationDosesQuery(p: VaccinationDoseParams, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'report', 'vaccination', 'doses', periodKey(p), p.vaccineId), queryFn: () => getVaccinationDoses(p), ...reportOptions(enabled) });
}

export function useVaccinationNotGivenQuery(p: VaccinationDoseParams, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'report', 'vaccination', 'not-given', periodKey(p), p.vaccineId), queryFn: () => getVaccinationNotGiven(p), ...reportOptions(enabled) });
}

export function useVaccinationPacksQuery(p: VaccinationPackParams, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useQuery({ queryKey: queryKey(tenantId, 'report', 'vaccination', 'packs', periodKey(p), p.due), queryFn: () => getVaccinationPacks(p), ...reportOptions(enabled) });
}

export function useVaccinationRegisterQuery(p: VaccinationRegisterParams, enabled: boolean) {
  const { tenantId } = useAppConfig();
  return useInfiniteQuery({
    queryKey: queryKey(tenantId, 'report', 'vaccination', 'register', periodKey(p), p.vaccineId, p.kind, p.q.trim()),
    queryFn: ({ pageParam }: { pageParam: string | undefined }) => getVaccinationRegister({ ...p, cursor: pageParam, limit: REGISTER_PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
    ...reportOptions(enabled),
  });
}

export function useExportVaccinationRegisterMutation() {
  return useMutation({ mutationFn: (p: VaccinationRegisterParams) => exportVaccinationRegister(p) });
}
