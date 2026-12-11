import ExcelJS from 'exceljs';
import { DRUG_IMPORT_MAX_ROWS } from '@nexamed/shared';
import { addCatalogSheet, addDataSheet, addListValidation, IMPORT_HEADER_FILL, workbookToBuffer } from '../../common/excel-import/excel-import-workbook';
import {
  columnHeaderText,
  INGREDIENT_COLUMNS,
  INGREDIENT_EXAMPLES,
  ITEM_COLUMNS,
  ITEM_EXAMPLES,
  SHEET_CATALOG,
  SHEET_GUIDE,
  SHEET_INGREDIENTS,
  SHEET_ITEMS,
  SHEET_UNITS,
  UNIT_COLUMNS,
  UNIT_EXAMPLES,
  SHEET_DOSE_PRESETS,
  DOSE_PRESET_COLUMNS,
  DOSE_PRESET_EXAMPLES,
  SHEET_DOSE_RULES,
  DOSE_RULE_COLUMNS,
  DOSE_RULE_EXAMPLES,
  type ImportColumn,
  type ImportRecord,
} from './drug-import.columns';

/** 9 danh mục dùng chung mà file nhập tham chiếu theo TÊN — nhãn hiện ở sheet "Danh mục hiện có" và thông báo lỗi. */
export const DRUG_IMPORT_CATEGORIES = [
  'UNIT',
  'MANUFACTURER',
  'DRUG_GROUP',
  'SUPPLY_GROUP',
  'DRUG_ROUTE',
  'DOSAGE_FORM',
  'COUNTRY_OF_ORIGIN',
  'STORAGE_CONDITION',
  'STORAGE_LOCATION',
  'ACTIVE_INGREDIENT',
] as const;
export type DrugImportCategory = (typeof DRUG_IMPORT_CATEGORIES)[number];

export const DRUG_IMPORT_CATEGORY_LABELS: Record<DrugImportCategory, string> = {
  UNIT: 'Đơn vị tính',
  MANUFACTURER: 'Hãng sản xuất',
  DRUG_GROUP: 'Nhóm thuốc',
  SUPPLY_GROUP: 'Phân nhóm VTYT',
  DRUG_ROUTE: 'Đường dùng',
  DOSAGE_FORM: 'Dạng bào chế',
  COUNTRY_OF_ORIGIN: 'Nước sản xuất',
  STORAGE_CONDITION: 'Điều kiện bảo quản',
  STORAGE_LOCATION: 'Vị trí bảo quản',
  ACTIVE_INGREDIENT: 'Hoạt chất',
};

/** Ô chọn sẵn cho các cột giá trị cố định (Loại, Có/Không, Phân loại kiểm soát) — chống gõ sai. */
function addListValidations(sheet: ExcelJS.Worksheet): void {
  const lists: Record<string, string> = {
    itemType: '"Thuốc,Vật tư"',
    isBatchManaged: '"Có,Không"',
    internalUseOnly: '"Có,Không"',
    supplyUsageNature: '"Dùng 1 lần,Tái sử dụng"',
    isPrescriptionOnly: '"Có,Không"',
    isTraditional: '"Có,Không"',
    isSplittable: '"Có,Không"',
    doseMode: '"Theo buổi,Khi cần"',
    controlType: '"Thường,Độc,Gây nghiện,Hướng thần,Tiền chất"',
  };
  ITEM_COLUMNS.forEach((c, i) => {
    const list = lists[c.key];
    if (list) addListValidation(sheet, i + 1, list, DRUG_IMPORT_MAX_ROWS);
  });
}

function addDoseRuleListValidations(sheet: ExcelJS.Worksheet): void {
  const lists: Record<string, string> = {
    ageFromUnit: '"ngày,tháng,tuổi"',
    ageToUnit: '"ngày,tháng,tuổi"',
    kind: '"mg/kg/ngày,mg/kg/lần,Cố định mỗi lần,Không dùng"',
  };
  DOSE_RULE_COLUMNS.forEach((c, i) => {
    const list = lists[c.key];
    if (list) addListValidation(sheet, i + 1, list, DRUG_IMPORT_MAX_ROWS);
  });
}

const REQUIREMENT_TEXT = {
  required: 'Bắt buộc',
  priceRequired: 'Bắt buộc (trừ hàng chỉ dùng nội bộ)',
  medicineRequired: 'Bắt buộc với Thuốc',
  supplyRequired: 'Bắt buộc với Vật tư',
  medicineOnly: 'Tuỳ chọn (chỉ Thuốc)',
  supplyOnly: 'Tuỳ chọn (chỉ Vật tư)',
  optional: 'Tuỳ chọn',
} as const;

