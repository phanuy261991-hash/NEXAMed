import { describe, expect, it } from 'vitest';
import type { ImportMappingItem } from '@nexamed/shared';
import { countPending, decodeChoice, encodeChoice, groupByCategory, initialChoices, mappingChip } from './import-mapping';

const item = (over: Partial<ImportMappingItem>): ImportMappingItem => ({
  key: 'UNIT|hop',
  category: 'UNIT',
  categoryLabel: 'Đơn vị tính',
  name: 'Hộp',
  rowCount: 3,
  choice: null,
  remembered: false,
  ...over,
});

describe('encodeChoice / decodeChoice', () => {
  it('đi và về đúng cho chưa chọn, tạo mới, ghép với mục có sẵn', () => {
    expect(encodeChoice(null)).toBe('');
    expect(decodeChoice('')).toBeNull();
    expect(decodeChoice(encodeChoice({ action: 'CREATE' }))).toEqual({ action: 'CREATE' });
    expect(decodeChoice(encodeChoice({ action: 'MAP', code: 'UN0001' }))).toEqual({ action: 'MAP', code: 'UN0001' });
  });

  it('"Bỏ các dòng này" đi và về đúng, có nhãn riêng và được tính là đã chọn', () => {
    expect(encodeChoice({ action: 'SKIP' })).toBe('skip');
    expect(decodeChoice('skip')).toEqual({ action: 'SKIP' });
    expect(mappingChip(item({}), { action: 'SKIP' })).toEqual({ label: 'Bỏ dòng', tone: 'new' });
    expect(countPending([item({ key: 'a' })], { a: { action: 'SKIP' } })).toBe(0);
  });

  it('mã có dấu hai chấm vẫn giữ nguyên; giá trị lạ hoặc thiếu mã coi như chưa chọn', () => {
    expect(decodeChoice('map:A:B')).toEqual({ action: 'MAP', code: 'A:B' });
    expect(decodeChoice('map:')).toBeNull();
    expect(decodeChoice('xyz')).toBeNull();
  });
});

describe('initialChoices + countPending', () => {
  const items = [item({ key: 'a', choice: { action: 'MAP', code: 'X' }, remembered: true }), item({ key: 'b' }), item({ key: 'c', choice: { action: 'CREATE' } })];

  it('chỉ giữ tên đã có lựa chọn từ máy chủ', () => {
    expect(initialChoices(items)).toEqual({ a: { action: 'MAP', code: 'X' }, c: { action: 'CREATE' } });
  });

  it('đếm tên chưa chọn theo lựa chọn hiện tại của người dùng', () => {
    expect(countPending(items, initialChoices(items))).toBe(1);
    expect(countPending(items, { ...initialChoices(items), b: { action: 'CREATE' } })).toBe(0);
    expect(countPending(items, {})).toBe(3);
  });
});

describe('mappingChip', () => {
  const remembered = item({ choice: { action: 'MAP', code: 'X' }, remembered: true });

  it('chưa chọn → Cần chọn', () => {
    expect(mappingChip(item({}), undefined)).toEqual({ label: 'Cần chọn', tone: 'bad' });
  });

  it('giữ đúng lựa chọn đã nhớ → Đã nhớ; đổi sang mục khác hoặc tạo mới → Chọn tay / Tạo mới', () => {
    expect(mappingChip(remembered, { action: 'MAP', code: 'X' })).toEqual({ label: 'Đã nhớ', tone: 'ok' });
    expect(mappingChip(remembered, { action: 'MAP', code: 'Y' })).toEqual({ label: 'Chọn tay', tone: 'new' });
    expect(mappingChip(remembered, { action: 'CREATE' })).toEqual({ label: 'Tạo mới', tone: 'new' });
  });

  it('lựa chọn vừa gửi lên (chưa được nhớ) là Chọn tay, không phải Đã nhớ', () => {
    expect(mappingChip(item({ choice: { action: 'MAP', code: 'X' } }), { action: 'MAP', code: 'X' })).toEqual({ label: 'Chọn tay', tone: 'new' });
  });
});

describe('groupByCategory', () => {
  it('gom các tên liền nhau theo danh mục, giữ thứ tự và nhãn', () => {
    const groups = groupByCategory([item({ key: 'a' }), item({ key: 'b' }), item({ key: 'c', category: 'DRUG_GROUP', categoryLabel: 'Nhóm thuốc' })]);
    expect(groups.map((g) => [g.category, g.label, g.items.length])).toEqual([
      ['UNIT', 'Đơn vị tính', 2],
      ['DRUG_GROUP', 'Nhóm thuốc', 1],
    ]);
  });

  it('không có tên nào → không có nhóm', () => {
    expect(groupByCategory([])).toEqual([]);
  });
});
