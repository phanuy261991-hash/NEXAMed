import { describe, expect, it } from 'vitest';
import { alignClass, bodyCellClass, bodyRowClass, headCellClass, TABLE_HEAD_ROW_CLASS } from './table-style';

describe('table-style (#340)', () => {
  it('tiêu đề và ô dữ liệu của cùng một cột dùng CÙNG lề trong và canh lề', () => {
    for (const align of ['left', 'center', 'right'] as const) {
      expect(headCellClass(align)).toBe(bodyCellClass(align));
    }
  });

  it('tiền/số canh phải có chữ số đều nhau; chữ canh trái; mã/trạng thái canh giữa', () => {
    expect(alignClass('right')).toContain('text-right');
    expect(alignClass('right')).toContain('tabular-nums');
    expect(alignClass('left')).toBe('text-left');
    expect(alignClass('center')).toBe('text-center');
  });

  it('hàng đang chọn nền xanh nhạt; hàng bấm được có con trỏ tay và nền rê chuột; hàng thường không', () => {
    expect(bodyRowClass({ selected: true })).toContain('bg-blue-50');
    expect(bodyRowClass({ clickable: true })).toContain('cursor-pointer');
    expect(bodyRowClass({ clickable: true })).toContain('hover:bg-slate-50');
    expect(bodyRowClass({})).not.toContain('cursor-pointer');
    expect(bodyRowClass({ selected: true, clickable: true })).not.toContain('hover:bg-slate-50');
  });

  it('tiêu đề KHÔNG viết hoa và tối đa semibold (ui-guidelines mục 16)', () => {
    expect(TABLE_HEAD_ROW_CLASS).not.toContain('uppercase');
    expect(TABLE_HEAD_ROW_CLASS).toContain('font-semibold');
    expect(TABLE_HEAD_ROW_CLASS).not.toMatch(/font-(bold|extrabold|black)/);
  });
});
