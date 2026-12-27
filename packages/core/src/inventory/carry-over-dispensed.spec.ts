import { describe, expect, it } from 'vitest';
import { carryOverDispensed } from './carry-over-dispensed';

const item = (id: string, drugId: string | null, quantity: number) => ({ id, drugId, quantity });
const run = (items: ReturnType<typeof item>[], own: Record<string, number>, earlier: { drugId: string; quantity: number }[]) => Object.fromEntries(carryOverDispensed(items, new Map(Object.entries(own)), earlier));

describe('carryOverDispensed', () => {
  it('đơn chưa đính chính: giữ nguyên số đã phát theo dòng', () => {
    expect(run([item('a', 'A', 10)], { a: 4 }, [])).toEqual({ a: 4 });
  });

  it('dồn phần đã phát của các bản cũ, nhiều phiếu, cộng với phần phát trên bản mới', () => {
    expect(run([item('a', 'A', 30)], { a: 5 }, [{ drugId: 'A', quantity: 12 }, { drugId: 'A', quantity: 8 }])).toEqual({ a: 25 });
  });

  it('giảm liều dưới số đã phát thì chỉ tính bằng số kê; thuốc khác vẫn chưa phát', () => {
    expect(run([item('a', 'A', 10), item('b', 'B', 5)], {}, [{ drugId: 'A', quantity: 20 }])).toEqual({ a: 10 });
  });

  it('một thuốc kê hai dòng: chia lần lượt', () => {
    expect(run([item('a1', 'A', 10), item('a2', 'A', 10)], {}, [{ drugId: 'A', quantity: 15 }])).toEqual({ a1: 10, a2: 5 });
  });

  it('thuốc đã bỏ khỏi đơn và thuốc kê tự do không ảnh hưởng', () => {
    expect(run([item('b', 'B', 5), item('f', null, 3)], {}, [{ drugId: 'A', quantity: 15 }])).toEqual({});
  });
});
