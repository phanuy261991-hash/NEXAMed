import { BadRequestException } from '@nestjs/common';
import ExcelJS from 'exceljs';
import { IMPORT_NO_LABEL, IMPORT_YES_LABEL, normalizeImportName } from '@nexamed/core';
import type { ImportColumnInfo, ImportInspectResponse, ImportSheetInfo } from '@nexamed/shared';

/**
 * Phần ĐỌC file Excel dùng chung của các chức năng "Nhập Excel" (Thuốc & Vật tư #210, Dịch vụ kỹ thuật #276, ...): mở file, kiểm tiêu đề cột đúng mẫu,
 * đọc từng dòng thành ô thô. KHÔNG biết gì về nghiệp vụ — mỗi chức năng tự khai báo cột (`ImportColumnBase`) và tự diễn giải ô.
 */
export type Cell = string | number | null;

export interface SheetRow {
  rowNumber: number;
  cells: Record<string, Cell>;
}

export interface ImportColumnBase {
  key: string;
  /** Nhãn thuần của cột — KHÔNG được chứa `*` hay `(`: bộ đọc cắt từ ký tự đó trở đi ở ô tiêu đề để lấy lại nhãn. */
  label: string;
  width: number;
  /** Hướng dẫn điền — hiện ở sheet "Hướng dẫn". */
  guide: string;
  /** Cột lưu dạng CHỮ (mã/số đăng ký/mã vạch) — định dạng ô `@` để Excel không nuốt số 0 đầu. */
  text?: boolean;
  /** `'required'` = cột bắt buộc phải có trong file; giá trị khác (hoặc vắng) = tuỳ chọn. */
  requirement?: string;
  /** Tên gọi khác của cột trong file người dùng (ví dụ "Phái" cho "Giới tính") — nhận diện như nhãn chính, không dùng ở file mẫu. */
  aliases?: readonly string[];
  /** Cột ngày: ô định dạng ngày của Excel được đọc thành `yyyy-mm-dd` (không phụ thuộc kiểu hiển thị của ô). */
  date?: boolean;
}

/** Dung lượng tối đa của file nhập Excel (đồng bộ ở mọi controller nhập). */
export const MAX_IMPORT_FILE_SIZE_BYTES = 5 * 1024 * 1024;

/** Hạn của giao dịch đọc + đối chiếu một file nhập (xem trước), của giao dịch ghi, và của giao dịch đọc cả danh mục để xuất Excel/dựng file mẫu: mặc định 5 giây không đủ cho file 2.000 dòng trên máy chủ yếu (NAS) — lỗi thật "Transaction already closed" khi kiểm tải 27/11/2026. */
export const IMPORT_TRANSACTION_TIMEOUT_MS = 120_000;

/** Dòng tiêu đề được tìm trong chừng này dòng đầu (file thật hay có dòng tiêu đề lớn/ghi chú phía trên). */
const HEADER_SCAN_ROWS = 10;

/** Một dòng dữ liệu để ghi ra file (ví dụ/xuất): khoá cột → giá trị; cột phụ ngoài mẫu dùng khoá `__<tiêu đề>`. */
export type ImportRecord = Record<string, string | number>;

export function cellText(cell: Cell | undefined): string {
  return cell === null || cell === undefined ? '' : String(cell).trim();
}

