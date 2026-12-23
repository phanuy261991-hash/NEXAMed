import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Archive, ArrowCircleDown, ArrowCircleUp, DownloadSimple, Scales } from '@phosphor-icons/react';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { dateRangeChip, DateRangeFilter, FilterChips, FilterField, FilterPopover } from '../../shared/ui/FilterPopover';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatCardRow } from '../../shared/ui/StatCard';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { TabBar } from '../../shared/ui/TabBar';
import { ApiError } from '../../shared/api/client';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { buildStockLedgerPrintSpec } from '../report/report-print-builders';
import { BranchChip } from '../branch/BranchChip';
import { ReportScopeControl, ReportScopeSummary } from '../branch/ReportScopeControl';
import { isMultiBranchScope } from '../branch/report-scope';
import { useReportScope } from '../branch/useReportScope';
import { toStockLedgerDisplayRows } from './stock-ledger-rows';
import { useExportStockLedgerReportMutation, useStockLedgerReportQuery } from './inventory.queries';
import { StockTransferShrinkageReport } from './StockTransferShrinkageReportPage';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { WindowedTable } from '../../shared/ui/WindowedTable';

function getVietnamTodayDateString(): string {
  const now = new Date(Date.now() + 7 * 60 * 60_000);
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

function monthStartDateString(): string {
  return `${getVietnamTodayDateString().slice(0, 7)}-01`;
}

/**
 * "Báo cáo Nhập-Xuất-Tồn" (Kho Thuốc GĐ4, docs/DECISIONS.md #170, kế hoạch kỹ thuật
 * bright-bubbling-axolotl.md mục 5, mockup NVC5A4uZsmX9kFsAk5Td88 đã duyệt) — bảng kê Đầu kỳ/Nhập/
 * Xuất/Cuối kỳ theo mặt hàng trong khoảng ngày, đúng khuôn "Báo cáo dòng tiền" của Sổ quỹ
 * (`CashFlowReportPage.tsx`). Quyền riêng `stock_receipt.report`, chỉ `clinic_admin`.
 */
function StockLedgerTab() {
  const [dateFrom, setDateFrom] = useState(monthStartDateString());
  const [dateTo, setDateTo] = useState(getVietnamTodayDateString());
  const [warehouseId, setWarehouseId] = useState('');
  // "Gộp theo mặt hàng" (Đợt 3, #235) — chỉ có nghĩa khi báo cáo gộp từ 2 chi nhánh trở lên; cộng các kho ở phía web, không gọi lại máy chủ.
  const [gather, setGather] = useState(false);
  const scope = useReportScope();

  const reportQuery = useStockLedgerReportQuery({ from: dateFrom, to: dateTo, warehouseId: warehouseId || undefined, ...scope.selection });
  const exportMutation = useExportStockLedgerReportMutation();

  const multiBranch = isMultiBranchScope(reportQuery.data?.branchCount ?? 0);
  const warehouses = reportQuery.data?.warehouses;
  // Kho đã chọn có thể nằm ngoài phạm vi mới (đổi Phạm vi) — quay về "Tất cả kho" thay vì để bộ lọc trỏ vào kho không còn trong báo cáo.
  useEffect(() => {
    if (warehouses && warehouseId !== '' && !warehouses.some((w) => w.id === warehouseId)) setWarehouseId('');
  }, [warehouses, warehouseId]);
  const rows = useMemo(() => toStockLedgerDisplayRows(reportQuery.data?.items ?? [], multiBranch && gather), [reportQuery.data, multiBranch, gather]);
  const items = rows;
  const printSpec = useMemo(() => {
    if (!reportQuery.data) return null;
    const picked = reportQuery.data.warehouses.find((w) => w.id === warehouseId);
    return buildStockLedgerPrintSpec(reportQuery.data, rows, {
      from: dateFrom,
      to: dateTo,
      multiBranch,
      warehouseLabel: picked ? (multiBranch ? `${picked.name} · ${picked.branchName}` : picked.name) : null,
      scopeLabel: multiBranch ? [...new Set(reportQuery.data.warehouses.map((w) => w.branchName))].join(', ') : null,
    });
  }, [reportQuery.data, rows, dateFrom, dateTo, multiBranch, warehouseId]);

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <div className="flex flex-col gap-2">
      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-3">
        <FilterPopover
          activeCount={(scope.canChoose && scope.selection.scope !== 'current' ? 1 : 0) + (dateFrom !== monthStartDateString() || dateTo !== getVietnamTodayDateString() ? 1 : 0) + (warehouseId ? 1 : 0)}
          onReset={() => {
            scope.setScope('current');
            setDateFrom(monthStartDateString());
            setDateTo(getVietnamTodayDateString());
            setWarehouseId('');
          }}
        >
          <ReportScopeControl scope={scope} />
          <DateRangeFilter idPrefix="slr" from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} />
          <FilterField label="Kho" htmlFor="slr-warehouse">
            <Combobox id="slr-warehouse" value={warehouseId} onChange={setWarehouseId} options={[{ value: '', label: 'Tất cả kho' }, ...(warehouses ?? []).map((w) => ({ value: w.id, label: multiBranch ? `${w.name} · ${w.branchName}` : w.name }))]} />
          </FilterField>
        </FilterPopover>
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="secondary" loading={exportMutation.isPending} onClick={() => exportMutation.mutate({ from: dateFrom, to: dateTo, warehouseId: warehouseId || undefined, ...scope.selection })}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          <ReportPrintAction spec={printSpec} />
        </div>
      </div>
      <FilterChips
        chips={[
          ...dateRangeChip(dateFrom, dateTo),
          ...(scope.canChoose && scope.selection.scope !== 'current'
            ? [{ key: 'scope', label: 'Phạm vi', value: scope.selection.scope === 'all' ? 'Tất cả chi nhánh' : `${scope.selection.branchIds.length} chi nhánh`, onRemove: () => scope.setScope('current') }]
            : []),
          ...(warehouseId ? [{ key: 'warehouse', label: 'Kho', value: warehouses?.find((w) => w.id === warehouseId)?.name ?? '…', onRemove: () => setWarehouseId('') }] : []),
        ]}
      />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <ReportScopeSummary scope={scope} />
        {multiBranch && (
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-slate-800">Xem theo</span>
            <SegmentedToggle
              items={[
                { id: 'warehouse', label: 'Từng kho' },
                { id: 'drug', label: 'Gộp theo mặt hàng' },
              ]}
              value={gather ? 'drug' : 'warehouse'}
              onChange={(v) => setGather(v === 'drug')}
              ariaLabel="Cách xem Nhập-Xuất-Tồn khi gộp nhiều chi nhánh"
            />
          </div>
        )}
      </div>

      {reportQuery.isError && (
        <ErrorBanner message={reportQuery.error instanceof ApiError ? reportQuery.error.message : 'Không tải được báo cáo Nhập-Xuất-Tồn.'} onRetry={() => void reportQuery.refetch()} />
      )}

      {reportQuery.isPending && (
        <div className="space-y-2 rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {reportQuery.isSuccess && (
        <>
          <div className="flex flex-shrink-0 flex-wrap items-stretch gap-3">
            <StatCardRow
              items={[
                { icon: Archive, tone: 'slate', label: 'Tổng đầu kỳ', value: reportQuery.data.totalOpeningQuantity.toLocaleString('vi-VN') },
                { icon: ArrowCircleDown, tone: 'emerald', label: 'Tổng nhập', value: `+${reportQuery.data.totalIn.toLocaleString('vi-VN')}` },
                { icon: ArrowCircleUp, tone: 'rose', label: 'Tổng xuất', value: `-${reportQuery.data.totalOut.toLocaleString('vi-VN')}` },
                { icon: Scales, tone: 'blue', label: 'Tổng cuối kỳ', value: reportQuery.data.totalClosingQuantity.toLocaleString('vi-VN'), emphasis: true },
              ]}
            />
          </div>

          {items.length === 0 ? (
            <EmptyState icon={Archive} title="Không có biến động tồn kho nào" description="Đổi lại khoảng ngày hoặc bộ lọc Kho để xem dữ liệu khác." />
          ) : (
            <WindowedTable
              ariaLabel="Báo cáo Nhập-Xuất-Tồn"
              rows={items}
              getRowKey={(item) => item.key}
              columns={[
                { key: 'drug', header: 'Mặt hàng', width: { min: 190, fr: 1.8 }, cell: (item) => <TwoLineCell main={item.drugName} sub={[item.drugCode, item.unitCode].filter(Boolean).join(' · ')} /> },
                {
                  key: 'warehouse',
                  header: multiBranch ? 'Kho · chi nhánh' : 'Kho',
                  width: { min: 150, fr: 1 },
                  cell: (item) =>
                    multiBranch ? (
                      <TwoLineCell main={item.warehouseLabel} sub={item.branchId ? <BranchChip name={item.branchLabel} /> : item.branchLabel} />
                    ) : (
                      <span className="block truncate" title={item.warehouseLabel}>
                        {item.warehouseLabel}
                      </span>
                    ),
                },
                { key: 'opening', header: 'Đầu kỳ', align: 'right', width: 125, cell: (item) => item.openingQuantity.toLocaleString('vi-VN') },
                { key: 'in', header: 'Nhập', align: 'right', width: 125, cell: (item) => (item.totalIn > 0 ? <span className="text-emerald-700">+{item.totalIn.toLocaleString('vi-VN')}</span> : <span className="text-slate-400">—</span>) },
                { key: 'out', header: 'Xuất', align: 'right', width: 125, cell: (item) => (item.totalOut > 0 ? <span className="text-rose-700">-{item.totalOut.toLocaleString('vi-VN')}</span> : <span className="text-slate-400">—</span>) },
                { key: 'closing', header: 'Cuối kỳ', align: 'right', width: 125, cell: (item) => <span className="font-semibold">{item.closingQuantity.toLocaleString('vi-VN')}</span> },
              ]}
            />
          )}
        </>
      )}
    </div>
  );
}

