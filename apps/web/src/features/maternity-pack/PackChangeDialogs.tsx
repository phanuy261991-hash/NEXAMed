import { useState, type ReactNode } from 'react';
import { ArrowsLeftRight } from '@phosphor-icons/react';
import type { MaternityPackChangePreview, MaternityPackChangePreviewRequest, MaternityPackDetail } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Textarea } from '../../shared/ui/Textarea';
import { GynDialog } from '../gyn-care/GynDialog';
import { Field, InputField } from '../obgyn-history/fields';
import { changeMaternityPack } from './maternity-pack.api';
import { useMaternityPackAction, useMaternityPackChangePreviewQuery, useMaternityPackTemplatesQuery } from './maternity-pack.queries';
import { parseCount, serviceValue } from './maternity-pack-sale-form';
import { weeksText } from './maternity-pack-view';
import { SumBox } from './SumBox';

interface Props {
  pack: MaternityPackDetail;
  subtitle: string;
  onDone: () => void;
  onClose: () => void;
}

/** Phần chung của đổi lượt và đổi gói: xem trước số tiền, lý do, gửi. */
function ChangeDialog({ pack, title, subtitle, request, invalid, sum, note, width, children, onDone, onClose }: Props & { title: string; request: MaternityPackChangePreviewRequest | null; invalid: string | undefined; sum: (p: MaternityPackChangePreview) => ReactNode; note?: string; width?: 'md' | 'lg'; children: ReactNode }) {
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  // Số lượt gõ nhanh: chờ ngừng gõ rồi mới hỏi máy chủ.
  const key = useDebouncedValue(JSON.stringify(request), 250);
  const preview = useMaternityPackChangePreviewQuery(pack.id, JSON.parse(key) as MaternityPackChangePreviewRequest | null);
  const action = useMaternityPackAction();
  const { saveError, run } = useSaveAttempt();
  const data = request && key === JSON.stringify(request) ? preview.data : undefined;
  const charge = data?.chargeAmount ?? 0;

  async function submit() {
    setTouched(true);
    if (!request || invalid || reason.trim() === '' || !data || data.blockedReason) return;
    if (await run(() => action.mutateAsync(() => changeMaternityPack(pack.id, { ...request, reason: reason.trim(), version: pack.version })))) onDone();
  }

  return (
    <GynDialog
      icon={ArrowsLeftRight}
      title={title}
      subtitle={subtitle}
      width={width}
      pending={action.isPending}
      onSubmit={() => void submit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={action.isPending} disabled={!data || data.blockedReason !== null}>
            {data && charge === 0 ? 'Đổi' : 'Đổi & chuyển Thu ngân'}
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} />}
      {children}
      {touched && invalid && (
        <p role="alert" className="text-xs font-medium text-rose-600">
          {invalid}
        </p>
      )}
      {request && preview.isError && <ErrorBanner message="Chưa tính được số tiền khi đổi." onRetry={() => void preview.refetch()} />}
      {request && !data && !preview.isError && <Skeleton className="h-24 w-full" />}
      {data?.blockedReason && (
        <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">
          {data.blockedReason}
        </p>
      )}
      {data && !data.blockedReason && sum(data)}
      {note && <p className="text-[13px] text-slate-600">{note}</p>}
      <div>
        <Textarea id="pack-change-reason" label="Lý do" required rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
        {touched && reason.trim() === '' && (
          <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
            Nhập lý do đổi.
          </p>
        )}
      </div>
    </GynDialog>
  );
}

