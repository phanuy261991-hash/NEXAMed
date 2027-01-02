import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { DownloadSimple, Eye, HandCoins, MagnifyingGlass, Scales } from '@phosphor-icons/react';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { DataTable } from '../../shared/ui/DataTable';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { StatCardRow } from '../../shared/ui/StatCard';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { formatVnd } from '../../shared/format/currency';
import { useSuppliersQuery } from '../drug/supplier.queries';
import { useExportSupplierDebtMutation } from '../report/report-exports';
import { buildSupplierDebtPrintSpec } from '../report/report-print-builders';
import { useSupplierDebtSummariesQuery } from './supplier-debt.queries';

/**
 * "Công nợ nhà cung cấp" (`/suppliers/debts`, Phần B — docs/DECISIONS.md #180/#182, kế hoạch kỹ
 * thuật mục 7 màn 7) — bảng tổng hợp CÔNG NỢ mọi NCC (khác `SupplierPane.tsx` ở `/suppliers` — trang
 * đó là quản lý HỒ SƠ NCC, "Còn nợ" chỉ là 1 cột phụ). Mặc định chỉ hiện NCC có phát sinh (còn nợ/
 * NCC nợ lại/đang chờ duyệt) — NCC đã tất toán/chưa từng mua gì ẩn bớt cho gọn, có công tắc hiện lại.
 */
