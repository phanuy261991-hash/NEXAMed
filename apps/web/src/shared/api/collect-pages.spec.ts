import { describe, expect, it, vi } from 'vitest';
import { collectAllPages } from './collect-pages';

describe('collectAllPages', () => {
  it('đi hết mọi trang theo con trỏ, giữ nguyên thứ tự', async () => {
    const pages: Record<string, { items: number[]; nextCursor: string | null }> = {
      start: { items: [1, 2], nextCursor: 'a' },
      a: { items: [3, 4], nextCursor: 'b' },
      b: { items: [5], nextCursor: null },
    };
    const fetchPage = vi.fn(async (cursor: string | undefined) => pages[cursor ?? 'start']!);
    expect(await collectAllPages(fetchPage)).toEqual([1, 2, 3, 4, 5]);
    expect(fetchPage.mock.calls.map((c) => c[0])).toEqual([undefined, 'a', 'b']);
  });

  it('một trang duy nhất: gọi đúng một lần', async () => {
    const fetchPage = vi.fn(async () => ({ items: ['x'], nextCursor: null }));
    expect(await collectAllPages(fetchPage)).toEqual(['x']);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it('danh sách rỗng trả mảng rỗng', async () => {
    expect(await collectAllPages(async () => ({ items: [], nextCursor: null }))).toEqual([]);
  });

  it('con trỏ không bao giờ hết: dừng ở maxPages, không lặp vô hạn', async () => {
    let n = 0;
    const fetchPage = vi.fn(async () => ({ items: [n], nextCursor: `c${++n}` }));
    expect(await collectAllPages(fetchPage, 5)).toHaveLength(5);
    expect(fetchPage).toHaveBeenCalledTimes(5);
  });

  it('con trỏ lặp lại đúng giá trị cũ: dừng ngay', async () => {
    const fetchPage = vi.fn(async () => ({ items: [1], nextCursor: 'same' }));
    expect(await collectAllPages(fetchPage)).toEqual([1, 1]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it('một trang lỗi: lỗi nổi lên, không trả danh sách thiếu im lặng', async () => {
    const fetchPage = vi.fn(async (cursor: string | undefined) => {
      if (cursor) throw new Error('mất mạng');
      return { items: [1], nextCursor: 'a' };
    });
    await expect(collectAllPages(fetchPage)).rejects.toThrow('mất mạng');
  });
});
