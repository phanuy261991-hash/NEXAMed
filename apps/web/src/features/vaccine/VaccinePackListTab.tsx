import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Eye, PencilSimple, Printer, X } from '@phosphor-icons/react';
import type { VaccinePackListItem, VaccinePackListTab as ListTab } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { formatAgeLabel } from '../../shared/format/age';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { formatClockTime, formatShortDateTimeVn } from '../../shared/format/time';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { PrintButton } from '../../shared/print/PrintButton';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { AUTO_CANCEL_DAYS, VACCINE_PACK_STATUS_LABELS, VACCINE_PACK_STATUS_TONES } from './vaccine-pack-sale-form';
import { useCancelVaccinePackMutation, useVaccinePackListQuery } from './vaccine-pack-sale.queries';
import { vaccineInputClassName } from './vaccine-form';

const SUB = 'mt-0.5 block text-[13px] font-normal text-slate-500';

/** "dd/MM" từ "YYYY-MM-DD". */
const dayMonth = (date: string) => formatDobDisplay(date).slice(0, 5);

function BuyerCell({ item }: { item: VaccinePackListItem }) {
  const b = item.buyer;
  const sub = b.patientId ? [b.patientCode, formatAgeLabel(b.dob)].filter(Boolean).join(' · ') : ['Khách mới', b.guardianName ? `GH: ${b.guardianName}` : null, b.phone].filter(Boolean).join(' · ');
  return (
    <>
      <span className="block truncate" title={b.fullName}>{b.fullName}</span>
      <span className={`${SUB} truncate`}>{sub}</span>
    </>
  );
}

/**
 * Tab "Gói chờ thanh toán" (mockup H2: nháp + chờ thu, Mở / In / Huỷ) và "Gói đã bán hôm nay" (mockup H3: thu trong ngày, Xem / In, dòng tổng) của màn "Bán gói tiêm" — gói của chi
 * nhánh đang làm việc (docs/DECISIONS.md #341 lát 3b mục 5a).
 */
