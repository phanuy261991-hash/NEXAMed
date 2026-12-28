import { describe, expect, it } from 'vitest';
import { allocateReturn } from './allocate-return';

const lot = (stockIssueLineId: string, day: number, returnable: number) => ({ stockIssueLineId, issuedAt: new Date(Date.UTC(2027, 0, day)), returnable });

describe('allocateReturn', () => {
  const lots = [lot('dot1', 1, 20), lot('dot2', 11, 20), lot('dot3', 21, 20)];

  it('lấy lần cấp gần nhất trước, tràn sang lần trước đó', () => {
    expect(allocateReturn(lots, 6)).toEqual([{ stockIssueLineId: 'dot3', quantity: 6 }]);
    expect(allocateReturn(lots, 25)).toEqual([
      { stockIssueLineId: 'dot3', quantity: 20 },
      { stockIssueLineId: 'dot2', quantity: 5 },
    ]);
  });

  it('bỏ qua lần đã nộp hết', () => {
    expect(allocateReturn([lot('a', 1, 5), lot('b', 2, 0)], 5)).toEqual([{ stockIssueLineId: 'a', quantity: 5 }]);
  });

  it('vượt số còn nộp được thì không chia', () => {
    expect(allocateReturn(lots, 60)).toHaveLength(3);
    expect(allocateReturn(lots, 61)).toBeNull();
    expect(allocateReturn([], 1)).toBeNull();
  });
});
