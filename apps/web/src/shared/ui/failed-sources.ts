import { isPermissionDeniedError } from '../api/client';

/** Một danh mục mà biểu mẫu cần để người dùng chọn; `label` viết thường, ghép vào câu. */
export interface FormDataSource {
  label: string;
  query: { isError: boolean; data: unknown; error: unknown; refetch: () => unknown };
  /** Ô bắt buộc: thiếu quyền xem danh mục này thì không lưu được biểu mẫu nên phải báo. Danh mục phụ thì bỏ qua. */
  required?: boolean;
}

/** Danh mục chưa có dữ liệu, tách theo nguyên nhân: tải lỗi (thử lại được) và thiếu quyền. Lần làm mới hỏng khi đã có dữ liệu cũ thì bỏ qua. */
export function failedSources(sources: readonly FormDataSource[]): { failed: FormDataSource[]; denied: FormDataSource[] } {
  const missing = sources.filter(({ query }) => query.isError && query.data === undefined);
  return {
    failed: missing.filter((s) => !isPermissionDeniedError(s.query.error)),
    denied: missing.filter((s) => s.required === true && isPermissionDeniedError(s.query.error)),
  };
}