/** Đổi dịch vụ của các lượt chưa dùng: đắt hơn thì thu thêm, rẻ hơn thì giữ nguyên giá gói. */
export function ChangeServiceDialog({ itemIds, ...props }: Props & { itemIds: readonly string[] }) {
  const items = props.pack.items.filter((i) => itemIds.includes(i.id) && i.used < i.quantity);
  const catalog = useMaternityPackTemplatesQuery();
  const [itemId, setItemId] = useState(items[0]?.id ?? '');
  const [quantity, setQuantity] = useState('1');
  const [target, setTarget] = useState('');
  const item = items.find((i) => i.id === itemId);
  const left = item ? item.quantity - item.used : 0;
  const count = parseCount(quantity);
  const services = (catalog.data?.services ?? []).filter((s) => s.isActive && s.listPrice !== null && !(s.kind === item?.kind && s.ref === item.ref));
  const service = services.find((s) => serviceValue(s) === target);
  const quantityError = count === null || count < 1 || count > left ? `Số lượt đổi từ 1 đến ${left}.` : undefined;
  const request: MaternityPackChangePreviewRequest | null = item && service && !quantityError ? { kind: 'ITEM', itemId, quantity: count!, to: { kind: service.kind, ref: service.ref } } : null;

  return (
    <ChangeDialog
      {...props}
      title="Đổi dịch vụ trong gói"
      request={request}
      invalid={quantityError ?? (service ? undefined : 'Chọn dịch vụ đổi sang.')}
      note="Dịch vụ mới rẻ hơn thì giữ nguyên giá gói."
      sum={(p) => (
        <SumBox
          rows={[
            { label: `${service?.name ?? ''}, giá trong gói`, value: formatVnd(p.newAmount) },
            { label: `${item?.name ?? ''}, giá trong gói`, value: `-${formatVnd(p.oldAmount)}` },
            { label: 'Thu thêm', value: formatVnd(p.chargeAmount), strong: true },
          ]}
        />
      )}
    >
      {catalog.isError && <ErrorBanner error={catalog.error} message="Không tải được danh sách dịch vụ." onRetry={() => void catalog.refetch()} />}
      <div className="grid gap-3 sm:grid-cols-2">
        {items.length > 1 ? (
          <Field id="pack-change-from" label="Đang có">
            <Combobox id="pack-change-from" value={itemId} options={items.map((i) => ({ value: i.id, label: `${i.name}, tuần ${weeksText(i)}, còn ${i.quantity - i.used} lượt` }))} onChange={setItemId} />
          </Field>
        ) : (
          <InputField id="pack-change-from" label="Đang có" disabled value={item ? `${item.name}, còn ${left} lượt` : ''} onChange={() => undefined} />
        )}
        <InputField id="pack-change-quantity" label="Số lượt đổi" required numeric value={quantity} onChange={setQuantity} />
      </div>
      <Field id="pack-change-to" label="Đổi sang" required>
        <Combobox id="pack-change-to" value={target} options={services.map((s) => ({ value: serviceValue(s), label: `${s.name} · ${formatVnd(s.listPrice!)}` }))} placeholder="Chọn dịch vụ" onChange={setTarget} />
      </Field>
    </ChangeDialog>
  );
}

/** Đổi cả gói: lượt đã dùng được chuyển sang gói mới. */
export function SwitchPackDialog(props: Props) {
  const catalog = useMaternityPackTemplatesQuery();
  const [templateId, setTemplateId] = useState('');
  const options = (catalog.data?.items ?? []).filter((t) => t.isActive && t.id !== props.pack.templateId && t.packPrice !== null);

  return (
    <ChangeDialog
      {...props}
      title="Đổi gói"
      width="lg"
      request={templateId === '' ? null : { kind: 'PACK', templateId }}
      invalid={templateId === '' ? 'Chọn gói đổi sang.' : undefined}
      sum={(p) => (
        <>
          <DataTable
            ariaLabel="So sánh hai gói"
            rows={p.rows}
            getRowKey={(r) => r.name}
            columns={[
              { key: 'name', header: 'Dịch vụ', cell: (r) => <span className="font-semibold">{r.name}</span> },
              { key: 'used', header: 'Đã dùng', align: 'center', cell: (r) => r.used },
              { key: 'before', header: 'Gói cũ', align: 'center', cell: (r) => r.before },
              { key: 'after', header: 'Gói mới', align: 'center', cell: (r) => r.after },
              { key: 'remaining', header: 'Còn sau khi đổi', align: 'center', cell: (r) => r.remaining },
            ]}
          />
          <SumBox
            rows={[
              { label: 'Giá gói mới', value: formatVnd(p.newAmount) },
              { label: 'Đã trả', value: `-${formatVnd(p.oldAmount)}` },
              { label: 'Thu thêm', value: formatVnd(p.chargeAmount), strong: true },
            ]}
          />
        </>
      )}
    >
      {catalog.isError && <ErrorBanner error={catalog.error} message="Không tải được danh sách gói mẫu." onRetry={() => void catalog.refetch()} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <InputField id="pack-switch-from" label="Gói đang dùng" disabled value={props.pack.name} onChange={() => undefined} />
        <Field id="pack-switch-to" label="Đổi sang" required>
          <Combobox id="pack-switch-to" value={templateId} options={options.map((t) => ({ value: t.id, label: `${t.name} · ${formatVnd(t.packPrice!)}` }))} placeholder="Chọn gói" onChange={setTemplateId} />
        </Field>
      </div>
    </ChangeDialog>
  );
}
