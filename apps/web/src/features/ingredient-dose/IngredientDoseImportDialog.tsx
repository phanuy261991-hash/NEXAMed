import type { CatalogImportCommitResponse, CatalogImportRowError, IngredientDoseImportRow } from '@nexamed/shared';
import { ExcelImportDialog, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { downloadIngredientDoseTemplate, inspectIngredientDoseImport, previewIngredientDoseImport } from './ingredient-dose.api';
import { useCommitIngredientDoseImportMutation } from './ingredient-dose.queries';
import { ruleAge, ruleName } from './ingredient-dose-view';
import { DoseCell } from './rule-columns';

const ROW_COLUMNS: ImportRowColumn<IngredientDoseImportRow>[] = [
  { header: 'Hoạt chất', render: (r) => <span className="font-semibold">{ruleName(r.rule)}</span> },
  { header: 'Tuổi', render: (r) => ruleAge(r.rule) },
  { header: 'Liều', render: (r) => <DoseCell rule={r.rule} /> },
];
const EXISTING_COLUMNS: ImportRowColumn<IngredientDoseImportRow>[] = [...ROW_COLUMNS, { header: 'Đang có ở', className: 'w-44 text-left', render: (r) => (r.matchedTier === 'DEFAULT' ? 'Quy tắc mặc định' : 'Quy tắc phòng khám') }];

/** Nhập quy tắc liều trẻ em của phòng khám từ Excel: xem trước rồi mới lưu. */
export function IngredientDoseImportDialog({ onClose }: { onClose: () => void }) {
  const commit = useCommitIngredientDoseImportMutation();
  return (
    <ExcelImportDialog<IngredientDoseImportRow, CatalogImportRowError, CatalogImportCommitResponse>
      onClose={onClose}
      title="Nhập quy tắc từ Excel"
      itemNoun="quy tắc"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong>, có sẵn dòng ví dụ và danh sách hoạt chất. Quy tắc đã có thì <strong>bỏ qua</strong>, không ghi đè.
        </>
      }
      fileHint="1 sheet: Liều trẻ em, tối đa 2.000 quy tắc, 5 MB"
      exampleHint="bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền vào sheet "Liều trẻ em" (xoá dòng ví dụ rồi nhập quy tắc thật) và lưu file trước khi chọn lại.'
      downloadTemplate={downloadIngredientDoseTemplate}
      inspectFile={inspectIngredientDoseImport}
      previewFile={previewIngredientDoseImport}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      existingColumns={EXISTING_COLUMNS}
      categoryLabels={{}}
      rejectsFileName="danh-sach-dong-loi-lieu-tre-em.csv"
    />
  );
}
