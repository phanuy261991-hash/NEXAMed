/**
 * Bảng LMS của WHO: dòng i ứng với khoá `start + i * step` (ngày tuổi, tháng tuổi hoặc cm), mỗi dòng
 * 3 số liên tiếp trong `lms` theo thứ tự L, M, S. Dữ liệu sinh bằng `scripts/who-growth/generate-who-lms.mjs`.
 */
export interface LmsTable {
  readonly start: number;
  readonly step: number;
  readonly lms: readonly number[];
}
