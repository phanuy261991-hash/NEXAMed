import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import type { DoseAgeUnit, DoseRuleKind } from '@nexamed/shared';
import { AGE_UNIT_OPTIONS, RULE_KIND_CARDS, type DoseRuleRow, type RuleErrors } from './dose-rule-form';

const AGE_UNIT_COMBO: ComboboxOption[] = AGE_UNIT_OPTIONS;
export const doseTextInput =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-800';
export const doseLabelClass = 'mb-1.5 block text-sm font-semibold text-slate-800';

/** Một ô số có đơn vị đứng sau (kg, mg, giờ...) và lỗi ngay dưới. */
function NumberField({
  id,
  label,
  value,
  onChange,
  unit,
  error,
  required,
  inputMode = 'decimal',
}: {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
  unit?: string;
  error?: string;
  required?: boolean;
  inputMode?: 'decimal' | 'numeric';
}) {
  return (
    <div>
      <label htmlFor={id} className={doseLabelClass}>
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode={inputMode}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          className={`${doseTextInput} ${unit ? 'pr-24' : ''} ${error ? 'border-rose-400' : ''}`}
        />
        {unit && <span className="pointer-events-none absolute right-3 top-1/2 max-w-[88px] -translate-y-1/2 truncate text-[13px] text-slate-600">{unit}</span>}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="mt-1 text-[13px] font-semibold text-rose-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** Khoảng tuổi và cân nặng của một quy tắc liều. Nơi gọi đặt trong lưới 2 cột. */
export function DoseRangeFields({ row, errors, set, ageToRequired = false }: { row: DoseRuleRow; /** Lỗi cần hiện (rỗng khi chưa bấm Lưu). */ errors: RuleErrors; set: (patch: Partial<DoseRuleRow>) => void; ageToRequired?: boolean }) {
  const ageUnitSelect = (id: string, value: DoseAgeUnit, onChange: (unit: DoseAgeUnit) => void) => (
    <Combobox id={id} value={value} onChange={(v) => onChange(v as DoseAgeUnit)} options={AGE_UNIT_COMBO} className="w-[110px] flex-none" />
  );
  return (
    <>
      <div>
        <span className={doseLabelClass} id="dose-rule-age-from-label">
          Tuổi từ
        </span>
        <div className="flex gap-2">
          <input
            aria-labelledby="dose-rule-age-from-label"
            inputMode="numeric"
            value={row.ageFromValue}
            onChange={(e) => set({ ageFromValue: e.target.value })}
            placeholder="0"
            className={`${doseTextInput} min-w-0 ${errors.ageFrom ? 'border-rose-400' : ''}`}
          />
          {ageUnitSelect('dose-rule-age-from-unit', row.ageFromUnit, (ageFromUnit) => set({ ageFromUnit }))}
        </div>
        {errors.ageFrom && (
          <p role="alert" className="mt-1 text-[13px] font-semibold text-rose-700">
            {errors.ageFrom}
          </p>
        )}
      </div>
      <div>
        <span className={doseLabelClass} id="dose-rule-age-to-label">
          Đến (không tính)
          {ageToRequired && <span className="text-rose-500"> *</span>}
        </span>
        <div className="flex gap-2">
          <input
            aria-labelledby="dose-rule-age-to-label"
            inputMode="numeric"
            value={row.ageToValue}
            onChange={(e) => set({ ageToValue: e.target.value })}
            placeholder={ageToRequired ? undefined : 'Không giới hạn'}
            className={`${doseTextInput} min-w-0 ${errors.ageTo ? 'border-rose-400' : ''}`}
          />
          {ageUnitSelect('dose-rule-age-to-unit', row.ageToUnit, (ageToUnit) => set({ ageToUnit }))}
        </div>
        {errors.ageTo && (
          <p role="alert" className="mt-1 text-[13px] font-semibold text-rose-700">
            {errors.ageTo}
          </p>
        )}
      </div>

      <NumberField id="dose-rule-weight-from" label="Cân nặng từ (tuỳ chọn)" value={row.weightFrom} onChange={(weightFrom) => set({ weightFrom })} unit="kg" error={errors.weightFrom} />
      <NumberField id="dose-rule-weight-to" label="Cân nặng đến (tuỳ chọn)" value={row.weightTo} onChange={(weightTo) => set({ weightTo })} unit="kg" error={errors.weightTo} />
      <p className="-mt-2 text-[13px] text-slate-600 sm:col-span-2">Để trống = không giới hạn.</p>
    </>
  );
}

/** Kiểu liều và các ô liều, tần suất, mức tối đa. */
export function DoseAmountFields({ row, errors, set, kindCards = RULE_KIND_CARDS }: { row: DoseRuleRow; errors: RuleErrors; set: (patch: Partial<DoseRuleRow>) => void; kindCards?: { kind: DoseRuleKind; title: string; description: string }[] }) {
  const contra = row.kind === 'CONTRAINDICATED';
  const perKg = row.kind === 'PER_KG_PER_DAY' || row.kind === 'PER_KG_PER_DOSE';
  const doseUnitText = row.kind === 'PER_KG_PER_DAY' ? 'mg/kg/ngày' : row.kind === 'PER_KG_PER_DOSE' ? 'mg/kg/lần' : 'mg/lần';
  return (
    <>
      <span className={`${doseLabelClass} mt-5`} id="dose-rule-kind-label">
        Kiểu liều
      </span>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="group" aria-labelledby="dose-rule-kind-label">
        {kindCards.map((card) => {
          const selected = row.kind === card.kind;
          return (
            <button
              key={card.kind}
              type="button"
              aria-pressed={selected}
              onClick={() => set({ kind: card.kind })}
              className={`rounded-lg border px-4 py-3 text-left transition-colors ${
                selected ? 'border-brand-teal bg-brand-teal text-white' : 'border-slate-300 bg-white text-slate-900 hover:border-blue-400 hover:bg-brand-teal-tint'
              }`}
            >
              <span className="block text-[15px] font-semibold">{card.title}</span>
              <span className={`mt-0.5 block text-[13px] ${selected ? 'text-white' : 'text-slate-600'}`}>{card.description}</span>
            </button>
          );
        })}
      </div>

      {!contra && (
        <div className="mt-5 grid grid-cols-1 gap-x-4 gap-y-4 sm:grid-cols-2">
          <NumberField id="dose-rule-dose-low" label="Liều thấp" required value={row.doseLow} onChange={(doseLow) => set({ doseLow })} unit={doseUnitText} error={errors.doseLow} />
          <NumberField id="dose-rule-dose-high" label="Liều cao" required value={row.doseHigh} onChange={(doseHigh) => set({ doseHigh })} unit={doseUnitText} error={errors.doseHigh} />
          <NumberField
            id="dose-rule-interval"
            label="Cách tối thiểu (giờ)"
            value={row.minIntervalHours}
            onChange={(minIntervalHours) => set({ minIntervalHours })}
            unit="giờ"
            inputMode="numeric"
            error={errors.minIntervalHours}
          />
          <NumberField
            id="dose-rule-doses-per-day"
            label="Tối đa lần/ngày"
            value={row.dosesPerDayMax}
            onChange={(dosesPerDayMax) => set({ dosesPerDayMax })}
            unit="lần"
            inputMode="numeric"
            error={errors.dosesPerDayMax}
          />
          <NumberField id="dose-rule-max-dose" label="Tối đa mỗi lần (tuỳ chọn, mg)" value={row.maxPerDose} onChange={(maxPerDose) => set({ maxPerDose })} unit="mg" error={errors.maxPerDose} />
          <NumberField
            id="dose-rule-max-day"
            label={`Tối đa mỗi ngày (${perKg ? 'mg/kg' : 'mg'})`}
            value={row.maxPerDay}
            onChange={(maxPerDay) => set({ maxPerDay })}
            unit={perKg ? 'mg/kg' : 'mg'}
            error={errors.maxPerDay}
          />
        </div>
      )}
    </>
  );
}
