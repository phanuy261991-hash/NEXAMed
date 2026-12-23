import { useMemo, useState } from 'react';
import { ArrowCircleDown, ArrowCircleUp, DownloadSimple, Scales } from '@phosphor-icons/react';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { DataTable } from '../../shared/ui/DataTable';
import { Skeleton } from '../../shared/ui/Skeleton';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { buildCashFlowPrintSpec } from '../report/report-print-builders';
import { StatCardRow } from '../../shared/ui/StatCard';
import { ApiError } from '../../shared/api/client';
import { formatVnd } from '../../shared/format/currency';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { BranchChip } from '../branch/BranchChip';
import { ReportScopeControl, ReportScopeSummary } from '../branch/ReportScopeControl';
import { isMultiBranchScope } from '../branch/report-scope';
import { useReportScope } from '../branch/useReportScope';
import { useCashFlowReportQuery, useExportCashFlowReportMutation } from './cash-flow-report.queries';

function monthStartDateString(): string {
  return `${getVietnamTodayDateString().slice(0, 7)}-01`;
}

/**
 * "Báo cáo dòng tiền" (Sổ quỹ & Thu chi GĐ2) — tổng hợp toàn phòng khám, KHÔNG phải "báo cáo doanh
 * thu theo kỳ" (loại khỏi phạm vi v1, CLAUDE.md): không doanh thu, không công nợ, không lãi/lỗ —
 * thuần bảng kê tiền mặt/tiền vào-ra thật đã ghi nhận. `cash_voucher.report` — CHỈ `clinic_admin`.
 * Chuyển quỹ giữa 2 quỹ nội bộ LOẠI TRỪ khỏi tổng/theo Loại thu chi (không phải doanh thu/chi phí
 * thật) nhưng CÓ trong "Theo Quỹ" (đứng từ góc 1 quỹ, tiền thật sự ra/vào).
 */
