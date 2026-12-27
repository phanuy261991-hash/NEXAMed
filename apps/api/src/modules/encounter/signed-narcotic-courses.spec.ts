import { describe, expect, it } from 'vitest';
import { signedNarcoticCourses } from './signed-narcotic-courses';

const items = [
  { id: 'morphin', quantity: 40, durationDays: 20, documentId: 'tờ N' },
  { id: 'panadol', quantity: 10, durationDays: 5, documentId: 'tờ C' },
];
const documents = [{ id: 'tờ C', kind: 'C' }, { id: 'tờ N', kind: 'N' }];
const narcoticStartDate = new Date('2026-12-26');

describe('các đợt của đơn “N” đã ký', () => {
  it('chỉ gồm thuốc của tờ “N”, tính từ ngày bắt đầu đã chốt', () => {
    expect(signedNarcoticCourses({ narcoticStartDate, documents, items }).map((c) => [c.from, c.lines])).toEqual([
      ['2026-12-26', [{ itemId: 'morphin', quantity: 20 }]],
      ['2027-01-05', [{ itemId: 'morphin', quantity: 20 }]],
    ]);
  });
  it('đơn “N” ký trước khi có chia đợt (chưa có ngày bắt đầu) thì phát như đơn thường', () => {
    expect(signedNarcoticCourses({ narcoticStartDate: null, documents, items })).toEqual([]);
  });
  it('đơn không có tờ “N” thì không có đợt', () => {
    expect(signedNarcoticCourses({ narcoticStartDate, documents: documents.slice(0, 1), items })).toEqual([]);
  });
});
