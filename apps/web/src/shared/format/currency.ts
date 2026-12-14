/**
 * Định dạng số tiền (đồng) để hiển thị — dùng ở "Loại khám" (giá tham khảo, chỉ hiển thị, không
 * tính toán viện phí ở v1, xem docs/DECISIONS.md). Tách ra `shared/format` vì dùng ở 2 nơi
 * (`ReferenceCatalogPane.tsx`, `ReceptionRegisterPage.tsx`) — đúng ngưỡng "trùng lặp lần hai"
 * theo CLAUDE.md.
 */
export function formatVnd(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} đ`;
}

/**
 * Số tiền sau khi trừ `percent`% — làm tròn nửa lên về 1 đồng, cùng quy tắc `roundHalfUpDiv` ở API. Chỉ để XEM TRƯỚC trên form (gói dịch vụ, gói tiêm mẫu);
 * số chính thức do máy chủ tính lại. Không âm.
 */
export function percentOff(total: number, percent: number): number {
  return Math.max(0, Math.floor((total * (100 - percent) * 2 + 100) / 200));
}

/** Số tiền chỉ có chữ số và dấu chấm hàng nghìn, KHÔNG hậu tố "đ" — dùng ở trang báo cáo/Tổng quan nơi đơn vị đã rõ từ ngữ cảnh (đúng mockup Tổng quan thu ngân). */
export function formatVndPlain(amount: number): string {
  return amount.toLocaleString('vi-VN');
}
