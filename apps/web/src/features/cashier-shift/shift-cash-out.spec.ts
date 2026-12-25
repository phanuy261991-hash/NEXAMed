import { describe, expect, it } from 'vitest';
import { splitShiftCashOut } from './shift-cash-out';

describe('splitShiftCashOut', () => {
  it('chỉ trả nhà cung cấp thì không tính là hoàn tiền', () => {
    expect(splitShiftCashOut({ cashOutAmount: 500_000, otherCashOutAmount: 500_000 })).toEqual({ refund: 0, other: 500_000 });
  });
  it('có cả hoàn khách và chi khác thì cộng lại đúng tổng chi', () => {
    expect(splitShiftCashOut({ cashOutAmount: 650_000, otherCashOutAmount: 500_000 })).toEqual({ refund: 150_000, other: 500_000 });
  });
  it('ca cũ chưa lưu phần chi khác, hoặc ca chưa chốt', () => {
    expect(splitShiftCashOut({ cashOutAmount: 200_000, otherCashOutAmount: null })).toEqual({ refund: 200_000, other: 0 });
    expect(splitShiftCashOut({ cashOutAmount: null, otherCashOutAmount: null })).toEqual({ refund: 0, other: 0 });
  });
});
