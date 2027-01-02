import { ClockCounterClockwise } from '@phosphor-icons/react';
import { Button } from '../../shared/ui/Button';
import { DataTable } from '../../shared/ui/DataTable';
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
          <ErrorBanner error={activityQuery.error} message="Không tải được lịch sử thao tác ví." onRetry={() => void activityQuery.refetch()} />
        </div>
      ) : items.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-slate-500">Chưa có thao tác nào.</p>
      ) : (
        <DataTable
          bare
          ariaLabel="Lịch sử thao tác ví"
          rows={items}
          getRowKey={(a) => a.id}
          columns={[
            { key: 'time', header: 'Thời gian', align: 'center', nowrap: true, cell: (a) => formatWalletDateTime(a.occurredAt) },
            { key: 'action', header: 'Thao tác', nowrap: true, cell: (a) => <span className="font-semibold">{walletActivityLabel(a.action)}</span> },
            { key: 'detail', header: 'Chi tiết', cell: (a) => <span className="tabular-nums">{walletActivityDetail(a)}</span> },
            { key: 'actor', header: 'Người thực hiện', nowrap: true, cell: (a) => a.actorName },
          ]}
        />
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
