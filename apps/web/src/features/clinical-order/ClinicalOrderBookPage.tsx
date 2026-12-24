import { computeAgeLabel } from '../patient/patient-form.utils';
import { useCallback, useMemo, useRef, useState } from 'react';
import { ClipboardText, Eye, Printer } from '@phosphor-icons/react';
import type { ClinicalOrderListGroup, ClinicalOrderListProgress, ClinicalOrderListRow } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useInfiniteScrollSentinel } from '../../shared/hooks/useInfiniteScrollSentinel';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { formatClockTime } from '../../shared/format/time';
import { PrintButton } from '../../shared/print/PrintButton';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { useDoctorsQuery } from '../appointment/appointment.queries';
import { useAuthStore } from '../auth/auth.store';
import { findCurrentBranch, hasMultipleBranches } from '../branch/branch-visibility';
import { formatDateStringVi, toVietnamDateString } from '../encounter/follow-up-date';
import { genderShort } from '../paraclinical-result/paraclinical-result-labels';
import { ClinicalOrderDetailDialog } from './ClinicalOrderDetailDialog';
import { ClinicalOrderQuickPrint } from './ClinicalOrderQuickPrint';
import { ORDER_GROUP_TABS, ORDER_PAYMENT_BADGE, ORDER_PROGRESS_FILTERS, orderGroupCountLabel, orderProgressBadge } from './clinical-order-book-labels';
import { useClinicalOrderBookQuery } from './clinical-order.queries';
import { CollapsibleSearch } from '../../shared/ui/CollapsibleSearch';
import { FilterChips, FilterPopover } from '../../shared/ui/FilterPopover';

/**
 * Menu "Cận lâm sàng › Phiếu chỉ định" (docs/DECISIONS.md #232, mockup 14a đã duyệt): sổ tra cứu MỌI phiếu chỉ định theo ngày, chia 3 nhóm — Xét nghiệm / CĐHA & Thăm dò chức năng / Chỉ định ra ngoài.
 * CHỈ XEM và in lại (thực hiện, lấy mẫu, nhập kết quả ở hàng đợi). Dữ liệu THEO CHI NHÁNH: chỉ phiếu của chi nhánh đang làm việc. Mặc định hôm nay; cuộn xuống tự tải thêm (cursor).
 */
