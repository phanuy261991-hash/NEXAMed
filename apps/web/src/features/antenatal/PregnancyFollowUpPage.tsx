import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Baby, MagnifyingGlass } from '@phosphor-icons/react';
import type { PregnancyFollowUpItem } from '@nexamed/shared';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useInfiniteScrollSentinel } from '../../shared/hooks/useInfiniteScrollSentinel';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { InfiniteListFooter, InfiniteScrollTail } from '../../shared/ui/InfiniteListFooter';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { AbortionFollowUpList } from '../abortion-record/AbortionFollowUpList';
import { useCanSeeAbortionFollowUps } from '../abortion-record/abortion-record.queries';
import { useHasPermission } from '../auth/usePermission';
import { HighRiskBadge } from '../care-episode/PregnancyTagLine';
import { bookingHref, formatPhone } from '../follow-up/follow-up-model';
import { PostpartumFollowUpList, PostpartumPrintButton } from '../postpartum/PostpartumFollowUpList';
import { usePostpartumFollowUpsQuery } from '../postpartum/postpartum.queries';
import { useAddPregnancyContactMutation, usePregnancyContactsQuery, usePregnancyFollowUpsQuery } from './antenatal.queries';
import { ContactDialog } from './ContactDialog';
import { FOLLOW_UP_TABS, FOLLOW_UP_TAB_LABELS, contactCell, gestationCell, parseFollowUpTab, taskCell } from './follow-up-view';

const ABORTION_TAB = 'kham-lai';
const POSTPARTUM_TAB = 'sau-sinh';

