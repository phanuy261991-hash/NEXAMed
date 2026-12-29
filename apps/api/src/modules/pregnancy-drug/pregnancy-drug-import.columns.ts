import { CATALOG_IMPORT_EXAMPLE_PREFIX, DRUG_INTERACTION_GROUP_SUFFIX } from '@nexamed/shared';
import type { ImportColumnBase, ImportRecord } from '../../common/excel-import/excel-import';

/** Cột của file Excel "Thuốc cho thai phụ" (docs/DECISIONS.md #364), một nguồn cho file mẫu, file xuất và bộ đọc. Nhãn KHÔNG chứa `*` hay `(`. */
export const SHEET_RULES = 'Thuốc cho thai phụ';
export const SHEET_GUIDE = 'Hướng dẫn';

export const LEVEL_LABELS = { CONTRAINDICATED: 'Chống chỉ định', CAUTION: 'Thận trọng' } as const;
export const LEVEL_KEYS = ['trimester1', 'trimester2', 'trimester3', 'breastfeeding'] as const;

const LEVEL_GUIDE = `Chọn "${LEVEL_LABELS.CONTRAINDICATED}" hoặc "${LEVEL_LABELS.CAUTION}"; để trống là chưa khai.`;
export const RULE_COLUMNS: ImportColumnBase[] = [
  {
    key: 'target',
    label: 'Hoạt chất hoặc nhóm',
    requirement: 'required',
    width: 34,
    guide: `Gõ đúng tên trong sheet "Danh mục hiện có"; nhóm viết kèm "${DRUG_INTERACTION_GROUP_SUFFIX}". Nhiều mục thì ngăn bằng dấu chấm phẩy. Không đặt tên bắt đầu bằng "${CATALOG_IMPORT_EXAMPLE_PREFIX}".`,
  },
  { key: 'trimester1', label: '3 tháng đầu', requirement: 'optional', width: 18, guide: `Đến 13 tuần 6 ngày. ${LEVEL_GUIDE} Mỗi dòng phải khai ít nhất một giai đoạn.` },
  { key: 'trimester2', label: '3 tháng giữa', requirement: 'optional', width: 18, guide: `14 đến 27 tuần 6 ngày. ${LEVEL_GUIDE}` },
  { key: 'trimester3', label: '3 tháng cuối', requirement: 'optional', width: 18, guide: `Từ 28 tuần. ${LEVEL_GUIDE}` },
  { key: 'breastfeeding', label: 'Cho con bú', requirement: 'optional', width: 18, guide: LEVEL_GUIDE },
  { key: 'reason', label: 'Lý do', requirement: 'optional', width: 40, guide: 'Câu ngắn hiện cho bác sĩ.' },
  { key: 'alternative', label: 'Thay bằng', requirement: 'optional', width: 28, guide: 'Thuốc có thể dùng thay.' },
  { key: 'source', label: 'Nguồn', requirement: 'required', width: 34, guide: 'Tài liệu làm căn cứ, ví dụ "Dược thư Quốc gia Việt Nam 2022".' },
];

export const columnLabel = (key: string): string => RULE_COLUMNS.find((c) => c.key === key)!.label;
export const ruleColumnHeaderText = (column: ImportColumnBase): string => column.label + (column.requirement === 'required' ? ' *' : '');

export const RULE_EXAMPLES: ImportRecord[] = [
  { target: 'VD-Tên hoạt chất', trimester1: LEVEL_LABELS.CAUTION, trimester2: LEVEL_LABELS.CAUTION, trimester3: LEVEL_LABELS.CONTRAINDICATED, reason: 'Ghi lý do ngắn', source: 'Ghi tài liệu làm căn cứ' },
];
