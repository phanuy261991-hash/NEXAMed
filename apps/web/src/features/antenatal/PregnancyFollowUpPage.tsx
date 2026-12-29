import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Baby, MagnifyingGlass, Phone } from '@phosphor-icons/react';
import type { PregnancyContactResult, PregnancyFollowUpItem } from '@nexamed/shared';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useInfiniteScrollSentinel } from '../../shared/hooks/useInfiniteScrollSentinel';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { DateInput } from '../../shared/ui/DateInput';
import { EmptyState } from '../../shared/ui/EmptyState';
import { InfiniteListFooter, InfiniteScrollTail } from '../../shared/ui/InfiniteListFooter';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TabBar } from '../../shared/ui/TabBar';
import { Textarea } from '../../shared/ui/Textarea';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { getVietnamTodayDateString, isoToVietnamDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { RadioField } from '../care-episode/EpisodeDialog';
import { HighRiskBadge } from '../care-episode/PregnancyTagLine';
import { formatDay } from '../care-episode/pregnancy-view';
import { bookingHref, formatPhone } from '../follow-up/follow-up-model';
import { Field } from '../obgyn-history/fields';
import { useAddPregnancyContactMutation, usePregnancyContactsQuery, usePregnancyFollowUpsQuery } from './antenatal.queries';
import { CONTACT_NOTE_MAX, CONTACT_RESULT_LABELS, FOLLOW_UP_TABS, FOLLOW_UP_TAB_LABELS, contactCell, gestationCell, parseFollowUpTab, taskCell } from './follow-up-view';

/** Trang "Theo dõi thai kỳ" (gói Sản phụ khoa S3): thai phụ của chi nhánh, ai cần gọi thì ở trên. Lễ tân dùng được nên chỉ có tuổi thai và việc cần hẹn. */
export function PregnancyFollowUpPage() {
  useBreadcrumb([{ label: 'Khám bệnh' }, { label: 'Theo dõi thai kỳ' }]);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseFollowUpTab(searchParams.get('tab'));
  const [q, setQ] = useState('');
  const [calling, setCalling] = useState<PregnancyFollowUpItem | null>(null);
  const canContact = useHasPermission('pregnancy_follow_up', 'contact');
  const canBook = useHasPermission('appointment', 'create');
  const canOpenPatient = useHasPermission('patient', 'read');
  const today = getVietnamTodayDateString();

  const search = useDebouncedValue(q, 300).trim();
  const query = usePregnancyFollowUpsQuery(tab, search);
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
        <TabBar tabs={FOLLOW_UP_TABS.map((id) => ({ id, label: `${FOLLOW_UP_TAB_LABELS[id]}${counts ? ` (${counts[id]})` : ''}` }))} active={tab} onChange={(next) => setSearchParams(next === 'call' ? {} : { tab: next }, { replace: true })} />
        <span className="flex-grow" />
        <div className="relative w-[280px]">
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
      </div>

      {query.isPending ? (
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
      {items.length > 0 && counts && (
        <InfiniteListFooter loaded={items.length} total={counts[tab]} hasNextPage={query.hasNextPage} isFetchingNextPage={query.isFetchingNextPage} isLoadMoreError={loadMoreFailed} onRetry={fetchMore} />
      )}
      {calling && <ContactDialog item={calling} today={today} onClose={() => setCalling(null)} />}
    </div>
  );
}

const RESULTS = (Object.keys(CONTACT_RESULT_LABELS) as PregnancyContactResult[]).map((value) => ({ value, label: CONTACT_RESULT_LABELS[value] }));

function ContactDialog({ item, today, onClose }: { item: PregnancyFollowUpItem; today: string; onClose: () => void }) {
  const history = usePregnancyContactsQuery(item.careEpisodeId);
  const mutation = useAddPregnancyContactMutation(item.careEpisodeId);
  const { saveError, run } = useSaveAttempt();
  const [result, setResult] = useState<PregnancyContactResult | ''>('');
  const [callBackOn, setCallBackOn] = useState('');
  const [note, setNote] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const dateError = result !== 'CALL_BACK' ? undefined : callBackOn === '' ? 'Nhập ngày gọi lại.' : callBackOn < today ? 'Không được trước hôm nay.' : undefined;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setShowErrors(true);
    if (result === '' || dateError || mutation.isPending) return;
    if (await run(() => mutation.mutateAsync({ result, callBackOn: result === 'CALL_BACK' ? callBackOn : null, note: note.trim() || null }))) onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Ghi cuộc gọi">
      <form noValidate className="flex max-h-[92vh] w-full max-w-[660px] flex-col overflow-y-auto rounded-lg bg-white p-6 shadow-xl" onSubmit={handleSubmit}>
        <ModalHeader icon={Phone} title="Ghi cuộc gọi" subtitle={`${item.patientName} · ${item.patientCode} · ${formatPhone(item.phone)}`} onClose={onClose} />
        {saveError && <SaveErrorBanner message={saveError.message} />}
        <div className="flex flex-col gap-4">
          <RadioField name="contact-result" label="Kết quả" required options={RESULTS} value={result} onChange={(v) => setResult(v as PregnancyContactResult)} error={showErrors && result === '' ? 'Chọn kết quả cuộc gọi.' : undefined} />
          {result === 'CALL_BACK' && (
            <div className="sm:w-1/2">
              <Field id="contact-back" label="Gọi lại ngày" required error={showErrors || callBackOn !== '' ? dateError : undefined}>
                <DateInput id="contact-back" value={callBackOn} onChange={setCallBackOn} />
              </Field>
            </div>
          )}
          <Textarea id="contact-note" label="Ghi chú" rows={2} maxLength={CONTACT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
          {history.isError && <p className="text-[13px] text-slate-600">Không tải được các cuộc gọi trước.</p>}
          {history.data && history.data.items.length > 0 && (
            <div>
              <h3 className="mb-1.5 text-sm font-semibold text-slate-800">Các cuộc gọi trước</h3>
              <ul className="max-h-40 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {history.data.items.map((c) => (
                  <li key={c.id} className="px-3 py-2 text-[13px] text-slate-700 [overflow-wrap:anywhere]">
                    <span className="font-semibold text-slate-900">
                      {CONTACT_RESULT_LABELS[c.result]}
                      {c.callBackOn && ` ${formatDay(c.callBackOn)}`}
                    </span>
                    {' · '}
                    {[formatDay(isoToVietnamDateString(c.contactedAt)), c.byName, c.note].filter(Boolean).join(' · ')}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="mt-6 flex justify-end gap-2.5">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </div>
      </form>
    </div>
  );
}
