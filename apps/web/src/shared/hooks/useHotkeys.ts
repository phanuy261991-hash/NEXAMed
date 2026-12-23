import { useEffect, useRef, type RefObject } from 'react';

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>;

/** Tên tổ hợp phím của sự kiện, ví dụ `F9`, `Enter`, `Ctrl+P`. */
export function hotkeyOf(e: KeyEventLike): string {
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.metaKey && 'Meta', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

/** Phím mà ô/nút đang được chọn tự dùng. Các phím khác đã khai báo luôn chặn hành vi của trình duyệt (F1 trợ giúp, F3 tìm kiếm...), kể cả khi chưa làm được gì. */
const ELEMENT_KEYS: Record<string, string> = {
  Enter: 'button, a, input, textarea, select, [contenteditable]',
  ArrowUp: 'input:not([type="checkbox"]), textarea, select, [contenteditable], [role="menu"], [role="listbox"]',
  ArrowDown: 'input:not([type="checkbox"]), textarea, select, [contenteditable], [role="menu"], [role="listbox"]',
};

/** Ô tìm của danh sách mang thuộc tính này để ↑ ↓ Enter vẫn điều khiển danh sách khi đang gõ (xem `useRowCursor`). */
export const LIST_SEARCH_ATTRIBUTE = 'data-list-search';

function belongsToElement(hotkey: string, target: EventTarget | null): boolean {
  const owners = ELEMENT_KEYS[hotkey];
  if (!owners || !(target instanceof HTMLElement) || target.hasAttribute(LIST_SEARCH_ATTRIBUTE)) return false;
  return target.closest(owners) !== null;
}

/** Nhiều hộp thoại cũ chưa khai `role`, nhận thêm qua lớp phủ kín màn hình. */
const OPEN_DIALOG_SELECTOR = '[role="dialog"], .fixed.inset-0';

function isBlockedByDialog(ownDialog: HTMLElement | null | undefined): boolean {
  const dialogs = document.querySelectorAll(OPEN_DIALOG_SELECTOR);
  return ownDialog ? dialogs[dialogs.length - 1] !== ownDialog : dialogs.length > 0;
}

/**
 * Phím tắt của màn hình đang mở (docs/DECISIONS.md #346). Giá trị `undefined` = phím có khai báo nhưng lúc này không dùng được.
 * Không chạy khi đang mở hộp thoại, khi giữ phím lặp (trừ mũi tên), hoặc khi bộ gõ tiếng Việt đang ghép chữ.
 * Phím của chính một hộp thoại: truyền `dialogRef` gắn vào lớp phủ của hộp đó; chỉ chạy khi nó là hộp trên cùng.
 */
export function useHotkeys(map: Record<string, (() => void) | undefined>, dialogRef?: RefObject<HTMLElement>): void {
  const latest = useRef(map);
  useEffect(() => {
    latest.current = map;
  });
  const active = Object.keys(map).length > 0;
  useEffect(() => {
    if (!active) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing) return;
      const hotkey = hotkeyOf(e);
      if (!Object.hasOwn(latest.current, hotkey) || belongsToElement(hotkey, e.target)) return;
      const blocked = isBlockedByDialog(dialogRef?.current);
      if (blocked && (dialogRef || hotkey in ELEMENT_KEYS)) return;
      e.preventDefault();
      if (!blocked && (!e.repeat || hotkey.startsWith('Arrow'))) latest.current[hotkey]?.();
    }
    // Hộp thoại nghe ở pha capture để nhận phím trước màn bên dưới (hai nơi cùng khai F9).
    const capture = dialogRef !== undefined;
    window.addEventListener('keydown', onKeyDown, capture);
    return () => window.removeEventListener('keydown', onKeyDown, capture);
  }, [active, dialogRef]);
}
