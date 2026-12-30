import { useState } from 'react';
import { Pill } from '@phosphor-icons/react';
import type { AbortionDose, AbortionDrug, AbortionFullView, PrescriptionItem } from '@nexamed/shared';
import { formatDateTimeVn } from '../../shared/format/time';
import { useClinicPrintHeaderQuery } from '../../shared/print/clinic-print-header.queries';
import { PrintButton } from '../../shared/print/PrintButton';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { DateTimeInput } from '../../shared/ui/DateTimeInput';
import { Textarea } from '../../shared/ui/Textarea';
import { RadioField } from '../care-episode/EpisodeDialog';
import { unitLabel, useUnitNameByCode } from '../drug/useUnitNameByCode';
import { formatPatientDosePreview } from '../encounter/prescription-dose-preview';
import { formatDrugUsage } from '../encounter/prescription-usage';
import { Field, InputField } from '../obgyn-history/fields';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import type { HomeGuidePrintData } from './abortion-print';
import {
  ABORTION_DRUG_INFO,
  ABORTION_FOLLOW_UP_DAYS,
  ABORTION_HOME_MAX_DAYS,
  ABORTION_LIMITS,
  ABORTION_ROUTE_LABELS,
  DOSE_PLACE_LABELS,
  addDays,
  blockersText,
  doseGap,
  doseText,
  doseWindowText,
  fromDateTimeDraft,
  isAbortionDrugName,
  nowDraft,
  pastTimeError,
  plannedDose,
  radioOptions,
  toDateTimeDraft,
  toMedicationInput,
} from './abortion-view';
import { EarlierAttempts } from './ProcedureStep';
import { StepSection, ToneStrip } from './step-parts';
import { SubDialog } from './SubDialog';
import { Lock, StepForm, saveSection, useStepDraft, type StepContext } from './step-context';

type DoseEdit = { index: number | null; drug: AbortionDrug; route: AbortionDose['route']; place: AbortionDose['place']; fixedDrug: boolean };
type Row = { key: string; no: number; drug: AbortionDrug; dose: string; route: AbortionDose['route']; when: string; place: AbortionDose['place']; note: string; edit: DoseEdit; planned: boolean };

