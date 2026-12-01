import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Funnel, X } from '@phosphor-icons/react';
import { Button } from './Button';
import { DateInput } from './DateInput';

/** Vị trí cố định của hộp lọc: chỉ có MỘT trong `top`/`bottom` và MỘT trong `left`/`right`. */
export interface PopoverPosition {
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  maxHeight: number;
}

const GAP_PX = 8;
const EDGE_PX = 12;
const MIN_HEIGHT_PX = 200;

/**
 * Tính vị trí hộp xổ dưới nút: mở xuống dưới nếu còn chỗ, không thì mở lên trên khi chỗ trên rộng hơn; chiều cao tối đa theo chỗ còn lại (nội dung dài thì cuộn trong hộp).
 * `align` quyết định mép nào của hộp thẳng hàng với mép nút. Hàm thuần để kiểm bằng test.
 */
export function computePopoverPosition(
  trigger: { top: number; bottom: number; left: number; right: number },
  viewport: { width: number; height: number },
  align: 'left' | 'right',
  preferredHeight: number,
): PopoverPosition {
  const below = viewport.height - trigger.bottom - GAP_PX - EDGE_PX;
  const above = trigger.top - GAP_PX - EDGE_PX;
  const openUp = below < Math.min(preferredHeight, MIN_HEIGHT_PX * 1.5) && above > below;
  const horizontal = align === 'right' ? { right: Math.max(EDGE_PX, viewport.width - trigger.right) } : { left: Math.max(EDGE_PX, trigger.left) };
  return openUp
    ? { bottom: viewport.height - trigger.top + GAP_PX, maxHeight: Math.max(MIN_HEIGHT_PX, above), ...horizontal }
    : { top: trigger.bottom + GAP_PX, maxHeight: Math.max(MIN_HEIGHT_PX, below), ...horizontal };
}

/**
 * Nút BIỂU TƯỢNG phễu "Bộ lọc" (chỉ icon, cùng kiểu kính lúp của `CollapsibleSearch`; chủ dự án chốt 30/11/2026) xổ hộp chứa các ô lọc (mockup 30/11/2026, `docs/DECISIONS.md` #315): ẩn các ô lọc khỏi bố cục để bảng/danh sách có chỗ, chỉ còn một icon kèm chấm SỐ BỘ LỌC ĐANG BẬT.
 * `children` là các ô lọc (điều khiển bình thường, đổi giá trị là áp dụng ngay như trước) — hộp chỉ là nơi chứa. Enter trong hộp hoặc "Xong" = đóng; Esc / bấm ra ngoài = đóng.
 * Hộp vẽ ra `document.body` theo toạ độ cố định nên không bị vùng cuộn/cắt cắt mất. Dùng với `FilterChips` đặt ngay dưới thanh công cụ.
 */
export function FilterPopover({
  children,
  activeCount = 0,
  onReset,
  label = 'Bộ lọc',
  align = 'left',
  width = 428,
}: {
  children: ReactNode;
  /** Số bộ lọc đang bật (khác mặc định) — hiện trên nút; 0 thì không hiện số. */
  activeCount?: number;
  /** Có thì hiện nút "Đặt lại" ở đầu hộp (đưa mọi bộ lọc về mặc định). */
  onReset?: () => void;
  label?: string;
  align?: 'left' | 'right';
  width?: number;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PopoverPosition | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  function toggle() {
    if (open) return setOpen(false);
    if (triggerRef.current) setPosition(computePopoverPosition(triggerRef.current.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, align, 420));
    setOpen(true);
  }

  useEffect(() => {
    if (!open) return;
    function onMouseDown(e: MouseEvent) {
      const target = e.target as Element;
      // Danh sách thả của Combobox `floating` vẽ ra body (role=listbox): bấm chọn ở đó KHÔNG được đóng hộp lọc.
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target) || target.closest('[role="listbox"]')) return;
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onScroll(e: Event) {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    }
    const close = () => setOpen(false);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setOpen(false);
  }

  return (
    <div ref={triggerRef} className="relative flex-none">
      <Button
        type="button"
        variant="secondary"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={activeCount > 0 ? `${label} (${activeCount} đang bật)` : label}
        title={label}
        className={`relative px-2.5 ${open ? 'border-blue-600 ring-2 ring-blue-600/15' : ''}`}
      >
        <Funnel size={16} weight="bold" aria-hidden="true" />
        {activeCount > 0 && (
          <span className="absolute -right-1.5 -top-1.5 inline-grid h-[18px] min-w-[18px] place-items-center rounded-full bg-blue-600 px-1 text-[11px] font-semibold leading-none text-white ring-2 ring-white" aria-hidden="true">
            {activeCount}
          </span>
        )}
      </Button>
      {open &&
        position &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={label}
            style={{ position: 'fixed', width: Math.min(width, window.innerWidth - 24), ...position }}
            className="z-50 overflow-y-auto rounded-lg border border-slate-200 bg-white p-3.5 shadow-lg"
          >
            <form onSubmit={onSubmit} className="flex flex-col gap-3">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[15px] font-semibold text-slate-900">{label}</h2>
                {onReset && (
                  <button type="button" onClick={onReset} className="text-[12.5px] font-medium text-blue-600 hover:underline">
                    Đặt lại
                  </button>
                )}
              </div>
              <div className="flex flex-col gap-3">{children}</div>
              <div className="flex justify-end border-t border-slate-100 pt-3">
                <Button type="submit">Xong</Button>
              </div>
            </form>
          </div>,
          document.body,
        )}
    </div>
  );
}

