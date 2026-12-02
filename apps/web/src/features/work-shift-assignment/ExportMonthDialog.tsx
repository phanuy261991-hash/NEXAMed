import { useState } from 'react';
import { DownloadSimple } from '@phosphor-icons/react';
import { ApiError } from '../../shared/api/client';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { monthOptionsAround } from './schedule-import-model';
import { exportWorkShiftAssignments } from './work-shift-assignment.api';

/**
 * Xuất lịch làm việc ra Excel THEO THÁNG — lịch nhân viên xem theo tuần nên hỏi tháng cần xuất (mặc định tháng của tuần đang xem). Lỗi hiện ngay trong hộp, giữ nguyên lựa chọn.
 */
export function ExportMonthDialog({ defaultMonth, onClose }: { defaultMonth: string; onClose: () => void }) {
  const [month, setMonth] = useState(defaultMonth);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleExport(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await exportWorkShiftAssignments(month);
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không xuất được file Excel. Thử lại.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void handleExport(e)}>
      <ConfirmDialog
        icon={DownloadSimple}
        title="Xuất lịch làm việc ra Excel"
        note="Mỗi file là một tháng, gồm toàn bộ nhân viên đang hiện."
        error={error}
        onClose={onClose}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
              Huỷ
            </Button>
            <Button type="submit" loading={busy}>
              Xuất Excel
            </Button>
          </>
        }
      >
        <label htmlFor="schedule-export-month" className="mb-1.5 block text-sm font-semibold text-slate-800">
          Tháng cần xuất
        </label>
        <Combobox id="schedule-export-month" value={month} options={monthOptionsAround(defaultMonth)} disabled={busy} onChange={setMonth} />
      </ConfirmDialog>
    </form>
  );
}
