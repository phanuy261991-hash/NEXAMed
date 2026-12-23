import { describe, expect, it } from 'vitest';
import { nextRowKey } from './useRowCursor';

const keys = ['a', 'b', 'c'];

describe('nextRowKey', () => {
  it('chưa chọn dòng nào: ↓ vào dòng đầu, ↑ vào dòng cuối', () => {
    expect(nextRowKey(keys, null, 1)).toBe('a');
    expect(nextRowKey(keys, null, -1)).toBe('c');
  });

  it('đi từng dòng và đứng yên ở hai đầu', () => {
    expect(nextRowKey(keys, 'a', 1)).toBe('b');
    expect(nextRowKey(keys, 'a', -1)).toBe('a');
    expect(nextRowKey(keys, 'c', 1)).toBe('c');
  });

  it('dòng đang chọn không còn trong kết quả tìm: bắt đầu lại từ đầu', () => {
    expect(nextRowKey(['x', 'y'], 'b', 1)).toBe('x');
    expect(nextRowKey([], 'b', 1)).toBeNull();
  });
});
