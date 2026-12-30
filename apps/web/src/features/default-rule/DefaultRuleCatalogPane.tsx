import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { DownloadSimple, Eye, MagnifyingGlass, PencilSimple, Plus, Trash, UploadSimple, type Icon } from '@phosphor-icons/react';
import type { RuleTier } from '@nexamed/shared';
import { fetchOneFromList } from '../../shared/api/fetch-one-from-list';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { foldText } from '../../shared/format/fold-text';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { useHasPermission } from '../auth/usePermission';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { isPendingRule, tierLabel, type CatalogRule } from './default-rule-view';

type TierFilter = 'all' | RuleTier;
const TIER_FILTER_ITEMS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'DEFAULT', label: 'Mặc định' },
  { id: 'CLINIC', label: 'Phòng khám' },
] as const;

type DialogState<T> = { kind: 'create' | 'approve' | 'import' } | { kind: 'edit' | 'view' | 'delete'; item: T };

export interface RuleFormProps<T> {
  item: T | undefined;
  /** Người khác vừa lưu bản mới lúc hộp đang mở: khoá nút Lưu tới khi tải lại. */
  stale: boolean;
  onReload: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Khung danh mục có bộ quy tắc mặc định, chung cả công ty: tìm, lọc theo nguồn, Excel, dải chờ duyệt, bảng và các hộp thoại. Mỗi danh mục truyền cột, chữ và các hộp của mình.
 * Quy tắc mặc định chỉ xem, duyệt xong mới áp dụng; quy tắc phòng khám thêm thì sửa, xoá tự do. Xem cần `drug_interaction.read`; thêm, sửa, xoá, duyệt cần `drug_interaction.manage`.
 */
export function DefaultRuleCatalogPane<T extends CatalogRule>({
  watchKey,
  icon,
  header,
  text,
  query,
  fetchList,
  deleteMutation,
  exportRules,
  columns,
  searchTextOf,
  deleteRowsOf,
  renderForm,
  renderView,
  renderApprove,
  renderImport,
}: {
  watchKey: string;
  icon: Icon;
  /** Phần đứng trên thanh tìm kiếm: thẻ cấu hình hoặc dải thông tin. */
  header?: ReactNode;
  text: { searchPlaceholder: string; loadError: string; emptyDescription: string; tableLabel: string };
  query: { data?: { items: T[] }; isLoading: boolean; isError: boolean; isSuccess: boolean; refetch: () => unknown };
  fetchList: () => Promise<{ items: T[] }>;
  deleteMutation: { mutate: (input: { id: string; version: number }, options: { onSuccess: () => void; onError: (err: Error) => void }) => void; isPending: boolean };
  exportRules: () => Promise<unknown>;
  /** Các cột nội dung, trước cột Nguồn và Thao tác. */
  columns: DataTableColumn<T>[];
  searchTextOf: (rule: T) => string;
  deleteRowsOf: (rule: T) => { label: string; value: string }[];
  renderForm: (props: RuleFormProps<T>) => ReactNode;
  renderView: (rule: T, onClose: () => void) => ReactNode;
  renderApprove: (pending: T[], onClose: () => void) => ReactNode;
  renderImport: (onClose: () => void) => ReactNode;
}) {
  const canManage = useHasPermission('drug_interaction', 'manage');
  const [search, setSearch] = useState('');
  const [tier, setTier] = useState<TierFilter>('all');
  const [dialog, setDialog] = useState<DialogState<T> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const pending = useMemo(() => items.filter(isPendingRule), [items]);
  const visible = useMemo(() => {
    const q = foldText(search);
    return items.filter((i) => (tier === 'all' || i.tier === tier) && (q === '' || foldText(searchTextOf(i)).includes(q)));
  }, [items, search, tier, searchTextOf]);

  const close = () => setDialog(null);
  const editing = dialog?.kind === 'edit' ? dialog.item : undefined;
  const guard = useEditedRecordGuard({
    editing,
    watchKey,
    fetchLatest: (id) => fetchOneFromList(fetchList, id),
    onFresh: (fresh) => setDialog(fresh ? { kind: 'edit', item: fresh } : null),
    onReloaded: () => void query.refetch(),
  });

  function handleDelete(item: T) {
    setActionError(null);
    deleteMutation.mutate(
      { id: item.id, version: item.version },
      {
        onSuccess: close,
        onError: (err) => {
          close();
          const conflict = isConflictError(err);
          setActionError(conflict ? ACTION_CONFLICT_MESSAGE : describeSaveError(err));
          if (conflict) void query.refetch();
        },
      },
    );
  }

  async function handleExport() {
    setActionError(null);
    setExporting(true);
    try {
      await exportRules();
    } catch (err) {
      setActionError(describeSaveError(err));
    } finally {
      setExporting(false);
    }
  }

  const rowActions = (item: T) => (
    <div className="flex justify-end gap-1.5">
      {canManage && item.tier === 'CLINIC' ? (
        <>
          <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setDialog({ kind: 'edit', item })} />
          <RowActionButton icon={Trash} label="Xoá" tone="danger" onClick={() => setDialog({ kind: 'delete', item })} />
        </>
      ) : (
        <RowActionButton icon={Eye} label="Xem" tone="neutral" onClick={() => setDialog({ kind: 'view', item })} />
      )}
    </div>
  );

