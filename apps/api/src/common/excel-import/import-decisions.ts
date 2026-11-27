import { BadRequestException } from '@nestjs/common';
import { importDecisionsSchema } from '@nexamed/shared';

/** Số lựa chọn tối đa gửi kèm một lần nhập — mỗi nhóm nghi trùng một lựa chọn (file 2.000 dòng không thể có quá chừng này nhóm). */
const MAX_DECISIONS = 2_000;

/** Đọc trường `decisions` (JSON trong form multipart) của `import/preview|commit` thành bảng khoá nhóm → mã phương án. Vắng/rỗng = chưa chọn gì (dùng phương án mặc định). Sai dạng → 400 tiếng Việt. */
export function parseImportDecisions(raw: unknown): ReadonlyMap<string, string> {
  if (raw === undefined || raw === null || raw === '') return new Map();
  let json: unknown = raw;
  if (typeof raw === 'string') {
    try {
      json = JSON.parse(raw);
    } catch {
      throw new BadRequestException('Lựa chọn xử lý nghi trùng không đọc được — đóng hộp nhập rồi thử lại.');
    }
  }
  const parsed = importDecisionsSchema.safeParse(json);
  if (!parsed.success || Object.keys(parsed.data).length > MAX_DECISIONS) {
    throw new BadRequestException('Lựa chọn xử lý nghi trùng không hợp lệ — đóng hộp nhập rồi thử lại.');
  }
  return new Map(Object.entries(parsed.data));
}
