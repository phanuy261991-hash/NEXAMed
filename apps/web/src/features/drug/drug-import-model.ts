import type { DrugImportCommitResponse, DrugImportPreviewResponse } from '@nexamed/shared';
import type { ImportPreviewLike, ImportResultView } from '../../shared/ui/ExcelImportDialog';

/**
 * Phần thuần của hộp "Nhập Thuốc & Vật tư từ Excel" (docs/DECISIONS.md #210, #336): thuốc ĐÃ CÓ mà file mang hàm lượng/bước liều/quy tắc liều
 * vẫn nằm ở tab "Đã có sẵn" nhưng được đánh dấu "sẽ cập nhật" — chuyển kết quả máy chủ sang dạng hộp thoại nhập dùng chung. Có test, không phụ thuộc React.
 */

export type DrugImportRow = DrugImportPreviewResponse['validRows'][number] & {
  /** Có mặt khi thuốc đã có sẽ được cập nhật phần kiểm soát liều; `ruleCount` 0 = chỉ đổi hàm lượng/bước liều. */
  doseUpdate?: { ruleCount: number };
};
export type DrugImportErrorRow = DrugImportPreviewResponse['errorRows'][number];

const count = (n: number): string => n.toLocaleString('vi-VN');

/** Chữ ở chân hộp thoại bước xem trước khi có thuốc được cập nhật (hộp chung chỉ có câu mặc định cho nhập mới). */
export function describeDoseUpdateNote(preview: Pick<DrugImportPreviewResponse, 'validRows' | 'duplicateRows' | 'doseUpdateRows' | 'errorRows'>): string {
  const created = preview.validRows.length;
  const updated = preview.doseUpdateRows.length;
  const skipped = preview.duplicateRows.length - updated;
  const errors = preview.errorRows.length;
  return [
    created > 0 ? `Sẽ nhập ${count(created)} mặt hàng` : 'Không có mặt hàng mới để nhập',
    `cập nhật quy tắc liều của ${count(updated)} thuốc có sẵn`,
    errors > 0 ? `bỏ ${count(errors)} dòng lỗi` : '',
    skipped > 0 ? `bỏ ${count(skipped)} đã có sẵn` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/** Kết quả xem trước → dạng hộp thoại chung: gắn dấu cập nhật vào dòng "Đã có sẵn"; có cập nhật thì cho bấm nhập kể cả khi không có mặt hàng mới. */
export function toDrugImportPreview(data: DrugImportPreviewResponse): ImportPreviewLike<DrugImportRow, DrugImportErrorRow> {
  if (data.doseUpdateRows.length === 0) return data;
  const updates = new Map(data.doseUpdateRows.map((u) => [u.code, u.doseRuleCount]));
  return {
    ...data,
    duplicateRows: data.duplicateRows.map((r) => (updates.has(r.code) ? { ...r, doseUpdate: { ruleCount: updates.get(r.code)! } } : r)),
    meta: { confirmable: data.validRows.length > 0 || data.doseUpdateRows.length > 0, note: describeDoseUpdateNote(data) },
  };
}

/** File có thuốc đã có sẵn được cập nhật phần kiểm soát liều không (quyết định hiện cột "Cập nhật" và nhãn ô số). */
export function hasDoseUpdates(preview: Pick<ImportPreviewLike<DrugImportRow, DrugImportErrorRow>, 'duplicateRows'>): boolean {
  return preview.duplicateRows.some((r) => r.doseUpdate !== undefined);
}

/** Chữ ở cột "Cập nhật" của tab "Đã có sẵn". */
export function describeDoseUpdateCell(row: DrugImportRow): string {
  if (!row.doseUpdate) return 'Bỏ qua';
  return row.doseUpdate.ruleCount > 0 ? `Thay bằng ${count(row.doseUpdate.ruleCount)} quy tắc` : 'Đổi hàm lượng/bước liều';
}

/** Bước Kết quả: thêm dòng "Cập nhật quy tắc liều" khi có thuốc được cập nhật; "Bỏ qua" chỉ đếm thuốc thật sự bị bỏ qua. */
export function describeDrugImportResult(result: DrugImportCommitResponse): ImportResultView {
  const updated = result.doseUpdatedCount;
  return {
    title: result.createdCount === 0 && updated > 0 ? `Đã cập nhật quy tắc liều của ${count(updated)} thuốc` : `Đã nhập ${count(result.createdCount)} mặt hàng`,
    rows: [
      ['Nhập thành công', result.createdCount],
      ...(updated > 0 ? ([['Cập nhật quy tắc liều, thuốc có sẵn', updated]] as [string, number][]) : []),
      ['Bỏ qua, đã có sẵn', Math.max(0, result.duplicateCount - updated)],
      ['Dòng lỗi, không nhập', result.errorCount, true],
      ['Mục danh mục tạo mới', result.newCatalogItemCount],
    ],
  };
}
