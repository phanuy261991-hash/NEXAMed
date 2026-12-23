import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { Check, Export, Eye, PencilSimple, Plus, Prohibit, X } from '@phosphor-icons/react';
import type { StockIssueStatus, StockIssueSummary, StockIssueType } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { CollapsibleSearch } from '../../shared/ui/CollapsibleSearch';
import { FilterChips, FilterField, FilterPopover } from '../../shared/ui/FilterPopover';
import { EmptyState } from '../../shared/ui/EmptyState';
import { DataTable } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { formatVnd } from '../../shared/format/currency';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useHasPermission } from '../auth/usePermission';
import { useWarehousesQuery } from '../drug/warehouse.queries';
import { useCreateSupplierDebtAdjustmentMutation } from '../supplier-debt/supplier-debt.queries';
import { useApproveStockIssueMutation, useRejectStockIssueMutation, useStockIssuesQuery } from './inventory.queries';
import { StockIssueDetailDialog } from './StockIssueDetailDialog';
import { StockIssueVoidDialog } from './StockIssueVoidDialog';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';

const PAGE_LIMIT = 50;

const STATUS_META: Record<StockIssueStatus, { label: string; tone: StatusBadgeTone }> = {
  DRAFT: { label: 'Nháp', tone: 'neutral' },
  POSTED: { label: 'Đã xuất', tone: 'success' },
  REJECTED: { label: 'Từ chối', tone: 'danger' },
  VOIDED: { label: 'Đã huỷ', tone: 'neutral' },
};

/** "Phiếu xuất kho mở rộng" (docs/DECISIONS.md #170) — 3 loại Nháp→Duyệt lập tay, khác `RETAIL_SALE`
 * (1 bước, "Phát thuốc") và `TRANSFER_OUT`/`COUNT_SHORTAGE` (tự sinh, không có "Sửa"/"Duyệt" tay). */
const MANUAL_ISSUE_TYPES: readonly StockIssueType[] = ['INTERNAL_ALLOCATION', 'RETURN_TO_SUPPLIER', 'WRITE_OFF'];

/** Nhãn đầy đủ 7 giá trị enum (badge hiển thị an toàn dù loại nào xuất hiện) — chỉ 2 loại có dữ
 * liệu thật hiện nay (`RETAIL_SALE` từ GĐ3 #163, `COUNT_SHORTAGE` từ GĐ4 #170), 5 loại còn lại "để
 * sẵn" chưa có luồng nào sinh ra (đúng comment `stockIssueTypeSchema`, `packages/shared/src/inventory.ts`). */
