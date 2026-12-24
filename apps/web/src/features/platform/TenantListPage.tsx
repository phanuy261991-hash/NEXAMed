import { useEffect, useState } from 'react';
import { Buildings, CalendarPlus, CheckCircle, PauseCircle, Plus } from '@phosphor-icons/react';
import { useNavigate } from 'react-router-dom';
import { formatDateTimeVn } from '../../shared/format/time';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatCardRow } from '../../shared/ui/StatCard';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { formatDateVn, loginHostOf } from './platform-format';
import { useTenantsQuery } from './platform.queries';

type StatusFilter = 'all' | 'active' | 'suspended';

const STATUS_ITEMS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'active', label: 'Đang hoạt động' },
  { id: 'suspended', label: 'Tạm ngưng' },
] as const;


/** Danh sách công ty khách hàng của khu quản trị nền tảng (docs/DECISIONS.md #237) — dải số đếm, tìm theo tên/mã/người liên hệ, lọc trạng thái. Chỉ số đếm vận hành, không có dữ liệu bệnh nhân. */
export function TenantListPage() {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [debouncedQ, setDebouncedQ] = useState('');
  const [status, setStatus] = useState<StatusFilter>('all');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(q), 300);
    return () => clearTimeout(timer);
  }, [q]);

  const query = useTenantsQuery({ q: debouncedQ, status });
  const data = query.data;

  const columns: DataTableColumn<NonNullable<typeof data>['items'][number]>[] = [
    { key: 'name', header: 'Công ty', cell: (tenant) => <TwoLineCell truncate={false} main={tenant.name} sub={`Mã ${tenant.code ?? '—'} · từ ${formatDateVn(tenant.createdAt)}`} /> },
    { key: 'host', header: 'Tên miền phụ', cell: (tenant) => <span className="font-semibold text-blue-700">{loginHostOf(tenant.loginUrl) ?? '—'}</span> },
    { key: 'contact', header: 'Liên hệ', cell: (tenant) => <TwoLineCell truncate={false} strong={false} main={tenant.contactName ?? '—'} sub={tenant.contactPhone} /> },
    {
      key: 'status',
      header: 'Trạng thái',
      align: 'center',
      nowrap: true,
      cell: (tenant) => <StatusBadge tone={tenant.status === 'active' ? 'success' : 'neutral'}>{tenant.status === 'active' ? 'Đang hoạt động' : 'Tạm ngưng'}</StatusBadge>,
    },
    { key: 'size', header: 'Quy mô', nowrap: true, cell: (tenant) => <TwoLineCell truncate={false} strong={false} main={`${tenant.activeUserCount} tài khoản`} sub={`${tenant.branchCount} chi nhánh`} /> },
    { key: 'lastLogin', header: 'Đăng nhập gần nhất', align: 'center', nowrap: true, cell: (tenant) => <span className="tabular-nums">{tenant.lastLoginAt ? formatDateTimeVn(tenant.lastLoginAt) : '—'}</span> },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (tenant) => (
        <Button
          type="button"
          variant="secondary"
          className="px-3 py-1"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/tenants/${tenant.id}`);
          }}
        >
          Xem
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="tenant-search" className="mb-1 block text-sm font-semibold text-slate-800">
              Tìm công ty
            </label>
            <input
              id="tenant-search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tên, mã hoặc người liên hệ"
              className="w-72 rounded-md border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <div>
            <span className="mb-1 block text-sm font-semibold text-slate-800">Trạng thái</span>
            <SegmentedToggle items={STATUS_ITEMS} value={status} onChange={setStatus} ariaLabel="Lọc theo trạng thái công ty" />
          </div>
        </div>
        <Button type="button" onClick={() => navigate('/tenants/new')}>
          <Plus size={16} weight="bold" aria-hidden="true" />
          Thêm công ty
        </Button>
      </div>

      {data && (
        <StatCardRow
          items={[
            { icon: Buildings, tone: 'slate', label: 'Tổng công ty', value: String(data.stats.total) },
            { icon: CheckCircle, tone: 'emerald', label: 'Đang hoạt động', value: String(data.stats.active) },
            { icon: PauseCircle, tone: 'rose', label: 'Tạm ngưng', value: String(data.stats.suspended) },
            { icon: CalendarPlus, tone: 'blue', label: 'Tạo trong 30 ngày', value: String(data.stats.createdLast30Days) },
          ]}
        />
      )}

      {query.isPending ? (
        <Skeleton className="h-64 w-full" />
      ) : query.isError ? (
        <ErrorBanner message="Không tải được danh sách công ty." onRetry={() => void query.refetch()} />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon={Buildings}
          title="Không có công ty nào khớp"
          description={debouncedQ || status !== 'all' ? 'Đổi từ khoá hoặc bộ lọc trạng thái.' : 'Chưa có công ty nào. Bấm "Thêm công ty" để tạo công ty đầu tiên.'}
        />
      ) : (
        <DataTable ariaLabel="Danh sách công ty" columns={columns} rows={data?.items ?? []} getRowKey={(tenant) => tenant.id} onRowClick={(tenant) => navigate(`/tenants/${tenant.id}`)} minWidth={900} />
      )}
    </div>
  );
}
