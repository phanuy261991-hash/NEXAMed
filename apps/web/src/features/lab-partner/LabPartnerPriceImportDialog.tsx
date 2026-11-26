import type { LabPartnerPriceImportChange, LabPartnerPriceImportPreviewResponse } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { ExcelImportDialog, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { downloadLabPartnerPriceTemplate, inspectLabPartnerPriceImport, previewLabPartnerPriceImport } from './lab-partner.api';
import { useCommitLabPartnerPriceImportMutation } from './lab-partner.queries';
import { describePriceChange, describePriceImportResult, toImportPreview, type PriceImportCommit } from './lab-partner-price-import-model';

const ROW_COLUMNS: ImportRowColumn<LabPartnerPriceImportChange>[] = [
  { header: 'Dịch vụ', render: (r) => <span className="font-semibold">{r.serviceName}</span> },
  { header: 'Đối tác', render: (r) => r.partnerName },
  { header: 'Giá cũ', className: 'w-28 text-right', render: (r) => <span className="tabular-nums">{r.currentAmount === null ? '—' : formatVnd(r.currentAmount)}</span> },
  { header: 'Giá mới', className: 'w-28 text-right', render: (r) => <span className="font-semibold tabular-nums">{formatVnd(r.newAmount)}</span> },
  {
    header: '',
    className: 'w-32 text-center',
    render: (r) => {
      const change = describePriceChange(r);
      return <StatusBadge tone={change.tone}>{change.label}</StatusBadge>;
    },
  },
];

/**
 * Nhập Excel "Giá trả đối tác" (docs/DECISIONS.md #291 GĐ4, #306; mockup B1/B2 đã duyệt 26/11/2026) — hộp thoại dùng chung `ExcelImportDialog`.
 * Có lỗi thì không ghi giá nào; giá mới không đổi giá đã chụp cho mẫu đã gửi.
 */
export function LabPartnerPriceImportDialog({ onClose }: { onClose: () => void }) {
  const commit = useCommitLabPartnerPriceImportMutation();
  return (
    <ExcelImportDialog<LabPartnerPriceImportChange, LabPartnerPriceImportPreviewResponse['errorRows'][number], PriceImportCommit>
      onClose={onClose}
      title="Nhập giá trả đối tác từ Excel"
      itemNoun="giá"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong> hoặc dùng file xuất từ "Giá trả (Excel)". Mỗi dòng là một dịch vụ gửi đối tác, mỗi đối tác đang dùng một cột giá. Chỉ đổi giá của dịch vụ đã có và đã bật "Gửi đối tác".
        </>
      }
      fileHint="1 sheet: Giá trả đối tác — tối đa 2.000 dịch vụ, 5 MB"
      exampleHint="dòng ví dụ của file mẫu"
      emptyFileHint='Điền giá vào sheet "Giá trả đối tác" (xoá dòng ví dụ), lưu file rồi chọn lại.'
      downloadTemplate={downloadLabPartnerPriceTemplate}
      inspectFile={inspectLabPartnerPriceImport}
      previewFile={async (input) => toImportPreview(await previewLabPartnerPriceImport(input))}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      categoryLabels={{}}
      rejectsFileName="danh-sach-dong-loi-gia-tra-doi-tac.csv"
      tabOrder={['valid', 'existing', 'errors']}
      tabLabels={{ valid: 'Thay đổi', existing: 'Không đổi', errors: 'Lỗi' }}
      tileLabels={['Giá sẽ cập nhật', 'Giá không đổi', 'Dòng lỗi, không ghi']}
      columnsNote="cột đối tác tìm theo mã hoặc tên, không cần đúng thứ tự"
      confirmLabel="Ghi giá"
      errorNote="Có lỗi thì không ghi giá nào. Tải danh sách này, sửa trong Excel rồi chọn lại file."
      describeResult={describePriceImportResult}
    />
  );
}
