import { useState, type FormEvent } from 'react';
import { ArrowsLeftRight } from '@phosphor-icons/react';
import type { PatientVaccinePack, VaccinePackChangeLine, VaccinePackSaleItem } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { describeSaveError, isConflictError } from '../../shared/api/save-error';
import { formatVnd, formatVndPlain } from '../../shared/format/currency';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Textarea } from '../../shared/ui/Textarea';
import type { ProductNameLookup } from './useProductNameLookup';
import { productLabel } from './vaccine-pack-form';
import { useChangeVaccinePackProductMutation, useVaccinePackChangePreviewQuery } from './vaccine-pack-sale.queries';

/** Khớp `VACCINE_PACK_CHANGE_REASON_MAX` ở `packages/shared` (web chỉ import kiểu từ shared). */
const REASON_MAX = 500;

const signed = (amount: number) => (amount > 0 ? `+ ${formatVndPlain(amount)}` : amount < 0 ? `− ${formatVndPlain(-amount)}` : '0');

/**
 * "Đổi sản phẩm" một mũi của gói đã thu (docs/DECISIONS.md #341 lát 3b mục 5c, mockup I2). Máy chủ xem trước: sản phẩm cùng vắc-xin có giá hôm nay, mũi sau đổi kèm được,
 * chênh từng mũi = giá lẻ hôm nay − đơn giá đã chụp. Có tiền chênh → phiếu thu thêm ở Thu ngân, sản phẩm mới áp khi thu xong; không có → đổi ngay.
 * Lỗi lưu giữ nguyên lựa chọn + lý do; dữ liệu đã cũ (409/404) thì có "Tải lại dữ liệu mới".
 */
export function VaccinePackProductChangeDialog({
  pack,
  item,
  productNames,
  onClose,
  onReload,
}: {
  pack: PatientVaccinePack;
  item: VaccinePackSaleItem;
  productNames: ProductNameLookup;
  onClose: () => void;
  onReload: () => void;
}) {
  const [toDrugId, setToDrugId] = useState('');
  const [includeLater, setIncludeLater] = useState(true);
  const [reason, setReason] = useState('');
  const [saveError, setSaveError] = useState<{ message: string; stale: boolean } | null>(null);
  const preview = useVaccinePackChangePreviewQuery(pack.id, item.id, toDrugId || null, includeLater);
  const mutation = useChangeVaccinePackProductMutation();

  const data = preview.data;
  const blockedReason = data?.blockedReason ?? null;
  const laterDoses = data?.laterDoses ?? [];
  const lines = toDrugId ? (data?.lines ?? []) : [];
  const charge = toDrugId ? (data?.chargeAmount ?? 0) : 0;
  const canSave = toDrugId !== '' && preview.isSuccess && !preview.isPlaceholderData && blockedReason === null && lines.length > 0 && reason.trim() !== '' && !preview.isFetching;

  const productOptions: ComboboxOption[] = (data?.products ?? []).map((p) => ({
    value: p.drugId,
    label: `${productLabel(p, productNames)}${p.unitPrice === null ? '' : ` · ${formatVnd(p.unitPrice)}`}`,
  }));
  const current = data?.currentProduct ?? item.product;
  const currentUnitPrice = data?.currentUnitPrice ?? item.unitPrice;
  const doseLabel = (doseNo: number, doseCount: number) => `${item.vaccineName} ${doseNo}/${doseCount}`;

  const columns: DataTableColumn<VaccinePackChangeLine>[] = [
    { key: 'dose', header: 'Mũi', cell: (l) => doseLabel(l.doseNo, l.doseCount) },
    { key: 'from', header: 'Giá cũ', align: 'right', widthClassName: 'w-28', cell: (l) => <span className="tabular-nums">{formatVndPlain(l.fromUnitPrice)}</span> },
    { key: 'to', header: 'Giá mới', align: 'right', widthClassName: 'w-28', cell: (l) => <span className="tabular-nums">{formatVndPlain(l.toUnitPrice)}</span> },
    { key: 'diff', header: 'Chênh', align: 'right', widthClassName: 'w-28', cell: (l) => <span className="tabular-nums">{signed(l.diffAmount)}</span> },
  ];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    setSaveError(null);
    try {
      await mutation.mutateAsync({ packId: pack.id, itemId: item.id, body: { toDrugId, includeLater: laterDoses.length > 0 && includeLater, reason: reason.trim(), version: pack.version } });
      onClose();
    } catch (err) {
      // 409 (phiên bản lệch / gói đã đổi trạng thái) hoặc 404 (gói không còn ở chi nhánh này): dữ liệu đang xem đã cũ → mời tải lại.
      const stale = isConflictError(err) || (err instanceof ApiError && (err.status === 409 || err.status === 404));
      setSaveError({ message: describeSaveError(err), stale });
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <ConfirmDialog
        icon={ArrowsLeftRight}
        size="md"
        title="Đổi sản phẩm"
        rows={[
          { label: 'Mũi', value: doseLabel(item.doseNo, item.doseCount), sub: `${pack.name}${pack.isCustomized ? ' (riêng)' : ''}` },
          {
            label: 'Sản phẩm đang ghi',
            value: current ? productLabel(current, productNames) : '—',
            sub: currentUnitPrice === null ? undefined : `Đơn giá lúc bán ${formatVnd(currentUnitPrice)}`,
          },
        ]}
        onClose={onClose}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            <Button type="submit" loading={mutation.isPending} disabled={!canSave}>
              {charge > 0 ? 'Đổi & chuyển Thu ngân' : 'Đổi sản phẩm'}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3.5">
          {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.stale ? onReload : undefined} />}
          {preview.isPending && <Skeleton className="h-10 w-full rounded-md" />}
          {preview.isError && <ErrorBanner message={describeSaveError(preview.error)} onRetry={() => void preview.refetch()} />}
          {blockedReason && (
            <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {blockedReason}
            </p>
          )}
          {preview.isSuccess && (blockedReason === null || toDrugId !== '') && (
            <>
              <div>
                <label htmlFor="change-product" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Sản phẩm mới <span className="text-rose-500">*</span>
                </label>
                <Combobox id="change-product" value={toDrugId} options={productOptions} placeholder="Chọn sản phẩm" required onChange={setToDrugId} />
              </div>
              {laterDoses.length > 0 && (
                <label className="flex items-center gap-2 text-sm text-slate-800">
                  <input type="checkbox" checked={includeLater} onChange={(e) => setIncludeLater(e.target.checked)} className="h-4 w-4 accent-blue-600" />
                  Đổi cả các mũi sau cùng vắc-xin ({laterDoses.map((d) => `${d.doseNo}/${d.doseCount}`).join(', ')})
                </label>
              )}
              {lines.length > 0 && (
                <>
                  <DataTable
                    columns={columns}
                    rows={lines}
                    getRowKey={(l) => l.itemId}
                    ariaLabel="Chênh lệch giá từng mũi"
                    footer={{ dose: 'Thu thêm', diff: <span className="tabular-nums text-amber-700">{formatVnd(charge)}</span> }}
                  />
                  <p role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    {charge > 0 ? `Tạo phiếu thu thêm ${formatVnd(charge)} ở Thu ngân. Sản phẩm mới dùng được khi thu xong.` : 'Không thu thêm, không hoàn tiền. Mũi đổi sang sản phẩm mới ngay.'}
                  </p>
                </>
              )}
              <Textarea id="change-reason" label="Lý do" required rows={2} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
            </>
          )}
        </div>
      </ConfirmDialog>
    </form>
  );
}
