import { normalizeImportName } from '../drug-import/parse-cells';

/**
 * Đọc BẢNG LỊCH NGANG của "Nhập Excel Lịch làm việc" (docs/DECISIONS.md #306 GĐ6) — hàm THUẦN trên lưới chữ (không Excel/DB/framework): tìm dòng tiêu đề, nhận cột Mã nhân viên / Họ tên / từng ngày
 * theo TÊN (không theo vị trí), đoán tháng của lịch. Lưới là mảng dòng (chỉ số 0 = dòng 1 của Excel), mỗi dòng là mảng ô (chỉ số 0 = cột A) đã đổi sang chữ.
 */
export type ScheduleGrid = readonly (readonly string[])[];

export interface ScheduleHeader {
  /** Số dòng của Excel (bắt đầu từ 1) chứa tiêu đề. */
  row: number;
  /** Số cột (bắt đầu từ 1) của Mã nhân viên / Họ tên; `null` = file không có cột đó. */
  codeCol: number | null;
  nameCol: number | null;
  /** Cột nào là ngày nào trong tháng (mỗi ngày một cột, lấy cột đầu tiên nếu trùng). */
  dayCols: { col: number; day: number }[];
  /** Các ô tiêu đề còn lại (ví dụ "Tổng công") — không nhập vào đâu. */
  otherHeaders: { col: number; text: string }[];
}

/** Dòng tiêu đề được tìm trong chừng này dòng đầu. */
const HEADER_SCAN_ROWS = 10;
/** Một tháng có ít nhất 28 ngày; chỉ cần ngần này cột ngày để chắc đó là dòng tiêu đề của bảng lịch (file thử/lịch ngắn vẫn nhận). */
const MIN_DAY_COLUMNS = 7;

const CODE_LABELS = new Set(['ma nhan vien', 'ma nv', 'ma so nhan vien', 'ma so', 'manv', 'ma']);
const NAME_LABELS = new Set(['ho ten', 'ho va ten', 'ten', 'ten nhan vien', 'ho ten nhan vien', 'nhan vien', 'ho va ten nhan vien']);

function labelOf(cell: string): string {
  return normalizeImportName(cell.replace(/\(.*$/, '').trim());
}

/** "5", "05", "5 (T6)", "Ngày 5", "05/11", "05/11/2026" → ngày trong tháng (1–31); không phải ô ngày → null. */
export function parseDayHeader(cell: string): number | null {
  const text = labelOf(cell);
  const match = /^(?:ngay\s*)?(\d{1,2})(?:\s*[/.-]\s*\d{1,2}(?:\s*[/.-]\s*\d{2,4})?)?$/.exec(text);
  if (!match) return null;
  const day = Number(match[1]);
  return day >= 1 && day <= 31 ? day : null;
}

export function findScheduleHeader(grid: ScheduleGrid): ScheduleHeader | null {
  for (let r = 0; r < Math.min(grid.length, HEADER_SCAN_ROWS); r++) {
    const cells = grid[r] ?? [];
    const dayCols: { col: number; day: number }[] = [];
    const seenDays = new Set<number>();
    let codeCol: number | null = null;
    let nameCol: number | null = null;
    const otherHeaders: { col: number; text: string }[] = [];
    cells.forEach((text, i) => {
      const col = i + 1;
      if (text.trim() === '') return;
      const label = labelOf(text);
      if (codeCol === null && CODE_LABELS.has(label)) codeCol = col;
      else if (nameCol === null && NAME_LABELS.has(label)) nameCol = col;
      else {
        const day = parseDayHeader(text);
        if (day !== null && !seenDays.has(day)) {
          seenDays.add(day);
          dayCols.push({ col, day });
        } else otherHeaders.push({ col, text: text.trim() });
      }
    });
    if (dayCols.length >= MIN_DAY_COLUMNS && (codeCol !== null || nameCol !== null)) return { row: r + 1, codeCol, nameCol, dayCols, otherHeaders };
  }
  return null;
}

function isMonth(m: number): boolean {
  return Number.isInteger(m) && m >= 1 && m <= 12;
}

/**
 * Đoán tháng của lịch (`YYYY-MM`) từ chữ quanh nó: tên sheet và các dòng phía trên tiêu đề ("Tháng 11/2026", "T11-2026", "tháng 11 năm 2026", "11/2026"). Chỉ có tháng không có năm thì lấy năm của
 * `fallback`; không đoán được → `null` (người gọi dùng tháng đang xem). Đoán sai không nguy hiểm: người dùng thấy và đổi được ở bước 1.
 */
export function detectScheduleMonth(texts: readonly string[], fallback: string | null): string | null {
  const fallbackYear = fallback && /^\d{4}-\d{2}$/.test(fallback) ? Number(fallback.slice(0, 4)) : null;
  const pad = (m: number) => String(m).padStart(2, '0');
  for (const raw of texts) {
    const text = normalizeImportName(raw);
    const withYear = /(?:thang|\bt)\s*(\d{1,2})\s*(?:[/.-]|nam|\s)\s*(20\d{2})/.exec(text) ?? /(?<!\d)(\d{1,2})\s*[/.-]\s*(20\d{2})(?!\d)/.exec(text);
    if (withYear && isMonth(Number(withYear[1]))) return `${withYear[2]}-${pad(Number(withYear[1]))}`;
    const monthOnly = /thang\s*(\d{1,2})(?!\d)/.exec(text);
    if (monthOnly && isMonth(Number(monthOnly[1]))) {
      const year = /\b(20\d{2})\b/.exec(text)?.[1];
      const resolved = year ? Number(year) : fallbackYear;
      if (resolved !== null) return `${resolved}-${pad(Number(monthOnly[1]))}`;
    }
  }
  return null;
}

/** Số ngày của tháng `YYYY-MM`. */
export function daysInScheduleMonth(month: string): number {
  const [year, m] = month.split('-').map(Number);
  return new Date(Date.UTC(year ?? 1970, m ?? 1, 0)).getUTCDate();
}

/** Tách các mã/ký hiệu ca trong một ô: "S", "CA00001,CA00002", "S; C", "S + C", xuống dòng. */
export function splitShiftTokens(cell: string): string[] {
  return cell
    .split(/[,;\n+]/)
    .map((t) => t.trim())
    .filter((t) => t !== '');
}

/** Chữ cái cột Excel (1 → A, 27 → AA). */
export function columnLetter(col: number): string {
  let n = col;
  let letters = '';
  while (n > 0) {
    const rest = (n - 1) % 26;
    letters = String.fromCharCode(65 + rest) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}
