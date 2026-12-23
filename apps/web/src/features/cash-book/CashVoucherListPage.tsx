import { useMemo, useState } from 'react';
import { ArrowCircleDown, ArrowCircleUp, ArrowsLeftRight, DownloadSimple, Eye, Plus, Receipt, Scales } from '@phosphor-icons/react';
import type { CashVoucherStatus, ReferenceCatalogDirection } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { selectionColumn } from '../../shared/ui/selection-column';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatCardRow } from '../../shared/ui/StatCard';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { formatVnd } from '../../shared/format/currency';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { useHasPermission } from '../auth/usePermission';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { CashVoucherDetailDialog } from './CashVoucherDetailDialog';
import { CashVoucherFormDialog, type CashVoucherSubmitDto } from './CashVoucherFormDialog';
import { useCashVouchersQuery, useCreateCashVoucherMutation, useExportCashVouchersMutation } from './cash-voucher.queries';
import { useCashAccountsQuery } from './cash-account.queries';
import { TransferVoucherFormDialog } from './TransferVoucherFormDialog';

type DirectionTab = 'ALL' | ReferenceCatalogDirection;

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
 * "Phiếu thu / Phiếu chi" (Sổ quỹ & Thu chi GĐ1, mockup Artifact duyệt 2026-09-05) — List Screen
 * Pattern đúng khuôn `InvoiceListPage.tsx`/`CashierShiftListPage.tsx`. Tổng kết theo bộ lọc đang
 * xem lấy trực tiếp từ response (`totalIncomeAmount`/`totalExpenseAmount`/`pendingApprovalCount`),
 * không tự cộng lại ở web.
 */
