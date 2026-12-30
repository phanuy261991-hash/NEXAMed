import { useState } from 'react';
import { Heartbeat } from '@phosphor-icons/react';
import type { AbortionObservation, AbortionObservationInput } from '@nexamed/shared';
import { formatClockTime, formatDateTimeVn } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { DateTimeInput } from '../../shared/ui/DateTimeInput';
import { Combobox } from '../../shared/ui/Combobox';
import { Field, InputField } from '../obgyn-history/fields';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import { ABORTION_LIMITS, ABORTION_OBSERVE_MINUTES, OBSERVED_BLEEDING_LABELS, OBSERVED_PAIN_LABELS, fromDateTimeDraft, nowDraft, pastTimeError, radioOptions } from './abortion-view';
import { StepSection } from './step-parts';
import { SubDialog } from './SubDialog';
import { saveSection, type StepContext } from './step-context';

const COLUMNS: DataTableColumn<AbortionObservation>[] = [
  { key: 'at', header: 'Giờ', nowrap: true, cell: (o) => <span className="font-semibold" title={formatDateTimeVn(o.observedAt)}>{formatClockTime(o.observedAt)}</span> },
  { key: 'pulse', header: 'Mạch', cell: (o) => o.pulse ?? '–' },
  { key: 'bp', header: 'Huyết áp', nowrap: true, cell: (o) => (o.bpSystolic === null ? '–' : `${o.bpSystolic}/${o.bpDiastolic ?? '–'}`) },
  { key: 'bleeding', header: 'Ra máu', cell: (o) => OBSERVED_BLEEDING_LABELS[o.bleeding] },
  { key: 'pain', header: 'Đau', cell: (o) => OBSERVED_PAIN_LABELS[o.pain] },
  { key: 'by', header: 'Người ghi', cell: (o) => o.byName },
];

/** Bảng theo dõi sau thủ thuật; bác sĩ và điều dưỡng cùng ghi. */
export function ObservationSection({ rows, onAdd }: { rows: readonly AbortionObservation[]; /** `null` = không thêm được lúc này. */ onAdd: (() => void) | null }) {
  return (
    <StepSection title={`Theo dõi sau thủ thuật, ít nhất ${ABORTION_OBSERVE_MINUTES} phút`}>
      {rows.length > 0 ? <DataTable ariaLabel="Theo dõi sau thủ thuật" columns={COLUMNS} rows={rows} getRowKey={(o) => o.observedAt + o.byName} /> : <p className="text-[13px] text-slate-600">Chưa ghi lần theo dõi nào.</p>}
      {onAdd && rows.length < ABORTION_LIMITS.observations && (
        <div>
          <Button type="button" variant="secondary" onClick={onAdd}>
            Thêm lần theo dõi
          </Button>
        </div>
      )}
    </StepSection>
  );
}

export const vitalError = (raw: string, min: number, max: number): string | undefined => {
  const n = parseWhole(raw);
  return n !== null && (Number.isNaN(n) || n < min || n > max) ? `Nhập số từ ${min} đến ${max}.` : undefined;
};

export function ObservationDialog({ ctx, endedAt, onClose }: { ctx: StepContext; endedAt: string; onClose: () => void }) {
  const [at, setAt] = useState(nowDraft);
  const [pulse, setPulse] = useState('');
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [bleeding, setBleeding] = useState('');
  const [pain, setPain] = useState('');
  const [checked, setChecked] = useState(false);
  const iso = fromDateTimeDraft(at);
  const found = {
    at: pastTimeError(at) ?? (iso !== null && Date.parse(iso) < Date.parse(endedAt) ? `Phải sau khi xong thủ thuật lúc ${formatClockTime(endedAt)}.` : undefined),
    pulse: vitalError(pulse, 20, 250),
    systolic: vitalError(systolic, 40, 300),
    diastolic: vitalError(diastolic, 20, 200),
    bleeding: bleeding === '' ? 'Chọn mức ra máu.' : undefined,
    pain: pain === '' ? 'Chọn mức đau.' : undefined,
  };
  const errors: Partial<typeof found> = checked ? found : {};

  async function handleSubmit() {
    setChecked(true);
    if (Object.values(found).some(Boolean) || iso === null) return;
    const data: AbortionObservationInput = {
      observedAt: iso,
      pulse: parseWhole(pulse),
      bpSystolic: parseWhole(systolic),
      bpDiastolic: parseWhole(diastolic),
      bleeding: bleeding as AbortionObservationInput['bleeding'],
      pain: pain as AbortionObservationInput['pain'],
    };
    if (await saveSection(ctx, { section: 'observation', data })) onClose();
  }

  return (
    <SubDialog icon={Heartbeat} title="Thêm lần theo dõi" pending={ctx.pending} onSubmit={() => void handleSubmit()} onClose={onClose}>
      {ctx.errorBanner}
      <Field id="ab-ob-at" label="Giờ" required error={errors.at} className="sm:w-1/2">
        <DateTimeInput id="ab-ob-at" label="Giờ theo dõi" value={at} onChange={setAt} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <InputField id="ab-ob-pulse" label="Mạch" suffix="l/ph" numeric value={pulse} onChange={setPulse} maxLength={3} error={errors.pulse} autoFocus />
        <InputField id="ab-ob-sys" label="Huyết áp tâm thu" numeric value={systolic} onChange={setSystolic} maxLength={3} error={errors.systolic} />
        <InputField id="ab-ob-dia" label="Huyết áp tâm trương" numeric value={diastolic} onChange={setDiastolic} maxLength={3} error={errors.diastolic} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="ab-ob-bleeding" label="Ra máu" required error={errors.bleeding}>
          <Combobox id="ab-ob-bleeding" value={bleeding} options={radioOptions(OBSERVED_BLEEDING_LABELS)} onChange={setBleeding} placeholder="Chọn" />
        </Field>
        <Field id="ab-ob-pain" label="Đau" required error={errors.pain}>
          <Combobox id="ab-ob-pain" value={pain} options={radioOptions(OBSERVED_PAIN_LABELS)} onChange={setPain} placeholder="Chọn" />
        </Field>
      </div>
    </SubDialog>
  );
}
