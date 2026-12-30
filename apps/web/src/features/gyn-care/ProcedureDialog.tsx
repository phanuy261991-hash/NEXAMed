import { useRef, useState, type ReactNode } from 'react';
import { Scissors } from '@phosphor-icons/react';
import type { ProcedureColposcopy, ProcedureView } from '@nexamed/shared';
import { formatDateTimeVn } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { PrintButton } from '../../shared/print/PrintButton';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { DateTimeInput } from '../../shared/ui/DateTimeInput';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { Textarea } from '../../shared/ui/Textarea';
import { nowDraft, radioOptions, type DateTimeDraft } from '../abortion-record/abortion-view';
import { FieldError, StepSection, ToneStrip } from '../abortion-record/step-parts';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useAuthStore } from '../auth/auth.store';
import { RadioField } from '../care-episode/EpisodeDialog';
import { formatGestationalAge } from '../care-episode/pregnancy-view';
import { withDoctorTitle } from '../dashboard/reception-dashboard-model';
import { ExamDiagram } from '../gynecological-exam/ExamDiagram';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import { usePatientQuery } from '../patient/patient.queries';
import { usePatientAddressLine } from '../patient/usePatientAddressLine';
import { useAttachedCopies } from '../patient-document/useAttachedCopies';
import { GynDialog, patientLine } from './GynDialog';
import { ProcedureObservationDialog, ProcedureObservations } from './ProcedureObservations';
import { ProcedurePrintView } from './ProcedurePrintView';
import { useSupplyFields } from './SupplyFields';
import { contraceptiveDurationText } from './contraception-model';
import { PROCEDURE_STATUS_VIEW, contraceptiveLine, typeOptions } from './gyn-care-view';
import { useProcedureMutation, useProcedureQuery } from './gyn-care.queries';
import { inflammationText, numberErrors, plannedDates, pregnancyText, toProcedureDraft, toProcedureInput, type ProcedureDraft } from './procedure-draft';
import {
  COLPO_ADEQUACY_LABELS,
  COLPO_JUNCTION_LABELS,
  COLPO_ZONE_LABELS,
  DEVICE_ACTION_LABELS,
  IMPLANT_SITES,
  PROCEDURE_ANESTHESIA,
  PROCEDURE_LIMITS,
  UTERUS_POSITIONS,
  complicationLabels,
  isDeviceBlockedByPregnancy,
  procedureIssues,
  procedureNeedsOverride,
} from './procedure-model';
import type { ProcedurePrintData } from './procedure-print';
import { SCREENING_OUTCOME_LABELS } from './screening-model';

const plain = (values: readonly string[]) => values.map((value) => ({ value, label: value }));
const ANESTHESIA_OPTIONS = plain(PROCEDURE_ANESTHESIA);
const INDICATIONS = plain(['CIN 1', 'CIN 2', 'CIN 3', 'Lộ tuyến cổ tử cung', 'VIA dương tính']);

/** Hộp "Phiếu thủ thuật" của một dòng chỉ định. Chi nhánh khác, chưa thu tiền, không có quyền ghi thì chỉ xem. */
export function ProcedureDialog({ itemId, nested = false, onClose }: { itemId: string; nested?: boolean; onClose: () => void }) {
  const query = useProcedureQuery(itemId);
  const [epoch, setEpoch] = useState(0);
  if (!query.data) {
    return (
      <GynDialog
        nested={nested}
        icon={Scissors}
        title="Phiếu thủ thuật"
        width="lg"
        onClose={onClose}
        footer={
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        }
      >
        {query.isError ? <RecordLoadError error={query.error} fallbackMessage="Không tải được phiếu thủ thuật." onRetry={() => query.refetch()} fallbackTo="/encounters" fallbackLabel="Về danh sách khám" /> : <Skeleton className="h-80 w-full" />}
      </GynDialog>
    );
  }
  const reload = async () => {
    const fresh = (await query.refetch()).data;
    return fresh;
  };
  return <ProcedureForm key={epoch} view={query.data} nested={nested} onRefetch={reload} onReset={() => setEpoch((n) => n + 1)} onClose={onClose} />;
}

