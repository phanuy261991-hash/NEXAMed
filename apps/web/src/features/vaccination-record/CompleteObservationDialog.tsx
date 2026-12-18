import { useState, type FormEvent } from 'react';
import { CheckCircle } from '@phosphor-icons/react';
import type { VaccinationConfirmation, VaccinationReaction, VaccinationWatchRow } from '@nexamed/shared';
import { formatClockTime } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { VaccinationKindBadge } from '../vaccination-order/VaccinationKindBadge';
import { ReactionChips } from './ReactionChips';
import { useCompleteVaccinationObservationMutation } from './vaccination-record.queries';
import { observedMinutes } from './vaccination-record-format';

const INPUT =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800';

/**
 * "Hoàn thành theo dõi" (docs/DECISIONS.md #341 lát 4c, mockup D): tình trạng sau tiêm (khác Bình thường bắt buộc mô tả); chưa đủ số phút thì bắt buộc lý do về trước giờ
 * (chủ dự án chốt 18/12/2026). "In phiếu xác nhận" = hoàn thành rồi in ngay. Lỗi giữ nguyên dữ liệu đang nhập.
 */
export function CompleteObservationDialog({
  row,
  nowMs,
  roomId,
  onClose,
  onDone,
}: {
  row: VaccinationWatchRow;
  nowMs: number;
  roomId: string | undefined;
  onClose: () => void;
  onDone: (confirmation: VaccinationConfirmation, print: boolean) => void;
}) {
  const mutation = useCompleteVaccinationObservationMutation(roomId);
  const { saveError, run } = useSaveAttempt();
  const [reaction, setReaction] = useState<VaccinationReaction | ''>('');
  const [note, setNote] = useState('');
  const [earlyReason, setEarlyReason] = useState('');
  const [showIssues, setShowIssues] = useState(false);
  const [printAfter, setPrintAfter] = useState(false);
  const watched = observedMinutes(row.administeredAt, nowMs);
  const early = watched < row.observationMinutes;
  const issues = {
    reaction: reaction === '' ? 'Chọn tình trạng sau tiêm.' : null,
    note: reaction !== '' && reaction !== 'NORMAL' && !note.trim() ? 'Mô tả phản ứng sau tiêm.' : null,
    early: early && !earlyReason.trim() ? `Chưa đủ ${row.observationMinutes} phút — ghi lý do về trước giờ.` : null,
  };
  const shown = showIssues ? issues : { reaction: null, note: null, early: null };

  async function submit(print: boolean) {
    setShowIssues(true);
    setPrintAfter(print);
    if (reaction === '' || Object.values(issues).some(Boolean)) return;
    const box: { confirmation?: VaccinationConfirmation } = {};
    const ok = await run(async () => {
      const data = await mutation.mutateAsync({
        recordId: row.recordId,
        body: { reaction, reactionNote: note.trim() || undefined, earlyLeaveReason: early ? earlyReason.trim() : undefined },
      });
      box.confirmation = data.confirmation;
    });
    if (ok && box.confirmation) onDone(box.confirmation, print);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void submit(false);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4 pt-16" role="dialog" aria-modal="true" aria-label="Hoàn thành theo dõi">
      <form onSubmit={handleSubmit} noValidate className="w-full max-w-[620px] rounded-xl bg-white p-6 shadow-xl">
        <ModalHeader icon={CheckCircle} title={`Hoàn thành theo dõi · ${row.patient.fullName}`} onClose={onClose} />
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-slate-100 px-3 py-2.5 text-sm text-slate-700">
            <VaccinationKindBadge kind={row.kind} />
            <span>
              {row.vaccineName} ({row.doseNo}/{row.doseCount}) · tiêm {formatClockTime(row.administeredAt)} · đã theo dõi {watched} phút
            </span>
          </div>
          <div>
            <div className={LABEL}>
              Tình trạng sau tiêm <span className="text-rose-500">*</span>
            </div>
            <ReactionChips value={reaction} onChange={setReaction} />
            {shown.reaction && <p className="mt-1 text-[13px] text-rose-600">{shown.reaction}</p>}
          </div>
          <div>
            <label htmlFor="vx-reaction-note" className={LABEL}>
              Mô tả chi tiết <span className="font-normal text-slate-500">(bắt buộc nếu có phản ứng)</span>
            </label>
            <textarea
              id="vx-reaction-note"
              rows={2}
              maxLength={1000}
              value={note}
              placeholder="Ví dụ: sưng đỏ 2 cm tại chỗ tiêm, không sốt, đã chườm lạnh"
              onChange={(e) => setNote(e.target.value)}
              className={INPUT}
            />
            {shown.note && <p className="mt-1 text-[13px] text-rose-600">{shown.note}</p>}
          </div>
          {early && (
            <div>
              <label htmlFor="vx-early-reason" className={LABEL}>
                Lý do về trước giờ <span className="text-rose-500">*</span>
              </label>
              <input id="vx-early-reason" className={INPUT} maxLength={500} value={earlyReason} onChange={(e) => setEarlyReason(e.target.value)} />
              {shown.early && <p className="mt-1 text-[13px] text-rose-600">{shown.early}</p>}
            </div>
          )}
          <p className="text-[12.5px] text-slate-500">Phản ứng cấp cứu xử lý ngoài ứng dụng; ghi xong chỉ sửa bằng đính chính có lý do.</p>
          <RecordFormNotice saveError={saveError} />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="button" variant="secondary" loading={mutation.isPending && printAfter} disabled={mutation.isPending} onClick={() => void submit(true)}>
            In phiếu xác nhận
          </Button>
          <Button type="submit" loading={mutation.isPending && !printAfter} disabled={mutation.isPending}>
            Hoàn thành tiêm
          </Button>
        </div>
      </form>
    </div>
  );
}
