import { describe, expect, it } from 'vitest';
import { buildGridColumns } from './grid-columns';

describe('buildGridColumns', () => {
  it('dựng khuôn cột và độ rộng tối thiểu từ cùng một danh sách', () => {
    const grid = buildGridColumns([130, { min: 180, fr: 1.6 }, 90], { gapPx: 12, paddingXPx: 16 });
    expect(grid.template).toBe('130px minmax(180px, 1.6fr) 90px');
    expect(grid.minWidth).toBe(130 + 180 + 90 + 12 * 2 + 16 * 2);
  });

  it('độ rộng tối thiểu = tổng cột cố định + sàn của cột co giãn + khoảng cách + lề (không bao giờ nhỏ hơn mức cột cần)', () => {
    const grid = buildGridColumns([100, { min: 50, fr: 1 }, { min: 60, fr: 2 }, 40], { gapPx: 8, paddingXPx: 10 });
    expect(grid.minWidth).toBe(100 + 50 + 60 + 40 + 8 * 3 + 10 * 2);
  });
});
