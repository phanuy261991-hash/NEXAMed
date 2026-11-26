import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { loadWorkbook, readSheetRows, type ImportColumnBase } from './excel-import';

const COLUMNS: ImportColumnBase[] = [
  { key: 'name', label: 'Tên', requirement: 'required', width: 20, guide: '' },
  { key: 'shortName', label: 'Tên viết tắt', width: 12, guide: '' },
  { key: 'phone', label: 'Số điện thoại', requirement: 'required', width: 14, guide: '' },
];

function sheetOf(rows: (string | number | null)[][]): ExcelJS.Worksheet {
  const sheet = new ExcelJS.Workbook().addWorksheet('Dữ liệu');
  rows.forEach((r) => sheet.addRow(r));
  return sheet;
}
const read = (rows: (string | number | null)[][]) => readSheetRows(sheetOf(rows), 'Dữ liệu', COLUMNS, 100);

describe('readSheetRows — dò tiêu đề và cột theo tên', () => {
  it('nhận cột theo tên, thứ tự tuỳ ý, kèm dấu hiệu bắt buộc ở tiêu đề', () => {
    const rows = read([['Số điện thoại *', 'Tên *'], ['0912345678', 'An']]);
    expect(rows).toEqual([{ rowNumber: 2, cells: { name: 'An', shortName: null, phone: '0912345678' } }]);
  });

  it('bỏ qua dòng ghi chú phía trên; rowNumber là số dòng thật trong Excel', () => {
    const rows = read([['Sổ bệnh nhân năm 2025'], [null], ['Tên', 'Số điện thoại'], ['An', '0911'], [null, null], ['Bình', '0922']]);
    expect(rows.map((r) => r.rowNumber)).toEqual([4, 6]);
  });

  it('khớp đúng trước, rồi khớp phần đầu: "Tên viết tắt" không bị nhận nhầm thành "Tên"', () => {
    const rows = read([['Tên viết tắt', 'Tên', 'Số điện thoại'], ['CTM', 'Công thức máu', '0911']]);
    expect(rows[0]!.cells).toMatchObject({ name: 'Công thức máu', shortName: 'CTM' });
    const prefixed = read([['Tên KH', 'Số điện thoại'], ['An', '0911']]);
    expect(prefixed[0]!.cells.name).toBe('An');
  });

  it('bỏ dấu và không phân biệt hoa thường', () => {
    expect(read([['TEN', 'so dien thoai'], ['An', '0911']])[0]!.cells).toMatchObject({ name: 'An', phone: '0911' });
  });

  it('thiếu cột bắt buộc → 400 nêu tên cột, vẫn chứa "file không đúng mẫu"', () => {
    expect(() => read([['Tên', 'Tên viết tắt', 'Ghi chú'], ['An', 'A', 'x']])).toThrow(/thiếu cột bắt buộc: Số điện thoại.*file không đúng mẫu/);
  });

  it('không thấy dòng tiêu đề → 400 nêu các cột cần có', () => {
    expect(() => read([['Cột lạ', 'Cột khác'], ['a', 'b']])).toThrow(/không thấy dòng tiêu đề có các cột Tên, Số điện thoại.*file không đúng mẫu/);
  });

  it('tiêu đề nằm quá dòng 10 thì không dò tới', () => {
    const filler = Array.from({ length: 10 }, () => ['ghi chú']);
    expect(() => read([...filler, ['Tên', 'Số điện thoại'], ['An', '0911']])).toThrow(/không thấy dòng tiêu đề/);
  });

  it('quá số dòng cho phép → 400', () => {
    expect(() => readSheetRows(sheetOf([['Tên', 'Số điện thoại'], ['An', '1'], ['Bình', '2']]), 'Dữ liệu', COLUMNS, 1)).toThrow(/tối đa 1 dòng/);
  });

  it('sheet không tồn tại → không có dòng nào', () => {
    expect(readSheetRows(undefined, 'Dữ liệu', COLUMNS, 100)).toEqual([]);
  });
});

describe('loadWorkbook — kiểm file', () => {
  it('không phải .xlsx (không bắt đầu bằng PK) → 400 câu tiếng Việt', async () => {
    await expect(loadWorkbook(Buffer.from('không phải excel'))).rejects.toThrow(/không phải Excel \.xlsx/);
  });

  it('tệp .xlsx hỏng (có PK nhưng không đọc được) → 400', async () => {
    await expect(loadWorkbook(Buffer.concat([Buffer.from('PK'), Buffer.from('rác rưởi')]))).rejects.toThrow(/Không đọc được file/);
  });

  it('tệp .xlsx hợp lệ đọc được', async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet('A').addRow(['x']);
    const loaded = await loadWorkbook(Buffer.from(await wb.xlsx.writeBuffer()));
    expect(loaded.getWorksheet('A')).toBeDefined();
  });
});
