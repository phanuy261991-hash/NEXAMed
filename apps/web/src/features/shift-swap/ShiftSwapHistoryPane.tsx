import { useEffect, useRef } from 'react';
import { ArrowsLeftRight } from '@phosphor-icons/react';
import type { ShiftSwapItem } from '@nexamed/shared';
import { ApiError } from '../../shared/api/client';
import { EmptyState } from '../../shared/ui/EmptyState';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { formatShortDateTimeVn } from '../../shared/format/time';
import { useMarkShiftSwapsSeenMutation, useShiftSwapsQuery } from './shift-swap.queries';

const STATUS: Record<ShiftSwapItem['status'], { label: string; tone: StatusBadgeTone }> = {
  PENDING: { label: 'Chờ xác nhận', tone: 'warning' },
  ACCEPTED: { label: 'Đã đổi', tone: 'success' },
  DECLINED: { label: 'Từ chối', tone: 'neutral' },
  CANCELLED: { label: 'Đã huỷ', tone: 'neutral' },
  EXPIRED: { label: 'Quá hạn', tone: 'neutral' },
};

function ddmm(dateStr: string): string {
  return `${dateStr.slice(8, 10)}/${dateStr.slice(5, 7)}`;
}

/**
 * Tab "Đổi ca" ở "Lịch làm việc nhân viên" ("Đổi ca", #225, mockup đã duyệt màn 7) — CHỈ XEM lịch sử, quản lý
 * không duyệt/sửa. Mở tab thì đánh dấu đã xem (chấm số tắt) nhưng các dòng mới của lần mở này vẫn giữ nhãn "Mới".
 */
export function ShiftSwapHistoryPane() {
  const listQuery = useShiftSwapsQuery({});
  const markSeen = useMarkShiftSwapsSeenMutation();
  // Chụp danh sách "mới" ở lần tải ĐẦU TIÊN — sau khi đánh dấu đã xem, dữ liệu tải lại không còn cờ mới.
  const newIds = useRef<Set<string> | null>(null);
  if (listQuery.isSuccess && newIds.current === null) {
    newIds.current = new Set(listQuery.data.items.filter((i) => i.isNewForManager).map((i) => i.id));
  }
  const markedRef = useRef(false);
  useEffect(() => {
    if (listQuery.isSuccess && !markedRef.current) {
      markedRef.current = true;
      if ((newIds.current?.size ?? 0) > 0) markSeen.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listQuery.isSuccess]);

  const items = listQuery.data?.items ?? [];

  const shiftCell = (assignment: (typeof items)[number]['requesterAssignment']) => (
    <>
      <span className="font-semibold tabular-nums text-brand-teal">{ddmm(assignment.workDate)}</span> · {assignment.workShiftName}
    </>
  );
  const columns: DataTableColumn<(typeof items)[number]>[] = [
    {
      key: 'createdAt',
      header: 'Gửi lúc',
      align: 'center',
      nowrap: true,
      cell: (item) => (
        <>
          <span className="tabular-nums text-slate-700">{formatShortDateTimeVn(item.createdAt).replace(' ', ' · ')}</span>
          {newIds.current?.has(item.id) && <span className="ml-1.5 rounded-full bg-blue-600 px-1.5 py-0.5 text-[11px] font-semibold text-white">Mới</span>}
        </>
      ),
    },
    { key: 'requester', header: 'Người gửi', cell: (item) => item.requesterName },
    { key: 'give', header: 'Ca đưa', cell: (item) => shiftCell(item.requesterAssignment) },
    { key: 'counterpart', header: 'Người nhận', cell: (item) => item.counterpartName },
    { key: 'take', header: 'Ca nhận lại', cell: (item) => shiftCell(item.counterpartAssignment) },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      cell: (item) => (
        <>
          <StatusBadge tone={STATUS[item.status].tone}>{STATUS[item.status].label}</StatusBadge>
          {item.status === 'ACCEPTED' && item.respondedAt && <div className="mt-0.5 text-[13px] text-slate-600">xác nhận {formatShortDateTimeVn(item.respondedAt).replace(' ', ' · ')}</div>}
          {item.status === 'DECLINED' && item.declineReason && (
            <div className="mx-auto mt-0.5 max-w-[200px] truncate text-[13px] text-slate-600" title={item.declineReason}>
              &quot;{item.declineReason}&quot;
            </div>
          )}
          {item.status === 'CANCELLED' && <div className="mt-0.5 text-[13px] text-slate-600">người gửi huỷ</div>}
        </>
      ),
    },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {listQuery.isPending && <Skeleton className="h-40 w-full" />}
      {listQuery.isError && (
        <ErrorBanner message={listQuery.error instanceof ApiError ? listQuery.error.message : 'Không tải được lịch sử đổi ca.'} onRetry={() => void listQuery.refetch()} />
      )}
      {listQuery.isSuccess && items.length === 0 && (
        <EmptyState icon={ArrowsLeftRight} title="Chưa có yêu cầu đổi ca nào" description="Nhân viên đổi ca với nhau từ Lịch làm việc của tôi; lịch sử hiện ở đây." />
      )}
      {listQuery.isSuccess && items.length > 0 && (
        <>
          <DataTable fill ariaLabel="Lịch sử đổi ca" columns={columns} rows={items} getRowKey={(item) => item.id} minWidth={820} />
          <p className="text-xs text-slate-500">Chỉ xem. Quản lý không duyệt hoặc sửa ở đây; muốn đổi lại thì dùng quyền &quot;Sửa lịch đã khoá&quot; ở lịch tháng.</p>
        </>
      )}
    </div>
  );
}
