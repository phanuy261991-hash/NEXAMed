/**
 * Quy đổi mã danh mục của hệ thống sang mã CHÍNH THỨC 2 chữ số để ghi vào ô mã của biểu mẫu Bộ Y tế (docs/DECISIONS.md #348). Danh mục Tỉnh/Dân tộc của hệ thống đánh số theo
 * nguồn khác (TP. Hồ Chí Minh = 29, Mường = 4) nên KHÔNG được in thẳng mã đó lên mẫu. Mã không có trong bảng (mục phòng khám tự thêm) → `null`, để ô trống ghi tay.
 */

/** Mã tỉnh theo Quyết định 19/2025/QĐ-TTg (Phụ lục I), xếp theo mã 1–34 của `PROVINCE_ITEMS`. */
const PROVINCE_OFFICIAL_CODES = (
  '01 24 22 31 33 37 04 08 15 19 20 25 11 12 14 38 40 42 44 46 48 51 56 52 66 68 80 75 79 86 82 91 92 96'
).split(' ');

/** Mã dân tộc theo Danh mục các dân tộc Việt Nam (Quyết định 121-TCTK/PPCĐ, bảng của Cục Thống kê), xếp theo mã 1–54 của `ETHNICITY_ITEMS`. */
const ETHNICITY_OFFICIAL_CODES = (
  '01 02 03 06 05 04 07 08 09 10 12 13 15 17 16 14 18 19 21 20 22 23 24 25 26 27 28 ' +
  '31 32 29 34 35 36 37 38 40 39 46 43 44 45 47 49 41 48 11 50 51 52 53 54 42 33 30'
).split(' ');

function lookup(table: readonly string[], code: string | null | undefined): string | null {
  return code && /^\d{1,2}$/.test(code) ? (table[Number(code) - 1] ?? null) : null;
}

export const officialProvinceCode = (code: string | null | undefined): string | null => lookup(PROVINCE_OFFICIAL_CODES, code);
export const officialEthnicityCode = (code: string | null | undefined): string | null => lookup(ETHNICITY_OFFICIAL_CODES, code);
