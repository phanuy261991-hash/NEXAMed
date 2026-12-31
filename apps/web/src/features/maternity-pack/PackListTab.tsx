import { useState } from 'react';
import { DownloadSimple, Printer } from '@phosphor-icons/react';
import type { ListMaternityPacksQuery, MaternityPackEndedFilter, MaternityPackListItem, MaternityPackTab } from '@nexamed/shared';
import { describeSaveError } from '../../shared/api/save-error';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { ListPrintView } from '../gyn-care/ListPrintView';
import { InputField } from '../obgyn-history/fields';
import { cancelMaternityPack, exportMaternityPacks, getMaternityPack } from './maternity-pack.api';
import { useMaternityPackAction, useMaternityPackListQuery } from './maternity-pack.queries';
import { ENDED_LABELS, PACK_COLUMNS, STAGE_VIEW, TAB_LABELS, moneyText, statusNote, type PackColumn } from './maternity-pack-view';
import { quoteFromDetail } from './pack-session';
import type { QuoteSheet } from './PackPrintViews';

const EMPTY: Record<MaternityPackTab, string> = { PENDING: 'Chưa có gói chờ thanh toán.', ACTIVE: 'Chưa có gói đang dùng.', ENDED: 'Chưa có gói đã kết thúc.' };
const ROW_BUTTON = 'px-3 py-1 text-[13px]';

function Cell({ column, pack }: { column: PackColumn; pack: MaternityPackListItem }) {
  const [main, sub] = column.header === 'Trạng thái' ? ['', statusNote(pack)] : column.text(pack).split('\n');
  return (
    <>
      {column.header === 'Trạng thái' ? <StatusBadge tone={STAGE_VIEW[pack.stage].tone}>{STAGE_VIEW[pack.stage].label}</StatusBadge> : <span className={column.header === 'Người mua' || column.header === 'Giá gói' ? 'font-semibold' : ''}>{main}</span>}
      {sub && <span className="mt-0.5 block text-[13px] text-slate-600">{sub}</span>}
    </>
  );
}

