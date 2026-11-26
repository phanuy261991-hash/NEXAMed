import type { LabPartnerPriceImportChange, LabPartnerPriceImportCommitResponse, LabPartnerPriceImportPreviewResponse } from '@nexamed/shared';
import type { ImportCommitLike, ImportPreviewLike, ImportResultView } from '../../shared/ui/ExcelImportDialog';

/** Phần thuần của hộp "Nhập giá trả từ Excel" (docs/DECISIONS.md #291 GĐ4, #306): chuyển kết quả xem trước/ghi sang dạng hộp thoại nhập dùng chung. Có test, không phụ thuộc React. */

type PriceImportError = LabPartnerPriceImportPreviewResponse['errorRows'][number];

/** Lý do lỗi từ máy chủ có dạng `Cột "Tên cột": nội dung` — tách phần nội dung vì hộp thoại đã có cột "Cột" riêng. Không đúng dạng thì giữ nguyên. */
export function splitErrorReason(reason: string): { column: string; message: string } {
  const match = /^Cột "([^"]+)":\s*(.*)$/s.exec(reason);
  return match ? { column: match[1]!, message: match[2]! } : { column: '', message: reason };
}

/** Một dòng lỗi cho hộp thoại chung: cột lấy từ trường `column` của máy chủ (nếu thiếu thì tách từ lý do), lý do bỏ tiền tố cột. */
function toImportErrorRow(e: PriceImportError): PriceImportError {
  const split = splitErrorReason(e.reason);
  return { ...e, reason: split.message, column: e.column ?? (split.column || undefined) };
}

export interface PriceImportTotals {
  /** Số ô giá sẽ đổi hoặc thêm mới. */
  writeCount: number;
  errorCount: number;
  defaultChangeCount: number;
}

export function summarizePriceImport(preview: Pick<LabPartnerPriceImportPreviewResponse, 'changes' | 'errorRows' | 'defaultChangeCount'>): PriceImportTotals {
  return {
    writeCount: preview.changes.filter((c) => c.result !== 'SAME').length,
    errorCount: preview.errorRows.length,
    defaultChangeCount: preview.defaultChangeCount,
  };
}

/** Có gì để ghi không: file hết lỗi và có ô giá đổi/thêm hoặc đổi đối tác mặc định. */
export function canWritePriceImport(totals: PriceImportTotals): boolean {
  return totals.errorCount === 0 && (totals.writeCount > 0 || totals.defaultChangeCount > 0);
}

/** Chữ trên nút ghi: "Ghi 11 giá", hoặc "Ghi thay đổi" khi chỉ đổi đối tác mặc định. */
export function priceImportWriteLabel(totals: PriceImportTotals): string {
  return totals.writeCount > 0 ? `Ghi ${totals.writeCount} giá` : 'Ghi thay đổi';
}

/** Ghi chú chân hộp thoại: ô trống giữ nguyên, có lỗi thì không ghi gì (+ số dịch vụ đổi đối tác mặc định). */
export function priceImportNote(totals: PriceImportTotals): string {
  const base = 'Ô giá để trống giữ nguyên giá hiện có. Có lỗi thì không ghi gì.';
  return totals.defaultChangeCount > 0 ? `${base} Đổi đối tác mặc định của ${totals.defaultChangeCount} dịch vụ.` : base;
}

/** Hộp thoại chung cần các trường đếm của kết quả ghi; giá trả đối tác không tạo mới/không bỏ qua gì nên các số này là 0. */
export type PriceImportCommit = LabPartnerPriceImportCommitResponse & ImportCommitLike;

export function toImportCommit(result: LabPartnerPriceImportCommitResponse): PriceImportCommit {
  return { ...result, createdCount: result.updatedPriceCount, duplicateCount: 0, errorCount: 0, newCatalogItemCount: 0 };
}

export function describePriceImportResult(result: PriceImportCommit): ImportResultView {
  const rows: ImportResultView['rows'] = [
    ['Giá đã ghi', result.updatedPriceCount],
    ['Dịch vụ được cập nhật', result.updatedServiceCount],
  ];
  if (result.defaultChangeCount > 0) rows.push(['Dịch vụ đổi đối tác mặc định', result.defaultChangeCount]);
  return { title: `Đã ghi ${result.updatedPriceCount.toLocaleString('vi-VN')} giá`, rows };
}

/**
 * Xem trước của máy chủ → dạng hộp thoại chung: tab "Thay đổi" = ô đổi/thêm, "Không đổi" = ô trùng giá hiện có, "Lỗi" = lỗi từng dòng.
 * `confirmable` do chức năng quyết định (còn lỗi thì không ghi), `note` là ghi chú chân hộp thoại.
 */
export function toImportPreview(
  preview: LabPartnerPriceImportPreviewResponse,
): ImportPreviewLike<LabPartnerPriceImportChange, PriceImportError> {
  const totals = summarizePriceImport(preview);
  return {
    validRows: preview.changes.filter((c) => c.result !== 'SAME'),
    duplicateRows: preview.changes.filter((c) => c.result === 'SAME'),
    errorRows: preview.errorRows.map(toImportErrorRow),
    newCatalogItems: [],
    exampleRowCount: preview.exampleRowCount,
    meta: { confirmable: canWritePriceImport(totals), note: priceImportNote(totals) },
  };
}

/** Nhãn chênh lệch của một ô giá ở bảng xem trước: "Mới" (chưa có giá cho cặp này), "Tăng 3.000", "Giảm 3.000", "Giữ nguyên" (trùng giá hiện có). */
export function describePriceChange(change: Pick<LabPartnerPriceImportChange, 'currentAmount' | 'newAmount' | 'result'>): { label: string; tone: 'success' | 'warning' | 'neutral' } {
  if (change.result === 'SAME') return { label: 'Giữ nguyên', tone: 'neutral' };
  if (change.currentAmount === null) return { label: 'Mới', tone: 'warning' };
  const diff = change.newAmount - change.currentAmount;
  const amount = Math.abs(diff).toLocaleString('vi-VN');
  return diff < 0 ? { label: `Giảm ${amount}`, tone: 'success' } : { label: `Tăng ${amount}`, tone: 'warning' };
}