function addGuideSheet(workbook: ExcelJS.Workbook): void {
  const sheet = workbook.addWorksheet(SHEET_GUIDE);
  sheet.columns = [{ width: 20 }, { width: 32 }, { width: 22 }, { width: 110 }];
  const title = sheet.addRow(['HƯỚNG DẪN NHẬP THUỐC & VẬT TƯ TỪ EXCEL']);
  title.font = { bold: true, size: 14 };
  sheet.addRow([]);
  const general = [
    'Cách làm:',
    `1) Sheet "${SHEET_ITEMS}": mỗi dòng là 1 mặt hàng (thuốc hoặc vật tư). Điền các cột có dấu * (cột có "(thuốc)"/"(vật tư)" chỉ bắt buộc khi Loại tương ứng; "(trừ nội bộ)" nghĩa là bắt buộc trừ mặt hàng Chỉ dùng nội bộ).`,
    `2) Sheet "${SHEET_INGREDIENTS}": mỗi thuốc cần ÍT NHẤT 1 hoạt chất kèm hàm lượng — ghi mã thuốc ở cột đầu, nhiều hoạt chất thì ghi nhiều dòng cùng mã. Vật tư không cần.`,
    `3) Sheet "${SHEET_UNITS}" (tuỳ chọn): nếu mặt hàng bán/nhập theo nhiều đơn vị (Hộp > Vỉ > Viên) thì khai các bậc quy đổi, xếp từ nhỏ đến lớn.`,
    `4) Sheet "${SHEET_DOSE_PRESETS}" (tuỳ chọn, chỉ thuốc): các nhóm liều gợi ý (Người lớn, Trẻ em...) để bác sĩ bấm chọn ở màn kê đơn — mỗi dòng một nhóm, ghi mã thuốc ở cột đầu, liều Sáng/Trưa/Chiều/Tối bội của ¼.`,
    `5) Sheet "${SHEET_DOSE_RULES}" (tuỳ chọn, chỉ thuốc): quy tắc kiểm soát liều khi kê đơn — mỗi dòng một quy tắc theo khoảng tuổi/cân nặng, ghi mã thuốc ở cột đầu. Cần khai thêm 3 cột cuối sheet "${SHEET_ITEMS}" (Hàm lượng tính liều mg, Hàm lượng trong mỗi, Bước liều). Hệ thống KHÔNG nạp sẵn quy tắc nào; dòng ví dụ chỉ minh hoạ cách điền, không phải khuyến cáo điều trị.`,
    '6) Các dòng ví dụ (mã bắt đầu bằng VD-, chữ nghiêng xám) hệ thống TỰ BỎ QUA — có thể giữ hoặc xoá, nhưng đừng đặt mã thật bắt đầu bằng VD-.',
    '7) Lưu file .xlsx, vào Danh mục Thuốc & Vật tư > "Nhập Excel", chọn file. Hệ thống đọc và HIỆN KẾT QUẢ XEM TRƯỚC (hợp lệ / đã có sẵn / lỗi) — chưa ghi gì cho tới khi bạn bấm "Xác nhận nhập".',
    '',
    'Lưu ý:',
    '- Các cột Đơn vị, Hãng sản xuất, Nhóm thuốc, Đường dùng, Dạng bào chế, Nước sản xuất, Điều kiện/Vị trí bảo quản, Hoạt chất: gõ TÊN (không phân biệt hoa thường/dấu). Tên chưa có trong danh mục sẽ được TỰ TẠO MỚI khi bạn xác nhận nhập (xem sheet "Danh mục hiện có" để chọn đúng tên sẵn có, tránh tạo trùng).',
    `- Mã đã tồn tại trong hệ thống: bỏ qua, không ghi đè — RIÊNG phần kiểm soát liều (3 cột cuối sheet "${SHEET_ITEMS}" và sheet "${SHEET_DOSE_RULES}") được CẬP NHẬT cho thuốc đã có: ô trống ở 3 cột đó giữ nguyên giá trị hiện có, có dòng ở sheet "${SHEET_DOSE_RULES}" thì thay cả bộ quy tắc cũ của thuốc, không có dòng nào thì giữ nguyên quy tắc.`,
    '- Dòng sai: không nhập, kèm lý do ở màn xem trước — sửa file rồi tải lên lại.',
    `- Tối đa ${DRUG_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} mặt hàng mỗi lần nhập, file không quá 5 MB. Không đổi tên sheet, không chèn/đổi thứ tự cột.`,
    '- File này chỉ nhập DANH MỤC mặt hàng. Số lượng tồn kho đầu kỳ nhập riêng bằng Phiếu nhập kho.',
  ];
  for (const text of general) {
    const row = sheet.addRow([text]);
    sheet.mergeCells(row.number, 1, row.number, 4);
    row.alignment = { wrapText: true, vertical: 'top' };
    if (text.endsWith(':')) row.font = { bold: true };
  }
  sheet.addRow([]);

  const tables: { name: string; columns: ImportColumn[] }[] = [
    { name: SHEET_ITEMS, columns: ITEM_COLUMNS },
    { name: SHEET_INGREDIENTS, columns: INGREDIENT_COLUMNS },
    { name: SHEET_UNITS, columns: UNIT_COLUMNS },
    { name: SHEET_DOSE_PRESETS, columns: DOSE_PRESET_COLUMNS },
    { name: SHEET_DOSE_RULES, columns: DOSE_RULE_COLUMNS },
  ];
  const header = sheet.addRow(['Sheet', 'Cột', 'Mức độ', 'Cách điền']);
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = IMPORT_HEADER_FILL;
  });
  for (const table of tables) {
    for (const c of table.columns) {
      const row = sheet.addRow([table.name, c.label, REQUIREMENT_TEXT[c.requirement], c.guide]);
      row.alignment = { wrapText: true, vertical: 'top' };
    }
  }
}

