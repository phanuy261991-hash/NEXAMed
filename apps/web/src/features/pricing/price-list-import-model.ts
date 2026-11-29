import type { PriceListImportRow, PriceListItemKind, PriceListLineMode } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';

/** Phần thuần của hộp "Nhập mặt hàng vào bảng giá" (docs/DECISIONS.md #306 GĐ5). Có test, không phụ thuộc React. */

/** Khoá mặt hàng khớp giữa dòng đang soạn và dòng trong file: thuốc và vật tư cùng một bảng nên dùng chung nhóm `DRUG`. */
export function priceLineKey(kind: PriceListItemKind, ref: string): string {
  return `${kind === 'MEDICAL_SUPPLY' ? 'DRUG' : kind}:${ref}`;
}

/** "Giảm 10%" / "Giá mới 1.200 đ"; chưa nhập giá trị → dấu gạch. */
export function describeLineValue(mode: PriceListLineMode, value: number | undefined): string {
  if (value === undefined) return '—';
  return mode === 'PERCENT_OFF' ? `Giảm ${value}%` : `Giá mới ${formatVnd(value)}`;
}

/** Dòng trong file kèm giá trị ĐANG CÓ ở danh sách đang soạn (có = file sẽ thay dòng đó). */
export type PriceImportRow = PriceListImportRow & { current: string | null };

/**
 * Tách các dòng hợp lệ của file thành dòng mới và dòng THAY dòng đã có trong danh sách đang soạn (file thắng). Máy chủ không biết danh sách đang soạn nên việc tách nằm ở web.
 * `existing`: khoá mặt hàng (`priceLineKey`) → giá trị hiện có đã định dạng.
 */
export function splitReplacedRows(rows: readonly PriceListImportRow[], existing: ReadonlyMap<string, string>): { fresh: PriceImportRow[]; replacing: PriceImportRow[] } {
  const fresh: PriceImportRow[] = [];
  const replacing: PriceImportRow[] = [];
  for (const row of rows) {
    const current = existing.get(priceLineKey(row.item.itemKind, row.item.ref)) ?? null;
    (current === null ? fresh : replacing).push({ ...row, current });
  }
  return { fresh, replacing };
}

/** Câu ở chân hộp xem trước: "Đưa N dòng vào danh sách đang soạn (file thắng M dòng đã có). Chưa lưu bảng giá." */
export function describeImportNote(total: number, replacing: number, skipped: number): string {
  const parts = [`Đưa ${total.toLocaleString('vi-VN')} dòng vào danh sách đang soạn${replacing > 0 ? ` (file thắng ${replacing.toLocaleString('vi-VN')} dòng đã có)` : ''}.`];
  if (skipped > 0) parts.push(`Bỏ ${skipped.toLocaleString('vi-VN')} dòng theo lựa chọn.`);
  parts.push('Chưa lưu bảng giá.');
  return parts.join(' ');
}
