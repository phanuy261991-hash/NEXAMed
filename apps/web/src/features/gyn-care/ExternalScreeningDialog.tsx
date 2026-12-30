import { useState } from 'react';
import { ClipboardText } from '@phosphor-icons/react';
import type { ScreeningEntry, ScreeningKind } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Textarea } from '../../shared/ui/Textarea';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { formatDay } from '../care-episode/pregnancy-view';
import { Field, InputField } from '../obgyn-history/fields';
import { useAttachedCopies } from '../patient-document/useAttachedCopies';
import { GynDialog, patientLine, type GynPatient } from './GynDialog';
import { ScreeningFields } from './ScreeningFields';
import { EMPTY_SCREENING, screeningLine, toScreeningResult } from './gyn-care-view';
import { useGynCareMutation } from './gyn-care.queries';
import { SCREENING_KINDS, SCREENING_KIND_LABELS, SCREENING_LIMITS } from './screening-model';

const METHOD_OPTIONS = SCREENING_KINDS.map((value) => ({ value, label: SCREENING_KIND_LABELS[value] }));

/** Kết quả tầm soát làm ở nơi khác. `entry` có thì sửa lần đã ghi, hoặc chỉ xem khi không có quyền ghi. */
export function ExternalScreeningDialog({ patient, entry, canUpdate, refetchEntry, onClose }: { patient: GynPatient; entry: ScreeningEntry | null; canUpdate: boolean; refetchEntry: () => Promise<ScreeningEntry | undefined>; onClose: () => void }) {
  const mutation = useGynCareMutation(patient.id);
  const { saveError, run } = useSaveAttempt();
  const today = getVietnamTodayDateString();
  const [performedOn, setPerformedOn] = useState(entry?.performedOn ?? '');
  const [place, setPlace] = useState(entry?.sourceText ?? '');
  const [method, setMethod] = useState<ScreeningKind | ''>((entry?.method as ScreeningKind | undefined) ?? '');
  const [result, setResult] = useState(entry ? { outcome: entry.outcome, hpvTypes: entry.hpvTypes } : EMPTY_SCREENING);
  const [note, setNote] = useState(entry?.note ?? '');
  const [checked, setChecked] = useState(false);
  const [removing, setRemoving] = useState(false);
  const copies = useAttachedCopies({
    patientId: patient.id,
    namePrefix: 'Kết quả tầm soát',
    category: 'PARACLINICAL',
    buttonLabel: 'Tải ảnh kết quả',
    initialIds: entry?.documents.map((d) => d.id) ?? [],
    documents: entry?.documents ?? [],
    refetch: async () => (await refetchEntry())?.documents ?? null,
  });

  const found = {
    performedOn: performedOn === '' ? 'Nhập ngày làm.' : performedOn > today ? 'Không được sau hôm nay.' : undefined,
    place: place.trim() === '' ? 'Nhập nơi làm.' : undefined,
    method: method === '' ? 'Chọn phương pháp.' : undefined,
    outcome: method !== '' && result.outcome === '' ? 'Chọn kết quả.' : undefined,
  };
  const errors: Partial<typeof found> = checked ? found : {};
  const pending = mutation.isPending || copies.uploading;

  async function handleSubmit() {
    setChecked(true);
    const value = method === '' ? null : toScreeningResult(method, result);
    if (Object.values(found).some(Boolean) || value === null) return;
    const documentIds = await copies.uploadAll();
    if (documentIds === null) return;
    const body = { ...(entry ? { version: entry.version } : {}), performedOn, place: place.trim(), result: value, note: note.trim(), documentIds };
    if (await run(() => mutation.mutateAsync({ type: 'external-screening', id: entry?.id ?? null, body }))) onClose();
  }

  return (
    <>
      <GynDialog
        nested
        icon={ClipboardText}
        title="Kết quả tầm soát nơi khác"
        subtitle={patientLine(patient)}
        pending={pending}
        onSubmit={canUpdate ? () => void handleSubmit() : undefined}
        onClose={onClose}
        footer={
          <>
            {entry && canUpdate && (
              <>
                <Button type="button" variant="danger" onClick={() => setRemoving(true)}>
                  Xoá ghi nhầm
                </Button>
                <span className="flex-1" />
              </>
            )}
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            {canUpdate && (
              <Button type="submit" loading={pending}>
                Lưu
              </Button>
            )}
          </>
        }
      >
        {saveError && <SaveErrorBanner message={saveError.conflict ? `${saveError.message} Đóng hộp rồi mở lại để lấy bản mới.` : saveError.message} />}
        <fieldset disabled={!canUpdate} className="flex min-w-0 flex-col gap-4 border-0 p-0">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="sc-on" label="Ngày làm" required error={errors.performedOn}>
              <DateInput id="sc-on" value={performedOn} onChange={setPerformedOn} disabled={!canUpdate} />
            </Field>
            <InputField id="sc-place" label="Nơi làm" required value={place} onChange={setPlace} maxLength={SCREENING_LIMITS.place} error={errors.place} />
          </div>
          <Field id="sc-method" label="Phương pháp" required error={errors.method} className="sm:w-1/2 sm:pr-1.5">
            <Combobox
              id="sc-method"
              value={method}
              options={METHOD_OPTIONS}
              onChange={(v) => {
                setMethod(v as ScreeningKind);
                setResult(EMPTY_SCREENING);
              }}
              placeholder="Chọn"
              disabled={!canUpdate}
            />
          </Field>
          {method !== '' && <ScreeningFields id="sc" method={method} value={result} onChange={setResult} disabled={!canUpdate} error={errors.outcome} />}
          <Textarea id="sc-note" label="Ghi chú" rows={2} maxLength={SCREENING_LIMITS.text} value={note} onChange={(e) => setNote(e.target.value)} />
        </fieldset>
        {canUpdate && copies.button && (
          <div className="flex flex-wrap items-center gap-3">
            {copies.button}
            <p className="text-[13px] text-slate-600">Ảnh lưu ở Hình ảnh & Tài liệu.</p>
          </div>
        )}
        {copies.rows}
      </GynDialog>
      {removing && entry && (
        <ReasonConfirmDialog
          title="Xoá kết quả ghi nhầm"
          rows={[{ label: 'Kết quả', value: screeningLine(entry), sub: `Ghi ngày ${formatDay(entry.performedOn)}` }]}
          note="Dòng này không còn hiện và không tính vào gợi ý."
          confirmLabel="Xoá"
          confirmVariant="danger"
          onConfirm={(reason) => mutation.mutateAsync({ type: 'void-screening', id: entry.id, body: { version: entry.version, reason: reason.trim() } })}
          onDone={onClose}
          onClose={() => setRemoving(false)}
        />
      )}
    </>
  );
}