export function SupplierDebtListPage() {
  useBreadcrumb([{ label: 'Quản lý nhà cung cấp' }, { label: 'Công nợ nhà cung cấp' }]);
  const navigate = useNavigate();
  const [showAll, setShowAll] = useState(true);
  const [search, setSearch] = useState('');

  const suppliersQuery = useSuppliersQuery(true);
  const summariesQuery = useSupplierDebtSummariesQuery(true);

  const rows = useMemo(() => {
    const summaryBySupplierId = new Map((summariesQuery.data?.items ?? []).map((s) => [s.supplierId, s]));
    const all = (suppliersQuery.data?.items ?? []).map((supplier) => ({ supplier, debt: summaryBySupplierId.get(supplier.id) }));
    const scoped = showAll ? all : all.filter(({ debt }) => debt && (debt.balance !== 0 || debt.pendingApprovalAmount > 0));
    const q = search.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter(({ supplier }) => supplier.code.toLowerCase().includes(q) || supplier.name.toLowerCase().includes(q));
  }, [suppliersQuery.data, summariesQuery.data, showAll, search]);

  const totals = useMemo(() => {
    const items = summariesQuery.data?.items ?? [];
    let totalOwed = 0;
    let totalOwedBack = 0;
    let totalPending = 0;
    for (const s of items) {
      if (s.balance > 0) totalOwed += s.balance;
      else if (s.balance < 0) totalOwedBack += -s.balance;
      totalPending += s.pendingApprovalAmount;
    }
    return { totalOwed, totalOwedBack, totalPending };
  }, [summariesQuery.data]);

  const isLoading = suppliersQuery.isLoading || summariesQuery.isLoading;
  const isError = suppliersQuery.isError || summariesQuery.isError;
  const exportMutation = useExportSupplierDebtMutation();
  const printSpec = useMemo(
    () =>
      isLoading || isError
        ? null
        : buildSupplierDebtPrintSpec(
            rows.map(({ supplier, debt }) => ({
              code: supplier.code,
              name: supplier.name,
              totalPurchase: debt?.totalPurchase ?? null,
              totalPaid: debt?.totalPaid ?? null,
              balance: debt?.balance ?? null,
              pendingApprovalAmount: debt?.pendingApprovalAmount ?? 0,
            })),
            { search: search.trim() || null, showAll },
          ),
    [rows, search, showAll, isLoading, isError],
  );

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      <h1 className="sr-only">Công nợ nhà cung cấp</h1>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-72">
          <MagnifyingGlass size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã hoặc tên nhà cung cấp..."
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm text-slate-600">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
            Hiện cả nhà cung cấp đã tất toán / chưa phát sinh
          </label>
          <Button type="button" variant="secondary" disabled={isLoading || isError} loading={exportMutation.isPending} onClick={() => exportMutation.mutate({ q: search.trim() || undefined, showAll })}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          <ReportPrintAction spec={printSpec} />
        </div>
      </div>

      {summariesQuery.isSuccess && (
        <div className="flex flex-wrap items-stretch gap-3">
          <StatCardRow
            items={[
              { icon: Scales, tone: 'rose', label: 'Tổng còn nợ', value: formatVnd(totals.totalOwed), emphasis: true },
              { icon: Scales, tone: 'blue', label: 'NCC đang nợ lại', value: formatVnd(totals.totalOwedBack) },
            ]}
          />
          {totals.totalPending > 0 && (
            <div className="flex flex-none items-center gap-3 self-stretch rounded-xl bg-amber-500 px-5 py-4 text-white">
              <span className="whitespace-nowrap text-sm font-semibold">{formatVnd(totals.totalPending)} phiếu chi chờ duyệt</span>
            </div>
          )}
        </div>
      )}

      {isError && (
        <ErrorBanner
          error={suppliersQuery.error ?? summariesQuery.error}
          message="Không tải được công nợ nhà cung cấp."
          onRetry={() => {
            void suppliersQuery.refetch();
            void summariesQuery.refetch();
          }}
        />
      )}

      {isLoading && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {!isLoading && !isError && rows.length === 0 && (
        <EmptyState icon={HandCoins} title="Không có nhà cung cấp nào có công nợ" description="Bật &quot;Hiện cả nhà cung cấp đã tất toán&quot; để xem toàn bộ danh sách." />
      )}

      {!isLoading && !isError && rows.length > 0 && (
        <DataTable
          fill
          minWidth={900}
          ariaLabel="Công nợ nhà cung cấp"
          rows={rows}
          getRowKey={({ supplier }) => supplier.id}
          rowClassName={({ supplier }) => (supplier.isActive ? undefined : 'opacity-50')}
          columns={[
            { key: 'supplier', header: 'Nhà cung cấp', widthClassName: 'w-[32%]', truncate: true, cell: ({ supplier }) => <TwoLineCell main={supplier.name} sub={supplier.code} /> },
            { key: 'purchase', header: 'Tổng tiền hàng', align: 'right', nowrap: true, cell: ({ debt }) => (debt ? formatVnd(debt.totalPurchase) : '—') },
            { key: 'paid', header: 'Đã thanh toán', align: 'right', nowrap: true, cell: ({ debt }) => (debt ? formatVnd(debt.totalPaid) : '—') },
            {
              key: 'balance',
              header: 'Còn nợ',
              align: 'right',
              nowrap: true,
              cell: ({ debt }) =>
                !debt || debt.balance === 0 ? (
                  <span className="font-semibold text-emerald-600">{debt ? 'Đã tất toán' : '—'}</span>
                ) : debt.balance < 0 ? (
                  <span className="font-semibold text-blue-700">
                    {formatVnd(Math.abs(debt.balance))} <span className="block text-[13px]">NCC nợ lại</span>
                  </span>
                ) : (
                  <span className="font-semibold">{formatVnd(debt.balance)}</span>
                ),
            },
            {
              key: 'pending',
              header: 'Chờ duyệt',
              align: 'right',
              nowrap: true,
              cell: ({ debt }) => (debt && debt.pendingApprovalAmount > 0 ? <span className="font-semibold text-amber-700">{formatVnd(debt.pendingApprovalAmount)}</span> : <span className="text-slate-400">—</span>),
            },
            { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: ({ supplier }) => <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => navigate(`/suppliers/${supplier.id}`)} /> },
          ]}
        />
      )}
    </div>
  );
}
