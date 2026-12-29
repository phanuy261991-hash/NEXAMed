import { useState } from 'react';
import { Pill } from '@phosphor-icons/react';
import type { CreatePregnancyDrugRuleRequest, PregnancyDrugRuleItem } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { SearchableCombobox } from '../../shared/ui/SearchableCombobox';
import { Textarea } from '../../shared/ui/Textarea';
import { targetToValue, useIngredientTargets, withCurrentTarget } from '../drug-interaction/ingredient-target';
import { Field, InputField } from '../obgyn-history/fields';
import { LEVEL_LABEL, RULE_STAGES, type RuleLevel, type RuleStageKey } from './pregnancy-drug-view';

const LEVELS: { value: RuleLevel; label: string }[] = [
  { value: null, label: 'Không khai' },
  { value: 'CAUTION', label: LEVEL_LABEL.CAUTION },
  { value: 'CONTRAINDICATED', label: LEVEL_LABEL.CONTRAINDICATED },
];
const TEXT_MAX = 2000;
type Levels = Record<RuleStageKey, RuleLevel>;
const NO_LEVELS: Levels = { trimester1: null, trimester2: null, trimester3: null, breastfeeding: null };

/** Thêm hoặc sửa quy tắc của phòng khám. */
export function PregnancyDrugFormModal({
  item,
  submitting,
  stale,
  onReload,
  onCancel,
  onSubmit,
}: {
  item?: PregnancyDrugRuleItem;
  submitting: boolean;
  /** Người khác vừa lưu bản mới lúc hộp đang mở: khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
  onSubmit: (dto: CreatePregnancyDrugRuleRequest) => Promise<void>;
}) {
  const { options, toTarget, loadFailed } = useIngredientTargets();
  const [target, setTarget] = useState(targetToValue(item));
  const [levels, setLevels] = useState<Levels>(item ? { trimester1: item.trimester1, trimester2: item.trimester2, trimester3: item.trimester3, breastfeeding: item.breastfeeding } : NO_LEVELS);
  const [reason, setReason] = useState(item?.reason ?? '');
  const [alternative, setAlternative] = useState(item?.alternative ?? '');
  const [source, setSource] = useState(item?.source ?? '');
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();

  const isInvalid = target === '' || source.trim() === '' || Object.values(levels).every((l) => l === null) || stale || loadFailed;

  function save(): Promise<boolean> {
    return run(() => onSubmit({ ...toTarget(target, item), ...levels, reason: reason.trim() || null, alternative: alternative.trim() || null, source: source.trim() }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isInvalid && (await save())) onCancel();
  }

  /** Giữ lại Nguồn: thường nhập nhiều dòng từ cùng một tài liệu. */
  async function handleSaveAndContinue() {
    if (isInvalid || !(await save())) return;
    setTarget('');
    setLevels(NO_LEVELS);
    setReason('');
    setAlternative('');
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={item ? 'Sửa quy tắc' : 'Thêm quy tắc'}>
      <form className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Pill} title={item ? 'Sửa quy tắc' : 'Thêm quy tắc'} subtitle="Quy tắc của phòng khám" onClose={onCancel} />
        <SaveFlashBanner visible={flashVisible} />

        <div className="flex flex-col gap-4">
          <Field id="pregnancy-drug-target" label="Hoạt chất hoặc nhóm" required>
            <SearchableCombobox id="pregnancy-drug-target" value={target} options={withCurrentTarget(options, target, item)} onChange={setTarget} placeholder="Chọn hoạt chất hoặc nhóm" searchPlaceholder="Tìm hoạt chất, nhóm" />
          </Field>
          <div>
            <p className="mb-1.5 text-sm font-semibold text-slate-800">
              Mức <span className="text-rose-500">*</span>
            </p>
            {RULE_STAGES.map((stage) => (
              <fieldset key={stage.key} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-slate-200 py-2 text-sm text-slate-900">
                <legend className="sr-only">{stage.range}</legend>
                <span className="w-60 font-semibold text-slate-800" aria-hidden="true">
                  {stage.range}
                </span>
                {LEVELS.map((l) => (
                  <label key={l.label} className="inline-flex cursor-pointer items-center gap-2">
                    <input type="radio" name={`level-${stage.key}`} checked={levels[stage.key] === l.value} onChange={() => setLevels((prev) => ({ ...prev, [stage.key]: l.value }))} className="size-4.5 accent-blue-600" />
                    {l.label}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
          <Textarea id="pregnancy-drug-reason" label="Lý do" rows={2} maxLength={TEXT_MAX} value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <InputField id="pregnancy-drug-alternative" label="Thay bằng" maxLength={TEXT_MAX} value={alternative} onChange={setAlternative} />
            <InputField id="pregnancy-drug-source" label="Nguồn" required maxLength={TEXT_MAX} value={source} onChange={setSource} />
          </div>
        </div>

        <div className="mt-4">
          {loadFailed && <p className="mb-3 text-sm text-rose-600">Không tải được danh mục hoạt chất. Đóng hộp này rồi mở lại.</p>}
          <RecordFormNotice stale={stale} saveError={saveError} onReload={item ? onReload : undefined} />
        </div>
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          {!item && (
            <Button type="button" variant="secondary" loading={submitting} disabled={isInvalid} onClick={() => void handleSaveAndContinue()}>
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
