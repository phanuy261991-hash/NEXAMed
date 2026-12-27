import { describe, expect, it } from 'vitest';
import { copiesOfKind, courseQuantityText, coursePickupAdvice, narcoticItemCount, pickupText, placeOfAddress, splitGroups, splitText } from './narcotic-prescription';

const unitOf = (code: string) => (code === 'VIEN' ? 'Viên' : 'Ống');
const items = [
  { id: 'a', printName: 'morphin sulfat 10mg', unitCode: 'VIEN' },
  { id: 'b', printName: 'fentanyl 0,1mg', unitCode: 'ONG' },
];

describe('đợt điều trị đơn “N”', () => {
  it.each([
    ['2026-12-26', '2026-12-26', '26/12/2026'],
    ['2027-01-02', '2027-01-04', '02/01 đến 04/01/2027'],
    ['2026-12-31', '2027-01-02', '31/12/2026 đến 02/01/2027'],
  ])('ngày được lĩnh %s..%s', (pickupFrom, pickupTo, text) => expect(pickupText({ pickupFrom, pickupTo })).toBe(text));

  it('một thuốc chỉ ghi số lượng; nhiều thuốc kèm tên, kể cả đợt chỉ còn một thuốc', () => {
    const both = { lines: [{ itemId: 'a', quantity: 20 }, { itemId: 'b', quantity: 5 }] };
    const last = { lines: [{ itemId: 'a', quantity: 10 }] };
    expect(courseQuantityText(last, items, unitOf, 1)).toBe('10 viên');
    expect(narcoticItemCount([both, last])).toBe(2);
    expect(courseQuantityText(both, items, unitOf, 2)).toBe('morphin sulfat 10mg 20 viên, fentanyl 0,1mg 05 ống');
    expect(courseQuantityText(last, items, unitOf, 2)).toBe('morphin sulfat 10mg 10 viên');
  });

  it('câu dặn ngày lĩnh chỉ có khi đơn từ 2 đợt', () => {
    expect([1, 2, 3].map(coursePickupAdvice)).toEqual([null, 'Đợt 2 lĩnh thuốc trước ngày bắt đầu từ 1 đến 3 ngày.', 'Đợt 2 và đợt 3 lĩnh thuốc trước ngày bắt đầu từ 1 đến 3 ngày.']);
  });
});

it('tách tờ: dòng không có loại nằm ở đơn thường', () => {
  const groups = splitGroups([{ kind: null }, { kind: 'N' }, { kind: null }, { kind: 'H' }]);
  expect(splitText(groups)).toBe('đơn thường (2 thuốc), đơn “N” (1 thuốc) và đơn “H” (1 thuốc)');
  expect(splitGroups([{ kind: 'N' }])).toHaveLength(1);
});

it('đơn N, H luôn 3 liên; đơn khác theo bản mẫu', () => expect((['C', 'N', 'H', 'Y'] as const).map((k) => copiesOfKind(k, 2))).toEqual([2, 3, 3, 2]));

it.each([
  ['25 Lê Lợi, Phường Bến Thành, TP. Hồ Chí Minh', 'TP. Hồ Chí Minh'],
  ['25 Lê Lợi', null],
  [null, null],
])('địa danh của %s', (address, place) => expect(placeOfAddress(address)).toBe(place));