/** Bước 4, dùng thuốc. Thuốc vẫn kê ở đơn; ở đây chỉ ghi từng lần đã dùng. */
export function MedicationStep({
  ctx,
  record,
  prescriptionItems,
  onOpenPrescription,
  onPrintGuide,
}: {
  ctx: StepContext;
  record: AbortionFullView;
  prescriptionItems: readonly PrescriptionItem[];
  onOpenPrescription: () => void;
  onPrintGuide: ((data: Pick<HomeGuidePrintData, 'dose' | 'followUpOn' | 'emergencyPhone'>) => void) | null;
}) {
  const clinicPhone = useClinicPrintHeaderQuery().data?.phone ?? '';
  const { doses } = record.content;
  const [d, patch, clear] = useStepDraft(ctx, 'PERFORM', () => ({ followUpOn: record.followUpOn ?? addDays(ctx.today, ABORTION_FOLLOW_UP_DAYS), emergencyPhone: record.content.emergencyPhone || clinicPhone }));
  const [checked, setChecked] = useState(false);
  const [editing, setEditing] = useState<DoseEdit | null>(null);
  const unitNameByCode = useUnitNameByCode();
  const homeCare = record.gestationalDays <= ABORTION_HOME_MAX_DAYS;
  // Đã hút rồi mới dùng thêm thuốc thì không theo trình tự hai thuốc, để bác sĩ tự chọn.
  const afterProcedure = record.content.procedure !== null || record.content.pastProcedures.length > 0;
  const planned = record.status === 'OPEN' && !afterProcedure ? plannedDose(doses, homeCare) : null;
  const blocked = !ctx.readOnly && doses.length === 0 && record.blockers.length > 0;
  const followUpError = checked && d.followUpOn === '' ? 'Nhập ngày hẹn khám lại.' : undefined;
  const drugs = prescriptionItems.filter(isAbortionDrugName);

  async function save(nextDoses: AbortionDose[]): Promise<boolean> {
    const response = await saveSection(ctx, { section: 'medication', data: toMedicationInput(nextDoses, d.followUpOn, d.emergencyPhone) });
    if (response) clear();
    return response !== null;
  }

  const open = (edit: DoseEdit) => {
    ctx.clearError();
    setEditing(edit);
  };
  const rows: Row[] = [
    ...doses.map((x, index): Row => ({ key: `${x.takenAt}-${index}`, no: index + 1, drug: x.drug, dose: doseText(x), route: x.route, when: formatDateTimeVn(x.takenAt), place: x.place, note: x.note, edit: { index, drug: x.drug, route: x.route, place: x.place, fixedDrug: false }, planned: false })),
    ...(planned
      ? [{ key: 'planned', no: doses.length + 1, drug: planned.drug, dose: `${ABORTION_DRUG_INFO[planned.drug].dose} ${ABORTION_DRUG_INFO[planned.drug].unit}`, route: planned.route, when: planned.from && planned.to ? doseWindowText(planned.from, planned.to) : 'Chưa dùng', place: planned.place, note: '', edit: { index: null, drug: planned.drug, route: planned.route, place: planned.place, fixedDrug: true }, planned: true }]
      : []),
  ];
  const columns: DataTableColumn<Row>[] = [
    { key: 'no', header: 'Lần', cell: (r) => r.no },
    {
      key: 'drug',
      header: 'Thuốc',
      cell: (r) => (
        <>
          <span className="font-semibold">{ABORTION_DRUG_INFO[r.drug].label}</span>
          {r.note && <span className="block text-[13px] text-slate-600 [overflow-wrap:anywhere]">{r.note}</span>}
        </>
      ),
    },
    { key: 'dose', header: 'Liều', nowrap: true, cell: (r) => r.dose },
    { key: 'route', header: 'Đường dùng', nowrap: true, cell: (r) => ABORTION_ROUTE_LABELS[r.route] },
    { key: 'when', header: 'Lúc dùng', cell: (r) => r.when },
    { key: 'place', header: 'Nơi dùng', nowrap: true, cell: (r) => DOSE_PLACE_LABELS[r.place] },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (r) =>
        ctx.readOnly ? null : (
          <Button type="button" variant={r.planned ? 'info' : 'secondary'} className="px-2.5 py-1 text-xs" disabled={blocked} onClick={() => open(r.edit)}>
            {r.planned ? 'Ghi đã dùng' : 'Sửa'}
          </Button>
        ),
    },
  ];
  const last = doses.at(-1);
  const guideDose = planned?.drug === 'MISOPROSTOL' && planned.place === 'HOME' && planned.from && planned.to ? { from: planned.from, to: planned.to, route: planned.route } : null;

  return (
    <>
      <StepForm
        ctx={ctx}
        onSubmit={() => {
          setChecked(true);
          if (d.followUpOn !== '') void save(doses);
        }}
        actions={
          <Button type="submit" loading={ctx.pending} disabled={blocked}>
            Lưu
          </Button>
        }
        extra={
          onPrintGuide && (
            <PrintButton
              documentType="ABORTION_HOME_GUIDE"
              onPrint={() => {
                const time = (iso: string) => formatDateTimeVn(iso).replace(/^(\S+) (\S+)$/, '$2 ngày $1');
                const info = ABORTION_DRUG_INFO.MISOPROSTOL;
                onPrintGuide({
                  dose: guideDose && { name: `${info.label} ${info.dose} ${info.unit}`, usage: `${ABORTION_ROUTE_LABELS[guideDose.route].toLocaleLowerCase('vi-VN')}, từ ${time(guideDose.from)} đến ${time(guideDose.to)}.` },
                  followUpOn: d.followUpOn || null,
                  emergencyPhone: d.emergencyPhone.trim(),
                });
              }}
            >
              In hướng dẫn về nhà
            </PrintButton>
          )
        }
      >
        {blocked && <ToneStrip tone="danger">{blockersText(record.blockers)}</ToneStrip>}
        <EarlierAttempts record={record} />
        <StepSection title="Thuốc đã kê trong đơn hôm nay">
          {drugs.length > 0 ? (
            <DataTable
              ariaLabel="Thuốc đã kê trong đơn hôm nay"
              rows={drugs}
              getRowKey={(i) => i.id}
              columns={[
                { key: 'name', header: 'Thuốc', cell: (i) => <span className="font-semibold">{i.printName}</span> },
                { key: 'usage', header: 'Cách dùng', cell: (i) => [formatPatientDosePreview({ ...i, unitName: i.unitCode ? unitLabel(unitNameByCode, i.unitCode) : null }), formatDrugUsage(i)].filter(Boolean).join('. ') },
                { key: 'quantity', header: 'Số lượng', nowrap: true, cell: (i) => `${i.quantity} ${i.unitCode ? unitLabel(unitNameByCode, i.unitCode) : ''}`.trim() },
              ]}
            />
          ) : (
            <p className="text-[13px] text-slate-600">Đơn của lượt này chưa có mifepristone, misoprostol.</p>
          )}
          <div>
            <Button type="button" variant="secondary" onClick={onOpenPrescription}>
              Mở đơn thuốc
            </Button>
          </div>
        </StepSection>
        <StepSection title="Lần dùng thuốc">
          {rows.length > 0 && <DataTable ariaLabel="Lần dùng thuốc" columns={columns} rows={rows} getRowKey={(r) => r.key} />}
          {!ctx.readOnly && (doses.length > 0 || afterProcedure) && doses.length < ABORTION_LIMITS.doses && (
            <div>
              <Button type="button" variant="secondary" onClick={() => open({ index: null, drug: last?.drug ?? 'MISOPROSTOL', route: last?.route ?? 'SUBLINGUAL', place: last?.place ?? 'CLINIC', fixedDrug: false })}>
                Thêm lần dùng
              </Button>
            </div>
          )}
        </StepSection>
        <Lock ctx={ctx}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ab-follow-up" label="Hẹn khám lại" required error={followUpError}>
              <DateInput id="ab-follow-up" value={d.followUpOn} onChange={(followUpOn) => patch({ followUpOn })} disabled={ctx.readOnly || ctx.amending} />
            </Field>
            <InputField id="ab-emergency" label="Số điện thoại gọi khi khẩn cấp" value={d.emergencyPhone} onChange={(emergencyPhone) => patch({ emergencyPhone })} maxLength={30} />
          </div>
        </Lock>
      </StepForm>
      {editing && (
        <DoseDialog
          ctx={ctx}
          edit={editing}
          doses={doses}
          onClose={() => setEditing(null)}
          onSave={async (next) => {
            if (await save(next)) setEditing(null);
          }}
        />
      )}
    </>
  );
}

