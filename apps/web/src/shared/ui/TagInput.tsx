import { useState, type KeyboardEvent } from 'react';
import { X } from '@phosphor-icons/react';

/**
 * Ô nhập danh sách tên ngắn dạng thẻ: gõ rồi bấm Enter (hoặc dấu phẩy) để thêm, bấm ✕ để bỏ, Backspace khi ô trống bỏ thẻ cuối.
 * Dùng chung cho mọi danh sách chữ ngắn (ví dụ "Tên khác" của hoạt chất). Giá trị trùng (không phân biệt hoa/thường) bị bỏ qua.
 */
export function TagInput({
  id,
  values,
  onChange,
  placeholder = 'Gõ tên rồi bấm Enter',
  max = 20,
  disabled = false,
}: {
  id: string;
  values: readonly string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  max?: number;
  disabled?: boolean;
}) {
  const [draft, setDraft] = useState('');

  function commit() {
    const text = draft.trim();
    if (text === '') return;
    setDraft('');
    if (values.length >= max || values.some((v) => v.toLowerCase() === text.toLowerCase())) return;
    onChange([...values, text]);
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter' || e.key === ',') {
      // Enter trong ô thẻ chỉ thêm thẻ, không lưu cả biểu mẫu.
      e.preventDefault();
      commit();
    } else if (e.key === 'Backspace' && draft === '' && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  }

  return (
    <div className="flex min-h-[42px] flex-wrap items-center gap-1.5 rounded-md border border-slate-300 px-2 py-1.5 focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20">
      {values.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2.5 pr-1.5 text-[13px] font-medium text-slate-800">
          {v}
          {!disabled && (
            <button type="button" aria-label={`Bỏ ${v}`} onClick={() => onChange(values.filter((x) => x !== v))} className="rounded-full p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800">
              <X size={11} weight="bold" aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
      <input
        id={id}
        value={draft}
        disabled={disabled || values.length >= max}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={onKeyDown}
        onBlur={commit}
        placeholder={values.length === 0 ? placeholder : ''}
        className="min-w-[8rem] flex-1 border-0 bg-transparent px-1 py-0.5 text-[15px] text-slate-900 outline-none"
      />
    </div>
  );
}
