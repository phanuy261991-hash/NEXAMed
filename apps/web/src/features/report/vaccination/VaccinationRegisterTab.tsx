import { useMemo, useState } from 'react';
import { BookOpen, MagnifyingGlass } from '@phosphor-icons/react';
import type { VaccinationRegisterRow, VaccinationReportKind } from '@nexamed/shared';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue';
import { useInfiniteScrollSentinel } from '../../../shared/hooks/useInfiniteScrollSentinel';
import { formatDobDisplay } from '../../../shared/format/date';
import { toVnDateAndTime } from '../../../shared/format/time';
import { loadAllByCursor, PRINT_LOAD_PAGE_SIZE } from '../../../shared/print/load-all-pages';
import { ReportPrintAction } from '../../../shared/print/ReportPrintAction';
import { REPORT_PRINT_ROW_CAP, type ReportPrintSpec } from '../../../shared/print/report-print-spec';
import { Combobox } from '../../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../../shared/ui/DataTable';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { ErrorBanner } from '../../../shared/ui/ErrorBanner';
import { dateRangeChip, FilterChips, FilterField, FilterPopover } from '../../../shared/ui/FilterPopover';
import { InfiniteListFooter, InfiniteScrollTail } from '../../../shared/ui/InfiniteListFooter';
import { ListLoadError } from '../../../shared/ui/ListLoadError';
import { Skeleton } from '../../../shared/ui/Skeleton';
import { ReportScopeControl } from '../../branch/ReportScopeControl';
import type { ReportScopeState } from '../../branch/useReportScope';
import { formatCount } from '../operations/operations-model';
import { OPERATIONS_PERIOD_KINDS, scopeText } from '../operations/PeriodReportTab';
import { ReportActionBar } from '../ReportActionBar';
import { ReportPeriodControl } from '../ReportPeriodControl';
import type { ReportPeriodState } from '../useReportPeriod';
import { buildVaccinationRegisterPrintSpec } from './vaccination-print-builders';
import { KIND_BADGE, reactionBadge, vaccineDose } from './vaccination-report-model';
import { getVaccinationRegister, type VaccinationRegisterParams } from './vaccination-report.api';
import { useExportVaccinationRegisterMutation, useVaccinationRegisterQuery } from './vaccination-report.queries';
import { TwoLineCell } from '../../../shared/ui/TwoLineCell';
import { BadgeCell, VaccineFilterField, vaccineChips, type VaccineFilterState } from './VaccinationReportParts';

const COLUMNS: DataTableColumn<VaccinationRegisterRow>[] = [
  {
    key: 'time',
    header: 'Ngày giờ',
    nowrap: true,
    cell: (row) => {
      const at = toVnDateAndTime(row.administeredAt);
      return <TwoLineCell truncate={false} main={formatDobDisplay(at.date)} sub={at.time} />;
    },
  },
  { key: 'patient', header: 'Bệnh nhân', cell: (row) => <TwoLineCell truncate={false} main={row.patientName} sub={`${row.patientCode} · ${formatDobDisplay(row.patientDob)}`} /> },
  { key: 'vaccine', header: 'Vắc-xin và mũi', cell: (row) => <TwoLineCell truncate={false} main={vaccineDose(row.vaccineName, row.doseNo)} sub={row.productName} /> },
  { key: 'batch', header: 'Số lô, hạn dùng', nowrap: true, cell: (row) => <TwoLineCell truncate={false} main={row.batchNo ?? '–'} sub={row.expiryDate ? `HSD ${formatDobDisplay(row.expiryDate)}` : null} /> },
  { key: 'kind', header: 'Hình thức', align: 'center', nowrap: true, cell: (row) => <BadgeCell badge={KIND_BADGE[row.kind]} /> },
  { key: 'nurse', header: 'Điều dưỡng, chi nhánh', cell: (row) => <TwoLineCell truncate={false} main={row.nurseName ?? '–'} sub={row.branchName} strong={false} /> },
  { key: 'reaction', header: 'Sau tiêm', align: 'center', nowrap: true, cell: (row) => <BadgeCell badge={reactionBadge(row.reaction)} /> },
];
const KIND_OPTIONS = [{ value: '', label: 'Tất cả' }, ...(['PACK', 'SINGLE'] as const).map((k) => ({ value: k, label: KIND_BADGE[k].label }))];

