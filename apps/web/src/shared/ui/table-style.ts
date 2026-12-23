/**
 * Quy ước dáng bảng danh sách của toàn app (`.claude/docs/ui-guidelines.md` mục 9f/9i, `docs/DECISIONS.md` #340).
 * MỘT nơi định nghĩa: tiêu đề canh như dữ liệu của cột, kẻ hàng rõ, cùng lề trong, tiền/số canh phải.
 * Bảng `<table>` thật dùng `DataTable`; bảng CSS Grid (cuộn ảo) và bảng tự dựng dùng thẳng các hằng số/hàm ở đây
 * để KHÔNG tự viết lại class tiêu đề/ô/kẻ hàng.
 */

/** Canh lề của cột — tiêu đề và mọi ô của cột dùng CÙNG một giá trị. */
export type CellAlign = 'left' | 'center' | 'right';

/** Chữ dài (tên, địa chỉ, dịch vụ) trái · mã ngắn, số mũi, ngày, trạng thái giữa · tiền, số lượng, thao tác phải. */
const ALIGN_CLASS: Record<CellAlign, string> = {
  left: 'text-left',
  center: 'text-center',
  right: 'text-right tabular-nums',
};

/** Khung ngoài của bảng: viền ngoài rõ (`slate-300`), bo 8px, cắt phần tràn để bo góc ăn theo. */
export const TABLE_FRAME_CLASS = 'overflow-hidden rounded-lg border border-slate-300 bg-white';

/** Hàng tiêu đề: nền `slate-100`, viền dưới xanh 2px, chữ 13px semibold, KHÔNG viết hoa. */
export const TABLE_HEAD_ROW_CLASS = 'border-b-2 border-blue-600 bg-slate-100 text-[13px] font-semibold text-slate-700';

/** Lề trong của ô tiêu đề và ô dữ liệu (cùng một giá trị để chữ thẳng cột với tiêu đề). */
export const TABLE_CELL_PADDING_CLASS = 'px-4 py-2.5';

/** Hàng dữ liệu: kẻ `slate-200`, rê chuột nền xám nhạt. */
export const TABLE_BODY_ROW_CLASS = 'border-b border-slate-200 last:border-0';
export const TABLE_BODY_ROW_HOVER_CLASS = 'hover:bg-slate-50';

/** Hàng đang chọn: nền xanh nhạt. */
export const TABLE_ROW_SELECTED_CLASS = 'bg-blue-50';

/** Hàng đang chọn bằng bàn phím (`useRowCursor`): thêm vạch xanh mép trái để khác hàng được tích chọn. */
export const TABLE_ROW_CURSOR_CLASS = 'bg-blue-50 shadow-[inset_3px_0_0_var(--color-blue-600)]';

/** Dòng tổng ở chân bảng: kẻ đậm phía trên, nền nhạt. */
export const TABLE_FOOT_ROW_CLASS = 'border-t-2 border-slate-300 bg-slate-50 font-semibold text-slate-900';

/** Class canh lề của một cột. */
export function alignClass(align: CellAlign): string {
  return ALIGN_CLASS[align];
}

/** Class đầy đủ cho `<th>` của bảng `<table>`: lề trong + canh lề (+ class riêng của cột). */
export function headCellClass(align: CellAlign, extra?: string): string {
  return [TABLE_CELL_PADDING_CLASS, ALIGN_CLASS[align], extra].filter(Boolean).join(' ');
}

/** Class đầy đủ cho `<td>`: lề trong + canh lề (+ class riêng của cột). */
export function bodyCellClass(align: CellAlign, extra?: string): string {
  return [TABLE_CELL_PADDING_CLASS, ALIGN_CLASS[align], extra].filter(Boolean).join(' ');
}

/** Class cho một hàng dữ liệu theo trạng thái. */
export function bodyRowClass(opts: { selected?: boolean; clickable?: boolean; extra?: string }): string {
  return [
    TABLE_BODY_ROW_CLASS,
    opts.selected ? TABLE_ROW_SELECTED_CLASS : TABLE_BODY_ROW_HOVER_CLASS,
    opts.clickable ? 'cursor-pointer' : '',
    opts.extra,
  ]
    .filter(Boolean)
    .join(' ');
}

/** Bảng nhập liệu / so sánh số (mục 9i): viền ngoài đậm, tiêu đề nền `slate-200`, kẻ dọc giữa các cột, lề ngang 12px. */
export const ENTRY_TABLE_FRAME_CLASS = 'overflow-hidden rounded-lg border border-slate-400 bg-white';
export const ENTRY_TABLE_HEAD_ROW_CLASS = 'border-b-2 border-blue-600 bg-slate-200 text-[13px] font-semibold text-slate-700';

/** Class cho `<th>`/`<td>` của bảng nhập liệu. */
export function entryCellClass(align: CellAlign, extra?: string): string {
  return ['border-r border-slate-200 px-3 py-2 last:border-r-0', ALIGN_CLASS[align], extra].filter(Boolean).join(' ');
}