export function collapseSpaces(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

/** Lấy lại nhãn thuần từ ô tiêu đề (bỏ dấu hiệu bắt buộc/ghi chú sau `*` hoặc `(`). */
export function headerLabelOf(headerText: string): string {
  return headerText.replace(/\s*[*(].*$/, '').trim();
}

export function readCell(cell: ExcelJS.Cell, asDate = false): Cell {
  const v = cell.value;
  if (v === null || v === undefined) return null;
  // Ô ngày thật: ExcelJS trả mốc UTC của ngày đó — lấy phần ngày theo UTC để không lệch múi giờ.
  if (asDate && v instanceof Date) return Number.isNaN(v.getTime()) ? null : v.toISOString().slice(0, 10);
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const t = v.trim();
    return t === '' ? null : t;
  }
  if (typeof v === 'boolean') return v ? IMPORT_YES_LABEL : IMPORT_NO_LABEL;
  const t = String(cell.text ?? '').trim();
  return t === '' ? null : t;
}

export async function loadWorkbook(fileBuffer: Buffer): Promise<ExcelJS.Workbook> {
  // .xlsx là tệp nén ZIP (bắt đầu bằng "PK"): từ chối sớm tệp khác bằng câu dễ hiểu.
  if (fileBuffer.length < 4 || fileBuffer[0] !== 0x50 || fileBuffer[1] !== 0x4b) {
    throw new BadRequestException('Không đọc được file — file không phải Excel .xlsx. Hãy lưu file ở định dạng .xlsx theo đúng file mẫu.');
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(fileBuffer as unknown as ExcelJS.Buffer);
  } catch {
    throw new BadRequestException('Không đọc được file. Hãy dùng file .xlsx theo đúng file mẫu.');
  }
  return workbook;
}

export interface HeaderMatch {
  row: number;
  /** Khoá cột → số cột trong file. */
  index: Map<string, number>;
  /** Mọi ô của dòng tiêu đề (tên gốc, bỏ dấu hiệu bắt buộc) — để biết cột nào không nhận diện được. */
  heads: { col: number; text: string }[];
}

/** Tìm dòng tiêu đề: cột khớp nhãn (bỏ dấu, không phân biệt hoa/thường) — khớp đúng trước, rồi khớp phần đầu ("Họ và tên KH" → "Họ và tên"). Thứ tự cột trong file tuỳ ý. */
export function findHeader(sheet: ExcelJS.Worksheet, columns: readonly ImportColumnBase[]): HeaderMatch | null {
  const labels = columns.flatMap((c) => [c.label, ...(c.aliases ?? [])].map((label) => ({ key: c.key, label: normalizeImportName(label) })));
  const minMatches = Math.min(2, columns.length);
  for (let row = 1; row <= Math.min(sheet.rowCount, HEADER_SCAN_ROWS); row++) {
    const heads: { col: number; text: string; norm: string }[] = [];
    sheet.getRow(row).eachCell({ includeEmpty: false }, (cell, col) => {
      const text = headerLabelOf(String(cell.text ?? ''));
      heads.push({ col, text, norm: normalizeImportName(text) });
    });
    const index = new Map<string, number>();
    const used = new Set<number>();
    const claim = (match: (head: string, label: string) => boolean) => {
      for (const { key, label } of labels) {
        if (index.has(key)) continue;
        const found = heads.find((h) => !used.has(h.col) && match(h.norm, label));
        if (found) {
          index.set(key, found.col);
          used.add(found.col);
        }
      }
    };
    claim((head, label) => head === label);
    claim((head, label) => label.length >= 3 && head.startsWith(`${label} `));
    if (index.size >= minMatches) return { row, index, heads: heads.map(({ col, text }) => ({ col, text })) };
  }
  return null;
}

const requiredLabels = (columns: readonly ImportColumnBase[]): string[] => columns.filter((c) => c.requirement === 'required').map((c) => c.label);
const missingLabels = (columns: readonly ImportColumnBase[], header: HeaderMatch): string[] =>
  columns.filter((c) => c.requirement === 'required' && !header.index.has(c.key)).map((c) => c.label);

/** Các dòng dữ liệu sau dòng tiêu đề (bỏ dòng trống); `rowNumber` là số dòng thật trong Excel. */
function collectRows(sheet: ExcelJS.Worksheet, columns: readonly ImportColumnBase[], header: HeaderMatch): SheetRow[] {
  const rows: SheetRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber <= header.row) return;
    const cells: Record<string, Cell> = {};
    let any = false;
    for (const c of columns) {
      const col = header.index.get(c.key);
      const v = col === undefined ? null : readCell(row.getCell(col), c.date);
      cells[c.key] = v;
      if (v !== null) any = true;
    }
    if (any) rows.push({ rowNumber, cells });
  });
  return rows;
}

/**
 * Đọc các dòng dữ liệu (bỏ dòng tiêu đề và dòng trống). Dòng tiêu đề tự dò, cột nhận theo tên chứ không theo vị trí; thiếu cột bắt buộc hoặc không thấy tiêu đề → 400 "không đúng mẫu"
 * nêu rõ cột thiếu; quá `maxRows` dòng → 400. `sheet` thiếu → không có dòng nào. `rowNumber` là số dòng thật trong Excel.
 */
export function readSheetRows(sheet: ExcelJS.Worksheet | undefined, name: string, columns: readonly ImportColumnBase[], maxRows: number): SheetRow[] {
  if (!sheet) return [];
  const header = findHeader(sheet, columns);
  if (!header) {
    throw new BadRequestException(`Sheet "${name}": không thấy dòng tiêu đề có các cột ${requiredLabels(columns).join(', ')} — file không đúng mẫu, hãy tải lại file mẫu.`);
  }
  const missing = missingLabels(columns, header);
  if (missing.length > 0) {
    throw new BadRequestException(`Sheet "${name}" thiếu cột bắt buộc: ${missing.join(', ')} — file không đúng mẫu, hãy tải lại file mẫu.`);
  }
  const rows = collectRows(sheet, columns, header);
  if (rows.length > maxRows) {
    throw new BadRequestException(`Sheet "${name}" có ${rows.length.toLocaleString('vi-VN')} dòng — tối đa ${maxRows.toLocaleString('vi-VN')} dòng mỗi lần nhập.`);
  }
  return rows;
}

