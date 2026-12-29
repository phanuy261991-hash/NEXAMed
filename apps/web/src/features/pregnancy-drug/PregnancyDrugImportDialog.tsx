import type { CatalogImportCommitResponse, CatalogImportRowError, PregnancyDrugImportRow } from '@nexamed/shared';
import { ExcelImportDialog, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { LevelBadge } from './LevelBadge';
import { downloadPregnancyDrugTemplate, inspectPregnancyDrugImport, previewPregnancyDrugImport } from './pregnancy-drug.api';
import { useCommitPregnancyDrugImportMutation } from './pregnancy-drug.queries';
import { RULE_STAGES } from './pregnancy-drug-view';

const LABEL_COLUMN: ImportRowColumn<PregnancyDrugImportRow> = { header: 'Hoạt chất, nhóm', render: (r) => <span className="font-semibold">{r.label}</span> };
const ROW_COLUMNS: ImportRowColumn<PregnancyDrugImportRow>[] = [LABEL_COLUMN, ...RULE_STAGES.map(({ key, label }) => ({ header: label, render: (r: PregnancyDrugImportRow) => <LevelBadge level={r[key]} /> }))];
const EXISTING_COLUMNS: ImportRowColumn<PregnancyDrugImportRow>[] = [LABEL_COLUMN, { header: 'Đang có ở', className: 'w-52 text-left', render: (r) => (r.matchedTier === 'DEFAULT' ? 'Quy tắc mặc định' : 'Quy tắc phòng khám') }];

/** Nhập quy tắc của phòng khám từ Excel: xem trước rồi mới lưu. */
export function PregnancyDrugImportDialog({ onClose }: { onClose: () => void }) {
  const commit = useCommitPregnancyDrugImportMutation();
  return (
    <ExcelImportDialog<PregnancyDrugImportRow, CatalogImportRowError, CatalogImportCommitResponse>
      onClose={onClose}
      title="Nhập quy tắc từ Excel"
      itemNoun="quy tắc"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong>, có sẵn dòng ví dụ và danh sách hoạt chất, nhóm. Hoạt chất đã có quy tắc thì <strong>bỏ qua</strong>, không ghi đè.
        </>
      }
      fileHint="1 sheet: Thuốc cho thai phụ, tối đa 2.000 quy tắc, 5 MB"
      exampleHint="bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền vào sheet "Thuốc cho thai phụ" (xoá dòng ví dụ rồi nhập quy tắc thật) và lưu file trước khi chọn lại.'
      downloadTemplate={downloadPregnancyDrugTemplate}
      inspectFile={inspectPregnancyDrugImport}
      previewFile={previewPregnancyDrugImport}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      existingColumns={EXISTING_COLUMNS}
      categoryLabels={{}}
      rejectsFileName="danh-sach-dong-loi-thuoc-cho-thai-phu.csv"
    />
  );
}
