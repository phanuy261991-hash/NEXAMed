import { describe, expect, it } from 'vitest';
import type { PriceListImportRow } from '@nexamed/shared';
import { describeImportNote, describeLineValue, priceLineKey, splitReplacedRows } from './price-list-import-model';

const row = (rowNumber: number, itemKind: PriceListImportRow['item']['itemKind'], ref: string): PriceListImportRow => ({
  rowNumber,
  item: { itemKind, ref, code: ref, name: ref, groupName: null, scopes: [] },
  priceTypeCode: null,
  unitCode: null,
  mode: 'PERCENT_OFF',
  value: 10,
});

describe('priceLineKey', () => {
  it('thuốc và vật tư dùng chung nhóm DRUG; loại khác giữ nguyên', () => {
    expect(priceLineKey('MEDICAL_SUPPLY', 'x')).toBe('DRUG:x');
    expect(priceLineKey('DRUG', 'x')).toBe('DRUG:x');
    expect(priceLineKey('EXAM_TYPE', 'K1')).toBe('EXAM_TYPE:K1');
  });
});

describe('splitReplacedRows', () => {
  it('dòng có mặt hàng trùng danh sách đang soạn vào nhóm THAY (kèm giá hiện có), còn lại là dòng mới', () => {
    const existing = new Map([[priceLineKey('DRUG', 'a'), 'Giảm 20%']]);
    const { fresh, replacing } = splitReplacedRows([row(2, 'DRUG', 'a'), row(3, 'DRUG', 'b'), row(4, 'MEDICAL_SUPPLY', 'a')], existing);
    expect(replacing.map((r) => [r.rowNumber, r.current])).toEqual([[2, 'Giảm 20%'], [4, 'Giảm 20%']]);
    expect(fresh.map((r) => [r.rowNumber, r.current])).toEqual([[3, null]]);
  });

  it('danh sách đang soạn trống → mọi dòng là dòng mới', () => {
    const { fresh, replacing } = splitReplacedRows([row(2, 'PACKAGE', 'g')], new Map());
    expect(fresh).toHaveLength(1);
    expect(replacing).toHaveLength(0);
  });
});

describe('describeLineValue / describeImportNote', () => {
  it('định dạng giá trị theo cách tính', () => {
    expect(describeLineValue('PERCENT_OFF', 25)).toBe('Giảm 25%');
    expect(describeLineValue('NEW_PRICE', 1200)).toMatch(/^Giá mới 1\.200/);
    expect(describeLineValue('NEW_PRICE', undefined)).toBe('—');
  });

  it('câu chân hộp: có/không có dòng thay và dòng bỏ', () => {
    expect(describeImportNote(84, 5, 0)).toBe('Đưa 84 dòng vào danh sách đang soạn (file thắng 5 dòng đã có). Chưa lưu bảng giá.');
    expect(describeImportNote(10, 0, 2)).toBe('Đưa 10 dòng vào danh sách đang soạn. Bỏ 2 dòng theo lựa chọn. Chưa lưu bảng giá.');
  });
});
