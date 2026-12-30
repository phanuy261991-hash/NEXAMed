import { useState } from 'react';
import { Heartbeat } from '@phosphor-icons/react';
import type { ProcedureObservation, ProcedureObservationInput } from '@nexamed/shared';
import { formatClockTime, formatDateTimeVn } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { DateTimeInput } from '../../shared/ui/DateTimeInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { OBSERVED_BLEEDING_LABELS, fromDateTimeDraft, nowDraft, pastTimeError, radioOptions } from '../abortion-record/abortion-view';
import { vitalError } from '../abortion-record/ObservationSection';
import { StepSection } from '../abortion-record/step-parts';
import { SubDialog } from '../abortion-record/SubDialog';
import { Field, InputField } from '../obgyn-history/fields';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import { useProcedureMutation } from './gyn-care.queries';
import { PROCEDURE_LIMITS } from './procedure-model';

const COLUMNS: DataTableColumn<ProcedureObservation>[] = [
  { key: 'at', header: 'Giờ', nowrap: true, cell: (o) => <span className="font-semibold" title={formatDateTimeVn(o.observedAt)}>{formatClockTime(o.observedAt)}</span> },
  { key: 'pulse', header: 'Mạch', cell: (o) => o.pulse ?? '–' },
  { key: 'bp', header: 'Huyết áp', nowrap: true, cell: (o) => (o.bpSystolic === null ? '–' : `${o.bpSystolic}/${o.bpDiastolic ?? '–'}`) },
  { key: 'bleeding', header: 'Ra máu', cell: (o) => OBSERVED_BLEEDING_LABELS[o.bleeding] },
  { key: 'by', header: 'Người ghi', cell: (o) => o.byName },
];

/** Theo dõi sau thủ thuật: mỗi lần lưu ngay, bác sĩ và điều dưỡng cùng ghi. Hộp thêm do phiếu mở ở ngoài biểu mẫu của nó (biểu mẫu lồng nhau thì bấm Lưu không chạy). */
export function ProcedureObservations({ rows, canAdd, started, onAdd }: { rows: readonly ProcedureObservation[]; canAdd: boolean; /** Phiếu đã lưu có giờ bắt đầu. */ started: boolean; onAdd: () => void }) {
  return (
    <StepSection title="Theo dõi sau thủ thuật">
      {rows.length > 0 ? <DataTable ariaLabel="Theo dõi sau thủ thuật" columns={COLUMNS} rows={rows} getRowKey={(o) => o.id} /> : <p className="text-[13px] text-slate-600">Chưa ghi lần theo dõi nào.</p>}
      {canAdd && !started && <p className="text-[13px] text-slate-600">Lưu phiếu có giờ bắt đầu trước, rồi ghi theo dõi.</p>}
      {canAdd && started && rows.length < PROCEDURE_LIMITS.observations && (
        <div>
          <Button type="button" variant="secondary" onClick={onAdd}>
            Thêm lần theo dõi
          </Button>
        </div>
      )}
    </StepSection>
  );
}

export function ProcedureObservationDialog({ itemId, onClose }: { itemId: string; onClose: () => void }) {
  const mutation = useProcedureMutation(itemId);
  const { saveError, run } = useSaveAttempt();
  const [at, setAt] = useState(nowDraft);
  const [pulse, setPulse] = useState('');
  const [systolic, setSystolic] = useState('');
  const [diastolic, setDiastolic] = useState('');
  const [bleeding, setBleeding] = useState('');
  const [checked, setChecked] = useState(false);
  const found = {
    at: pastTimeError(at),
    pulse: vitalError(pulse, 20, 250),
    systolic: vitalError(systolic, 40, 300),
    diastolic: vitalError(diastolic, 20, 200),
    bleeding: bleeding === '' ? 'Chọn mức ra máu.' : undefined,
  };
  const errors: Partial<typeof found> = checked ? found : {};

  async function handleSubmit() {
    setChecked(true);
    const observedAt = fromDateTimeDraft(at);
    if (Object.values(found).some(Boolean) || observedAt === null) return;
    const body: ProcedureObservationInput = { observedAt, pulse: parseWhole(pulse), bpSystolic: parseWhole(systolic), bpDiastolic: parseWhole(diastolic), bleeding: bleeding as ProcedureObservationInput['bleeding'] };
    if (await run(() => mutation.mutateAsync({ type: 'observe', body }))) onClose();
  }

  return (
    <SubDialog icon={Heartbeat} title="Thêm lần theo dõi" pending={mutation.isPending} onSubmit={() => void handleSubmit()} onClose={onClose}>
      {saveError && <SaveErrorBanner message={saveError.message} />}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="pr-ob-at" label="Giờ" required error={errors.at}>
          <DateTimeInput id="pr-ob-at" label="Giờ theo dõi" value={at} onChange={setAt} />
        </Field>
        <InputField id="pr-ob-pulse" label="Mạch" suffix="l/ph" numeric value={pulse} onChange={setPulse} maxLength={3} error={errors.pulse} autoFocus />
        <InputField id="pr-ob-sys" label="Huyết áp tâm thu" numeric value={systolic} onChange={setSystolic} maxLength={3} error={errors.systolic} />
        <InputField id="pr-ob-dia" label="Huyết áp tâm trương" numeric value={diastolic} onChange={setDiastolic} maxLength={3} error={errors.diastolic} />
        <Field id="pr-ob-bleeding" label="Ra máu" required error={errors.bleeding}>
          <Combobox id="pr-ob-bleeding" value={bleeding} options={radioOptions(OBSERVED_BLEEDING_LABELS)} onChange={setBleeding} placeholder="Chọn" />
        </Field>
      </div>
    </SubDialog>
  );
}
