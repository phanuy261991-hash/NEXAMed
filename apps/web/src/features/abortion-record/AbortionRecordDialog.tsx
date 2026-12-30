import { useRef, useState } from 'react';
import { FirstAidKit } from '@phosphor-icons/react';
import type { AbortionEncounterResponse, AbortionStep, PatientDetail, PrescriptionItem } from '@nexamed/shared';
import { toVnDateAndTime } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { formatGestationalAge } from '../care-episode/pregnancy-view';
import { CONTRACEPTION_LABELS } from '../obgyn-history/obgyn-history-view';
import { RestrictedTag } from '../obgyn-history/RestrictedInfo';
import type { AbortionPrintData } from './abortion-print';
import { useAbortionRecordMutation, type AbortionAction } from './abortion-record.queries';
import { currentStep, type ConsentDraft } from './abortion-view';
import { AssessmentStep } from './AssessmentStep';
import { ConsentStep } from './ConsentStep';
import { CounselingStep } from './CounselingStep';
import { MedicationStep } from './MedicationStep';
import { ProcedureStep, SupportObservationStep } from './ProcedureStep';
import { ReviewStep } from './ReviewStep';
import { StepStrip } from './step-parts';
import type { StepContext } from './step-context';

interface DialogPatient {
  id: string;
  fullName: string;
  patientCode: string;
}

