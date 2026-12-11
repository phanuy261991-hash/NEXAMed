import type { CatalogImportCommitResponse, CatalogImportRowError, DrugInteractionImportPreviewResponse } from '@nexamed/shared';
import { ExcelImportDialog, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { downloadInteractionImportTemplate, inspectInteractionImport, previewInteractionImport } from './drug-interaction.api';
import { useCommitInteractionImportMutation } from './drug-interaction.queries';

type InteractionRow = DrugInteractionImportPreviewResponse['validRows'][number];

const SEVERITY_LABEL: Record<InteractionRow['severity'], string> = { CONTRAINDICATED: 'Chống chỉ định', CAUTION: 'Thận trọng' };

/** Tên chính đã khớp danh mục; chữ gõ trong file chỉ hiện thêm (chữ phụ) khi khác tên chính. */
function SideCell({ label, typed }: { label: string; typed?: string }) {
  return (
    <>
      <span className="font-semibold">{label}</span>
      {typed !== undefined && <span className="block text-xs text-slate-500">Trong file: {typed}</span>}
    </>
  );
}

const ROW_COLUMNS: ImportRowColumn<InteractionRow>[] = [
  { header: 'Bên thứ nhất', render: (r) => <SideCell label={r.a} typed={r.aInput} /> },
  { header: 'Bên thứ hai', render: (r) => <SideCell label={r.b} typed={r.bInput} /> },
  { header: 'Mức', className: 'w-36 text-left', render: (r) => SEVERITY_LABEL[r.severity] },
];

/** Dòng "Đã có sẵn": nhãn của cặp đang có trong hệ thống, kèm nguồn (Bộ Y tế / Phòng khám) và trạng thái. */
const EXISTING_COLUMNS: ImportRowColumn<InteractionRow>[] = [
  { header: 'Bên thứ nhất', render: (r) => <span className="font-semibold">{r.a}</span> },
  { header: 'Bên thứ hai', render: (r) => <span className="font-semibold">{r.b}</span> },
  { header: 'Đang có ở', className: 'w-44 text-left', render: (r) => `${r.matchedTier === 'BYT' ? 'Bộ Y tế' : 'Phòng khám'}${r.matchedActive === false ? ' · đã tắt' : ''}` },
];

/** Nhập Excel "Tương tác thuốc" (docs/DECISIONS.md #338) — hộp thoại dùng chung `ExcelImportDialog`, chỉ khai báo chữ và cột riêng của cặp tương tác. */
export function DrugInteractionImportDialog({ onClose }: { onClose: () => void }) {
  const commit = useCommitInteractionImportMutation();
  return (
    <ExcelImportDialog<InteractionRow, CatalogImportRowError, CatalogImportCommitResponse>
      onClose={onClose}
      title="Nhập Tương tác thuốc từ Excel"
      itemNoun="cặp"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong> — có sẵn dòng ví dụ, hướng dẫn và danh sách hoạt chất, nhóm đang có. Chỉ thêm được cặp <strong>phòng khám tự đặt</strong>; cặp đã có (kể cả cặp Bộ Y tế hoặc đã tạm tắt) được{' '}
          <strong>bỏ qua</strong>, không ghi đè. Hoạt chất và nhóm gõ đúng tên trong danh mục, không tự tạo từ file.
        </>
      }
      fileHint="1 sheet: Tương tác thuốc — tối đa 2.000 cặp, 5 MB"
      exampleHint="bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền vào sheet "Tương tác thuốc" (xoá dòng ví dụ rồi nhập cặp thật) và lưu file trước khi chọn lại.'
      downloadTemplate={downloadInteractionImportTemplate}
      inspectFile={inspectInteractionImport}
      previewFile={previewInteractionImport}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      existingColumns={EXISTING_COLUMNS}
      categoryLabels={{}}
      rejectsFileName="danh-sach-dong-loi-tuong-tac-thuoc.csv"
    />
  );
}
