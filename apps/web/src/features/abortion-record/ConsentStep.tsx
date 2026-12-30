import { useRef, useState } from 'react';
import type { AbortionFullView, PatientDetail } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { resolveApiUrl } from '../../shared/api/client';
import { formatDateTimeVn } from '../../shared/format/time';
import { PrintButton } from '../../shared/print/PrintButton';
import { Button } from '../../shared/ui/Button';
import { Combobox, withLegacyValueOption } from '../../shared/ui/Combobox';
import { DateTimeInput } from '../../shared/ui/DateTimeInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { useHasPermission } from '../auth/usePermission';
import { usePatientDocumentsEnabledQuery } from '../clinic/clinic.queries';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import { makeThumbnail } from '../patient-document/make-thumbnail';
import { SIGNED_COPY_ACCEPT, prepareSignedCopy } from '../patient-document/prepare-upload-file';
import { useUploadPatientDocumentMutation } from '../patient-document/patient-document.queries';
import { ABORTION_LIMITS, GUARDIAN_RELATIONS, blockersText, isGuardianComplete, nowDraft, toConsentDraft, toConsentInput, validateConsent, type ConsentDraft, type DateTimeDraft } from './abortion-view';
import { FieldError, StepSection, ToneStrip } from './step-parts';
import { Lock, StepForm, saveSection, useStepDraft, type StepContext } from './step-context';

const RELATION_OPTIONS = GUARDIAN_RELATIONS.map((r) => ({ value: r, label: r }));
type Draft = ConsentDraft & { documentIds: string[]; files: File[] };

