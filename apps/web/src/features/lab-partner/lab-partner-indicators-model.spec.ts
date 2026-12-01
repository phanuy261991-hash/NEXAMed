import { describe, expect, it } from 'vitest';
import type { ParaclinicalResultValueView } from '@nexamed/shared';
import { buildIndicatorChanges, collectIndicatorErrors, indicatorInputError, indicatorSummaryBadge, initialIndicatorDrafts } from './lab-partner-indicators-model';

const indicator = (id: string, valueType: ParaclinicalResultValueView['valueType'], valueText: string | null): ParaclinicalResultValueView => ({
  indicatorId: id,
  code: id,
  name: id,
  abbreviation: null,
  unit: null,
  valueType,
  decimals: null,
  choiceOptions: [],
  reference: null,
  referenceText: '',
  valueText,
  note: null,
  interpretationText: null,
  flag: null,
});

describe('indicatorSummaryBadge', () => {
  it('chưa nhập gì hoặc dịch vụ chưa có chỉ số → "Chỉ PDF" (không phải lỗi)', () => {
    expect(indicatorSummaryBadge({ total: 0, filled: 0 })).toEqual({ tone: 'neutral', label: 'Chỉ PDF' });
    expect(indicatorSummaryBadge({ total: 4, filled: 0 })).toEqual({ tone: 'neutral', label: 'Chỉ PDF' });
  });
  it('nhập một phần → "Nhập dở", đủ → "Đã nhập"', () => {
    expect(indicatorSummaryBadge({ total: 18, filled: 6 })).toEqual({ tone: 'warning', label: 'Nhập dở 6/18' });
    expect(indicatorSummaryBadge({ total: 4, filled: 4 })).toEqual({ tone: 'success', label: 'Đã nhập 4/4' });
  });
});

describe('indicatorInputError', () => {
  it('chấp nhận dấu phẩy, dấu chấm, số âm, khoảng trắng đầu/cuối; ô trống hợp lệ', () => {
    for (const ok of ['5,4', '5.4', ' 7 ', '-0,5', '', '   ']) expect(indicatorInputError('NUMBER', ok), ok).toBeNull();
  });
  it('chữ lẫn trong số bị báo', () => {
    for (const bad of ['6,x', 'abc', '1,2,3', '5 4']) expect(indicatorInputError('NUMBER', bad), bad).toBe('Nhập số, ví dụ 6,4');
  });
  it('chỉ số dạng chữ/chọn không kiểm số', () => {
    expect(indicatorInputError('TEXT', 'Âm tính')).toBeNull();
    expect(indicatorInputError('CHOICE', 'abc')).toBeNull();
  });
});

describe('collectIndicatorErrors / buildIndicatorChanges', () => {
  const list = [indicator('a', 'NUMBER', '5,4'), indicator('b', 'NUMBER', null), indicator('c', 'TEXT', 'Bình thường')];

  it('lỗi chỉ ở ô số sai, các ô khác không bị ảnh hưởng', () => {
    expect(collectIndicatorErrors(list, { a: '5,4', b: '6,x', c: 'x' })).toEqual({ b: 'Nhập số, ví dụ 6,4' });
    expect(collectIndicatorErrors(list, initialIndicatorDrafts(list))).toEqual({});
  });

  it('chỉ gửi chỉ số đã đổi; xoá thành trống gửi null; khoảng trắng thừa không tính là đổi', () => {
    expect(buildIndicatorChanges(list, initialIndicatorDrafts(list))).toEqual([]);
    expect(buildIndicatorChanges(list, { a: ' 5,4 ', b: '1,1', c: '' })).toEqual([
      { indicatorId: 'b', valueText: '1,1' },
      { indicatorId: 'c', valueText: null },
    ]);
  });
});
