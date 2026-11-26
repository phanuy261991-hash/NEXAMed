import { uploadFile } from './client';

/** Gửi file Excel (kèm sheet được chọn, nếu có) tới một đường dẫn `import/inspect|preview|commit` — dùng chung cho mọi chức năng nhập Excel. */
export function uploadImportFile<T>(path: string, file: File, sheet?: string | null): Promise<T> {
  const formData = new FormData();
  if (sheet) formData.append('sheet', sheet);
  formData.append('file', file);
  return uploadFile<T>(path, formData);
}

/** Dữ liệu một lần gọi nhập: file + sheet đang chọn (`null` = để máy chủ chọn sheet mặc định). */
export interface ImportInput {
  file: File;
  sheet: string | null;
}
