import { useEffect, type ReactNode } from 'react';
import { useWindowedRows } from '../hooks/useWindowedRows';
import { buildGridColumns, type GridColumn } from './grid-columns';
import { TABLE_BODY_ROW_HOVER_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, TABLE_ROW_CURSOR_CLASS, bodyCellClass, headCellClass, type CellAlign } from './table-style';

export interface WindowedTableColumn<T> {
  key: string;
  header: ReactNode;
  align?: CellAlign;
  /** Độ rộng ĐÃ gồm lề trong 32px của ô; `{ min, fr }` là cột co giãn. */
  width: GridColumn;
  /** Chữ dài cắt bằng dấu ba chấm (ô hai dòng đã tự cắt trong `TwoLineCell`). */
  truncate?: boolean;
  cell: (row: T) => ReactNode;
}

/**
 * Bảng cuộn ảo cho danh sách đã có đủ dữ liệu ở máy khách và có thể dài hàng nghìn dòng (Tồn kho, Phát thuốc, Nhập-Xuất-Tồn).
 * Cùng dáng và cùng cách khai cột với `DataTable`, khác ở chỗ chỉ dựng các hàng đang nhìn thấy. Danh sách tải theo trang thì dùng `DataTable`.
 * Chiếm hết phần cao còn lại của trang: cha là flex dọc có `min-h-0`.
 */
export function WindowedTable<T>({
  columns,
  rows,
  getRowKey,
  ariaLabel,
  rowClassName,
  cursorKey = null,
  rowHeight = 60,
}: {
  columns: readonly WindowedTableColumn<T>[];
  rows: readonly T[];
  getRowKey: (row: T) => string;
  ariaLabel: string;
  rowClassName?: (row: T) => string | undefined;
  /** Khoá của hàng đang chọn bằng bàn phím (`useRowCursor`), tự cuộn vào khung nhìn. */
  cursorKey?: string | null;
  /** Chiều cao ước lượng, cũng là chiều cao tối thiểu của hàng; chiều cao thật được đo khi dựng. */
  rowHeight?: number;
}) {
  const win = useWindowedRows(rows.length, rowHeight);
  const { scrollToIndex } = win;
  const cursorIndex = cursorKey === null ? -1 : rows.findIndex((row) => getRowKey(row) === cursorKey);
  useEffect(() => {
    if (cursorIndex >= 0) scrollToIndex(cursorIndex);
  }, [cursorIndex, scrollToIndex]);
  const grid = buildGridColumns(columns.map((c) => c.width), { gapPx: 0, paddingXPx: 0 });
  return (
    <div className={`${TABLE_FRAME_CLASS} min-h-0 flex-1`}>
      <div role="table" aria-label={ariaLabel} aria-rowcount={rows.length + 1} className="scroll-hover h-full overflow-x-auto">
        <div className="flex h-full flex-col" style={{ minWidth: grid.minWidth }}>
          <div role="row" style={{ gridTemplateColumns: grid.template }} className={`grid flex-shrink-0 ${TABLE_HEAD_ROW_CLASS}`}>
            {columns.map((c) => (
              <div key={c.key} role="columnheader" className={headCellClass(c.align ?? 'left', 'min-w-0')}>
                {c.header}
              </div>
            ))}
          </div>
          <div ref={win.scrollRef} className="scroll-hover flex-1 overflow-y-auto overflow-x-hidden">
            <div style={win.containerStyle}>
              {win.rows.map((vr) => {
                const row = rows[vr.index]!;
                return (
                  <div
                    key={getRowKey(row)}
                    ref={win.measureRow}
                    data-index={vr.index}
                    role="row"
                    aria-rowindex={vr.index + 2}
                    aria-current={vr.index === cursorIndex || undefined}
                    style={{ ...win.rowStyle(vr.start), gridTemplateColumns: grid.template, minHeight: rowHeight }}
                    className={`grid items-center border-b border-slate-200 text-sm ${vr.index === cursorIndex ? TABLE_ROW_CURSOR_CLASS : TABLE_BODY_ROW_HOVER_CLASS} ${rowClassName?.(row) ?? ''}`}
                  >
                    {columns.map((c) => (
                      <div key={c.key} role="cell" className={bodyCellClass(c.align ?? 'left', `min-w-0 font-medium text-slate-900 ${c.truncate ? 'truncate' : ''}`)}>
                        {c.cell(row)}
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