  const addButton = canManage ? (
    <Button type="button" onClick={() => setDialog({ kind: 'create' })}>
      <Plus size={16} weight="bold" aria-hidden="true" />
      Thêm quy tắc
    </Button>
  ) : undefined;

  return (
    <div className="flex h-full min-h-[720px] flex-col">
      {header}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <MagnifyingGlass size={15} weight="bold" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={text.searchPlaceholder}
              aria-label="Tìm quy tắc"
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <SegmentedToggle items={TIER_FILTER_ITEMS} value={tier} onChange={setTier} ariaLabel="Lọc theo nguồn" />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" variant="secondary" loading={exporting} onClick={() => void handleExport()}>
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          {canManage && (
            <Button type="button" variant="secondary" onClick={() => setDialog({ kind: 'import' })}>
              <UploadSimple size={15} weight="bold" aria-hidden="true" />
              Nhập Excel
            </Button>
          )}
          {addButton}
        </div>
      </div>

      {actionError && (
        <div className="mb-3">
          <ErrorBanner message={actionError} />
        </div>
      )}
      {query.isError && <ErrorBanner message={text.loadError} onRetry={() => void query.refetch()} />}
      {canManage && pending.length > 0 && (
        <div className="mb-4">
          <AmberNote
            action={
              <Button type="button" variant="secondary" className="shrink-0 px-3 py-1 text-xs" onClick={() => setDialog({ kind: 'approve' })}>
                Xem và duyệt
              </Button>
            }
          >
            Còn {pending.length} quy tắc mặc định chờ duyệt.
          </AmberNote>
        </div>
      )}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}
      {query.isSuccess && items.length === 0 && <EmptyState icon={icon} title="Chưa có quy tắc nào" description={text.emptyDescription} action={addButton} />}
      {query.isSuccess && items.length > 0 && visible.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Không có quy tắc nào khớp.</p>}
      {query.isSuccess && visible.length > 0 && (
        <DataTable
          fill
          minWidth={960}
          ariaLabel={text.tableLabel}
          rows={visible}
          getRowKey={(i) => i.id}
          columns={[
            ...columns,
            { key: 'tier', header: 'Nguồn', nowrap: true, cell: (i) => tierLabel(i.tier) },
            { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: rowActions },
          ]}
        />
      )}
      <p className="mt-3 text-xs text-slate-500">Quy tắc mặc định do NEXAMed cập nhật, chỉ xem. Quy tắc phòng khám thêm thì sửa, xoá tự do.</p>

      {(dialog?.kind === 'create' || editing) && <Fragment key={editing ? `${editing.id}:${editing.version}` : 'new'}>{renderForm({ item: editing, stale: guard.stale, onReload: guard.reload, onCancel: close })}</Fragment>}
      {dialog?.kind === 'view' && renderView(dialog.item, close)}
      {dialog?.kind === 'approve' && renderApprove(pending, close)}
      {dialog?.kind === 'import' && renderImport(close)}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          icon={Trash}
          tone="danger"
          title="Xoá quy tắc"
          rows={deleteRowsOf(dialog.item)}
          note="Xoá rồi thì không còn cảnh báo ở tab Kê đơn"
          onClose={close}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={close}>
                Huỷ
              </Button>
              <Button type="button" variant="danger" loading={deleteMutation.isPending} onClick={() => handleDelete(dialog.item)}>
                Xoá quy tắc
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
