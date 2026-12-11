import { CATALOG_IMPORT_EXAMPLE_PREFIX, DRUG_INTERACTION_GROUP_SUFFIX } from '@nexamed/shared';
import type { ImportColumnBase, ImportRecord } from '../../common/excel-import/excel-import';

/**
 * Cột + dữ liệu ví dụ của file Excel "Tương tác thuốc" (docs/DECISIONS.md #338) — MỘT nguồn dùng chung cho file mẫu, file xuất và bộ đọc nên ba nơi không lệch nhau.
 * Tiêu đề cột = nhãn + dấu ` *` nếu bắt buộc. Nhãn KHÔNG được chứa `*` hay `(` (bộ đọc cắt từ ký tự đó trở đi để lấy lại nhãn).
 */
export const SHEET_INTERACTIONS = 'Tương tác thuốc';
export const SHEET_GUIDE = 'Hướng dẫn';
export const SHEET_CATALOG = 'Danh mục hiện có';

export const COLUMN = {
  a: 'Bên thứ nhất',
  b: 'Bên thứ hai',
  severity: 'Mức',
  management: 'Khuyến cáo',
} as const;

export const SEVERITY_LABELS = { CONTRAINDICATED: 'Chống chỉ định', CAUTION: 'Thận trọng' } as const;

export const INTERACTION_COLUMNS: ImportColumnBase[] = [
  {
    key: 'a',
    label: COLUMN.a,
    requirement: 'required',
    width: 34,
    guide: `Hoạt chất hoặc nhóm dị ứng chéo của bên thứ nhất. Gõ ĐÚNG TÊN trong sheet "Danh mục hiện có"; một nhóm viết kèm "${DRUG_INTERACTION_GROUP_SUFFIX}" (ví dụ "Penicillin ${DRUG_INTERACTION_GROUP_SUFFIX}"). Nhiều mục thì ngăn cách bằng dấu chấm phẩy (;), tối đa 30 mục. KHÔNG đặt tên bắt đầu bằng "${CATALOG_IMPORT_EXAMPLE_PREFIX}" — dòng đó được coi là dòng ví dụ và bị bỏ qua.`,
  },
  { key: 'b', label: COLUMN.b, requirement: 'required', width: 34, guide: 'Như cột "Bên thứ nhất", cho bên thứ hai. Hai bên của một cặp phải khác nhau.' },
  { key: 'severity', label: COLUMN.severity, requirement: 'required', width: 18, guide: `Chọn "${SEVERITY_LABELS.CONTRAINDICATED}" hoặc "${SEVERITY_LABELS.CAUTION}". Chống chỉ định có thể chặn ký đơn nếu phòng khám bật chặn ký.` },
  { key: 'management', label: COLUMN.management, requirement: 'optional', width: 44, guide: 'Lời khuyến cáo hiện cho bác sĩ khi gặp cặp này (ví dụ "Theo dõi huyết áp"), tối đa 2.000 ký tự.' },
];

export function interactionColumnHeaderText(column: ImportColumnBase): string {
  return column.label + (column.requirement === 'required' ? ' *' : '');
}

/** Dữ liệu ví dụ trong file mẫu (2 dòng) — Bên thứ nhất bắt đầu bằng `VD-` nên bị bỏ qua khi nhập. */
export const INTERACTION_EXAMPLES: ImportRecord[] = [
  { a: 'VD-Ibuprofen', b: 'Furosemid', severity: SEVERITY_LABELS.CAUTION, management: 'Theo dõi huyết áp, chức năng thận.' },
  { a: `VD-Penicillin ${DRUG_INTERACTION_GROUP_SUFFIX}; Amoxicillin`, b: 'Methotrexat', severity: SEVERITY_LABELS.CONTRAINDICATED },
];
