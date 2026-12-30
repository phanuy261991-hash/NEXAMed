import { useState } from 'react';
import { PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import type { DrugDoseRuleItem } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { DataTable } from '../../shared/ui/DataTable';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { InfoStrip } from '../../shared/ui/InfoStrip';
import { useHasPermission } from '../auth/usePermission';
import { activeRulesFor } from '../ingredient-dose/ingredient-dose-view';
import { useIngredientDoseRulesQuery } from '../ingredient-dose/ingredient-dose.queries';
import { IngredientDoseViewDialog } from '../ingredient-dose/IngredientDoseViewDialog';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { DoseRuleDialog } from './DoseRuleDialog';
import {
  MAX_DOSE_RULES,
  RULE_KIND_CHIP,
  describeAge,
  describeDose,
  describeFrequency,
  describeMax,
  describeWeight,
  itemFromRow,
  parsePositive,
  type DoseRuleRow,
} from './dose-rule-form';

/** Bước liều của thuốc (#334): ¼ (mặc định), ½ hoặc 0,1 — 0,1 dành cho thuốc nước tính theo mL, ô liều trên đơn nhận thêm 0,1/2,3... */
export const DOSE_STEP_OPTIONS: ComboboxOption[] = [
  { value: '0.25', label: '¼ (0,25)' },
  { value: '0.5', label: '½ (0,5)' },
  { value: '0.1', label: '0,1 (thuốc nước mL)' },
];

const textInput =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-800';

/** Bảng quy tắc liều — dùng ở form Thuốc (có sửa/xoá) và ở chi tiết thuốc (chỉ đọc, bỏ `onEdit`/`onDelete`). */
export function DoseRulesTable({ items, onEdit, onDelete }: { items: DrugDoseRuleItem[]; onEdit?: (index: number) => void; onDelete?: (index: number) => void }) {
  const editable = onEdit !== undefined || onDelete !== undefined;
  return (
    <DataTable
      entry
      minWidth={editable ? 860 : 780}
      ariaLabel="Quy tắc liều"
      rows={items}
      getRowKey={(rule) => rule.id}
      columns={[
        { key: 'label', header: 'Nhóm', cell: (rule) => <span className="break-words font-semibold">{rule.label || '—'}</span> },
        { key: 'age', header: 'Tuổi', cell: describeAge },
        { key: 'weight', header: 'Cân nặng', cell: describeWeight },
        { key: 'kind', header: 'Kiểu', align: 'center', nowrap: true, cell: (rule) => <StatusBadge tone={rule.kind === 'CONTRAINDICATED' ? 'danger' : 'info'}>{RULE_KIND_CHIP[rule.kind]}</StatusBadge> },
        { key: 'dose', header: 'Liều', cell: describeDose },
        { key: 'frequency', header: 'Số lần / cách giờ', cell: describeFrequency },
        { key: 'max', header: 'Tối đa', cell: describeMax },
        ...(editable
          ? [
              {
                key: 'actions',
                header: 'Thao tác',
                align: 'right' as const,
                nowrap: true,
                cell: (rule: DrugDoseRuleItem) => {
                  const index = items.indexOf(rule);
                  return (
                    <div className="flex justify-end gap-1.5">
                      {onEdit && <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => onEdit(index)} />}
                      {onDelete && <RowActionButton icon={Trash} label={`Xoá quy tắc ${rule.label || index + 1}`} tone="danger" onClick={() => onDelete(index)} />}
                    </div>
                  );
                },
              },
            ]
          : []),
      ]}
    />
  );
}

/**
 * Khối "Kiểm soát liều" của form Thuốc (docs/DECISIONS.md #334, mockup đã duyệt 10/12/2026): hàm lượng hoạt chất, bước liều và bảng quy tắc liều theo tuổi/cân nặng.
 * Chưa có quy tắc riêng thì trẻ dưới 16 tuổi được kiểm theo quy tắc của hoạt chất (#366), khối này báo đang theo quy tắc nào. Điều khiển từ ngoài (form cha giữ state).
 */
