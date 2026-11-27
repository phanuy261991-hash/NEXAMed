import { ListLoadError } from '../../shared/ui/ListLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { LoginHistoryList } from './LoginHistoryList';
import { useMyLoginHistoryQuery } from './user-account.queries';

/** Nội dung khung "Đăng nhập gần đây" trong hộp Thông tin tài khoản (docs/DECISIONS.md #306 bổ sung): 10 lần gần nhất của CHÍNH MÌNH, mọi vai trò xem được. */
export function MyLoginHistorySection() {
  const query = useMyLoginHistoryQuery();

  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-2" aria-busy="true" aria-label="Đang tải lịch sử đăng nhập">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError || !query.data) {
    return <ListLoadError error={query.error} fallbackMessage="Không tải được lịch sử đăng nhập." onRetry={() => void query.refetch()} />;
  }
  if (query.data.items.length === 0) {
    return <p className="py-3 text-sm text-slate-500">Chưa có lần đăng nhập nào được ghi lại.</p>;
  }
  return (
    <>
      <LoginHistoryList items={query.data.items} label="Đăng nhập gần đây" />
      <p className="mt-2.5 text-[12.5px] text-slate-500">10 lần gần nhất. Thấy lần đăng nhập lạ thì đổi mật khẩu và báo quản trị.</p>
    </>
  );
}