/** Kết quả nhận diện một sheet cho bước 1 của hộp thoại nhập: số dòng dữ liệu, từng cột trong file được nhận diện thành gì, cột bắt buộc còn thiếu. Không ném lỗi. */
export function inspectSheet(sheet: ExcelJS.Worksheet, columns: readonly ImportColumnBase[]): { rowCount: number; usable: boolean; columns: ImportColumnInfo[]; missing: string[]; required: string[] } {
  const required = requiredLabels(columns);
  const header = findHeader(sheet, columns);
  if (!header) return { rowCount: 0, usable: false, columns: [], missing: required, required };
  const byCol = new Map<number, ImportColumnBase>(columns.flatMap((c) => (header.index.has(c.key) ? [[header.index.get(c.key)!, c] as const] : [])));
  const missing = missingLabels(columns, header);
  return {
    rowCount: collectRows(sheet, columns, header).length,
    usable: missing.length === 0,
    columns: header.heads.map(({ col, text }) => {
      const target = byCol.get(col);
      return { header: text, target: target?.label ?? null, required: target?.requirement === 'required' };
    }),
    missing,
    required,
  };
}

export interface InspectFileOptions {
  /** Sheet chính (cột nhận diện lấy từ đây) và các sheet đi kèm (chỉ liệt kê, khi `selectable=false`). */
  main: { name: string; columns: readonly ImportColumnBase[] };
  companions?: { name: string; columns: readonly ImportColumnBase[] }[];
  /** `true`: file nhiều sheet độc lập, người dùng chọn một sheet (cùng cột như `main`). */
  selectable: boolean;
  /** Sheet của file mẫu (Hướng dẫn, Danh mục hiện có...) — không liệt kê. */
  ignoredSheets?: readonly string[];
  /** Sheet người dùng đã chọn (chỉ khi `selectable`). */
  selected?: string;
}

/** Bước 1 của hộp thoại nhập: liệt kê sheet + nhận diện cột của sheet đang xem. Chỉ đọc file, không chạm CSDL, không ném lỗi nghiệp vụ. */
export async function inspectImportFile(fileBuffer: Buffer, opts: InspectFileOptions): Promise<ImportInspectResponse> {
  const workbook = await loadWorkbook(fileBuffer);
  const columns = opts.main.columns;
  const noteOf = (r: ReturnType<typeof inspectSheet>): string | undefined =>
    r.usable ? undefined : r.columns.length === 0 ? `Không thấy dòng tiêu đề có ${r.required.join(' và ')}, sheet này không nhập được.` : `Thiếu cột bắt buộc: ${r.missing.join(', ')}.`;
  const info = (name: string, r: ReturnType<typeof inspectSheet>): ImportSheetInfo => ({ name, rowCount: r.rowCount, usable: r.usable, ...(noteOf(r) ? { note: noteOf(r) } : {}) });

  const inspected = new Map<string, ReturnType<typeof inspectSheet>>();
  let sheets: ImportSheetInfo[];
  if (opts.selectable) {
    const listed = workbook.worksheets.filter((w) => !(opts.ignoredSheets ?? []).includes(w.name));
    listed.forEach((w) => inspected.set(w.name, inspectSheet(w, columns)));
    sheets = listed.map((w) => info(w.name, inspected.get(w.name)!));
  } else {
    const present = [opts.main, ...(opts.companions ?? [])].flatMap((spec) => {
      const w = workbook.getWorksheet(spec.name) ?? (spec === opts.main ? workbook.worksheets[0] : undefined);
      return w ? [{ name: w.name, w, spec }] : [];
    });
    present.forEach(({ name, w, spec }) => inspected.set(name, inspectSheet(w, spec.columns)));
    sheets = present.map(({ name }) => info(name, inspected.get(name)!));
  }

  const usable = sheets.filter((sh) => sh.usable);
  const hasHeader = sheets.filter((sh) => inspected.get(sh.name)!.columns.length > 0);
  const pick = (list: ImportSheetInfo[]) => list.find((sh) => sh.name === opts.selected) ?? list.find((sh) => sh.name === opts.main.name) ?? list[0];
  const sheet = (opts.selectable ? (pick(usable) ?? pick(hasHeader) ?? sheets.find((sh) => sh.name === opts.selected)) : (sheets.find((sh) => sh.name === opts.main.name) ?? sheets[0]))?.name ?? null;
  const view = sheet ? inspected.get(sheet) : undefined;
  return {
    selectable: opts.selectable,
    sheets,
    sheet,
    columns: view?.columns ?? [],
    missing: view?.missing ?? requiredLabels(columns),
    required: requiredLabels(columns),
  };
}
