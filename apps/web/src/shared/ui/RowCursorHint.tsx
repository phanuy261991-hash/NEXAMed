import { Kbd } from './Kbd';

/** Gợi ý chọn dòng bằng bàn phím, đi cùng `useRowCursor`. `action` = việc Enter sẽ làm, ví dụ "thu tiền". */
export function RowCursorHint({ action }: { action: string }) {
  return (
    <span aria-hidden="true" className="flex items-center gap-1.5 whitespace-nowrap text-xs text-slate-500 [@media(pointer:coarse)]:hidden">
      <Kbd hint>↑</Kbd>
      <Kbd hint>↓</Kbd>
      chọn dòng
      <Kbd hint>Enter</Kbd>
      {action}
    </span>
  );
}
