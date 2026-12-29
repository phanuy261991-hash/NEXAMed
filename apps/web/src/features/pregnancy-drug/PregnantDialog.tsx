import { useState } from 'react';
import { Baby } from '@phosphor-icons/react';
import type { SavePregnancyStatusRequest } from '@nexamed/shared';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { DatingResult, UnitInput } from '../care-episode/DatingFields';
import { RadioField } from '../care-episode/EpisodeDialog';
import { Field } from '../obgyn-history/fields';
import { DATING_MODES, pregnantFormState, type DatingMode, type PregnantFormValues } from './pregnancy-drug-view';

/** Nhập tuổi thai khi bác sĩ chọn "Đang mang thai" ở tab Kê đơn. */
export function PregnantDialog({ subtitle, onSave, onClose }: { subtitle: string; onSave: (body: SavePregnancyStatusRequest) => Promise<unknown>; onClose: () => void }) {
  const [values, setValues] = useState<PregnantFormValues>({ mode: 'LMP', lmp: '', weeks: '', days: '' });
  const [showError, setShowError] = useState(false);
  const [saving, setSaving] = useState(false);
  const { saveError, run } = useSaveAttempt();
  const state = pregnantFormState(values, getVietnamTodayDateString());
  const error = showError ? (state.error ?? undefined) : undefined;
  const patch = (next: Partial<PregnantFormValues>) => setValues((prev) => ({ ...prev, ...next }));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowError(true);
    const { body } = state;
    if (!body || saving) return;
    setSaving(true);
    const saved = await run(() => onSave(body));
    setSaving(false);
    if (saved) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Đang mang thai">
      <form noValidate className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Baby} title="Đang mang thai" subtitle={subtitle} onClose={onClose} />
        {saveError && <SaveErrorBanner message={saveError.message} />}
        <div className="flex flex-col gap-4">
          <RadioField
            name="pregnant-mode"
            label="Tính theo"
            options={DATING_MODES}
            value={values.mode}
            onChange={(mode) => {
              patch({ mode: mode as DatingMode });
              setShowError(false);
            }}
          />
          {values.mode === 'LMP' && (
            <Field id="pregnant-lmp" label="Ngày đầu kinh cuối" required error={error} className="sm:w-1/2">
              <DateInput id="pregnant-lmp" value={values.lmp} onChange={(lmp) => patch({ lmp })} />
            </Field>
          )}
          {values.mode === 'AGE' && (
            <Field id="pregnant-weeks" label="Tuổi thai hôm nay" required error={error} className="sm:w-2/3">
              <div className="grid grid-cols-2 gap-2">
                <UnitInput id="pregnant-weeks" unit="tuần" value={values.weeks} onChange={(weeks) => patch({ weeks })} />
                <UnitInput id="pregnant-days" unit="ngày" ariaLabel="Số ngày lẻ" value={values.days} onChange={(days) => patch({ days })} />
              </div>
            </Field>
          )}
          <DatingResult ageLabel="Tuổi thai hôm nay" days={state.days} dueDate={state.dueDate} />
          <p className="text-[13px] text-slate-600">Chưa rõ tuổi thai thì lấy mức nặng nhất trong ba giai đoạn.</p>
        </div>
        <div className="mt-5 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={saving}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
