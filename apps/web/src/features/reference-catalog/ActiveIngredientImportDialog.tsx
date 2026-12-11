import type { ActiveIngredientImportPreviewResponse, CatalogImportCommitResponse, CatalogImportRowError } from '@nexamed/shared';
import { ExcelImportDialog, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { downloadIngredientImportTemplate, inspectIngredientImport, previewIngredientImport } from './reference-catalog.api';
import { useCommitIngredientImportMutation } from './reference-catalog.queries';

type IngredientRow = ActiveIngredientImportPreviewResponse['validRows'][number];

const ROW_COLUMNS: ImportRowColumn<IngredientRow>[] = [
  { header: 'Tên hoạt chất', render: (r) => <span className="font-semibold">{r.name}</span> },
  { header: 'Mã ATC', className: 'w-32 text-left', render: (r) => r.atcCode ?? '—' },
  { header: 'Nhóm dị ứng chéo', render: (r) => r.groupName ?? '—' },
];

/** Dòng "Đã có sẵn": hoạt chất đang có mà dòng trong file trùng (theo tên hoặc tên khác). */
const EXISTING_COLUMNS: ImportRowColumn<IngredientRow>[] = [
  { header: 'Tên trong file', render: (r) => <span className="font-semibold">{r.name}</span> },
  { header: 'Khớp với hoạt chất', render: (r) => `${r.matchedName ?? r.name}${r.matchedActive === false ? ' · đã ẩn' : ''}` },
];

/** Nhập Excel "Hoạt chất" (docs/DECISIONS.md #338) — hộp thoại dùng chung `ExcelImportDialog`, chỉ khai báo chữ và cột riêng của hoạt chất. */
export function ActiveIngredientImportDialog({ onClose }: { onClose: () => void }) {
  const commit = useCommitIngredientImportMutation();
  return (
    <ExcelImportDialog<IngredientRow, CatalogImportRowError, CatalogImportCommitResponse>
      onClose={onClose}
      title="Nhập Hoạt chất từ Excel"
      itemNoun="hoạt chất"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong> — có sẵn dòng ví dụ, hướng dẫn và danh sách nhóm dị ứng chéo đang có. Hoạt chất trùng <strong>tên hoặc tên khác</strong> với mục đã có được <strong>bỏ qua</strong>, không ghi đè; mã do hệ
          thống tự cấp. Nhóm dị ứng chéo gõ đúng tên nhóm đã có, không tự tạo từ file.
        </>
      }
      fileHint="1 sheet: Hoạt chất — tối đa 2.000 hoạt chất, 5 MB"
      exampleHint="bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền vào sheet "Hoạt chất" (xoá dòng ví dụ rồi nhập hoạt chất thật) và lưu file trước khi chọn lại.'
      downloadTemplate={downloadIngredientImportTemplate}
      inspectFile={inspectIngredientImport}
      previewFile={previewIngredientImport}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      existingColumns={EXISTING_COLUMNS}
      categoryLabels={{}}
      rejectsFileName="danh-sach-dong-loi-hoat-chat.csv"
    />
  );
}
