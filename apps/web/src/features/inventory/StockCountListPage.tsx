import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, ClipboardText, Eye, PencilSimple, Plus, X } from '@phosphor-icons/react';
import type { StockCountStatus, StockCountSummary } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { EmptyState } from '../../shared/ui/EmptyState';
import { DataTable } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useHasPermission } from '../auth/usePermission';
import { useWarehousesQuery } from '../drug/warehouse.queries';
import { useApproveStockCountMutation, useStockCountsQuery } from './inventory.queries';
import { StockCountApproveReasonDialog } from './StockCountApproveReasonDialog';
import { StockCountRejectDialog } from './StockCountRejectDialog';

const PAGE_LIMIT = 50;

const STATUS_META: Record<StockCountStatus, { label: string; tone: StatusBadgeTone }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  POSTED: { label: 'Đã duyệt', tone: 'success' },
  REJECTED: { label: 'Từ chối', tone: 'danger' },
};

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCDate()).padStart(2, '0')}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}-${vn.getUTCFullYear()}`;
}

/**
 * "Kiểm kê" — Kho Thuốc GĐ4 (docs/DECISIONS.md #170, mockup `KiemKeList.dc.html` đã duyệt). List
 * Screen Pattern đúng khuôn `StockReceiptListPage.tsx` — Duyệt/Từ chối nằm NGAY TRONG hàng (đúng
 * mockup), "Sửa"/số phiếu điều hướng sang `StockCountFormPage` (trang riêng, không modal).
 */
export function StockCountListPage() {
  useBreadcrumb([{ label: 'Quản lý kho' }, { label: 'Kiểm kê' }]);
  const navigate = useNavigate();
  const canCreate = useHasPermission('stock_count', 'create');
  const canApprove = useHasPermission('stock_count', 'approve');

  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [warehouseId, setWarehouseId] = useState('');
  const [status, setStatus] = useState<StockCountStatus | ''>('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [rejectTarget, setRejectTarget] = useState<StockCountSummary | null>(null);
  const [approveReasonTarget, setApproveReasonTarget] = useState<StockCountSummary | null>(null);

  const cursor = cursorStack[cursorStack.length - 1];
  const listQuery = useStockCountsQuery({
    cursor,
    limit: PAGE_LIMIT,
    warehouseId: warehouseId || undefined,
    status: status || undefined,
    q: debouncedQ.trim() || undefined,
  });
  const warehousesQuery = useWarehousesQuery();
  const approveMutation = useApproveStockCountMutation();

  const items = listQuery.data?.items ?? [];

  async function handleApprove(item: StockCountSummary) {
    try {
      await approveMutation.mutateAsync({ id: item.id, body: { version: item.version } });
    } catch (err) {
      // Phiếu có dòng dư/thiếu (đọc tồn kho SỐNG lúc Duyệt) — mở popup bắt buộc nhập lý do rồi
      // duyệt lại, đúng khuôn `docs/DECISIONS.md` #171. Lỗi khác thì báo lỗi bình thường.
      if (err instanceof ApiError && err.code === 'STOCK_COUNT_APPROVAL_REASON_REQUIRED') {
        setApproveReasonTarget(item);
        return;
      }
      window.alert(err instanceof ApiError ? err.message : 'Duyệt phiếu thất bại, vui lòng thử lại.');
    }
  }

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Kiểm kê</h1>

      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2.5 px-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setCursorStack([]);
            }}
            placeholder="Tìm mã phiếu..."
            className="w-64 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          <Combobox
            id="count-filter-warehouse"
            value={warehouseId}
            onChange={(v) => {
              setWarehouseId(v);
              setCursorStack([]);
            }}
            options={[{ value: '', label: 'Tất cả kho' }, ...(warehousesQuery.data?.items ?? []).map((w) => ({ value: w.id, label: w.name }))]}
          />
          <Combobox
            id="count-filter-status"
            value={status}
            onChange={(v) => {
              setStatus(v as StockCountStatus | '');
              setCursorStack([]);
            }}
            options={[
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'DRAFT', label: 'Nháp' },
              { value: 'POSTED', label: 'Đã duyệt' },
              { value: 'REJECTED', label: 'Từ chối' },
            ]}
          />
        </div>
        {canCreate && (
          <Button type="button" onClick={() => navigate('/inventory/counts/new')}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Tạo phiếu kiểm kê
          </Button>
        )}
      </div>

      {listQuery.isError && (
        <ErrorBanner message={listQuery.error instanceof ApiError ? listQuery.error.message : 'Không tải được danh sách phiếu kiểm kê.'} onRetry={() => void listQuery.refetch()} />
      )}

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={ClipboardText} title="Chưa có phiếu kiểm kê nào" description="Tạo phiếu kiểm kê để đối chiếu tồn kho thực tế với hệ thống." />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <DataTable
          fill
          minWidth={900}
          ariaLabel="Danh sách phiếu kiểm kê"
          rows={items}
          getRowKey={(item) => item.id}
          columns={[
            { key: 'count', header: 'Phiếu kiểm kê', nowrap: true, cell: (item) => <TwoLineCell main={item.countNo} sub={formatDateShort(item.occurredAt)} /> },
            { key: 'warehouse', header: 'Kho', widthClassName: 'w-[24%]', truncate: true, cell: (item) => <span title={item.warehouseName}>{item.warehouseName}</span> },
            { key: 'lines', header: 'Số dòng', align: 'right', nowrap: true, cell: (item) => item.lineCount },
            { key: 'createdBy', header: 'Người tạo', widthClassName: 'w-[18%]', truncate: true, cell: (item) => item.createdByName },
            { key: 'approvedBy', header: 'Người duyệt', widthClassName: 'w-[18%]', truncate: true, cell: (item) => item.approvedByName ?? <span className="text-slate-400">—</span> },
            { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (item) => <StatusBadge tone={STATUS_META[item.status].tone}>{STATUS_META[item.status].label}</StatusBadge> },
            {
              key: 'actions',
              header: 'Thao tác',
              align: 'right',
              nowrap: true,
              cell: (item) => (
                <div className="flex items-center justify-end gap-1.5">
                    <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => navigate(`/inventory/counts/${item.id}`)} />
                    {item.status === 'DRAFT' && (
                      <>
                        {canCreate && <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => navigate(`/inventory/counts/${item.id}`)} />}
                        {canApprove && (
                          <>
                            <RowActionButton icon={X} label="Từ chối" tone="danger" onClick={() => setRejectTarget(item)} />
                            <RowActionButton icon={Check} label="Duyệt" tone="success" disabled={approveMutation.isPending} onClick={() => void handleApprove(item)} />
                          </>
                        )}
                      </>
                    )}
                </div>
              ),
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
        <StockCountRejectDialog
          countId={rejectTarget.id}
          countNo={rejectTarget.countNo}
          version={rejectTarget.version}
          onDone={() => setRejectTarget(null)}
          onClose={() => setRejectTarget(null)}
        />
      )}
      {approveReasonTarget && (
        <StockCountApproveReasonDialog
          countId={approveReasonTarget.id}
          countNo={approveReasonTarget.countNo}
          version={approveReasonTarget.version}
          onDone={() => setApproveReasonTarget(null)}
          onClose={() => setApproveReasonTarget(null)}
        />
      )}
    </div>
  );
}
