import { useState } from 'react';
import { MagnifyingGlass } from '@phosphor-icons/react';
import { useHotkeys } from '../hooks/useHotkeys';
import { Button } from './Button';
import { Kbd } from './Kbd';

/**
 * Ô tìm kiếm thu thành BIỂU TƯỢNG KÍNH LÚP cùng hàng với thanh công cụ (mockup đã duyệt 30/11/2026, `docs/DECISIONS.md` #314): bấm mới xổ ô nhập (phủ lên mép phải thanh công cụ)
 * để không chiếm thêm một dòng của danh sách. Esc xoá từ khoá và đóng; rời ô thì thu lại (từ khoá vẫn áp dụng, kính lúp có chấm xanh báo đang lọc).
 * Đặt trong một khung `relative` cùng hàng với các nút khác của thanh công cụ.
 */
export function CollapsibleSearch({ value, onChange, placeholder, ariaLabel = 'Tìm kiếm', width = 240, hotkey }: { value: string; onChange: (value: string) => void; placeholder: string; ariaLabel?: string; width?: number; /** Phím mở ô tìm, ví dụ `F3`. */ hotkey?: string }) {
  const [open, setOpen] = useState(false);
  useHotkeys(hotkey ? { [hotkey]: () => setOpen(true) } : {});
  return (
    <div className="relative flex-none">
      {open && (
        <div className="absolute right-0 top-1/2 z-10 -translate-y-1/2" style={{ width }}>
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
      <Button type="button" variant="secondary" className="relative px-2.5" onClick={() => setOpen(true)} aria-label={ariaLabel} title={placeholder.replace(/\.+$/, '')}>
        <MagnifyingGlass size={16} weight="bold" aria-hidden="true" />
        {hotkey && <Kbd hint>{hotkey}</Kbd>}
        {value !== '' && <span className="absolute -right-1 -top-1 size-2.5 rounded-full bg-blue-600 ring-2 ring-white" aria-hidden="true" />}
      </Button>
    </div>
  );
}
