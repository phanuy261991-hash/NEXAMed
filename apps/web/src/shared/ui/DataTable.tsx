import type { KeyboardEvent, ReactNode } from 'react';
import {
  ENTRY_TABLE_FRAME_CLASS,
  ENTRY_TABLE_HEAD_ROW_CLASS,
  TABLE_FOOT_ROW_CLASS,
  TABLE_FRAME_CLASS,
  TABLE_HEAD_ROW_CLASS,
  TABLE_ROW_CURSOR_CLASS,
  bodyCellClass,
  bodyRowClass,
  entryCellClass,
  headCellClass,
  type CellAlign,
} from './table-style';

/**
 * Bảng danh sách dùng chung (`.claude/docs/ui-guidelines.md` 9f, `docs/DECISIONS.md` #340): tiêu đề canh như
 * dữ liệu của cột, kẻ hàng rõ, cùng lề trong, tiền/số canh phải, dòng tổng ở chân bảng, tiêu đề cố định khi cuộn.
 * Dành cho bảng `<table>` thật. Bảng CSS Grid cuộn ảo (Bệnh nhân, Lịch hẹn) dùng thẳng `table-style.ts`.
 *
 * Bảng nhập liệu / so sánh số dùng `entry` (kẻ ô đầy đủ, 9i). Màn đặc thù (hàng gộp nhóm) vẫn tự dựng `<table>` nhưng lấy class từ `table-style.ts`.
 */
export interface DataTableColumn<T> {
  /** Khoá duy nhất của cột (cũng là khoá của `footer`). */
  key: string;
  header: ReactNode;
  /** Mặc định `left`. Chữ dài trái · mã/ngày/trạng thái giữa · tiền/số/thao tác phải. */
  align?: CellAlign;
  /** Class độ rộng cột đặt trên `<th>` (ví dụ `w-32`). Cột không khai độ rộng giãn theo nội dung. */
  widthClassName?: string;
  /** Chữ dài cắt bằng dấu ba chấm (cần `widthClassName` hoặc `max-w-*` để có giới hạn). */
  truncate?: boolean;
  /** Mã, ngày, tiền, trạng thái: không xuống dòng. */
  nowrap?: boolean;
  cell: (row: T) => ReactNode;
}

export interface DataTableProps<T> {
  columns: readonly DataTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  /** Tên bảng cho trình đọc màn hình. */
  ariaLabel: string;
  /** Bấm cả hàng để mở (kèm Enter/Space). Không truyền thì hàng không bấm được. */
  onRowClick?: (row: T) => void;
  /** Khoá của hàng đang chọn (nền xanh nhạt). */
  selectedKey?: string | null;
  /** Khoá của hàng đang chọn bằng bàn phím (`useRowCursor`), tự cuộn vào khung nhìn. */
  cursorKey?: string | null;
  /** Class thêm theo hàng (ví dụ mờ đi khi đã ngưng dùng). */
  rowClassName?: (row: T) => string | undefined;
  /** Dòng tổng ở chân bảng: khoá cột → nội dung. Cột không khai để trống. */
  footer?: Readonly<Record<string, ReactNode>>;
  /** Nội dung khi `rows` rỗng (nơi gọi dựng `EmptyState`); không truyền thì không vẽ dòng nào. */
  empty?: ReactNode;
  /** Đặt chiều cao giới hạn để bảng tự cuộn bên trong (ví dụ `max-h-[60vh]`) — tiêu đề dính trên cùng. */
  scrollClassName?: string;
  /** Bảng chiếm hết phần cao còn lại của trang (cha là flex dọc có `min-h-0`) và tự cuộn bên trong. */
  fill?: boolean;
  /** Không vẽ khung ngoài: dùng khi bảng nằm trong thẻ đã có viền. */
  bare?: boolean;
  /** Bảng nhập liệu / so sánh số: kẻ ô đầy đủ (mục 9i). */
  entry?: boolean;
  /** Bề rộng tối thiểu (px); khung hẹp hơn thì cuộn ngang trong khung. */
  minWidth?: number;
  /** Nội dung nằm dưới bảng, trong vùng cuộn (mốc cuộn tải thêm, nút "Tải thêm"). */
  tail?: ReactNode;
  /** Dải cố định dưới vùng cuộn, trong khung (ví dụ `InfiniteListFooter`). */
  bottomBar?: ReactNode;
}