/** Hộp "Hồ sơ phá thai": dải năm bước ở trên, mỗi bước lưu riêng. Lỗi hiện trong hộp và giữ nguyên chữ đang nhập; người khác vừa sửa thì cho tải bản mới. */
export function AbortionRecordDialog({
  encounterId,
  patient,
  detail,
  addressLine,
  doctorName,
  data,
  prescriptionItems,
  onRefetch,
  onPrint,
  onOpenPrescription,
  onClose,
}: {
  encounterId: string;
  patient: DialogPatient;
  /** Hồ sơ hành chính để điền giấy in; chưa tải xong thì các nút In còn mờ. */
  detail: PatientDetail | undefined;
  addressLine: string;
  doctorName: string | null;
  data: AbortionEncounterResponse;
  prescriptionItems: readonly PrescriptionItem[];
  onRefetch: () => Promise<AbortionEncounterResponse | undefined>;
  onPrint: (data: AbortionPrintData) => void;
  onOpenPrescription: () => void;
  onClose: () => void;
}) {
  const { record } = data;
  const mutation = useAbortionRecordMutation(encounterId);
  const { saveError, run, clear: clearError } = useSaveAttempt();
  const drafts = useRef<StepContext['drafts']>({});
  // Phiên bản lấy lúc mở hộp, không theo lần tải nền: nếu không, bản người khác vừa lưu sẽ bị ghi đè mà không báo.
  const version = useRef(record?.version ?? 0);
  const support = record?.access === 'SUPPORT';
  const [step, setStep] = useState<AbortionStep>(() => {
    if (!record) return 'ASSESSMENT';
    const now = currentStep(record);
    return support ? (now === 'PERFORM' || now === 'RESULT' ? 'PERFORM' : 'COUNSELING') : now;
  });
  const [epoch, setEpoch] = useState(0);
  const [amending, setAmending] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonChecked, setReasonChecked] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const reset = () => {
    drafts.current = {};
    setAmending(false);
    setReason('');
    setReasonChecked(false);
    clearError();
    setEpoch((n) => n + 1);
  };
  const goTo = (next: AbortionStep) => {
    clearError();
    setAmending(false);
    setStep(next);
  };

  async function submit(action: (version: number) => AbortionAction): Promise<AbortionEncounterResponse | null> {
    if (amending) {
      setReasonChecked(true);
      if (reason.trim() === '') return null;
    }
    let saved: AbortionEncounterResponse | null = null;
    if (!(await run(async () => (saved = await mutation.mutateAsync(action(version.current)))))) return null;
    version.current = (saved as AbortionEncounterResponse | null)?.record?.version ?? version.current;
    if (amending) reset();
    return saved;
  }

  async function reload() {
    const fresh = await onRefetch();
    version.current = fresh?.record?.version ?? 0;
    reset();
  }

  const open = record === null || record.status === 'OPEN';
  const allowed = step === 'COUNSELING' ? data.canSupport : record === null ? data.canStart : data.canEdit;
  const performed = record?.access === 'FULL' && record.performedOn !== null;
  const content = record?.access === 'FULL' ? record.content : null;
  const amendable =
    content !== null &&
    ((step === 'COUNSELING' && content.counseling !== null) || (step === 'CONSENT' && content.consent !== null) || (step === 'PERFORM' && (record!.access === 'FULL' && record!.method === 'VACUUM' ? content.procedure !== null : content.doses.length > 0)) || (step === 'RESULT' && content.reviews.length > 0));
  const ctx: StepContext = {
    data,
    record,
    today: toVnDateAndTime().date,
    readOnly: !allowed || (!open && !amending) || (step === 'ASSESSMENT' && performed),
    amending,
    pending: mutation.isPending,
    errorBanner: saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload() : undefined} />,
    clearError,
    reason,
    reasonMissing: reasonChecked && reason.trim() === '',
    setReason,
    startAmend:
      !open && !amending && data.canEdit && amendable
        ? () => {
            reset();
            setAmending(true);
          }
        : null,
    cancelAmend: reset,
    submit,
    goTo,
    close: onClose,
    drafts: drafts.current,
  };

  const printPatient = detail && { fullName: detail.fullName, patientCode: detail.patientCode, dob: detail.dob, nationalId: detail.nationalId ?? null, phone: detail.phone, address: addressLine };
  const gestation = record?.access === 'FULL' ? formatGestationalAge(record.gestationalDays) : '';

  function renderStep() {
    if (step === 'ASSESSMENT') return <AssessmentStep ctx={ctx} onCancelRecord={record && open && data.canEdit && !performed ? () => setCancelling(true) : null} />;
    if (step === 'COUNSELING') return <CounselingStep ctx={ctx} />;
    if (record?.access !== 'FULL') return record && <SupportObservationStep ctx={ctx} record={record} />;
    if (step === 'CONSENT') {
      const base = printPatient && { patient: printPatient, doctorName, gestation, method: record.method };
      const printGuardian = (guardian: ConsentDraft['guardian']) => {
        // Địa chỉ người giám hộ chỉ điền khi đúng là người thân đã khai trong hồ sơ, không thì để dòng chấm.
        const known = detail?.relativeFullName?.trim().toLocaleLowerCase('vi-VN') === guardian.fullName.trim().toLocaleLowerCase('vi-VN');
        if (base) onPrint({ kind: 'GUARDIAN', ...base, guardian: { ...guardian, address: known ? (detail?.relativeAddress ?? null) : null } });
      };
      return (
        <ConsentStep
          key={detail ? 'ready' : 'loading'}
          ctx={ctx}
          record={record}
          encounterId={encounterId}
          patient={detail}
          onPrintConsent={() => base && onPrint({ kind: 'CONSENT', ...base })}
          onPrintGuardian={printGuardian}
          onRefetch={async () => {
            const fresh = (await onRefetch())?.record;
            return fresh?.access === 'FULL' ? fresh.documents : null;
          }}
        />
      );
    }
    if (step === 'RESULT') return <ReviewStep ctx={ctx} record={record} para={data.para} />;
    if (record.method === 'VACUUM') return <ProcedureStep ctx={ctx} record={record} />;
    const contraception = record.content.counseling?.contraception;
    return (
      <MedicationStep
        ctx={ctx}
        record={record}
        prescriptionItems={prescriptionItems}
        onOpenPrescription={onOpenPrescription}
        onPrintGuide={printPatient && record.method === 'MEDICAL' ? (guide) => onPrint({ kind: 'HOME_GUIDE', patient: printPatient, doctorName, contraception: contraception && contraception !== 'NONE' ? CONTRACEPTION_LABELS[contraception] : null, ...guide }) : null}
      />
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Hồ sơ phá thai">
      <div className="flex max-h-[94vh] w-full max-w-4xl flex-col rounded-lg bg-white shadow-xl">
        <div className="px-6 pt-6">
          <ModalHeader icon={FirstAidKit} title="Hồ sơ phá thai" subtitle={[patient.fullName, patient.patientCode, data.minor ? 'Dưới 18 tuổi' : '', gestation && `Thai ${gestation}`].filter(Boolean).join(' · ')} right={<RestrictedTag />} onClose={onClose} />
          <StepStrip steps={record?.steps ?? NO_STEPS} active={step} onSelect={goTo} isEnabled={(s) => (record === null ? s === 'ASSESSMENT' : !support || s === 'COUNSELING' || s === 'PERFORM')} />
        </div>
        <div key={`${step}-${epoch}-${record?.id ?? 'new'}`} className="flex min-h-0 flex-1 flex-col">
          {renderStep()}
        </div>
      </div>
      {cancelling && (
        <ReasonConfirmDialog
          title="Dừng hồ sơ"
          rows={[{ label: 'Người bệnh', value: patient.fullName, sub: patient.patientCode }]}
          note="Dùng khi người bệnh đổi ý. Hồ sơ vẫn được lưu lại."
          confirmLabel="Dừng hồ sơ"
          confirmVariant="danger"
          onConfirm={(text) => mutation.mutateAsync({ type: 'cancel', body: { version: version.current, reason: text.trim() } })}
          onDone={onClose}
          onClose={() => setCancelling(false)}
        />
      )}
    </div>
  );
}

const NO_STEPS: Record<AbortionStep, boolean> = { ASSESSMENT: false, COUNSELING: false, CONSENT: false, PERFORM: false, RESULT: false };
