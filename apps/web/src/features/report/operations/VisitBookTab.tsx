import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BookOpen } from '@phosphor-icons/react';
import { ApiError } from '../../../shared/api/client';
import { useDebouncedValue } from '../../../shared/hooks/useDebouncedValue';
import { useInfiniteScrollSentinel } from '../../../shared/hooks/useInfiniteScrollSentinel';
import { formatVndPlain } from '../../../shared/format/currency';
import { ReportPrintAction } from '../../../shared/print/ReportPrintAction';
import { loadAllByCursor, PRINT_LOAD_PAGE_SIZE } from '../../../shared/print/load-all-pages';
import { REPORT_PRINT_ROW_CAP, type ReportPrintSpec } from '../../../shared/print/report-print-spec';
import { Combobox } from '../../../shared/ui/Combobox';
import { CollapsibleSearch } from '../../../shared/ui/CollapsibleSearch';
import { DataTable, type DataTableColumn } from '../../../shared/ui/DataTable';
import { dateRangeChip, DateRangeFilter, FilterChips, FilterField, FilterPopover } from '../../../shared/ui/FilterPopover';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { ErrorBanner } from '../../../shared/ui/ErrorBanner';
import { InfiniteListFooter, InfiniteScrollTail } from '../../../shared/ui/InfiniteListFooter';
import { ListLoadError } from '../../../shared/ui/ListLoadError';
import { Skeleton } from '../../../shared/ui/Skeleton';
import { TwoLineCell } from '../../../shared/ui/TwoLineCell';
import { useDoctorsQuery } from '../../appointment/appointment.queries';
import { ReportScopeControl } from '../../branch/ReportScopeControl';
import type { ReportScopeState } from '../../branch/useReportScope';
import { RestrictedText } from '../../obgyn-history/RestrictedInfo';
import { isRestrictedDiagnosis } from '../../obgyn-history/obgyn-history-view';
import { GENDER_LABEL } from '../../patient/patient-form.utils';
import { getVisitBook, type VisitBookParams } from './operations.api';
import { formatDayMonth } from './operations-model';
import { buildVisitBookPrintSpec } from './operations-print-builders';
import { useExportVisitBookMutation, useVisitBookQuery } from './operations.queries';
import { Icd10FilterCombobox } from './Icd10FilterCombobox';
import { periodError, resolvePeriod, type PeriodRange } from '../report-period';
import { getVietnamTodayDateString } from '../../appointment/schedule-grid.utils';
import { scopeText } from './PeriodReportTab';
import { ReportActionBar } from '../ReportActionBar';

type VisitBookRow = Awaited<ReturnType<typeof getVisitBook>>['items'][number];

/** Bảng trên màn hình gộp ô hai dòng cho vừa 1280px (#340); bản in và Excel vẫn đủ từng cột như sổ giấy. */
function visitBookColumns(items: readonly VisitBookRow[], multiBranch: boolean): DataTableColumn<VisitBookRow>[] {
  const order = new Map(items.map((r, i) => [r.encounterId, i + 1]));
  return [
    { key: 'index', header: 'STT', align: 'center', nowrap: true, cell: (r) => order.get(r.encounterId) },
    { key: 'visit', header: 'Lượt khám', nowrap: true, cell: (r) => <TwoLineCell truncate={false} main={r.encounterNo} sub={`Ngày ${formatDayMonth(r.visitDate)}`} /> },
    {
      key: 'patient',
      header: 'Bệnh nhân',
      cell: (r) => <div className="w-40"><TwoLineCell truncate={false} main={r.patientName} sub={`${r.patientCode} · ${r.ageLabel} · ${GENDER_LABEL[r.gender] ?? r.gender}`} /></div>,
    },
    {
      key: 'diagnosis',
      header: 'Chẩn đoán chính · Bác sĩ',
      widthClassName: 'w-[27%]',
      truncate: true,
      cell: (r) => <TwoLineCell strong={false} main={isRestrictedDiagnosis(r.diagnosisName) ? <RestrictedText /> : r.diagnosisCode ? `${r.diagnosisCode} ${r.diagnosisName ?? ''}` : '—'} sub={[r.doctorName, multiBranch ? r.branchName : null].filter(Boolean).join(' · ')} />,
    },
    { key: 'services', header: 'Dịch vụ', widthClassName: 'w-[17%]', truncate: true, cell: (r) => r.services.join('; ') },
    { key: 'amount', header: 'Thành tiền', align: 'right', nowrap: true, cell: (r) => <span className="font-semibold">{formatVndPlain(r.amount)}</span> },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (r) => (
        <Link to={`/encounters/${r.encounterId}`} className="font-medium text-blue-700 hover:underline" aria-label={`Xem lượt khám ${r.encounterNo}`}>
          Xem
        </Link>
      ),
    },
  ];
}

function DoctorFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const doctors = useDoctorsQuery();
  const options = useMemo(() => [{ value: '', label: 'Tất cả bác sĩ' }, ...(doctors.data?.items ?? []).map((d) => ({ value: d.id, label: d.displayName ?? d.fullName }))], [doctors.data]);
  return (
    <div className="w-[200px]">
      <Combobox id="visit-book-doctor" value={value} options={options} onChange={onChange} placeholder="Tất cả bác sĩ" />
    </div>
  );
}

/**
 * Tab "Sổ khám bệnh" (docs/DECISIONS.md #287, mockup đã duyệt 05/11/2026): thay sổ giấy — danh sách lượt khám ĐÃ HOÀN TẤT theo khoảng ngày, mới nhất trước, lọc bác sĩ / mã ICD-10 / tìm tên-mã-SĐT,
 * cuộn tải thêm theo lô. Có Xuất Excel (đúng bộ lọc, tối đa 5.000 dòng) và In (tải đủ các trang rồi in, tối đa 5.000 dòng).
 */
export function VisitBookTab({ scope }: { scope: ReportScopeState }) {
  const today = getVietnamTodayDateString();
  // Đường dẫn "Xem" của trang báo cáo Bác sĩ mang sẵn bác sĩ và kỳ (`?doctorId=&from=&to=`); chỉ dùng làm giá trị khởi tạo, người dùng vẫn đổi được.
  const [searchParams] = useSearchParams();
  const [range, setRange] = useState<PeriodRange>(() => {
    const linked = { from: searchParams.get('from') ?? '', to: searchParams.get('to') ?? '' };
    return periodError(linked) === null ? linked : resolvePeriod('thisMonth', today);
  });
  const [doctorId, setDoctorId] = useState(() => {
    const linked = searchParams.get('doctorId') ?? '';
    return /^[0-9a-f-]{36}$/i.test(linked) ? linked : '';
  });
  const [icd, setIcd] = useState({ code: '', name: '' });
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [exportError, setExportError] = useState<string | null>(null);

  const rangeError = periodError(range);
  const params: VisitBookParams = { from: range.from, to: range.to, ...scope.selection, doctorId, icd10Code: icd.code, q: debouncedQ };
  const query = useVisitBookQuery(params, rangeError === null);
  const exportMutation = useExportVisitBookMutation();

  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const first = query.data?.pages[0];
  const total = first?.total ?? 0;
  const multiBranch = (first?.branchCount ?? 1) > 1;
  const nextPageFailed = query.isFetchNextPageError;
  const fetchMore = () => void query.fetchNextPage();
  const sentinelRef = useInfiniteScrollSentinel({ enabled: (query.hasNextPage ?? false) && !query.isFetchingNextPage && !query.isError, onReach: fetchMore, watchKey: items.length });

  async function handleExport() {
    setExportError(null);
    try {
      await exportMutation.mutateAsync(params);
    } catch (err) {
      setExportError(err instanceof ApiError ? err.message : 'Không xuất được tệp Excel, vui lòng thử lại.');
    }
  }

  /** In: gọi thẳng API trang 100 dòng cho tới khi đủ hoặc chạm 5.000 dòng — không đi qua cuộn tải thêm của màn hình. */
  async function loadPrintSpec(): Promise<ReportPrintSpec> {
    const { pages } = await loadAllByCursor((cursor) => getVisitBook({ ...params, cursor, limit: PRINT_LOAD_PAGE_SIZE }), REPORT_PRINT_ROW_CAP);
    const rows = pages.flatMap((p) => p.items).slice(0, REPORT_PRINT_ROW_CAP);
    const filterLines = [icd.code ? `Chẩn đoán chính: ${icd.code}` : null, doctorId ? 'Đã lọc theo một bác sĩ' : null, debouncedQ.trim() ? `Tìm: ${debouncedQ.trim()}` : null].filter((l): l is string => l !== null);
    return buildVisitBookPrintSpec(rows, pages[0]?.total ?? rows.length, { from: params.from, to: params.to, scopeLabel: scopeText(scope.selection, pages[0]?.branchCount ?? 1), multiBranch: (pages[0]?.branchCount ?? 1) > 1, filterLines });
  }

  const hasFilter = doctorId !== '' || icd.code !== '' || debouncedQ.trim() !== '';
  const defaultRange = resolvePeriod('thisMonth', today);
  const doctorsQuery = useDoctorsQuery();
  const scopeChanged = scope.canChoose && scope.selection.scope !== 'current';
  const resetFilters = () => {
    scope.setScope('current');
    setRange(defaultRange);
    setDoctorId('');
    setIcd({ code: '', name: '' });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <CollapsibleSearch value={q} onChange={setQ} placeholder="Tên, mã bệnh nhân, SĐT" ariaLabel="Tìm theo tên, mã bệnh nhân hoặc số điện thoại" width={280} />
          <FilterPopover activeCount={(scopeChanged ? 1 : 0) + (range.from !== defaultRange.from || range.to !== defaultRange.to ? 1 : 0) + (doctorId ? 1 : 0) + (icd.code ? 1 : 0)} onReset={resetFilters}>
            <ReportScopeControl scope={scope} />
            <DateRangeFilter idPrefix="visit-book" from={range.from} to={range.to} onFromChange={(from) => setRange({ ...range, from })} onToChange={(to) => setRange({ ...range, to })} />
            <FilterField label="Bác sĩ" htmlFor="visit-book-doctor">
              <DoctorFilter value={doctorId} onChange={setDoctorId} />
            </FilterField>
            <FilterField label="Chẩn đoán" htmlFor="visit-book-icd">
              <Icd10FilterCombobox id="visit-book-icd" code={icd.code} name={icd.name} onChange={setIcd} />
            </FilterField>
          </FilterPopover>
        </div>
        <ReportActionBar
          generatedAt={first?.generatedAt}
          onRefresh={() => void query.refetch()}
          refreshing={query.isFetching && !query.isPending}
          onExport={() => void handleExport()}
          exporting={exportMutation.isPending}
          exportDisabled={!first || rangeError !== null}
          exportSuffix={first ? ` (${total.toLocaleString('vi-VN')} dòng)` : undefined}
          print={<ReportPrintAction loadSpec={loadPrintSpec} disabled={!first || total === 0 || rangeError !== null} />}
        />
      </div>
      <FilterChips
        chips={[
          ...dateRangeChip(range.from, range.to),
          ...(scopeChanged ? [{ key: 'scope', label: 'Phạm vi', value: scope.selection.scope === 'all' ? 'Tất cả chi nhánh' : `${scope.selection.branchIds.length} chi nhánh`, onRemove: () => scope.setScope('current') }] : []),
          ...(doctorId ? [{ key: 'doctor', label: 'Bác sĩ', value: (() => { const d = doctorsQuery.data?.items.find((x) => x.id === doctorId); return d ? (d.displayName ?? d.fullName) : '…'; })(), onRemove: () => setDoctorId('') }] : []),
          ...(icd.code ? [{ key: 'icd', label: 'Chẩn đoán', value: icd.code, onRemove: () => setIcd({ code: '', name: '' }) }] : []),
        ]}
      />
      </div>

      {rangeError !== null && <ErrorBanner message={rangeError} />}
      {exportError && <ErrorBanner message={exportError} />}

      {rangeError !== null ? null : query.isPending ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tải sổ khám bệnh">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được sổ khám bệnh." onRetry={() => void query.refetch()} fallbackTo="/reports" fallbackLabel="Về Trung tâm báo cáo" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title={hasFilter ? 'Không có lượt khám nào khớp bộ lọc' : 'Không có lượt khám nào trong khoảng ngày này'}
          description={hasFilter ? 'Đổi hoặc bỏ bớt bộ lọc, hoặc mở rộng khoảng ngày.' : 'Sổ khám chỉ gồm các lượt khám đã hoàn tất. Đổi khoảng ngày hoặc phạm vi chi nhánh.'}
        />
      ) : (
        <DataTable
          fill
          ariaLabel="Sổ khám bệnh"
          columns={visitBookColumns(items, multiBranch)}
          rows={items}
          getRowKey={(r) => r.encounterId}
          minWidth={960}
          tail={<InfiniteScrollTail sentinelRef={sentinelRef} hasNextPage={query.hasNextPage ?? false} isFetchingNextPage={query.isFetchingNextPage} />}
          bottomBar={<InfiniteListFooter loaded={items.length} total={total} hasNextPage={query.hasNextPage ?? false} isFetchingNextPage={query.isFetchingNextPage} isLoadMoreError={nextPageFailed} onRetry={fetchMore} />}
        />
      )}
    </div>
  );
}

