import type { DrugImportCommitResponse } from '@nexamed/shared';
import type { ImportInput } from '../../shared/api/import-file';
import { ExcelImportDialog, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { downloadDrugImportTemplate, inspectDrugImport, previewDrugImport } from './drug.api';
import { describeDoseUpdateCell, describeDrugImportResult, hasDoseUpdates, toDrugImportPreview, type DrugImportErrorRow, type DrugImportRow } from './drug-import-model';
import { useCommitDrugImportMutation } from './drug.queries';

const CATEGORY_LABEL: Record<string, string> = {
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

const ROW_COLUMNS: ImportRowColumn<DrugImportRow>[] = [
  { header: 'Mã', render: (r) => <span className="font-semibold">{r.code}</span> },
  { header: 'Tên', render: (r) => r.name },
  { header: 'Loại', className: 'w-24 text-left', render: (r) => (r.itemType === 'MEDICINE' ? 'Thuốc' : 'Vật tư') },
  { header: 'Hoạt chất', className: 'w-24 text-center', render: (r) => r.ingredientCount },
  { header: 'Quy đổi', className: 'w-24 text-center', render: (r) => r.unitCount },
  { header: 'Quy tắc liều', className: 'w-28 text-center', render: (r) => r.doseRuleCount },
];

/** Tab "Đã có sẵn": CHỈ khi file có thuốc được cập nhật phần kiểm soát liều (#336) mới thêm cột nói rõ thuốc nào được cập nhật; không thì giữ nguyên như trước. */
const UPDATE_COLUMN: ImportRowColumn<DrugImportRow> = { header: 'Cập nhật', className: 'w-48 text-left', render: (r) => <span className="whitespace-nowrap">{describeDoseUpdateCell(r)}</span> };
const existingColumns = (preview: Parameters<typeof hasDoseUpdates>[0]): ImportRowColumn<DrugImportRow>[] => (hasDoseUpdates(preview) ? [...ROW_COLUMNS, UPDATE_COLUMN] : ROW_COLUMNS);
/** Ô số thứ hai: "Đã có sẵn, bỏ qua" như cũ; có thuốc được cập nhật thì chữ "bỏ qua" không còn đúng nên chỉ ghi "Đã có sẵn". */
const tileLabels = (preview: Parameters<typeof hasDoseUpdates>[0]): [string, string, string] => ['Dòng hợp lệ', hasDoseUpdates(preview) ? 'Đã có sẵn' : 'Đã có sẵn, bỏ qua', 'Dòng lỗi, không nhập'];

const previewDrugImportView = (input: ImportInput) => previewDrugImport(input).then(toDrugImportPreview);

/** Nhập Excel "Thuốc & Vật tư" (docs/DECISIONS.md #210) — hộp thoại dùng chung `ExcelImportDialog`, chỉ khai báo chữ và cột riêng của thuốc/vật tư. */
export function DrugImportDialog({ onClose }: { onClose: () => void }) {
  const commit = useCommitDrugImportMutation();
  return (
    <ExcelImportDialog<DrugImportRow, DrugImportErrorRow, DrugImportCommitResponse>
      onClose={onClose}
      title="Nhập Thuốc & Vật tư từ Excel"
      itemNoun="mặt hàng"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong> — có sẵn dữ liệu ví dụ và hướng dẫn điền từng cột. Mã đã có trong hệ thống được <strong>bỏ qua</strong>, không ghi đè — trừ hàm lượng, bước liều và quy tắc liều của thuốc nếu file có điền. Chỉ nhập danh mục mặt hàng, không nhập tồn kho.
        </>
      }
      fileHint="5 sheet: Thuốc & Vật tư · Hoạt chất · Quy đổi đơn vị · Liều mẫu · Quy tắc liều — tối đa 2.000 mặt hàng, 5 MB"
      exampleHint="mã bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền vào sheet "Thuốc & Vật tư" (xoá dòng ví dụ rồi nhập mặt hàng thật) và lưu file trước khi chọn lại.'
      downloadTemplate={downloadDrugImportTemplate}
      inspectFile={inspectDrugImport}
      previewFile={previewDrugImportView}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      existingColumns={existingColumns}
      tileLabels={tileLabels}
      describeResult={describeDrugImportResult}
      categoryLabels={CATEGORY_LABEL}
      rejectsFileName="danh-sach-dong-loi-thuoc-vat-tu.csv"
    />
  );
}
