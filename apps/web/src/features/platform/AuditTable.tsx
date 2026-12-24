import type { PlatformAuditEntry } from '@nexamed/shared';
import { formatDateTimeVn } from '../../shared/format/time';
import { DataTable } from '../../shared/ui/DataTable';
import { TwoLineCell } from '../../shared/ui/TwoLineCell';

/** Bảng nhật ký vận hành (dùng ở trang "Nhật ký vận hành" và cuối trang chi tiết công ty). `showTenant` hiện cột công ty bị tác động. */
export function AuditTable({ items, showTenant }: { items: PlatformAuditEntry[]; showTenant: boolean }) {
  if (items.length === 0) return <p className="px-4 py-4 text-sm font-medium text-slate-500">Chưa có thao tác nào.</p>;
  return (
    <DataTable
      bare
      ariaLabel="Nhật ký thao tác"
      rows={items}
      getRowKey={(item) => item.id}
      columns={[
        { key: 'time', header: 'Thời gian', align: 'center', nowrap: true, cell: (item) => <span className="tabular-nums">{formatDateTimeVn(item.occurredAt)}</span> },
        { key: 'operator', header: 'Người thực hiện', cell: (item) => item.operatorName ?? '—' },
        ...(showTenant ? [{ key: 'tenant', header: 'Công ty', cell: (item: PlatformAuditEntry) => item.targetTenantName ?? '—' }] : []),
        { key: 'action', header: 'Thao tác', cell: (item) => <TwoLineCell truncate={false} strong={false} main={item.actionLabel} sub={item.note ? `Lý do: ${item.note}` : null} /> },
      ]}
    />
  );
}