/** Một ô lọc trong hộp: nhãn đậm phía trên, điều khiển bên dưới (cùng khuôn các bộ lọc báo cáo). */
export function FilterField({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-sm font-semibold text-slate-800">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Ô lọc khoảng ngày "từ … đến …" (`YYYY-MM-DD`, trống = không giới hạn) đặt trong `FilterPopover`. */
export function DateRangeFilter({ idPrefix, from, to, onFromChange, onToChange, label = 'Khoảng ngày' }: { idPrefix: string; from: string; to: string; onFromChange: (v: string) => void; onToChange: (v: string) => void; label?: string }) {
  return (
    <FilterField label={label} htmlFor={`${idPrefix}-from`}>
      <div className="flex items-center gap-1.5">
        <DateInput id={`${idPrefix}-from`} value={from} onChange={onFromChange} dense />
        <span className="text-sm text-slate-500">đến</span>
        <DateInput id={`${idPrefix}-to`} value={to} onChange={onToChange} dense />
      </div>
    </FilterField>
  );
}

function viDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value;
}

/** Chip tóm tắt khoảng ngày; trống cả hai đầu thì không có chip. `onRemove` bỏ truyền nếu khoảng luôn có mặc định (chip chỉ để báo). */
export function dateRangeChip(from: string, to: string, onRemove?: () => void, label = 'Kỳ'): FilterChip[] {
  if (!from && !to) return [];
  return [{ key: 'range', label, value: `${from ? viDate(from) : '…'} – ${to ? viDate(to) : '…'}`, ...(onRemove ? { onRemove } : {}) }];
}

export interface FilterChip {
  key: string;
  /** Tên bộ lọc ("Kỳ", "Bác sĩ"). */
  label: string;
  /** Giá trị đang chọn, đã định dạng để đọc. */
  value: string;
  /** Có thì chip hiện dấu × để bỏ riêng bộ lọc này; không có thì chip chỉ để báo (ví dụ "Kỳ" của báo cáo luôn hiện). */
  onRemove?: () => void;
}

/** Dòng chip tóm tắt các bộ lọc đang bật, đặt dưới thanh công cụ. Không có chip thì không vẽ gì. */
export function FilterChips({ chips, onClearAll }: { chips: FilterChip[]; onClearAll?: () => void }) {
  if (chips.length === 0) return null;
  const removable = chips.some((c) => c.onRemove);
  return (
    <div className="flex flex-wrap items-center gap-1.5" aria-label="Bộ lọc đang bật">
      {chips.map((chip) => (
        <span key={chip.key} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[12.5px] text-slate-700">
          <span className="font-medium text-slate-900">{chip.label}</span>
          {chip.value}
          {chip.onRemove && (
            <button type="button" onClick={chip.onRemove} aria-label={`Bỏ lọc ${chip.label}`} className="-mr-1 rounded-full p-0.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800">
              <X size={11} weight="bold" aria-hidden="true" />
            </button>
          )}
        </span>
      ))}
      {removable && onClearAll && (
        <button type="button" onClick={onClearAll} className="px-1 text-[12.5px] font-medium text-blue-600 hover:underline">
          Xoá lọc
        </button>
      )}
    </div>
  );
}