export function CashVoucherListPage() {
  useBreadcrumb([{ label: 'Sổ quỹ & Thu chi' }, { label: 'Phiếu thu / Phiếu chi' }]);
  const canCreate = useHasPermission('cash_voucher', 'create');
  // "Chuyển quỹ" lập tay — CHỈ ai có `cash_account.manage` (mặc định clinic_admin), KHÁC hẳn
  // `cash_voucher.create` — tránh mở lỗ hổng để lễ tân tự ý điều chuyển tiền giữa 2 quỹ bất kỳ
  // (backend đã chặn cứng ở Service, đây chỉ ẩn nút cho gọn UI).
  const canManageAccounts = useHasPermission('cash_account', 'manage');

  const [dateFrom, setDateFrom] = useState(monthStartDateString());
  const [dateTo, setDateTo] = useState(getVietnamTodayDateString());
  const [direction, setDirection] = useState<DirectionTab>('ALL');
  const [status, setStatus] = useState<CashVoucherStatus | ''>('');
  const [createModal, setCreateModal] = useState<{ direction: ReferenceCatalogDirection } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [transferModalOpen, setTransferModalOpen] = useState(false);

  const listFilter = {
    from: dateFrom,
    to: dateTo,
    direction: direction === 'ALL' ? undefined : direction,
    status: status || undefined,
  };
  const listQuery = useCashVouchersQuery(listFilter);
  const incomeExpenseTypeQuery = useReferenceCatalogQuery('INCOME_EXPENSE_TYPE', true);
  const cashAccountsQuery = useCashAccountsQuery();
  const createMutation = useCreateCashVoucherMutation();
  const exportMutation = useExportCashVouchersMutation();

  const items = useMemo(() => listQuery.data?.items ?? [], [listQuery.data]);
  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const rowSelection = useRowSelection(itemIds);
  const incomeExpenseTypeName = useMemo(() => {
    const map = new Map((incomeExpenseTypeQuery.data?.items ?? []).map((i) => [i.code, i.name]));
    return (code: string | null) => (code === null ? 'Chuyển quỹ' : (map.get(code) ?? code));
  }, [incomeExpenseTypeQuery.data]);
  const cashAccountName = useMemo(() => {
    const map = new Map((cashAccountsQuery.data?.items ?? []).map((a) => [a.id, a.name]));
    return (id: string) => map.get(id) ?? '—';
  }, [cashAccountsQuery.data]);

  async function handleCreateSubmit(dto: CashVoucherSubmitDto) {
    return createMutation.mutateAsync({
      direction: dto.direction!,
      incomeExpenseTypeCode: dto.incomeExpenseTypeCode,
      cashAccountId: dto.cashAccountId,
      paymentMethodCode: dto.paymentMethodCode,
      amount: dto.amount,
      occurredAt: dto.occurredAt,
      partnerName: dto.partnerName,
      description: dto.description,
      note: dto.note,
    });
  }

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Phiếu thu / Phiếu chi</h1>

      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2.5 px-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <DateInput id="cv-date-from" value={dateFrom} onChange={setDateFrom} dense />
            <span className="text-xs text-slate-400">đến</span>
            <DateInput id="cv-date-to" value={dateTo} onChange={setDateTo} dense />
          </div>
          <div className="flex items-center gap-1 rounded-md border border-slate-300 p-1">
            {(
              [
                ['ALL', 'Tất cả'],
                ['INCOME', 'Thu'],
                ['EXPENSE', 'Chi'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setDirection(value)}
                className={`rounded px-3 py-1 text-xs font-semibold ${direction === value ? 'bg-blue-600 text-white' : 'text-slate-500 hover:bg-slate-100'}`}
              >
                {label}
              </button>
            ))}
          </div>
          <Combobox
            id="cv-status"
            value={status}
            onChange={(v) => setStatus(v as CashVoucherStatus | '')}
            options={[
              { value: '', label: 'Mọi trạng thái' },
              { value: 'POSTED', label: 'Đã ghi sổ' },
              { value: 'PENDING_APPROVAL', label: 'Chờ duyệt' },
              { value: 'REJECTED', label: 'Đã từ chối' },
            ]}
          />
        </div>
        <div className="flex flex-shrink-0 items-center gap-2">
          <Button type="button" variant="secondary" loading={exportMutation.isPending} onClick={() => exportMutation.mutate(listFilter)}>
            <DownloadSimple size={16} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          {canManageAccounts && (
            <Button type="button" variant="secondary" onClick={() => setTransferModalOpen(true)}>
              <ArrowsLeftRight size={16} weight="bold" aria-hidden="true" />
              Chuyển quỹ
            </Button>
          )}
          {canCreate && (
            <Button type="button" onClick={() => setCreateModal({ direction: 'INCOME' })}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              Lập phiếu
            </Button>
          )}
        </div>
      </div>

      {/* Dải KPI dùng chung `shared/ui/StatCard.tsx#StatCardRow` (redesign lần 2, 2026-09-07 —
          1 dải liền khối chia ngăn bằng đường kẻ mảnh, không còn thẻ/icon-vòng-tròn riêng từng ô). */}
      {listQuery.isSuccess && (
        <div className="flex flex-shrink-0 flex-wrap items-stretch gap-3">
          <StatCardRow
            items={[
              { icon: ArrowCircleDown, tone: 'emerald', label: 'Tổng thu', value: formatVnd(listQuery.data.totalIncomeAmount) },
              { icon: ArrowCircleUp, tone: 'rose', label: 'Tổng chi', value: formatVnd(listQuery.data.totalExpenseAmount) },
              {
                icon: Scales,
                tone: 'blue',
                label: 'Chênh lệch',
                value: formatVnd(listQuery.data.totalIncomeAmount - listQuery.data.totalExpenseAmount),
                emphasis: true,
              },
            ]}
          />
          {listQuery.data.pendingApprovalCount > 0 && (
            <div className="flex flex-none items-center gap-3 self-stretch rounded-xl bg-amber-500 px-5 py-4 text-white">
              <span className="whitespace-nowrap text-sm font-semibold">{listQuery.data.pendingApprovalCount} phiếu chờ duyệt</span>
            </div>
          )}
        </div>
      )}

      {listQuery.isError && (
        <ErrorBanner
          message={listQuery.error instanceof ApiError ? listQuery.error.message : 'Không tải được danh sách phiếu thu/chi.'}
          onRetry={() => void listQuery.refetch()}
        />
      )}

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={Receipt} title="Chưa có phiếu thu/chi nào" description="Lập phiếu để ghi nhận khoản thu/chi ngoài dịch vụ khám." />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <DataTable
          fill
          minWidth={960}
          ariaLabel="Danh sách phiếu thu/chi"
          rows={items}
          getRowKey={(item) => item.id}
          rowClassName={(item) => (rowSelection.isSelected(item.id) ? 'bg-blue-50' : undefined)}
          columns={[
            selectionColumn<(typeof items)[number]>(rowSelection, (item) => item.id, (item) => item.voucherNo),
            { key: 'voucher', header: 'Phiếu', nowrap: true, cell: (item) => <TwoLineCell main={item.voucherNo} sub={formatDateShort(item.occurredAt)} /> },
            {
              key: 'type',
              header: 'Loại thu chi',
              widthClassName: 'w-[22%]',
              truncate: true,
              cell: (item) => {
                const Icon = item.counterAccountId ? ArrowsLeftRight : item.direction === 'INCOME' ? ArrowCircleDown : ArrowCircleUp;
                const tone = item.counterAccountId ? 'text-blue-600' : item.direction === 'INCOME' ? 'text-emerald-600' : 'text-rose-600';
                const label = item.counterAccountId ? `${cashAccountName(item.cashAccountId)} → ${cashAccountName(item.counterAccountId)}` : incomeExpenseTypeName(item.incomeExpenseTypeCode);
                return (
                  <span className="flex min-w-0 items-center gap-1.5" title={label}>
                    <Icon size={14} weight="fill" className={`flex-shrink-0 ${tone}`} aria-hidden="true" />
                    <span className="min-w-0 truncate">{label}</span>
                  </span>
                );
              },
            },
            {
              key: 'description',
              header: 'Diễn giải',
              widthClassName: 'w-[28%]',
              truncate: true,
              cell: (item) => <TwoLineCell main={item.description} sub={[item.partnerName, item.isAutoGenerated ? 'Tự động' : null].filter(Boolean).join(' · ')} />,
            },
            {
              key: 'amount',
              header: 'Số tiền',
              align: 'right',
              nowrap: true,
              cell: (item) => (
                <span className={`font-semibold ${item.direction === 'INCOME' ? 'text-emerald-700' : 'text-rose-700'}`}>
                  {item.direction === 'INCOME' ? '+' : '−'}
                  {formatVnd(item.amount)}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Trạng thái',
              align: 'center',
              nowrap: true,
              cell: (item) => (
                <span className="inline-flex flex-col items-center gap-1">
                  <StatusBadge tone={STATUS_META[item.status].tone}>{STATUS_META[item.status].label}</StatusBadge>
                  {item.voided && <StatusBadge tone="neutral">Đã huỷ</StatusBadge>}
                </span>
              ),
            },
            { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: (item) => <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => setDetailId(item.id)} /> },
          ]}
        />
      )}

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {createModal && (
        <CashVoucherFormDialog
          mode="create"
          initialDirection={createModal.direction}
          submitting={createMutation.isPending}
          onCancel={() => setCreateModal(null)}
          onSubmit={handleCreateSubmit}
        />
      )}
      {detailId && <CashVoucherDetailDialog voucherId={detailId} onClose={() => setDetailId(null)} />}
      {transferModalOpen && <TransferVoucherFormDialog onCancel={() => setTransferModalOpen(false)} onDone={() => setTransferModalOpen(false)} />}
    </div>
  );
}
