import { useState } from 'react';
import { Pill } from '@phosphor-icons/react';
import type { CreateDrugInteractionRequest, DrugInteractionItem, DrugInteractionSeverityValue } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { SearchableCombobox } from '../../shared/ui/SearchableCombobox';
import { Textarea } from '../../shared/ui/Textarea';
import { TwoOptionToggle } from '../../shared/ui/TwoOptionToggle';
import { targetToValue, useIngredientTargets, withCurrentTarget } from './ingredient-target';

const SEVERITY_OPTIONS = [
  { value: 'CONTRAINDICATED', label: 'Chống chỉ định' },
  { value: 'CAUTION', label: 'Thận trọng' },
] as const satisfies readonly [{ value: DrugInteractionSeverityValue; label: string }, { value: DrugInteractionSeverityValue; label: string }];

export function DrugInteractionFormModal({
  mode,
  item,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  mode: 'create' | 'edit';
  item?: DrugInteractionItem;
  submitting: boolean;
  /** Người khác vừa lưu bản mới của cặp này lúc form đang mở — khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  onSubmit: (dto: CreateDrugInteractionRequest) => Promise<void>;
}) {
  const { options, toTarget, loadFailed } = useIngredientTargets();
  const [aValue, setAValue] = useState(targetToValue(item?.a));
  const [bValue, setBValue] = useState(targetToValue(item?.b));
  const [severity, setSeverity] = useState<DrugInteractionSeverityValue>(item?.severity ?? 'CAUTION');
  const [management, setManagement] = useState(item?.management ?? '');
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();

  const aOptions = withCurrentTarget(options, aValue, item?.a);
  const bOptions = withCurrentTarget(options, bValue, item?.b);
  const isInvalid = aValue === '' || bValue === '' || aValue === bValue || stale || loadFailed;

  function buildRequest(): CreateDrugInteractionRequest {
    // `mechanism`/`consequence` không có ô nhập ở mockup: bỏ trống (`undefined`) = giữ nguyên giá trị đã lưu của cặp.
    return {
      a: toTarget(aValue, item?.a),
      b: toTarget(bValue, item?.b),
      severity,
      mechanism: undefined,
      consequence: undefined,
      management: management.trim() === '' ? null : management.trim(),
    };
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isInvalid) return;
    if (await run(() => onSubmit(buildRequest()))) onCancel();
  }

  async function handleSaveAndContinue() {
    if (isInvalid) return;
    if (!(await run(() => onSubmit(buildRequest())))) return;
    setAValue('');
    setBValue('');
    setManagement('');
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4">
      <form className="w-full max-w-lg rounded-lg bg-white p-5 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Pill} title={mode === 'create' ? 'Thêm cặp tương tác' : 'Sửa cặp tương tác'} onClose={onCancel} />

        <SaveFlashBanner visible={flashVisible} />

        <div className="mb-4 mt-4 grid grid-cols-1 gap-4">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drug-interaction-a" className="text-sm font-semibold text-slate-800">
              Bên thứ nhất <span className="text-rose-500">*</span>
            </label>
            <SearchableCombobox id="drug-interaction-a" value={aValue} options={aOptions} onChange={setAValue} placeholder="Chọn hoạt chất hoặc nhóm" searchPlaceholder="Tìm hoạt chất, nhóm…" />
            <p className="text-xs text-slate-500">Chọn một hoạt chất hoặc cả một nhóm dược lý.</p>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="drug-interaction-b" className="text-sm font-semibold text-slate-800">
              Bên thứ hai <span className="text-rose-500">*</span>
            </label>
            <SearchableCombobox id="drug-interaction-b" value={bValue} options={bOptions} onChange={setBValue} placeholder="Chọn hoạt chất hoặc nhóm" searchPlaceholder="Tìm hoạt chất, nhóm…" />
            {aValue !== '' && aValue === bValue && <p className="text-xs text-rose-600">Hai bên của cặp phải khác nhau.</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-slate-800">
              Mức <span className="text-rose-500">*</span>
            </span>
            <div>
              <TwoOptionToggle options={SEVERITY_OPTIONS} value={severity} onChange={(next) => setSeverity(next ?? severity)} />
            </div>
          </div>
          <Textarea id="drug-interaction-management" label="Khuyến cáo" rows={3} maxLength={2000} placeholder="Ví dụ: Theo dõi huyết áp, chức năng thận." value={management} onChange={(e) => setManagement(e.target.value)} />
        </div>

        {loadFailed && <p className="mb-3 text-sm text-rose-600">Không tải được danh mục hoạt chất. Đóng hộp này rồi mở lại.</p>}
        <RecordFormNotice stale={stale} saveError={saveError} onReload={mode === 'edit' ? onReload : undefined} />

        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          {mode === 'create' && (
            <Button type="button" variant="secondary" loading={submitting} disabled={isInvalid} onClick={handleSaveAndContinue}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={isInvalid}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
