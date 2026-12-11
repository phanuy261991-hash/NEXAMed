import ExcelJS from 'exceljs';
import { ACTIVE_INGREDIENT_IMPORT_MAX_ROWS, CATALOG_ALT_NAMES_MAX, CATALOG_IMPORT_EXAMPLE_PREFIX } from '@nexamed/shared';
import type { ImportColumnBase, ImportRecord } from '../../common/excel-import/excel-import';
import { addCatalogSheet, addDataSheet, IMPORT_HEADER_FILL, workbookToBuffer } from '../../common/excel-import/excel-import-workbook';

/**
 * Cột + file mẫu của "Nhập Excel Hoạt chất" (docs/DECISIONS.md #338) — một nguồn dùng chung cho file mẫu và bộ đọc. Mã hoạt chất (HC…) hệ thống tự cấp nên file KHÔNG có cột Mã.
 * Nhãn cột KHÔNG được chứa `*` hay `(` (bộ đọc cắt từ ký tự đó trở đi để lấy lại nhãn).
 */
export const SHEET_INGREDIENTS = 'Hoạt chất';
export const SHEET_GUIDE = 'Hướng dẫn';
export const SHEET_CATALOG = 'Danh mục hiện có';

export const COLUMN = {
  name: 'Tên hoạt chất',
  atc: 'Mã ATC',
  group: 'Nhóm dị ứng chéo',
  altNames: 'Tên khác',
  bytCode: 'Mã BYT',
  fullName: 'Tên đầy đủ chuẩn',
} as const;

export const INGREDIENT_COLUMNS: ImportColumnBase[] = [
  {
    key: 'name',
    label: COLUMN.name,
    requirement: 'required',
    width: 30,
    guide: `Tên hoạt chất, tối đa 200 ký tự, ví dụ "Amoxicillin". Hoạt chất đã có trong hệ thống (trùng tên hoặc trùng một "Tên khác", không phân biệt hoa/thường/dấu) bị bỏ qua, không ghi đè. KHÔNG đặt tên bắt đầu bằng "${CATALOG_IMPORT_EXAMPLE_PREFIX}" — dòng đó được coi là dòng ví dụ và bị bỏ qua.`,
  },
  { key: 'atc', label: COLUMN.atc, requirement: 'optional', width: 14, text: true, guide: 'Mã ATC của WHO, 7 ký tự (1 chữ, 2 số, 2 chữ, 2 số), ví dụ J01CA04. Không bắt buộc.' },
  { key: 'group', label: COLUMN.group, requirement: 'optional', width: 28, guide: 'Nhóm dị ứng chéo của hoạt chất (dị ứng một chất trong nhóm sẽ báo cả nhóm). Gõ ĐÚNG TÊN nhóm trong sheet "Danh mục hiện có"; nhóm không tự tạo từ file này. Để trống nếu không thuộc nhóm nào.' },
  { key: 'altNames', label: COLUMN.altNames, requirement: 'optional', width: 30, guide: `Tên gọi khác của cùng hoạt chất, ngăn cách bằng dấu chấm phẩy (;) hoặc dấu phẩy, tối đa ${CATALOG_ALT_NAMES_MAX} tên, mỗi tên tối đa 120 ký tự — dùng để khớp dị nguyên (ví dụ "Aspirin; ASA").` },
  { key: 'bytCode', label: COLUMN.bytCode, requirement: 'optional', width: 16, text: true, guide: 'Mã theo danh mục Bộ Y tế, nếu có.' },
  { key: 'fullName', label: COLUMN.fullName, requirement: 'optional', width: 30, guide: 'Tên đầy đủ theo chuẩn, nếu có.' },
];

export function ingredientColumnHeaderText(column: ImportColumnBase): string {
  return column.label + (column.requirement === 'required' ? ' *' : '');
}

/** Dữ liệu ví dụ trong file mẫu (2 dòng) — Tên bắt đầu bằng `VD-` nên bị bỏ qua khi nhập. */
const INGREDIENT_EXAMPLES: ImportRecord[] = [
  { name: 'VD-Amoxicillin', atc: 'J01CA04', group: 'Penicillin', altNames: 'Amoxicilin' },
  { name: 'VD-Acid acetylsalicylic', atc: 'N02BA01', group: 'NSAID – salicylat', altNames: 'Aspirin; ASA' },
];

function addGuideSheet(workbook: ExcelJS.Workbook): void {
  const sheet = workbook.addWorksheet(SHEET_GUIDE);
  sheet.columns = [{ width: 22 }, { width: 24 }, { width: 18 }, { width: 110 }];
  sheet.addRow(['HƯỚNG DẪN NHẬP HOẠT CHẤT TỪ EXCEL']).font = { bold: true, size: 14 };
  sheet.addRow([]);
  const general = [
    'Cách làm:',
    `1) Sheet "${SHEET_INGREDIENTS}": mỗi dòng là 1 hoạt chất. Chỉ cột "Tên hoạt chất" bắt buộc.`,
    '2) Các dòng ví dụ (Tên bắt đầu bằng VD-, chữ nghiêng xám) hệ thống TỰ BỎ QUA — có thể giữ hoặc xoá.',
    '3) Lưu file .xlsx, vào Danh mục > Hoạt chất > "Nhập Excel", chọn file. Hệ thống HIỆN KẾT QUẢ XEM TRƯỚC (hợp lệ / đã có sẵn / lỗi, kèm số dòng, tên cột và cách sửa) — chưa ghi gì cho tới khi bạn bấm "Xác nhận nhập".',
    '',
    'Lưu ý:',
    '- Mã hoạt chất (HC…) do hệ thống tự cấp. Hoạt chất đã có (cùng tên hoặc cùng một "Tên khác"): bỏ qua, không ghi đè — sửa hoạt chất có sẵn ở màn Hoạt chất. Dòng sai: không nhập, kèm lý do ở màn xem trước — sửa file rồi tải lên lại.',
    '- Nhóm dị ứng chéo gõ đúng TÊN nhóm đã có (sheet "Danh mục hiện có"), không phân biệt hoa thường/dấu; không tự tạo nhóm mới từ file.',
    `- Tối đa ${ACTIVE_INGREDIENT_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} hoạt chất mỗi lần nhập, file không quá 5 MB. Không đổi tên sheet, không chèn/đổi thứ tự cột.`,
  ];
  for (const text of general) {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, 4);
    row.alignment = { wrapText: true, vertical: 'top' };
    if (text.endsWith(':')) row.font = { bold: true };
  }
  sheet.addRow([]);
  const header = sheet.addRow(['Sheet', 'Cột', 'Mức độ', 'Cách điền']);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = IMPORT_HEADER_FILL;
  });
  for (const c of INGREDIENT_COLUMNS) {
    sheet.addRow([SHEET_INGREDIENTS, c.label, c.requirement === 'required' ? 'Bắt buộc' : 'Tuỳ chọn', c.guide]).alignment = { wrapText: true, vertical: 'top' };
  }
}

/** File mẫu: sheet nhập (kèm dòng ví dụ) + "Hướng dẫn" + "Danh mục hiện có" (nhóm dị ứng chéo đang dùng). */
export async function buildIngredientImportTemplate(groupNames: string[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  addDataSheet(workbook, SHEET_INGREDIENTS, INGREDIENT_COLUMNS, INGREDIENT_EXAMPLES, { example: true, headerText: ingredientColumnHeaderText });
  addGuideSheet(workbook);
  addCatalogSheet(workbook, SHEET_CATALOG, ['groups'] as const, { groups: COLUMN.group }, { groups: groupNames });
  return workbookToBuffer(workbook);
}