/** Hàm cố định để React chỉ gọi lại khi hàng khác được chọn. */
function scrollRowIntoView(row: HTMLTableRowElement | null) {
  row?.scrollIntoView({ block: 'nearest' });
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  ariaLabel,
  onRowClick,
  selectedKey,
  cursorKey,
  rowClassName,
  footer,
  empty,
  scrollClassName,
  fill,
  bare,
  entry,
  minWidth,
  tail,
  bottomBar,
}: DataTableProps<T>) {
  const clickable = onRowClick !== undefined;
  const headCell = entry ? entryCellClass : headCellClass;
  const bodyCell = entry ? entryCellClass : bodyCellClass;
  const onKeyDown = (event: KeyboardEvent<HTMLTableRowElement>, row: T) => {
    if (!onRowClick || event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onRowClick(row);
    }
  };
  return (
    <div className={[bare ? '' : entry ? ENTRY_TABLE_FRAME_CLASS : TABLE_FRAME_CLASS, fill ? 'flex min-h-0 flex-1 flex-col' : ''].join(' ').trim() || undefined}>
      <div className={`scroll-hover overflow-auto ${fill ? 'min-h-0 flex-1' : ''} ${scrollClassName ?? ''}`}>
        <table className="w-full border-collapse text-sm" aria-label={ariaLabel} style={minWidth ? { minWidth } : undefined}>
          <thead className="sticky top-0 z-10">
            <tr className={entry ? ENTRY_TABLE_HEAD_ROW_CLASS : TABLE_HEAD_ROW_CLASS}>
              {columns.map((column) => (
                <th key={column.key} scope="col" className={headCell(column.align ?? 'left', [column.nowrap ? 'whitespace-nowrap' : '', column.widthClassName].filter(Boolean).join(' '))}>
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && empty !== undefined && (
              <tr>
                <td colSpan={columns.length} className="px-4 py-8 text-center text-slate-600">
                  {empty}
                </td>
              </tr>
            )}
            {rows.map((row) => {
              const key = getRowKey(row);
              const isCursor = cursorKey === key;
              return (
                <tr
                  key={key}
                  ref={isCursor ? scrollRowIntoView : undefined}
                  aria-current={isCursor || undefined}
                  className={bodyRowClass({ selected: isCursor || selectedKey === key, clickable, extra: [isCursor && `scroll-mt-12 ${TABLE_ROW_CURSOR_CLASS}`, rowClassName?.(row)].filter(Boolean).join(' ') })}
                  onClick={clickable ? () => onRowClick(row) : undefined}
                  onKeyDown={clickable ? (event) => onKeyDown(event, row) : undefined}
                  tabIndex={clickable ? 0 : undefined}
                >
                  {columns.map((column) => {
                    const content = column.cell(row);
                    return (
                      <td
                        key={column.key}
                        className={bodyCell(column.align ?? 'left', `font-medium text-slate-900 ${column.truncate ? 'max-w-0 truncate' : ''} ${column.nowrap ? 'whitespace-nowrap' : ''}`)}
                        title={column.truncate && typeof content === 'string' ? content : undefined}
                      >
                        {content}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          {footer && rows.length > 0 && (
            <tfoot>
              <tr className={TABLE_FOOT_ROW_CLASS}>
                {columns.map((column) => (
                  <td key={column.key} className={bodyCell(column.align ?? 'left', column.nowrap ? 'whitespace-nowrap' : undefined)}>
                    {footer[column.key]}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
        {tail}
      </div>
      {bottomBar}
    </div>
  );
}
