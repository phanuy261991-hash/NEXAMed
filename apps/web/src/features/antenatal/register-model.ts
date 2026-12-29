import type { AntenatalRegisterRow } from '@nexamed/shared';

/** Số dòng mỗi tờ A3 ngang, đủ chỗ cho địa chỉ và tiền sử dài. */
export const REGISTER_ROWS_PER_SHEET = 12;

/** Mỗi nhóm dòng in thành hai trang đi liền: phần đầu rồi phần tiếp, mở sổ ra là cùng một người. */
export function registerSheets(rows: readonly AntenatalRegisterRow[], firstPart: number, columnCount: number): { rows: AntenatalRegisterRow[]; from: number; to: number }[] {
  const chunks = Array.from({ length: Math.ceil(rows.length / REGISTER_ROWS_PER_SHEET) }, (_, i) => rows.slice(i * REGISTER_ROWS_PER_SHEET, (i + 1) * REGISTER_ROWS_PER_SHEET));
  return chunks.flatMap((chunk) => [
    { rows: chunk, from: 0, to: firstPart },
    { rows: chunk, from: firstPart, to: columnCount },
  ]);
}

/** Câu lỗi của khoảng ngày, `null` khi hợp lệ. */
export function registerRangeError(from: string, to: string): string | null {
  if (from === '' || to === '') return 'Nhập đủ Từ ngày và Đến ngày.';
  if (from > to) return 'Từ ngày phải trước Đến ngày.';
  return (Date.parse(to) - Date.parse(from)) / 86_400_000 >= 366 ? 'Chọn khoảng tối đa 1 năm.' : null;
}