/** Ba danh sách gói của chi nhánh: chờ thanh toán, đang dùng, đã kết thúc. Xuất Excel và in cùng bộ cột với màn hình. */
export function PackListTab({ tab, onEdit, onView, onPrintQuote }: { tab: MaternityPackTab; onEdit: (id: string) => void; onView: (id: string, start: 'view' | 'refund') => void; onPrintQuote: (sheet: QuoteSheet) => void }) {
  const canSell = useHasPermission('maternity_pack', 'sell');
  const canRefund = useHasPermission('invoice', 'refund');
  const [q, setQ] = useState('');
  const [ended, setEnded] = useState<MaternityPackEndedFilter>('ALL');
  const debouncedQ = useDebouncedValue(q.trim(), 300);
  const query: ListMaternityPacksQuery = { tab, ended, ...(debouncedQ ? { q: debouncedQ } : {}) };
  const list = useMaternityPackListQuery(query);
  const [cancelTarget, setCancelTarget] = useState<MaternityPackListItem | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const action = useMaternityPackAction();
  const { job, print } = usePrintJob<MaternityPackListItem[]>();
  const items = list.data?.items ?? [];

  async function attempt(key: string, work: () => Promise<void>) {
    setBusy(key);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(describeSaveError(err));
    } finally {
      setBusy(null);
    }
  }

  const actions = (p: MaternityPackListItem) => {
    if (tab !== 'PENDING') {
      const refund = p.stage === 'NEED_REFUND' && canRefund;
      return (
        <Button type="button" variant="secondary" className={ROW_BUTTON} aria-label={`${refund ? 'Hoàn tiền' : 'Xem'} ${p.packNo}`} onClick={() => onView(p.id, refund ? 'refund' : 'view')}>
          {refund ? 'Hoàn tiền' : 'Xem'}
        </Button>
      );
    }
    return (
      <span className="inline-flex gap-1.5">
        {canSell && (
          <Button type="button" variant="secondary" className={ROW_BUTTON} aria-label={`Sửa ${p.packNo}`} onClick={() => onEdit(p.id)}>
            Sửa
          </Button>
        )}
        <Button type="button" variant="secondary" className={ROW_BUTTON} aria-label={`In ${p.packNo}`} loading={busy === p.id} onClick={() => void attempt(p.id, async () => onPrintQuote(quoteFromDetail(await getMaternityPack(p.id))))}>
          In
        </Button>
        {canSell && (
          <Button type="button" variant="dangerGhost" className={ROW_BUTTON} aria-label={`Huỷ ${p.packNo}`} onClick={() => setCancelTarget(p)}>
            Huỷ
          </Button>
        )}
      </span>
    );
  };
  const columns: DataTableColumn<MaternityPackListItem>[] = [
    ...PACK_COLUMNS[tab].map((c) => ({ key: c.header, header: c.header, align: c.align, nowrap: c.align !== undefined || c.header === 'Số phiếu', cell: (p: MaternityPackListItem) => <Cell column={c} pack={p} /> })),
    { key: 'actions', header: <span className="sr-only">Thao tác</span>, align: 'right', nowrap: true, cell: actions },
  ];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 pt-4">
      <div className="flex flex-wrap items-end gap-2.5">
        <InputField id="pack-list-q" className="w-full max-w-sm" label="Tìm số phiếu, tên, số điện thoại" value={q} onChange={setQ} />
        {tab === 'ENDED' && <SegmentedToggle<MaternityPackEndedFilter> ariaLabel="Tình trạng gói" value={ended} onChange={setEnded} items={(Object.keys(ENDED_LABELS) as MaternityPackEndedFilter[]).map((id) => ({ id, label: id === 'NEED_REFUND' && list.data ? `${ENDED_LABELS[id]} (${list.data.counts.needRefund})` : ENDED_LABELS[id] }))} />}
        <div className="ml-auto flex gap-2.5">
          <Button type="button" variant="secondary" loading={busy === 'export'} disabled={items.length === 0} onClick={() => void attempt('export', () => exportMaternityPacks(query))}>
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          <Button type="button" variant="secondary" disabled={items.length === 0} onClick={() => print(items)}>
            <Printer size={15} weight="bold" aria-hidden="true" />
            In
          </Button>
        </div>
      </div>
      {error && <ErrorBanner message={error} onRetry={() => setError(null)} />}
      {list.isError && <ErrorBanner message={describeSaveError(list.error)} onRetry={() => void list.refetch()} />}
      {list.isPending && <Skeleton className="h-64 w-full" />}
      {list.isSuccess && <DataTable ariaLabel={TAB_LABELS[tab]} columns={columns} rows={items} getRowKey={(p) => p.id} minWidth={980} empty={debouncedQ ? 'Không có gói khớp.' : EMPTY[tab]} />}
      {list.data?.truncated && <p className="text-[13px] text-slate-600">Đang hiện {items.length} gói đầu. Tìm theo tên hoặc số phiếu để thấy gói khác.</p>}
      {cancelTarget && (
        <ReasonConfirmDialog
          title="Huỷ gói thai sản"
          rows={[
            { label: 'Số phiếu', value: cancelTarget.packNo },
            { label: 'Người mua', value: cancelTarget.buyer.fullName },
            { label: 'Giá gói', value: moneyText(cancelTarget.totalAmount) },
          ]}
          note={cancelTarget.status === 'PENDING_PAYMENT' ? 'Phiếu chờ thu ở Thu ngân cũng huỷ theo.' : undefined}
          confirmLabel="Huỷ gói"
          confirmVariant="danger"
          onConfirm={(reason) => action.mutateAsync(() => cancelMaternityPack(cancelTarget.id, { version: cancelTarget.version, reason: reason.trim() }))}
          onDone={() => setCancelTarget(null)}
          onClose={() => setCancelTarget(null)}
        />
      )}
      {job && <ListPrintView key={job.key} landscape title="Gói thai sản" subtitle={tab === 'ENDED' && ended !== 'ALL' ? ENDED_LABELS[ended] : TAB_LABELS[tab]} head={PACK_COLUMNS[tab].map((c) => c.header)} rows={job.data.map((p) => PACK_COLUMNS[tab].map((c) => c.text(p)))} />}
    </div>
  );
}
