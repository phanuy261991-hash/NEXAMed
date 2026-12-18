import { useState, type FormEvent } from 'react';
import { NotePencil } from '@phosphor-icons/react';
import type { GetVaccinationBookResponse } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { EMPTY_EXTERNAL_DOSE, ExternalDoseFields, externalDoseIssues, type ExternalDoseValue } from './ExternalDoseFields';
import { useCreateExternalVaccinationMutation } from './vaccination-record.queries';

/**
 * "Ghi mũi đã tiêm nơi khác" (docs/DECISIONS.md #341 lát 4c): dòng sổ đã ký, khoá sau khi lưu (sửa = đính chính có lý do). Quyền "Ghi sổ tiêm". Lỗi giữ nguyên dữ liệu đang nhập.
 */
export function ExternalVaccinationDialog({
  patientId,
  patientName,
  dob,
  vaccines,
  onClose,
}: {
  patientId: string;
  patientName: string;
  dob: string | null;
  vaccines: GetVaccinationBookResponse['vaccines'];
  onClose: () => void;
}) {
  const mutation = useCreateExternalVaccinationMutation(patientId);
  const { saveError, run } = useSaveAttempt();
  const [value, setValue] = useState<ExternalDoseValue>(EMPTY_EXTERNAL_DOSE);
  const [showIssues, setShowIssues] = useState(false);
  const issues = externalDoseIssues(value, dob);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setShowIssues(true);
    if (Object.values(issues).some(Boolean)) return;
    const ok = await run(() =>
      mutation.mutateAsync({ vaccineId: value.vaccineId, doseNo: Number(value.doseNo), administeredDate: value.administeredDate, place: value.place.trim(), note: value.note.trim() || undefined }),
    );
    if (ok) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4 pt-16" role="dialog" aria-modal="true" aria-label="Ghi mũi đã tiêm nơi khác">
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="w-full max-w-[680px] rounded-xl bg-white p-6 shadow-xl">
        <ModalHeader icon={NotePencil} title={`Ghi mũi đã tiêm nơi khác · ${patientName}`} onClose={onClose} />
        <ExternalDoseFields idPrefix="vx-ext" value={value} onChange={setValue} vaccines={vaccines} issues={showIssues ? issues : {}} />
        <p className="mt-4 text-[13px] text-slate-500">Không lô, không sản phẩm, không tính tiền, không trừ kho; lưu xong chỉ sửa bằng đính chính có lý do.</p>
        <div className="mt-2">
          <RecordFormNotice saveError={saveError} />
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Ghi vào sổ
          </Button>
        </div>
      </form>
    </div>
  );
}
