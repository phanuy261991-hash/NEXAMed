import { makeDraftId } from '../../shared/make-draft-id';

export interface BatchOption {
  batchId: string;
  batchNo: string;
  expiryDate: string | null;
  quantityOnHand: number;
}

export interface BatchRow {
  key: string;
  batchId: string;
  quantity: string;
}

/** Tự tách 1 số lượng cần phát qua nhiều lô theo thứ tự FEFO (đã sắp sẵn từ BE) — lấy hết lô đang
 * xét tới khi đủ, lô cuối chỉ lấy phần còn thiếu. Không đủ tồn tổng thì để dòng cuối vượt quá (BE
 * chặn lại đúng, FE chỉ gợi ý mặc định, dược sĩ tự sửa số nếu cần). */
export function autoSplitFefo(batches: BatchOption[], totalNeeded: number): BatchRow[] {
  const rows: BatchRow[] = [];
  let remaining = totalNeeded;
  for (const b of batches) {
    if (remaining <= 0) break;
    const take = Math.min(b.quantityOnHand, remaining);
    if (take > 0) {
      rows.push({ key: makeDraftId(), batchId: b.batchId, quantity: String(take) });
      remaining -= take;
    }
  }
  if (rows.length === 0) {
    const first = batches[0];
    if (first) rows.push({ key: makeDraftId(), batchId: first.batchId, quantity: '0' });
  }
  return rows;
}

export interface FixedBatchRow {
  batch: BatchOption;
  quantity: number;
}

/** Chia một số lượng CỐ ĐỊNH ra các lô: lấy lô dược sĩ chọn trước, thiếu thì lấy tiếp các lô còn lại theo FEFO. `missing` > 0 là kho không đủ. */
export function splitFixedQuantity(batches: BatchOption[], needed: number, preferredBatchId?: string): { rows: FixedBatchRow[]; missing: number } {
  const preferred = batches.filter((b) => b.batchId === preferredBatchId);
  const rows: FixedBatchRow[] = [];
  let missing = needed;
  for (const batch of [...preferred, ...batches.filter((b) => b.batchId !== preferredBatchId)]) {
    const quantity = Math.min(batch.quantityOnHand, missing);
    if (quantity <= 0) continue;
    rows.push({ batch, quantity });
    missing -= quantity;
  }
  return { rows, missing };
}
