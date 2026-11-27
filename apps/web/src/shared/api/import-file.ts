import type { ImportMappings } from '@nexamed/shared';
import { uploadFile } from './client';

/** Gửi file Excel (kèm sheet được chọn và lựa chọn "Ghép tên", nếu có) tới một đường dẫn `import/inspect|preview|commit` — dùng chung cho mọi chức năng nhập Excel. */
export function uploadImportFile<T>(path: string, file: File, sheet?: string | null, mappings?: ImportMappings | null): Promise<T> {
  const formData = new FormData();
  if (sheet) formData.append('sheet', sheet);
  if (mappings && Object.keys(mappings).length > 0) formData.append('mappings', JSON.stringify(mappings));
  formData.append('file', file);
  return uploadFile<T>(path, formData);
}

/** Dữ liệu một lần gọi nhập: file + sheet đang chọn (`null` = để máy chủ chọn sheet mặc định) + lựa chọn ở bước "Ghép tên" (khoá tên → lựa chọn). */
export interface ImportInput {
  file: File;
  sheet: string | null;
  mappings?: ImportMappings;
}
