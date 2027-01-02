import { useState } from 'react';
import { Eye, Plus, Tag } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';
import type { PriceListStatus } from '@nexamed/shared';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge, type StatusBadgeTone } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { useHasPermission } from '../auth/usePermission';
import { formatDateVn, PRICE_LIST_STATUS_META } from './pricing-labels';
import { PriceLookupPanel } from './PriceLookupPanel';
import { usePriceListsQuery } from './pricing.queries';

/** Một dòng của danh sách: bảng giá có thời hạn, hoặc dòng "Bảng giá chung" (không có `id`, không mở được). */
interface PriceListRow {
  id: string | null;
  code: string;
  name: string;
  note: string | null;
  from: string | null;
  to: string | null;
  priority: number;
  itemCount: number;
  badge: { tone: StatusBadgeTone; label: string };
}

type StatusFilter = PriceListStatus | 'ALL';

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'ACTIVE', label: 'Đang áp dụng' },
  { key: 'UPCOMING', label: 'Sắp áp dụng' },
  { key: 'EXPIRED', label: 'Đã hết hạn' },
  { key: 'STOPPED', label: 'Đã ngừng' },
];

/**
 * "Bảng giá" (`/admin/price-lists`, Cận lâm sàng GĐ2, docs/DECISIONS.md #212, mockup màn 10) — danh sách bảng giá có thời hạn kèm
 * dòng "Bảng giá chung" ảo (BG0000, ưu tiên 0) luôn ở đầu, và khung "Tra thử giá" bên phải. Bảng giá chung KHÔNG có bản ghi riêng:
 * nó là giá nhập trực tiếp trên từng mặt hàng nên mặt hàng mới tự có mặt, không bao giờ lệch hai nguồn giá.
 */
export function PriceListPage() {
  useBreadcrumb([{ label: 'Bảng giá' }]);
  const navigate = useNavigate();
  const canCreate = useHasPermission('price_list', 'create');
  const [filter, setFilter] = useState<StatusFilter>('ALL');
  const query = usePriceListsQuery({ status: filter === 'ALL' ? undefined : filter });
  const counts = query.data?.counts;
  const items = query.data?.items ?? [];
  const general = filter === 'ALL' ? query.data?.general : undefined;
  const rows: PriceListRow[] = [
    ...(general ? [{ id: null, code: general.code, name: general.name, note: 'Giá nhập trực tiếp trên dịch vụ, thuốc, vật tư', from: null, to: null, priority: general.priority, itemCount: general.itemCount, badge: { tone: 'info' as const, label: 'Mặc định' } }] : []),
    ...items.map((item) => ({ id: item.id, code: item.code, name: item.name, note: item.description, from: item.effectiveFrom, to: item.effectiveTo, priority: item.priority, itemCount: item.itemCount, badge: PRICE_LIST_STATUS_META[item.status] })),
  ];
  const columns: DataTableColumn<PriceListRow>[] = [
    { key: 'name', header: <div className="min-w-[180px]">Bảng giá</div>, widthClassName: 'w-full', cell: (row) => <TwoLineCell truncate={false} main={row.name} sub={[row.code, `${row.itemCount.toLocaleString('vi-VN')} mặt hàng`, row.note].filter(Boolean).join(' · ')} /> },
    {
      key: 'effective',
      header: 'Hiệu lực',
      nowrap: true,
      cell: (row) => (row.from && row.to ? <TwoLineCell truncate={false} strong={false} main={`Từ ${formatDateVn(row.from)}`} sub={`đến ${formatDateVn(row.to)}`} /> : 'Không thời hạn'),
    },
    { key: 'priority', header: 'Ưu tiên', align: 'right', nowrap: true, cell: (row) => row.priority },
    { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (row) => <StatusBadge tone={row.badge.tone}>{row.badge.label}</StatusBadge> },
    { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: (row) => row.id && <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => navigate(`/admin/price-lists/${row.id}`)} /> },
  ];

  const countOf = (key: StatusFilter) => (counts === undefined ? undefined : key === 'ALL' ? counts.all : counts[key]);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-6 pb-5 pt-4">
      <h1 className="sr-only">Bảng giá</h1>
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Lọc bảng giá theo trạng thái">
          {FILTERS.filter((f) => f.key !== 'STOPPED' || (counts?.STOPPED ?? 0) > 0 || filter === 'STOPPED').map((f) => {
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                onClick={() => setFilter(f.key)}
                aria-pressed={active}
                className={`rounded-full border px-3.5 py-1.5 text-[13px] font-semibold ${
                  active ? 'border-blue-600 bg-blue-600 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {f.label} {countOf(f.key) ?? ''}
              </button>
            );
          })}
        </div>
        {canCreate && (
          <Button type="button" className="flex-shrink-0 whitespace-nowrap" onClick={() => navigate('/admin/price-lists/new')}>
            <Plus size={15} weight="bold" aria-hidden="true" />
            Tạo bảng giá
          </Button>
        )}
      </div>

      <p className="flex-shrink-0 text-[13px] text-slate-600">
        Hệ thống ưu tiên áp dụng bảng giá có thời hạn theo chỉ số từ cao đến thấp. Khi hết hạn, giá sẽ tự động lùi về bảng giá có ưu tiên kế tiếp hoặc Bảng giá chung.
      </p>

      <div className="flex min-h-0 flex-1 gap-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {query.isError && <ErrorBanner error={query.error} message="Không tải được danh sách bảng giá." onRetry={() => query.refetch()} />}
          {query.isLoading && (
            <div className="space-y-2 rounded-lg border border-slate-300 bg-white p-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          )}
          {query.data && (
            <DataTable
              fill
              ariaLabel="Danh sách bảng giá"
              columns={columns}
              rows={rows}
              getRowKey={(row) => row.id ?? row.code}
              rowClassName={(row) => (row.id === null ? 'bg-slate-50' : undefined)}
              tail={
                items.length === 0 && (
                  <div className="p-6">
                    <EmptyState
                      icon={Tag}
                      title={filter === 'ALL' ? 'Chưa có bảng giá có thời hạn nào' : 'Không có bảng giá nào ở trạng thái này'}
                      description={
                        filter === 'ALL'
                          ? 'Tạo bảng giá để áp giá khuyến mại hoặc giá ưu đãi theo khoảng ngày. Chưa có bảng nào thì hệ thống dùng Bảng giá chung.'
                          : 'Chọn trạng thái khác để xem các bảng giá còn lại.'
                      }
                      action={
                        canCreate && filter === 'ALL' ? (
                          <Button type="button" onClick={() => navigate('/admin/price-lists/new')}>
                            <Plus size={15} weight="bold" aria-hidden="true" />
                            Tạo bảng giá
                          </Button>
                        ) : undefined
                      }
                    />
                  </div>
                )
              }
            />
          )}
        </div>

        <PriceLookupPanel />
      </div>
    </div>
  );
}
