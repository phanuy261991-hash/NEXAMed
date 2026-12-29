import type { DatingMethod } from '@nexamed/shared';
import { Combobox } from '../../shared/ui/Combobox';
import { DateInput } from '../../shared/ui/DateInput';
import { Field } from '../obgyn-history/fields';
import { DATING_DATE_LABELS, DATING_METHOD_LABELS, formatDay, formatGestationalAge, type DatingFormState, type DatingFormValues } from './pregnancy-view';

const METHOD_OPTIONS = Object.entries(DATING_METHOD_LABELS).map(([value, label]) => ({ value, label }));

/** Cách tính ngày dự sinh và các ô của cách đó. Dùng ở hộp Mở hồ sơ và Cập nhật thai kỳ. */
export function DatingFields({ value, onMethodChange, onChange, errors, required, allowUnknown }: { value: DatingFormValues; onMethodChange: (method: DatingMethod) => void; onChange: (patch: Partial<DatingFormValues>) => void; errors: DatingFormState['errors']; required?: boolean; allowUnknown: boolean }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <Field id="dating-method" label="Tính ngày dự sinh theo" required={required} className="min-w-[190px] flex-1">
        <Combobox id="dating-method" value={value.method} onChange={(v) => v !== '' && onMethodChange(v as DatingMethod)} options={allowUnknown ? METHOD_OPTIONS : METHOD_OPTIONS.filter((o) => o.value !== 'UNKNOWN')} />
      </Field>
      {value.method !== 'UNKNOWN' && (
        <Field id="dating-on" label={DATING_DATE_LABELS[value.method]} required={required} error={errors.referenceOn} className="w-44 flex-none">
          <DateInput id="dating-on" value={value.referenceOn} onChange={(referenceOn) => onChange({ referenceOn })} />
        </Field>
      )}
      {value.method === 'ULTRASOUND' && (
        <Field id="dating-weeks" label="Tuổi thai lúc đó" required={required} error={errors.weeks} className="w-56 flex-none">
          <div className="grid grid-cols-2 gap-2">
            <UnitInput id="dating-weeks" unit="tuần" value={value.weeks} onChange={(weeks) => onChange({ weeks })} />
            <UnitInput id="dating-days" unit="ngày" ariaLabel="Số ngày lẻ" value={value.days} onChange={(days) => onChange({ days })} />
          </div>
        </Field>
      )}
      {value.method === 'EMBRYO_TRANSFER' && (
        <Field id="dating-embryo" label="Tuổi phôi" required={required} className="w-32 flex-none">
          <Combobox id="dating-embryo" value={value.embryoDay} onChange={(v) => v !== '' && onChange({ embryoDay: v })} options={[{ value: '3', label: 'Ngày 3' }, { value: '5', label: 'Ngày 5' }]} />
        </Field>
      )}
    </div>
  );
}

export function UnitInput({ id, unit, ariaLabel, value, onChange }: { id: string; unit: string; ariaLabel?: string; value: string; onChange: (value: string) => void }) {
  return (
    <div className="relative">
      <input
        id={id}
        aria-label={ariaLabel}
        inputMode="numeric"
        autoComplete="off"
        maxLength={2}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-slate-300 py-2 pl-3 pr-12 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">{unit}</span>
    </div>
  );
}

/** Khung kết quả: tuổi thai và ngày dự sinh vừa tính. */
export function DatingResult({ ageLabel, days, dueDate }: { ageLabel: string; days: number | null; dueDate: string | null }) {
  return (
    <dl aria-live="polite" className="flex flex-wrap gap-x-10 gap-y-2 rounded-md border border-blue-200 bg-blue-50 px-4 py-3">
      {(
        [
          [ageLabel, days === null ? 'Chưa rõ' : formatGestationalAge(days)],
          ['Ngày dự sinh', dueDate === null ? 'Chưa rõ' : formatDay(dueDate)],
        ] as const
      ).map(([label, text]) => (
        <div key={label}>
          <dt className="text-[13px] text-slate-600">{label}</dt>
          <dd className="text-[17px] font-semibold tabular-nums text-slate-900">{text}</dd>
        </div>
      ))}
    </dl>
  );
}