export function ClinicalOrderBookPage() {
  useBreadcrumb([{ label: 'Cận lâm sàng' }, { label: 'Phiếu chỉ định' }]);

  const today = useMemo(() => toVietnamDateString(new Date().toISOString()), []);
  const [group, setGroup] = useState<ClinicalOrderListGroup>('LAB');
  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [doctorId, setDoctorId] = useState('');
  const [progress, setProgress] = useState<ClinicalOrderListProgress | ''>('');
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim(), 300);

  const [viewing, setViewing] = useState<ClinicalOrderListRow | null>(null);
  const [printJob, setPrintJob] = useState<{ row: ClinicalOrderListRow; nonce: number } | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const nonceRef = useRef(0);

  const user = useAuthStore((s) => s.user);
  const branchName = hasMultipleBranches(user) ? (findCurrentBranch(user)?.name ?? null) : null;
  const doctorsQuery = useDoctorsQuery();
  const doctorOptions = useMemo(
    () => [{ value: '', label: 'Tất cả bác sĩ' }, ...(doctorsQuery.data?.items ?? []).map((d) => ({ value: d.id, label: d.displayName ?? d.fullName }))],
    [doctorsQuery.data],
  );

  const query = useClinicalOrderBookQuery({
    group,
    dateFrom,
    dateTo,
    doctorId: doctorId || undefined,
    // Nhóm "Chỉ định ra ngoài" không có tiến độ nên bỏ bộ lọc này.
    progress: group === 'EXTERNAL' ? undefined : progress || undefined,
    q: q || undefined,
  });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  // Cuộn tới đâu tự tải thêm tới đó: phần tử đệm cuối bảng, quan sát trong chính khung cuộn.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = query;
  const sentinelRef = useInfiniteScrollSentinel({ enabled: Boolean(hasNextPage) && !isFetchingNextPage, onReach: () => void fetchNextPage(), watchKey: items.length });

  const startPrint = useCallback((row: ClinicalOrderListRow) => {
    setPrintError(null);
    nonceRef.current += 1;
    setPrintJob({ row, nonce: nonceRef.current });
  }, []);
  const endPrint = useCallback(() => setPrintJob(null), []);
  const failPrint = useCallback((message: string) => {
    setPrintError(message);
    setPrintJob(null);
  }, []);

  const hasFilter = q !== '' || doctorId !== '' || progress !== '';

  const columns: DataTableColumn<ClinicalOrderListRow>[] = [
    { key: 'orderNo', header: 'Phiếu', align: 'center', nowrap: true, cell: (row) => <TwoLineCell main={row.orderNo} sub={`${formatClockTime(row.orderedAt)} ${formatDateStringVi(toVietnamDateString(row.orderedAt))}`} /> },
    {
      key: 'patient',
      header: 'Bệnh nhân',
      widthClassName: 'w-[22%]',
      truncate: true,
      cell: (row) => (
        <TwoLineCell
          main={row.patientName}
          sub={`${row.patientCode} · ${computeAgeLabel(row.patientDob) || '—'} · ${genderShort(row.patientGender === 'male' || row.patientGender === 'female' || row.patientGender === 'other' ? row.patientGender : null)}`}
        />
      ),
    },
    { key: 'services', header: 'Dịch vụ chỉ định', widthClassName: 'w-[28%]', truncate: true, cell: (row) => <TwoLineCell strong={false} main={row.serviceNames.join(', ')} sub={orderGroupCountLabel(group, row.serviceCount)} /> },
    { key: 'doctor', header: 'Bác sĩ chỉ định', widthClassName: 'w-[16%]', truncate: true, cell: (row) => row.doctorName ?? '—' },
    {
      key: 'progress',
      header: 'Tiến độ',
      align: 'center',
      nowrap: true,
      cell: (row) => {
        const badge = orderProgressBadge(row.progress);
        return <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>;
      },
    },
    { key: 'payment', header: 'Thanh toán', align: 'center', nowrap: true, cell: (row) => <StatusBadge tone={ORDER_PAYMENT_BADGE[row.payment].tone}>{ORDER_PAYMENT_BADGE[row.payment].label}</StatusBadge> },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (row) => (
        <div className="flex items-center justify-end gap-1.5">
          <RowActionButton icon={Eye} label="Xem phiếu chỉ định" tone="primary" onClick={() => setViewing(row)} />
          <PrintButton
            documentType="CLINICAL_ORDER"
            onPrint={() => startPrint(row)}
            renderTrigger={({ onClick, disabled }) => <RowActionButton icon={Printer} label="In phiếu chỉ định" tone="neutral" onClick={onClick} disabled={disabled} />}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-5">
      <h1 className="sr-only">Phiếu chỉ định cận lâm sàng</h1>

      {/* Bộ lọc ẩn vào nút (docs/DECISIONS.md #314): tab + kính lúp tìm kiếm + nút Bộ lọc cùng một hàng, chip dưới cho biết đang lọc gì. */}
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedToggle items={ORDER_GROUP_TABS} value={group} onChange={setGroup} ariaLabel="Nhóm dịch vụ" />
          <div className="flex items-center gap-2">
            <CollapsibleSearch value={search} onChange={setSearch} placeholder="Tìm tên, mã BN, mã phiếu..." ariaLabel="Tìm phiếu chỉ định" width={300} />
            <FilterPopover
              align="right"
              activeCount={(doctorId !== '' ? 1 : 0) + (progress !== '' ? 1 : 0)}
              onReset={() => {
                setDoctorId('');
                setProgress('');
              }}
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cob-date-from" className="text-sm font-semibold text-slate-800">
                    Từ ngày
                  </label>
                  <DateInput id="cob-date-from" value={dateFrom} onChange={(v) => v && setDateFrom(v)} dense />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="cob-date-to" className="text-sm font-semibold text-slate-800">
                    Đến ngày
                  </label>
                  <DateInput id="cob-date-to" value={dateTo} onChange={(v) => v && setDateTo(v)} dense />
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="cob-doctor" className="text-sm font-semibold text-slate-800">
                  Bác sĩ chỉ định
                </label>
                <Combobox id="cob-doctor" value={doctorId} onChange={setDoctorId} options={doctorOptions} placeholder="Tất cả bác sĩ" />
              </div>
              {group !== 'EXTERNAL' && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-semibold text-slate-800">Tiến độ</span>
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc theo tiến độ">
                    {ORDER_PROGRESS_FILTERS.map((p) => (
                      <button
                        key={p.id || 'all'}
                        type="button"
                        aria-pressed={progress === p.id}
                        onClick={() => setProgress(p.id)}
                        className={`rounded-full px-3.5 py-1 text-sm ${progress === p.id ? 'bg-blue-600 font-semibold text-white' : 'border border-slate-300 bg-white font-medium text-slate-600 hover:bg-slate-50'}`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </FilterPopover>
          </div>
        </div>
        <FilterChips
          chips={[
            { key: 'range', label: 'Từ', value: `${formatDateStringVi(dateFrom)} – ${formatDateStringVi(dateTo)}` },
            ...(doctorId !== '' ? [{ key: 'doctor', label: 'Bác sĩ', value: doctorOptions.find((o) => o.value === doctorId)?.label ?? doctorId, onRemove: () => setDoctorId('') }] : []),
            ...(group !== 'EXTERNAL' && progress !== '' ? [{ key: 'progress', label: 'Tiến độ', value: ORDER_PROGRESS_FILTERS.find((p) => p.id === progress)?.label ?? progress, onRemove: () => setProgress('') }] : []),
          ]}
        />
      </div>

      {printError && <ErrorBanner message={printError} />}

      <DataTable
        ariaLabel="Danh sách phiếu chỉ định"
        fill
        columns={columns}
        rows={items}
        getRowKey={(row) => row.orderId}
        tail={
          <>
          {query.isPending && (
            <div className="space-y-2 p-4">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}
          {query.isError && (
            <div className="p-4">
              <ErrorBanner message={query.error instanceof ApiError ? query.error.message : 'Không tải được danh sách phiếu chỉ định.'} onRetry={() => void query.refetch()} />
            </div>
          )}
          {query.isSuccess && items.length === 0 && (
            <div className="p-6">
              <EmptyState
                icon={ClipboardText}
                title={hasFilter ? 'Không có phiếu nào khớp bộ lọc' : 'Chưa có phiếu chỉ định nào trong khoảng ngày này'}
                description={hasFilter ? 'Thử bỏ bớt bộ lọc, hoặc đổi khoảng ngày.' : 'Đổi khoảng ngày ở trên để tra phiếu cũ hơn.'}
              />
            </div>
          )}
          {hasNextPage && (
            <div ref={sentinelRef} className="px-3 py-3 text-center text-xs font-medium text-slate-500">
              {isFetchingNextPage ? 'Đang tải thêm…' : ' '}
            </div>
          )}
          </>
        }
        bottomBar={
          <div className="border-t border-slate-200 py-2.5 text-center text-xs font-medium text-slate-500">
            Cuộn xuống tự tải thêm · Mặc định hiện phiếu của hôm nay, đổi khoảng ngày để tra phiếu cũ
          </div>
        }
      />

      {branchName && <p className="text-xs font-medium text-slate-500">Chỉ hiện phiếu của chi nhánh đang làm việc ({branchName}). Đổi chi nhánh ở thanh trên để xem phiếu của nơi khác.</p>}

      {viewing && <ClinicalOrderDetailDialog row={viewing} onClose={() => setViewing(null)} />}
      {printJob && <ClinicalOrderQuickPrint key={printJob.nonce} row={printJob.row} onDone={endPrint} onError={failPrint} />}
    </div>
  );
}
