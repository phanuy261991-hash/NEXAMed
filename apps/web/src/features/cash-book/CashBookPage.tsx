import { useEffect, useMemo, useState } from 'react';
import { ArrowCircleDown, ArrowCircleUp, ArrowsLeftRight, BookOpen, DownloadSimple, Wallet } from '@phosphor-icons/react';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { EmptyState } from '../../shared/ui/EmptyState';
import { Skeleton } from '../../shared/ui/Skeleton';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { buildCashBookLedgerPrintSpec } from '../report/report-print-builders';
import { StatCardRow } from '../../shared/ui/StatCard';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { ApiError } from '../../shared/api/client';
import { formatVnd } from '../../shared/format/currency';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { BranchChip, useIsOtherBranch } from '../branch/BranchChip';
import { useReportScope } from '../branch/useReportScope';
import { useAuthStore } from '../auth/auth.store';
import { useCashBookLedgerAccountsQuery, useCashBookLedgerQuery, useExportCashBookLedgerMutation } from './cash-book-ledger.queries';

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCDate()).padStart(2, '0')}/${String(vn.getUTCMonth() + 1).padStart(2, '0')}/${vn.getUTCFullYear()}`;
}

/** Chi nhánh của quỹ đang chọn trong danh sách quỹ (rỗng nếu chưa chọn). */
function ledgerBranchIdOf(accounts: { id: string; branchId: string }[], cashAccountId: string): string | undefined {
  return accounts.find((a) => a.id === cashAccountId)?.branchId;
}

function monthStartDateString(): string {
  return `${getVietnamTodayDateString().slice(0, 7)}-01`;
}

const ENTRY_TYPE_META: Record<string, { label: string; icon: typeof ArrowCircleDown }> = {
  INVOICE_PAYMENT: { label: 'Thu tiền khám', icon: ArrowCircleDown },
  INVOICE_REFUND: { label: 'Hoàn tiền khám', icon: ArrowCircleUp },
  VACCINE_PACK_PAYMENT: { label: 'Thu tiền gói tiêm', icon: ArrowCircleDown },
  VACCINE_PACK_REFUND: { label: 'Hoàn tiền gói tiêm', icon: ArrowCircleUp },
  MATERNITY_PACK_PAYMENT: { label: 'Thu tiền gói thai sản', icon: ArrowCircleDown },
  MATERNITY_PACK_REFUND: { label: 'Hoàn tiền gói thai sản', icon: ArrowCircleUp },
  VOUCHER_INCOME: { label: 'Phiếu thu', icon: ArrowCircleDown },
  VOUCHER_EXPENSE: { label: 'Phiếu chi', icon: ArrowCircleUp },
  TRANSFER_IN: { label: 'Chuyển quỹ đến', icon: ArrowsLeftRight },
  TRANSFER_OUT: { label: 'Chuyển quỹ đi', icon: ArrowsLeftRight },
};

/**
 * "Sổ quỹ" (Sổ quỹ & Thu chi GĐ2) — chọn 1 quỹ, xem MỌI chứng từ ảnh hưởng số dư của quỹ đó
 * (`payment` lượt khám + `cash_voucher`) kèm số dư luỹ kế. Server LUÔN tính `runningBalance` theo
 * thứ tự CŨ→MỚI (bắt buộc cho đúng phép cộng dồn), nhưng HIỂN THỊ đảo lại MỚI→CŨ (chủ dự án phản
 * hồi 2026-09-07: sắp cũ→mới trước đây bắt phải cuộn xuống cuối mới thấy số dư hiện tại, bất tiện —
 * đổi cho khớp List Screen Pattern chung của app, mới nhất luôn ở trên). Mỗi dòng đã mang sẵn đúng
 * `runningBalance` của nó nên đảo thứ tự hiển thị không ảnh hưởng gì tới số liệu. `cash_voucher.read`
 * — cùng quyền "Phiếu thu/Phiếu chi" (receptionist+clinic_admin), khác "Báo cáo dòng tiền" (chỉ
 * clinic_admin).
 */
export function CashBookPage() {
  useBreadcrumb([{ label: 'Sổ quỹ & Thu chi' }, { label: 'Sổ quỹ' }]);

  // Người có quyền "Xem báo cáo toàn công ty" chọn được quỹ của chi nhánh khác (chỉ xem) — Đợt 3, #235. Người khác chỉ thấy quỹ chi nhánh đang làm như trước.
  const reportScope = useReportScope();
  const currentBranchId = useAuthStore((s) => s.user?.currentBranchId ?? null);
  const cashAccountsQuery = useCashBookLedgerAccountsQuery(reportScope.canChoose ? 'all' : 'current');
  const accounts = useMemo(() => cashAccountsQuery.data?.items.filter((a) => a.isActive) ?? [], [cashAccountsQuery.data]);

  const [cashAccountId, setCashAccountId] = useState('');
  const [dateFrom, setDateFrom] = useState(monthStartDateString());
  const [dateTo, setDateTo] = useState(getVietnamTodayDateString());

  useEffect(() => {
    if (cashAccountId === '' && accounts.length > 0) {
      // Ưu tiên quỹ tiền mặt mặc định của CHI NHÁNH ĐANG LÀM (danh sách gộp có thể xếp chi nhánh khác lên trước).
      const own = accounts.filter((a) => a.branchId === currentBranchId);
      const pool = own.length > 0 ? own : accounts;
      setCashAccountId(pool.find((a) => a.isDefault && a.type === 'CASH')?.id ?? pool[0]!.id);
    }
  }, [accounts, cashAccountId, currentBranchId]);

  // Từ 2 chi nhánh trở lên trong danh sách quỹ thì ghi tên chi nhánh cạnh tên quỹ.
  const multiBranch = new Set(accounts.map((a) => a.branchId)).size > 1;
  const viewingOtherBranch = useIsOtherBranch(ledgerBranchIdOf(accounts, cashAccountId));

  const ledgerQuery = useCashBookLedgerQuery({ cashAccountId, from: dateFrom, to: dateTo }, cashAccountId !== '');
  const exportMutation = useExportCashBookLedgerMutation();
  const printSpec = useMemo(
    () => (ledgerQuery.data ? buildCashBookLedgerPrintSpec(ledgerQuery.data, { from: dateFrom, to: dateTo, accountLabel: accounts.find((a) => a.id === cashAccountId)?.name ?? ledgerQuery.data.cashAccountName }) : null),
    [ledgerQuery.data, dateFrom, dateTo, accounts, cashAccountId],
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-6">
      <div className="flex flex-shrink-0 flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cb-account" className="text-sm font-semibold text-slate-800">
              Quỹ
            </label>
            <Combobox
              id="cb-account"
              value={cashAccountId}
              onChange={setCashAccountId}
              className={multiBranch ? 'min-w-[340px]' : 'min-w-[220px]'}
              options={accounts.map((a) => ({
                value: a.id,
                label: `${a.name}${a.type === 'DRAWER' && a.ownerUserName ? ` — Két riêng của ${a.ownerUserName}` : ''}${multiBranch ? ` · ${a.branchName}` : ''}`,
              }))}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cb-from" className="text-sm font-semibold text-slate-800">
              Từ ngày
            </label>
            <DateInput id="cb-from" value={dateFrom} onChange={setDateFrom} dense />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="cb-to" className="text-sm font-semibold text-slate-800">
              Đến ngày
            </label>
            <DateInput id="cb-to" value={dateTo} onChange={setDateTo} dense />
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            loading={exportMutation.isPending}
            disabled={cashAccountId === ''}
            onClick={() => exportMutation.mutate({ cashAccountId, from: dateFrom, to: dateTo })}
          >
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          <ReportPrintAction spec={printSpec} />
        </div>
      </div>

      {multiBranch && ledgerQuery.isSuccess && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
          <span className="font-medium">Quỹ đang xem thuộc:</span>
          <BranchChip name={ledgerQuery.data.branchName} otherBranch={viewingOtherBranch} />
        </div>
      )}
      {viewingOtherBranch && ledgerQuery.isSuccess && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">
          Bạn đang xem quỹ của {ledgerQuery.data.branchName}. Chỉ xem số phiếu và số tiền, không mở được phiếu của chi nhánh này.
        </div>
      )}

      {/* Dải KPI dùng chung `shared/ui/StatCard.tsx#StatCardRow` — "Số dư cuối kỳ" là số liệu thật
          sự cần chú ý nên `emphasis`, "Số dư đầu kỳ" giữ tông trung tính. */}
      {ledgerQuery.isSuccess && (
        <div className="flex flex-shrink-0 flex-wrap items-stretch gap-3">
          <StatCardRow
            items={[
              { icon: Wallet, tone: 'slate', label: 'Số dư đầu kỳ', value: formatVnd(ledgerQuery.data.openingBalance) },
              { icon: BookOpen, tone: 'blue', label: 'Số dư cuối kỳ', value: formatVnd(ledgerQuery.data.closingBalance), emphasis: true },
            ]}
          />
        </div>
      )}

      {cashAccountsQuery.isError && <ErrorBanner error={cashAccountsQuery.error} message="Không tải được danh sách quỹ." onRetry={() => void cashAccountsQuery.refetch()} />}

      {ledgerQuery.isError && (
        <ErrorBanner message={ledgerQuery.error instanceof ApiError ? ledgerQuery.error.message : 'Không tải được Sổ quỹ.'} onRetry={() => void ledgerQuery.refetch()} />
      )}

      {ledgerQuery.isPending && cashAccountId !== '' && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {ledgerQuery.isSuccess && ledgerQuery.data.entries.length === 0 && (
        <EmptyState icon={BookOpen} title="Chưa có chứng từ nào" description="Chưa có giao dịch nào ảnh hưởng tới quỹ này trong khoảng ngày đã chọn." />
      )}

      {ledgerQuery.isSuccess && ledgerQuery.data.entries.length > 0 && (
        <DataTable
          fill
          minWidth={900}
          ariaLabel="Sổ quỹ"
          rows={[...ledgerQuery.data.entries].reverse()}
          getRowKey={(entry) => entry.id}
          columns={[
            { key: 'date', header: 'Ngày', align: 'center', nowrap: true, cell: (entry) => formatDateShort(entry.occurredAt) },
            {
              key: 'type',
              header: 'Loại chứng từ',
              nowrap: true,
              cell: (entry) => {
                const meta = ENTRY_TYPE_META[entry.entryType];
                const Icon = meta?.icon ?? ArrowCircleDown;
                return (
                  <span className="inline-flex items-center gap-1.5">
                    <Icon size={14} weight="fill" className={`flex-shrink-0 ${entry.amountSigned >= 0 ? 'text-emerald-600' : 'text-rose-600'}`} aria-hidden="true" />
                    {meta?.label ?? entry.entryType}
                  </span>
                );
              },
            },
            { key: 'description', header: 'Diễn giải', widthClassName: 'w-[42%]', truncate: true, cell: (entry) => <TwoLineCell main={entry.description} sub={entry.referenceNo} /> },
            {
              key: 'amount',
              header: 'Số tiền',
              align: 'right',
              nowrap: true,
              cell: (entry) => (
                <span className={`font-semibold ${entry.amountSigned >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {entry.amountSigned >= 0 ? '+' : '−'}
                  {formatVnd(Math.abs(entry.amountSigned))}
                </span>
              ),
            },
            { key: 'balance', header: 'Số dư luỹ kế', align: 'right', nowrap: true, cell: (entry) => <span className="font-semibold">{formatVnd(entry.runningBalance)}</span> },
          ]}
        />
      )}
    </div>
  );
}