function ProcedureForm({ view, nested, onRefetch, onReset, onClose }: { view: ProcedureView; nested: boolean; onRefetch: () => Promise<ProcedureView | undefined>; /** Dựng lại hộp từ dữ liệu mới nhất. */ onReset: () => void; onClose: () => void }) {
  const { form, record } = view;
  const today = getVietnamTodayDateString();
  const userId = useAuthStore((s) => s.user?.id ?? '');
  const mutation = useProcedureMutation(view.itemId);
  const { saveError, run, clear } = useSaveAttempt();
  // Phiên bản lấy lúc mở hộp: nếu theo lần tải nền thì bản người khác vừa lưu sẽ bị ghi đè mà không báo.
  const version = useRef(record?.version);
  const [d, setD] = useState<ProcedureDraft>(() => toProcedureDraft(view, today, userId));
  const [savedJson, setSavedJson] = useState(() => (record ? JSON.stringify(toProcedureInput(form, toProcedureDraft(view, today, userId), record.data.consent.documentIds, view.types)) : ''));
  const [checked, setChecked] = useState<'none' | 'draft' | 'sign'>('none');
  const [amending, setAmending] = useState(false);
  const [reason, setReason] = useState('');
  const [flash, setFlash] = useState(false);
  const [observing, setObserving] = useState(false);
  const { job, print } = usePrintJob<ProcedurePrintData>();
  const detail = usePatientQuery(view.patientId).data;
  const address = usePatientAddressLine(detail);
  const copies = useAttachedCopies({
    patientId: view.patientId,
    encounterId: view.encounterId,
    namePrefix: 'Giấy cam kết thủ thuật',
    category: 'OTHER',
    buttonLabel: 'Tải ảnh bản ký',
    initialIds: record?.data.consent.documentIds ?? [],
    documents: record?.documents ?? [],
    refetch: async () => (await onRefetch())?.record?.documents ?? null,
  });

  const signedOff = view.status === 'SIGNED';
  const readOnly = !view.canEdit || (signedOff && !amending);
  const patch = (p: Partial<ProcedureDraft>) => {
    setFlash(false);
    setD((cur) => ({ ...cur, ...p }));
  };
  const pregnant = view.pregnancy !== null;
  const ctx = { now: new Date(Date.now() + 5 * 60_000).toISOString(), performedOn: d.startedAt.date || null, pregnant, inflamed: view.inflammationSource !== null };
  const input = toProcedureInput(form, d, record?.data.consent.documentIds ?? [], view.types);
  // Đã ký rồi thì tình trạng thai lúc đính chính không còn liên quan.
  const blocked = !signedOff && isDeviceBlockedByPregnancy(input, pregnant);
  const needsOverride = signedOff ? d.overrideReason !== '' : !blocked && procedureNeedsOverride(form, ctx);
  const numbers = checked === 'none' ? {} : numberErrors(d);
  const issues = checked === 'sign' ? procedureIssues(form, input, signedOff ? { ...ctx, pregnant: false, inflamed: false } : ctx) : {};
  const dates = plannedDates(form, d, view.types);
  const locked = readOnly || blocked;
  const dirty = JSON.stringify(input) !== savedJson || copies.changed;
  const pending = mutation.isPending || copies.uploading;
  const reasonMissing = amending && checked === 'sign' && reason.trim() === '';

  async function submit(type: 'save' | 'sign' | 'amend') {
    setChecked(type === 'save' ? 'draft' : 'sign');
    setFlash(false);
    if (Object.keys(numberErrors(d)).length > 0) return;
    if (type !== 'save' && (blocked || Object.keys(procedureIssues(form, input, signedOff ? { ...ctx, pregnant: false, inflamed: false } : ctx)).length > 0)) return;
    if (type === 'amend' && reason.trim() === '') return;
    const documentIds = await copies.uploadAll();
    if (documentIds === null) return;
    const data = toProcedureInput(form, d, documentIds, view.types);
    const base = { ...(version.current === undefined ? {} : { version: version.current }), data };
    let saved: ProcedureView | undefined;
    const ok = await run(async () => {
      saved = await mutation.mutateAsync(type === 'amend' ? { type, body: { version: version.current ?? 1, amendmentReason: reason.trim(), data } } : { type, body: base });
    });
    if (!ok || !saved) return;
    if (type !== 'save') return onReset();
    version.current = saved.record?.version;
    setSavedJson(JSON.stringify(data));
    setFlash(true);
  }

  const patientPrint = detail && !address.isLoading ? { fullName: detail.fullName, patientCode: detail.patientCode, dob: detail.dob, nationalId: detail.nationalId ?? null, phone: detail.phone, address: address.line } : null;
  const doctorName = view.doctors.find((x) => x.id === d.doctorId)?.name ?? record?.doctorName ?? '';
  const typeName = signedOff ? (record?.typeName ?? '') : (view.types.find((t) => t.code === d.typeCode)?.name ?? '');
  const printCommon = patientPrint && { patient: patientPrint, serviceName: view.serviceName, doctorName: doctorName ? withDoctorTitle(doctorName) : null };

  const error = (key: keyof typeof issues) => issues[key];
  const doctorOptions = view.doctors.map((x) => ({ value: x.id, label: withDoctorTitle(x.name) }));
  if (d.doctorId && !view.doctors.some((x) => x.id === d.doctorId)) doctorOptions.unshift({ value: d.doctorId, label: doctorName });

  const complication = (
    <>
      <RadioField name="pr-complication" label="Tai biến" required options={radioOptions(complicationLabels(form) as Record<string, string>)} value={d.complication} onChange={(v) => patch({ complication: v })} error={error('complication')} />
      {d.complication === 'OTHER' && <InputField id="pr-complication-note" label="Ghi rõ tai biến" required value={d.complicationNote} onChange={(complicationNote) => patch({ complicationNote })} maxLength={PROCEDURE_LIMITS.reason} error={error('complicationNote')} />}
    </>
  );
  const followUp = (label: string) => (
    <Field id="pr-follow-up" label={label} error={error('followUpOn')}>
      <DateInput id="pr-follow-up" value={dates.followUpOn} onChange={(followUpOn) => patch({ followUpOn })} disabled={locked} />
    </Field>
  );
  const anesthesia = (
    <Field id="pr-anesthesia" label="Giảm đau">
      <Combobox id="pr-anesthesia" value={d.anesthesia} options={ANESTHESIA_OPTIONS} onChange={(v) => patch({ anesthesia: v })} placeholder="Chọn" disabled={locked} />
    </Field>
  );
  const text = (label: string, required = false, rows = 2) => (
    <div>
      <Textarea id="pr-description" label={label} required={required} rows={rows} maxLength={PROCEDURE_LIMITS.text} value={d.description} onChange={(e) => patch({ description: e.target.value })} />
      <FieldError>{error('description')}</FieldError>
    </div>
  );
  const observations = <ProcedureObservations rows={view.observations} canAdd={view.canObserve} started={Boolean(record?.data.startedAt)} onAdd={() => setObserving(true)} />;
  const lock = (children: ReactNode) => (
    <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4 border-0 p-0">
      {children}
    </fieldset>
  );
  const specimen = (
    <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
      <span className={`flex h-[42px] items-center ${d.specimenSent ? 'sm:mt-6' : ''}`}>
        <CheckField id="pr-specimen" label="Gửi mẫu giải phẫu bệnh" checked={d.specimenSent} onChange={(specimenSent) => patch({ specimenSent })} />
      </span>
      {d.specimenSent && <InputField id="pr-specimen-count" label="Số mẫu" required numeric className="w-[140px]" value={d.specimenCount} onChange={(specimenCount) => patch({ specimenCount })} maxLength={2} error={numbers.specimenCount ?? error('specimenCount')} />}
    </div>
  );
  const indication = (
    <Field id="pr-indication" label="Chỉ định">
      {form === 'CERVICAL_TREATMENT' ? (
        <Combobox id="pr-indication" value={d.indication} options={withLegacyValueOption(INDICATIONS, d.indication)} onChange={(v) => patch({ indication: v })} allowCreate onCreateOption={async (name) => ({ value: name.slice(0, PROCEDURE_LIMITS.shortText), label: name })} placeholder="Chọn hoặc gõ" disabled={locked} />
      ) : (
        <input id="pr-indication" value={d.indication} maxLength={PROCEDURE_LIMITS.shortText} onChange={(e) => patch({ indication: e.target.value })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-600" />
      )}
    </Field>
  );
  const isDevice = form === 'IUD' || form === 'IMPLANT';
  const removing = d.action === 'REMOVE';

  return (
    <>
      <GynDialog
        nested={nested}
        icon={Scissors}
        title={`Phiếu thủ thuật: ${view.serviceName}`}
        subtitle={patientLine({ fullName: view.patientName, patientCode: view.patientCode, ageYears: view.ageYears })}
        width="lg"
        pending={pending}
        onSubmit={readOnly ? undefined : () => void submit(amending ? 'amend' : 'save')}
        onClose={onClose}
        footer={
          <>
            {flash && !dirty && <span className="mr-auto self-center text-sm font-semibold text-emerald-700">Đã lưu nháp</span>}
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                if (!amending) return onClose();
                clear();
                onReset();
              }}
            >
              {amending ? 'Bỏ đính chính' : 'Đóng'}
            </Button>
            <PrintButton documentType="PROCEDURE_RECORD" disabled={!record || !printCommon || dirty} onPrint={() => printCommon && record && print({ kind: 'RECORD', ...printCommon, form, diagnosis: view.diagnosis, typeName, data: input, adviceText: view.adviceText })}>
              In phiếu
            </PrintButton>
            {signedOff && view.canEdit && !amending && (
              <Button type="button" variant="info" onClick={() => setAmending(true)}>
                Đính chính
              </Button>
            )}
            {amending && (
              <Button type="submit" loading={pending}>
                Lưu đính chính
              </Button>
            )}
            {!readOnly && !amending && (
              <>
                <Button type="submit" variant="secondary" loading={pending}>
                  Lưu nháp
                </Button>
                {/* Ký là bước chốt nên phải bấm, Enter chỉ lưu nháp. */}
                <Button type="button" disabled={pending || blocked} onClick={() => void submit('sign')}>
                  Ký phiếu
                </Button>
              </>
            )}
          </>
        }
      >
        {saveError && (
          <SaveErrorBanner
            message={saveError.message}
            onReload={
              saveError.conflict
                ? () => {
                    clear();
                    void onRefetch().then(onReset);
                  }
                : undefined
            }
          />
        )}
        {checked === 'sign' && Object.keys(issues).length > 0 && <ToneStrip tone="danger">Chưa ký được, còn {Object.keys(issues).length} ô cần điền hoặc sửa.</ToneStrip>}
        {view.status === 'UNPAID' && <ToneStrip tone="warning">Chưa thu tiền thủ thuật này nên chưa ghi phiếu được.</ToneStrip>}
        {signedOff && (
          <ToneStrip tone={record?.amendmentReason ? 'neutral' : 'success'}>
            {record?.amendmentReason ? `Đã đính chính, lý do: ${record.amendmentReason}.` : 'Đã ký'} {record?.signedByName && `${withDoctorTitle(record.signedByName)}${record.signedAt ? `, ${formatDateTimeVn(record.signedAt)}` : ''}`}
          </ToneStrip>
        )}
        {amending && (
          <div>
            <Textarea id="pr-amend-reason" label="Lý do đính chính" required rows={2} maxLength={PROCEDURE_LIMITS.reason} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            <FieldError>{reasonMissing ? 'Nhập lý do đính chính.' : undefined}</FieldError>
          </div>
        )}
        {pregnant && !signedOff && (
          <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm font-semibold text-rose-800">
            <span className="min-w-0 flex-1">{pregnancyText(view.pregnancy?.gestationalDays != null ? formatGestationalAge(view.pregnancy.gestationalDays) : '', form, blocked)}</span>
            {/* Thẻ mới: không mất phiếu đang nhập dở. */}
            <Button type="button" variant="secondary" className="px-3 py-1 text-[13px]" onClick={() => window.open(`/patients/${view.patientId}?tab=record&episode=${view.pregnancy!.careEpisodeId}`, '_blank', 'noopener')}>
              Mở hồ sơ thai kỳ
            </Button>
          </div>
        )}
        {!locked && !signedOff && !d.signed && <ToneStrip tone="warning">Chưa tích người bệnh đã ký giấy cam kết.</ToneStrip>}

        <StepSection title="Giấy cam kết">
          <div className="flex flex-wrap items-end gap-3">
            <PrintButton
              documentType="PROCEDURE_CONSENT"
              disabled={!printCommon}
              onPrint={() => printCommon && print({ kind: 'CONSENT', ...printCommon, serviceName: [view.serviceName, isDevice && !removing && typeName].filter(Boolean).join(', '), riskText: view.riskText })}
              renderTrigger={({ onClick, disabled }) => (
                <Button type="button" variant="info" disabled={disabled} onClick={onClick}>
                  In giấy cam kết
                </Button>
              )}
            />
            {!locked && copies.button}
            <fieldset disabled={locked} className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-2 border-0 p-0">
              <span className="flex h-[42px] items-center">
                <CheckField id="pr-signed" label="Người bệnh đã ký" checked={d.signed} onChange={(signed) => patch({ signed, signedAt: signed && d.signedAt.date === '' ? nowDraft() : d.signedAt })} />
              </span>
              {d.signed && (
                <Field id="pr-signed-at" label="Ký lúc" required error={error('signedAt')} className="w-[250px]">
                  <DateTimeInput id="pr-signed-at" label="Ký lúc" value={d.signedAt} onChange={(signedAt) => patch({ signedAt })} disabled={locked} />
                </Field>
              )}
            </fieldset>
          </div>
          {copies.rows}
        </StepSection>

        {!signedOff && view.inflammationSource !== null && form !== 'IMPLANT' && <ToneStrip tone="warning">{inflammationText(view.inflammationSource)}</ToneStrip>}
        {needsOverride && (
          <fieldset disabled={readOnly} className="min-w-0 border-0 p-0">
            <Textarea id="pr-override" label="Lý do vẫn làm" required rows={2} maxLength={PROCEDURE_LIMITS.reason} value={d.overrideReason} onChange={(e) => patch({ overrideReason: e.target.value })} />
            <FieldError>{error('overrideReason')}</FieldError>
          </fieldset>
        )}

        <StepSection title="Thực hiện">
          {lock(
            <div className="grid gap-3 sm:grid-cols-3">
              <TimeField id="pr-start" label="Bắt đầu" value={d.startedAt} onChange={(startedAt) => patch({ startedAt, ...(d.endedAt.time === '' ? { endedAt: { date: startedAt.date, time: '' } } : {}) })} error={error('startedAt')} disabled={locked} />
              <TimeField id="pr-end" label="Kết thúc" value={d.endedAt} onChange={(endedAt) => patch({ endedAt })} error={error('endedAt')} disabled={locked} />
              <Field id="pr-doctor" label="Bác sĩ thực hiện" required error={error('doctorId')}>
                <Combobox id="pr-doctor" value={d.doctorId} options={doctorOptions} onChange={(doctorId) => patch({ doctorId })} placeholder="Chọn bác sĩ" disabled={locked} />
              </Field>
              {form === 'CERVICAL_TREATMENT' && (
                <Field id="pr-method" label="Phương pháp" required error={error('method')}>
                  <Combobox id="pr-method" value={d.method} options={radioOptions(SCREENING_OUTCOME_LABELS.TREATMENT)} onChange={(method) => patch({ method })} placeholder="Chọn" disabled={locked} />
                </Field>
              )}
              {(form === 'CERVICAL_TREATMENT' || form === 'OTHER') && (
                <>
                  {indication}
                  {anesthesia}
                </>
              )}
            </div>,
          )}
          {isDevice && (
            // Đang mang thai vẫn đổi được sang "Chỉ tháo".
            <fieldset disabled={readOnly || signedOff} className="min-w-0 border-0 p-0">
              <RadioField name="pr-action" label="Việc làm" required options={radioOptions(DEVICE_ACTION_LABELS[form])} value={d.action} onChange={(action) => patch({ action })} error={error('action')} />
              {view.currentUse && !signedOff && <p className="mt-2 text-[13px] text-slate-600">Đang dùng: {contraceptiveLine(view.currentUse)}.</p>}
            </fieldset>
          )}
          {form === 'CERVICAL_TREATMENT' && lock(<>{text('Diễn biến')}{specimen}{complication}</>)}
          {form === 'OTHER' && lock(<>{text('Diễn biến', true)}{specimen}{complication}</>)}
        </StepSection>

        {isDevice && removing && <StepSection title="Ghi nhận">{lock(<>
          <InputField id="pr-remove-reason" label="Lý do tháo" required value={d.removeReason} onChange={(removeReason) => patch({ removeReason })} maxLength={PROCEDURE_LIMITS.reason} error={error('removeReason')} />
          {form === 'IMPLANT' && <div className="sm:w-1/2">{anesthesia}</div>}
          {complication}
          {text('Ghi chú')}
          <div className="sm:w-1/2">{followUp('Hẹn khám lại')}</div>
        </>)}</StepSection>}
        {isDevice && !removing && (
          <>
            <DeviceSection view={view} d={d} expiresOn={dates.expiresOn} error={error} locked={locked} onChange={patch} />
            <StepSection title="Ghi nhận">
              {lock(
                <>
                  {form === 'IUD' ? (
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field id="pr-position" label="Tư thế tử cung">
                        <Combobox id="pr-position" value={d.uterusPosition} options={plain(UTERUS_POSITIONS)} onChange={(uterusPosition) => patch({ uterusPosition })} placeholder="Chọn" disabled={locked} />
                      </Field>
                      <InputField id="pr-cavity" label="Đo buồng tử cung" suffix="cm" value={d.cavityCm} onChange={(cavityCm) => patch({ cavityCm })} maxLength={4} error={numbers.cavityCm} />
                      <InputField id="pr-string" label="Dây để lại" suffix="cm" value={d.stringCm} onChange={(stringCm) => patch({ stringCm })} maxLength={4} error={numbers.stringCm} />
                    </div>
                  ) : (
                    <>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <Field id="pr-site" label="Vị trí cấy" required error={error('site')}>
                          <Combobox id="pr-site" value={d.site} options={plain(IMPLANT_SITES)} onChange={(site) => patch({ site })} placeholder="Chọn vị trí" disabled={locked} />
                        </Field>
                        {anesthesia}
                      </div>
                      <CheckField id="pr-palpable" label="Sờ thấy que dưới da sau khi cấy" checked={d.palpable} onChange={(palpable) => patch({ palpable })} />
                    </>
                  )}
                  {complication}
                  {form === 'IMPLANT' && text('Ghi chú')}
                  <div className="sm:w-1/2">{followUp('Hẹn khám lại')}</div>
                </>,
              )}
            </StepSection>
          </>
        )}

        {form === 'COLPOSCOPY' && (
          <ColposcopySections value={d.colposcopy} locked={locked} errors={{ adequacy: error('adequacy'), impression: error('impression'), biopsyCount: numbers.biopsyCount ?? error('biopsyCount') }} onChange={(p) => patch({ colposcopy: { ...d.colposcopy, ...p } })} description={text('Mô tả', false, 3)}>
            {complication}
            <div className="sm:w-1/2">{followUp('Hẹn khám lại')}</div>
          </ColposcopySections>
        )}

        {(form === 'CERVICAL_TREATMENT' || form === 'OTHER' || view.observations.length > 0 || view.canObserve) && observations}
        {(form === 'CERVICAL_TREATMENT' || form === 'OTHER') && (
          <StepSection title="Hẹn">
            {lock(
              <div className="grid gap-3 sm:grid-cols-2">
                {followUp('Khám lại')}
                {form === 'CERVICAL_TREATMENT' && (
                  <Field id="pr-hpv" label="Làm lại HPV" error={error('hpvOn')}>
                    <DateInput id="pr-hpv" value={dates.hpvOn} onChange={(hpvOn) => patch({ hpvOn })} disabled={locked} />
                  </Field>
                )}
              </div>,
            )}
          </StepSection>
        )}
        {view.status !== 'SIGNED' && !view.canEdit && view.status !== 'UNPAID' && <p className="text-[13px] text-slate-600">{PROCEDURE_STATUS_VIEW[view.status].note}. Bác sĩ của chi nhánh làm thủ thuật ghi và ký phiếu.</p>}
      </GynDialog>
      {observing && <ProcedureObservationDialog itemId={view.itemId} onClose={() => setObserving(false)} />}
      {job && <ProcedurePrintView key={job.key} data={job.data} printedAt={job.at} />}
    </>
  );
}

