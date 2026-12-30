import ExcelJS from 'exceljs';
import { INGREDIENT_DOSE_IMPORT_MAX_ROWS } from '@nexamed/shared';
import type { ImportRecord } from '../../common/excel-import/excel-import';
import { addCatalogSheet, addColumnGuideSheet, addDataSheet, addDoseRuleListValidations, workbookToBuffer } from '../../common/excel-import/excel-import-workbook';
import { IMPORT_CATALOG_SHEET } from '../reference-catalog/ingredient-target-import';
import { RULE_COLUMNS, RULE_EXAMPLES, ruleColumnHeaderText, SHEET_GUIDE, SHEET_RULES } from './ingredient-dose-import.columns';

function addRuleSheet(workbook: ExcelJS.Workbook, records: ImportRecord[], options: { example: boolean; extraHeaders?: string[] }): void {
  addDoseRuleListValidations(addDataSheet(workbook, SHEET_RULES, RULE_COLUMNS, records, { ...options, headerText: ruleColumnHeaderText }), RULE_COLUMNS, INGREDIENT_DOSE_IMPORT_MAX_ROWS);
}

const GUIDE_LINES = [
  `1) Điền mỗi dòng một quy tắc ở sheet "${SHEET_RULES}". Dòng bắt đầu bằng VD- là ví dụ, hệ thống tự bỏ qua.`,
  '2) Lưu file .xlsx, vào Danh mục Chuyên môn > Liều trẻ em > "Nhập Excel". Hệ thống hiện kết quả xem trước, chưa ghi gì tới khi bạn xác nhận.',
  'Chỉ thêm quy tắc của phòng khám. Quy tắc trùng hoạt chất, tuổi và cân nặng với quy tắc đang có thì bỏ qua, không ghi đè.',
  'Các quy tắc phòng khám của cùng hoạt chất không được chồng khoảng tuổi và cân nặng.',
  'Tên hoạt chất phải có sẵn trong danh mục; không tự tạo từ file.',
  `Tối đa ${INGREDIENT_DOSE_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần, file không quá 5 MB.`,
];

export async function buildIngredientDoseTemplate(ingredients: string[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  addRuleSheet(workbook, RULE_EXAMPLES, { example: true });
  addColumnGuideSheet(workbook, SHEET_GUIDE, 'HƯỚNG DẪN NHẬP LIỀU TRẺ EM TỪ EXCEL', GUIDE_LINES, RULE_COLUMNS);
  addCatalogSheet(workbook, IMPORT_CATALOG_SHEET, ['ingredients'] as const, { ingredients: 'Hoạt chất' }, { ingredients });
  return workbookToBuffer(workbook);
}

/** File xuất dùng cùng cột với file mẫu, thêm "Loại" và "Trạng thái" (bộ đọc nhập bỏ qua hai cột này). */
export async function buildIngredientDoseExport(records: ImportRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  addRuleSheet(workbook, records, { example: false, extraHeaders: ['Loại', 'Trạng thái'] });
  return workbookToBuffer(workbook);
}
