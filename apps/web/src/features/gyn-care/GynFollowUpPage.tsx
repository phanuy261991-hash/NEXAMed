import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { DownloadSimple, GenderFemale, MagnifyingGlass, Printer } from '@phosphor-icons/react';
import type { ExportGynFollowUpsQuery, GynFollowUpItem, GynFollowUpTab, GynTopic } from '@nexamed/shared';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useInfiniteScrollSentinel } from '../../shared/hooks/useInfiniteScrollSentinel';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { InfiniteListFooter, InfiniteScrollTail } from '../../shared/ui/InfiniteListFooter';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { ContactDialog } from '../antenatal/ContactDialog';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { formatDay } from '../care-episode/pregnancy-view';
import { formatPhone } from '../follow-up/follow-up-model';
import { ListPrintView } from './ListPrintView';
import { exportGynFollowUps, listGynFollowUps } from './gyn-care.api';
import { useAddGynContactMutation, useGynContactsQuery, useGynFollowUpsQuery } from './gyn-care.queries';
import { GYN_TAB_LABELS, GYN_TOPIC_LABELS, KIND_OPTIONS, dueCell, followUpColumns, tabsOf } from './gyn-care-view';

const PRINT_PAGE = 200;
const TOPIC_TABS = (Object.keys(GYN_TOPIC_LABELS) as GynTopic[]).map((id) => ({ id, label: GYN_TOPIC_LABELS[id] }));

