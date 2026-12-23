import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CaretDown } from '@phosphor-icons/react';
import { Button } from './Button';

export interface ActionMenuItem {
  key: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  /** Hành động cảnh báo (huỷ/dừng...) — chữ đỏ, không dùng cho hành động thường. */
  danger?: boolean;
}

/** Chiều cao ước lượng của panel (mỗi mục ~40px + lề) để quyết định mở lên/xuống khi dùng `portal`. */
const ITEM_HEIGHT_PX = 40;

/**
 * Nút gộp nhiều hành động phụ thành 1 menu xổ ra — `.claude/docs/ui-guidelines.md` mục 4.5 (chốt
 * 2026-08-27, #082): "≤3 nút xếp ngang, >3 nút gộp menu". Cùng khuôn dropdown đã dùng ở
 * `TopBar.tsx` (avatar → "Đăng xuất") — trích xuất dùng chung ở lần dùng thứ hai (thanh hành động
 * màn khám, gộp "Trả về hàng chờ"/"Hủy khám" vào nút "Xử lý").
 *
 * `triggerIcon`: nút chỉ có biểu tượng (cột Thao tác hẹp trong bảng), `label` thành tên đọc cho trình đọc màn hình.
 * `portal`: panel vẽ ra `document.body` theo toạ độ cố định — BẮT BUỘC khi nút nằm trong vùng cuộn/cắt (hàng của bảng cuộn) vì panel `absolute` sẽ bị cắt;
 * tự mở lên khi sát đáy màn hình và đóng khi cuộn/đổi cỡ cửa sổ.
 */
export function ActionMenu({
  label,
  items,
  align = 'right',
  openDirection = 'down',
  triggerIcon,
  portal = false,
  wide = false,
}: {
  label: string;
  items: ActionMenuItem[];
  align?: 'left' | 'right';
  /** `up` — dùng khi nút nằm sát đáy màn hình (thanh hành động cố định) để menu không tràn khỏi viewport. */
  openDirection?: 'up' | 'down';
  triggerIcon?: ReactNode;
  portal?: boolean;
  /** Panel rộng hơn cho nhãn dài (kèm số phiếu). */
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [fixedStyle, setFixedStyle] = useState<{ top?: number; bottom?: number; left?: number; right?: number } | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  function toggle() {
    if (open) return setOpen(false);
    if (portal && containerRef.current) {
      const r = containerRef.current.getBoundingClientRect();
      const panelHeight = items.length * ITEM_HEIGHT_PX + 8;
      const openUp = openDirection === 'up' || r.bottom + 8 + panelHeight > window.innerHeight;
      setFixedStyle({
        ...(openUp ? { bottom: window.innerHeight - r.top + 8 } : { top: r.bottom + 8 }),
        ...(align === 'right' ? { right: window.innerWidth - r.right } : { left: r.left }),
      });
    }
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (containerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    const close = () => setOpen(false);
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKeyDown);
    if (portal) {
      window.addEventListener('scroll', close, true);
      window.addEventListener('resize', close);
    }
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open, portal]);

  const panel = (
    <div
      ref={panelRef}
      role="menu"
      style={portal && fixedStyle ? { position: 'fixed', ...fixedStyle } : undefined}
      className={
        portal
          ? `z-50 ${wide ? 'w-72' : 'w-52'} rounded-md border border-slate-200 bg-white py-1 shadow-md`
          : `absolute z-20 ${wide ? 'w-72' : 'w-52'} rounded-md border border-slate-200 bg-white py-1 shadow-md ${align === 'right' ? 'right-0' : 'left-0'} ${openDirection === 'up' ? 'bottom-full mb-2' : 'top-full mt-2'}`
      }
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          role="menuitem"
          onClick={() => {
            setOpen(false);
            item.onClick();
          }}
          className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm font-medium ${item.danger ? 'text-rose-600 hover:bg-rose-50' : 'text-slate-700 hover:bg-slate-50'}`}
        >
          {item.icon}
          {item.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="relative" ref={containerRef}>
      {triggerIcon ? (
        // Nút chỉ-icon (cột Thao tác trong bảng): phẳng, không khung viền; hiện nền xám nhạt khi rê chuột/đang mở (chủ dự án chốt 30/11/2026: khung viền cũ "thô").
        <button
          type="button"
          onClick={toggle}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={label}
          title={label}
          className={`inline-grid size-8 place-items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${open ? 'bg-slate-200 text-slate-900' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'}`}
        >
          {triggerIcon}
        </button>
      ) : (
        <Button type="button" variant="secondary" onClick={toggle} aria-haspopup="menu" aria-expanded={open}>
          {label}
          <CaretDown size={12} weight="bold" className={`transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </Button>
      )}
      {open && (portal ? createPortal(panel, document.body) : panel)}
    </div>
  );
}
