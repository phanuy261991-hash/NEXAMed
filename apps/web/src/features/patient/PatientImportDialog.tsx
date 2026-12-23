import type { PatientImportCommitResponse, PatientImportPreviewResponse } from '@nexamed/shared';
import { downloadCsv } from '../../shared/format/csv';
import { formatDobDisplay } from '../../shared/format/date';
import { ExcelImportDialog, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { GENDER_LABEL } from './patient-form.utils';
import { CODE_MAP_HEADER, codeMapCsvRows, describePatientImportResult } from './patient-import-model';
import { downloadPatientImportTemplate, inspectPatientImport, previewPatientImport } from './patient.api';
import { useCommitPatientImportMutation } from './patient.queries';

const CATEGORY_LABEL: Record<string, string> = {
  ETHNICITY: 'Dân tộc',
  NATIONALITY: 'Quốc tịch',
  OCCUPATION: 'Nghề nghiệp',
};

type PatientRow = PatientImportPreviewResponse['validRows'][number];

const ROW_COLUMNS: ImportRowColumn<PatientRow>[] = [
  { header: 'Họ và tên', render: (r) => <span className="font-semibold">{r.fullName}</span> },
  { header: 'Ngày sinh', className: 'w-32 text-center', render: (r) => formatDobDisplay(r.dob) },
  { header: 'Giới tính', className: 'w-24 text-left', render: (r) => GENDER_LABEL[r.gender] ?? r.gender },
  { header: 'Số điện thoại', className: 'w-32 text-left', render: (r) => r.phone },
  { header: 'Mã hồ sơ cũ', className: 'w-32 text-left', render: (r) => r.legacyCode ?? '—' },
];

/**
 * Nhập Excel "Bệnh nhân" (docs/DECISIONS.md #308, mockup đã duyệt 26/11/2026) — hộp thoại dùng chung `ExcelImportDialog`, chỉ khai báo chữ, cột riêng của bệnh nhân và bước Kết quả
 * (khoảng mã mới cấp + bảng đối chiếu mã cũ → mã mới). Hệ thống không tự xoá hay gộp hồ sơ: nghi trùng do người nhập chọn ở tab "Nghi trùng".
 */
export function PatientImportDialog({ onClose }: { onClose: () => void }) {
  const commit = useCommitPatientImportMutation();
  return (
    <ExcelImportDialog<PatientRow, PatientImportPreviewResponse['errorRows'][number], PatientImportCommitResponse>
      onClose={onClose}
      title="Nhập bệnh nhân từ Excel"
      itemNoun="hồ sơ"
      templateHint="Dùng file sổ bệnh nhân hiện tại của phòng khám, hoặc tải file mẫu rồi điền theo cột. Cột nào có tên gần giống sẽ được nhận diện tự động."
      fileHint="1 sheet nhập — tối đa 2.000 bệnh nhân, 5 MB"
      exampleHint="họ tên bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền vào sheet "Bệnh nhân" (xoá dòng ví dụ rồi nhập bệnh nhân thật) và lưu file trước khi chọn lại.'
      downloadTemplate={downloadPatientImportTemplate}
      inspectFile={inspectPatientImport}
      previewFile={previewPatientImport}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      categoryLabels={CATEGORY_LABEL}
      rejectsFileName="danh-sach-dong-loi-benh-nhan.csv"
      tabOrder={['suspect', 'errors', 'valid', 'newCatalog']}
      tileLabels={['Dòng hợp lệ', 'Nghi trùng, cần bạn chọn', 'Dòng lỗi, không nhập']}
      suspectHint="Mặc định: bỏ qua hồ sơ đã có, nhập cả hai với trùng trong file"
      describeResult={(result) => describePatientImportResult(result, () => downloadCsv('doi-chieu-ma-benh-nhan.csv', CODE_MAP_HEADER, codeMapCsvRows(result.codeMap)))}
    />
  );
}