export function CashFlowReportPage() {
  useBreadcrumb([{ label: 'Sổ quỹ & Thu chi' }, { label: 'Báo cáo dòng tiền' }]);

  const [dateFrom, setDateFrom] = useState(monthStartDateString());
  const [dateTo, setDateTo] = useState(getVietnamTodayDateString());

  const scope = useReportScope();
  const reportQuery = useCashFlowReportQuery({ from: dateFrom, to: dateTo, ...scope.selection });
  const exportMutation = useExportCashFlowReportMutation();
  // Báo cáo gộp từ 2 chi nhánh trở lên (Đợt 3, #235): thêm bảng "Theo chi nhánh" và cột Chi nhánh ở "Theo Quỹ". Phạm vi 1 chi nhánh: giao diện y như trước.
  const multiBranch = isMultiBranchScope(reportQuery.data?.byBranch.length ?? 0);
  const printSpec = useMemo(
    () => (reportQuery.data ? buildCashFlowPrintSpec(reportQuery.data, { from: dateFrom, to: dateTo, scopeLabel: reportQuery.data.byBranch.length > 1 ? reportQuery.data.byBranch.map((b) => b.branchName).join(', ') : null }) : null),
    [reportQuery.data, dateFrom, dateTo],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6">
      <div className="flex flex-shrink-0 flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <ReportScopeControl scope={scope} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cfr-from" className="text-sm font-semibold text-slate-800">
              Từ ngày
            </label>
            <DateInput id="cfr-from" value={dateFrom} onChange={setDateFrom} dense />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cfr-to" className="text-sm font-semibold text-slate-800">
              Đến ngày
            </label>
            <DateInput id="cfr-to" value={dateTo} onChange={setDateTo} dense />
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Button type="button" variant="secondary" loading={exportMutation.isPending} onClick={() => exportMutation.mutate({ from: dateFrom, to: dateTo, ...scope.selection })}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          <ReportPrintAction spec={printSpec} />
        </div>
      </div>

      <ReportScopeSummary scope={scope} />

      {reportQuery.isError && (
        <ErrorBanner message={reportQuery.error instanceof ApiError ? reportQuery.error.message : 'Không tải được báo cáo dòng tiền.'} onRetry={() => void reportQuery.refetch()} />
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
          {/* Dải KPI dùng chung `shared/ui/StatCard.tsx#StatCardRow` — cùng khuôn `CashVoucherListPage.tsx`. */}
          <div className="flex flex-shrink-0 flex-wrap items-stretch gap-3">
            <StatCardRow
              items={[
                { icon: ArrowCircleDown, tone: 'emerald', label: 'Tổng thu', value: formatVnd(reportQuery.data.totalIncome) },
                { icon: ArrowCircleUp, tone: 'rose', label: 'Tổng chi', value: formatVnd(reportQuery.data.totalExpense) },
                {
                  icon: Scales,
                  tone: 'blue',
                  label: 'Chênh lệch',
                  value: formatVnd(reportQuery.data.totalIncome - reportQuery.data.totalExpense),
                  emphasis: true,
                },
              ]}
            />
          </div>

          {multiBranch && (
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800">Theo chi nhánh</div>
              <DataTable
                bare
                ariaLabel="Theo chi nhánh"
                rows={reportQuery.data.byBranch}
                getRowKey={(g) => g.branchId}
                columns={[
                  { key: 'branch', header: 'Chi nhánh', cell: (g) => <BranchChip name={g.branchName} /> },
                  { key: 'income', header: 'Tổng thu', align: 'right', nowrap: true, cell: (g) => <span className="text-emerald-700">{formatVnd(g.totalIncome)}</span> },
                  { key: 'expense', header: 'Tổng chi', align: 'right', nowrap: true, cell: (g) => <span className="text-rose-700">{formatVnd(g.totalExpense)}</span> },
                  { key: 'net', header: 'Chênh lệch', align: 'right', nowrap: true, cell: (g) => <span className="font-semibold">{formatVnd(g.totalIncome - g.totalExpense)}</span> },
                ]}
                footer={{
                  branch: `Cộng ${reportQuery.data.byBranch.length} chi nhánh`,
                  income: formatVnd(reportQuery.data.totalIncome),
                  expense: formatVnd(reportQuery.data.totalExpense),
                  net: formatVnd(reportQuery.data.totalIncome - reportQuery.data.totalExpense),
                }}
              />
            </div>
          )}

          <div className={`grid grid-cols-1 gap-4 ${multiBranch ? '' : 'xl:grid-cols-2'}`}>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800">Theo Loại thu chi</div>
              <DataTable
                bare
                ariaLabel="Theo loại thu chi"
                rows={reportQuery.data.byType}
                getRowKey={(g) => g.key}
                columns={[
                  { key: 'label', header: 'Loại thu chi', cell: (g) => g.label },
                  { key: 'income', header: 'Tổng thu', align: 'right', nowrap: true, cell: (g) => <span className="text-emerald-700">{g.totalIncome > 0 ? formatVnd(g.totalIncome) : '—'}</span> },
                  { key: 'expense', header: 'Tổng chi', align: 'right', nowrap: true, cell: (g) => <span className="text-rose-700">{g.totalExpense > 0 ? formatVnd(g.totalExpense) : '—'}</span> },
                ]}
              />
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
              <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800">Theo Quỹ</div>
              <DataTable
                bare
                ariaLabel="Theo quỹ"
                rows={reportQuery.data.byAccount}
                getRowKey={(g) => g.key}
                columns={[
                  { key: 'label', header: 'Quỹ', cell: (g) => g.label },
                  ...(multiBranch ? [{ key: 'branch', header: 'Chi nhánh', cell: (g: { branchName: string }) => <BranchChip name={g.branchName} /> }] : []),
                  { key: 'income', header: 'Tổng thu', align: 'right', nowrap: true, cell: (g) => <span className="text-emerald-700">{g.totalIncome > 0 ? formatVnd(g.totalIncome) : '—'}</span> },
                  { key: 'expense', header: 'Tổng chi', align: 'right', nowrap: true, cell: (g) => <span className="text-rose-700">{g.totalExpense > 0 ? formatVnd(g.totalExpense) : '—'}</span> },
                  { key: 'closing', header: 'Tồn quỹ', align: 'right', nowrap: true, cell: (g) => <span className="font-semibold">{formatVnd(g.closingBalance)}</span> },
                ]}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
