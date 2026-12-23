import { useRef, useState } from 'react';
import { LIST_SEARCH_ATTRIBUTE, useHotkeys } from './useHotkeys';

/** Dòng kế tiếp khi bấm ↑/↓: chưa chọn dòng nào (hoặc dòng cũ không còn) thì vào đầu/cuối danh sách, chạm mép thì đứng yên. */
export function nextRowKey(keys: readonly string[], current: string | null, step: 1 | -1): string | null {
  if (keys.length === 0) return null;
  const index = current === null ? -1 : keys.indexOf(current);
  if (index === -1) return keys[step === 1 ? 0 : keys.length - 1]!;
  return keys[Math.min(Math.max(index + step, 0), keys.length - 1)]!;
}

/**
 * Chọn dòng bằng bàn phím cho màn danh sách (`docs/DECISIONS.md` #346): F3 vào ô tìm, ↑ ↓ chọn dòng, Enter mở dòng đang chọn.
 * Gắn `searchProps` vào ô tìm và truyền `cursorKey` cho `DataTable`/`WindowedTable`. Enter không tự mở dòng đầu, để không mở nhầm người khi kết quả tìm chưa về.
 */
export function useRowCursor({ keys, onOpen }: { keys: readonly string[]; onOpen: (key: string) => void }) {
  const searchRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const cursorKey = selected !== null && keys.includes(selected) ? selected : null;

  function move(step: 1 | -1) {
    // Nút vừa bấm còn giữ con trỏ thì Enter sẽ bấm lại nút đó thay vì mở dòng.
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused !== searchRef.current) focused.blur();
    setSelected(nextRowKey(keys, cursorKey, step));
  }

  useHotkeys({
    F3: () => searchRef.current?.select(),
    ...(keys.length > 0 && {
      ArrowDown: () => move(1),
      ArrowUp: () => move(-1),
      Enter: cursorKey === null ? undefined : () => onOpen(cursorKey),
    }),
  });

  return { cursorKey, searchProps: { ref: searchRef, [LIST_SEARCH_ATTRIBUTE]: '' } };
}
