import { useState } from 'react';
import { ShieldCheck } from '@phosphor-icons/react';
import type { ContraceptiveUse, GynCareResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { Textarea } from '../../shared/ui/Textarea';
import { StepSection } from '../abortion-record/step-parts';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { formatDay } from '../care-episode/pregnancy-view';
import { Field, InputField } from '../obgyn-history/fields';
import { usePostpartumReason } from '../postpartum/PostpartumReason';
import { GynDialog, patientLine, type GynPatient } from './GynDialog';
import { InjectionDialog } from './InjectionDialog';
import { CONTRACEPTION_LIMITS, contraceptiveDurationText, contraceptiveExpiresOn } from './contraception-model';
import { contraceptiveBadge, contraceptiveLine, dueLabel, externalTypeOptions, startLabel } from './gyn-care-view';
import { useGynCareMutation } from './gyn-care.queries';

type Open = { type: 'external' } | { type: 'injection' } | { type: 'stop'; use: ContraceptiveUse } | { type: 'void'; use: ContraceptiveUse };

/** Hộp "Tránh thai": biện pháp đang dùng, các biện pháp đã dùng, ghi mũi tiêm hoặc biện pháp khác. */
export function ContraceptionDialog({ patient, care, encounterId, onReload, onClose }: { patient: GynPatient; care: GynCareResponse; encounterId: string | null; onReload: () => Promise<unknown>; onClose: () => void }) {
  const mutation = useGynCareMutation(patient.id);
  const [open, setOpen] = useState<Open | null>(null);
  const today = getVietnamTodayDateString();
  const { current, past } = care.contraception;
  const deviceInUse = current !== null && (current.group === 'IUD' || current.group === 'IMPLANT');
  const close = () => setOpen(null);

  const columns: DataTableColumn<ContraceptiveUse>[] = [
    { key: 'type', header: 'Biện pháp', cell: (u) => <span className="font-semibold">{u.typeName}</span> },
    { key: 'from', header: 'Từ', nowrap: true, cell: (u) => formatDay(u.startedOn) },
    { key: 'to', header: 'Đến', nowrap: true, cell: (u) => (u.endedOn ? formatDay(u.endedOn) : '') },
    { key: 'reason', header: 'Lý do ngừng', cell: (u) => u.endReason },
    { key: 'place', header: 'Nơi làm', cell: (u) => (u.external ? u.place : 'Tại phòng khám') },
    ...(care.canUpdate
      ? [
          {
            key: 'actions',
            header: <span className="sr-only">Thao tác</span>,
            align: 'right' as const,
            nowrap: true,
            cell: (u: ContraceptiveUse) =>
              u.orderItemId === null && (
                <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setOpen({ type: 'void', use: u })}>
                  Xoá ghi nhầm
                </Button>
              ),
          },
        ]
      : []),
  ];

  const facts: [string, string][] = current
    ? [
        ['Biện pháp', [current.typeName, current.lotNumber && `lô ${current.lotNumber}`].filter(Boolean).join(', ')],
        [startLabel(current), [formatDay(current.startedOn), current.external ? current.place : current.byName].filter(Boolean).join(', ')],
        ...(current.expiresOn ? ([[dueLabel(current), formatDay(current.expiresOn)]] as [string, string][]) : []),
        ...(current.reviewOn ? ([['Khám lại', formatDay(current.reviewOn)]] as [string, string][]) : []),
        ...(current.site ? ([['Vị trí', current.site]] as [string, string][]) : []),
        ...(current.note ? ([['Ghi chú', current.note]] as [string, string][]) : []),
      ]
    : [];
  const badge = current && contraceptiveBadge(current, today);

  return (
    <>
      <GynDialog
        icon={ShieldCheck}
        title="Tránh thai"
        subtitle={patientLine(patient)}
        width="lg"
        onClose={onClose}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            {care.canUpdate && (
              <Button type="button" variant="secondary" onClick={() => setOpen({ type: 'external' })}>
                Ghi biện pháp
              </Button>
            )}
            {care.canSupport && (
              <Button type="button" disabled={deviceInUse} onClick={() => setOpen({ type: 'injection' })}>
                Ghi mũi tiêm
              </Button>
            )}
          </>
        }
      >
        <StepSection title="Đang dùng">
          {current ? (
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
              <dl className="grid min-w-[280px] flex-1 gap-y-1.5 text-sm">
                {facts.map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[112px_minmax(0,1fr)] gap-x-2.5">
                    <dt className="text-slate-600">{label}</dt>
                    <dd className="font-semibold text-slate-900 [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ))}
              </dl>
              {badge && <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>}
            </div>
          ) : (
            <p className="text-[13px] text-slate-600">Chưa ghi biện pháp nào đang dùng.</p>
          )}
          {current && care.canUpdate && (
            <div className="flex flex-wrap gap-2.5">
              <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setOpen({ type: 'stop', use: current })}>
                Ngừng dùng
              </Button>
              {current.orderItemId === null && (
                <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setOpen({ type: 'void', use: current })}>
                  Xoá ghi nhầm
                </Button>
              )}
            </div>
          )}
          {deviceInUse && care.canSupport && <p className="text-[13px] text-slate-600">Đang dùng {current.group === 'IUD' ? 'vòng' : 'que cấy'}: ngừng biện pháp này rồi mới ghi mũi tiêm.</p>}
        </StepSection>
        <StepSection title="Đã dùng">{past.length > 0 ? <DataTable ariaLabel="Biện pháp đã dùng" columns={columns} rows={past} getRowKey={(u) => u.id} minWidth={640} /> : <p className="text-[13px] text-slate-600">Chưa ghi biện pháp nào.</p>}</StepSection>
      </GynDialog>
      {open?.type === 'injection' && <InjectionDialog patient={patient} care={care} encounterId={encounterId} onClose={close} />}
      {open?.type === 'external' && <ExternalUseDialog patient={patient} care={care} onClose={close} />}
      {open?.type === 'stop' && <StopUseDialog patient={patient} use={open.use} onReload={onReload} onClose={close} />}
      {open?.type === 'void' && (
        <ReasonConfirmDialog
          title="Xoá biện pháp ghi nhầm"
          rows={[{ label: 'Biện pháp', value: contraceptiveLine(open.use) }]}
          note="Biện pháp trước đó bị khép vì dòng này sẽ được mở lại."
          confirmLabel="Xoá"
          confirmVariant="danger"
          onConfirm={(reason) => mutation.mutateAsync({ type: 'void-use', id: open.use.id, body: { version: open.use.version, reason: reason.trim() } })}
          onDone={close}
          onClose={close}
        />
      )}
    </>
  );
}

