import { useMemo, useRef, useState, type FormEvent } from 'react';
import { FileText, Paperclip } from '@phosphor-icons/react';
import type { NarcoticCommitmentResponse, PatientDetail } from '@nexamed/shared';
import { describeSaveError, isConflictError } from '../../shared/api/save-error';
import { formatDobDisplay } from '../../shared/format/date';
import { toVnDateAndTime } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { DateInput } from '../../shared/ui/DateInput';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useHasPermission } from '../auth/usePermission';
import { usePatientDocumentsEnabledQuery } from '../clinic/clinic.queries';
import { useAllWardsQuery, useProvincesQuery } from '../geo/geo.queries';
import { makeThumbnail } from '../patient-document/make-thumbnail';
import { PATIENT_DOCUMENT_MAX_BYTES } from '../patient-document/patient-document-constants';
import { validateFileForUpload } from '../patient-document/patient-document-view';
import { useUploadPatientDocumentMutation } from '../patient-document/patient-document.queries';
import { isShrinkableImage, shrinkImageToLimit } from '../patient-document/shrink-image';
import { formatAddressLine } from '../patient/patient-form.utils';
import { usePatientQuery } from '../patient/patient.queries';
import { INPUT_BOX } from './dose-controls';
import { useNarcoticCommitmentQuery, useSaveNarcoticCommitmentMutation } from './encounter.queries';
import type { CommitmentPrintData, SignerType } from './narcotic-prescription';
import { InfoField } from './PrescriptionRequiredInfoDialog';

interface SignerFields {
  signerName: string;
  signerIdNo: string;
  signerAddress: string;
  signerPhone: string;
}

const SIGNERS: { type: SignerType; label: string }[] = [
  { type: 'PATIENT', label: 'Người bệnh' },
  { type: 'REPRESENTATIVE', label: 'Người đại diện' },
];
/** Khớp `saveNarcoticCommitmentRequestSchema`. */
const ID_NO = /^[0-9A-Za-z]{6,20}$/;

interface DialogProps {
  encounterId: string;
  patientId: string;
  drugNames: string;
  /** Đơn đã ký (đính chính thêm thuốc gây nghiện): chỉ lập được một lần và phải nhận bản ký rồi mới lưu. */
  signed: boolean;
  onPrint: (data: CommitmentPrintData) => void;
  onSaved: () => void;
  onClose: () => void;
}

/** Lập hoặc xem lại cam kết sử dụng thuốc gây nghiện (Phụ lục IV, Thông tư 26/2025). */
export function NarcoticCommitmentDialog(props: DialogProps) {
  const patientQuery = usePatientQuery(props.patientId);
  const commitmentQuery = useNarcoticCommitmentQuery(props.encounterId);
  const provincesQuery = useProvincesQuery();
  const wardsQuery = useAllWardsQuery();
  const patient = patientQuery.data;
  // Danh mục tỉnh, phường chỉ để điền sẵn địa chỉ: tải lỗi thì người dùng vẫn nhập tay được.
  const loading = patientQuery.isLoading || commitmentQuery.isLoading || provincesQuery.isLoading || wardsQuery.isLoading;
  const addressLine = useMemo(() => {
    const names = (rows: { code: string; name: string }[] | undefined) => Object.fromEntries((rows ?? []).map((r) => [r.code, r.name]));
    return patient ? formatAddressLine(patient.address, names(provincesQuery.data?.items), names(wardsQuery.data?.items)) : '';
  }, [patient, provincesQuery.data, wardsQuery.data]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Cam kết sử dụng thuốc gây nghiện">
      <div className="scroll-hover max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <ModalHeader icon={FileText} title="Cam kết sử dụng thuốc gây nghiện" description={patient ? `${patient.fullName} · ${props.drugNames}` : undefined} onClose={props.onClose} />
        {loading ? (
          <Skeleton className="h-64 w-full" />
        ) : patient && commitmentQuery.data !== undefined && !commitmentQuery.isError ? (
          <CommitmentForm key={commitmentQuery.data?.version ?? 0} {...props} patient={patient} addressLine={addressLine} saved={commitmentQuery.data} onReload={() => commitmentQuery.refetch()} />
        ) : (
          <ErrorBanner
            message="Không tải được thông tin cam kết."
            onRetry={() => {
              void patientQuery.refetch();
              void commitmentQuery.refetch();
            }}
          />
        )}
      </div>
    </div>
  );
}