/** Bước 3: giấy cam kết. Dưới 18 tuổi thêm người giám hộ đi cùng và đơn cam kết của người đó. */
export function ConsentStep({
  ctx,
  record,
  encounterId,
  patient,
  onPrintConsent,
  onPrintGuardian,
  onRefetch,
}: {
  ctx: StepContext;
  record: AbortionFullView;
  encounterId: string;
  patient: PatientDetail | undefined;
  onPrintConsent: () => void;
  onPrintGuardian: (guardian: ConsentDraft['guardian']) => void;
  /** Đường dẫn ảnh chỉ sống ít phút nên hỏi lại mỗi lần mở. */
  onRefetch: () => Promise<AbortionFullView['documents'] | null>;
}) {
  const { consent } = record.content;
  const minor = ctx.data.minor || (consent?.guardian ?? null) !== null;
  const [d, patch, clear] = useStepDraft<Draft>(ctx, 'CONSENT', () => {
    const base = toConsentDraft(consent);
    // Chưa ghi lần nào thì điền sẵn người thân đã có trong hồ sơ bệnh nhân, người dùng sửa lại được.
    const guardian = consent === null && minor && patient ? { ...base.guardian, fullName: patient.relativeFullName ?? '', phone: patient.relativePhone ?? '' } : base.guardian;
    return { ...base, guardian, documentIds: record.documents.map((x) => x.id), files: [] };
  });
  const upload = useUploadPatientDocumentMutation(patient?.id ?? '');
  const documentsEnabled = usePatientDocumentsEnabledQuery().data?.enabled === true;
  const canAttach = useHasPermission('patient_document', 'upload') && documentsEnabled && patient !== undefined;
  const [checked, setChecked] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const errors = checked ? validateConsent(d, minor) : {};
  const g = d.guardian;
  const setGuardian = (p: Partial<typeof g>) => patch({ guardian: { ...g, ...p } });
  const ready = d.patientSigned && (!minor || (d.guardianSigned && isGuardianComplete(g)));

  async function pickFile(picked: File | undefined) {
    if (!picked) return;
    setFileError(null);
    const prepared = await prepareSignedCopy(picked, 'Giấy cam kết');
    if ('error' in prepared) setFileError(prepared.error);
    else patch({ files: [...d.files, prepared.file] });
  }

  async function save(next: boolean) {
    setChecked(true);
    if (Object.keys(validateConsent(d, minor)).length > 0) return;
    setUploadError(null);
    let { documentIds, files } = d;
    setUploading(true);
    try {
      // Tải được tệp nào giữ tệp đó: lưu lỗi rồi bấm lại thì không tải lần hai.
      while (files.length > 0) {
        const [file, ...rest] = files as [File, ...File[]];
        const saved = await upload.mutateAsync({ file, fields: { category: 'OTHER', encounterId, restricted: true }, thumbnail: await makeThumbnail(file) });
        documentIds = [...documentIds, saved.id];
        files = rest;
        patch({ documentIds, files });
      }
    } catch (err) {
      setUploadError(describeSaveError(err));
      return;
    } finally {
      setUploading(false);
    }
    const response = await saveSection(ctx, { section: 'consent', data: toConsentInput(d, minor, documentIds) });
    if (!response) return;
    clear();
    if (next && response.record?.steps.CONSENT) ctx.goTo('PERFORM');
  }

  async function view(id: string) {
    // Mở thẻ ngay trong cú bấm để trình duyệt không chặn, có đường dẫn mới rồi mới chuyển tới ảnh.
    const tab = window.open('', '_blank');
    const url = (await onRefetch())?.find((x) => x.id === id)?.url;
    if (tab && url) tab.location.href = resolveApiUrl(url);
    else {
      tab?.close();
      setFileError(url ? 'Trình duyệt đang chặn cửa sổ mới. Cho phép rồi bấm Xem lại.' : 'Không mở được ảnh, hãy thử lại.');
    }
  }

  const busy = uploading || ctx.pending;
  const uploadButton = canAttach && !ctx.readOnly && (
    <>
      <input
        ref={fileInput}
        type="file"
        accept={SIGNED_COPY_ACCEPT}
        className="hidden"
        aria-label="Chọn ảnh bản ký"
        onChange={(e) => {
          void pickFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}>
        Tải ảnh bản ký
      </Button>
    </>
  );
  const files = (
    <>
      {record.documents
        .filter((x) => d.documentIds.includes(x.id))
        .map((x) => (
          <FileRow key={x.id} name={x.name} note={`Lưu ở Hình ảnh & Tài liệu, ${formatDateTimeVn(x.uploadedAt)}`} action="Xem" onAction={() => void view(x.id)} />
        ))}
      {d.files.map((f, i) => (
        <FileRow key={f.name + i} name={f.name} note="Bấm Lưu để tải lên" action="Bỏ" onAction={() => patch({ files: d.files.filter((x) => x !== f) })} />
      ))}
      <FieldError>{fileError ?? undefined}</FieldError>
    </>
  );
  const patientSigned = (
    <SignedRow id="ab-patient-signed" label="Người bệnh đã ký" ctx={ctx} signed={d.patientSigned} at={d.patientSignedAt} error={errors.patientSignedAt} onChange={(signed, at) => patch({ patientSigned: signed, patientSignedAt: at })} />
  );

  return (
    <StepForm
      ctx={ctx}
      onSubmit={() => void save(!minor)}
      actions={
        minor ? (
          <>
            <Button type="submit" variant="info" loading={busy}>
              Lưu
            </Button>
            <Button type="button" disabled={!ready || busy} onClick={() => void save(true)}>
              Sang thực hiện
            </Button>
          </>
        ) : (
          <Button type="submit" loading={busy}>
            Lưu, sang thực hiện
          </Button>
        )
      }
    >
      {uploadError && <SaveErrorBanner message={uploadError} />}
      {!ctx.readOnly && consent !== null && record.blockers.length > 0 && <ToneStrip tone="danger">{blockersText(record.blockers)}</ToneStrip>}
      {minor && (
        <Lock ctx={ctx}>
          <StepSection title="Người giám hộ đi cùng">
            <div className="grid gap-3 sm:grid-cols-2">
              <InputField id="ab-g-name" label="Họ và tên" required value={g.fullName} onChange={(fullName) => setGuardian({ fullName })} maxLength={ABORTION_LIMITS.shortText} />
              <Field id="ab-g-relation" label="Quan hệ" required>
                <Combobox id="ab-g-relation" value={g.relationship} options={withLegacyValueOption(RELATION_OPTIONS, g.relationship)} onChange={(relationship) => setGuardian({ relationship })} placeholder="Chọn quan hệ" disabled={ctx.readOnly} />
              </Field>
              <InputField id="ab-g-id" label="Số căn cước" required numeric value={g.idNumber} onChange={(idNumber) => setGuardian({ idNumber })} maxLength={20} />
              <InputField id="ab-g-phone" label="Số điện thoại" required numeric value={g.phone} onChange={(phone) => setGuardian({ phone })} maxLength={15} />
            </div>
            <CheckField id="ab-g-present" label="Có mặt khi tư vấn và thăm khám" checked={g.present} onChange={(present) => setGuardian({ present })} />
          </StepSection>
        </Lock>
      )}
      {minor ? (
        <StepSection title="Giấy cam kết">
          <div className="flex flex-wrap items-end gap-3">
            {patientSigned}
            <PrintTrigger documentType="ABORTION_CONSENT" label="In giấy cam kết của người bệnh" onPrint={onPrintConsent} disabled={!patient} small />
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <SignedRow id="ab-guardian-signed" label="Người giám hộ đã ký" ctx={ctx} signed={d.guardianSigned} at={d.guardianSignedAt} error={errors.guardianSignedAt} onChange={(signed, at) => patch({ guardianSigned: signed, guardianSignedAt: at })} />
            <PrintTrigger documentType="ABORTION_GUARDIAN_CONSENT" label="In đơn cam kết của người giám hộ" onPrint={() => onPrintGuardian(g)} disabled={!patient} small />
          </div>
          {uploadButton && <div>{uploadButton}</div>}
          {files}
        </StepSection>
      ) : (
        <StepSection title="Cam kết tự nguyện của người bệnh">
          <div className="flex flex-wrap gap-2.5">
            <PrintTrigger documentType="ABORTION_CONSENT" label="In giấy cam kết" onPrint={onPrintConsent} disabled={!patient} />
            {uploadButton}
          </div>
          {files}
          <div className="flex">{patientSigned}</div>
        </StepSection>
      )}
    </StepForm>
  );
}

function PrintTrigger({ documentType, label, onPrint, disabled, small }: { documentType: 'ABORTION_CONSENT' | 'ABORTION_GUARDIAN_CONSENT'; label: string; onPrint: () => void; disabled: boolean; small?: boolean }) {
  return (
    <PrintButton
      documentType={documentType}
      onPrint={onPrint}
      disabled={disabled}
      renderTrigger={({ onClick, disabled: off }) => (
        <Button type="button" variant={small ? 'secondary' : 'info'} disabled={off} onClick={onClick} aria-label={label}>
          {small ? 'In' : label}
        </Button>
      )}
    />
  );
}

/** Tích đã ký thì điền sẵn giờ hiện tại. */
function SignedRow({ id, label, ctx, signed, at, error, onChange }: { id: string; label: string; ctx: StepContext; signed: boolean; at: DateTimeDraft; error?: string; onChange: (signed: boolean, at: DateTimeDraft) => void }) {
  return (
    <Lock ctx={ctx} className="min-w-0 flex-1 basis-[440px]">
      <div className="flex flex-wrap items-start gap-x-5 gap-y-2">
        <span className="mt-6 flex h-[42px] w-[180px] items-center">
          <CheckField id={id} label={label} checked={signed} onChange={(on) => onChange(on, on && at.date === '' ? nowDraft() : at)} />
        </span>
        <Field id={`${id}-at`} label="Ký lúc" required error={error} className="w-[250px]">
          <DateTimeInput id={`${id}-at`} label="Ký lúc" value={at} onChange={(v) => onChange(signed, v)} disabled={!signed || ctx.readOnly} />
        </Field>
      </div>
    </Lock>
  );
}

function FileRow({ name, note, action, onAction }: { name: string; note: string; action: string; onAction: () => void }) {
  return (
    <div className="flex items-center gap-3 rounded-md border border-slate-200 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-slate-900">{name}</p>
        <p className="text-[13px] text-slate-600">{note}</p>
      </div>
      <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={onAction}>
        {action}
      </Button>
    </div>
  );
}
