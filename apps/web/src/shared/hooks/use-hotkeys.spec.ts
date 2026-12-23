import { describe, expect, it } from 'vitest';
import { hotkeyOf } from './useHotkeys';

const event = (key: string, mods: Partial<Record<'ctrlKey' | 'altKey' | 'metaKey' | 'shiftKey', boolean>> = {}) => ({ key, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false, ...mods });

describe('hotkeyOf', () => {
  it('phím chức năng, Enter và tổ hợp Ctrl', () => {
    expect(hotkeyOf(event('F9'))).toBe('F9');
    expect(hotkeyOf(event('Enter'))).toBe('Enter');
    expect(hotkeyOf(event('p', { ctrlKey: true }))).toBe('Ctrl+P');
  });

  it('kèm phím bổ trợ khác thì là tổ hợp khác, không trùng phím đơn', () => {
    expect(hotkeyOf(event('F4', { altKey: true }))).toBe('Alt+F4');
    expect(hotkeyOf(event('P', { ctrlKey: true, shiftKey: true }))).toBe('Ctrl+Shift+P');
  });
});