function TimeField({ id, label, value, onChange, error, disabled }: { id: string; label: string; value: DateTimeDraft; onChange: (v: DateTimeDraft) => void; error?: string; disabled: boolean }) {
  return (
    <Field id={id} label={label} required error={error}>
      <DateTimeInput id={id} label={label} value={value} onChange={onChange} disabled={disabled} />
    </Field>
  );
}

function DeviceSection({ view, d, expiresOn, error, locked, onChange }: { view: ProcedureView; d: ProcedureDraft; expiresOn: string; error: (key: 'typeCode' | 'expiresOn') => string | undefined; locked: boolean; onChange: (p: Partial<ProcedureDraft>) => void }) {
  const group = view.form === 'IUD' ? 'IUD' : 'IMPLANT';
  const type = view.types.find((t) => t.code === d.typeCode);
  const supply = useSupplyFields({ id: 'pr', value: d.supply, onChange: (next) => onChange({ supply: next }), disabled: locked });
  return (
    <StepSection title="Dụng cụ">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="pr-type" label="Loại" required error={error('typeCode')}>
          <Combobox id="pr-type" value={d.typeCode} options={typeOptions(view.types, [group], d.typeCode)} onChange={(typeCode) => onChange({ typeCode, expiresOn: null })} placeholder="Chọn loại" disabled={locked} />
        </Field>
        {supply.drug}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {supply.lot}
        {supply.expiry}
        <Field id="pr-expires" label="Hạn thay" required error={error('expiresOn')}>
          <DateInput id="pr-expires" value={expiresOn} onChange={(v) => onChange({ expiresOn: v })} disabled={locked} />
        </Field>
      </div>
      {type && (
        <p className="-mt-1 text-[13px] text-slate-600">
          Hạn thay tính {contraceptiveDurationText(type.months)} từ ngày {group === 'IUD' ? 'đặt' : 'cấy'}.
        </p>
      )}
    </StepSection>
  );
}