export function DrugDoseControlSection({
  drugName,
  ingredientNames,
  strengthMg,
  onStrengthMgChange,
  strengthPer,
  onStrengthPerChange,
  perUnitLabel,
  doseStep,
  onDoseStepChange,
  rules,
  onRulesChange,
  issues,
}: {
  drugName: string;
  /** Tên các hoạt chất đã chọn ở khối trên (chỉ đọc). */
  ingredientNames: string[];
  strengthMg: string;
  onStrengthMgChange: (text: string) => void;
  strengthPer: string;
  onStrengthPerChange: (text: string) => void;
  /** Tên đơn vị liều ("mL"/"viên"); rỗng nếu chưa chọn. */
  perUnitLabel: string;
  doseStep: string;
  onDoseStepChange: (value: string) => void;
  rules: DoseRuleRow[];
  onRulesChange: (rows: DoseRuleRow[]) => void;
  issues: string[];
}) {
  const [dialog, setDialog] = useState<{ index: number | null } | null>(null);
  const canReadIngredientRules = useHasPermission('drug_interaction', 'read');
  const ingredientRulesQuery = useIngredientDoseRulesQuery(canReadIngredientRules);
  const [viewingIngredientRules, setViewingIngredientRules] = useState(false);
  const ingredientCatalog = useReferenceCatalogQuery('ACTIVE_INGREDIENT').data?.items ?? [];
  const ingredients = ingredientNames.map((name) => ({ name, altNames: ingredientCatalog.find((c) => c.name === name)?.altNames ?? [] }));
  const ingredientRules = rules.length === 0 ? activeRulesFor(ingredientRulesQuery.data?.items ?? [], ingredients) : [];
  const mg = parsePositive(strengthMg);
  const per = parsePositive(strengthPer);
  const mgPerDoseUnit = mg !== null && per !== null ? mg / per : null;
  const strengthText = mg !== null && per !== null ? `${strengthMg.trim()} mg mỗi ${strengthPer.trim()} ${perUnitLabel || 'đơn vị liều'}` : '';
  const editing = dialog && dialog.index !== null ? (rules[dialog.index] ?? null) : null;
  const stepValue = DOSE_STEP_OPTIONS.some((o) => o.value === doseStep) ? doseStep : '0.25';

  function saveRule(row: DoseRuleRow, keepOpen: boolean) {
    if (dialog && dialog.index !== null) onRulesChange(rules.map((r, i) => (i === dialog.index ? row : r)));
    else onRulesChange([...rules, row]);
    if (!keepOpen) setDialog(null);
    else setDialog({ index: null });
  }

  return (
    <section className="relative rounded-lg border border-slate-200 p-6 pt-8" aria-label="Kiểm soát liều">
      <span className="absolute -top-3 left-4 rounded-md bg-blue-600 px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-white">Kiểm soát liều</span>

      <div className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-4">
        <div className="sm:col-span-2">
          <span className="mb-1.5 block text-sm font-semibold text-slate-800">Hoạt chất tính liều</span>
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-[15px] text-slate-800">{ingredientNames.join(' + ') || 'Chưa chọn hoạt chất ở khối trên'}</p>
        </div>
        <div>
          <label htmlFor="drug-dose-strength" className="mb-1.5 block text-sm font-semibold text-slate-800">
            Hàm lượng <span className="text-rose-500">*</span>
          </label>
          <div className="relative">
            <input id="drug-dose-strength" inputMode="decimal" value={strengthMg} onChange={(e) => onStrengthMgChange(e.target.value)} className={`${textInput} pr-12`} />
            <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-600">mg</span>
          </div>
        </div>
        <div>
          <label htmlFor="drug-dose-strength-per" className="mb-1.5 block text-sm font-semibold text-slate-800">
            Trong mỗi
          </label>
          <div className="relative">
            <input id="drug-dose-strength-per" inputMode="decimal" value={strengthPer} onChange={(e) => onStrengthPerChange(e.target.value)} className={`${textInput} ${perUnitLabel ? 'pr-14' : ''}`} />
            {perUnitLabel && <span className="pointer-events-none absolute right-3 top-1/2 max-w-[48px] -translate-y-1/2 truncate text-sm text-slate-600">{perUnitLabel}</span>}
          </div>
        </div>
        <div>
          <label htmlFor="drug-dose-step" className="mb-1.5 block text-sm font-semibold text-slate-800">
            Bước liều
          </label>
          <Combobox id="drug-dose-step" value={stepValue} onChange={onDoseStepChange} options={DOSE_STEP_OPTIONS} />
        </div>
      </div>
      <p className="mt-2.5 text-[13px] leading-relaxed text-slate-600">Hàm lượng dùng để đổi liều mg sang {perUnitLabel || 'đơn vị liều'}. Bước liều là mức làm tròn khi hệ thống gợi ý liều.</p>

      <div className="mt-5">
        <span className="block text-sm font-semibold text-slate-800">Quy tắc liều</span>
        <p className="mb-2.5 text-[13px] text-slate-600">
          {ingredientRules.length > 0 ? 'Thêm quy tắc riêng thì thuốc này không dùng quy tắc của hoạt chất nữa.' : 'Nhập theo tờ hướng dẫn sử dụng của thuốc.'}
        </p>
        {ingredientRules.length > 0 ? (
          <InfoStrip
            action={
              <Button type="button" variant="secondary" className="shrink-0 px-3 py-1 text-xs" onClick={() => setViewingIngredientRules(true)}>
                Xem quy tắc
              </Button>
            }
          >
            Thuốc này chưa có quy tắc riêng. Trẻ dưới 16 tuổi đang được kiểm theo quy tắc của hoạt chất {ingredientNames.join(' và ')}.
          </InfoStrip>
        ) : rules.length === 0 ? (
          <p className="border-y border-slate-200 px-2 py-4 text-[14px] text-slate-600">Thuốc này chưa có quy tắc liều.</p>
        ) : (
          <DoseRulesTable items={rules.map(itemFromRow)} onEdit={(index) => setDialog({ index })} onDelete={(index) => onRulesChange(rules.filter((_, i) => i !== index))} />
        )}
        {issues.map((message) => (
          <p key={message} role="alert" className="mt-2 text-[13px] font-semibold text-rose-700">
            {message}
          </p>
        ))}
        <Button type="button" variant="secondary" className="mt-3" disabled={rules.length >= MAX_DOSE_RULES} onClick={() => setDialog({ index: null })}>
          <Plus size={14} weight="bold" aria-hidden="true" />
          Thêm quy tắc riêng
        </Button>
        {rules.length >= MAX_DOSE_RULES && <p className="mt-1.5 text-xs text-slate-500">Tối đa {MAX_DOSE_RULES} quy tắc cho mỗi thuốc.</p>}
      </div>

      {viewingIngredientRules && ingredientRules.length > 0 && <IngredientDoseViewDialog rules={ingredientRules} onClose={() => setViewingIngredientRules(false)} />}
      {dialog && (
        <DoseRuleDialog
          key={dialog.index === null ? 'new' : rules[dialog.index]?.key}
          initial={editing}
          otherRules={rules.filter((_, i) => i !== dialog.index)}
          drugName={drugName}
          strengthText={strengthText}
          mgPerDoseUnit={mgPerDoseUnit}
          doseUnitLabel={perUnitLabel}
          onSave={saveRule}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
