import { useState, type ComponentProps } from 'react';
import { Archive, Eye, Pill } from '@phosphor-icons/react';
import { ApiError } from '../../shared/api/client';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { formatVnd } from '../../shared/format/currency';
import { InputKeyHint } from '../../shared/ui/Kbd';
import { RowCursorHint } from '../../shared/ui/RowCursorHint';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useRowCursor } from '../../shared/hooks/useRowCursor';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { WindowedTable } from '../../shared/ui/WindowedTable';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useDispenseQueueQuery, useStockIssuesQuery } from './inventory.queries';
import { pickupText } from '../encounter/narcotic-prescription';
import { DispensePrescriptionDialog } from './DispensePrescriptionDialog';
import { StockIssueDetailDialog } from './StockIssueDetailDialog';

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCHours()).padStart(2, '0')}:${String(vn.getUTCMinutes()).padStart(2, '0')} ${String(vn.getUTCDate()).padStart(2, '0')}-${String(vn.getUTCMonth() + 1).padStart(2, '0')}-${vn.getUTCFullYear()}`;
}

/**
 * Tab "Đã phát hôm nay" — chủ dự án phản hồi trực tiếp (21/09/2026) trang "Phát thuốc" chỉ hiện
 * đơn CẦN phát, không có chỗ xem lại đơn đã phát trong ngày. Backend `GET /inventory/issues` đã hỗ
 * trợ sẵn từ GĐ3 (#163) nhưng chưa có trang web nào dùng tới — chỉ cần nối UI, không cần API mới.
 * Mặc định lọc đúng hôm nay (giờ Việt Nam), không có bộ lọc khoảng ngày (chưa được yêu cầu).
 */
function DispensedTodayPane({ searchProps }: { searchProps: ComponentProps<'input'> }) {
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [viewingIssueId, setViewingIssueId] = useState<string | null>(null);
  const today = getVietnamTodayDateString();

  // issueType='RETAIL_SALE' bắt buộc — tránh lẫn phiếu COUNT_SHORTAGE tự sinh từ Kiểm kê (GĐ4,
  // docs/DECISIONS.md #170) vào tab này (thiếu bệnh nhân/lượt khám, gây nhầm lẫn cho dược sĩ).
  const listQuery = useStockIssuesQuery({ from: today, to: today, issueType: 'RETAIL_SALE', q: debouncedQ.trim() || undefined, limit: 50 });
  const items = listQuery.data?.items ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5">
      <div className="flex flex-shrink-0 flex-wrap items-center gap-2.5 px-1">
        <div className="relative w-72">
          <input
            {...searchProps}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm theo số phiếu, tên, mã bệnh nhân..."
            className="w-full text-ellipsis rounded-md border border-slate-300 py-2 pl-3 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          {q === '' && <InputKeyHint>F3</InputKeyHint>}
        </div>
      </div>

      {listQuery.isError && (
        <ErrorBanner message={listQuery.error instanceof ApiError ? listQuery.error.message : 'Không tải được danh sách đơn đã phát.'} onRetry={() => void listQuery.refetch()} />
      )}

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={Archive} title="Chưa phát đơn nào hôm nay" description="Đơn thuốc đã phát trong ngày sẽ hiện ở đây." />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <WindowedTable
          ariaLabel="Đơn đã phát hôm nay"
          rows={items}
          getRowKey={(item) => item.id}
          rowClassName={(item) => (item.status === 'VOIDED' ? 'opacity-60' : undefined)}
          columns={[
            { key: 'issue', header: 'Phiếu xuất', width: 190, cell: (item) => <TwoLineCell main={<span className={item.status === 'VOIDED' ? 'line-through' : undefined}>{item.issueNo}</span>} sub={formatDateTime(item.occurredAt)} /> },
            { key: 'patient', header: 'Bệnh nhân', width: { min: 200, fr: 1.4 }, cell: (item) => <TwoLineCell main={item.patientFullName ?? '—'} sub={item.patientCode} /> },
            { key: 'warehouse', header: 'Kho', width: { min: 140, fr: 1 }, truncate: true, cell: (item) => <span title={item.warehouseName}>{item.warehouseName}</span> },
            { key: 'amount', header: 'Tổng tiền', align: 'right', width: 150, cell: (item) => <span className="font-semibold">{formatVnd(item.totalAmount)}</span> },
            { key: 'status', header: 'Trạng thái', align: 'center', width: 130, cell: (item) => <StatusBadge tone={item.status === 'VOIDED' ? 'neutral' : 'success'}>{item.status === 'VOIDED' ? 'Đã huỷ' : 'Đã phát'}</StatusBadge> },
            {
              key: 'actions',
              header: 'Thao tác',
              align: 'right',
              width: 110,
              cell: (item) => (
                <span className="inline-flex">
                  <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => setViewingIssueId(item.id)} />
                </span>
              ),
            },
          ]}
        />
      )}

      {viewingIssueId && <StockIssueDetailDialog issueId={viewingIssueId} onClose={() => setViewingIssueId(null)} />}
    </div>
  );
}

/**
 * "Phát thuốc" (Kho Thuốc GĐ3, docs/DECISIONS.md #163) — hàng đợi đơn ĐÃ KÝ còn thuốc chưa phát
 * hết, cho phòng khám có quầy thuốc/dược sĩ riêng. Đúng khuôn List Screen Pattern
 * `StockReceiptListPage.tsx`. Mặc định chỉ hiện đơn ký trong 30 ngày gần đây — gõ tìm (`q`) bỏ qua
 * giới hạn ngày, tìm xuyên suốt mọi thời điểm (dược sĩ tìm đúng đơn khi khách quay lại không nhớ
 * mã, không giới hạn theo trạng thái lượt khám/hoá đơn).
 *
 * Tab "Đã phát hôm nay" (21/09/2026, phản hồi trực tiếp) — xem `DispensedTodayPane` ở trên.
 */
export function DispenseQueuePage() {
  useBreadcrumb([{ label: 'Quản lý kho' }, { label: 'Phát thuốc' }]);

  const [tab, setTab] = useState<'pending' | 'dispensed'>('pending');
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [includeOlder, setIncludeOlder] = useState(false);
  const [dispensingPrescriptionId, setDispensingPrescriptionId] = useState<string | null>(null);

  const listQuery = useDispenseQueueQuery({ q: debouncedQ.trim() || undefined, includeOlder });
  const items = listQuery.data?.items ?? [];
  const { cursorKey, searchProps } = useRowCursor({ keys: tab === 'pending' ? items.map((i) => i.prescriptionId) : [], onOpen: setDispensingPrescriptionId });

  return (
    <div className="flex h-full flex-col gap-2.5 p-3">
      <h1 className="sr-only">Phát thuốc</h1>

      <div className="flex-shrink-0 px-1">
        <TwoOptionToggle
          options={[
            { value: 'pending', label: 'Cần phát' },
            { value: 'dispensed', label: 'Đã phát hôm nay' },
          ]}
          value={tab}
          onChange={(next) => setTab(next ?? tab)}
        />
      </div>

      {tab === 'dispensed' ? (
        <DispensedTodayPane searchProps={searchProps} />
      ) : (
        <>
      <div className="flex flex-shrink-0 flex-wrap items-center gap-2.5 px-1">
        <div className="relative w-72">
          <input
            {...searchProps}
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tìm theo tên, SĐT, mã bệnh nhân..."
            className="w-full text-ellipsis rounded-md border border-slate-300 py-2 pl-3 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
          {q === '' && <InputKeyHint>F3</InputKeyHint>}
        </div>
        {q.trim() === '' && (
          <label className="flex items-center gap-1.5 text-sm font-medium text-slate-600">
            <input type="checkbox" checked={includeOlder} onChange={(e) => setIncludeOlder(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
            Hiện cả đơn cũ hơn 30 ngày
          </label>
        )}
        {items.length > 0 && (
          <span className="ml-auto">
            <RowCursorHint action="phát thuốc" />
          </span>
        )}
      </div>

      {listQuery.isError && (
        <ErrorBanner message={listQuery.error instanceof ApiError ? listQuery.error.message : 'Không tải được hàng đợi phát thuốc.'} onRetry={() => void listQuery.refetch()} />
      )}

      {listQuery.isPending && (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg bg-white p-4 shadow-sm">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={Pill} title="Không có đơn nào cần phát" description="Mọi đơn thuốc đã ký đều đã phát đủ, hoặc thử tìm theo tên/SĐT/mã bệnh nhân." />
      )}

      {listQuery.isSuccess && items.length > 0 && (
        <WindowedTable
          ariaLabel="Hàng đợi phát thuốc"
          rows={items}
          getRowKey={(item) => item.prescriptionId}
          cursorKey={cursorKey}
          columns={[
            { key: 'encounter', header: 'Lượt khám · ký lúc', width: 200, cell: (item) => <TwoLineCell main={item.encounterNo} sub={formatDateTime(item.signedAt)} /> },
            { key: 'patient', header: 'Bệnh nhân', width: { min: 220, fr: 1 }, cell: (item) => <TwoLineCell main={item.patientFullName} sub={item.patientCode} /> },
            { key: 'phone', header: 'SĐT', align: 'center', width: 150, cell: (item) => item.phone },
            {
              key: 'quantity',
              header: 'Đã phát / Đã kê',
              align: 'right',
              width: 200,
              cell: (item) => (
                <TwoLineCell
                  main={
                    <span className="text-amber-700">
                      {item.totalDispensedQuantity} / {item.totalPrescribedQuantity}
                    </span>
                  }
                  sub={item.nextNarcoticCourse && `Đợt ${item.nextNarcoticCourse.no}: ${pickupText(item.nextNarcoticCourse, ' – ')}`}
                />
              ),
            },
            {
              key: 'actions',
              header: 'Thao tác',
              align: 'right',
              width: 150,
              cell: (item) => (
                <button type="button" onClick={() => setDispensingPrescriptionId(item.prescriptionId)} className="whitespace-nowrap rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700">
                  Phát thuốc
                </button>
              ),
            },
          ]}
        />
      )}

      {dispensingPrescriptionId && (
        <DispensePrescriptionDialog prescriptionId={dispensingPrescriptionId} onClose={() => setDispensingPrescriptionId(null)} />
      )}
        </>
      )}
    </div>
  );
}