type ReportTab = 'ledger' | 'shrinkage';

/**
 * Trang "Báo cáo kho" (`/inventory/reports/stock-ledger`) — 2 tab: "Nhập-Xuất-Tồn" (Kho Thuốc GĐ4, #170) và "Hao hụt điều chuyển" (Đợt 2 chi nhánh, #233, chủ dự án chốt gộp
 * thành tab thay vì menu riêng). Cùng quyền `stock_receipt.report`. Tab nhớ trong đường dẫn (`?tab=shrinkage`) để mở thẳng/chuyển hướng từ đường dẫn cũ.
 */
export function StockLedgerReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: ReportTab = searchParams.get('tab') === 'shrinkage' ? 'shrinkage' : 'ledger';
  useBreadcrumb([{ label: 'Quản lý kho' }, { label: tab === 'shrinkage' ? 'Hao hụt điều chuyển' : 'Báo cáo Nhập-Xuất-Tồn' }]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6">
      <TabBar
        variant="underline"
        active={tab}
        onChange={(next) => setSearchParams(next === 'shrinkage' ? { tab: 'shrinkage' } : {}, { replace: true })}
        className="flex-shrink-0"
        tabs={[
          { id: 'ledger', label: 'Nhập-Xuất-Tồn' },
          { id: 'shrinkage', label: 'Hao hụt điều chuyển' },
        ]}
      />
      {tab === 'shrinkage' ? <StockTransferShrinkageReport /> : <StockLedgerTab />}
    </div>
  );
}
