import { describe, expect, it } from 'vitest';
import { fetalSexFields, isFetalResult } from './fetal-result';

const base = { measureKind: null, templateKinds: [], inPregnancy: false, serviceName: 'Siêu âm bụng tổng quát' } as const;

describe('kết quả về thai', () => {
  it('siêu âm thai, lượt đang theo thai kỳ, NIPT, dịch vụ có mẫu siêu âm thai', () => {
    expect(isFetalResult({ ...base, measureKind: 'FETAL_GROWTH' })).toBe(true);
    expect(isFetalResult({ ...base, inPregnancy: true })).toBe(true);
    expect(isFetalResult({ ...base, serviceName: 'Sàng lọc trước sinh NIPT' })).toBe(true);
    expect(isFetalResult({ ...base, templateKinds: [null, 'NUCHAL'] })).toBe(true);
  });
  it('siêu âm phụ khoa, nang noãn và dịch vụ thường thì không', () => {
    expect(isFetalResult(base)).toBe(false);
    expect(isFetalResult({ ...base, measureKind: 'GYNECOLOGY', inPregnancy: true })).toBe(false);
    expect(isFetalResult({ ...base, templateKinds: ['FOLLICLE'] })).toBe(false);
  });
  it('nêu đúng mục có chữ chỉ giới tính', () => {
    expect(fetalSexFields([{ label: 'Mô tả', text: 'Ngôi đầu' }, { label: 'Kết luận', text: 'bé trai' }, { label: 'Kết luận', text: 'bé gái' }, { label: 'Ghi chú', text: null }])).toEqual(['Kết luận']);
  });
});
