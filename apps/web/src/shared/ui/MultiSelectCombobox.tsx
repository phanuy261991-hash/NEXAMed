import { useEffect, useMemo, useRef, useState } from 'react';
import { CaretDown } from '@phosphor-icons/react';
import { foldText } from '../format/fold-text';
import type { ComboboxOption } from './Combobox';

/**
 * Dropdown chọn NHIỀU giá trị (khác `Combobox` — chọn đúng 1 giá trị, mục 4.1b) — dùng cho các
 * trường bản chất nhiều-chọn (ví dụ Vai trò của một tài khoản, mở rộng ADM-01). Ô đóng hiện danh
 * sách nhãn đã chọn nối bằng dấu phẩy; mở ra là danh sách checkbox, không tự đóng sau mỗi lần
 * chọn (khác `Combobox` đóng ngay sau khi chọn 1 giá trị). Cùng ngôn ngữ thị giác với `Combobox`
 * (viền, mũi tên, panel `top-full`) để đồng nhất toàn app.
 */
export function MultiSelectCombobox({
  id,
  values,
  options,
  onChange,
  disabled = false,
  placeholder = 'Chọn...',
  chips = false,
  searchPlaceholder,
}: {
  id: string;
  values: string[];
  options: ComboboxOption[];
  onChange: (values: string[]) => void;
  disabled?: boolean;
  placeholder?: string;
  /** Hiện giá trị đã chọn dạng chip có nút ✕ (thay vì nối bằng dấu phẩy) — dùng khi số mục ít và cần gỡ nhanh từng mục. */
  chips?: boolean;
  /** Có thì hiện ô tìm ở đầu danh sách, dùng cho danh mục dài. */
  searchPlaceholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedLabels = useMemo(
    () => options.filter((o) => values.includes(o.value)).map((o) => o.label),
    [options, values],
  );

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  function toggle(value: string) {
    onChange(values.includes(value) ? values.filter((v) => v !== value) : [...values, value]);
  }

  // Mục đã chọn đứng đầu khi chưa gõ tìm, để thấy ngay đang chọn gì trong danh sách dài.
  const listed = useMemo(() => {
    if (searchPlaceholder === undefined) return options;
    const q = foldText(search);
    if (q !== '') return options.filter((o) => foldText(o.label).includes(q));
    return [...options.filter((o) => values.includes(o.value)), ...options.filter((o) => !values.includes(o.value))];
  }, [options, values, search, searchPlaceholder]);

  const selectedOptions = useMemo(() => options.filter((o) => values.includes(o.value)), [options, values]);

  return (
    <div ref={containerRef} className="relative">
      {chips ? (
        // Biến thể "chip" (mockup ô "Chi nhánh làm việc"): mỗi giá trị đã chọn là một chip teal có nút ✕ gỡ riêng. Ô đóng không thể là <button> (lồng nút ✕ bên trong) nên dùng div có role="combobox".
        <div
          id={id}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={`${id}-listbox`}
          aria-disabled={disabled}
          tabIndex={disabled ? -1 : 0}
          onClick={() => !disabled && setOpen((o) => !o)}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          className="flex min-h-10 w-full cursor-pointer flex-wrap items-center gap-1.5 rounded-md border border-slate-300 py-1.5 pl-2 pr-9 text-left focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 aria-disabled:cursor-default aria-disabled:bg-slate-50"
        >
          {selectedOptions.length === 0 && <span className="px-1 text-[15px] font-normal text-slate-400">{placeholder}</span>}
          {selectedOptions.map((opt) => (
            <span key={opt.value} className="flex items-center gap-1 rounded bg-brand-teal px-2 py-1 text-xs font-semibold text-white">
              {opt.label}
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Bỏ ${opt.label}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(opt.value);
                  }}
                  className="rounded px-0.5 leading-none opacity-80 hover:opacity-100"
                >
                  ✕
                </button>
              )}
            </span>
          ))}
        </div>
      ) : (
        <button
          id={id}
          type="button"
          disabled={disabled}
          onClick={() => setOpen((o) => !o)}
          aria-haspopup="listbox"
          aria-expanded={open}
          className="flex w-full items-center justify-between rounded-md border border-slate-300 py-2 pl-3 pr-9 text-left text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50"
        >
          <span className={`truncate ${selectedLabels.length === 0 ? 'font-normal text-slate-400' : ''}`}>
            {selectedLabels.length > 0 ? selectedLabels.join(', ') : placeholder}
          </span>
        </button>
      )}

      <div className="pointer-events-none absolute right-0 top-0 flex h-full w-8 items-center justify-center text-slate-400">
        <CaretDown size={13} weight="bold" className={`transition-transform duration-150 ${open ? 'rotate-180 text-blue-600' : ''}`} />
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-md border border-slate-300 bg-white shadow-lg">
          {searchPlaceholder !== undefined && (
            <input
              type="text"
              autoFocus
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                // Enter ở ô tìm không được lưu cả form.
                if (e.key === 'Enter') e.preventDefault();
                else if (e.key === 'Escape') setOpen(false);
              }}
              placeholder={searchPlaceholder}
              aria-label={searchPlaceholder}
              className="w-full border-b border-slate-200 px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400"
            />
          )}
          <ul id={`${id}-listbox`} role="listbox" aria-multiselectable="true" style={{ maxHeight: 220 }} className="overflow-y-auto py-1">
            {listed.length === 0 ? (
              <li className="px-3 py-2 text-sm text-slate-400">{options.length === 0 ? 'Không có lựa chọn nào' : 'Không tìm thấy'}</li>
            ) : (
              listed.map((opt) => {
                const checked = values.includes(opt.value);
                return (
                  <li
                    key={opt.value}
                    role="option"
                    aria-selected={checked}
                    onClick={() => toggle(opt.value)}
                    className={`flex h-9 cursor-pointer items-center gap-2 px-3 text-sm ${checked ? 'bg-blue-50 text-blue-700' : 'text-slate-900'}`}
                  >
                    <input type="checkbox" checked={checked} readOnly className="pointer-events-none" />
                    {opt.label}
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}