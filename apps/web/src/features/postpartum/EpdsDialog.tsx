import { useRef, useState } from 'react';
import { Heart } from '@phosphor-icons/react';
import type { PostpartumScreening, PostpartumScreeningResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { FieldError, ToneStrip } from '../abortion-record/step-parts';
import { useHasPermission } from '../auth/usePermission';
import { GynDialog } from '../gyn-care/GynDialog';
import { Field, InputField } from '../obgyn-history/fields';
import { makeThumbnail } from '../patient-document/make-thumbnail';
import { useUploadPatientDocumentMutation } from '../patient-document/patient-document.queries';
import { SIGNED_COPY_ACCEPT, prepareSignedCopy } from '../patient-document/prepare-upload-file';
import { ChoiceField } from './ChoiceField';
import { usePostpartumPaper } from './PostpartumPaper';
import { EPDS_PROMPT, EPDS_QUESTIONS, epdsScore } from './postpartum-model';
import { useReloadPostpartumExam, useSavePostpartumScreeningMutation } from './postpartum.queries';
import { epdsDraft, epdsResult, epdsResultLine, epdsTotalErrors, knownItem10, screeningBody, type Mood } from './screening-draft';

const MODES = [
  { id: 'answers', label: 'Trả lời từng câu' },
  { id: 'total', label: 'Nhập tổng điểm từ bản giấy' },
] as const;
const NOT_DIAGNOSIS = 'Đây là sàng lọc, không phải chẩn đoán.';

export interface EpdsPatient {
  id: string;
  fullName: string;
  patientCode: string;
}

/** Thang EPDS: trả lời từng câu hoặc nhập tổng điểm từ tờ giấy. Câu 10 có điểm thì phải chọn bác sĩ được báo, dù tổng điểm thấp. */
export function EpdsDialog({ encounterId, patient, subtitle, doctorId, screening, mood, onClose }: { encounterId: string; patient: EpdsPatient; subtitle: string; /** Bác sĩ của lượt khám, chọn sẵn khi phải báo. */ doctorId: string | null; screening: PostpartumScreeningResponse; mood: Mood; onClose: () => void }) {
  const { item, thresholds, doctors } = screening;
  const mutation = useSavePostpartumScreeningMutation(encounterId);
  const reload = useReloadPostpartumExam(encounterId);
  const upload = useUploadPatientDocumentMutation(patient.id);
  const canAttach = useHasPermission('patient_document', 'create');
  const { saveError, run } = useSaveAttempt();
  const paper = usePostpartumPaper();
  const fileInput = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState(() => epdsDraft(item?.epds));
  const [documentId, setDocumentId] = useState(item?.epds?.documentId ?? null);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [notified, setNotified] = useState(item?.notifiedDoctor?.id ?? (doctors.some((d) => d.id === doctorId) ? doctorId! : ''));
  const [checked, setChecked] = useState(false);

  const result = epdsResult(draft);
  const urgent = knownItem10(draft) > 0;
  const errors = draft.mode === 'total' && checked ? epdsTotalErrors(draft) : {};
  const answered = draft.picks.filter((p) => p !== null).length;
  const blocked = result === null ? (draft.mode === 'answers' ? `Trả lời đủ mười câu, còn ${draft.picks.length - answered} câu.` : 'Sửa các ô báo đỏ rồi lưu lại.') : urgent && notified === '' ? 'Chọn bác sĩ được báo.' : null;
  const line = result && epdsResultLine(result.total, thresholds);
  const busy = mutation.isPending || upload.isPending;

  async function pickFile(picked: File | undefined) {
    if (!picked) return;
    setFileError(null);
    const prepared = await prepareSignedCopy(picked, 'Tờ trả lời EPDS');
    if ('error' in prepared) setFileError(prepared.error);
    else setFile(prepared.file);
  }

  async function handleSubmit() {
    setChecked(true);
    if (blocked || !result || busy) return;
    const saved = await run(async () => {
      let document = documentId;
      if (file) {
        // Tải xong thì giữ mã: lưu điểm lỗi rồi bấm lại không tải ảnh lần hai.
        document = (await upload.mutateAsync({ file, fields: { category: 'OTHER', encounterId, restricted: true }, thumbnail: await makeThumbnail(file) })).id;
        setDocumentId(document);
        setFile(null);
      }
      return mutation.mutateAsync(screeningBody(item, mood, { input: { ...result, documentId: document }, notifiedDoctorId: urgent ? notified : null }));
    });
    if (saved) onClose();
  }

  return (
    <>
      <GynDialog
        nested
        width="xl"
        icon={Heart}
        title="Thang EPDS"
        subtitle={subtitle}
        pending={busy}
        onSubmit={() => void handleSubmit()}
        onClose={onClose}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            <Button type="button" variant="secondary" onClick={() => paper.print({ kind: 'epds', patient })}>
              In bản giấy
            </Button>
            <Button type="submit" variant={urgent ? 'danger' : undefined} loading={busy}>
              {urgent ? 'Lưu và báo bác sĩ' : 'Lưu'}
            </Button>
          </>
        }
      >
        {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void reload().then(onClose, () => undefined) : undefined} />}
        {checked && blocked && !saveError && <SaveErrorBanner message={blocked} />}
        <div>
          <SegmentedToggle items={MODES} value={draft.mode} onChange={(mode) => setDraft((d) => ({ ...d, mode }))} ariaLabel="Cách nhập" />
        </div>
        {draft.mode === 'answers' ? (
          <>
            <p className="text-sm text-slate-700">{EPDS_PROMPT}</p>
            {EPDS_QUESTIONS.map((q, i) => (
              <div key={q.text} className="border-t border-slate-200 pt-3">
                <ChoiceField
                  grid
                  name={`epds-${i + 1}`}
                  label={`${i + 1}. ${q.text}`}
                  options={q.options.map((label, o) => ({ value: String(o), label }))}
                  value={draft.picks[i] === null ? '' : String(draft.picks[i])}
                  onChange={(v) => setDraft((d) => ({ ...d, picks: d.picks.map((p, j) => (j === i ? Number(v) : p)) }))}
                  error={checked && draft.picks[i] === null ? 'Chưa trả lời.' : undefined}
                />
              </div>
            ))}
          </>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <InputField id="epds-total" label="Tổng điểm (0 đến 30)" required numeric autoFocus value={draft.total} onChange={(total) => setDraft((d) => ({ ...d, total }))} error={errors.total} />
            <InputField id="epds-item10" label="Điểm câu 10 (0 đến 3)" required numeric value={draft.item10} onChange={(item10) => setDraft((d) => ({ ...d, item10 }))} error={errors.item10} />
          </div>
        )}
        {line && <ToneStrip tone={line.tone}>{line.text}</ToneStrip>}
        {urgent && (
          <>
            <ToneStrip tone="danger">Có ý nghĩ tự làm hại bản thân. Không để người bệnh ở một mình, báo bác sĩ ngay.</ToneStrip>
            <Field id="epds-doctor" label="Báo cho bác sĩ" required error={checked && notified === '' ? 'Chọn bác sĩ được báo.' : undefined}>
              <Combobox id="epds-doctor" floating value={notified} options={doctors.map((d) => ({ value: d.id, label: d.name }))} onChange={setNotified} placeholder="Chọn bác sĩ" />
              <p className="mt-1 text-[13px] text-slate-600">
                {notified !== '' && doctorId !== null && notified !== doctorId ? 'Bác sĩ này không phụ trách lượt khám nên không thấy ở hàng đợi, hãy gọi trực tiếp.' : 'Hàng đợi của bác sĩ hiện nhãn "Cần gặp ngay".'} Bác sĩ phải ghi hướng xử trí mới hoàn tất khám được.
              </p>
            </Field>
          </>
        )}
        {draft.mode === 'total' && canAttach && (
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-800">Ảnh tờ trả lời</p>
            <input
              ref={fileInput}
              type="file"
              accept={SIGNED_COPY_ACCEPT}
              className="hidden"
              aria-label="Chọn ảnh tờ trả lời"
              onChange={(e) => {
                void pickFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <div className="flex flex-wrap items-center gap-3 text-sm text-slate-800">
              <Button type="button" variant="secondary" onClick={() => fileInput.current?.click()}>
                {file || documentId ? 'Đổi ảnh' : 'Tải ảnh lên'}
              </Button>
              <span className="min-w-0 [overflow-wrap:anywhere]">{file?.name ?? (documentId ? 'Đã có ảnh' : 'Chưa có ảnh')}</span>
            </div>
            <FieldError>{fileError ?? undefined}</FieldError>
            <p className="mt-1.5 text-[13px] text-slate-600">Ảnh lưu ở Hình ảnh & Tài liệu, hạn chế người xem.</p>
          </div>
        )}
        <p className="text-[13px] text-slate-600">{NOT_DIAGNOSIS}</p>
      </GynDialog>
      {paper.sheet}
    </>
  );
}

/** Xem lại câu trả lời khi không còn sửa được. */
export function EpdsAnswersDialog({ subtitle, epds, thresholds, onClose }: { subtitle: string; epds: NonNullable<PostpartumScreening['epds']>; thresholds: PostpartumScreeningResponse['thresholds']; onClose: () => void }) {
  const line = epdsResultLine(epds.total, thresholds);
  return (
    <GynDialog
      nested
      width="lg"
      icon={Heart}
      title="Thang EPDS"
      subtitle={subtitle}
      onClose={onClose}
      footer={
        <Button type="button" variant="secondary" onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <ToneStrip tone={line.tone}>{line.text}</ToneStrip>
      {epds.answers ? (
        <ol className="divide-y divide-slate-100 text-sm">
          {EPDS_QUESTIONS.map((q, i) => (
            <li key={q.text} className="grid gap-x-4 py-2 sm:grid-cols-[minmax(0,1fr)_260px_60px]">
              <span className="text-slate-700">{`${i + 1}. ${q.text}`}</span>
              <span className="font-semibold text-slate-900">{q.options[epdsScore(i, epds.answers![i]!)]}</span>
              <span className={`tabular-nums sm:text-right ${i === 9 && epds.item10 > 0 ? 'font-semibold text-rose-700' : 'text-slate-600'}`}>{epds.answers![i]} điểm</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-slate-800">Nhập tổng điểm từ bản giấy, câu 10 được {epds.item10} điểm.</p>
      )}
      {epds.documentId && <p className="text-[13px] text-slate-600">Ảnh tờ trả lời ở Hình ảnh & Tài liệu.</p>}
      <p className="text-[13px] text-slate-600">{NOT_DIAGNOSIS}</p>
    </GynDialog>
  );
}
