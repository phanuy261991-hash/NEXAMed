import { ArrowCounterClockwise } from '@phosphor-icons/react';
import type { Invoice, PaymentMethod } from '@nexamed/shared';
import { PrintButton } from '../../shared/print/PrintButton';
import { Button } from '../../shared/ui/Button';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { formatVnd } from '../../shared/format/currency';
import { formatDateTimeVn } from '../../shared/format/time';
import { invoiceKindLabel, isPackInvoice } from './invoice-payment';
import { INVOICE_STATUS_META } from './invoice-status';

function Row({ label, value, className = 'text-sm text-slate-600' }: { label: string; value: string; className?: string }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${className}`}>
      <span>{label}</span>
      <span className="whitespace-nowrap text-right tabular-nums">{value}</span>
    </div>
  );
}

/** Các lần hoàn một phần của phiếu — mỗi lần: số phiếu hoàn, giờ, món đã hoàn, lý do. */
function RefundHistory({ invoice }: { invoice: Invoice }) {
  return (
    <div className="flex flex-col gap-1 border-t border-slate-200 pt-3 text-[13px] text-slate-600">
      <Row label="Đã hoàn" value={`-${formatVnd(invoice.refundedAmount)}`} className="text-sm font-semibold text-violet-700" />
      {invoice.refunds.map((r) => (
        <div key={r.id} className="flex flex-col gap-0.5">
          <Row label={`${r.refundNo} · ${formatDateTimeVn(r.refundedAt)}`} value={`-${formatVnd(r.totalAmount)}`} className="" />
          {r.lines.map((l) => (
            <span key={l.invoiceLineId}>
              {l.itemName} × {l.quantity}
              {l.restocked ? ' · đã nhập lại kho' : ''}
            </span>
          ))}
          <span>Lý do: {r.reason}</span>
        </div>
      ))}
    </div>
  );
}

export interface ClosedInvoiceActions {
  /** Trường nào có hàm thì hiện nút đó — quyền và điều kiện do trang cha xét. */
  onRefundDrug?: () => void;
  onRefundVaccination?: () => void;
  onRefundAll?: () => void;
  onRevert?: () => void;
}

/** Khung bên phải khi xem phiếu đã đóng (đã thu, đã hoàn, đã huỷ) — docs/DECISIONS.md #346. */
export function ClosedInvoicePanel({
  invoice,
  methodName,
  printing,
  onPrint,
  error,
  actions,
  unpaidCount,
  onBackToUnpaid,
}: {
  invoice: Invoice;
  methodName: (code: PaymentMethod) => string;
  printing: boolean;
  /** Bỏ trống khi vai trò không có quyền in. */
  onPrint?: () => void;
  error: string | null;
  actions: ClosedInvoiceActions;
  unpaidCount: number;
  onBackToUnpaid: () => void;
}) {
  const status = INVOICE_STATUS_META[invoice.status];
  const isPaid = invoice.status === 'PAID';
  const isRefunded = invoice.status === 'REFUNDED';
  const amountLabel = isPaid ? 'Đã thu' : isRefunded ? 'Đã hoàn' : 'Không thu';
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3 text-sm font-semibold text-slate-900">
        <span>
          {invoice.invoiceNo} · {invoiceKindLabel(invoice)}
        </span>
        <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
      </div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-base font-semibold text-slate-900">{amountLabel}</span>
        <span className="whitespace-nowrap text-[34px] font-semibold leading-tight tabular-nums text-slate-900">{formatVnd(invoice.status === 'CANCELLED' ? 0 : invoice.dueAmount)}</span>
      </div>

      {invoice.status === 'CANCELLED' && <p className="text-sm text-slate-600">Lượt khám đã huỷ trước khi thu tiền.</p>}

      {isPaid && (
        <div className="flex flex-col gap-1">
          {invoice.payments.length > 1 ? (
            <>
              {invoice.payments.map((p, i) => (
                <Row key={`${p.method}-${i}`} label={methodName(p.method)} value={formatVnd(p.amount)} />
              ))}
              {invoice.paidAt && <Row label="Thu lúc" value={formatDateTimeVn(invoice.paidAt)} />}
            </>
          ) : (
            invoice.paymentMethod && <Row label={methodName(invoice.paymentMethod)} value={invoice.paidAt ? formatDateTimeVn(invoice.paidAt) : ''} />
          )}
          {invoice.collectedByName && <Row label="Người thu" value={invoice.collectedByName} />}
        </div>
      )}
      {isPaid && invoice.refundedAmount > 0 && (
        <>
          <RefundHistory invoice={invoice} />
          <Row label="Thực thu" value={formatVnd(invoice.dueAmount - invoice.refundedAmount)} className="border-t border-slate-200 pt-3 text-base font-semibold text-slate-900" />
        </>
      )}

      {isRefunded && (
        <div className="flex flex-col gap-1 text-sm text-slate-600">
          {invoice.refundedAt && <Row label="Hoàn lúc" value={formatDateTimeVn(invoice.refundedAt)} />}
          {invoice.refunds.length > 0 ? <RefundHistory invoice={invoice} /> : invoice.refundReason && <span>Lý do: {invoice.refundReason}</span>}
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
          {error}
        </p>
      )}

      {unpaidCount > 0 && (
        <Button type="button" onClick={onBackToUnpaid} className="min-h-11 w-full">
          Thu {unpaidCount} phiếu còn chờ
        </Button>
      )}
      {onPrint && invoice.status !== 'CANCELLED' && (
        <PrintButton shortcut documentType="INVOICE" variant={unpaidCount > 0 ? 'secondary' : 'primary'} onPrint={onPrint} loading={printing} className="min-h-11 w-full">
          In lại phiếu thu
        </PrintButton>
      )}
      {(
        [
          [actions.onRefundAll, isPackInvoice(invoice.invoiceType) ? 'Hoàn tiền gói' : 'Hoàn tiền'],
          [actions.onRefundDrug, 'Hoàn tiền thuốc'],
          [actions.onRefundVaccination, 'Hoàn tiền tiêm chủng'],
        ] as const
      ).map(
        ([onClick, label]) =>
          onClick && (
            <Button key={label} type="button" variant="dangerGhost" onClick={onClick} className="min-h-11 w-full">
              <ArrowCounterClockwise size={16} weight="bold" aria-hidden="true" />
              {label}
            </Button>
          ),
      )}
      {actions.onRevert && (
        <button type="button" onClick={actions.onRevert} className="min-h-10 text-sm text-slate-600 underline hover:text-rose-700">
          Đánh dấu chưa thu
        </button>
      )}
    </div>
  );
}
