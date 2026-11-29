import type { ComboboxOption } from '../../shared/ui/Combobox';

/** Phần thuần của hộp "Nhập lịch làm việc từ Excel" (docs/DECISIONS.md #306 GĐ6). Có test, không phụ thuộc React. */

/** Cộng `delta` tháng vào `YYYY-MM` (có thể âm), qua ranh giới năm. */
export function addMonths(month: string, delta: number): string {
  const [year, m] = month.split('-').map(Number);
  const index = (year ?? 1970) * 12 + ((m ?? 1) - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(month: string): string {
  return `Tháng ${month.slice(5)}/${month.slice(0, 4)}`;
}

/** Các tháng để chọn: từ `before` tháng trước đến `after` tháng sau tháng đang chọn (luôn có tháng đang chọn). */
export function monthOptionsAround(month: string, before = 12, after = 12): ComboboxOption[] {
  return Array.from({ length: before + after + 1 }, (_, i) => addMonths(month, i - before)).map((value) => ({ value, label: formatMonthLabel(value) }));
}