function ColposcopySections({ value: c, locked, errors, onChange, description, children }: { value: ProcedureDraft['colposcopy']; locked: boolean; errors: { adequacy?: string; impression?: string; biopsyCount?: string }; onChange: (p: Partial<ProcedureDraft['colposcopy']>) => void; description: ReactNode; children: ReactNode }) {
  const marks = c.marks.map((m) => ({ diagram: 'CERVIX' as const, kind: '' as const, note: '', ...m }));
  const full = c.marks.length >= PROCEDURE_LIMITS.marks;
  const pick = <K extends 'adequacy' | 'junction' | 'zone' | 'impression'>(key: K) => (v: string) => onChange({ [key]: v as ProcedureColposcopy[K] });
  return (
    <>
      <StepSection title="Kết quả soi">
        <div className="flex flex-wrap gap-x-7 gap-y-4">
          <div className="w-[200px] flex-none">
            <ExamDiagram diagram="CERVIX" marks={marks} onPick={locked || full ? undefined : (x, y) => onChange({ marks: [...c.marks, { x, y }] })} className="w-full" />
            {!locked && (
              <div className="mt-1 flex items-center justify-between gap-2 text-[13px] text-slate-600">
                <span>{full ? 'Đã đủ số vị trí' : 'Bấm lên hình để đánh dấu'}</span>
                {c.marks.length > 0 && (
                  <button type="button" onClick={() => onChange({ marks: c.marks.slice(0, -1) })} className="flex-none font-semibold text-blue-600 hover:text-blue-700">
                    Bỏ dấu {c.marks.length}
                  </button>
                )}
              </div>
            )}
          </div>
          <fieldset disabled={locked} className="flex min-w-[300px] flex-1 flex-col gap-3 border-0 p-0">
            <RadioField name="pr-adequacy" label="Quan sát" required options={radioOptions(COLPO_ADEQUACY_LABELS)} value={c.adequacy ?? ''} onChange={pick('adequacy')} error={errors.adequacy} />
            <RadioField name="pr-junction" label="Ranh giới lát trụ" options={radioOptions(COLPO_JUNCTION_LABELS)} value={c.junction ?? ''} onChange={pick('junction')} />
            <RadioField name="pr-zone" label="Vùng chuyển tiếp" options={radioOptions(COLPO_ZONE_LABELS)} value={c.zone ?? ''} onChange={pick('zone')} />
            <RadioField name="pr-impression" label="Nhận định" required options={radioOptions(SCREENING_OUTCOME_LABELS.COLPOSCOPY)} value={c.impression ?? ''} onChange={pick('impression')} error={errors.impression} />
            {description}
          </fieldset>
        </div>
      </StepSection>
      <StepSection title="Lấy mẫu">
        <fieldset disabled={locked} className="flex min-w-0 flex-col gap-3 border-0 p-0">
          <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
            <span className={`flex h-[42px] items-center ${c.biopsy ? 'sm:mt-6' : ''}`}>
              <CheckField id="pr-biopsy" label="Sinh thiết" checked={c.biopsy} onChange={(biopsy) => onChange({ biopsy })} />
            </span>
            {c.biopsy && (
              <>
                <InputField id="pr-biopsy-count" label="Số mẫu" required numeric className="w-[120px]" value={c.biopsyCount} onChange={(biopsyCount) => onChange({ biopsyCount })} maxLength={2} error={errors.biopsyCount} />
                <InputField id="pr-biopsy-sites" label="Vị trí" className="min-w-[180px] flex-1" value={c.biopsySites} onChange={(biopsySites) => onChange({ biopsySites })} maxLength={PROCEDURE_LIMITS.shortText} />
              </>
            )}
            <span className={`flex h-[42px] items-center ${c.biopsy ? 'sm:mt-6' : ''}`}>
              <CheckField id="pr-curettage" label="Nạo ống cổ tử cung" checked={c.curettage} onChange={(curettage) => onChange({ curettage })} />
            </span>
          </div>
          <p className="text-[13px] text-slate-600">Mẫu gửi theo chỉ định Giải phẫu bệnh.</p>
          {children}
        </fieldset>
      </StepSection>
    </>
  );
}
