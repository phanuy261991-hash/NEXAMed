import type { ImportDecisions, ImportMappings } from '@nexamed/shared';
import { uploadFile } from './client';

/** Gửi file Excel (kèm sheet được chọn, lựa chọn "Ghép tên" và cách xử lý nghi trùng, nếu có) tới một đường dẫn `import/inspect|preview|commit` — dùng chung cho mọi chức năng nhập Excel. */
export function uploadImportFile<T>(path: string, file: File, sheet?: string | null, mappings?: ImportMappings | null, decisions?: ImportDecisions | null, params?: ImportParams | null): Promise<T> {
  const formData = new FormData();
  for (const [key, value] of Object.entries(params ?? {})) if (value !== '') formData.append(key, value);
  if (sheet) formData.append('sheet', sheet);
  if (mappings && Object.keys(mappings).length > 0) formData.append('mappings', JSON.stringify(mappings));
  if (decisions && Object.keys(decisions).length > 0) formData.append('decisions', JSON.stringify(decisions));
  formData.append('file', file);
  return uploadFile<T>(path, formData);
}

/** Tham số riêng của từng chức năng nhập (ví dụ `month` của Lịch làm việc), gửi kèm dạng trường form. */
export type ImportParams = Record<string, string>;

/**
 * Dữ liệu một lần gọi nhập: file + sheet đang chọn (`null` = để máy chủ chọn sheet mặc định) + lựa chọn ở bước "Ghép tên" (khoá tên → lựa chọn)
 * + cách xử lý từng nhóm nghi trùng (khoá nhóm → mã phương án; vắng = phương án mặc định).
 */
export interface ImportInput {
  file: File;
  sheet: string | null;
  mappings?: ImportMappings;
  decisions?: ImportDecisions;
  params?: ImportParams;
}
