import { describe, expect, it } from 'vitest';
import { autoSplitFefo, splitFixedQuantity, type BatchOption } from './dispense-batches';

const batch = (batchId: string, quantityOnHand: number): BatchOption => ({ batchId, batchNo: batchId, expiryDate: null, quantityOnHand });
const batches = [batch('A', 5), batch('B', 0), batch('C', 30)];
const brief = ({ rows, missing }: ReturnType<typeof splitFixedQuantity>) => [rows.map((r) => [r.batch.batchId, r.quantity]), missing];

describe('chia lô khi phát thuốc', () => {
  it('số lượng cố định: theo FEFO, bỏ lô hết hàng', () => {
    expect(brief(splitFixedQuantity(batches, 20))).toEqual([[['A', 5], ['C', 15]], 0]);
  });
  it('lấy lô đã chọn trước, thiếu mới lấy lô khác', () => {
    expect(brief(splitFixedQuantity(batches, 20, 'C'))).toEqual([[['C', 20]], 0]);
    expect(brief(splitFixedQuantity(batches, 32, 'C'))).toEqual([[['C', 30], ['A', 2]], 0]);
    expect(brief(splitFixedQuantity(batches, 20, 'lô kho khác'))).toEqual([[['A', 5], ['C', 15]], 0]);
  });
  it('kho không đủ thì báo số còn thiếu', () => {
    expect(brief(splitFixedQuantity(batches, 40))).toEqual([[['A', 5], ['C', 30]], 5]);
    expect(brief(splitFixedQuantity([], 3))).toEqual([[], 3]);
  });
  it('đơn thường: hết hàng vẫn để sẵn một dòng số 0', () => {
    expect(autoSplitFefo([batch('B', 0)], 4).map((r) => [r.batchId, r.quantity])).toEqual([['B', '0']]);
  });
});
