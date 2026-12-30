import { useState } from 'react';
import type { AbortionFullView, AbortionSupportView } from '@nexamed/shared';
import { formatClockTime, formatDateTimeVn } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { DateTimeInput } from '../../shared/ui/DateTimeInput';
import { useAuthStore } from '../auth/auth.store';
import { RadioField } from '../care-episode/EpisodeDialog';
import { CheckField, Field, InputField, optionsOf } from '../obgyn-history/fields';
import {
  ABORTION_ANESTHESIA_LABELS,
  ABORTION_COMPLICATION_LABELS,
  ABORTION_LIMITS,
  ABORTION_OBSERVE_MINUTES,
  TISSUE_CHECK_LABELS,
  blockersText,
  doseText,
  ABORTION_DRUG_INFO,
  nowDraft,
  radioOptions,
  toProcedureDraft,
  toProcedureInput,
  validateProcedure,
} from './abortion-view';
import { ObservationDialog, ObservationSection } from './ObservationSection';
import { StepSection, ToneStrip } from './step-parts';
import { Lock, StepForm, saveSection, useStepDraft, type StepContext } from './step-context';

/** Các lần đã làm trước khi đổi cách xử trí. */
export function EarlierAttempts({ record }: { record: AbortionFullView }) {
  const { doses, procedure, pastProcedures } = record.content;
  const lines =
    record.method === 'VACUUM'
      ? [...doses.map((d) => `${ABORTION_DRUG_INFO[d.drug].label} ${doseText(d)}, ${formatDateTimeVn(d.takenAt)}`), ...pastProcedures.map((p) => `Hút chân không, ${formatDateTimeVn(p.procedure.startedAt)}, ${p.procedure.doctorName}`)]
      : [...pastProcedures.map((p) => p.procedure), ...(procedure ? [procedure] : [])].map((p) => `Hút chân không, ${formatDateTimeVn(p.startedAt)}, ${p.doctorName}`);
  if (lines.length === 0) return null;
  return (
    <StepSection title="Đã làm trước đó">
      <ul className="list-disc space-y-0.5 pl-5 text-sm text-slate-900">
        {lines.map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
    </StepSection>
  );
}

/** Bước 4, hút chân không. Lưu thủ thuật trước, theo dõi đủ 30 phút rồi mới cho về. */
export function ProcedureStep({ ctx, record }: { ctx: StepContext; record: AbortionFullView }) {
  const userId = useAuthStore((s) => s.user?.id);
  const { procedure, observations } = record.content;
  const doctors = ctx.data.staff.filter((s) => s.doctor);
  const [d, patch, clear] = useStepDraft(ctx, 'PERFORM', () => toProcedureDraft(procedure, record.followUpOn, ctx.today, doctors.find((s) => s.id === userId)?.id ?? ''));
  const [checked, setChecked] = useState(false);
  const [observing, setObserving] = useState(false);
  const errors = checked ? validateProcedure(d) : {};
  const doctorOptions = withLegacyValueOption(doctors.map((s) => ({ value: s.id, label: s.name })), d.doctorId).map((o) => (procedure && o.value === procedure.doctorId ? { ...o, label: procedure.doctorName } : o));
  const blocked = !ctx.readOnly && !ctx.amending && procedure === null && record.blockers.length > 0;
  const canDischarge = procedure !== null && observations.length > 0;

  async function handleSubmit() {
    setChecked(true);
    if (Object.keys(validateProcedure(d)).length > 0) return;
    const response = await saveSection(ctx, { section: 'procedure', data: toProcedureInput(d) });
    if (!response) return;
    clear();
    if (!ctx.amending && d.discharged) ctx.goTo('RESULT');
  }

  return (
    <>
      <StepForm
        ctx={ctx}
        onSubmit={() => void handleSubmit()}
        actions={
          <Button type="submit" loading={ctx.pending} disabled={blocked}>
            {d.discharged ? 'Lưu, sang kết quả' : 'Lưu'}
          </Button>
        }
      >
        {blocked && <ToneStrip tone="danger">{blockersText(record.blockers)}</ToneStrip>}
        <EarlierAttempts record={record} />
        <Lock ctx={ctx}>
          <StepSection title="Thủ thuật">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field id="ab-pr-start" label="Bắt đầu" required error={errors.startedAt}>
                <DateTimeInput id="ab-pr-start" label="Bắt đầu" value={d.startedAt} onChange={(startedAt) => patch({ startedAt })} />
              </Field>
              <Field id="ab-pr-end" label="Kết thúc" required error={errors.endedAt}>
                <DateTimeInput id="ab-pr-end" label="Kết thúc" value={d.endedAt} onChange={(endedAt) => patch({ endedAt })} />
              </Field>
              <Field id="ab-pr-doctor" label="Bác sĩ thực hiện" required error={errors.doctorId}>
                <Combobox id="ab-pr-doctor" value={d.doctorId} options={doctorOptions} onChange={(doctorId) => patch({ doctorId })} placeholder="Chọn bác sĩ" disabled={ctx.readOnly} />
              </Field>
              <Field id="ab-pr-anesthesia" label="Giảm đau">
                <Combobox id="ab-pr-anesthesia" value={d.anesthesia} options={optionsOf(ABORTION_ANESTHESIA_LABELS, 'Chưa ghi')} onChange={(anesthesia) => patch({ anesthesia })} disabled={ctx.readOnly} />
              </Field>
              <InputField id="ab-pr-cannula" label="Cỡ ống hút" value={d.cannulaSize} onChange={(cannulaSize) => patch({ cannulaSize })} maxLength={20} />
              <InputField id="ab-pr-blood" label="Mất máu ước tính" suffix="ml" numeric value={d.bloodLossMl} onChange={(bloodLossMl) => patch({ bloodLossMl })} maxLength={5} error={errors.bloodLossMl} />
            </div>
            <RadioField name="ab-tissue" label="Kiểm tra mô" options={radioOptions(TISSUE_CHECK_LABELS)} value={d.tissueCheck} onChange={(tissueCheck) => patch({ tissueCheck })} />
            <RadioField name="ab-complication" label="Tai biến" options={radioOptions(ABORTION_COMPLICATION_LABELS)} value={d.complication} onChange={(v) => patch({ complication: v as typeof d.complication })} />
            {d.complication !== 'NONE' && (
              <InputField
                id="ab-complication-note"
                label="Ghi rõ tai biến, xử trí"
                required={d.complication === 'OTHER'}
                value={d.complicationNote}
                onChange={(complicationNote) => patch({ complicationNote })}
                maxLength={ABORTION_LIMITS.text}
                error={errors.complicationNote}
              />
            )}
          </StepSection>
        </Lock>
        <ObservationSection
          rows={observations}
          onAdd={
            procedure && record.status === 'OPEN' && ctx.data.canSupport
              ? () => {
                  ctx.clearError();
                  setObserving(true);
                }
              : null
          }
        />
        <Lock ctx={ctx}>
          <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
            <span className="mt-6 flex h-[42px] items-center">
              <CheckField id="ab-discharged" label="Cho về, tình trạng ổn định" checked={d.discharged} disabled={!canDischarge && !d.discharged} onChange={(on) => patch({ discharged: on, dischargedAt: on && d.dischargedAt.date === '' ? nowDraft() : d.dischargedAt })} />
            </span>
            <Field id="ab-discharged-at" label="Cho về lúc" required error={errors.dischargedAt} className="w-[250px]">
              <DateTimeInput id="ab-discharged-at" label="Cho về lúc" value={d.dischargedAt} onChange={(dischargedAt) => patch({ dischargedAt })} disabled={!d.discharged || ctx.readOnly} />
            </Field>
            <Field id="ab-pr-follow" label="Hẹn khám lại" className="w-[180px]">
              <DateInput id="ab-pr-follow" value={d.followUpOn} onChange={(followUpOn) => patch({ followUpOn })} disabled={ctx.readOnly || ctx.amending} />
            </Field>
          </div>
          {!canDischarge && !ctx.readOnly && <p className="-mt-2 text-[13px] text-slate-600">{procedure ? 'Ghi ít nhất một lần theo dõi trước khi cho về.' : 'Lưu thủ thuật rồi ghi theo dõi, sau đó mới cho về.'}</p>}
        </Lock>
      </StepForm>
      {observing && procedure && <ObservationDialog ctx={ctx} endedAt={procedure.endedAt} onClose={() => setObserving(false)} />}
    </>
  );
}

/** Bước 4 của điều dưỡng: chỉ có phần theo dõi. */
export function SupportObservationStep({ ctx, record }: { ctx: StepContext; record: AbortionSupportView }) {
  const [observing, setObserving] = useState(false);
  const { procedureEndedAt } = record;
  return (
    <>
      <StepForm ctx={ctx} onSubmit={() => undefined}>
        {procedureEndedAt === null ? (
          <p className="text-sm text-slate-600">Bác sĩ chưa ghi phần thực hiện nên chưa có gì để theo dõi.</p>
        ) : (
          <>
            <ToneStrip tone="neutral">Xong thủ thuật lúc {formatClockTime(procedureEndedAt)}, theo dõi ít nhất {ABORTION_OBSERVE_MINUTES} phút.</ToneStrip>
            <ObservationSection
              rows={record.observations}
              onAdd={
                ctx.data.canSupport
                  ? () => {
                      ctx.clearError();
                      setObserving(true);
                    }
                  : null
              }
            />
          </>
        )}
      </StepForm>
      {observing && procedureEndedAt !== null && <ObservationDialog ctx={ctx} endedAt={procedureEndedAt} onClose={() => setObserving(false)} />}
    </>
  );
}
