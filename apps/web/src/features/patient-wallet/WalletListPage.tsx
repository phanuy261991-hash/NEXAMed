import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowCircleDown, ArrowCircleUp, DownloadSimple, Eye, MagnifyingGlass, UsersThree, Wallet } from '@phosphor-icons/react';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { StatCardRow, type StatCardItem } from '../../shared/ui/StatCard';
import { formatVnd } from '../../shared/format/currency';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { loadAllByCursor, PRINT_LOAD_PAGE_SIZE } from '../../shared/print/load-all-pages';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { REPORT_PRINT_ROW_CAP } from '../../shared/print/report-print-spec';
import { useExportWalletsMutation } from '../report/report-exports';
import { buildWalletsPrintSpec } from '../report/report-print-builders';
import { formatWalletDate } from './wallet-format';
import { listWallets } from './patient-wallet.api';
import { useWalletListQuery } from './patient-wallet.queries';

type StatusFilter = 'ACTIVE' | 'CLOSED' | undefined;

/**
 * "Ví tạm ứng" tổng hợp toàn phòng khám (Sổ quỹ & Thu chi) — danh sách bệnh nhân đang có ví + KPI,
 * đúng mockup Artifact màn 5 đã chốt. Quyền `patient_wallet.settle` (chỉ clinic_admin).
 */
export function WalletListPage() {
  useBreadcrumb([{ label: 'Sổ quỹ & Thu chi' }, { label: 'Ví tạm ứng' }]);
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<StatusFilter>('ACTIVE');
  const debouncedSearch = useDebouncedValue(search);

  const query = useWalletListQuery({ q: debouncedSearch || undefined, status });
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const firstPage = query.data?.pages[0];
  const exportMutation = useExportWalletsMutation();
  // In: tải ĐỦ các trang theo bộ lọc đang xem (không chỉ phần đã cuộn tới) rồi mới mở hộp in.
  const loadPrintSpec = async () => {
    const all = await loadAllByCursor((cursor) => listWallets({ q: debouncedSearch || undefined, status, cursor, limit: PRINT_LOAD_PAGE_SIZE }), REPORT_PRINT_ROW_CAP);
    const first = all.pages[0];
    return buildWalletsPrintSpec(
      all.pages.flatMap((p) => p.items).slice(0, REPORT_PRINT_ROW_CAP),
      {
        statusLabel: status === 'ACTIVE' ? 'Đang hoạt động' : status === 'CLOSED' ? 'Đã khoá' : 'Tất cả',
        search: debouncedSearch || null,
        totalHeldBalance: first?.totalHeldBalance ?? 0,
        activeWalletCount: first?.activeWalletCount ?? 0,
        toppedUpToday: first?.toppedUpToday ?? 0,
        deductedToday: first?.deductedToday ?? 0,
        capped: all.capped,
      },
    );
  };

  const kpis: StatCardItem[] = [
    { icon: Wallet, tone: 'blue', label: 'Đang giữ hộ khách', value: formatVnd(firstPage?.totalHeldBalance ?? 0), emphasis: true },
    { icon: UsersThree, tone: 'slate', label: 'Ví hoạt động', value: String(firstPage?.activeWalletCount ?? 0) },
    { icon: ArrowCircleDown, tone: 'emerald', label: 'Nạp hôm nay', value: formatVnd(firstPage?.toppedUpToday ?? 0) },
    { icon: ArrowCircleUp, tone: 'rose', label: 'Cấn trừ hôm nay', value: formatVnd(firstPage?.deductedToday ?? 0) },
  ];

  return (
    <div className="flex h-full flex-col gap-4 p-4">
      <h1 className="sr-only">Ví tạm ứng</h1>

      <div className="flex flex-shrink-0 flex-wrap items-stretch gap-3">
        <StatCardRow items={kpis} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-500 sm:w-80">
          <MagnifyingGlass size={15} aria-hidden="true" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo tên, mã bệnh nhân hoặc số điện thoại"
            className="w-full text-sm text-slate-900 outline-none placeholder:text-slate-400"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { value: 'ACTIVE' as StatusFilter, label: 'Đang hoạt động' },
              { value: 'CLOSED' as StatusFilter, label: 'Đã khoá' },
              { value: undefined, label: 'Tất cả' },
            ] as const
          ).map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => setStatus(f.value)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                status === f.value ? 'bg-blue-600 text-white' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
          <Button type="button" variant="secondary" className="ml-2" loading={exportMutation.isPending} onClick={() => exportMutation.mutate({ q: debouncedSearch || undefined, status })}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          <ReportPrintAction loadSpec={loadPrintSpec} disabled={query.isPending} />
        </div>
      </div>

      {query.isError && <ErrorBanner error={query.error} message="Không tải được danh sách ví." onRetry={() => void query.refetch()} />}

      {query.isPending ? (
        <div className="min-h-0 flex-1 space-y-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : query.isError && items.length === 0 ? null : items.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white px-5 py-10 text-center text-sm text-slate-500 shadow-sm">Chưa có bệnh nhân nào đang có ví tạm ứng.</p>
      ) : (
        <DataTable
          fill
          minWidth={940}
          ariaLabel="Danh sách ví tạm ứng"
          rows={items}
          getRowKey={(item) => item.walletId}
          columns={[
            { key: 'patient', header: 'Bệnh nhân', widthClassName: 'w-[26%]', truncate: true, cell: (item) => <TwoLineCell main={item.fullName} sub={[item.patientCode, item.phone].filter(Boolean).join(' · ')} /> },
            { key: 'balance', header: 'Số dư', align: 'right', nowrap: true, cell: (item) => <span className="font-semibold">{formatVnd(item.balance)}</span> },
            { key: 'topped', header: 'Đã nạp', align: 'right', nowrap: true, cell: (item) => formatVnd(item.totalToppedUp) },
            { key: 'used', header: 'Đã dùng', align: 'right', nowrap: true, cell: (item) => formatVnd(item.totalUsed) },
            { key: 'last', header: 'Giao dịch gần nhất', align: 'center', nowrap: true, cell: (item) => (item.lastTransactionAt ? formatWalletDate(item.lastTransactionAt) : '—') },
            { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (item) => <StatusBadge tone={item.status === 'ACTIVE' ? 'success' : 'neutral'}>{item.status === 'ACTIVE' ? 'Hoạt động' : 'Đã tất toán'}</StatusBadge> },
            { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: (item) => <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => navigate(`/patients/${item.patientId}`)} /> },
          ]}
          tail={
            query.hasNextPage && (
              <div className="px-5 py-3 text-center">
                <Button type="button" variant="secondary" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                  Tải thêm
                </Button>
              </div>
            )
          }
        />
      )}
    </div>
  );
}
