import { BadRequestException } from '@nestjs/common';
import { importMappingsSchema, type ImportMappingChoice } from '@nexamed/shared';

/** Số lựa chọn tối đa gửi kèm một lần nhập — chặn yêu cầu phình to (mỗi tên chưa khớp một lựa chọn). */
const MAX_MAPPINGS = 5_000;

/** Đọc trường `mappings` (JSON trong form multipart) của `import/preview|commit` thành bảng khoá → lựa chọn. Vắng/rỗng = chưa chọn gì. Sai dạng → 400 tiếng Việt. */
export function parseImportMappings(raw: unknown): ReadonlyMap<string, ImportMappingChoice> {
  if (raw === undefined || raw === null || raw === '') return new Map();
  let json: unknown = raw;
  if (typeof raw === 'string') {
    try {
      json = JSON.parse(raw);
    } catch {
      throw new BadRequestException('Lựa chọn ghép tên không đọc được — đóng hộp nhập rồi thử lại.');
    }
  }
  const parsed = importMappingsSchema.safeParse(json);
  if (!parsed.success || Object.keys(parsed.data).length > MAX_MAPPINGS) {
    throw new BadRequestException('Lựa chọn ghép tên không hợp lệ — đóng hộp nhập rồi thử lại.');
  }
  return new Map(Object.entries(parsed.data));
}
