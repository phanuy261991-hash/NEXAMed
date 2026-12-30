import type { ClinicalSeasonGroupBy, ClinicalServiceKind } from '@nexamed/shared';

/**
 * Phần THUẦN của trang báo cáo "Chuyên môn" (docs/DECISIONS.md #287): nhãn, định dạng thời gian, danh sách tab. Không gọi API, không biết gì về giao diện — để test được và dùng chung cho màn hình
 * và bản in. Web không import giá trị từ `@nexamed/shared`/`core` nên các nhãn khai báo cục bộ.
 */

export const CLINICAL_KIND_LABEL: Record<ClinicalServiceKind, string> = {
  LAB: 'Xét nghiệm',
  IMAGING: 'Chẩn đoán hình ảnh',
  FUNCTIONAL: 'Thăm dò chức năng',
  PROCEDURE: 'Thủ thuật',
  OTHER: 'Chỉ định ngoài (tên tự do)',
};

/** Nhóm lạ (máy chủ thêm nhóm mới mà web chưa biết) hiện nguyên mã, không bịa nhãn. */
export function kindLabel(kind: string): string {
  return (CLINICAL_KIND_LABEL as Record<string, string>)[kind] ?? kind;
}

/** "45 phút" / "2 giờ 05 phút" / "—" (chưa đo được). */
export function formatDuration(minutes: number | null): string {
  if (minutes === null) return '—';
  if (minutes < 60) return `${minutes} phút`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} giờ` : `${h} giờ ${String(m).padStart(2, '0')} phút`;
}

/** "3 ngày 4 giờ" cho thời gian chờ dài (≥ 24 giờ); ngắn hơn dùng `formatDuration`. */
export function formatWait(minutes: number): string {
  if (minutes < 24 * 60) return formatDuration(minutes);
  const d = Math.floor(minutes / (24 * 60));
  const h = Math.floor((minutes % (24 * 60)) / 60);
  return h === 0 ? `${d} ngày` : `${d} ngày ${h} giờ`;
}

/** Gom theo khối ICD-10 hay từng mã (Mùa bệnh, #352). */
export const SEASON_GROUP_BY_ITEMS: ReadonlyArray<{ id: ClinicalSeasonGroupBy; label: string }> = [
  { id: 'BLOCK', label: 'Nhóm bệnh' },
  { id: 'CODE', label: 'Từng mã bệnh' },
];

/** Chỉ xét "tăng nhiều nhất" với nhóm có từ ngần này lượt ở cùng kỳ (máy chủ tính, web chỉ ghi chú). */
export const SEASON_MIN_PREVIOUS = 10;

/** Bậc đậm 0–4 của một ô so với các tháng khác CÙNG hàng; các tháng bằng nhau (hoặc chỉ một tháng) thì không tô. */
export function heatLevel(value: number, row: readonly number[]): number {
  const min = Math.min(...row);
  const max = Math.max(...row);
  return max > min ? Math.min(4, Math.floor(((value - min) / (max - min)) * 5)) : 0;
}

/** "+9,1%" / "−7,1%" / "0%"; `null` → "—". */
export function formatChange(percent: number | null): string {
  if (percent === null) return '—';
  const text = `${Math.abs(percent).toLocaleString('vi-VN', { maximumFractionDigits: 1 })}%`;
  return percent > 0 ? `+${text}` : percent < 0 ? `−${text}` : text;
}

/** Nhãn cột tháng: "T5"; kỳ vắt qua hai năm thì "T5/26" để không lẫn hai tháng cùng tên. */
export function monthColumnLabels(months: readonly string[]): string[] {
  const oneYear = new Set(months.map((m) => m.slice(0, 4))).size <= 1;
  return months.map((m) => `T${Number(m.slice(5))}${oneYear ? '' : `/${m.slice(2, 4)}`}`);
}

/** Tên hai đường của biểu đồ: theo năm nếu kỳ nằm gọn trong một năm. */
export function seasonSeriesNames(months: readonly string[]): { current: string; previous: string; currentShort: string; previousShort: string } {
  const years = [...new Set(months.map((m) => Number(m.slice(0, 4))))];
  return years.length === 1
    ? { current: `Năm ${years[0]}`, previous: `Năm ${years[0]! - 1}`, currentShort: String(years[0]), previousShort: String(years[0]! - 1) }
    : { current: 'Kỳ này', previous: 'Cùng kỳ năm trước', currentShort: 'Kỳ này', previousShort: 'Năm trước' };
}

/**
 * Bốn tab của trang. `link` = tab dẫn sang báo cáo đã có (không làm trùng): bấm là chuyển sang trang đó, chỉ hiện khi người xem có quyền của trang đích (cùng quyền route).
 */
export const CLINICAL_TABS = [
  { id: 'diagnoses', label: 'Cơ cấu chẩn đoán ICD-10' },
  { id: 'season', label: 'Mùa bệnh' },
  { id: 'services', label: 'Dịch vụ đã dùng', to: '/reports/revenue?tab=by-service', permission: ['revenue_report', 'read'] as const },
  { id: 'paraclinical', label: 'Cận lâm sàng' },
] as const;

export type ClinicalTabId = (typeof CLINICAL_TABS)[number]['id'];

export const CLINICAL_DEFAULT_TAB: ClinicalTabId = 'diagnoses';

/** Chỉ tab có nội dung riêng mới đọc được từ `?tab=`; tab dẫn sang trang khác hay mã lạ rơi về tab đầu. */
export function parseClinicalTab(raw: string | null): Exclude<ClinicalTabId, 'services'> {
  return raw === 'paraclinical' || raw === 'season' ? raw : 'diagnoses';
}
