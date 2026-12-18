import { useState, type FormEvent } from 'react';
import { Prohibit } from '@phosphor-icons/react';
import type { VaccinationNotGivenReason } from '@nexamed/shared';
import { VACCINATION_NOT_GIVEN_REASON_LABELS } from './vaccination-labels';
import { describeSaveError } from '../../shared/api/save-error';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { useNotGivenVaccinationMutation } from './vaccination-queue.queries';

const REASONS = Object.keys(VACCINATION_NOT_GIVEN_REASON_LABELS) as VaccinationNotGivenReason[];

/**
 * "Không tiêm được" (docs/DECISIONS.md #341 lát 4b): lý do Sốt / Người nhà từ chối / Hoãn / Khác (Khác bắt buộc ghi chú). Mũi trong gói trở về gói (giữ ngày dự kiến, không hoàn
 * tiền); mũi tiêm lẻ đã thu chuyển sang chờ hoàn tiền. Lỗi giữ nguyên lựa chọn.
 */
export function NotGivenDialog({
  itemId,
  patientName,
  doseLabel,
  kind,
  onClose,
  onDone,
}: {
  itemId: string;
  patientName: string;
  doseLabel: string;
  kind: 'PACK' | 'SINGLE';
  onClose: () => void;
  onDone: () => void;
}) {
  const mutation = useNotGivenVaccinationMutation();
  const [reason, setReason] = useState<VaccinationNotGivenReason | ''>('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const valid = reason !== '' && (reason !== 'OTHER' || note.trim() !== '');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (reason === '' || !valid) return;
    setError(null);
    try {
      await mutation.mutateAsync({ itemId, body: { reason, note: note.trim() || undefined } });
      onDone();
    } catch (err) {
      setError(describeSaveError(err));
    }
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)}>
      <ConfirmDialog
        icon={Prohibit}
        tone="danger"
        size="md"
        title="Không tiêm được"
        rows={[
          { label: 'Bệnh nhân', value: patientName },
          { label: 'Mũi', value: doseLabel },
        ]}
        note={kind === 'PACK' ? 'Mũi trở về gói, giữ ngày dự kiến, không hoàn tiền.' : 'Mũi tiêm lẻ đã thu chuyển sang chờ hoàn tiền.'}
        error={error}
        onClose={onClose}
        actions={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            <Button type="submit" variant="danger" loading={mutation.isPending} disabled={!valid}>
              Ghi không tiêm được
            </Button>
          </>
        }
      >
        <div className="mb-1.5 text-sm font-semibold text-slate-800">
          Lý do <span className="text-rose-500">*</span>
        </div>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Lý do không tiêm">
          {REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              onClick={() => setReason(r)}
              className={`rounded-md px-3.5 py-1.5 text-sm font-semibold transition-colors ${
                reason === r ? 'bg-rose-600 text-white' : 'bg-white text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50'
              }`}
            >
              {VACCINATION_NOT_GIVEN_REASON_LABELS[r]}
            </button>
          ))}
        </div>
        <label htmlFor="vx-not-given-note" className="mb-1 mt-3 block text-sm font-semibold text-slate-800">
          Ghi chú {reason === 'OTHER' && <span className="text-rose-500">*</span>}
        </label>
        <textarea
          id="vx-not-given-note"
          rows={2}
          maxLength={500}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-[14px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
        />
      </ConfirmDialog>
    </form>
  );
}
