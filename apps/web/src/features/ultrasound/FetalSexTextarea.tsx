import { FETAL_SEX_NOTICE, findFetalSexWords } from './ultrasound-model';

/** Ô chữ của kết quả về thai: tô đỏ đúng chữ chỉ giới tính. Chữ hiện ở lớp nền cùng cỡ, ô gõ trong suốt nằm trên; ô tự cao theo nội dung nên hai lớp luôn trùng nhau. */
export function FetalSexTextarea({
  id,
  label,
  required,
  hideLabel = false,
  rows,
  value,
  disabled,
  readOnly,
  maxLength,
  placeholder,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  required?: boolean;
  hideLabel?: boolean;
  rows: number;
  value: string;
  disabled?: boolean;
  readOnly?: boolean;
  maxLength?: number;
  placeholder?: string;
  /** `false` = kết quả không nói về thai, không dò chữ. */
  checked: boolean;
  onChange: (value: string) => void;
}) {
  const shown = value.normalize('NFC');
  const ranges = checked ? findFetalSexWords(shown) : [];
  const flagged = ranges.length > 0;
  const boxClass = 'col-start-1 row-start-1 w-full whitespace-pre-wrap break-words rounded-md border px-3 py-2 text-[15px] font-normal leading-normal [overflow-wrap:anywhere]';
  return (
    <div className="relative min-w-0">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'mb-1 block text-sm font-semibold text-slate-800'}>
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </label>
      <div className="grid">
        <div aria-hidden="true" className={`${boxClass} border-transparent ${flagged ? 'text-slate-900' : 'invisible'} ${disabled ? 'bg-slate-50' : 'bg-white'}`} style={{ minHeight: `${rows * 1.5 + 1.2}em` }}>
          {ranges.map((r, i) => (
            <span key={r.start}>
              {shown.slice(ranges[i - 1]?.end ?? 0, r.start)}
              <mark className="rounded-sm bg-rose-200 text-rose-800">{shown.slice(r.start, r.end)}</mark>
            </span>
          ))}
          {/* Dòng cuối rỗng vẫn phải chiếm chỗ. */}
          {`${shown.slice(ranges.at(-1)?.end ?? 0)}\u200b`}
        </div>
        <textarea
          id={id}
          required={required}
          disabled={disabled}
          readOnly={readOnly}
          maxLength={maxLength}
          placeholder={placeholder}
          value={value}
          aria-invalid={flagged || undefined}
          aria-describedby={flagged ? `${id}-sex` : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={`${boxClass} h-full resize-none overflow-hidden focus:outline-none focus:ring-2 ${
            flagged ? 'border-rose-400 bg-transparent text-transparent caret-slate-900 focus:border-rose-500 focus:ring-rose-500/20' : 'border-slate-300 text-slate-900 read-only:bg-slate-50 focus:border-blue-500 focus:ring-blue-500/20 disabled:bg-slate-50'
          }`}
        />
      </div>
      {flagged && (
        <p id={`${id}-sex`} role="alert" className="mt-1 text-xs font-medium text-rose-600">
          {FETAL_SEX_NOTICE}
        </p>
      )}
    </div>
  );
}
