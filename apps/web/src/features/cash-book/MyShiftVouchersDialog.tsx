import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowCircleDown, ArrowCircleUp, ClockCounterClockwise, Eye, Receipt, Stethoscope } from '@phosphor-icons/react';
import type { CashierShiftDetail } from '@nexamed/shared';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { formatVnd } from '../../shared/format/currency';
import { useCashierShiftInvoicePaymentsQuery } from '../cashier-shift/cashier-shift.queries';
import { CashVoucherDetailDialog } from './CashVoucherDetailDialog';
import { useCashVouchersQuery } from './cash-voucher.queries';

interface ActivityRow {
  id: string;
  timeIso: string;
  kind: 'invoice' | 'voucher';
  /** Chỉ có với `kind==='invoice'` — để bấm "Xem" mở đúng hoá đơn. `null` = hoá đơn gói tiêm (#341, không có lượt khám). */
  encounterId?: string | null;
  invoiceId?: string;
  kindLabel: string;
  label: string;
  subLabel: string;
  amount: number;
  positive: boolean;
  statusLabel: string;
  statusTone: StatusBadgeTone;
}

function formatTime(iso: string): string {
  const d = new Date(iso);
  const vn = new Date(d.getTime() + 7 * 60 * 60_000);
  return `${String(vn.getUTCHours()).padStart(2, '0')}:${String(vn.getUTCMinutes()).padStart(2, '0')}`;
}

/**
 * "Phiếu trong ca của tôi" (yêu cầu trực tiếp 2026-09-05, chốt phương án 1 qua trao đổi, làm lại
 * bố cục cho rõ ràng/chuyên nghiệp hơn theo phản hồi trực tiếp — `ModalHeader` dùng chung mục
 * 4.1g thay vì tiêu đề tự viết tay, thêm tiêu đề cột hẳn hoi thay vì danh sách dạng "feed") — mở
 * từ nút tắt ở `InvoiceListPage.tsx`. Gộp CẢ tiền thu khám (`invoice`/`payment`) lẫn phiếu thu/chi
 * ngoài khám (`cash_voucher`) đang gắn với ca đang mở, xem LẠI thuần tuý — KHÔNG tính tổng/chênh
 * lệch gì (đã hỏi và chốt: chỉ cần danh sách, không cần con số tổng hợp).
 *
 * Phần tiền khám lấy từ `GET /cashier-shifts/:id/invoice-payments` — từng SỰ KIỆN thu/hoàn tiền dựng từ
 * chính các dòng `payment` của ca (cùng nguồn với "Tổng kết hệ thống"/Sổ quỹ), nên hiện đúng cả thu
 * tiền hôm sau ngày tiếp nhận, hoàn tiền một phần (#203) và hoàn tiền nhiều ngày sau. (Trước #203 dựng
 * từ danh sách Thu ngân theo ngày tiếp nhận — sót các trường hợp đó, và phiếu hoàn hiện giờ THU sai.)
 * Phiếu thu/chi ngoài khám lọc thẳng theo `cashierShiftId` ở backend.
 */