function StopUseDialog({ patient, use, onReload, onClose }: { patient: GynPatient; use: ContraceptiveUse; onReload: () => Promise<unknown>; onClose: () => void }) {
  const mutation = useGynCareMutation(patient.id);
  const { saveError, run } = useSaveAttempt();
  const today = getVietnamTodayDateString();
  const [endedOn, setEndedOn] = useState(today);
  const [reason, setReason] = useState('');
  const [checked, setChecked] = useState(false);
  const dateError = endedOn === '' ? 'Nhập ngày ngừng.' : endedOn > today ? 'Không được sau hôm nay.' : endedOn < use.startedOn ? 'Không được trước ngày bắt đầu.' : undefined;
  const reasonError = reason.trim() === '' ? 'Nhập lý do ngừng.' : undefined;

  async function handleSubmit() {
    setChecked(true);
    if (dateError || reasonError) return;
    if (await run(() => mutation.mutateAsync({ type: 'stop-use', id: use.id, body: { version: use.version, endedOn, reason: reason.trim() } }))) onClose();
  }
  return (
    <GynDialog
      nested
      icon={ShieldCheck}
      title="Ngừng biện pháp"
      subtitle={contraceptiveLine(use)}
      pending={mutation.isPending}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void onReload().then(onClose) : undefined} />}
      <Field id="stop-on" label="Ngày ngừng" required error={checked ? dateError : undefined} className="sm:w-1/2">
        <DateInput id="stop-on" value={endedOn} onChange={setEndedOn} />
      </Field>
      <InputField id="stop-reason" label="Lý do ngừng" required value={reason} onChange={setReason} maxLength={CONTRACEPTION_LIMITS.text} error={checked ? reasonError : undefined} autoFocus />
    </GynDialog>
  );
}

