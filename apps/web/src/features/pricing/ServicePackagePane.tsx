import { useState } from 'react';
import { Eye, MagnifyingGlass, Package, PencilSimple, Plus } from '@phosphor-icons/react';
import type { ServicePackageSummary } from '@nexamed/shared';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { formatVnd } from '../../shared/format/currency';
import { useHasPermission } from '../auth/usePermission';
import { formatDateVn, PRICE_LIST_STATUS_META, SERVICE_PACKAGE_PRICING_MODE_LABELS } from './pricing-labels';
import { useServicePackagesQuery } from './pricing.queries';
import { ServicePackageFormDialog } from './ServicePackageFormDialog';

type DialogState = { mode: 'create' } | { mode: 'view' | 'edit'; id: string } | null;

/**
 * Pill "Gói dịch vụ" của "Danh mục Cận lâm sàng" (Cận lâm sàng GĐ2, docs/DECISIONS.md #212, mockup màn 4). Danh sách gói kèm kiểu
 * giá, số dịch vụ, giá gói, tổng giá lẻ và hiệu lực. GĐ2 chỉ quản lý danh mục gói — đưa gói vào chỉ định/hoá đơn là việc của GĐ3.
 */
export function ServicePackagePane() {
  const canCreate = useHasPermission('service_package', 'create');
  const canUpdate = useHasPermission('service_package', 'update');
  const [searchText, setSearchText] = useState('');
  const search = useDebouncedValue(searchText.trim(), 300);
  const [dialog, setDialog] = useState<DialogState>(null);

  const query = useServicePackagesQuery({ search: search === '' ? undefined : search, includeInactive: true });
  const items = query.data?.items ?? [];

  const columns: DataTableColumn<ServicePackageSummary>[] = [
    { key: 'name', header: 'Gói dịch vụ', widthClassName: 'w-full', cell: (item) => <TwoLineCell truncate={false} main={item.name} sub={`${item.code} · ${item.itemCount} dịch vụ`} /> },
    { key: 'mode', header: 'Cách tính giá', cell: (item) => <div className="w-32">{SERVICE_PACKAGE_PRICING_MODE_LABELS[item.pricingMode]}</div> },
    { key: 'price', header: 'Giá gói', align: 'right', nowrap: true, cell: (item) => (item.price === null ? <span className="text-slate-500">—</span> : <span className="font-semibold">{formatVnd(item.price)}</span>) },
    {
      key: 'retail',
      header: 'Tổng giá lẻ',
      align: 'right',
      nowrap: true,
      cell: (item) => <TwoLineCell truncate={false} strong={false} main={formatVnd(item.retailTotal)} sub={item.unpricedItemCount > 0 ? <span className="text-amber-700">{item.unpricedItemCount} chưa có giá</span> : null} />,
    },
    {
      key: 'effective',
      header: 'Hiệu lực',
      nowrap: true,
      cell: (item) => <TwoLineCell truncate={false} strong={false} main={`Từ ${formatDateVn(item.effectiveFrom)}`} sub={item.effectiveTo ? `đến ${formatDateVn(item.effectiveTo)}` : 'không giới hạn'} />,
    },
    { key: 'status', header: 'Trạng thái', align: 'center', nowrap: true, cell: (item) => <StatusBadge tone={PRICE_LIST_STATUS_META[item.status].tone}>{PRICE_LIST_STATUS_META[item.status].label}</StatusBadge> },
    {
      key: 'actions',
      header: 'Thao tác',
      align: 'right',
      nowrap: true,
      cell: (item) => (
        <span className="inline-flex items-center justify-end gap-1.5">
          <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => setDialog({ mode: 'view', id: item.id })} />
          {canUpdate && <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setDialog({ mode: 'edit', id: item.id })} />}
        </span>
      ),
    },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1">
          <MagnifyingGlass size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            aria-label="Tìm gói dịch vụ"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Tìm theo mã hoặc tên gói…"
            className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
          />
        </div>
        {canCreate && (
          <Button type="button" onClick={() => setDialog({ mode: 'create' })}>
            <Plus size={15} weight="bold" aria-hidden="true" />
            Thêm gói dịch vụ
          </Button>
        )}
      </div>

      {query.isError && <ErrorBanner error={query.error} message="Không tải được danh sách gói dịch vụ." onRetry={() => query.refetch()} />}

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
          ariaLabel="Danh sách gói dịch vụ"
          columns={columns}
          rows={items}
          getRowKey={(item) => item.id}
          minWidth={900}
          empty={
            <EmptyState
              icon={Package}
              title={search !== '' ? 'Không tìm thấy gói nào' : 'Chưa có gói dịch vụ nào'}
              description={search !== '' ? 'Thử từ khoá khác.' : 'Gộp Dịch vụ khám và Dịch vụ kỹ thuật thành một gói giá để bác sĩ chỉ định nhanh.'}
              action={
                canCreate && search === '' ? (
                  <Button type="button" onClick={() => setDialog({ mode: 'create' })}>
                    <Plus size={15} weight="bold" aria-hidden="true" />
                    Thêm gói dịch vụ
                  </Button>
                ) : undefined
              }
            />
          }
          bottomBar={items.length > 0 && <div className="flex-shrink-0 border-t border-slate-200 px-4 py-2 text-center text-xs text-slate-500">{items.length} gói dịch vụ</div>}
        />
      )}

      {dialog && (
        <ServicePackageFormDialog
          key={dialog.mode === 'create' ? 'new' : `${dialog.mode}-${dialog.id}`}
          mode={dialog.mode}
          packageId={dialog.mode === 'create' ? null : dialog.id}
          onClose={() => setDialog(null)}
          onSwitchToEdit={(id) => setDialog({ mode: 'edit', id })}
        />
      )}
    </div>
  );
}
