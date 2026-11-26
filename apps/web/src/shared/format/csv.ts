/** Nội dung CSV: ô có dấu phẩy, nháy kép hoặc xuống dòng được bọc nháy (nháy kép nhân đôi); dòng nối bằng CRLF. */
export function toCsv(header: string[], rows: string[][]): string {
  const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
}

/** Tải bảng dạng CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt). Dùng `Blob` + liên kết tải — chạy được ở LAN HTTP. */
export function downloadCsv(fileName: string, header: string[], rows: string[][]): void {
  const url = URL.createObjectURL(new Blob(['﻿', toCsv(header, rows)], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
