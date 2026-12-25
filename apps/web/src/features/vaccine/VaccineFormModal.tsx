import { useState } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { CreateVaccineRequest } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { useVaccinationInteropEnabled } from '../vaccination-interop/vaccination-interop.queries';
import { EMPTY_VACCINE_INTEROP, VaccineInteropFields, vaccineInteropToRequest } from './VaccineInteropFields';
import { VACCINE_ADVICE_MAX, VACCINE_DISEASE_MAX, VACCINE_NAME_MAX, vaccineInputClassName } from './vaccine-form';

/**
 * "Thêm vắc-xin" (vắc-xin phòng bệnh do phòng khám tự thêm, `source = CUSTOM`). Lịch mũi và sản phẩm thêm sau ở màn chi tiết.
 * Enter để lưu (form), "Lưu và nhập tiếp" theo `.claude/docs/ui-guidelines.md` 4.7; lỗi lưu hiện ngay trong hộp, giữ nguyên dữ liệu đã nhập.
 */
export function VaccineFormModal({
  submitting,
  onCancel,
  onSubmit,
}: {
  submitting: boolean;
  onCancel: () => void;
  onSubmit: (dto: CreateVaccineRequest) => Promise<void>;
}) {
  const [name, setName] = useState('');
  const [disease, setDisease] = useState('');
  const [advice, setAdvice] = useState('');
  const interopEnabled = useVaccinationInteropEnabled();
  const [interop, setInterop] = useState(EMPTY_VACCINE_INTEROP);
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();
  const isInvalid = name.trim() === '';

  const buildRequest = (): CreateVaccineRequest => ({ name: name.trim(), disease: disease.trim() === '' ? null : disease.trim(), postVaccinationAdvice: advice.trim() === '' ? null : advice.trim(), ...vaccineInteropToRequest(interopEnabled ? interop : null) });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInvalid) return;
    if (await run(() => onSubmit(buildRequest()))) onCancel();
  }

  async function handleSaveAndContinue() {
    if (isInvalid) return;
    if (!(await run(() => onSubmit(buildRequest())))) return;
    setName('');
    setDisease('');
    setAdvice('');
    setInterop(EMPTY_VACCINE_INTEROP);
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Syringe} title="Thêm vắc-xin" onClose={onCancel} />
        <SaveFlashBanner visible={flashVisible} />
        <div className="mb-4 mt-4 grid grid-cols-1 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vaccine-name" className="text-sm font-semibold text-slate-800">
              Tên vắc-xin <span className="text-rose-500">*</span>
            </label>
            <input id="vaccine-name" autoFocus required maxLength={VACCINE_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ví dụ: Viêm gan B" className={vaccineInputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vaccine-disease" className="text-sm font-semibold text-slate-800">
              Phòng bệnh
            </label>
            <input id="vaccine-disease" maxLength={VACCINE_DISEASE_MAX} value={disease} onChange={(e) => setDisease(e.target.value)} placeholder="Ví dụ: Viêm gan B" className={vaccineInputClassName} />
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="vaccine-advice" className="text-sm font-semibold text-slate-800">
              Dặn dò sau tiêm
            </label>
            <textarea id="vaccine-advice" rows={2} maxLength={VACCINE_ADVICE_MAX} value={advice} onChange={(e) => setAdvice(e.target.value)} placeholder="In thêm dưới dặn dò chung trên phiếu xác nhận sau tiêm" className={vaccineInputClassName} />
          </div>
          {interopEnabled && <VaccineInteropFields idPrefix="vaccine" value={interop} onChange={setInterop} />}
        </div>
        <RecordFormNotice saveError={saveError} />
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          <Button type="button" variant="secondary" loading={submitting} disabled={isInvalid} onClick={handleSaveAndContinue}>
            Lưu và nhập tiếp
          </Button>
          <Button type="submit" loading={submitting} disabled={isInvalid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
