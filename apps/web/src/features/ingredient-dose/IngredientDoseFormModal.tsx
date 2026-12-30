import { useMemo, useState, type FormEvent } from 'react';
import { Scales } from '@phosphor-icons/react';
import type { CreateIngredientDoseRuleRequest, IngredientDoseRuleItem } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { MultiSelectCombobox } from '../../shared/ui/MultiSelectCombobox';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import type { RuleFormProps } from '../default-rule/DefaultRuleCatalogPane';
import { newDoseRuleRow, type DoseRuleRow } from '../drug/dose-rule-form';
import { DoseAmountFields, DoseRangeFields } from '../drug/DoseRuleFields';
import { Field, InputField } from '../obgyn-history/fields';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { formErrors, formFromItem, KIND_CARDS, requestOf, withNames } from './ingredient-dose-view';

const SOURCE_MAX = 2000;

/** Thêm hoặc sửa quy tắc liều trẻ em của phòng khám. */
export function IngredientDoseFormModal({ item, submitting, stale, onReload, onCancel, onSubmit }: RuleFormProps<IngredientDoseRuleItem> & { submitting: boolean; onSubmit: (dto: CreateIngredientDoseRuleRequest) => Promise<void> }) {
  const ingredients = useReferenceCatalogQuery('ACTIVE_INGREDIENT');
  const [form, setForm] = useState(() => formFromItem(item));
  const [attempted, setAttempted] = useState(false);
  const { flashVisible, triggerFlash } = useSaveFlash();
  const { saveError, run } = useSaveAttempt();

  // Hoạt chất đã ẩn khỏi danh mục sau khi lưu quy tắc vẫn phải hiện đúng trong ô chọn.
  const options = useMemo(() => [...new Set([...(item?.names ?? []), ...(ingredients.data?.items ?? []).map((i) => i.name)])].map((name) => ({ value: name, label: name })), [ingredients.data, item]);
  const errors = formErrors(form);
  const shown = attempted ? errors : null;
  const setRow = (patch: Partial<DoseRuleRow>) => setForm((f) => ({ ...f, row: { ...f.row, ...patch } }));
  const title = item ? 'Sửa quy tắc liều trẻ em' : 'Thêm quy tắc liều trẻ em';

  async function save(): Promise<boolean> {
    setAttempted(true);
    return errors === null && !stale && run(() => onSubmit(requestOf(form, item)));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (await save()) onCancel();
  }

  /** Giữ hoạt chất và nguồn, tuổi nối tiếp dòng vừa lưu: thường nhập nhiều khoảng tuổi của cùng một hoạt chất. */
  async function handleSaveAndContinue() {
    if (!(await save())) return;
    setForm((f) => ({ ...f, row: newDoseRuleRow({ ageFromValue: f.row.ageToValue, ageFromUnit: f.row.ageToUnit, kind: f.row.kind }) }));
    setAttempted(false);
    triggerFlash();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <form className="flex max-h-[92vh] w-full max-w-[720px] flex-col overflow-hidden rounded-lg bg-white shadow-xl" onSubmit={handleSubmit}>
        <div className="flex-none px-6 pt-5">
          <ModalHeader icon={Scales} title={title} subtitle="Quy tắc của phòng khám" onClose={onCancel} />
          <SaveFlashBanner visible={flashVisible} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field id="ingredient-dose-names" label="Hoạt chất" required error={shown?.names} className="sm:col-span-2">
              <MultiSelectCombobox id="ingredient-dose-names" values={form.names} options={options} onChange={(names) => setForm((f) => withNames(f, names))} placeholder="Chọn hoạt chất" searchPlaceholder="Tìm hoạt chất" />
            </Field>
            {form.names.length > 1 && (
              <Field id="ingredient-dose-basis" label="Tính liều theo" required error={shown?.basisName} className="sm:col-span-2">
                <Combobox id="ingredient-dose-basis" value={form.basisName} onChange={(basisName) => setForm((f) => ({ ...f, basisName }))} options={form.names.map((name) => ({ value: name, label: name }))} placeholder="Chọn hoạt chất" />
                <p className="mt-1.5 text-[13px] text-slate-600">Chỉ áp cho thuốc có đúng các hoạt chất này.</p>
              </Field>
            )}
            <DoseRangeFields row={form.row} errors={shown?.row ?? {}} set={setRow} ageToRequired />
          </div>
          <DoseAmountFields row={form.row} errors={shown?.row ?? {}} set={setRow} kindCards={KIND_CARDS} />
          <InputField id="ingredient-dose-source" label="Nguồn" required maxLength={SOURCE_MAX} value={form.source} onChange={(source) => setForm((f) => ({ ...f, source }))} error={shown?.source} className="mt-4" />
          <div className="mt-4 empty:hidden">
            {ingredients.isError && <p className="mb-3 text-sm text-rose-600">Không tải được danh mục hoạt chất. Đóng hộp này rồi mở lại.</p>}
            <RecordFormNotice stale={stale} saveError={saveError} onReload={item ? onReload : undefined} />
          </div>
        </div>
        <div className="flex flex-none justify-end gap-2 border-t border-slate-200 px-6 py-3">
          <Button type="button" variant="secondary" onClick={onCancel}>
            Huỷ
          </Button>
          {!item && (
            <Button type="button" variant="secondary" loading={submitting} onClick={() => void handleSaveAndContinue()}>
              Lưu và nhập tiếp
            </Button>
          )}
          <Button type="submit" loading={submitting} disabled={stale}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