export function VaccinePackListTab({ tab, onOpen, onPrint }: { tab: ListTab; onOpen: (id: string) => void; onPrint: (id: string) => Promise<void> }) {
  const navigate = useNavigate();
  const canSeeInvoice = useHasPermission('invoice', 'read');
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q.trim(), 300);
  const query = useVaccinePackListQuery({ tab, q: tab === 'pending' && debouncedQ !== '' ? debouncedQ : undefined });
  const [cancelTarget, setCancelTarget] = useState<VaccinePackListItem | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const items = query.data?.items ?? [];
  const pending = tab === 'pending';

  async function print(item: VaccinePackListItem) {
    setPrintError(null);
    try {
      await onPrint(item.id);
    } catch (err) {
      setPrintError(describeSaveError(err));
    }
  }

  const printAction = (item: VaccinePackListItem) => (
    <PrintButton documentType="REPORT" onPrint={() => void print(item)} renderTrigger={({ onClick, disabled }) => <RowActionButton icon={Printer} label={`In danh sách gói ${item.packNo}`} onClick={onClick} disabled={disabled} />} />
  );

  const packColumn: DataTableColumn<VaccinePackListItem> = {
    key: 'pack',
    header: 'Gói',
    widthClassName: 'w-[22%]',
    truncate: true,
    cell: (item) => (
      <>
        <span className="block truncate" title={item.name}>{item.name}</span>
        <span className={`${SUB} truncate`}>
          {item.isCustomized ? 'Riêng' : 'Theo mẫu'} · {item.itemCount} mũi{!pending && item.expiresOn ? ` · hạn ${formatDobDisplay(item.expiresOn)}` : ''}
        </span>
      </>
    ),
  };
  const columns: DataTableColumn<VaccinePackListItem>[] = pending
    ? [
        { key: 'no', header: 'Số phiếu', align: 'center', widthClassName: 'w-[10%]', cell: (item) => <span className="whitespace-nowrap">{item.packNo}</span> },
        { key: 'buyer', header: 'Người mua', widthClassName: 'w-[20%]', truncate: true, cell: (item) => <BuyerCell item={item} /> },
        packColumn,
        { key: 'total', header: 'Giá gói', align: 'right', widthClassName: 'w-[11%]', cell: (item) => <span className="whitespace-nowrap tabular-nums">{formatVnd(item.totalAmount)}</span> },
        {
          key: 'status',
          header: 'Trạng thái',
          align: 'center',
          widthClassName: 'w-[11%]',
          cell: (item) => (
            <>
              <StatusBadge tone={VACCINE_PACK_STATUS_TONES[item.status]}>{VACCINE_PACK_STATUS_LABELS[item.status]}</StatusBadge>
              {item.autoCancelOn && <span className={`${SUB} whitespace-nowrap`}>Tự huỷ {dayMonth(item.autoCancelOn)}</span>}
            </>
          ),
        },
        {
          key: 'seller',
          header: 'Người bán',
          widthClassName: 'w-[14%]',
          truncate: true,
          cell: (item) => (
            <>
              <span className="block truncate" title={item.sellerName}>{item.sellerName}</span>
              <span className={`${SUB} truncate`}>{item.status === 'PENDING_PAYMENT' && item.confirmedAt ? `Chốt ${formatShortDateTimeVn(item.confirmedAt)}` : `Lưu ${formatShortDateTimeVn(item.savedAt)}`}</span>
            </>
          ),
        },
        {
          key: 'actions',
          header: 'Thao tác',
          align: 'right',
          widthClassName: 'w-[12%]',
          cell: (item) => (
            <span className="inline-flex gap-1.5">
              <RowActionButton icon={PencilSimple} label={`Mở gói ${item.packNo}`} tone="primary" onClick={() => onOpen(item.id)} />
              {printAction(item)}
              <RowActionButton icon={X} label={`Huỷ gói ${item.packNo}`} tone="danger" onClick={() => setCancelTarget(item)} />
            </span>
          ),
        },
      ]
    : [
        { key: 'no', header: 'Số phiếu', align: 'center', widthClassName: 'w-[10%]', cell: (item) => <span className="whitespace-nowrap">{item.packNo}</span> },
        { key: 'buyer', header: 'Người mua', widthClassName: 'w-[22%]', truncate: true, cell: (item) => <BuyerCell item={item} /> },
        packColumn,
        { key: 'total', header: 'Giá gói', align: 'right', widthClassName: 'w-[12%]', cell: (item) => <span className="whitespace-nowrap tabular-nums">{formatVnd(item.totalAmount)}</span> },
        {
          key: 'paid',
          header: 'Thu lúc',
          align: 'center',
          widthClassName: 'w-[10%]',
          cell: (item) => (
            <>
              <span className="tabular-nums">{item.paidAt ? formatClockTime(item.paidAt) : '—'}</span>
              {item.invoiceNo &&
                (canSeeInvoice && item.invoiceId ? (
                  <Link to={`/billing/pack/${item.invoiceId}`} className={`${SUB} text-blue-700 hover:underline`}>
                    {item.invoiceNo}
                  </Link>
                ) : (
                  <span className={SUB}>{item.invoiceNo}</span>
                ))}
            </>
          ),
        },
        { key: 'seller', header: 'Người bán', widthClassName: 'w-[12%]', truncate: true, cell: (item) => item.sellerName },
        {
          key: 'actions',
          header: 'Thao tác',
          align: 'right',
          widthClassName: 'w-[10%]',
          cell: (item) => (
            <span className="inline-flex gap-1.5">
              <RowActionButton icon={Eye} label="Xem hồ sơ người mua" onClick={() => item.buyer.patientId && navigate(`/patients/${item.buyer.patientId}`)} disabled={!item.buyer.patientId} />
              {printAction(item)}
            </span>
          ),
        },
      ];

  const soldTotal = items.reduce((sum, i) => sum + i.totalAmount, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 pt-3">
      {pending ? (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full max-w-sm">
            <label htmlFor="pack-list-q" className="mb-1.5 block text-sm font-semibold text-slate-800">
              Tìm
            </label>
            <input id="pack-list-q" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Số phiếu, tên người mua, số điện thoại" className={vaccineInputClassName} />
          </div>
          <p className="ml-auto pb-2.5 text-[13px] text-slate-500">Nháp và gói chờ thu của chi nhánh đang làm việc. Quá {AUTO_CANCEL_DAYS} ngày chưa thu thì tự huỷ.</p>
        </div>
      ) : (
        <p className="text-[13px] text-slate-500">Gói đã thu tiền hôm nay tại chi nhánh đang làm việc.</p>
      )}

      {printError && <ErrorBanner message={printError} onRetry={() => setPrintError(null)} />}
      {query.isError && <ErrorBanner message={describeSaveError(query.error)} onRetry={() => void query.refetch()} />}
      {query.isPending && (
        <div className="space-y-2 rounded-lg bg-white p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}
      {query.isSuccess && (
        <DataTable
          columns={columns}
          rows={items}
          getRowKey={(item) => item.id}
          ariaLabel={pending ? 'Gói chờ thanh toán' : 'Gói đã bán hôm nay'}
          empty={pending ? (debouncedQ ? 'Không có gói khớp từ khoá.' : 'Chưa có gói chờ thanh toán.') : 'Hôm nay chưa bán gói nào.'}
          footer={!pending && items.length > 0 ? { no: `${items.length} gói`, total: <span className="tabular-nums">{formatVnd(soldTotal)}</span> } : undefined}
        />
      )}

      {cancelTarget && (
        <CancelPackDialog target={cancelTarget} onClose={() => setCancelTarget(null)} />
      )}
    </div>
  );
}

function CancelPackDialog({ target, onClose }: { target: VaccinePackListItem; onClose: () => void }) {
  const mutation = useCancelVaccinePackMutation();
  return (
    <ReasonConfirmDialog
      title="Huỷ gói tiêm"
      rows={[
        { label: 'Số phiếu', value: target.packNo },
        { label: 'Người mua', value: target.buyer.fullName },
        { label: 'Giá gói', value: formatVnd(target.totalAmount) },
      ]}
      note={target.status === 'PENDING_PAYMENT' ? 'Hoá đơn chờ thu của gói ở Thu ngân cũng huỷ theo. Gói vẫn lưu lịch sử, không xoá.' : 'Gói nháp vẫn lưu lịch sử, không xoá.'}
      confirmLabel="Xác nhận huỷ"
      confirmVariant="danger"
      onConfirm={(reason) => mutation.mutateAsync({ id: target.id, body: { reason, version: target.version } })}
      onDone={onClose}
      onClose={onClose}
    />
  );
}
