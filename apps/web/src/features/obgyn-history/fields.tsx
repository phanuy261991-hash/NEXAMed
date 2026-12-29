import type { ReactNode } from 'react';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50 disabled:text-slate-600';
const invalidClassName = 'border-rose-400 focus:border-rose-500 focus:ring-rose-500/20';

export function Field({ id, label, required, error, className, children }: { id: string; label: ReactNode; required?: boolean; error?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`min-w-0 ${className ?? ''}`}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-slate-800">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      {children}
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </div>
  );
}

/** Ô chữ hoặc số có nhãn, đơn vị ở cuối ô và lỗi ngay dưới. */
export function InputField({
  id,
  label,
  value,
  onChange,
  suffix,
  numeric = false,
  required,
  error,
  className,
  disabled,
  autoFocus,
  maxLength,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (value: string) => void;
  suffix?: string;
  numeric?: boolean;
  required?: boolean;
  error?: string;
  className?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  maxLength?: number;
}) {
  return (
    <Field id={id} label={label} required={required} error={error} className={className}>
      <div className="relative">
        <input
          id={id}
          inputMode={numeric ? 'numeric' : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          disabled={disabled}
          maxLength={maxLength}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClassName} ${suffix ? (suffix.length > 4 ? 'pr-20' : 'pr-12') : ''} ${error ? invalidClassName : ''}`}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">{suffix}</span>}
      </div>
    </Field>
  );
}

export function CheckField({ id, label, checked, onChange, disabled }: { id: string; label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <label htmlFor={id} className={`inline-flex items-center gap-2 text-sm font-semibold text-slate-800 ${disabled ? '' : 'cursor-pointer'}`}>
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 accent-blue-600" />
      {label}
    </label>
  );
}

export const optionsOf = (labels: Record<string, string>, empty = 'Chưa rõ') => [{ value: '', label: empty }, ...Object.entries(labels).map(([value, label]) => ({ value, label }))];
