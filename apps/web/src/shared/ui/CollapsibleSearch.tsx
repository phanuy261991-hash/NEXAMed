import { useRef, useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { useHotkeys } from '../hooks/useHotkeys';
import { Button } from './Button';
import { Kbd } from './Kbd';

/**
 * Ô tìm kiếm thu thành BIỂU TƯỢNG KÍNH LÚP cùng hàng với thanh công cụ (mockup đã duyệt 30/11/2026, `docs/DECISIONS.md` #314): bấm mới xổ ô nhập (phủ lên thanh công cụ, xổ về phía còn chỗ)
 * để không chiếm thêm một dòng của danh sách. Esc xoá từ khoá và đóng; rời ô thì thu lại (từ khoá vẫn áp dụng, kính lúp có chấm xanh báo đang lọc).
 * Đặt trong một khung `relative` cùng hàng với các nút khác của thanh công cụ.
 */
export function CollapsibleSearch({ value, onChange, placeholder, ariaLabel = 'Tìm kiếm', width = 240, hotkey }: { value: string; onChange: (value: string) => void; placeholder: string; ariaLabel?: string; width?: number; /** Phím mở ô tìm, ví dụ `F3`. */ hotkey?: string }) {
  const [open, setOpen] = useState(false);
  const [toRight, setToRight] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  /** Nút đứng sát mép trái trang thì xổ sang phải, không thì ô nhập khuất dưới menu. */
  function show() {
    const root = rootRef.current;
    if (root) setToRight(root.getBoundingClientRect().right - width < (root.closest('main')?.getBoundingClientRect().left ?? 0));
    setOpen(true);
  }
  useHotkeys(hotkey ? { [hotkey]: show } : {});
  return (
    <div ref={rootRef} className="relative flex-none">
      {open && (
        <div className={`absolute top-1/2 z-10 -translate-y-1/2 ${toRight ? 'left-0' : 'right-0'}`} style={{ width }}>
          <MagnifyingGlass size={14} weight="bold" className="pointer-events-none absolute left-2.5 top-2.5 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            autoFocus
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onBlur={() => setOpen(false)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onChange('');
                setOpen(false);
              }
            }}
            placeholder={placeholder}
            aria-label={ariaLabel}
            className="w-full rounded-lg border border-blue-500 bg-white py-1.5 pl-8 pr-3 text-xs shadow-md focus:outline-none focus:ring-2 focus:ring-blue-500/40"
          />
        </div>
      )}
      <Button type="button" variant="secondary" className="relative px-2.5" onClick={show} aria-label={ariaLabel} title={placeholder.replace(/\.+$/, '')}>
        <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
        {hotkey && <Kbd hint>{hotkey}</Kbd>}
        {value !== '' && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-blue-600 ring-2 ring-white" aria-hidden="true" />}
      </Button>
    </div>
  );
}
