import { useMemo, useState } from 'react';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import type { Invoice, VaccinationRefundPreviewLine } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { friendlyApiMessage } from '../../shared/api/api-message';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { Textarea } from '../../shared/ui/Textarea';
import { TABLE_FOOT_ROW_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, bodyCellClass, bodyRowClass, headCellClass } from '../../shared/ui/table-style';
import { formatVnd } from '../../shared/format/currency';
import { formatPrintDate } from '../../shared/format/print-date';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { VACCINATION_NOT_GIVEN_REASON_LABELS } from '../vaccination-queue/vaccination-labels';
import { useRefundVaccinationMutation, useVaccinationRefundPreviewQuery } from './invoice.queries';

/** Mã đặc biệt của ô "Hoàn về": máy chủ tự chia theo các phương thức đã thu (bản sao `VACCINATION_REFUND_METHOD_AUTO` ở `@nexamed/shared`, web chỉ import kiểu). */
const METHOD_AUTO = 'AUTO';

const STATUS_BADGE: Record<VaccinationRefundPreviewLine['itemStatus'], { label: string; tone: StatusBadgeTone }> = {
  NOT_GIVEN: { label: 'Không tiêm', tone: 'warning' },
  ADMINISTERED: { label: 'Đã tiêm', tone: 'success' },
  ORDERED: { label: 'Chờ tiêm', tone: 'neutral' },
  CANCELLED: { label: 'Đã huỷ', tone: 'dark' },
};

/**
 * "Hoàn tiền tiêm chủng" ở Thu ngân (docs/DECISIONS.md #341 lát 4d, mockup E). Mũi tiêm lẻ đã thu mà điều dưỡng ghi "Không tiêm được" thì dòng tiền chờ hoàn; thu ngân chọn
 * dòng + nơi hoàn về + lý do rồi xác nhận. Số tiền do máy chủ tính (web không import `@nexamed/core`, #073) — "Trả lại khách" chỉ cộng các số máy chủ đã trả cho dòng đang chọn;
 * bước xác nhận tính lại từ đầu. Chỉ hiện dòng tiêm lẻ của hoá đơn: mũi trong gói hoàn ở hoá đơn "Gói tiêm" (hoàn cả gói).
 */
