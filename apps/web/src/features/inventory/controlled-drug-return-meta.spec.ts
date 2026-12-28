import { describe, expect, it } from 'vitest';
import { kindOfReturn, returnDrugDescription, returnLineErrors, returnQuantityText } from './controlled-drug-return-meta';

describe('thuốc nhận lại', () => {
  it('chữ loại đơn: chỉ thuốc gây nghiện là N', () => {
    expect((['NARCOTIC', 'PSYCHOTROPIC', 'PRECURSOR'] as const).map(kindOfReturn)).toEqual(['N', 'H', 'H']);
  });

  it('số lượng dưới 10 thêm số 0, đơn vị viết thường', () => {
    expect(returnQuantityText(6, 'Viên')).toBe('06 viên');
    expect(returnQuantityText(12, null)).toBe('12');
  });

  it('mô tả thuốc bỏ phần không có', () => {
    expect(returnDrugDescription({ drugName: 'morphin sulfat 10mg', dosageForm: 'Viên nén', packagingSpec: 'Hộp 3 vỉ x 10 viên' })).toBe('morphin sulfat 10mg, viên nén, hộp 3 vỉ x 10 viên');
    expect(returnDrugDescription({ drugName: 'Seduxen (diazepam) 5mg', dosageForm: null, packagingSpec: ' ' })).toBe('Seduxen (diazepam) 5mg');
  });

  it('dòng trống thì bỏ qua; có số lượng thì đủ số còn lại và tình trạng', () => {
    expect(returnLineErrors({ quantity: '', conditionNote: '' }, 5)).toEqual({});
    expect(returnLineErrors({ quantity: '', conditionNote: 'Vỉ nguyên' }, 5).quantity).toBe('Nhập số lượng');
    expect(returnLineErrors({ quantity: '0', conditionNote: 'Vỉ nguyên' }, 5).quantity).toBe('Phải lớn hơn 0');
    expect(returnLineErrors({ quantity: '6', conditionNote: 'Vỉ nguyên' }, 5).quantity).toBe('Tối đa 5');
    expect(returnLineErrors({ quantity: '5', conditionNote: ' ' }, 5)).toEqual({ quantity: undefined, conditionNote: 'Ghi tình trạng thuốc' });
  });
});