function DoseDialog({ ctx, edit, doses, onSave, onClose }: { ctx: StepContext; edit: DoseEdit; doses: readonly AbortionDose[]; onSave: (doses: AbortionDose[]) => Promise<void>; onClose: () => void }) {
  const old = edit.index === null ? null : doses[edit.index]!;
  const others = doses.filter((_, i) => i !== edit.index);
  const [drug, setDrug] = useState(edit.drug);
  const [dose, setDose] = useState(String(old?.dose ?? ABORTION_DRUG_INFO[edit.drug].dose));
  const [route, setRoute] = useState(edit.route);
  const [place, setPlace] = useState(edit.place);
  const [at, setAt] = useState(() => (old ? toDateTimeDraft(old.takenAt) : nowDraft()));
  const [note, setNote] = useState(old?.note ?? '');
  const [checked, setChecked] = useState(false);
  const amount = parseWhole(dose);
  const doseError = amount === null || Number.isNaN(amount) || amount < 1 || amount > 5000 ? 'Nhập liều từ 1 đến 5000.' : undefined;
  const timeError = pastTimeError(at);
  const gap = doseGap({ drug, takenAt: fromDateTimeDraft(at) }, others);
  const info = ABORTION_DRUG_INFO[drug];

  function handleSubmit() {
    setChecked(true);
    if (doseError || timeError) return;
    void onSave([...others, { drug, dose: amount!, route, place, takenAt: fromDateTimeDraft(at)!, note: note.trim() }]);
  }

  return (
    <SubDialog
      icon={Pill}
      title="Ghi lần dùng thuốc"
      subtitle={`${info.label} · Lần ${(edit.index ?? doses.length) + 1}`}
      pending={ctx.pending}
      onSubmit={handleSubmit}
      onClose={onClose}
      extra={
        old &&
        !(ctx.amending && doses.length === 1) && (
          <Button type="button" variant="dangerGhost" disabled={ctx.pending} onClick={() => void onSave(others)}>
            Bỏ lần này
          </Button>
        )
      }
    >
      {ctx.errorBanner}
      {ctx.reasonMissing && <ToneStrip tone="danger">Nhập lý do đính chính ở phía trên trước khi lưu.</ToneStrip>}
      {!edit.fixedDrug && (
        <RadioField
          name="ab-dose-drug"
          label="Thuốc"
          options={(Object.keys(ABORTION_DRUG_INFO) as AbortionDrug[]).map((value) => ({ value, label: ABORTION_DRUG_INFO[value].label }))}
          value={drug}
          onChange={(v) => {
            setDrug(v as AbortionDrug);
            setDose(String(ABORTION_DRUG_INFO[v as AbortionDrug].dose));
            setRoute(v === 'MIFEPRISTONE' ? 'ORAL' : 'SUBLINGUAL');
          }}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <InputField id="ab-dose" label="Liều" suffix={info.unit} numeric required value={dose} onChange={setDose} maxLength={5} error={checked ? doseError : undefined} />
        <Field id="ab-dose-route" label="Đường dùng" required>
          <Combobox id="ab-dose-route" value={route} options={radioOptions(ABORTION_ROUTE_LABELS)} onChange={(v) => setRoute(v as typeof route)} />
        </Field>
        <Field id="ab-dose-at" label="Lúc dùng" required error={checked ? timeError : undefined}>
          <DateTimeInput id="ab-dose-at" label="Lúc dùng" value={at} onChange={setAt} />
        </Field>
        <Field id="ab-dose-place" label="Nơi dùng" required>
          <Combobox id="ab-dose-place" value={place} options={radioOptions(DOSE_PLACE_LABELS)} onChange={(v) => setPlace(v as typeof place)} />
        </Field>
      </div>
      {gap && !timeError && <ToneStrip tone={gap.ok ? 'success' : 'warning'}>{gap.text}</ToneStrip>}
      <Textarea id="ab-dose-note" label="Ghi chú" rows={2} maxLength={ABORTION_LIMITS.text} value={note} onChange={(e) => setNote(e.target.value)} />
    </SubDialog>
  );
}
