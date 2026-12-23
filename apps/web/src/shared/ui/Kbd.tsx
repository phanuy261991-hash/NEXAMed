import type { ReactNode } from 'react';

/**
 * Nhãn phím bấm. `hint` = gợi ý phím tắt trên nút: trình đọc màn hình bỏ qua, ẩn ở màn cảm ứng, ăn theo màu chữ của nút.
 */
export function Kbd({ children, hint = false }: { children: ReactNode; hint?: boolean }) {
  if (hint) {
    return (
      <kbd aria-hidden="true" className="rounded border border-current/40 px-1.5 font-sans text-xs font-medium leading-[18px] [@media(pointer:coarse)]:hidden">
        {children}
      </kbd>
    );
  }
  return <kbd className="rounded border border-b-2 border-slate-300 bg-white px-1 font-sans text-[11px] font-semibold text-slate-600">{children}</kbd>;
}

/** Gợi ý phím nằm trong ô, sát mép phải (cha phải `relative`). Chỉ hiện khi ô đang trống. */
export function InputKeyHint({ children }: { children: ReactNode }) {
  return (
    <span className="pointer-events-none absolute right-2 top-1/2 flex -translate-y-1/2 text-slate-500">
      <Kbd hint>{children}</Kbd>
    </span>
  );
}
