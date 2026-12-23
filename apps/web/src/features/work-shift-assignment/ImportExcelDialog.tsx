import { useMutation } from '@tanstack/react-query';
import type { ImportWorkShiftAssignmentRowError, ImportWorkShiftAssignmentValidRow, ImportWorkShiftAssignmentsCommitResponse } from '@nexamed/shared';
import type { ImportInput } from '../../shared/api/import-file';
import { Combobox } from '../../shared/ui/Combobox';
import { ExcelImportDialog, type ImportPreviewLike, type ImportResultView, type ImportRowColumn } from '../../shared/ui/ExcelImportDialog';
import { monthOptionsAround } from './schedule-import-model';
import { commitImportWorkShiftAssignments, downloadWorkShiftAssignmentTemplate, inspectImportWorkShiftAssignments, previewImportWorkShiftAssignments } from './work-shift-assignment.api';

type CommitResult = ImportWorkShiftAssignmentsCommitResponse & { duplicateCount: number; newCatalogItemCount: number };

const ROW_COLUMNS: ImportRowColumn<ImportWorkShiftAssignmentValidRow>[] = [
  { header: 'Nhân viên', render: (r) => <span className="font-semibold">{r.employeeName}</span> },
  { header: 'Ngày', className: 'w-32 text-center', render: (r) => `${r.workDate.slice(8, 10)}/${r.workDate.slice(5, 7)}/${r.workDate.slice(0, 4)}` },
  { header: 'Ca', className: 'w-40 text-left', render: (r) => r.workShiftName },
];

/**
 * Nhập Excel "Lịch làm việc nhân viên" (chỉ scope global; docs/DECISIONS.md #306 GĐ6, mockup C1–C3 đã duyệt) — hộp thoại dùng chung `ExcelImportDialog`: File và cột (chọn sheet, xác nhận tháng đoán từ file,
 * nhận diện cột) → Ghép tên (ký hiệu ca, nhân viên chưa khớp; được nhớ cho tháng sau) → Xem trước (ô hợp lệ, trùng lịch đã có: giữ / thay / cộng thêm, ô lỗi) → Kết quả. \`defaultMonth\` = tháng đang xem trên lưới,
 * dùng khi không đoán được tháng từ file.
 */
export function ImportExcelDialog({ defaultMonth, onClose, onImported }: { defaultMonth: string; onClose: () => void; onImported: () => void }) {
  const withDefaultMonth = (input: ImportInput): ImportInput => ({ ...input, params: { defaultMonth, ...input.params } });

  const commit = useMutation({
    mutationFn: async (input: ImportInput): Promise<CommitResult> => {
      const result = await commitImportWorkShiftAssignments(withDefaultMonth(input));
      onImported();
      return { ...result, duplicateCount: result.keptCount, newCatalogItemCount: 0 };
    },
  });

  async function previewFile(input: ImportInput): Promise<ImportPreviewLike<ImportWorkShiftAssignmentValidRow, ImportWorkShiftAssignmentRowError>> {
    const res = await previewImportWorkShiftAssignments(withDefaultMonth(input));
    return {
      validRows: res.validRows,
      duplicateRows: [],
      errorRows: res.errorRows,
      newCatalogItems: [],
      exampleRowCount: res.exampleRowCount,
      mapping: res.mapping,
      suspectGroups: res.suspectGroups,
    };
  }

  function describeResult(result: CommitResult): ImportResultView {
    return {
      title: `Đã nhập ${result.createdCount.toLocaleString('vi-VN')} ô lịch làm việc`,
      rows: [
        ['Ô đã ghi mới', result.createdCount],
        ['Ca cũ bị thay bằng ca trong file', result.replacedCount],
        ['Ô giữ lịch đang có, không ghi', result.keptCount],
        ['Ô lỗi, không nhập', result.errorCount, true],
      ],
    };
  }

  return (
    <ExcelImportDialog<ImportWorkShiftAssignmentValidRow, ImportWorkShiftAssignmentRowError, CommitResult>
      onClose={onClose}
      title="Nhập lịch làm việc từ Excel"
      itemNoun="ô"
      templateHint={
        <>
          Chưa có file? Tải <strong>file mẫu</strong> theo tháng. Hệ thống nhận cột theo <strong>tên tiêu đề</strong> (Mã nhân viên hoặc Họ tên, và các cột ngày 1, 2, 3...), cột khác như "Tổng công" tự bỏ qua.
        </>
      }
      fileHint="1 sheet = 1 tháng — tối đa 1.000 nhân viên, 5 MB"
      exampleHint="mã hoặc tên nhân viên bắt đầu bằng VD-"
      emptyFileHint='Kiểm tra đã điền ca vào các ô ngày ở sheet lịch (xoá dòng ví dụ rồi nhập nhân viên thật) và lưu file trước khi chọn lại.'
      downloadTemplate={() => downloadWorkShiftAssignmentTemplate(defaultMonth)}
      inspectFile={(input) => inspectImportWorkShiftAssignments(withDefaultMonth(input))}
      previewFile={previewFile}
      commit={commit}
      rowColumns={ROW_COLUMNS}
      categoryLabels={{}}
      rejectsFileName="danh-sach-o-loi-lich-lam-viec.csv"
      tabOrder={['suspect', 'errors', 'valid']}
      tabLabels={{ suspect: 'Trùng lịch đã có' }}
      tileLabels={['Ô hợp lệ', 'Trùng lịch đã có', 'Ô lỗi, không nhập']}
      suspectHint="Mặc định: giữ lịch đang có, không ghi đè"
      errorNote="Ô lỗi không được nhập. Tải danh sách này, sửa ngay trong Excel rồi nhập lại."
      describeResult={describeResult}
      paramsSection={({ params, setParam, busy }) => (
        <section>
          <h3 className="mb-1.5 mt-4 text-[13px] font-semibold text-slate-900">
            Tháng lịch <span className="font-normal text-slate-500">— đọc từ file, bạn có thể đổi</span>
          </h3>
          <div className="max-w-[240px]">
            <Combobox id="schedule-import-month" dense value={params.month ?? defaultMonth} options={monthOptionsAround(params.month ?? defaultMonth)} disabled={busy} onChange={(value) => value && setParam('month', value)} />
          </div>
        </section>
      )}
    />
  );
}