/** Trang "Theo dõi thai kỳ" (gói Sản phụ khoa S3): thai phụ của chi nhánh, ai cần gọi thì ở trên. Lễ tân dùng được nên chỉ có tuổi thai và việc cần hẹn. */
export function PregnancyFollowUpPage() {
  useBreadcrumb([{ label: 'Sản phụ khoa' }, { label: 'Theo dõi thai kỳ' }]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const canSeeAbortion = useCanSeeAbortionFollowUps();
  const showAbortion = canSeeAbortion && searchParams.get('tab') === ABORTION_TAB;
  const showPostpartum = searchParams.get('tab') === POSTPARTUM_TAB;
  const tab = parseFollowUpTab(searchParams.get('tab'));
  const [q, setQ] = useState('');
  const [calling, setCalling] = useState<PregnancyFollowUpItem | null>(null);
  const canContact = useHasPermission('pregnancy_follow_up', 'contact');
  const canBook = useHasPermission('appointment', 'create');
  const canOpenPatient = useHasPermission('patient', 'read');
  const today = getVietnamTodayDateString();

  const search = useDebouncedValue(q, 300).trim();
  const query = usePregnancyFollowUpsQuery(tab, search);
  // Ngoài tab "Sau sinh" chỉ lấy tổng số để hiện trên tab.
  const postpartum = usePostpartumFollowUpsQuery(showPostpartum ? search : '');
  const postpartumTotal = postpartum.data?.pages[0]?.total;
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const counts = query.data?.pages[0]?.counts;
  const loadMoreFailed = query.isFetchNextPageError;
  const fetchMore = () => void query.fetchNextPage();
  const sentinelRef = useInfiniteScrollSentinel({ enabled: query.hasNextPage && !query.isFetchingNextPage && !query.isError, onReach: fetchMore, watchKey: items.length });

  const columns: DataTableColumn<PregnancyFollowUpItem>[] = [
    {
      key: 'patient',
      header: 'Thai phụ',
      cell: (i) => (
        <>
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
          {i.tag.highRisk && <HighRiskBadge />}
        </>
      ),
    },
    { key: 'phone', header: 'Điện thoại', nowrap: true, cell: (i) => <span className="tabular-nums">{formatPhone(i.phone)}</span> },
    { key: 'gestation', header: 'Tuổi thai', nowrap: true, cell: (i) => <span className={i.tag.overdue ? 'font-semibold text-amber-800' : ''}>{gestationCell(i.tag)}</span> },
    { key: 'task', header: 'Việc cần hẹn', cell: (i) => <TwoLineCell truncate={false} strong={i.tasks.length > 0} {...taskCell(i)} /> },
    {
      key: 'contact',
      header: 'Lần gọi gần nhất',
      cell: (i) => {
        const contact = contactCell(i.lastContact);
        return contact ? <TwoLineCell truncate={false} {...contact} /> : <span className="text-slate-600">Chưa gọi</span>;
      },
    },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (i) => (
        <div className="flex justify-end gap-2">
          {canBook && (
            <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => navigate(bookingHref({ patientName: i.patientName, phone: i.phone, doctorId: null, followUpDate: today }, today, 'Khám thai'))}>
              Đặt lịch
            </Button>
          )}
          {canContact && (
            <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setCalling(i)}>
              Ghi cuộc gọi
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <h1 className="sr-only">Theo dõi thai kỳ</h1>
      <div className="flex flex-wrap items-center gap-3">
        <TabBar
          tabs={[...FOLLOW_UP_TABS.map((id) => ({ id: id as string, label: `${FOLLOW_UP_TAB_LABELS[id]}${counts ? ` (${counts[id]})` : ''}` })), { id: POSTPARTUM_TAB, label: `Sau sinh${postpartumTotal === undefined ? '' : ` (${postpartumTotal})`}` }, ...(canSeeAbortion ? [{ id: ABORTION_TAB, label: 'Khám lại sau phá thai' }] : [])]}
          active={showAbortion ? ABORTION_TAB : showPostpartum ? POSTPARTUM_TAB : tab}
          onChange={(next) => setSearchParams(next === 'call' ? {} : { tab: next }, { replace: true })} />
        <span className="flex-grow" />
        {!showAbortion && <div className="relative w-[280px]">
          <MagnifyingGlass size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Tìm tên, mã, số điện thoại"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tên, mã, số điện thoại"
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>}
        {showPostpartum && <PostpartumPrintButton search={search} today={today} disabled={!postpartumTotal} />}
      </div>

      {showAbortion ? (
        <AbortionFollowUpList today={today} canContact={canContact} canOpenPatient={canOpenPatient} />
      ) : showPostpartum ? (
        <PostpartumFollowUpList query={postpartum} search={search} today={today} canContact={canContact} canBook={canBook} canOpenPatient={canOpenPatient} />
      ) : query.isPending ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tải danh sách theo dõi thai kỳ">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : query.isError && !loadMoreFailed ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được danh sách theo dõi thai kỳ." onRetry={() => void query.refetch()} fallbackTo="/" fallbackLabel="Về Tổng quan" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Baby}
          title={search !== '' ? 'Không có thai phụ nào khớp' : tab === 'all' ? 'Chưa có thai phụ đang theo dõi' : 'Không có ai trong mục này'}
          description={search !== '' ? 'Đổi từ khoá tìm kiếm.' : tab === 'all' ? 'Bác sĩ mở hồ sơ thai kỳ ở màn khám thì thai phụ hiện ở đây.' : 'Chọn "Tất cả" để xem mọi thai phụ đang theo dõi.'}
        />
      ) : (
        <DataTable
          ariaLabel="Theo dõi thai kỳ"
          fill
          minWidth={1000}
          columns={columns}
          rows={items}
          getRowKey={(i) => i.careEpisodeId}
          tail={<InfiniteScrollTail sentinelRef={sentinelRef} hasNextPage={query.hasNextPage} isFetchingNextPage={query.isFetchingNextPage} />}
        />
      )}
      {!showAbortion && !showPostpartum && items.length > 0 && counts && (
        <InfiniteListFooter loaded={items.length} total={counts[tab]} hasNextPage={query.hasNextPage} isFetchingNextPage={query.isFetchingNextPage} isLoadMoreError={loadMoreFailed} onRetry={fetchMore} />
      )}
      {calling && <PregnancyContactDialog item={calling} today={today} onClose={() => setCalling(null)} />}
    </div>
  );
}

function PregnancyContactDialog({ item, today, onClose }: { item: PregnancyFollowUpItem; today: string; onClose: () => void }) {
  return <ContactDialog item={item} today={today} history={usePregnancyContactsQuery(item.careEpisodeId)} mutation={useAddPregnancyContactMutation(item.careEpisodeId)} onClose={onClose} />;
}
