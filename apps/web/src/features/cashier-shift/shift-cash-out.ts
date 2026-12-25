/**
 * Tách tiền mặt đã chi trong ca: `refund` = hoàn cho khách (khám, thuốc, tiêm chủng), `other` = phiếu chi quỹ (trả nhà cung cấp, chi tại quầy, tất toán ví).
 * `cashOutAmount` đã gộp cả hai. Ca chốt trước khi hệ thống lưu riêng phần chi khác (`null`) thì dồn hết vào `refund` như cũ.
 */
export function splitShiftCashOut(shift: { cashOutAmount: number | null; otherCashOutAmount: number | null }): { refund: number; other: number } {
  const other = shift.otherCashOutAmount ?? 0;
  return { refund: (shift.cashOutAmount ?? 0) - other, other };
}
