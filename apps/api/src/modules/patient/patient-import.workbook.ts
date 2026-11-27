import ExcelJS from 'exceljs';
import { PATIENT_IMPORT_MAX_ROWS } from '@nexamed/shared';
import { addCatalogSheet, addDataSheet, addListValidation, IMPORT_HEADER_FILL, workbookToBuffer } from '../../common/excel-import/excel-import-workbook';
import { PATIENT_COLUMNS, PATIENT_EXAMPLES, patientColumnHeaderText, SHEET_CATALOG, SHEET_GUIDE, SHEET_PATIENTS, type PatientColumnRequirement } from './patient-import.columns';

/** Danh mục dùng chung mà file nhập tham chiếu theo TÊN (tên chưa có thì chọn mục có sẵn hoặc tạo mới ở bước "Ghép tên"). */
export const PATIENT_IMPORT_CATEGORIES = ['ETHNICITY', 'NATIONALITY', 'OCCUPATION'] as const;
export type PatientImportCategory = (typeof PATIENT_IMPORT_CATEGORIES)[number];

export const PATIENT_IMPORT_CATEGORY_LABELS: Record<PatientImportCategory, string> = {
  ETHNICITY: 'Dân tộc',
  NATIONALITY: 'Quốc tịch',
  OCCUPATION: 'Nghề nghiệp',
};

const REQUIREMENT_TEXT: Record<PatientColumnRequirement, string> = {
  required: 'Bắt buộc',
  adultRequired: 'Bắt buộc từ 18 tuổi',
  optional: 'Tuỳ chọn',
};

function addGuideSheet(workbook: ExcelJS.Workbook): void {
  const sheet = workbook.addWorksheet(SHEET_GUIDE);
  sheet.columns = [{ width: 22 }, { width: 22 }, { width: 24 }, { width: 110 }];
  const title = sheet.addRow(['HƯỚNG DẪN NHẬP BỆNH NHÂN TỪ EXCEL']);
  title.font = { bold: true, size: 14 };
  sheet.addRow([]);
  const general = [
    'Cách làm:',
    `1) Sheet "${SHEET_PATIENTS}": mỗi dòng là 1 bệnh nhân. Điền các cột có dấu *. Có thể dùng thẳng file sổ bệnh nhân hiện có: hệ thống tìm dòng tiêu đề trong 10 dòng đầu và nhận cột theo tên, thứ tự cột tuỳ ý.`,
    '2) Các dòng ví dụ (Họ và tên bắt đầu bằng VD-, chữ nghiêng xám) hệ thống TỰ BỎ QUA — có thể giữ hoặc xoá, nhưng đừng đặt tên thật bắt đầu bằng VD-.',
    '3) Lưu file .xlsx, vào Hồ sơ bệnh nhân > "Nhập Excel", chọn file. Hệ thống đọc và HIỆN KẾT QUẢ XEM TRƯỚC (hợp lệ / nghi trùng / lỗi, kèm số dòng, tên cột và cách sửa) — chưa ghi gì cho tới khi bạn bấm "Nhập".',
    '',
    'Lưu ý:',
    '- Mã bệnh nhân mới do hệ thống tự cấp theo bộ đếm của công ty — file không tự đặt mã. Mã trong sổ cũ điền ở cột "Mã hồ sơ cũ": được lưu để tìm kiếm, và có bảng đối chiếu mã cũ → mã mới sau khi nhập.',
    '- Bệnh nhân dùng chung cả công ty (mọi chi nhánh), nhập một lần là dùng được ở mọi chi nhánh.',
    '- Nghi trùng: hồ sơ đã có cùng họ tên + ngày sinh, cùng số CCCD/CMND hoặc cùng Mã hồ sơ cũ; hoặc hai dòng trong file giống nhau. Hệ thống KHÔNG tự xoá hay gộp: mặc định bỏ qua hồ sơ đã có và nhập cả hai dòng trùng trong file, bạn đổi lựa chọn ở bước xem trước. Số CCCD đã thuộc hồ sơ khác thì không thể tạo thêm.',
    '- Dân tộc, Quốc tịch, Nghề nghiệp: gõ TÊN (không phân biệt hoa thường/dấu). Tên chưa có trong danh mục thì chọn mục có sẵn hoặc tạo mới ở bước "Ghép tên" (lựa chọn được nhớ cho lần sau).',
    `- Tối đa ${PATIENT_IMPORT_MAX_ROWS.toLocaleString('vi-VN')} bệnh nhân mỗi lần nhập, file không quá 5 MB. Số điện thoại/CCCD nên để định dạng Văn bản để không mất số 0 ở đầu. Không đổi tên sheet.`,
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
  for (const c of PATIENT_COLUMNS) {
    const row = sheet.addRow([SHEET_PATIENTS, c.label, REQUIREMENT_TEXT[c.requirement], c.guide]);
    row.alignment = { wrapText: true, vertical: 'top' };
  }
}

/** File mẫu: sheet nhập (kèm dòng ví dụ) + "Hướng dẫn" + "Danh mục hiện có" (tên đang có của phòng khám). */
export async function buildPatientImportTemplate(catalogNames: Record<PatientImportCategory, string[]>): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = addDataSheet(workbook, SHEET_PATIENTS, PATIENT_COLUMNS, PATIENT_EXAMPLES, { example: true, headerText: patientColumnHeaderText });
  const genderIndex = PATIENT_COLUMNS.findIndex((c) => c.key === 'gender') + 1;
  addListValidation(sheet, genderIndex, '"Nam,Nữ,Khác"', PATIENT_IMPORT_MAX_ROWS);
  addGuideSheet(workbook);
  addCatalogSheet(workbook, SHEET_CATALOG, PATIENT_IMPORT_CATEGORIES, PATIENT_IMPORT_CATEGORY_LABELS, catalogNames);
  return workbookToBuffer(workbook);
}
