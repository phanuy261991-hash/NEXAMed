import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, PencilSimple, Plus, Truck, X } from '@phosphor-icons/react';
import type { StockTransferStatus, StockTransferSummary } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { EmptyState } from '../../shared/ui/EmptyState';
import { DataTable } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { TabBar } from '../../shared/ui/TabBar';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { showBranchInfo } from '../branch/branch-visibility';
import { useWarehousesQuery } from '../drug/warehouse.queries';
import { useStockTransferPendingCountsQuery, useStockTransfersQuery } from './inventory.queries';
import { StockTransferRejectDialog } from './StockTransferRejectDialog';
import { nextTransferAction, TRANSFER_ACTION_LABEL, TRANSFER_STATUS_META, TRANSFER_STATUS_ORDER, varianceOverdueDays } from './stock-transfer-meta';

type Direction = 'out' | 'in';

const PAGE_LIMIT = 50;


function formatDateShort(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCDate()).padStart(2, '0')}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}-${vn.getUTCFullYear()}`;
}

/**
 * "Điều chuyển kho" — Kho Thuốc GĐ4 (docs/DECISIONS.md #170) + Đợt 2 chi nhánh (#233, mockup màn 4 đã duyệt). Công ty có từ 2 chi nhánh chia
 * 2 tab: "Phiếu đi" (kho gửi thuộc chi nhánh đang làm) và "Phiếu đến" (phiếu từ chi nhánh KHÁC, chỉ từ lúc Duyệt xuất). Công ty 1 chi nhánh: không
 * tab, không cột chi nhánh — giao diện như trước. Mỗi dòng có nút việc cần làm theo vai trò (Xác nhận nhận hàng / Xử lý chênh lệch / Xác nhận đã
 * nhận lại hàng) dẫn sang `StockTransferFormPage` ở đúng chế độ theo trạng thái phiếu.
 */
export function StockTransferListPage() {
  useBreadcrumb([{ label: 'Quản lý kho' }, { label: 'Điều chuyển kho' }]);
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const multiBranch = showBranchInfo(user);
  const currentBranchId = user?.currentBranchId ?? null;
  const canCreate = useHasPermission('stock_transfer', 'create');
  const canApprove = useHasPermission('stock_transfer', 'approve');

  const [direction, setDirection] = useState<Direction>('out');
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [warehouseId, setWarehouseId] = useState('');
  const [status, setStatus] = useState<StockTransferStatus | ''>('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [rejectTarget, setRejectTarget] = useState<StockTransferSummary | null>(null);

  const cursor = cursorStack[cursorStack.length - 1];
  const listQuery = useStockTransfersQuery({
    cursor,
    limit: PAGE_LIMIT,
    // Tab "Phiếu đi": lọc theo kho gửi; tab "Phiếu đến": lọc theo kho nhận (kho gửi thuộc chi nhánh khác nên không có danh sách để lọc).
    fromWarehouseId: direction === 'out' ? warehouseId || undefined : undefined,
    toWarehouseId: direction === 'in' ? warehouseId || undefined : undefined,
    status: status || undefined,
    q: debouncedQ.trim() || undefined,
    direction,
  });
  const warehousesQuery = useWarehousesQuery();
  const pendingCounts = useStockTransferPendingCountsQuery();

  const items = listQuery.data?.items ?? [];
  const incomingCount = pendingCounts.data?.incoming ?? 0;
  const toResolveCount = pendingCounts.data?.toResolve ?? 0;

  function changeDirection(next: Direction) {
    setDirection(next);
    setWarehouseId('');
    setStatus('');
    setCursorStack([]);
  }


  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Điều chuyển kho</h1>

      {multiBranch && (
        <TabBar
          variant="underline"
          active={direction}
          onChange={changeDirection}
          className="flex-shrink-0 px-1"
          tabs={[
            { id: 'out', label: 'Phiếu đi', badge: toResolveCount },
            { id: 'in', label: 'Phiếu đến', badge: incomingCount },
          ]}
        />
      )}

      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2.5 px-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursorStack([]);
            }}
            placeholder="Tìm theo số phiếu..."
            className="w-60 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <Combobox
            id="transfer-filter-warehouse"
            value={warehouseId}
            onChange={(v) => {
              setWarehouseId(v);
              setCursorStack([]);
            }}
            options={[{ value: '', label: direction === 'in' ? 'Kho nhận: Tất cả' : 'Kho gửi: Tất cả' }, ...(warehousesQuery.data?.items ?? []).map((w) => ({ value: w.id, label: w.name }))]}
          />
          <Combobox
            id="transfer-filter-status"
            value={status}
            onChange={(v) => {
              setStatus(v as StockTransferStatus | '');
              setCursorStack([]);
            }}
            options={[{ value: '', label: 'Trạng thái: Tất cả' }, ...TRANSFER_STATUS_ORDER.map((s) => ({ value: s, label: TRANSFER_STATUS_META[s].label }))]}
          />
        </div>
        {canCreate && (
          <Button type="button" onClick={() => navigate('/inventory/transfers/new')}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Tạo phiếu điều chuyển
          </Button>
        )}
      </div>

      {direction === 'in' && incomingCount > 0 && (
        <div role="status" className="flex-shrink-0 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Có <strong>{incomingCount} phiếu đang đến</strong> chi nhánh này đang chờ xác nhận nhận hàng.
        </div>
      )}
      {direction === 'out' && toResolveCount > 0 && (
        <div role="status" className="flex-shrink-0 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Có <strong>{toResolveCount} phiếu</strong> đang chờ chi nhánh này xử lý (nhận có chênh lệch hoặc bị từ chối nhận, cần xác nhận nhận lại hàng).
        </div>
      )}

      {listQuery.isError && (
        <ErrorBanner message={listQuery.error instanceof ApiError ? listQuery.error.message : 'Không tải được danh sách phiếu điều chuyển kho.'} onRetry={() => void listQuery.refetch()} />
      )}

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState
          icon={Truck}
          title={direction === 'in' ? 'Chưa có phiếu nào đang đến chi nhánh này' : 'Chưa có phiếu điều chuyển kho nào'}
          description={direction === 'in' ? 'Phiếu từ chi nhánh khác hiện ở đây từ lúc bên gửi Duyệt xuất.' : 'Tạo phiếu để chuyển hàng giữa các kho.'}
        />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <DataTable
          fill
          minWidth={960}
          ariaLabel="Danh sách phiếu điều chuyển kho"
          rows={items}
          getRowKey={(item) => item.id}
          rowClassName={(item) => [canApprove && nextTransferAction(item, currentBranchId) !== null ? 'bg-amber-50/50' : '', item.status === 'REJECTED' ? 'opacity-70' : ''].join(' ')}
          columns={[
            {
              key: 'transfer',
              header: 'Phiếu · ngày chuyển',
              nowrap: true,
              cell: (item) => (
                <TwoLineCell
                  main={<span className={item.status === 'REJECTED' ? 'line-through' : undefined}>{item.transferNo}</span>}
                  sub={item.shippedAt ? formatDateShort(item.shippedAt) : item.status === 'DRAFT' ? 'Chưa chuyển' : formatDateShort(item.occurredAt)}
                />
              ),
            },
            ...(direction === 'in'
              ? [
                  { key: 'from', header: 'Từ chi nhánh / kho', widthClassName: 'w-[24%]', truncate: true, cell: (item: StockTransferSummary) => <TwoLineCell main={item.fromBranchName} sub={item.fromWarehouseName} /> },
                  { key: 'to', header: 'Đến kho', widthClassName: 'w-[20%]', truncate: true, cell: (item: StockTransferSummary) => <span title={item.toWarehouseName}>{item.toWarehouseName}</span> },
                ]
              : [
                  {
                    key: 'route',
                    header: multiBranch ? 'Kho nguồn → Đến chi nhánh / kho' : 'Kho nguồn → Kho đích',
                    widthClassName: 'w-[34%]',
                    truncate: true,
                    cell: (item: StockTransferSummary) => (
                      <TwoLineCell
                        main={item.fromWarehouseName}
                        sub={`→ ${!multiBranch ? item.toWarehouseName : item.fromBranchId === item.toBranchId ? `${item.toWarehouseName} (cùng chi nhánh)` : `${item.toBranchName} / ${item.toWarehouseName}`}`}
                      />
                    ),
                  },
                ]),
            { key: 'lines', header: 'Số dòng', align: 'right', nowrap: true, cell: (item) => item.lineCount },
            ...(direction === 'out' ? [{ key: 'createdBy', header: 'Người tạo', widthClassName: 'w-[16%]', truncate: true, cell: (item: StockTransferSummary) => item.createdByName }] : []),
            {
              key: 'status',
              header: 'Trạng thái',
              align: 'center',
              nowrap: true,
              cell: (item) => {
                const overdueDays = varianceOverdueDays(item, Date.now());
                return (
                  <span className="inline-flex flex-col items-center gap-1">
                    <StatusBadge tone={TRANSFER_STATUS_META[item.status].tone}>{TRANSFER_STATUS_META[item.status].label}</StatusBadge>
                    {overdueDays !== null && <StatusBadge tone="danger">Quá hạn xử lý · {overdueDays} ngày</StatusBadge>}
                  </span>
                );
              },
            },
            {
              key: 'actions',
              header: 'Thao tác',
              align: 'right',
              nowrap: true,
              cell: (item) => {
                const action = canApprove ? nextTransferAction(item, currentBranchId) : null;
                return (
                  <div className="flex items-center justify-end gap-1.5">
                      <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => navigate(`/inventory/transfers/${item.id}`)} />
                      {item.status === 'DRAFT' && (
                        <>
                          {canCreate && <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => navigate(`/inventory/transfers/${item.id}`)} />}
                          {canApprove && <RowActionButton icon={X} label="Từ chối" tone="danger" onClick={() => setRejectTarget(item)} />}
                        </>
                      )}
                      {action && (
                        <button
                          type="button"
                          onClick={() => navigate(`/inventory/transfers/${item.id}`)}
                          className="flex items-center gap-1.5 whitespace-nowrap rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                        >
                          <Truck size={13} weight="bold" aria-hidden="true" />
                          {TRANSFER_ACTION_LABEL[action]}
                        </button>
                      )}
                  </div>
                );
              },
            },
          ]}
        />
      )}

      {listQuery.isSuccess && (cursorStack.length > 0 || listQuery.data.nextCursor) && (
        <div className="flex flex-shrink-0 items-center justify-center gap-2 py-1">
          <Button type="button" variant="secondary" disabled={cursorStack.length === 0} onClick={() => setCursorStack((s) => s.slice(0, -1))}>
            ← Trang trước
          </Button>
          <Button type="button" variant="secondary" disabled={!listQuery.data.nextCursor} onClick={() => setCursorStack((s) => [...s, listQuery.data!.nextCursor!])}>
            Trang sau →
          </Button>
        </div>
      )}

      {rejectTarget && (
        <StockTransferRejectDialog
          transferId={rejectTarget.id}
          transferNo={rejectTarget.transferNo}
          version={rejectTarget.version}
          onDone={() => setRejectTarget(null)}
          onClose={() => setRejectTarget(null)}
        />
      )}
    </div>
  );
}

// (RowActionButton "Duyệt xuất" cố ý KHÔNG đặt ở danh sách — Duyệt xuất cần xem lại đủ dòng hàng
// trước khi xác nhận, đúng khuôn "Sửa"/"Xem" điều hướng sang `StockTransferFormPage`, không có
// nút Duyệt trực-tiếp-trong-hàng như `stock_receipt`/`stock_count` — mockup đã chốt vậy vì Điều
// chuyển còn thêm khái niệm "kiểm đủ tồn kho nguồn" nên cần trang riêng để thấy rõ trước khi Duyệt.)
