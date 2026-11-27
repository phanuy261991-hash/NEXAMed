import { useState } from 'react';
import { splitDateTimeVn } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { LoginHistoryList } from './LoginHistoryList';
import { describeIp } from './login-history-model';
import { useUserLoginHistoryQuery } from './user-account.queries';

type Filter = 'all' | 'failed';

function EmptyNote({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="px-3 py-8 text-center text-sm text-slate-500">
      <p className="font-semibold text-slate-900">{title}</p>
      <p>{hint}</p>
    </div>
  );
}

/**
 * Tab "Lịch sử đăng nhập" ở hộp Sửa tài khoản (docs/DECISIONS.md #306 bổ sung, mockup chốt 27/11/2026): tóm tắt (lần thành công gần nhất, thất bại 7 ngày), tab Tất cả/Thất bại,
 * bảng 50 dòng kèm "Tải thêm". Chỉ xem — chân hộp không có nút Lưu ở tab này.
 */
export function LoginHistoryPane({ userId }: { userId: string }) {
  const [filter, setFilter] = useState<Filter>('all');
  const query = useUserLoginHistoryQuery(userId, filter);
  const first = query.data?.pages[0];
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];

  if (query.isLoading) {
    return (
      <div className="flex flex-col gap-3" aria-busy="true" aria-label="Đang tải lịch sử đăng nhập">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  }
  if (query.isError || !first) {
    return <ListLoadError error={query.error} fallbackMessage="Không tải được lịch sử đăng nhập." onRetry={() => void query.refetch()} />;
  }

  const last = first.lastSuccess;
  const lastIp = last ? describeIp(last.ip).text : null;

  return (
    <div className="flex flex-col gap-3.5">
      {first.counts.all === 0 && filter === 'all' ? (
        <div className="rounded-md border border-slate-200">
          <EmptyNote title="Tài khoản này chưa có lần đăng nhập nào" hint="Lịch sử hiện khi người dùng đăng nhập lần đầu." />
        </div>
      ) : (
        <>
          <dl className="flex flex-wrap gap-x-8 gap-y-2">
            <div>
              <dt className="text-xs font-semibold text-slate-500">Đăng nhập gần nhất</dt>
              <dd className="text-[15px] font-semibold tabular-nums text-slate-900">{last ? `${splitDateTimeVn(last.occurredAt).time.slice(0, 5)} ${splitDateTimeVn(last.occurredAt).date}` : '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">Địa chỉ máy</dt>
              <dd className="text-[15px] font-semibold tabular-nums text-slate-900">{lastIp ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">Trình duyệt</dt>
              <dd className="text-[15px] font-semibold text-slate-900">{last?.browser ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-slate-500">Thất bại 7 ngày qua</dt>
              <dd className={`text-[15px] font-semibold tabular-nums ${first.failedLast7Days > 0 ? 'text-rose-700' : 'text-slate-900'}`}>{first.failedLast7Days} lần</dd>
            </div>
          </dl>

          <TabBar<Filter>
            variant="underline"
            tabs={[
              { id: 'all', label: `Tất cả ${first.counts.all}` },
              { id: 'failed', label: `Thất bại ${first.counts.failed}` },
            ]}
            active={filter}
            onChange={setFilter}
          />

          {items.length === 0 ? (
            <div className="rounded-md border border-slate-200">
              <EmptyNote title="Không có lần đăng nhập thất bại" hint="Tài khoản chưa bị gõ sai mật khẩu." />
            </div>
          ) : (
            <LoginHistoryList items={items} label="Lịch sử đăng nhập" />
          )}

          {items.length > 0 && (
            <div className="flex items-center justify-between gap-2 text-[12.5px] text-slate-500">
              <span>Hiển thị {items.length} lần gần nhất</span>
              {query.hasNextPage && (
                <Button type="button" variant="secondary" loading={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
                  Tải thêm
                </Button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