/** Biện pháp không làm thủ thuật tại đây: thuốc uống, đặt nơi khác, đã dùng trước đây; có ngày ngừng thì vào phần Đã dùng. */
function ExternalUseDialog({ patient, care, onClose }: { patient: GynPatient; care: GynCareResponse; onClose: () => void }) {
  const mutation = useGynCareMutation(patient.id);
  const { saveError, run } = useSaveAttempt();
  const today = getVietnamTodayDateString();
  const [typeCode, setTypeCode] = useState('');
  const [startedOn, setStartedOn] = useState('');
  const [place, setPlace] = useState('');
  const [lotNumber, setLotNumber] = useState('');
  const [expiresEdit, setExpiresEdit] = useState<string | null>(null);
  const [endedOn, setEndedOn] = useState('');
  const [endReason, setEndReason] = useState('');
  const [note, setNote] = useState('');
  const [checked, setChecked] = useState(false);
  const type = care.types.find((t) => t.code === typeCode);
  // Thuốc uống, bao cao su... không có ngày đặt, nơi đặt, số lô.
  const placed = typeCode === '' || type !== undefined;
  const startName = placed ? 'Ngày đặt' : 'Ngày bắt đầu';
  const expiresOn = type ? (expiresEdit ?? (startedOn ? contraceptiveExpiresOn(type, startedOn) : '')) : '';
  // Đang có biện pháp thì dòng thêm vào phải là biện pháp cũ đã ngừng.
  const mustEnd = care.contraception.current !== null;
  const found = {
    type: typeCode === '' ? 'Chọn loại.' : undefined,
    startedOn: startedOn === '' ? `Nhập ${startName.toLowerCase()}.` : startedOn > today ? 'Không được sau hôm nay.' : undefined,
    expiresOn: type && expiresOn === '' ? 'Nhập hạn thay.' : type && expiresOn <= startedOn ? 'Phải sau ngày đặt.' : undefined,
    endedOn: endedOn === '' ? (mustEnd ? 'Đang ghi một biện pháp khác, nhập ngày ngừng.' : undefined) : endedOn > today ? 'Không được sau hôm nay.' : endedOn < startedOn ? `Không được trước ${startName.toLowerCase()}.` : undefined,
  };
  const errors: Partial<typeof found> = checked ? found : {};
  // Biện pháp cũ đã ngừng thì chỉ ghi lại, không cảnh báo.
  const postpartum = usePostpartumReason({ id: 'ext-postpartum', birth: endedOn === '' ? care.postpartum : null, typeCode, group: type?.group ?? null, on: startedOn, showError: checked });

  async function handleSubmit() {
    setChecked(true);
    if (Object.values(found).some(Boolean) || postpartum.missing) return;
    const body = { typeCode, startedOn, place: placed ? place.trim() : '', lotNumber: placed ? lotNumber.trim() : '', expiresOn: expiresOn || null, endedOn: endedOn || null, endReason: endedOn ? endReason.trim() : '', note: note.trim(), postpartumReason: postpartum.reason };
    if (await run(() => mutation.mutateAsync({ type: 'external-use', body }))) onClose();
  }
  return (
    <GynDialog
      nested
      icon={ShieldCheck}
      title="Ghi biện pháp tránh thai"
      subtitle={patientLine(patient)}
      pending={mutation.isPending}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} />}
      <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
        <Field id="ext-type" label="Loại" required error={errors.type}>
          <Combobox
            id="ext-type"
            value={typeCode}
            options={externalTypeOptions(care.types)}
            onChange={(v) => {
              setTypeCode(v);
              setExpiresEdit(null);
            }}
            placeholder="Chọn loại"
          />
        </Field>
        <Field id="ext-start" label={startName} required error={errors.startedOn}>
          <DateInput id="ext-start" value={startedOn} onChange={setStartedOn} />
        </Field>
        {placed && <InputField id="ext-place" label="Nơi đặt" value={place} onChange={setPlace} maxLength={CONTRACEPTION_LIMITS.place} />}
        {placed && <InputField id="ext-lot" label="Số lô" value={lotNumber} onChange={setLotNumber} maxLength={CONTRACEPTION_LIMITS.lot} />}
        {type && (
          <Field id="ext-expires" label="Hạn thay" required error={errors.expiresOn}>
            <DateInput id="ext-expires" value={expiresOn} onChange={setExpiresEdit} />
            {expiresEdit === null && <p className="mt-1 text-[13px] text-slate-600">Tính {contraceptiveDurationText(type.months)} từ ngày đặt.</p>}
          </Field>
        )}
        <Field id="ext-end" label="Đến ngày" required={mustEnd} error={errors.endedOn}>
          <DateInput id="ext-end" value={endedOn} onChange={setEndedOn} />
        </Field>
        {endedOn !== '' && <InputField id="ext-end-reason" label="Lý do ngừng" value={endReason} onChange={setEndReason} maxLength={CONTRACEPTION_LIMITS.text} />}
      </div>
      {postpartum.field}
      <Textarea id="ext-note" label="Ghi chú" rows={2} maxLength={CONTRACEPTION_LIMITS.text} value={note} onChange={(e) => setNote(e.target.value)} />
    </GynDialog>
  );
}
