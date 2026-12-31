export const radioOptions = (labels: Record<string, string>) => Object.entries(labels).map(([value, label]) => ({ value, label }));

/** Nhãn ở trên, các lựa chọn ở dưới; `grid` xếp hai cột cho câu trả lời dài của thang EPDS. */
export function ChoiceField({ name, label, required, options, value, onChange, error, grid = false }: { name: string; label: string; required?: boolean; options: readonly { value: string; label: string }[]; value: string; onChange: (value: string) => void; error?: string; grid?: boolean }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-sm font-semibold text-slate-800">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </legend>
      <div className={`text-sm text-slate-900 ${grid ? 'grid gap-x-5 gap-y-2 sm:grid-cols-2' : 'flex flex-wrap items-center gap-x-5 gap-y-2'}`}>
        {options.map((o) => (
          <label key={o.value} className={`inline-flex cursor-pointer gap-2 ${grid ? 'items-start' : 'items-center'}`}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="size-4.5 flex-none accent-blue-600" />
            {o.label}
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
          {error}
        </p>
      )}
    </fieldset>
  );
}
