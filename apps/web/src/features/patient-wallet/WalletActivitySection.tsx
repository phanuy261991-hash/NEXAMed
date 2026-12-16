import { ClockCounterClockwise } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useWalletActivityQuery } from './patient-wallet.queries';
import { formatWalletDateTime, walletActivityDetail, walletActivityLabel } from './wallet-format';

/**
 * "Lịch sử thao tác ví" dưới bảng giao dịch ở tab Ví (docs/DECISIONS.md #343 (d)) — ai làm gì với ví:
 * nạp, cấn trừ, tất toán, MỞ LẠI ví, gộp hồ sơ. Đọc từ nhật ký hệ thống nên có cả thao tác không đổi số dư.
 */
export function WalletActivitySection({ patientId }: { patientId: string }) {
  const activityQuery = useWalletActivityQuery(patientId);
  const items = activityQuery.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center border-b border-slate-100 px-5 py-3">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-800">
          <ClockCounterClockwise size={16} weight="bold" className="text-blue-600" aria-hidden="true" />
          Lịch sử thao tác ví
        </span>
      </div>

      {activityQuery.isPending ? (
        <div className="p-5">
          <Skeleton className="h-24 w-full rounded-md" />
        </div>
      ) : activityQuery.isError ? (
        <div className="p-4">
          <ErrorBanner message="Không tải được lịch sử thao tác ví." onRetry={() => void activityQuery.refetch()} />
        </div>
      ) : items.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">Chưa có thao tác nào.</p>
      ) : (
        <div className="scroll-hover overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b-2 border-blue-600 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-800">
                <th className="px-3 py-2.5 text-center">Thời gian</th>
                <th className="px-3 py-2.5 text-left">Thao tác</th>
                <th className="px-3 py-2.5 text-left">Chi tiết</th>
                <th className="px-3 py-2.5 text-left">Người thực hiện</th>
              </tr>
            </thead>
            <tbody>
              {items.map((a) => (
                <tr key={a.id} className="border-b border-slate-100 font-medium last:border-0">
                  <td className="whitespace-nowrap px-3 py-3 text-center text-slate-700">{formatWalletDateTime(a.occurredAt)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-left font-semibold text-slate-900">{walletActivityLabel(a.action)}</td>
                  <td className="px-3 py-3 text-left tabular-nums text-slate-700">{walletActivityDetail(a)}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-left text-slate-700">{a.actorName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activityQuery.hasNextPage && (
        <div className="border-t border-slate-100 px-5 py-3 text-center">
          <Button type="button" variant="secondary" loading={activityQuery.isFetchingNextPage} onClick={() => void activityQuery.fetchNextPage()}>
            Tải thêm
          </Button>
        </div>
      )}
    </div>
  );
}
