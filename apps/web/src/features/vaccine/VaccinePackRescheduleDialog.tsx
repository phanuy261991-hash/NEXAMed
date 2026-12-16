import { useState, type FormEvent } from 'react';
import { CalendarBlank } from '@phosphor-icons/react';
import type { PatientVaccinePack, VaccinePackSaleItem } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { describeSaveError, isConflictError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { useRescheduleVaccinePackDoseMutation, useRescheduleVaccinePackPreviewQuery } from './vaccine-pack-sale.queries';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Khớp `VACCINE_PACK_RESCHEDULE_REASON_MAX` ở `packages/shared` (web chỉ import kiểu từ shared). */
const REASON_MAX = 500;

/**
 * "Đổi ngày" một mũi của gói đã thu (docs/DECISIONS.md #341 lát 3b mục 5b): lý do bắt buộc. Máy chủ xem trước — ngày sai tuổi/khoảng cách/sau hạn dùng thì chặn và nói ngày sớm
 * nhất; mũi sau vi phạm khoảng cách tự lùi và được liệt kê trước khi lưu. Lỗi lưu giữ nguyên ngày + lý do đang nhập; gói vừa bị người khác đổi (phiên bản lệch, đã hoàn,
 * không còn) thì có nút "Tải lại dữ liệu mới" (`onReload` đóng hộp và tải lại danh sách gói).
 */
export function VaccinePackRescheduleDialog({
  pack,
  item,
  onClose,
  onReload,
}: {
  pack: PatientVaccinePack;
  item: VaccinePackSaleItem;
  onClose: () => void;
  onReload: () => void;
}) {
  const [date, setDate] = useState(item.plannedDate ?? '');
  const [reason, setReason] = useState('');
  const [saveError, setSaveError] = useState<{ message: string; stale: boolean } | null>(null);
  const validDate = ISO_DATE.test(date) && date !== item.plannedDate ? date : null;
  const preview = useRescheduleVaccinePackPreviewQuery(pack.id, item.id, validDate);
  const mutation = useRescheduleVaccinePackDoseMutation();

  const blockedReason = preview.data?.blockedReason ?? null;
  const shifted = (preview.data?.changes ?? []).filter((c) => c.itemId !== item.id);
  const canSave = validDate !== null && preview.isSuccess && blockedReason === null && reason.trim() !== '' && !preview.isFetching;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSave || validDate === null) return;
    setSaveError(null);
    try {
      await mutation.mutateAsync({ packId: pack.id, itemId: item.id, body: { plannedDate: validDate, reason: reason.trim(), version: pack.version } });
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
        icon={CalendarBlank}
        size="md"
        title="Đổi ngày tiêm"
        rows={[
          { label: 'Mũi', value: `${item.vaccineName} ${item.doseNo}/${item.doseCount}`, sub: pack.name },
          { label: 'Ngày đang ghi', value: item.plannedDate ? formatDobDisplay(item.plannedDate) : '—' },
        ]}
        onClose={onClose}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            <Button type="submit" loading={mutation.isPending} disabled={!canSave}>
              Đổi ngày
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.stale ? onReload : undefined} />}
          <div>
            <label htmlFor="reschedule-date" className="mb-1 block text-sm font-semibold text-slate-800">
              Ngày mới <span className="text-rose-500">*</span>
            </label>
            <DateInput id="reschedule-date" value={date} onChange={setDate} required className="w-44" />
          </div>
          {validDate !== null && preview.isError && <ErrorBanner message={describeSaveError(preview.error)} onRetry={() => void preview.refetch()} />}
          {blockedReason && (
            <p role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {blockedReason}
            </p>
          )}
          {blockedReason === null && shifted.length > 0 && (
            <div role="status" className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-semibold">Mũi sau sẽ lùi để đủ khoảng cách:</p>
              <ul className="mt-1 list-disc pl-5">
                {shifted.map((c) => (
                  <li key={c.itemId}>
                    {c.vaccineName} {c.doseNo}/{c.doseCount}: {formatDobDisplay(c.from)} → {formatDobDisplay(c.to)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Textarea
            id="reschedule-reason"
            label="Lý do"
            required
            rows={2}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>
      </ConfirmDialog>
    </form>
  );
}
