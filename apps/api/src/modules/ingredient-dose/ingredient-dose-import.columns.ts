import { CATALOG_IMPORT_EXAMPLE_PREFIX } from '@nexamed/shared';
import { DOSE_RULE_FIELD_COLUMNS } from '../../common/excel-import/dose-rule-cells';
import type { ImportColumnBase, ImportRecord } from '../../common/excel-import/excel-import';

/** Cột của file Excel "Liều trẻ em" (docs/DECISIONS.md #366), một nguồn cho file mẫu, file xuất và bộ đọc. Nhãn KHÔNG chứa `*` hay `(`. */
export const SHEET_RULES = 'Liều trẻ em';
export const SHEET_GUIDE = 'Hướng dẫn';

const REQUIRED_AGE = new Set(['ageTo', 'ageToUnit']);
const AGE_TO_GUIDE = 'Bắt buộc, tối đa 16 tuổi. Không tính mốc này: 12 tuổi nghĩa là đến 11 tuổi 11 tháng.';

export const RULE_COLUMNS: ImportColumnBase[] = [
  {
    key: 'names',
    label: 'Hoạt chất',
    requirement: 'required',
    width: 34,
    guide: `Gõ đúng tên trong sheet "Danh mục hiện có". Thuốc phối hợp thì ghi đủ các hoạt chất, ngăn bằng dấu chấm phẩy; quy tắc chỉ áp cho thuốc có đúng các hoạt chất này. Không đặt tên bắt đầu bằng "${CATALOG_IMPORT_EXAMPLE_PREFIX}".`,
  },
  { key: 'basis', label: 'Tính liều theo', requirement: 'optional', width: 24, guide: 'Thuốc phối hợp bắt buộc: hoạt chất dùng để tính liều. Một hoạt chất thì để trống.' },
  ...DOSE_RULE_FIELD_COLUMNS.map((c) => (REQUIRED_AGE.has(c.key) ? { ...c, requirement: 'required', guide: c.key === 'ageTo' ? AGE_TO_GUIDE : c.guide } : c)),
  { key: 'source', label: 'Nguồn', requirement: 'required', width: 34, guide: 'Tài liệu làm căn cứ, ví dụ "Dược thư Quốc gia Việt Nam 2022".' },
];

export const columnLabel = (key: string): string => RULE_COLUMNS.find((c) => c.key === key)!.label;
export const ruleColumnHeaderText = (column: ImportColumnBase): string => column.label + (column.requirement === 'required' ? ' *' : '');

export const RULE_EXAMPLES: ImportRecord[] = [
  { names: 'VD-Tên hoạt chất', ageFrom: 1, ageFromUnit: 'tháng', ageTo: 12, ageToUnit: 'tuổi', kind: 'mg/kg/lần', doseLow: 1, doseHigh: 2, minIntervalHours: 8, source: 'Ghi tài liệu làm căn cứ' },
  { names: 'VD-Tên hoạt chất', ageTo: 1, ageToUnit: 'tháng', kind: 'Không dùng', source: 'Ghi tài liệu làm căn cứ' },
];
