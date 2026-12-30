import { useState } from 'react';
import { CalendarCheck } from '@phosphor-icons/react';
import { Link } from 'react-router-dom';
import type { AbortionFollowUpItem, ListAbortionFollowUpsQuery } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { ContactDialog } from '../antenatal/ContactDialog';
import { contactCell } from '../antenatal/follow-up-view';
import { formatDay } from '../care-episode/pregnancy-view';
import { formatPhone } from '../follow-up/follow-up-model';
import { RestrictedTag } from '../obgyn-history/RestrictedInfo';
import { useAbortionContactsQuery, useAbortionFollowUpsQuery, useAddAbortionContactMutation } from './abortion-record.queries';
import { ABORTION_CARE_METHOD_LABELS, daysBetween } from './abortion-view';

type Tab = ListAbortionFollowUpsQuery['tab'];
const TAB_LABELS: Record<Tab, string> = { overdue: 'Quá hẹn', upcoming: 'Sắp tới hẹn', all: 'Tất cả' };
const TABS = Object.keys(TAB_LABELS) as Tab[];

/** Người đã thực hiện nhưng chưa xác nhận kết quả, xếp theo ngày hẹn khám lại. */
export function AbortionFollowUpList({ today, canContact, canOpenPatient }: { today: string; canContact: boolean; canOpenPatient: boolean }) {
  const [tab, setTab] = useState<Tab>('overdue');
  const [calling, setCalling] = useState<AbortionFollowUpItem | null>(null);
  const query = useAbortionFollowUpsQuery(tab);
  const counts = query.data?.counts;

  const columns: DataTableColumn<AbortionFollowUpItem>[] = [
    {
      key: 'patient',
      header: 'Bệnh nhân',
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
          sub={`${i.patientCode} · ${formatPhone(i.phone)}`}
        />
      ),
    },
    { key: 'method', header: 'Phương pháp', cell: (i) => ABORTION_CARE_METHOD_LABELS[i.method] },
    { key: 'performed', header: 'Ngày thực hiện', nowrap: true, cell: (i) => formatDay(i.performedOn) },
    {
      key: 'followUp',
      header: 'Hẹn khám lại',
      nowrap: true,
      cell: (i) => {
        if (i.followUpOn === null) return <span className="text-slate-600">Chưa hẹn</span>;
        const late = daysBetween(i.followUpOn, today);
        return <TwoLineCell main={<span className={late > 0 ? 'text-rose-700' : ''}>{formatDay(i.followUpOn)}</span>} sub={late > 0 ? `Quá ${late} ngày` : late === 0 ? 'Hôm nay' : `Còn ${-late} ngày`} />;
      },
    },
    {
      key: 'contact',
      header: 'Đã gọi',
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
      cell: (i) =>
        canContact && (
          <Button type="button" variant="info" className="px-3 py-1.5 text-[13px]" onClick={() => setCalling(i)}>
            Ghi đã gọi
          </Button>
        ),
    },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <SegmentedToggle ariaLabel="Lọc theo ngày hẹn" value={tab} onChange={setTab} items={TABS.map((id) => ({ id, label: `${TAB_LABELS[id]}${counts ? ` (${counts[id]})` : ''}` }))} />
        <RestrictedTag />
      </div>
      {query.isPending ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tải danh sách khám lại">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được danh sách khám lại." onRetry={() => void query.refetch()} fallbackTo="/" fallbackLabel="Về Tổng quan" />
      ) : query.data.items.length === 0 ? (
        <EmptyState icon={CalendarCheck} title="Không có ai trong mục này" description={tab === 'all' ? 'Người đã thực hiện mà chưa xác nhận kết quả sẽ hiện ở đây.' : 'Chọn "Tất cả" để xem mọi người đang chờ khám lại.'} />
      ) : (
        <DataTable ariaLabel="Khám lại sau phá thai" fill minWidth={900} columns={columns} rows={query.data.items} getRowKey={(i) => i.id} />
      )}
      {calling && <AbortionContactDialog item={calling} today={today} onClose={() => setCalling(null)} />}
    </>
  );
}

function AbortionContactDialog({ item, today, onClose }: { item: AbortionFollowUpItem; today: string; onClose: () => void }) {
  return <ContactDialog item={item} today={today} history={useAbortionContactsQuery(item.id)} mutation={useAddAbortionContactMutation(item.id)} onClose={onClose} />;
}
