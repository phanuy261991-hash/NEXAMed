import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Baby } from '@phosphor-icons/react';
import type { PostpartumFollowUpItem } from '@nexamed/shared';
import { useInfiniteScrollSentinel } from '../../shared/hooks/useInfiniteScrollSentinel';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { InfiniteListFooter, InfiniteScrollTail } from '../../shared/ui/InfiniteListFooter';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { ContactDialog } from '../antenatal/ContactDialog';
import { formatDay } from '../care-episode/pregnancy-view';
import { bookingHref, formatPhone } from '../follow-up/follow-up-model';
import { ListPrintView } from '../gyn-care/ListPrintView';
import { TASK_STATUS, ageCell, birthCell, contactText, dueText, followUpPrintTable, taskText } from './follow-up-list-view';
import { POSTPARTUM_CONTACT_LABELS } from './postpartum-model';
import { useAddPostpartumContactMutation, useAllPostpartumFollowUpsMutation, usePostpartumContactsQuery, type usePostpartumFollowUpsQuery } from './postpartum.queries';

const small = 'px-3 py-1.5 text-[13px]';

/** Tab "Sau sinh" của Theo dõi thai kỳ: người đã sinh mà chưa khám lại. Lễ tân chỉ thấy ngày cần hẹn. */
export function PostpartumFollowUpList({ query, search, today, canContact, canBook, canOpenPatient }: { query: ReturnType<typeof usePostpartumFollowUpsQuery>; search: string; today: string; canContact: boolean; canBook: boolean; canOpenPatient: boolean }) {
  const navigate = useNavigate();
  const [calling, setCalling] = useState<PostpartumFollowUpItem | null>(null);
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const first = query.data?.pages[0];
  const loadMoreFailed = query.isFetchNextPageError;
  const fetchMore = () => void query.fetchNextPage();
  const sentinelRef = useInfiniteScrollSentinel({ enabled: query.hasNextPage && !query.isFetchingNextPage && !query.isError, onReach: fetchMore, watchKey: items.length });

  if (query.isPending)
    return (
      <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tải danh sách sau sinh">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-10 w-full" />
        ))}
      </div>
    );
  if ((query.isError && !loadMoreFailed) || !first) return <ListLoadError error={query.error} fallbackMessage="Không tải được danh sách sau sinh." onRetry={() => void query.refetch()} fallbackTo="/" fallbackLabel="Về Tổng quan" />;
  if (items.length === 0)
    return <EmptyState icon={Baby} title={search !== '' ? 'Không có ai khớp' : 'Không có ai cần khám sau sinh'} description={search !== '' ? 'Đổi từ khoá tìm kiếm.' : 'Người bệnh hiện ở đây khi hồ sơ thai kỳ kết thúc bằng sinh.'} />;

  const clinicalColumns: DataTableColumn<PostpartumFollowUpItem>[] = [
    { key: 'birth', header: 'Lần sinh', nowrap: true, cell: birthCell },
    { key: 'age', header: 'Sau sinh', nowrap: true, cell: ageCell },
  ];
  const columns: DataTableColumn<PostpartumFollowUpItem>[] = [
    {
      key: 'patient',
      header: 'Người bệnh',
      cell: (i) => (
        <TwoLineCell
          main={
            canOpenPatient ? (
              <Link to={`/patients/${i.patientId}`} className="hover:text-blue-700 hover:underline">
                {i.patientName}
              </Link>
            ) : (
              i.patientName
            )
          }
          sub={i.patientCode}
        />
      ),
    },
    { key: 'phone', header: 'Điện thoại', nowrap: true, cell: (i) => <span className="tabular-nums">{formatPhone(i.phone)}</span> },
    ...(first.clinical ? clinicalColumns : []),
    { key: 'task', header: 'Việc cần làm', cell: (i) => <span className="font-semibold">{taskText(i)}</span> },
    {
      key: 'due',
      header: 'Hạn',
      nowrap: true,
      cell: (i) => (
        <div className="flex flex-col items-start gap-0.5">
          <StatusBadge tone={TASK_STATUS[i.status].tone}>{TASK_STATUS[i.status].label}</StatusBadge>
          <span className="text-[13px] text-slate-600">{dueText(i, today)}</span>
        </div>
      ),
    },
    { key: 'contact', header: 'Liên hệ', cell: contactText },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (i) => (
        <div className="flex justify-end gap-2">
          {canContact && (
            <Button type="button" variant="secondary" className={small} onClick={() => setCalling(i)}>
              Ghi cuộc gọi
            </Button>
          )}
          {canBook && (
            <Button type="button" variant="info" className={small} onClick={() => navigate(bookingHref({ patientName: i.patientName, phone: i.phone, doctorId: null, followUpDate: today }, today, 'Khám sau sinh'))}>
              Đặt lịch
            </Button>
          )}
        </div>
      ),
    },
  ];
  return (
    <>
      <DataTable
        ariaLabel="Danh sách sau sinh"
        fill
        minWidth={first.clinical ? 1080 : 860}
        columns={columns}
        rows={items}
        getRowKey={(i) => i.careEpisodeId}
        tail={<InfiniteScrollTail sentinelRef={sentinelRef} hasNextPage={query.hasNextPage} isFetchingNextPage={query.isFetchingNextPage} />}
      />
      <InfiniteListFooter loaded={items.length} total={first.total} hasNextPage={query.hasNextPage} isFetchingNextPage={query.isFetchingNextPage} isLoadMoreError={loadMoreFailed} onRetry={fetchMore} />
      {calling && <PostpartumContactDialog item={calling} today={today} onClose={() => setCalling(null)} />}
    </>
  );
}

function PostpartumContactDialog({ item, today, onClose }: { item: PostpartumFollowUpItem; today: string; onClose: () => void }) {
  const mutation = useAddPostpartumContactMutation(item.careEpisodeId);
  return (
    <ContactDialog
      item={item}
      today={today}
      labels={POSTPARTUM_CONTACT_LABELS}
      history={usePostpartumContactsQuery(item.careEpisodeId)}
      mutation={{ isPending: mutation.isPending, mutateAsync: ({ result, note }) => mutation.mutateAsync({ result, note }) }}
      onClose={onClose}
    />
  );
}

/** Nút "In": tải cả danh sách theo từ khoá đang tìm rồi in. */
export function PostpartumPrintButton({ search, today, disabled }: { search: string; today: string; disabled: boolean }) {
  const all = useAllPostpartumFollowUpsMutation();
  const { job, print } = usePrintJob<Awaited<ReturnType<typeof all.mutateAsync>>>();
  return (
    <>
      <Button type="button" variant="secondary" disabled={disabled} loading={all.isPending} onClick={() => all.mutate(search, { onSuccess: print })}>
        In
      </Button>
      {job && <ListPrintView key={job.key} landscape title="Theo dõi sau sinh" subtitle={`${job.data.items.length} người · In ngày ${formatDay(today)}`} {...followUpPrintTable(job.data.items, job.data.clinical, today)} />}
    </>
  );
}
