import { useState } from 'react';
import { Phone } from '@phosphor-icons/react';
import type { PregnancyContactResult } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { isoToVietnamDateString } from '../appointment/schedule-grid.utils';
import { RadioField } from '../care-episode/EpisodeDialog';
import { formatDay } from '../care-episode/pregnancy-view';
import { formatPhone } from '../follow-up/follow-up-model';
import { Field } from '../obgyn-history/fields';
import { CONTACT_NOTE_MAX, CONTACT_RESULT_LABELS } from './follow-up-view';

interface ContactRow<R extends string> {
  id: string;
  result: R;
  callBackOn?: string | null;
  contactedAt: string;
  byName: string | null;
  note: string | null;
}

/** Hộp "Ghi cuộc gọi", dùng chung cho mọi danh sách theo dõi sản phụ khoa; nơi gọi đưa lịch sử gọi, lệnh lưu và (nếu khác) các kết quả của mình. */
export function ContactDialog<R extends string = PregnancyContactResult>({
  item,
  today,
  history,
  mutation,
  labels = CONTACT_RESULT_LABELS as Record<string, string> as Record<R, string>,
  onClose,
}: {
  item: { patientName: string; patientCode: string; phone: string };
  today: string;
  history: { data?: { items: ContactRow<R>[] }; isError: boolean };
  mutation: { isPending: boolean; mutateAsync: (body: { result: R; callBackOn: string | null; note: string | null }) => Promise<unknown> };
  labels?: Record<R, string>;
  onClose: () => void;
}) {
  const { saveError, run } = useSaveAttempt();
  const [result, setResult] = useState<R | ''>('');
  const [callBackOn, setCallBackOn] = useState('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const dateError = result !== 'CALL_BACK' ? undefined : callBackOn === '' ? 'Nhập ngày gọi lại.' : callBackOn < today ? 'Không được trước hôm nay.' : undefined;

  const options = (Object.entries(labels) as [R, string][]).map(([value, label]) => ({ value, label }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (result === '' || dateError || mutation.isPending) return;
    if (await run(() => mutation.mutateAsync({ result, callBackOn: result === 'CALL_BACK' ? callBackOn : null, note: note.trim() || null }))) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Ghi cuộc gọi">
      <form noValidate className="flex max-h-[92vh] w-full max-w-[660px] flex-col overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Phone} title="Ghi cuộc gọi" subtitle={`${item.patientName} · ${item.patientCode} · ${formatPhone(item.phone)}`} onClose={onClose} />
        {saveError && <SaveErrorBanner message={saveError.message} />}
        <div className="flex flex-col gap-4">
          <RadioField name="contact-result" label="Kết quả" required options={options} value={result} onChange={(v) => setResult(v as R)} error={showErrors && result === '' ? 'Chọn kết quả cuộc gọi.' : undefined} />
          {result === 'CALL_BACK' && (
            <div className="sm:w-1/2">
              <Field id="contact-back" label="Gọi lại ngày" required error={showErrors || callBackOn !== '' ? dateError : undefined}>
                <DateInput id="contact-back" value={callBackOn} onChange={setCallBackOn} />
              </Field>
            </div>
          )}
          <Textarea id="contact-note" label="Ghi chú" rows={2} maxLength={CONTACT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          {history.isError && <p className="text-[13px] text-slate-600">Không tải được các cuộc gọi trước.</p>}
          {history.data && history.data.items.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold text-slate-800">Các cuộc gọi trước</h3>
              <ul className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {history.data.items.map((c) => (
                  <li key={c.id} className="px-3 py-2 text-[13px] text-slate-700 [overflow-wrap:anywhere]">
                    <span className="font-semibold text-slate-900">
                      {labels[c.result]}
                      {c.callBackOn && ` ${formatDay(c.callBackOn)}`}
                    </span>
                    {' · '}
                    {[formatDay(isoToVietnamDateString(c.contactedAt)), c.byName, c.note].filter(Boolean).join(' · ')}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
