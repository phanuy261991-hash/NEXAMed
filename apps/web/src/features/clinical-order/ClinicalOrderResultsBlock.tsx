import { useState } from 'react';
import { ChartLineUp, Flask } from '@phosphor-icons/react';
import type { ClinicalOrderItemView } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { formatShortDateTimeVn } from '../../shared/format/time';
import { useHasPermission } from '../auth/usePermission';
import { groupOfServiceKind, type ParaclinicalGroup } from '../paraclinical-result/paraclinical-group';
import { ParaclinicalResultViewDialog } from '../paraclinical-result/ParaclinicalResultViewDialog';
import { resultStatusOf, selectResultItems } from './clinical-order-results';
import { useClinicalOrderQuery } from './clinical-order.queries';

/**
 * Nội dung tab "Kết quả cận lâm sàng" của màn khám (tách khỏi tab "Chỉ định cận lâm sàng", #221): bảng Mã | Dịch vụ | Trạng thái | Trả lúc | Thao tác cho MỌI dịch vụ làm tại phòng khám
 * (kể cả dòng mới chỉ định — "Chờ thực hiện"). Nút "Xem" mở hộp thoại chỉ-xem đúng phiếu kết quả — chỉ hiện khi đã có kết quả đã duyệt VÀ actor có quyền Xem của nhóm tương ứng
 * (`lab_result.read` / `imaging_result.read`, bác sĩ có sẵn). Có đủ trạng thái tải / lỗi / trống.
 */
export function ClinicalOrderResultsTab({ encounterId, onOpenProgress }: { encounterId: string; /** Có thì khối kết quả hiện nút "Xem diễn biến" (hộp Diễn biến ở màn khám, #317). */ onOpenProgress?: () => void }) {
  const query = useClinicalOrderQuery(encounterId);
  if (query.isPending) return <Skeleton className="h-40 w-full rounded-lg" />;
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được kết quả cận lâm sàng." onRetry={() => void query.refetch()} />;
  const items = query.data.order?.items ?? [];
  if (selectResultItems(items).length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-12 text-center text-slate-400">
        <Flask size={30} weight="light" aria-hidden="true" />
        <p className="text-sm font-medium text-slate-600">Chưa có chỉ định cận lâm sàng tại phòng khám.</p>
        <p className="text-xs">Chỉ định ở tab "Chỉ định cận lâm sàng"; kết quả sẽ hiện ở đây khi có.</p>
      </div>
    );
  }
  return <ClinicalOrderResultsBlock items={items} onOpenProgress={onOpenProgress} />;
}

export function ClinicalOrderResultsBlock({ items, bare = false, onOpenProgress }: { items: ClinicalOrderItemView[]; bare?: boolean; onOpenProgress?: () => void }) {
  const canViewLab = useHasPermission('lab_result', 'read');
  const canViewImaging = useHasPermission('imaging_result', 'read');
  const [viewing, setViewing] = useState<{ group: ParaclinicalGroup; itemId: string } | null>(null);

  const rows = selectResultItems(items);

  function canView(group: ParaclinicalGroup): boolean {
    return group === 'lab' ? canViewLab : canViewImaging;
  }

  const columns: DataTableColumn<ClinicalOrderItemView>[] = [
    { key: 'code', header: 'Mã', align: 'center', nowrap: true, cell: (item) => <span className="font-semibold">{item.code ?? '—'}</span> },
    { key: 'name', header: 'Dịch vụ', widthClassName: 'w-[45%]', truncate: true, cell: (item) => item.name },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      nowrap: true,
      cell: (item) => {
        const status = resultStatusOf(item);
        return <StatusBadge tone={status.tone}>{status.label}</StatusBadge>;
      },
    },
    { key: 'returnedAt', header: 'Trả lúc', align: 'center', nowrap: true, cell: (item) => (item.resultReturnedAt ? formatShortDateTimeVn(item.resultReturnedAt) : '—') },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (item) => {
        const group = item.serviceKind ? groupOfServiceKind(item.serviceKind) : null;
        if (item.resultReturnedAt === null || group === null || !canView(group)) return <span className="text-slate-400">—</span>;
        return (
          <Button type="button" variant="secondary" className="px-3 py-1" onClick={() => setViewing({ group, itemId: item.id })}>
            Xem
          </Button>
        );
      },
    },
  ];

  return (
    <section className={bare ? 'overflow-hidden' : 'overflow-hidden rounded-lg border border-slate-200 bg-white'} aria-label="Kết quả cận lâm sàng của lượt khám">
      {!bare && (
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2">
          <h3 className="text-[13.5px] font-semibold text-slate-900">Kết quả cận lâm sàng của lượt khám</h3>
          {onOpenProgress && (
            <Button type="button" variant="secondary" className="flex-shrink-0 whitespace-nowrap" onClick={onOpenProgress}>
              <ChartLineUp size={15} weight="bold" aria-hidden="true" />
              Xem diễn biến
            </Button>
          )}
        </div>
      )}
      <DataTable bare ariaLabel="Kết quả cận lâm sàng của lượt khám" columns={columns} rows={rows} getRowKey={(item) => item.id} minWidth={640} />
      {viewing && <ParaclinicalResultViewDialog group={viewing.group} itemId={viewing.itemId} onClose={() => setViewing(null)} />}
    </section>
  );
}
