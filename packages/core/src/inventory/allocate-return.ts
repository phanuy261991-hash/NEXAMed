export interface IssuedLot {
  stockIssueLineId: string;
  issuedAt: Date;
  /** Còn nộp lại được: đã cấp trừ phần nhập lại kho và phần đã nộp ở các biên bản trước. */
  returnable: number;
}

/** Chia số nộp lại của một thuốc theo lô vào các lần đã cấp, lần cấp gần nhất trước (thuốc thừa thường là của lần cuối). `null` = nộp nhiều hơn số còn nộp được. */
export function allocateReturn(lots: readonly IssuedLot[], quantity: number): { stockIssueLineId: string; quantity: number }[] | null {
  let left = quantity;
  const result: { stockIssueLineId: string; quantity: number }[] = [];
  for (const lot of [...lots].sort((a, b) => b.issuedAt.getTime() - a.issuedAt.getTime())) {
    const taken = Math.min(left, lot.returnable);
    if (taken <= 0) continue;
    result.push({ stockIssueLineId: lot.stockIssueLineId, quantity: taken });
    left -= taken;
  }
  return left === 0 ? result : null;
}