export function MyShiftVouchersDialog({ shift, onClose }: { shift: CashierShiftDetail; onClose: () => void }) {
  const navigate = useNavigate();
  const [voucherDetailId, setVoucherDetailId] = useState<string | null>(null);

  const invoiceQuery = useCashierShiftInvoicePaymentsQuery(shift.id);
  const voucherQuery = useCashVouchersQuery({ cashierShiftId: shift.id });

  const rows: ActivityRow[] = useMemo(() => {
    const invoiceRows: ActivityRow[] = (invoiceQuery.data?.items ?? []).map((item) => {
      const isRefund = item.type === 'REFUND';
      return {
        id: `invoice-${item.invoiceId}-${item.type}-${item.paidAt}`,
        timeIso: item.paidAt,
        kind: 'invoice' as const,
        encounterId: item.encounterId,
        invoiceId: item.invoiceId,
        // Hoá đơn "Gói tiêm" (#341) không có lượt khám.
        kindLabel: `${isRefund ? 'Hoàn' : 'Thu'} tiền ${item.encounterId ? 'khám' : 'gói tiêm'}`,
        label: item.fullName,
        subLabel: `${item.patientCode} · ${item.encounterNo ? `${item.encounterNo} · ` : ''}${item.invoiceNo}${isRefund && item.reason ? ` · ${item.reason}` : ''}`,
        amount: item.amount,
        positive: !isRefund,
        statusLabel: isRefund ? 'Đã hoàn tiền' : 'Đã thu',
        statusTone: isRefund ? ('accent' as const) : ('success' as const),
      };
    });

    const voucherRows: ActivityRow[] = (voucherQuery.data?.items ?? []).map((item) => ({
      id: `voucher-${item.id}`,
      timeIso: item.occurredAt,
      kind: 'voucher' as const,
      kindLabel: item.direction === 'INCOME' ? 'Thu ngoài khám' : 'Chi ngoài khám',
      label: item.description,
      subLabel: item.partnerName ?? '',
      amount: item.amount,
      positive: item.direction === 'INCOME',
      statusLabel: item.voided ? 'Đã huỷ' : item.status === 'PENDING_APPROVAL' ? 'Chờ duyệt' : item.status === 'REJECTED' ? 'Đã từ chối' : 'Đã ghi sổ',
      statusTone: item.voided ? 'neutral' : item.status === 'PENDING_APPROVAL' ? 'warning' : item.status === 'REJECTED' ? 'danger' : 'success',
    }));

    return [...invoiceRows, ...voucherRows].sort((a, b) => new Date(b.timeIso).getTime() - new Date(a.timeIso).getTime());
  }, [invoiceQuery.data, voucherQuery.data]);

  const isLoading = invoiceQuery.isPending || voucherQuery.isPending;

  function handleRowClick(row: ActivityRow) {
    if (row.kind === 'invoice' && row.invoiceId) {
      navigate(row.encounterId ? `/billing/${row.encounterId}?invoiceId=${row.invoiceId}` : `/billing/pack/${row.invoiceId}`);
      onClose();
    } else if (row.kind === 'voucher') {
      setVoucherDetailId(row.id.replace('voucher-', ''));
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <div className="flex max-h-[85vh] w-full max-w-6xl flex-col rounded-lg bg-white p-6 shadow-xl">
        <ModalHeader
          icon={ClockCounterClockwise}
          title="Phiếu trong ca của tôi"
          subtitle={`${shift.shiftLabel} · ${shift.cashierName}`}
          onClose={onClose}
        />

        {isLoading && (
          <div className="space-y-2">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-11 w-full" />
            ))}
          </div>
        )}

        {!isLoading && rows.length === 0 && (
          <EmptyState icon={Receipt} title="Chưa có phiếu nào trong ca này" description="Phiếu thu tiền khám và phiếu thu/chi ngoài khám sẽ hiện ở đây ngay khi lập." />
        )}

        {/* `fill`: bảng co theo `max-h-[85vh]` của hộp thoại và tự cuộn bên trong. */}
        {!isLoading && rows.length > 0 && (
          <DataTable
            fill
            minWidth={860}
            ariaLabel="Phiếu trong ca của tôi"
            rows={rows}
            getRowKey={(row) => row.id}
            columns={[
              { key: 'time', header: 'Giờ', align: 'center', nowrap: true, cell: (row) => formatTime(row.timeIso) },
              {
                key: 'kind',
                header: 'Loại',
                nowrap: true,
                cell: (row) => (
                  <span className="inline-flex items-center gap-1.5">
                    {row.kind === 'invoice' ? (
                      <Stethoscope size={14} weight="bold" className="flex-shrink-0 text-blue-600" aria-hidden="true" />
                    ) : row.positive ? (
                      <ArrowCircleDown size={14} weight="fill" className="flex-shrink-0 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <ArrowCircleUp size={14} weight="fill" className="flex-shrink-0 text-rose-600" aria-hidden="true" />
                    )}
                    {row.kindLabel}
                  </span>
                ),
              },
              { key: 'label', header: 'Diễn giải', widthClassName: 'w-[45%]', truncate: true, cell: (row) => <TwoLineCell main={row.label} sub={row.subLabel} /> },
              {
                key: 'amount',
                header: 'Số tiền',
                align: 'right',
                nowrap: true,
                cell: (row) => (
                  <span className={`font-semibold ${row.positive ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {row.positive ? '+' : '−'}
                    {formatVnd(row.amount)}
                  </span>
                ),
              },
              { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (row) => <StatusBadge tone={row.statusTone}>{row.statusLabel}</StatusBadge> },
              { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: (row) => <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => handleRowClick(row)} /> },
            ]}
          />
        )}
      </div>

      {voucherDetailId && <CashVoucherDetailDialog voucherId={voucherDetailId} onClose={() => setVoucherDetailId(null)} />}
    </div>
  );
}