export function VaccinationRefundDialog({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  // Chỉ mở với hoá đơn có lượt khám — nút mở nằm ở chi tiết hoá đơn theo lượt khám.
  const encounterId = invoice.encounterId ?? '';
  const previewQuery = useVaccinationRefundPreviewQuery(encounterId, invoice.id);
  const preview = previewQuery.data;
  const methodsQuery = useReferenceCatalogQuery('PAYMENT_METHOD');
  const mutation = useRefundVaccinationMutation(encounterId);

  // `null` = chưa chạm vào: mặc định chọn mọi dòng hoàn được (thu ngân thường hoàn hết rồi bấm xác nhận).
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [methodChoice, setMethodChoice] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const lines = preview?.lines ?? [];
  const refundable = lines.filter((l) => l.refundable);
  const selected = useMemo(() => picked ?? new Set(refundable.map((l) => l.orderItemId)), [picked, refundable]);
  const selectedLines = refundable.filter((l) => selected.has(l.orderItemId));
  const total = selectedLines.reduce((sum, l) => sum + l.amount, 0);

  const methodNames = useMemo(() => new Map((methodsQuery.data?.items ?? []).map((m) => [m.code, m.name])), [methodsQuery.data]);
  const methodName = (code: string) => (code === 'WALLET' ? 'Ví tạm ứng' : (methodNames.get(code) ?? code));

  // Ô "Hoàn về": phương thức đã thu còn ĐỦ tiền hoàn + "Theo các phương thức đã thu" (tự chia, ví trước) khi phiếu thu hỗn hợp.
  const methods = preview?.methods ?? [];
  const methodOptions = useMemo(() => {
    const covering = methods.filter((m) => m.remaining >= total && total > 0).map((m) => ({ value: m.method, label: methodName(m.method) }));
    return methods.length > 1 || covering.length === 0 ? [...covering, { value: METHOD_AUTO, label: 'Theo các phương thức đã thu' }] : covering;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `methodName` đọc `methodNames` đã nằm trong deps
  }, [methods, total, methodNames]);
  const method = methodOptions.some((o) => o.value === methodChoice) ? (methodChoice as string) : (methodOptions[0]?.value ?? METHOD_AUTO);

  function toggle(line: VaccinationRefundPreviewLine) {
    setPicked((prev) => {
      const next = new Set(prev ?? selected);
      if (next.has(line.orderItemId)) next.delete(line.orderItemId);
      else next.add(line.orderItemId);
      return next;
    });
  }

  const canSubmit = !!preview && selectedLines.length > 0 && total > 0 && reason.trim() !== '';

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!preview || !canSubmit) return;
    setError(null);
    try {
      await mutation.mutateAsync({ invoiceId: invoice.id, invoiceVersion: preview.invoiceVersion, orderItemIds: selectedLines.map((l) => l.orderItemId), method, reason: reason.trim() });
      onClose();
    } catch (err) {
      // GIỮ NGUYÊN lựa chọn (ui-guidelines 17b): chỉ hiện lỗi tại chỗ. Xung đột (có người vừa thu/hoàn) → tải lại phiên bản mới để bấm lại được.
      setError(err instanceof ApiError ? friendlyApiMessage(err.status, err.message) : 'Có lỗi xảy ra, vui lòng thử lại.');
      if (err instanceof ApiError && err.status === 409) void previewQuery.refetch();
    }
  }

  const subtitle = preview
    ? `${preview.invoiceNo}${preview.encounterDate ? ` ${formatPrintDate(preview.encounterDate)}` : ''} · ${preview.patientName} · Đã thu ${formatVnd(preview.paidAmount)}`
    : `${invoice.invoiceNo} · ${invoice.fullName}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Hoàn tiền tiêm chủng">
      <div className="w-full max-w-2xl rounded-lg bg-white p-5 shadow-xl">
        <form onSubmit={(e) => void handleSubmit(e)}>
          <ModalHeader icon={ArrowCounterClockwise} title="Hoàn tiền tiêm chủng" description={subtitle} onClose={onClose} />

          {previewQuery.isPending && (
            <div className="space-y-2" aria-busy="true" aria-label="Đang tải các mũi tiêm của hoá đơn">
              <Skeleton className="h-9 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          )}

          {previewQuery.isError && (
            <ErrorBanner
              message={previewQuery.error instanceof ApiError ? friendlyApiMessage(previewQuery.error.status, previewQuery.error.message) : 'Không tải được các mũi tiêm của hoá đơn này.'}
              onRetry={() => void previewQuery.refetch()}
            />
          )}

          {preview && lines.length === 0 && <p className="text-sm text-slate-600">Hoá đơn này không có mũi tiêm lẻ nào.</p>}

          {preview && lines.length > 0 && (
            <>
              <div className={TABLE_FRAME_CLASS}>
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className={TABLE_HEAD_ROW_CLASS}>
                      <th className={headCellClass('center', 'w-12')}>
                        <span className="sr-only">Chọn</span>
                      </th>
                      <th className={headCellClass('left')}>Mũi tiêm</th>
                      <th className={headCellClass('left', 'w-56')}>Lý do không tiêm</th>
                      <th className={headCellClass('right', 'w-36')}>Tiền hoàn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((line) => {
                      const badge = STATUS_BADGE[line.itemStatus];
                      const isOn = line.refundable && selected.has(line.orderItemId);
                      return (
                        <tr key={line.orderItemId} className={bodyRowClass({ selected: isOn })}>
                          <td className={bodyCellClass('center')}>
                            {line.refundable && <SelectionCheckbox checked={isOn} onChange={() => toggle(line)} ariaLabel={`Hoàn tiền ${line.name}`} />}
                          </td>
                          <td className={bodyCellClass('left')}>
                            <div className={line.refundable ? 'font-semibold text-slate-900' : 'text-slate-500'}>{line.name}</div>
                          </td>
                          <td className={bodyCellClass('left')}>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                              <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                              <span className="text-slate-600">{[line.notGivenReason && VACCINATION_NOT_GIVEN_REASON_LABELS[line.notGivenReason], !line.refundable && line.blockedLabel].filter(Boolean).join(' · ')}</span>
                            </div>
                          </td>
                          <td className={bodyCellClass('right', isOn ? 'whitespace-nowrap font-semibold text-slate-900' : 'whitespace-nowrap text-slate-400')}>{line.refundable ? formatVnd(line.amount) : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr className={TABLE_FOOT_ROW_CLASS}>
                      <td colSpan={3} className={bodyCellClass('left')}>
                        Trả lại khách
                      </td>
                      <td className={bodyCellClass('right', 'whitespace-nowrap text-xl text-violet-700')} aria-live="polite">
                        {formatVnd(total)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>

              <fieldset className="mt-3.5">
                <legend className="mb-1 text-sm font-semibold text-slate-800">Hoàn về</legend>
                <div className="flex flex-wrap gap-x-5">
                  {methodOptions.map((o) => (
                    <label key={o.value} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-900">
                      <input type="radio" name="vaccination-refund-method" value={o.value} checked={method === o.value} onChange={() => setMethodChoice(o.value)} className="size-4.5 accent-blue-600" />
                      {o.label}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="mt-2">
                <Textarea id="vaccination-refund-reason" label="Lý do" required rows={2} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Ví dụ: hoãn tiêm vì trẻ sốt" />
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="mt-3 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-700">
              {error}
            </p>
          )}

          <div className="mt-4 flex justify-end gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose} className="min-h-11">
              Đóng
            </Button>
            <Button type="submit" variant="danger" disabled={!canSubmit} loading={mutation.isPending} className="min-h-11">
              Hoàn {formatVnd(total)}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
