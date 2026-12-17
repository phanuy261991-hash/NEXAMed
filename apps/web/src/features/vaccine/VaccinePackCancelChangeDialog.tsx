import { useState, type FormEvent } from 'react';
import { X } from '@phosphor-icons/react';
import type { PatientVaccinePack, PatientVaccinePackItem } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { describeSaveError, isConflictError } from '../../shared/api/save-error';
import { formatVnd } from '../../shared/format/currency';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { useCancelVaccinePackChangeMutation } from './vaccine-pack-sale.queries';

/** Khớp `VACCINE_PACK_CHANGE_REASON_MAX` ở `packages/shared` (web chỉ import kiểu từ shared). */
const REASON_MAX = 500;

/** "Viêm gan B 2/3, 3/3" — các mũi chung phiếu thu thêm, gom theo vắc-xin. */
function dosesLabel(items: readonly PatientVaccinePackItem[]): string {
  const byVaccine = new Map<string, string[]>();
  for (const i of items) byVaccine.set(i.vaccineName, [...(byVaccine.get(i.vaccineName) ?? []), `${i.doseNo}/${i.doseCount}`]);
  return [...byVaccine].map(([name, doses]) => `${name} ${doses.join(', ')}`).join('; ');
}

/**
 * "Huỷ đổi" lần đổi sản phẩm đang chờ thu thêm (docs/DECISIONS.md #341 lát 3b mục 5c, mockup I3): huỷ cả các mũi chung phiếu thu thêm và phiếu đó; bắt buộc lý do.
 * Lỗi giữ nguyên lý do; phiếu đã thu / dữ liệu cũ (409/404) thì có "Tải lại dữ liệu mới".
 */
export function VaccinePackCancelChangeDialog({
  pack,
  item,
  onClose,
  onReload,
}: {
  pack: PatientVaccinePack;
  item: PatientVaccinePackItem;
  onClose: () => void;
  onReload: () => void;
}) {
  const [reason, setReason] = useState('');
  const [saveError, setSaveError] = useState<{ message: string; stale: boolean } | null>(null);
  const mutation = useCancelVaccinePackChangeMutation();
  const invoiceId = item.pendingChange?.invoiceId ?? null;
  const group = pack.items.filter((i) => i.pendingChange && (i.id === item.id || (invoiceId !== null && i.pendingChange.invoiceId === invoiceId)));
  const total = group.reduce((sum, i) => sum + (i.pendingChange?.diffAmount ?? 0), 0);
  const kept = [...new Set(group.map((i) => i.product?.name).filter(Boolean))].join(', ');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (reason.trim() === '') return;
    setSaveError(null);
    try {
      await mutation.mutateAsync({ packId: pack.id, itemId: item.id, body: { reason: reason.trim(), version: pack.version } });
      onClose();
    } catch (err) {
      const stale = isConflictError(err) || (err instanceof ApiError && (err.status === 409 || err.status === 404));
      setSaveError({ message: describeSaveError(err), stale });
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <ConfirmDialog
        icon={X}
        tone="danger"
        title="Huỷ đổi sản phẩm"
        rows={[{ label: 'Mũi', value: dosesLabel(group) }]}
        note={`Phiếu thu thêm ${formatVnd(total)} ở Thu ngân huỷ theo; các mũi giữ ${kept}.`}
        onClose={onClose}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            <Button type="submit" variant="danger" loading={mutation.isPending} disabled={reason.trim() === ''}>
              Xác nhận huỷ đổi
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.stale ? onReload : undefined} />}
          <Textarea id="cancel-change-reason" label="Lý do" required rows={2} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
      </ConfirmDialog>
    </form>
  );
}
