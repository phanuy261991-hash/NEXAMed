import type { PatientImportCodeMapEntry, PatientImportCommitResponse } from '@nexamed/shared';
import type { ImportResultView } from '../../shared/ui/ExcelImportDialog';

/** Tiêu đề cột của bảng đối chiếu mã cũ → mã mới (CSV tải ở bước Kết quả). */
export const CODE_MAP_HEADER = ['Dòng trong file', 'Mã hồ sơ cũ', 'Mã bệnh nhân mới', 'Họ và tên'];

/** Ô bắt đầu bằng = + - @ bị Excel hiểu là công thức khi mở CSV — thêm dấu nháy đơn đầu ô (dữ liệu lấy từ file người dùng, không tin cậy). */
function neutralizeFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function codeMapCsvRows(entries: readonly PatientImportCodeMapEntry[]): string[][] {
  return entries.map((e) => [String(e.rowNumber), neutralizeFormula(e.legacyCode ?? ''), e.patientCode, neutralizeFormula(e.fullName)]);
}

/** Nội dung bước Kết quả của Nhập bệnh nhân: bảng tóm tắt, ghi chú khoảng mã vừa cấp và nút tải bảng đối chiếu. */
export function describePatientImportResult(result: PatientImportCommitResponse, onDownloadCodeMap: () => void): ImportResultView {
  const created = result.createdCount;
  const first = result.firstPatientCode;
  const last = result.lastPatientCode;
  const hasLegacy = result.codeMap.some((e) => e.legacyCode);
  let note: string | undefined;
  if (created > 0 && first && last) {
    note = `${first === last ? `Mã bệnh nhân mới: ${first}.` : `Mã bệnh nhân mới cấp từ ${first} đến ${last}.`}${hasLegacy ? ' Mã cũ trong file được lưu ở "Mã hồ sơ cũ" và tìm kiếm được.' : ''} Tải bảng đối chiếu để cập nhật sổ sách.`;
  }
  return {
    title: `Đã nhập ${created.toLocaleString('vi-VN')} hồ sơ bệnh nhân`,
    rows: [
      ['Nhập thành công', created],
      ['Bỏ qua, đã có hồ sơ', result.duplicateCount],
      ['Bỏ qua theo lựa chọn nghi trùng', result.skippedByChoiceCount],
      ['Dòng lỗi, không nhập', result.errorCount, true],
      ['Mục danh mục tạo mới', result.newCatalogItemCount],
    ],
    note,
    actions: created > 0 ? [{ label: 'Tải bảng đối chiếu mã cũ → mã mới', onClick: onDownloadCodeMap }] : undefined,
  };
}
