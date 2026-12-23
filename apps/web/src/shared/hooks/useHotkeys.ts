import { useEffect, useRef } from 'react';

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey'>;

/** Tên tổ hợp phím của sự kiện, ví dụ `F9`, `Enter`, `Ctrl+P`. */
export function hotkeyOf(e: KeyEventLike): string {
  const key = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  return [e.ctrlKey && 'Ctrl', e.altKey && 'Alt', e.metaKey && 'Meta', e.shiftKey && 'Shift', key].filter(Boolean).join('+');
}

/** Phím đã khai báo luôn chặn hành vi của trình duyệt (F1 trợ giúp, F3 tìm kiếm...), kể cả khi chưa làm được gì. Riêng Enter thì để yên cho ô và nút đang được chọn. */
function belongsToElement(hotkey: string, target: EventTarget | null): boolean {
  return hotkey === 'Enter' && target instanceof HTMLElement && target.closest('button, a, input, textarea, select, [contenteditable]') !== null;
}

/**
 * Phím tắt của màn hình đang mở (docs/DECISIONS.md #346). Giá trị `undefined` = phím có khai báo nhưng lúc này không dùng được.
 * Không chạy khi đang mở hộp thoại, khi giữ phím lặp, hoặc khi bộ gõ tiếng Việt đang ghép chữ.
 */
export function useHotkeys(map: Record<string, (() => void) | undefined>): void {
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
      const dialogOpen = document.querySelector('[role="dialog"]') !== null;
      if (dialogOpen && hotkey === 'Enter') return;
      e.preventDefault();
      if (!dialogOpen && !e.repeat) latest.current[hotkey]?.();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);
}
