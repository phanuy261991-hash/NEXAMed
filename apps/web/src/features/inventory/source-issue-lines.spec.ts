import { describe, expect, it } from 'vitest';
import { issueLotText, returnedFromText, sourceIssueText, toggleIssueLine } from './source-issue-lines';

const line = (issueId: string, drugId: string, batchNo: string | null = 'L1') => ({ issueId, drugId, batchNo });

describe('chọn dòng của phiếu xuất gốc', () => {
  it('chọn nhiều lô của cùng một phiếu, tích lại thì bỏ', () => {
    const [a, b] = [line('p1', 'd1'), line('p1', 'd1', 'L2')];
    expect(toggleIssueLine([a], b)).toEqual([a, b]);
    expect(toggleIssueLine([a, b], { ...a })).toEqual([b]);
  });

  it('tích dòng của phiếu khác thì chuyển hẳn sang phiếu đó', () => {
    const other = line('p2', 'd1');
    expect(toggleIssueLine([line('p1', 'd1'), line('p1', 'd2', null)], other)).toEqual([other]);
  });

  it('nơi trả về và lô', () => {
    expect(returnedFromText({ issueType: 'INTERNAL_ALLOCATION', departmentName: 'Khoa Cấp cứu', patientName: null })).toBe('Khoa Cấp cứu');
    expect(returnedFromText({ issueType: 'INTERNAL_ALLOCATION', departmentName: null, patientName: null })).toBe('Dùng nội bộ');
    expect(sourceIssueText({ issueNo: 'PXK01', issueType: 'RETAIL_SALE', departmentName: null, patientName: 'Trần Văn Nam' })).toBe('PXK01 · Trần Văn Nam');
    expect(issueLotText({ batchNo: 'L1', expiryDate: '2027-01-31' })).toBe('Lô L1 · HSD 31/01/2027');
    expect(issueLotText({ batchNo: null, expiryDate: null })).toBe('');
  });
});