/** Trang "Theo dõi phụ khoa" (gói Sản phụ khoa S7): ai tới hạn tầm soát lại, tới hạn thay vòng, que hay tiêm mũi tiếp. Người chỉ hẹn lịch thấy một danh sách chung, không thấy vì việc gì. */
export function GynFollowUpPage() {
  useBreadcrumb([{ label: 'Sản phụ khoa' }, { label: 'Theo dõi phụ khoa' }]);
  const [searchParams, setSearchParams] = useSearchParams();
  const topic: GynTopic = searchParams.get('tab') === 'tranh-thai' ? 'CONTRACEPTION' : 'SCREENING';
  const [tab, setTab] = useState<GynFollowUpTab>('overdue');
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const [calling, setCalling] = useState<GynFollowUpItem | null>(null);
  const [busy, setBusy] = useState<'excel' | 'print' | null>(null);
  const { saveError, run } = useSaveAttempt();
  const { job, print } = usePrintJob<{ items: GynFollowUpItem[]; topic: GynTopic; restricted: boolean; title: string }>();
  const canContact = useHasPermission('gyn_follow_up', 'contact');
  const canOpenPatient = useHasPermission('patient', 'read');
  const today = getVietnamTodayDateString();

  const search = useDebouncedValue(q, 300).trim();
  const filter: ExportGynFollowUpsQuery = { topic, tab, ...(kind ? { kind: kind as ExportGynFollowUpsQuery['kind'] } : {}), ...(search ? { q: search } : {}) };
  const query = useGynFollowUpsQuery(filter);
  const items = useMemo(() => query.data?.pages.flatMap((p) => p.items) ?? [], [query.data]);
  const first = query.data?.pages[0];
  const restricted = first?.restricted ?? false;
  const loadMoreFailed = query.isFetchNextPageError;
  const fetchMore = () => void query.fetchNextPage();
  const sentinelRef = useInfiniteScrollSentinel({ enabled: query.hasNextPage && !query.isFetchingNextPage && !query.isError, onReach: fetchMore, watchKey: items.length });

  function pickTopic(next: GynTopic) {
    setSearchParams(next === 'CONTRACEPTION' ? { tab: 'tranh-thai' } : {}, { replace: true });
    setKind('');
    if (!tabsOf(next, restricted).includes(tab)) setTab('overdue');
  }
  async function download(type: 'excel' | 'print') {
    setBusy(type);
    await run(async () => {
      if (type === 'excel') return exportGynFollowUps(filter);
      // In đủ danh sách, không chỉ phần đã cuộn tới.
      const all: GynFollowUpItem[] = [];
      let offset: number | null = 0;
      while (offset !== null) {
        const page = await listGynFollowUps({ ...filter, offset, limit: PRINT_PAGE });
        all.push(...page.items);
        offset = page.nextOffset;
      }
      print({ items: all, topic, restricted, title: `${restricted ? '' : `${GYN_TOPIC_LABELS[topic]} · `}${GYN_TAB_LABELS[tab]}` });
    });
    setBusy(null);
  }

  const columns: DataTableColumn<GynFollowUpItem>[] = [
    ...followUpColumns(topic, restricted).map((c, i): DataTableColumn<GynFollowUpItem> => ({
      key: c.header,
      header: c.header,
      cell: (item) => {
        if (i === 0)
          return (
            <TwoLineCell
              main={
                canOpenPatient ? (
                  <Link to={`/patients/${item.patientId}`} className="hover:text-blue-700 hover:underline">
                    {item.patientName}
                  </Link>
                ) : (
                  item.patientName
                )
              }
              sub={`${item.patientCode} · ${formatPhone(item.phone)}`}
            />
          );
        const [main = '', sub = ''] = c.text(item).split('\n');
        if (c.isDue) return <TwoLineCell truncate={false} strong={dueCell(item, topic).late} main={<span className={`whitespace-nowrap ${dueCell(item, topic).late ? 'text-rose-700' : ''}`}>{main}</span>} sub={sub} />;
        return sub ? <TwoLineCell truncate={false} strong={false} main={main} sub={sub} /> : main;
      },
    })),
    ...(canContact
      ? [
          {
            key: 'actions',
            header: <span className="sr-only">Thao tác</span>,
            align: 'right' as const,
            nowrap: true,
            cell: (item: GynFollowUpItem) => (
              <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => setCalling(item)}>
                Ghi đã gọi
              </Button>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 p-4">
      <h1 className="sr-only">Theo dõi phụ khoa</h1>
      {first && !restricted && <TabBar tabs={TOPIC_TABS} active={topic} onChange={(id) => pickTopic(id as GynTopic)} />}
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedToggle items={tabsOf(topic, restricted).map((id) => ({ id, label: GYN_TAB_LABELS[id], count: first?.counts[id] }))} value={tab} onChange={setTab} ariaLabel="Nhóm cần gọi" />
        {!restricted && (
          <div className="w-[200px]">
            <label htmlFor="gyn-kind" className="sr-only">
              Loại
            </label>
            <Combobox id="gyn-kind" value={kind} options={KIND_OPTIONS[topic]} onChange={setKind} />
          </div>
        )}
        <div className="relative min-w-[180px] max-w-[260px] flex-1">
          <MagnifyingGlass size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Tìm tên, mã, số điện thoại"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tên, mã, số điện thoại"
            className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        <Button type="button" variant="secondary" className="ml-auto" disabled={items.length === 0 || busy !== null} loading={busy === 'excel'} onClick={() => void download('excel')}>
          <DownloadSimple size={15} weight="bold" aria-hidden="true" />
          Xuất Excel
        </Button>
        <Button type="button" variant="secondary" disabled={items.length === 0 || busy !== null} loading={busy === 'print'} onClick={() => void download('print')}>
          <Printer size={15} weight="bold" aria-hidden="true" />
          In
        </Button>
      </div>
      {saveError && <SaveErrorBanner message={saveError.message} />}

      {query.isPending ? (
        <div className="min-h-0 flex-1 space-y-2 overflow-hidden rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tải danh sách theo dõi phụ khoa">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : query.isError && !loadMoreFailed ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được danh sách theo dõi phụ khoa." onRetry={() => void query.refetch()} fallbackTo="/" fallbackLabel="Về Tổng quan" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={GenderFemale}
          title={search !== '' ? 'Không có ai khớp' : tab === 'all' ? 'Chưa có ai đang theo dõi' : 'Không có ai trong mục này'}
          description={search !== '' ? 'Đổi từ khoá tìm kiếm.' : tab === 'all' ? 'Người bệnh hiện ở đây khi có ngày hẹn tầm soát hoặc hạn thay biện pháp tránh thai.' : 'Chọn "Tất cả" để xem mọi người đang theo dõi.'}
        />
      ) : (
        <DataTable ariaLabel="Theo dõi phụ khoa" fill minWidth={restricted ? 760 : 1040} columns={columns} rows={items} getRowKey={(i) => i.patientId} tail={<InfiniteScrollTail sentinelRef={sentinelRef} hasNextPage={query.hasNextPage} isFetchingNextPage={query.isFetchingNextPage} />} />
      )}
      {items.length > 0 && first && <InfiniteListFooter loaded={items.length} total={first.counts[tab]} hasNextPage={query.hasNextPage} isFetchingNextPage={query.isFetchingNextPage} isLoadMoreError={loadMoreFailed} onRetry={fetchMore} />}
      {calling && <GynContactDialog item={calling} today={today} onClose={() => setCalling(null)} />}
      {job && <PrintSheet key={job.key} {...job.data} on={today} />}
    </div>
  );
}

function GynContactDialog({ item, today, onClose }: { item: GynFollowUpItem; today: string; onClose: () => void }) {
  return <ContactDialog item={item} today={today} history={useGynContactsQuery(item.patientId)} mutation={useAddGynContactMutation(item.patientId)} onClose={onClose} />;
}

function PrintSheet({ items, topic, restricted, title, on }: { items: GynFollowUpItem[]; topic: GynTopic; restricted: boolean; title: string; on: string }) {
  const columns = followUpColumns(topic, restricted);
  return <ListPrintView title="Theo dõi phụ khoa" subtitle={`${title} · ${items.length} người · In ngày ${formatDay(on)}`} head={columns.map((c) => c.header)} rows={items.map((i) => columns.map((c) => c.text(i)))} landscape />;
}
