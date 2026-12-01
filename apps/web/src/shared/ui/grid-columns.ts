/**
 * Độ rộng tối thiểu của `<table style="table-layout: fixed">` khai cột bằng `<colgroup>`: tổng cột cố định + MỘT cột co giãn (`null`) được giữ tối thiểu `flexMinPx`.
 * Lỗi thật (Tra cứu kết quả, Phiếu chỉ định, 30/11/2026): khai `minWidth` riêng, nhỏ hơn tổng cột cố định + chỗ cho cột Dịch vụ → cột Dịch vụ chỉ còn ~30–90px, chữ bị ngắt 4 dòng.
 */
export function fixedTableMinWidth(columns: readonly (number | null)[], flexMinPx: number): number {
  return columns.reduce<number>((sum, w) => sum + (w ?? flexMinPx), 0);
}

/** Một cột của bảng dạng lưới: số = rộng cố định (px); `{ min, fr }` = co giãn theo tỉ lệ nhưng không hẹp hơn `min` px. */
export type GridColumn = number | { min: number; fr: number };

/**
 * Dựng `gridTemplateColumns` VÀ độ rộng tối thiểu của bảng từ CÙNG một danh sách cột, để hai số không bao giờ lệch nhau.
 * Lỗi thật (Tồn kho, 30/11/2026): khai `minWidth: 900` riêng trong khi cột cố định + khoảng cách + lề đã 958px → các cột co giãn bị ép về 0, cột Tên thuốc trống.
 * Dùng cho bảng lưới ở mọi nơi, đặc biệt bảng nhiều cột; `gapPx` = khoảng cách giữa cột (gap-x-3 = 12), `paddingXPx` = lề MỖI bên của hàng (px-4 = 16).
 */
export function buildGridColumns(columns: GridColumn[], { gapPx, paddingXPx }: { gapPx: number; paddingXPx: number }): { template: string; minWidth: number } {
  const template = columns.map((c) => (typeof c === 'number' ? `${c}px` : `minmax(${c.min}px, ${c.fr}fr)`)).join(' ');
  const columnsWidth = columns.reduce<number>((sum, c) => sum + (typeof c === 'number' ? c : c.min), 0);
  return { template, minWidth: columnsWidth + gapPx * (columns.length - 1) + paddingXPx * 2 };
}
