import { useState, type FormEvent } from 'react';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import type { Invoice } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { Textarea } from '../../shared/ui/Textarea';
import { TABLE_FOOT_ROW_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { formatVnd } from '../../shared/format/currency';
import { invoiceKindLabel } from './invoice-payment';
import { useRefundInvoiceMutation } from './invoice.queries';
import type { BillingScope } from './invoice.api';

/**
 * Hoàn TOÀN BỘ một phiếu: phiếu đã thu của lượt khám đã huỷ (#085), hoặc cả gói tiêm kèm các phiếu thu thêm (#341) — bảng liệt kê từng phiếu sẽ hoàn (#346).
 * Số tiền do máy chủ quyết định khi hoàn, không nhập tay.
 */
export function RefundInvoiceDialog({ invoice, scope, onClose }: { invoice: Invoice; scope: BillingScope; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const mutation = useRefundInvoiceMutation(scope);

  const isPack = invoice.invoiceType === 'VACCINE_PACK';
  const topUps = isPack ? invoice.otherInvoices.filter((o) => o.packTopUp && o.status === 'PAID') : [];
  const rows = [
    { id: invoice.id, name: isPack ? 'Phiếu thu gói' : invoiceKindLabel(invoice), no: invoice.invoiceNo, amount: invoice.dueAmount },
    ...topUps.map((t) => ({ id: t.invoiceId, name: 'Phiếu thu thêm', no: t.invoiceNo, amount: t.dueAmount })),
  ];
  const total = rows.reduce((sum, r) => sum + r.amount, 0);
  const title = isPack ? 'Hoàn tiền gói' : 'Hoàn tiền';

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (reason.trim() === '' || mutation.isPending) return;
    setError(null);
    try {
      await mutation.mutateAsync({ invoiceId: invoice.id, reason: reason.trim(), version: invoice.version });
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Chưa hoàn được tiền, vui lòng thử lại.');
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="w-full max-w-xl rounded-lg bg-white p-5 shadow-xl">
        <form onSubmit={(e) => void handleSubmit(e)}>
          <ModalHeader icon={ArrowCounterClockwise} title={title} description={`${invoice.vaccinePack?.packNo ?? invoice.invoiceNo} · ${invoice.fullName}`} onClose={onClose} />
          <div className={TABLE_FRAME_CLASS}>
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className={TABLE_HEAD_ROW_CLASS}>
                  <th scope="col" className={headCellClass('left')}>Phiếu</th>
                  <th scope="col" className={headCellClass('right', 'w-40')}>Tiền hoàn</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={bodyRowClass({})}>
                    <td className={bodyCellClass('left')}>
                      <div className="font-semibold text-slate-900">{r.name}</div>
                      <div className="text-[13px] text-slate-600">{r.no}</div>
                    </td>
                    <td className={bodyCellClass('right', 'whitespace-nowrap font-semibold text-slate-900')}>{formatVnd(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className={TABLE_FOOT_ROW_CLASS}>
                  <td className={bodyCellClass('left')}>Trả lại khách</td>
                  <td className={bodyCellClass('right', 'whitespace-nowrap text-xl text-violet-700')}>{formatVnd(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="mt-3.5">
            <Textarea
              id="refund-reason"
              label="Lý do"
              required
              autoFocus
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={isPack ? 'Ví dụ: khách đổi ý, chưa tiêm mũi nào' : 'Ví dụ: khách bỏ về, chưa dùng dịch vụ nào'}
            />
          </div>
          <p className="mt-2 text-[13px] text-slate-600">{isPack ? 'Gói chuyển sang Đã hoàn tiền, không sửa lại được.' : 'Lượt khám đã huỷ. Hoàn toàn bộ phiếu, không sửa lại được.'}</p>
          {error && (
            <p role="alert" className="mt-3 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose} className="min-h-11">
              Đóng
            </Button>
            <Button type="submit" variant="danger" disabled={reason.trim() === ''} loading={mutation.isPending} className="min-h-11">
              Hoàn {formatVnd(total)}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
