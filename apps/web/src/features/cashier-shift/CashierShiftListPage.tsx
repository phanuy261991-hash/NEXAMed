import { useState } from 'react';
import { Clock, CurrencyCircleDollar, Eye, Receipt, Warning } from '@phosphor-icons/react';
import type { CashierShiftListItem } from '@nexamed/shared';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Combobox } from '../../shared/ui/Combobox';
import { CollapsibleSearch } from '../../shared/ui/CollapsibleSearch';
import { dateRangeChip, DateRangeFilter, FilterChips, FilterField, FilterPopover } from '../../shared/ui/FilterPopover';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { formatVnd } from '../../shared/format/currency';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useUserAccountsQuery } from '../user-account/user-account.queries';
import { useCashierShiftListQuery } from './cashier-shift.queries';
import { CashierShiftDetailDialog } from './CashierShiftDetailDialog';

/** Chỉ 2 vai trò có `cashier_shift.create` (xem `packages/core/src/rbac/permissions.ts`) mới thực sự mở/chốt ca được. */
const CASHIER_ROLES = ['receptionist', 'clinic_admin'];

const ROW_HEIGHT_PX = 60;
type StatusTab = 'all' | 'ok' | 'bad';

function monthStartDateString(): string {
  return `${getVietnamTodayDateString().slice(0, 7)}-01`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  const dd = String(vn.getUTCDate()).padStart(2, '0');
  const mm = String(vn.getUTCMonth() + 1).padStart(2, '0');
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const min = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${min} ${dd}/${mm}`;
}

function matchesSearch(item: CashierShiftListItem, q: string): boolean {
  if (q === '') return true;
  const needle = q.trim().toLowerCase();
  return item.shiftNo.toLowerCase().includes(needle) || item.cashierName.toLowerCase().includes(needle);
}

/**
 * "Danh sách phiếu chốt ca" (Quản lý/Kế toán) — tra cứu lịch sử, xử lý chênh lệch, duyệt phiếu.
 * Mockup duyệt 2026-09-03. Bộ lọc "Thu ngân" (03/09/2026, bổ sung sau — dùng lại `GET /users` có
 * sẵn thay vì dựng endpoint liệt kê thu ngân riêng, đúng khuôn `ActivityLogPage.tsx`; trang này chỉ
 * `clinic_admin` truy cập được nên chắc chắn có sẵn `user_account.read`).
 */
export function CashierShiftListPage() {
  useBreadcrumb([{ label: 'Thu ngân' }, { label: 'Phiếu chốt ca' }]);

  const [dateFrom, setDateFrom] = useState(monthStartDateString());
  const [dateTo, setDateTo] = useState(getVietnamTodayDateString());
  const [tab, setTab] = useState<StatusTab>('all');
  const [search, setSearch] = useState('');
  const [cashierId, setCashierId] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const usersQuery = useUserAccountsQuery();
  const cashiers = (usersQuery.data?.items ?? []).filter((u) => u.roleNames.some((r) => CASHIER_ROLES.includes(r)));

  const listQuery = useCashierShiftListQuery({
    dateFrom,
    dateTo,
    status: tab === 'all' ? undefined : tab,
    cashierId: cashierId || undefined,
  });

  const items = (listQuery.data?.items ?? []).filter((item) => matchesSearch(item, search));

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Phiếu chốt ca</h1>

      <div className="flex flex-shrink-0 flex-wrap items-center gap-2.5 px-1">
        <CollapsibleSearch value={search} onChange={setSearch} placeholder="Tìm theo tên thu ngân, mã phiếu..." ariaLabel="Tìm theo tên thu ngân hoặc mã phiếu" width={280} />
        <FilterPopover
          activeCount={(dateFrom !== monthStartDateString() || dateTo !== getVietnamTodayDateString() ? 1 : 0) + (cashierId ? 1 : 0)}
          onReset={() => {
            setDateFrom(monthStartDateString());
            setDateTo(getVietnamTodayDateString());
            setCashierId('');
          }}
        >
          <DateRangeFilter idPrefix="cs-date" from={dateFrom} to={dateTo} onFromChange={setDateFrom} onToChange={setDateTo} />
          <FilterField label="Thu ngân" htmlFor="cs-cashier">
            <Combobox
              id="cs-cashier"
              value={cashierId}
              onChange={setCashierId}
              options={[{ value: '', label: 'Tất cả thu ngân' }, ...cashiers.map((u) => ({ value: u.id, label: u.displayName ?? u.fullName }))]}
            />
          </FilterField>
        </FilterPopover>
        <FilterChips
          chips={[
            ...dateRangeChip(dateFrom, dateTo),
            ...(cashierId ? [{ key: 'cashier', label: 'Thu ngân', value: cashiers.find((u) => u.id === cashierId)?.displayName ?? cashiers.find((u) => u.id === cashierId)?.fullName ?? '…', onRemove: () => setCashierId('') }] : []),
          ]}
        />
      </div>

      <TabBar
        tabs={[
          { id: 'all', label: 'Tất cả' },
          { id: 'ok', label: 'Khớp tiền' },
          { id: 'bad', label: 'Lệch tiền' },
        ]}
        active={tab}
        onChange={setTab}
        className="flex-shrink-0 border-b border-slate-200 px-1"
      />

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isError && <ListLoadError error={listQuery.error} fallbackMessage="Không tải được danh sách phiếu chốt ca." onRetry={() => void listQuery.refetch()} />}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={Receipt} title="Không có phiếu chốt ca nào" description="Chưa có ca nào được chốt trong khoảng thời gian đang lọc." />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
          <div role="table" aria-label="Danh sách phiếu chốt ca" className="scroll-hover h-full overflow-y-auto">
            <div
              role="row"
              className="grid grid-cols-[140px_130px_1fr_120px_140px_140px_130px_130px_100px] border-b-2 border-blue-600 bg-slate-100 px-4 text-xs font-semibold uppercase tracking-wide text-slate-800"
            >
              <div className="py-2.5 text-center">Mã phiếu</div>
              <div className="py-2.5 text-center">Ngày / Giờ chốt</div>
              <div className="py-2.5 text-left">Thu ngân</div>
              <div className="py-2.5 text-center">Ca</div>
              <div className="py-2.5 text-center">Tiền hệ thống</div>
              <div className="py-2.5 text-center">Tiền thực tế</div>
              <div className="py-2.5 text-center">Chênh lệch</div>
              <div className="py-2.5 text-center">Trạng thái</div>
              <div className="py-2.5 text-center">Hành động</div>
            </div>
            {items.map((item) => (
              <div
                key={item.id}
                role="row"
                style={{ minHeight: ROW_HEIGHT_PX }}
                className="grid w-full grid-cols-[140px_130px_1fr_120px_140px_140px_130px_130px_100px] items-center border-b border-slate-100 px-4 text-left text-sm hover:bg-slate-50"
              >
                <div role="cell" className="text-center font-semibold text-slate-800">{item.shiftNo}</div>
                <div role="cell" className="text-center font-medium text-slate-700">{item.closedAt ? formatDateTime(item.closedAt) : '—'}</div>
                <div role="cell" className="truncate font-medium text-slate-900">{item.cashierName}</div>
                <div role="cell" className="text-center font-medium text-slate-600">{item.shiftLabel}</div>
                <div role="cell" className="text-center font-medium text-slate-700">{item.expectedCashAmount !== null ? formatVnd(item.expectedCashAmount) : '—'}</div>
                <div role="cell" className="text-center font-semibold text-slate-900">{item.countedCashAmount !== null ? formatVnd(item.countedCashAmount) : '—'}</div>
                <div role="cell" className={`text-center font-semibold ${item.cashDiscrepancyAmount === 0 ? 'text-slate-300' : 'text-rose-600'}`}>
                  {item.cashDiscrepancyAmount === 0 ? '—' : formatVnd(item.cashDiscrepancyAmount)}
                </div>
                <div role="cell" className="text-center">
                  <StatusBadge tone={item.status === 'APPROVED' ? 'success' : 'warning'}>{item.status === 'APPROVED' ? 'Đã duyệt' : 'Đã chốt'}</StatusBadge>
                  {item.editedAt && <StatusBadge tone="info">Đã chỉnh sửa</StatusBadge>}
                </div>
                <div role="cell" className="flex items-center justify-center">
                  <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => setSelectedId(item.id)} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {listQuery.isSuccess && (
        <div className="flex flex-shrink-0 flex-wrap items-stretch overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex min-w-[170px] flex-1 items-center justify-center gap-3 px-5 py-3.5">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-blue-50 text-blue-600">
              <Receipt size={20} weight="regular" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tổng số ca</span>
              <span className="text-xl font-semibold tabular-nums text-slate-900">{listQuery.data.totalCount} ca</span>
            </div>
          </div>
          <div className="flex min-w-[170px] flex-1 items-center justify-center gap-3 border-l border-slate-100 px-5 py-3.5">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
              <CurrencyCircleDollar size={20} weight="regular" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tổng tiền mặt nộp về</span>
              <span className="text-xl font-semibold tabular-nums text-slate-900">{formatVnd(listQuery.data.totalSubmittedAmount)}</span>
            </div>
          </div>
          <div className="flex min-w-[170px] flex-1 items-center justify-center gap-3 border-l border-slate-100 px-5 py-3.5">
            <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-amber-50 text-amber-600">
              <Clock size={20} weight="regular" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Chờ duyệt</span>
              <span className="text-xl font-semibold tabular-nums text-slate-900">{listQuery.data.pendingApprovalCount} ca</span>
            </div>
          </div>
          <div className="flex flex-none items-center gap-3 self-stretch bg-rose-600 px-5 py-3.5 text-white">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-white/20">
              <Warning size={18} weight="fill" aria-hidden="true" />
            </div>
            <div className="flex flex-col">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-rose-100">Có chênh lệch — cần xử lý</span>
              <span className="text-xl font-semibold tabular-nums">
                {listQuery.data.discrepancyCount} ca · {formatVnd(listQuery.data.discrepancyTotalAmount)}
              </span>
            </div>
          </div>
        </div>
      )}

      {selectedId && <CashierShiftDetailDialog id={selectedId} onClose={() => setSelectedId(null)} />}
    </div>
  );
}
