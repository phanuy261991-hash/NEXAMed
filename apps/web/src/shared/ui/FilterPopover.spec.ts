import { describe, expect, it } from 'vitest';
import { computePopoverPosition } from './FilterPopover';

const viewport = { width: 1280, height: 720 };

describe('computePopoverPosition', () => {
  it('mở xuống dưới nút khi còn chỗ, thẳng mép trái', () => {
    const p = computePopoverPosition({ top: 100, bottom: 136, left: 200, right: 300 }, viewport, 'left', 420);
    expect(p.top).toBe(144);
    expect(p.bottom).toBeUndefined();
    expect(p.left).toBe(200);
    expect(p.maxHeight).toBe(720 - 136 - 8 - 12);
  });

  it('mở lên trên khi nút sát đáy và phía trên rộng hơn', () => {
    const p = computePopoverPosition({ top: 640, bottom: 676, left: 200, right: 300 }, viewport, 'left', 420);
    expect(p.bottom).toBe(720 - 640 + 8);
    expect(p.top).toBeUndefined();
  });

  it('thẳng mép phải theo `align=right`, không tràn khỏi lề màn hình', () => {
    const p = computePopoverPosition({ top: 100, bottom: 136, left: 1200, right: 1278 }, viewport, 'right', 420);
    expect(p.right).toBe(12);
    expect(p.left).toBeUndefined();
  });

  it('luôn chừa chiều cao tối thiểu để cuộn được', () => {
    const p = computePopoverPosition({ top: 30, bottom: 66, left: 10, right: 80 }, { width: 800, height: 120 }, 'left', 420);
    expect(p.maxHeight).toBeGreaterThanOrEqual(200);
  });
});
