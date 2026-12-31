import { useState } from 'react';
import { ArrowCounterClockwise } from '@phosphor-icons/react';
import type { MaternityPackDetail, RefundMaternityPackRequest } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable } from '../../shared/ui/DataTable';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Textarea } from '../../shared/ui/Textarea';
import { GynDialog } from '../gyn-care/GynDialog';
import { Field } from '../obgyn-history/fields';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { refundMaternityPack } from './maternity-pack.api';
import { useMaternityPackAction, useMaternityPackRefundPreviewQuery } from './maternity-pack.queries';
import { OTHER_REASON, REFUND_REASONS, WALLET_METHOD } from './maternity-pack-view';
import { SumBox } from './SumBox';

type Reason = RefundMaternityPackRequest['reason'];
const suggestedReason = (pack: MaternityPackDetail): Reason | '' => (pack.stage === 'NEED_REFUND' ? 'Kết thúc thai kỳ' : pack.stage === 'EXPIRED' ? 'Gói hết hạn' : '');

/** Huỷ gói đã thu: phần đã dùng tính theo giá trong gói, phần còn lại trả tiền mặt, chuyển khoản hoặc vào ví. */
export function PackRefundDialog({ pack, subtitle, onDone, onClose }: { pack: MaternityPackDetail; subtitle: string; onDone: () => void; onClose: () => void }) {
  const preview = useMaternityPackRefundPreviewQuery(pack.id);
  const catalog = useReferenceCatalogQuery('PAYMENT_METHOD');
  const methods = [{ value: WALLET_METHOD, label: 'Vào ví tạm ứng' }, ...(catalog.data?.items ?? []).filter((m) => m.isActive && m.code !== WALLET_METHOD).map((m) => ({ value: m.code, label: m.name }))];
  const [method, setMethod] = useState('');
  const [reason, setReason] = useState<Reason | ''>(suggestedReason(pack));
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const action = useMaternityPackAction();
  const { saveError, run } = useSaveAttempt();
  const data = preview.data;
  const nothingBack = data?.refundAmount === 0;
  const methodError = !nothingBack && method === '' ? 'Chọn cách trả tiền.' : undefined;
  const reasonError = reason === '' ? 'Chọn lý do.' : undefined;
  const noteError = reason === OTHER_REASON && note.trim() === '' ? 'Ghi rõ lý do.' : undefined;

  async function submit() {
    setTouched(true);
    if (!data || methodError || reason === '' || noteError) return;
    const body: RefundMaternityPackRequest = { version: pack.version, expectedAmount: data.refundAmount, method: method || WALLET_METHOD, reason, ...(note.trim() ? { note: note.trim() } : {}) };
    if (await run(() => action.mutateAsync(() => refundMaternityPack(pack.id, body)))) onDone();
  }

  return (
    <GynDialog
      icon={ArrowCounterClockwise}
      title="Huỷ gói và hoàn tiền"
      subtitle={subtitle}
      width="lg"
      pending={action.isPending}
      onSubmit={() => void submit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" variant="danger" loading={action.isPending} disabled={!data}>
            {!data || nothingBack ? 'Huỷ gói' : `Huỷ gói và hoàn ${formatVnd(data.refundAmount)}`}
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} />}
      {preview.isPending && <Skeleton className="h-40 w-full" />}
      {preview.isError && <RecordLoadError error={preview.error} fallbackMessage="Không tính được số tiền hoàn." onRetry={() => void preview.refetch()} fallbackTo="/maternity-packs?tab=ENDED" fallbackLabel="Về Gói thai sản" />}
      {data && (
        <>
          <DataTable
            ariaLabel="Dịch vụ đã dùng"
            rows={data.lines}
            getRowKey={(l) => `${l.name}-${l.packPrice}`}
            empty="Chưa dùng lượt nào."
            columns={[
              { key: 'name', header: 'Dịch vụ đã dùng', cell: (l) => <span className="font-semibold">{l.name}</span> },
              { key: 'used', header: 'Số lượt', align: 'center', cell: (l) => l.used },
              { key: 'list', header: 'Giá lẻ', align: 'right', nowrap: true, cell: (l) => formatVnd(l.listPrice) },
              { key: 'pack', header: 'Giá trong gói', align: 'right', nowrap: true, cell: (l) => formatVnd(l.packPrice) },
              { key: 'amount', header: 'Thành tiền', align: 'right', nowrap: true, cell: (l) => formatVnd(l.amount) },
            ]}
          />
          <SumBox
            rows={[
              { label: 'Đã trả', value: formatVnd(data.paidAmount) },
              { label: 'Phần đã dùng', value: `-${formatVnd(data.usedAmount)}` },
              { label: 'Hoàn lại', value: formatVnd(data.refundAmount), strong: true },
            ]}
          />
        </>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {!nothingBack && (
          <Field id="pack-refund-method" label="Trả bằng" required error={touched ? methodError : undefined}>
            <Combobox id="pack-refund-method" value={method} options={methods} placeholder="Chọn" onChange={setMethod} />
          </Field>
        )}
        <Field id="pack-refund-reason" label="Lý do" required error={touched ? reasonError : undefined}>
          <Combobox id="pack-refund-reason" value={reason} options={REFUND_REASONS.map((r) => ({ value: r, label: r }))} placeholder="Chọn" onChange={(v) => setReason(v as Reason)} />
        </Field>
      </div>
      <div>
        <Textarea id="pack-refund-note" label="Ghi chú" required={reason === OTHER_REASON} rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
        {touched && noteError && (
          <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
            {noteError}
          </p>
        )}
      </div>
    </GynDialog>
  );
}
