export interface PrescribedItem {
  id: string;
  /** `null` = thuốc kê tự do, không phát từ kho. */
  drugId: string | null;
  quantity: number;
}

/**
 * Số đã phát của từng dòng đơn, kể cả phần đã phát theo các bản đơn cũ của cùng lượt khám: đính chính tạo dòng đơn mới, nên chỉ cộng theo dòng
 * thì thuốc đã phát thành chưa phát và bị phát lại. Phần của bản cũ dồn theo mặt hàng, mỗi dòng nhận tối đa bằng số kê để phần phát dư của thuốc
 * này không che phần còn thiếu của thuốc khác.
 */
export function carryOverDispensed(items: readonly PrescribedItem[], dispensedByItem: ReadonlyMap<string, number>, earlier: readonly { drugId: string; quantity: number }[]): Map<string, number> {
  const result = new Map(dispensedByItem);
  const left = new Map<string, number>();
  for (const { drugId, quantity } of earlier) left.set(drugId, (left.get(drugId) ?? 0) + quantity);
  for (const { id, drugId, quantity } of items) {
    if (drugId === null) continue;
    const available = left.get(drugId) ?? 0;
    const own = result.get(id) ?? 0;
    const taken = Math.min(available, Math.max(0, quantity - own));
    if (taken === 0) continue;
    result.set(id, own + taken);
    left.set(drugId, available - taken);
  }
  return result;
}
