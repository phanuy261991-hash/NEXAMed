import ExcelJS from 'exceljs';
import { DRUG_INTERACTION_GROUP_SUFFIX, DRUG_INTERACTION_IMPORT_MAX_ROWS } from '@nexamed/shared';
import type { ImportRecord } from '../../common/excel-import/excel-import';
import { addCatalogSheet, addColumnGuideSheet, addDataSheet, addListValidation, workbookToBuffer } from '../../common/excel-import/excel-import-workbook';
import { IMPORT_CATALOG_SHEET } from '../reference-catalog/ingredient-target-import';
import { LEVEL_KEYS, LEVEL_LABELS, RULE_COLUMNS, RULE_EXAMPLES, ruleColumnHeaderText, SHEET_GUIDE, SHEET_RULES } from './pregnancy-drug-import.columns';

function addRuleSheet(workbook: ExcelJS.Workbook, records: ImportRecord[], options: { example: boolean; extraHeaders?: string[] }): void {
  const sheet = addDataSheet(workbook, SHEET_RULES, RULE_COLUMNS, records, { ...options, headerText: ruleColumnHeaderText });
  for (const key of LEVEL_KEYS) addListValidation(sheet, RULE_COLUMNS.findIndex((c) => c.key === key) + 1, `"${Object.values(LEVEL_LABELS).join(',')}"`, DRUG_INTERACTION_IMPORT_MAX_ROWS);
}

const GUIDE_LINES = [
  `1) Điền mỗi dòng một quy tắc ở sheet "${SHEET_RULES}". Dòng bắt đầu bằng VD- là ví dụ, hệ thống tự bỏ qua.`,
  '2) Lưu file .xlsx, vào Danh mục Chuyên môn > Thuốc cho thai phụ > "Nhập Excel". Hệ thống hiện kết quả xem trước, chưa ghi gì tới khi bạn xác nhận.',
  'Chỉ thêm quy tắc của phòng khám. Hoạt chất, nhóm đã có quy tắc (mặc định hoặc phòng khám) thì bỏ qua, không ghi đè.',
  'Tên hoạt chất, nhóm phải có sẵn trong danh mục; không tự tạo từ file.',
  `Tối đa ${DRUG_INTERACTION_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} dòng mỗi lần, file không quá 5 MB.`,
];

export async function buildPregnancyDrugTemplate(catalogNames: { ingredients: string[]; groups: string[] }): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  addRuleSheet(workbook, RULE_EXAMPLES, { example: true });
  addColumnGuideSheet(workbook, SHEET_GUIDE, 'HƯỚNG DẪN NHẬP THUỐC CHO THAI PHỤ TỪ EXCEL', GUIDE_LINES, RULE_COLUMNS);
  addCatalogSheet(workbook, IMPORT_CATALOG_SHEET, ['ingredients', 'groups'] as const, { ingredients: 'Hoạt chất', groups: `Nhóm dị ứng chéo (viết kèm "${DRUG_INTERACTION_GROUP_SUFFIX}")` }, catalogNames);
  return workbookToBuffer(workbook);
}

/** File xuất dùng cùng cột với file mẫu, thêm "Loại" và "Trạng thái" (bộ đọc nhập bỏ qua hai cột này). */
export async function buildPregnancyDrugExport(records: ImportRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  addRuleSheet(workbook, records, { example: false, extraHeaders: ['Loại', 'Trạng thái'] });
  return workbookToBuffer(workbook);
}
