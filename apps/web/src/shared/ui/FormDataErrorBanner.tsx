import { ErrorBanner } from './ErrorBanner';
import { failedSources, type FormDataSource } from './failed-sources';

const names = (sources: readonly FormDataSource[]) => sources.map((s) => s.label).join(', ');

/** Báo khi biểu mẫu không có danh mục để chọn, thay vì để ô chọn trống không lời giải thích. "Thử lại" chỉ tải lại danh mục lỗi, không đụng dữ liệu đang nhập. */
export function FormDataErrorBanner({ sources, className = '' }: { sources: readonly FormDataSource[]; className?: string }) {
  const { failed, denied } = failedSources(sources);
  if (failed.length === 0 && denied.length === 0) return null;
  return (
    <div className={`space-y-2 ${className}`}>
      {failed.length > 0 && <ErrorBanner message={`Chưa tải được danh sách ${names(failed)}.`} onRetry={() => failed.forEach((s) => void s.query.refetch())} />}
      {denied.length > 0 && <ErrorBanner message={`Tài khoản của bạn không có quyền xem danh sách ${names(denied)}. Liên hệ Quản trị viên để được cấp quyền.`} />}
    </div>
  );
}