const TYPE_LABEL: Record<StockIssueType, string> = {
  RETAIL_SALE: 'Phát thuốc theo đơn',
  INTERNAL_ALLOCATION: 'Cấp phát nội bộ',
  SERVICE_CONSUMPTION: 'Tiêu hao dịch vụ',
  TRANSFER_OUT: 'Chuyển kho',
  RETURN_TO_SUPPLIER: 'Trả nhà cung cấp',
  WRITE_OFF: 'Xuất huỷ (hỏng/hết hạn)',
  COUNT_SHORTAGE: 'Xuất cân bằng kiểm kê',
  VACCINATION: 'Xuất tiêm chủng',
};

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCDate()).padStart(2, '0')}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}-${vn.getUTCFullYear()}`;
}

/**
 * "Phiếu xuất kho" — liệt kê MỌI phiếu xuất (phát thuốc theo đơn, xuất cân bằng kiểm kê, và các
 * loại để sẵn cho GĐ4 sau này), mọi thời điểm — khác `DispenseQueuePage.tsx` (chỉ phục vụ luồng
 * dược sĩ: hàng đợi cần phát + tab "Đã phát hôm nay" giới hạn HÔM NAY). Rà soát lỗ hổng quy trình
 * 22/09/2026 (chủ dự án phát hiện): trước đây phiếu `COUNT_SHORTAGE` tự sinh từ Kiểm kê không có
 * nơi nào tra cứu được quá 1 ngày. List Screen Pattern đúng khuôn `StockReceiptListPage.tsx`, thêm
 * "Huỷ phiếu" ngay trong hàng (backend có sẵn từ GĐ3 nhưng chưa web nào gọi tới).
 */
export function StockIssueListPage() {
  useBreadcrumb([{ label: 'Quản lý kho' }, { label: 'Phiếu xuất kho' }]);
  const navigate = useNavigate();
  const canVoid = useHasPermission('stock_issue', 'create');
  const canCreateManual = useHasPermission('stock_issue', 'create');
  const canApproveManual = useHasPermission('stock_issue', 'approve');
  // "Đề nghị huỷ" (Phần D, docs/DECISIONS.md #180/#182/#187) — dành cho actor KHÔNG có quyền huỷ
  // trực tiếp (`stock_issue.create`) nhưng có `supplier_debt.adjust`, chỉ áp dụng phiếu trả NCC.
  const canAdjustDebt = useHasPermission('supplier_debt', 'adjust');
  const createAdjustmentMutation = useCreateSupplierDebtAdjustmentMutation();

  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [warehouseId, setWarehouseId] = useState('');
  const [issueType, setIssueType] = useState<StockIssueType | ''>('');
  const [status, setStatus] = useState<StockIssueStatus | ''>('');
  const [cursorStack, setCursorStack] = useState<string[]>([]);
  const [viewingIssueId, setViewingIssueId] = useState<string | null>(null);
  const [voidTarget, setVoidTarget] = useState<StockIssueSummary | null>(null);
  const [voidRequestTarget, setVoidRequestTarget] = useState<StockIssueSummary | null>(null);
  const [rejectTarget, setRejectTarget] = useState<StockIssueSummary | null>(null);

  const cursor = cursorStack[cursorStack.length - 1];
  const listQuery = useStockIssuesQuery({
    cursor,
    limit: PAGE_LIMIT,
    warehouseId: warehouseId || undefined,
    issueType: issueType || undefined,
    status: status || undefined,
    q: debouncedQ.trim() || undefined,
  });
  const warehousesQuery = useWarehousesQuery();
  const approveMutation = useApproveStockIssueMutation();
  const rejectMutation = useRejectStockIssueMutation();

  const items = listQuery.data?.items ?? [];

  async function handleApprove(item: StockIssueSummary) {
    try {
      await approveMutation.mutateAsync({ id: item.id, body: { version: item.version } });
    } catch (err) {
      window.alert(err instanceof ApiError ? err.message : 'Duyệt phiếu thất bại, vui lòng thử lại.');
    }
  }

  const typeOptions = [
    { value: '', label: 'Tất cả' },
    { value: 'RETAIL_SALE', label: 'Phát thuốc theo đơn' },
    { value: 'INTERNAL_ALLOCATION', label: 'Xuất dùng nội bộ' },
    { value: 'RETURN_TO_SUPPLIER', label: 'Xuất trả nhà cung cấp' },
    { value: 'WRITE_OFF', label: 'Xuất huỷ (hỏng/hết hạn)' },
    { value: 'COUNT_SHORTAGE', label: 'Xuất cân bằng kiểm kê' },
    { value: 'SERVICE_CONSUMPTION', label: 'Tiêu hao dịch vụ' },
    { value: 'VACCINATION', label: 'Xuất tiêm chủng' },
  ];
  const statusOptions = [
    { value: '', label: 'Tất cả' },
    { value: 'DRAFT', label: 'Nháp' },
    { value: 'POSTED', label: 'Đã xuất' },
    { value: 'REJECTED', label: 'Từ chối' },
    { value: 'VOIDED', label: 'Đã huỷ' },
  ];
  const clearAllFilters = () => {
    setIssueType('');
    setWarehouseId('');
    setStatus('');
    setCursorStack([]);
  };

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Phiếu xuất kho</h1>

      <div className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2.5 px-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <CollapsibleSearch value={q} onChange={(v) => { setQ(v); setCursorStack([]); }} placeholder="Tìm theo số phiếu, tên, mã bệnh nhân..." ariaLabel="Tìm theo số phiếu, tên hoặc mã bệnh nhân" width={300} />
          <FilterPopover activeCount={(issueType ? 1 : 0) + (warehouseId ? 1 : 0) + (status ? 1 : 0)} onReset={clearAllFilters}>
            <FilterField label="Loại phiếu" htmlFor="issue-filter-type">
              <Combobox id="issue-filter-type" value={issueType} onChange={(v) => { setIssueType(v as StockIssueType | ''); setCursorStack([]); }} options={typeOptions} />
            </FilterField>
            <FilterField label="Kho" htmlFor="issue-filter-warehouse">
              <Combobox
                id="issue-filter-warehouse"
                value={warehouseId}
                onChange={(v) => {
                  setWarehouseId(v);
                  setCursorStack([]);
                }}
                options={[{ value: '', label: 'Tất cả' }, ...(warehousesQuery.data?.items ?? []).map((w) => ({ value: w.id, label: w.name }))]}
              />
            </FilterField>
            <FilterField label="Trạng thái" htmlFor="issue-filter-status">
              <Combobox id="issue-filter-status" value={status} onChange={(v) => { setStatus(v as StockIssueStatus | ''); setCursorStack([]); }} options={statusOptions} />
            </FilterField>
          </FilterPopover>
          <FilterChips
            onClearAll={clearAllFilters}
            chips={[
              ...(issueType ? [{ key: 'type', label: 'Loại phiếu', value: typeOptions.find((o) => o.value === issueType)?.label ?? issueType, onRemove: () => { setIssueType(''); setCursorStack([]); } }] : []),
              ...(warehouseId ? [{ key: 'warehouse', label: 'Kho', value: warehousesQuery.data?.items.find((w) => w.id === warehouseId)?.name ?? '…', onRemove: () => { setWarehouseId(''); setCursorStack([]); } }] : []),
              ...(status ? [{ key: 'status', label: 'Trạng thái', value: statusOptions.find((o) => o.value === status)?.label ?? status, onRemove: () => { setStatus(''); setCursorStack([]); } }] : []),
            ]}
          />
        </div>
        {canCreateManual && (
          <Button type="button" onClick={() => navigate('/inventory/issues/manual/new')}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Tạo phiếu xuất
          </Button>
        )}
      </div>

      {listQuery.isError && (
        <ErrorBanner message={listQuery.error instanceof ApiError ? listQuery.error.message : 'Không tải được danh sách phiếu xuất kho.'} onRetry={() => void listQuery.refetch()} />
      )}

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={Export} title="Chưa có phiếu xuất kho nào" description="Phiếu xuất sinh ra từ Phát thuốc hoặc Kiểm kê sẽ hiện ở đây." />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <DataTable
          fill
          minWidth={980}
          ariaLabel="Danh sách phiếu xuất kho"
          rows={items}
          getRowKey={(item) => item.id}
          rowClassName={(item) => (item.status === 'VOIDED' ? 'opacity-60' : undefined)}
          columns={[
            { key: 'issue', header: 'Phiếu xuất', nowrap: true, cell: (item) => <TwoLineCell main={<span className={item.status === 'VOIDED' ? 'line-through' : undefined}>{item.issueNo}</span>} sub={formatDateShort(item.occurredAt)} /> },
            { key: 'type', header: 'Loại phiếu · kho', widthClassName: 'w-[22%]', truncate: true, cell: (item) => <TwoLineCell main={TYPE_LABEL[item.issueType]} sub={item.warehouseName} /> },
            { key: 'patient', header: 'Bệnh nhân', widthClassName: 'w-[22%]', truncate: true, cell: (item) => (item.patientFullName ? <TwoLineCell main={item.patientFullName} sub={item.patientCode} /> : <span className="text-slate-400">—</span>) },
            { key: 'amount', header: 'Tổng tiền', align: 'right', nowrap: true, cell: (item) => <TwoLineCell main={formatVnd(item.totalAmount)} sub={`${item.lineCount} dòng`} /> },
            { key: 'createdBy', header: 'Người tạo', widthClassName: 'w-[14%]', truncate: true, cell: (item) => item.createdByName },
            { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (item) => <StatusBadge tone={STATUS_META[item.status].tone}>{STATUS_META[item.status].label}</StatusBadge> },
            {
              key: 'actions',
              header: 'Thao tác',
              align: 'right',
              nowrap: true,
              cell: (item) => (
                <div className="flex items-center justify-end gap-1.5">
                    <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => setViewingIssueId(item.id)} />
                    {item.status === 'DRAFT' && MANUAL_ISSUE_TYPES.includes(item.issueType) && (
                      <>
                        {canCreateManual && <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => navigate(`/inventory/issues/manual/${item.id}`)} />}
                        {canApproveManual && (
                          <>
                            <RowActionButton icon={X} label="Từ chối" tone="danger" onClick={() => setRejectTarget(item)} />
                            <RowActionButton icon={Check} label="Duyệt" tone="success" disabled={approveMutation.isPending} onClick={() => void handleApprove(item)} />
                          </>
                        )}
                      </>
                    )}
                    {/* Phiếu tiêu hao dịch vụ đảo ở phần "Vật tư và thuốc đã dùng" của dịch vụ (quyền + lý do riêng), không huỷ ở đây. */}
                    {item.status === 'POSTED' && canVoid && item.issueType !== 'SERVICE_CONSUMPTION' && item.issueType !== 'VACCINATION' && <RowActionButton icon={Prohibit} label="Huỷ phiếu" tone="danger" onClick={() => setVoidTarget(item)} />}
                    {item.status === 'POSTED' && !canVoid && canAdjustDebt && item.issueType === 'RETURN_TO_SUPPLIER' && Boolean(item.supplierId) && (
                      <RowActionButton icon={Prohibit} label="Đề nghị huỷ" tone="amber" onClick={() => setVoidRequestTarget(item)} />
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

      {viewingIssueId && <StockIssueDetailDialog issueId={viewingIssueId} onClose={() => setViewingIssueId(null)} />}
      {voidTarget && (
        <StockIssueVoidDialog
          issueId={voidTarget.id}
          issueNo={voidTarget.issueNo}
          version={voidTarget.version}
          onDone={() => setVoidTarget(null)}
          onClose={() => setVoidTarget(null)}
        />
      )}
      {voidRequestTarget && (
        <ReasonConfirmDialog
          title="Đề nghị huỷ phiếu xuất kho"
          rows={[{ label: 'Phiếu', value: voidRequestTarget.issueNo }]}
          note="Chỉ huỷ thật khi người có quyền duyệt đồng ý."
          confirmLabel="Gửi đề nghị"
          confirmVariant="danger"
          onConfirm={(reason) =>
            createAdjustmentMutation.mutateAsync({ supplierId: voidRequestTarget.supplierId!, kind: 'VOID_REQUEST', targetIssueId: voidRequestTarget.id, reason })
          }
          onDone={() => setVoidRequestTarget(null)}
          onClose={() => setVoidRequestTarget(null)}
        />
      )}
      {rejectTarget && (
        <ReasonConfirmDialog
          title="Từ chối phiếu xuất kho"
          rows={[{ label: 'Phiếu', value: rejectTarget.issueNo }]}
          note="Không đụng tồn kho."
          confirmLabel="Xác nhận từ chối"
          confirmVariant="danger"
          onConfirm={(reason) => rejectMutation.mutateAsync({ id: rejectTarget.id, body: { reason, version: rejectTarget.version } })}
          onDone={() => setRejectTarget(null)}
          onClose={() => setRejectTarget(null)}
        />
      )}
    </div>
  );
}
