import { useState, type FormEvent, type ReactNode } from 'react';
import { CalendarBlank } from '@phosphor-icons/react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { RescheduleVaccinePackDosePreview } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { describeSaveError, isConflictError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';

/** Khớp `VACCINE_PACK_RESCHEDULE_REASON_MAX` ở `packages/shared` (web chỉ import kiểu từ shared). */
const REASON_MAX = 500;

/**
 * Khung chung của "Đổi ngày tiêm" (một mũi, hồ sơ bệnh nhân) và "Dời lịch tiêm" (mọi mũi của một lịch hẹn, màn Lịch hẹn) — docs/DECISIONS.md #341: lý do bắt buộc; máy chủ xem trước
 * (ngày sai tuổi/khoảng cách/sau hạn dùng thì chặn và nói ngày sớm nhất; mũi sau vi phạm khoảng cách tự lùi và được liệt kê trước khi lưu). Lỗi lưu giữ nguyên ngày + lý do đang nhập;
 * dữ liệu vừa bị người khác đổi (409/404) thì có nút "Tải lại dữ liệu mới". Ngày đang nhập do nơi gọi giữ (để gọi query xem trước của đúng đường API) — dùng `useDoseRescheduleDate`.
 */
export function useDoseRescheduleDate(currentDate: string | null) {
  const [date, setDate] = useState(currentDate ?? '');
  return { date, setDate, validDate: /^\d{4}-\d{2}-\d{2}$/.test(date) && date !== currentDate ? date : null };
}

export function DoseRescheduleDialog({
  title,
  submitLabel,
  rows,
  dateState,
  targetItemIds,
  preview,
  onSave,
  saving,
  onClose,
  onReload,
}: {
  title: string;
  submitLabel: string;
  rows: Array<{ label: string; value: ReactNode; sub?: string }>;
  dateState: ReturnType<typeof useDoseRescheduleDate>;
  /** Mũi đang đổi — không liệt kê lại ở "Mũi sau sẽ lùi". */
  targetItemIds: ReadonlySet<string>;
  preview: UseQueryResult<RescheduleVaccinePackDosePreview>;
  onSave: (plannedDate: string, reason: string) => Promise<void>;
  saving: boolean;
  onClose: () => void;
  onReload: () => void;
}) {
  const { date, setDate, validDate } = dateState;
  const [reason, setReason] = useState('');
  const [saveError, setSaveError] = useState<{ message: string; stale: boolean } | null>(null);

  const blockedReason = preview.data?.blockedReason ?? null;
  const shifted = (preview.data?.changes ?? []).filter((c) => !targetItemIds.has(c.itemId));
  const canSave = validDate !== null && preview.isSuccess && blockedReason === null && reason.trim() !== '' && !preview.isFetching;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSave || validDate === null) return;
    setSaveError(null);
    try {
      await onSave(validDate, reason.trim());
    } catch (err) {
      // 409 (phiên bản lệch / đã đổi trạng thái) hoặc 404 (không còn ở chi nhánh này): dữ liệu đang xem đã cũ → mời tải lại.
      const stale = isConflictError(err) || (err instanceof ApiError && (err.status === 409 || err.status === 404));
      setSaveError({ message: describeSaveError(err), stale });
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <ConfirmDialog
        icon={CalendarBlank}
        size="md"
        title={title}
        rows={rows}
        onClose={onClose}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            <Button type="submit" loading={saving} disabled={!canSave}>
              {submitLabel}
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