/** File mẫu: 5 sheet nhập (kèm dòng ví dụ) + "Hướng dẫn" + "Danh mục hiện có" (tên đang có của phòng khám). */
export async function buildDrugImportTemplate(catalogNames: Record<DrugImportCategory, string[]>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const items = addDataSheet(workbook, SHEET_ITEMS, ITEM_COLUMNS, ITEM_EXAMPLES, { example: true, headerText: columnHeaderText });
  addListValidations(items);
  addDataSheet(workbook, SHEET_INGREDIENTS, INGREDIENT_COLUMNS, INGREDIENT_EXAMPLES, { example: true, headerText: columnHeaderText });
  addDataSheet(workbook, SHEET_UNITS, UNIT_COLUMNS, UNIT_EXAMPLES, { example: true, headerText: columnHeaderText });
  addDataSheet(workbook, SHEET_DOSE_PRESETS, DOSE_PRESET_COLUMNS, DOSE_PRESET_EXAMPLES, { example: true, headerText: columnHeaderText });
  addDoseRuleListValidations(addDataSheet(workbook, SHEET_DOSE_RULES, DOSE_RULE_COLUMNS, DOSE_RULE_EXAMPLES, { example: true, headerText: columnHeaderText }));
  addGuideSheet(workbook);
  addCatalogSheet(workbook, SHEET_CATALOG, DRUG_IMPORT_CATEGORIES, DRUG_IMPORT_CATEGORY_LABELS, catalogNames);
  return workbookToBuffer(workbook);
}

/** File xuất: cùng 5 sheet với file mẫu (nhập lại được; mã trùng sẽ vào nhóm "Đã có sẵn") + cột "Trạng thái" cuối sheet 1. */
export async function buildDrugExportWorkbook(items: ImportRecord[], ingredients: ImportRecord[], units: ImportRecord[], dosePresets: ImportRecord[], doseRules: ImportRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = addDataSheet(workbook, SHEET_ITEMS, ITEM_COLUMNS, items, { example: false, headerText: columnHeaderText, extraHeaders: ['Trạng thái'] });
  addListValidations(sheet);
  addDataSheet(workbook, SHEET_INGREDIENTS, INGREDIENT_COLUMNS, ingredients, { example: false, headerText: columnHeaderText });
  addDataSheet(workbook, SHEET_UNITS, UNIT_COLUMNS, units, { example: false, headerText: columnHeaderText });
  addDataSheet(workbook, SHEET_DOSE_PRESETS, DOSE_PRESET_COLUMNS, dosePresets, { example: false, headerText: columnHeaderText });
  addDoseRuleListValidations(addDataSheet(workbook, SHEET_DOSE_RULES, DOSE_RULE_COLUMNS, doseRules, { example: false, headerText: columnHeaderText }));
  return workbookToBuffer(workbook);
}
