import ExcelJS from 'exceljs';
import { DRUG_INTERACTION_IMPORT_MAX_ROWS } from '@nexamed/shared';
import type { ImportRecord } from '../../common/excel-import/excel-import';
import { addCatalogSheet, addDataSheet, addListValidation, IMPORT_HEADER_FILL, workbookToBuffer } from '../../common/excel-import/excel-import-workbook';
import {
  INTERACTION_COLUMNS,
  INTERACTION_EXAMPLES,
  interactionColumnHeaderText,
  SEVERITY_LABELS,
  SHEET_CATALOG,
  SHEET_GUIDE,
  SHEET_INTERACTIONS,
} from './drug-interaction-import.columns';

const CATALOG_COLUMNS = ['ingredients', 'groups'] as const;
const CATALOG_LABELS: Record<(typeof CATALOG_COLUMNS)[number], string> = { ingredients: 'Hoạt chất', groups: 'Nhóm dị ứng chéo (viết kèm "(nhóm)")' };

function addListValidations(sheet: ExcelJS.Worksheet): void {
  const severityIndex = INTERACTION_COLUMNS.findIndex((c) => c.key === 'severity') + 1;
  addListValidation(sheet, severityIndex, `"${Object.values(SEVERITY_LABELS).join(',')}"`, DRUG_INTERACTION_IMPORT_MAX_ROWS);
}

function addGuideSheet(workbook: ExcelJS.Workbook): void {
  const sheet = workbook.addWorksheet(SHEET_GUIDE);
  sheet.columns = [{ width: 22 }, { width: 24 }, { width: 18 }, { width: 110 }];
  sheet.addRow(['HƯỚNG DẪN NHẬP TƯƠNG TÁC THUỐC TỪ EXCEL']).font = { bold: true, size: 14 };
  sheet.addRow([]);
  const general = [
    'Cách làm:',
    `1) Sheet "${SHEET_INTERACTIONS}": mỗi dòng là 1 cặp tương tác của phòng khám. Điền các cột có dấu *.`,
    '2) Các dòng ví dụ (Bên thứ nhất bắt đầu bằng VD-, chữ nghiêng xám) hệ thống TỰ BỎ QUA — có thể giữ hoặc xoá.',
    '3) Lưu file .xlsx, vào Danh mục Chuyên môn > Tương tác thuốc > "Nhập Excel", chọn file. Hệ thống HIỆN KẾT QUẢ XEM TRƯỚC (hợp lệ / đã có sẵn / lỗi, kèm số dòng, tên cột và cách sửa) — chưa ghi gì cho tới khi bạn bấm "Xác nhận nhập".',
    '',
    'Lưu ý:',
    '- Chỉ nhập được cặp "Phòng khám tự thêm". Cặp của Bộ Y tế do NEXAMed cập nhật, phòng khám chỉ tạm tắt được ở màn Tương tác thuốc.',
    '- Tên hoạt chất/nhóm phải ĐÃ CÓ trong danh mục (xem sheet "Danh mục hiện có"); không tự tạo mới từ file này. Không phân biệt hoa thường/dấu; nhận cả tên khác của hoạt chất.',
    '- Cặp đã có trong hệ thống (cùng hai bên, không phân biệt thứ tự, cả cặp Bộ Y tế và cặp đã tắt) được bỏ qua, không ghi đè. Dòng sai: không nhập, kèm lý do ở màn xem trước — sửa file rồi tải lên lại.',
    `- Tối đa ${DRUG_INTERACTION_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} cặp mỗi lần nhập, file không quá 5 MB. Không đổi tên sheet, không chèn/đổi thứ tự cột.`,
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
  for (const c of INTERACTION_COLUMNS) {
    sheet.addRow([SHEET_INTERACTIONS, c.label, c.requirement === 'required' ? 'Bắt buộc' : 'Tuỳ chọn', c.guide]).alignment = { wrapText: true, vertical: 'top' };
  }
}

/** File mẫu: sheet nhập (kèm dòng ví dụ) + "Hướng dẫn" + "Danh mục hiện có" (hoạt chất và nhóm dị ứng chéo đang dùng). */
export async function buildInteractionImportTemplate(catalogNames: Record<(typeof CATALOG_COLUMNS)[number], string[]>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = addDataSheet(workbook, SHEET_INTERACTIONS, INTERACTION_COLUMNS, INTERACTION_EXAMPLES, { example: true, headerText: interactionColumnHeaderText });
  addListValidations(sheet);
  addGuideSheet(workbook);
  addCatalogSheet(workbook, SHEET_CATALOG, CATALOG_COLUMNS, CATALOG_LABELS, catalogNames);
  return workbookToBuffer(workbook);
}

/** File xuất: cùng sheet với file mẫu + cột "Nguồn" và "Trạng thái" cuối sheet (bộ đọc nhập bỏ qua hai cột này; cặp đã có sẽ vào nhóm "Đã có sẵn" khi nhập lại). */
export async function buildInteractionExportWorkbook(records: ImportRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = addDataSheet(workbook, SHEET_INTERACTIONS, INTERACTION_COLUMNS, records, { example: false, headerText: interactionColumnHeaderText, extraHeaders: ['Nguồn', 'Trạng thái'] });
  addListValidations(sheet);
  return workbookToBuffer(workbook);
}