/** Tab "Sổ tiêm chi tiết": từng mũi tiêm trong kỳ, mới nhất trước, tìm số lô/tên/mã, cuộn tải thêm. Excel và In theo đúng bộ lọc (bản in A4 ngang, tối đa 5.000 dòng). */
export function VaccinationRegisterTab({ period, scope, vaccine, onReset }: { period: ReportPeriodState; scope: ReportScopeState; vaccine: VaccineFilterState; onReset: () => void }) {
  const [kind, setKind] = useState<VaccinationReportKind | ''>('');
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const params: VaccinationRegisterParams = { ...period.range, ...scope.selection, vaccineId: vaccine.id, kind, q: debouncedQ };
  const query = useVaccinationRegisterQuery(params, period.error === null);
  const exportMutation = useExportVaccinationRegisterMutation();

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const first = query.data?.pages[0];
  const total = first?.total ?? 0;
  const fetchMore = () => void query.fetchNextPage();
  const sentinelRef = useInfiniteScrollSentinel({ enabled: (query.hasNextPage ?? false) && !query.isFetchingNextPage && !query.isError, onReach: fetchMore, watchKey: items.length });

  const search = debouncedQ.trim();
  const scopeChanged = scope.canChoose && scope.selection.scope !== 'current';
  const hasFilter = vaccine.id !== '' || kind !== '' || search !== '';

  /** In: tải đủ các trang theo bộ lọc (tối đa 5.000 dòng) rồi mới in, không chỉ phần đã cuộn tới. */
  async function loadPrintSpec(): Promise<ReportPrintSpec> {
    const { pages } = await loadAllByCursor((cursor) => getVaccinationRegister({ ...params, cursor, limit: PRINT_LOAD_PAGE_SIZE }), REPORT_PRINT_ROW_CAP);
    const rows = pages.flatMap((p) => p.items).slice(0, REPORT_PRINT_ROW_CAP);
    const filterLines = [vaccine.name && `Vắc-xin: ${vaccine.name}`, kind && `Hình thức: ${KIND_BADGE[kind].label}`, search && `Tìm: ${search}`].filter((l): l is string => Boolean(l));
    return buildVaccinationRegisterPrintSpec(rows, pages[0]?.total ?? rows.length, { from: params.from, to: params.to, scopeLabel: scopeText(scope.selection, pages[0]?.branchCount ?? 1), filterLines });
  }

  return (
    <div className="flex min-h-[420px] flex-1 flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <FilterPopover
              activeCount={(scopeChanged ? 1 : 0) + (vaccine.id ? 1 : 0) + (kind ? 1 : 0)}
              onReset={() => {
                setKind('');
                onReset();
              }}
            >
              <ReportScopeControl scope={scope} />
              <ReportPeriodControl period={period} kinds={OPERATIONS_PERIOD_KINDS} />
              <VaccineFilterField filter={vaccine} />
              <FilterField label="Hình thức" htmlFor="vaccination-report-kind">
                <Combobox id="vaccination-report-kind" value={kind} options={KIND_OPTIONS} onChange={(v) => setKind(v as VaccinationReportKind | '')} placeholder="Tất cả" floating />
              </FilterField>
            </FilterPopover>
            <div className="relative">
              <MagnifyingGlass size={16} weight="bold" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-600" aria-hidden="true" />
              <input
                type="search"
                value={q}
                maxLength={100}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tìm số lô, tên hoặc mã bệnh nhân"
                aria-label="Tìm số lô, tên hoặc mã bệnh nhân"
                className="h-9 w-[320px] rounded-md border border-slate-300 bg-white pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-500 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
              />
            </div>
          </div>
          <ReportActionBar
            generatedAt={first?.generatedAt}
            onRefresh={() => void query.refetch()}
            refreshing={query.isFetching && !query.isPending && !query.isFetchingNextPage}
            onExport={() => exportMutation.mutate(params)}
            exporting={exportMutation.isPending}
            exportDisabled={!first || period.error !== null}
            print={<ReportPrintAction loadSpec={loadPrintSpec} disabled={!first || total === 0 || period.error !== null} />}
          />
        </div>
        <FilterChips
          chips={[
            ...(period.error === null ? dateRangeChip(period.range.from, period.range.to) : []),
            ...(scopeChanged ? [{ key: 'scope', label: 'Phạm vi', value: scope.selection.scope === 'all' ? 'Tất cả chi nhánh' : `${scope.selection.branchIds.length} chi nhánh`, onRemove: () => scope.setScope('current') }] : []),
            ...vaccineChips(vaccine),
            ...(kind ? [{ key: 'kind', label: 'Hình thức', value: KIND_BADGE[kind].label, onRemove: () => setKind('') }] : []),
          ]}
        />
      </div>

      {period.error !== null ? (
        <ErrorBanner message={period.error} />
      ) : query.isPending ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tải sổ tiêm chủng">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : query.isError && items.length === 0 ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được sổ tiêm chủng." onRetry={() => void query.refetch()} fallbackTo="/reports" fallbackLabel="Về Trung tâm báo cáo" />
      ) : items.length === 0 ? (
        <EmptyState icon={BookOpen} title={hasFilter ? 'Không có mũi tiêm nào khớp bộ lọc' : 'Chưa có mũi tiêm nào trong kỳ'} description={hasFilter ? 'Đổi hoặc bỏ bớt bộ lọc.' : 'Đổi kỳ hoặc phạm vi chi nhánh.'} />
      ) : (
        <section aria-label="Sổ tiêm chủng" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-slate-300 bg-white">
          <div className="flex flex-shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
            <h2 className="text-[15px] font-semibold text-slate-900">Sổ tiêm chủng</h2>
            <span className="text-[13px] text-slate-600">{formatCount(total)} mũi</span>
          </div>
          <DataTable
            bare
            fill
            ariaLabel="Sổ tiêm chủng"
            columns={COLUMNS}
            rows={items}
            getRowKey={(r) => r.recordId}
            minWidth={940}
            tail={<InfiniteScrollTail sentinelRef={sentinelRef} hasNextPage={query.hasNextPage ?? false} isFetchingNextPage={query.isFetchingNextPage} />}
            bottomBar={<InfiniteListFooter loaded={items.length} total={total} hasNextPage={query.hasNextPage ?? false} isFetchingNextPage={query.isFetchingNextPage} isLoadMoreError={query.isFetchNextPageError} onRetry={fetchMore} />}
          />
        </section>
      )}
    </div>
  );
}
