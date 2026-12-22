import { BadRequestException } from '@nestjs/common';

/** Khoá phân trang `(mốc thời gian, id)` của các sổ/danh sách báo cáo mới nhất trước. `at` là chữ UTC tới micro giây (giữ đúng độ chính xác của Postgres). */
export interface ReportCursor {
  at: string;
  id: string;
}

export function encodeReportCursor(cursor: ReportCursor): string {
  return Buffer.from(JSON.stringify({ a: cursor.at, i: cursor.id }), 'utf8').toString('base64url');
}

export function decodeReportCursor(raw: string): ReportCursor {
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as { a?: unknown; i?: unknown };
    if (typeof parsed.a === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{1,6}$/.test(parsed.a) && typeof parsed.i === 'string' && /^[0-9a-f-]{36}$/i.test(parsed.i)) return { at: parsed.a, id: parsed.i };
  } catch {
    // rơi xuống lỗi chung bên dưới
  }
  throw new BadRequestException('Con trỏ phân trang không hợp lệ.');
}