function CommitmentForm({
  encounterId,
  patientId,
  patient,
  addressLine,
  saved,
  drugNames,
  signed,
  onPrint,
  onSaved,
  onClose,
  onReload,
}: DialogProps & { patient: PatientDetail; addressLine: string; saved: NarcoticCommitmentResponse; onReload: () => Promise<unknown> }) {
  const today = toVnDateAndTime().date;
  const saveMutation = useSaveNarcoticCommitmentMutation(encounterId);
  const uploadMutation = useUploadPatientDocumentMutation(patientId);
  const canAttach = useHasPermission('patient_document', 'upload');
  const documentsEnabled = usePatientDocumentsEnabledQuery().data?.enabled === true;

  const [signerType, setSignerType] = useState<SignerType>(saved?.signerType ?? 'PATIENT');
  // Mỗi loại người ký giữ ô riêng nên đổi qua lại không mất chữ đã nhập.
  const [fields, setFields] = useState<Record<SignerType, SignerFields>>(() => {
    const initial = {
      PATIENT: { signerName: patient.fullName, signerIdNo: patient.nationalId ?? '', signerAddress: addressLine, signerPhone: patient.phone },
      REPRESENTATIVE: { signerName: patient.relativeFullName ?? '', signerIdNo: '', signerAddress: patient.relativeAddress ?? '', signerPhone: patient.relativePhone ?? '' },
    };
    if (saved) initial[saved.signerType] = { signerName: saved.signerName, signerIdNo: saved.signerIdNo ?? '', signerAddress: saved.signerAddress ?? '', signerPhone: saved.signerPhone ?? '' };
    return initial;
  });
  const [signedDate, setSignedDate] = useState(saved?.signedDate ?? today);
  const [received, setReceived] = useState(saved?.signedCopyReceived ?? false);
  const [attachment, setAttachment] = useState(saved?.attachment ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<{ message: string; conflict: boolean } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const current = fields[signerType];
  const patch = (next: Partial<SignerFields>) => setFields((prev) => ({ ...prev, [signerType]: { ...prev[signerType], ...next } }));
  const idNo = current.signerIdNo.replace(/\s/g, '');
  const errors = {
    signerName: current.signerName.trim() === '' ? 'Nhập họ và tên' : undefined,
    signerIdNo: idNo === '' ? 'Nhập số CCCD hoặc hộ chiếu' : ID_NO.test(idNo) ? undefined : 'Số này gồm 6 đến 20 chữ, số',
    signedDate: signedDate === '' ? 'Chọn ngày ký' : signedDate > today ? 'Ngày ký không được sau hôm nay' : undefined,
  };
  const hasError = Object.values(errors).some((x) => x !== undefined);
  const receiptMissing = signed && !received;
  const show = (message: string | undefined) => (checked ? message : undefined);

  function handlePrint() {
    setChecked(true);
    if (hasError) return;
    onPrint({ signerType, signerName: current.signerName.trim(), signerIdNo: idNo, signerAddress: current.signerAddress.trim() || null, signerPhone: current.signerPhone.trim() || null, signedDate, drugNames });
  }

  async function pickFile(picked: File | undefined) {
    if (!picked) return;
    setFileError(null);
    try {
      const small = isShrinkableImage(picked, PATIENT_DOCUMENT_MAX_BYTES) ? await shrinkImageToLimit(picked, PATIENT_DOCUMENT_MAX_BYTES) : picked;
      const invalid = validateFileForUpload(small, PATIENT_DOCUMENT_MAX_BYTES);
      if (invalid) {
        setFileError(invalid);
        return;
      }
      // Tên có ngày giờ để dễ tìm ở Hình ảnh & Tài liệu và không trùng tệp cũ.
      const { date, time } = toVnDateAndTime();
      const extension = small.name.split('.').pop()?.toLowerCase() ?? 'jpg';
      setFile(new File([small], `Cam kết thuốc gây nghiện ${formatDobDisplay(date).replaceAll('/', '-')} ${time.replace(':', 'h')}.${extension}`, { type: small.type }));
      setAttachment(null);
    } catch {
      setFileError('Không đọc được ảnh này, hãy chọn tệp khác');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setChecked(true);
    if (saving || hasError || receiptMissing) return;
    setSaving(true);
    setError(null);
    try {
      let attached = attachment;
      if (file) {
        const uploaded = await uploadMutation.mutateAsync({ file, fields: { category: 'OTHER', encounterId }, thumbnail: await makeThumbnail(file) });
        // Lưu cam kết lỗi rồi bấm lại thì dùng tệp vừa tải, không tải lần hai.
        attached = { id: uploaded.id, name: uploaded.displayName };
        setAttachment(attached);
        setFile(null);
      }
      await saveMutation.mutateAsync({
        signerType,
        signerName: current.signerName.trim(),
        signerIdNo: idNo,
        signerAddress: current.signerAddress.trim(),
        signerPhone: current.signerPhone.trim(),
        signedDate,
        signedCopyReceived: received,
        patientDocumentId: attached?.id ?? null,
        ...(saved ? { version: saved.version } : {}),
      });
      onSaved();
    } catch (err) {
      setError({ message: describeSaveError(err), conflict: isConflictError(err) });
      setSaving(false);
    }
  }

  const attachedName = file?.name ?? attachment?.name;

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-3.5">
      {error && <SaveErrorBanner message={error.message} onReload={error.conflict ? () => void onReload().then(() => setError(null)) : undefined} />}

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-semibold text-slate-800">Người cam kết</span>
        <div role="group" aria-label="Người cam kết" className="inline-flex overflow-hidden rounded-md border border-slate-300">
          {SIGNERS.map(({ type, label }) => (
            <button
              key={type}
              type="button"
              aria-pressed={signerType === type}
              onClick={() => setSignerType(type)}
              className={`px-4 py-1.5 text-sm font-semibold [&+&]:border-l [&+&]:border-slate-300 ${signerType === type ? 'bg-brand-teal text-white' : 'bg-white text-slate-700 hover:bg-brand-teal-tint'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <InfoField id="commit-name" label="Họ và tên" required error={show(errors.signerName)}>
          <input id="commit-name" type="text" maxLength={200} value={current.signerName} onChange={(e) => patch({ signerName: e.target.value })} className={INPUT_BOX} />
        </InfoField>
        <InfoField id="commit-id-no" label="Số CCCD hoặc hộ chiếu" required error={show(errors.signerIdNo)}>
          <input id="commit-id-no" type="text" autoComplete="off" maxLength={24} value={current.signerIdNo} onChange={(e) => patch({ signerIdNo: e.target.value })} className={INPUT_BOX} />
        </InfoField>
        <div className="sm:col-span-2">
          <InfoField id="commit-address" label="Địa chỉ thường trú">
            <input id="commit-address" type="text" maxLength={500} value={current.signerAddress} onChange={(e) => patch({ signerAddress: e.target.value })} className={INPUT_BOX} />
          </InfoField>
        </div>
        <InfoField id="commit-phone" label="Điện thoại">
          <input id="commit-phone" type="tel" maxLength={20} value={current.signerPhone} onChange={(e) => patch({ signerPhone: e.target.value })} className={INPUT_BOX} />
        </InfoField>
        <InfoField id="commit-date" label="Ngày ký" required error={show(errors.signedDate)}>
          <DateInput id="commit-date" value={signedDate} onChange={setSignedDate} />
        </InfoField>
      </div>

      <div className="flex flex-col gap-3 border-t border-slate-200 pt-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="info" onClick={handlePrint}>
            In 2 bản
          </Button>
          <span className="text-[13px] text-slate-600">Phòng khám giữ một bản, người bệnh giữ một bản.</span>
        </div>
        <label htmlFor="commit-received" className="flex cursor-pointer items-start gap-2.5">
          <input id="commit-received" type="checkbox" checked={received} onChange={(e) => setReceived(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-blue-600" />
          <span>
            <span className="block text-sm font-semibold text-slate-800">Đã nhận bản có chữ ký của người cam kết</span>
            <span className={`block text-[13px] ${checked && receiptMissing ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>
              {signed ? 'Đơn đã ký nên phải đánh dấu ô này mới lưu được.' : 'Chưa đánh dấu thì chưa ký được đơn “N”.'}
            </span>
          </span>
        </label>
        {((canAttach && documentsEnabled) || attachedName) && (
          <div className="flex flex-wrap items-center gap-3">
            {canAttach && documentsEnabled && (
              <>
                <input
                  ref={fileInput}
                  type="file"
                  accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
                  className="hidden"
                  aria-label="Chọn tệp bản đã ký"
                  onChange={(e) => {
                    void pickFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}>
                  {attachedName ? 'Chọn tệp khác' : 'Đính kèm bản đã ký'}
                </Button>
              </>
            )}
            {attachedName ? (
              <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-slate-800">
                <Paperclip size={15} className="shrink-0 text-slate-500" aria-hidden="true" />
                <span className="truncate">{attachedName}</span>
                <Button
                  type="button"
                  variant="secondary"
                  className="shrink-0 px-2.5 py-0.5 text-xs"
                  onClick={() => {
                    setFile(null);
                    setAttachment(null);
                  }}
                >
                  Bỏ
                </Button>
              </span>
            ) : (
              <span className="text-[13px] text-slate-600">Không bắt buộc. Lưu vào Hình ảnh &amp; Tài liệu.</span>
            )}
          </div>
        )}
        {fileError && (
          <p role="alert" className="text-xs font-semibold text-rose-700">
            {fileError}
          </p>
        )}
      </div>

      <div className="mt-1 flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button type="button" variant="secondary" onClick={onClose}>
          Huỷ
        </Button>
        <Button type="submit" loading={saving}>
          Lưu cam kết
        </Button>
      </div>
    </form>
  );
}
