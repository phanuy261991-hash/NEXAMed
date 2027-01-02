import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, HandCoins } from '@phosphor-icons/react';
import type { CashVoucherStatus } from '@nexamed/shared';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Combobox } from '../../shared/ui/Combobox';
import { dateRangeChip, DateRangeFilter, FilterChips, FilterField, FilterPopover } from '../../shared/ui/FilterPopover';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { DataTable } from '../../shared/ui/DataTable';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { BranchChip, useIsOtherBranch, useShowBranchInfo } from '../branch/BranchChip';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { formatVnd } from '../../shared/format/currency';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useSuppliersQuery } from '../drug/supplier.queries';
import { useSupplierDebtPaymentsQuery } from './supplier-debt.queries';

const STATUS_META: Record<CashVoucherStatus, { label: string; tone: StatusBadgeTone }> = {
  POSTED: { label: 'Đã ghi sổ', tone: 'success' },
  PENDING_APPROVAL: { label: 'Chờ duyệt', tone: 'warning' },
  REJECTED: { label: 'Đã từ chối', tone: 'danger' },
};

function monthStartDateString(): string {
  return `${getVietnamTodayDateString().slice(0, 7)}-01`;
}

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCDate()).padStart(2, '0')}/${String(vn.getUTCMonth() + 1).padStart(2, '0')}/${vn.getUTCFullYear()}`;
}

/**
 * "Phiếu thanh toán NCC" (`/suppliers/payments`, Phần B — docs/DECISIONS.md #180/#182, kế hoạch kỹ
 * thuật mục 7 màn 8) — lịch sử MỌI phiếu chi/thu gắn NCC (Trả ngay lúc nhập LẪN Thanh toán công nợ
 * đứng riêng), lọc theo NCC/ngày/trạng thái. Chỉ đọc — duyệt/từ chối/huỷ phiếu vẫn làm ở trang
 * "Phiếu thu / Phiếu chi" chung (đúng RBAC `cash_voucher.approve`, khác `supplier_debt.read` gác
 * trang này).
 */
function PaymentRowBranchChip({ branchId, branchName }: { branchId: string; branchName: string }) {
  const other = useIsOtherBranch(branchId);
  return <BranchChip name={branchName} otherBranch={other} />;
}

export function SupplierPaymentListPage() {
  useBreadcrumb([{ label: 'Quản lý nhà cung cấp' }, { label: 'Phiếu thanh toán NCC' }]);
  const navigate = useNavigate();
  const showBranch = useShowBranchInfo();

  const [supplierId, setSupplierId] = useState('');
  const [dateFrom, setDateFrom] = useState(monthStartDateString());
  const [dateTo, setDateTo] = useState(getVietnamTodayDateString());
  const [status, setStatus] = useState<CashVoucherStatus | ''>('');

  const suppliersQuery = useSuppliersQuery(true);
  const listQuery = useSupplierDebtPaymentsQuery({ supplierId: supplierId || undefined, from: dateFrom, to: dateTo, status: status || undefined });

  const supplierOptions = useMemo(
    () => [{ value: '', label: 'Tất cả nhà cung cấp' }, ...(suppliersQuery.data?.items ?? []).map((s) => ({ value: s.id, label: s.name }))],
    [suppliersQuery.data],
  );
  const items = listQuery.data?.items ?? [];

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Phiếu thanh toán NCC</h1>

      <div className="flex flex-shrink-0 flex-wrap items-center gap-2.5 px-1">
        <FilterPopover
          activeCount={(supplierId ? 1 : 0) + (dateFrom !== monthStartDateString() || dateTo !== getVietnamTodayDateString() ? 1 : 0) + (status ? 1 : 0)}
          onReset={() => {
            setSupplierId('');
            setDateFrom(monthStartDateString());
            setDateTo(getVietnamTodayDateString());
            setStatus('');
          }}
        >
          <FilterField label="Nhà cung cấp" htmlFor="payment-filter-supplier">
            <Combobox id="payment-filter-supplier" value={supplierId} onChange={setSupplierId} options={supplierOptions} />
          </FilterField>
          <DateRangeFilter idPrefix="payment-date" from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} />
          <FilterField label="Trạng thái" htmlFor="payment-filter-status">
            <Combobox
              id="payment-filter-status"
              value={status}
              onChange={(v) => setStatus(v as CashVoucherStatus | '')}
              options={[
                { value: '', label: 'Mọi trạng thái' },
                { value: 'POSTED', label: 'Đã ghi sổ' },
                { value: 'PENDING_APPROVAL', label: 'Chờ duyệt' },
                { value: 'REJECTED', label: 'Đã từ chối' },
              ]}
            />
          </FilterField>
        </FilterPopover>
        <FilterChips
          chips={[
            ...dateRangeChip(dateFrom, dateTo),
            ...(supplierId ? [{ key: 'supplier', label: 'Nhà cung cấp', value: suppliersQuery.data?.items.find((s) => s.id === supplierId)?.name ?? '…', onRemove: () => setSupplierId('') }] : []),
            ...(status ? [{ key: 'status', label: 'Trạng thái', value: STATUS_META[status].label, onRemove: () => setStatus('') }] : []),
          ]}
        />
      </div>

      {listQuery.isSuccess && listQuery.data.pendingApprovalCount > 0 && (
        <div className="flex flex-shrink-0 items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-white">
          <span className="text-sm font-semibold">{listQuery.data.pendingApprovalCount} phiếu chờ duyệt — duyệt tại trang "Phiếu thu / Phiếu chi"</span>
        </div>
      )}

      {listQuery.isError && <ErrorBanner error={listQuery.error} message="Không tải được danh sách thanh toán." onRetry={() => void listQuery.refetch()} />}

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={HandCoins} title="Chưa có khoản thanh toán nào" description="Trả ngay lúc nhập hàng hoặc lập Thanh toán công nợ ở trang chi tiết nhà cung cấp." />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <DataTable
          fill
          minWidth={showBranch ? 960 : 900}
          ariaLabel="Thanh toán nhà cung cấp"
          rows={items}
          getRowKey={(p) => p.id}
          rowClassName={(p) => (p.voided ? 'opacity-50' : undefined)}
          columns={[
            { key: 'voucher', header: 'Phiếu', nowrap: true, cell: (p) => <TwoLineCell main={p.voided ? `${p.voucherNo} (đã huỷ)` : p.voucherNo} sub={formatDateShort(p.occurredAt)} /> },
            { key: 'supplier', header: 'Nhà cung cấp', widthClassName: 'w-[22%]', truncate: true, cell: (p) => <span title={p.supplierName}>{p.supplierName}</span> },
            ...(showBranch ? [{ key: 'branch', header: 'Chi nhánh', cell: (p: (typeof items)[number]) => <PaymentRowBranchChip branchId={p.branchId} branchName={p.branchName} /> }] : []),
            { key: 'description', header: 'Diễn giải', widthClassName: 'w-[26%]', truncate: true, cell: (p) => <span title={p.description}>{p.description}</span> },
            {
              key: 'amount',
              header: 'Số tiền',
              align: 'right',
              nowrap: true,
              cell: (p) => (
                <span className={`font-semibold ${p.direction === 'INCOME' ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {p.direction === 'INCOME' ? '+' : '−'}
                  {formatVnd(p.amount)}
                </span>
              ),
            },
            { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (p) => <StatusBadge tone={STATUS_META[p.status].tone}>{STATUS_META[p.status].label}</StatusBadge> },
            { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: (p) => <RowActionButton icon={Eye} label="Xem NCC" tone="neutral" onClick={() => navigate(`/suppliers/${p.supplierId}`)} /> },
          ]}
        />
      )}
    </div>
  );
}
