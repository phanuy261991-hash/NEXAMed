import { useMemo, useState } from 'react';
import { DownloadSimple, Eye, MagnifyingGlass, PencilSimple, Pill, Plus, Trash, UploadSimple } from '@phosphor-icons/react';
import type { PregnancyDrugRuleItem, PregnancyDrugTier } from '@nexamed/shared';
import { fetchOneFromList } from '../../shared/api/fetch-one-from-list';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { foldText } from '../../shared/format/fold-text';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable } from '../../shared/ui/DataTable';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { AmberNote } from '../care-episode/EpisodeDialog';
import { LEVEL_COLUMNS } from './LevelBadge';
import { exportPregnancyDrugRules, listPregnancyDrugRules } from './pregnancy-drug.api';
import { useCreatePregnancyDrugRuleMutation, useDeletePregnancyDrugRuleMutation, usePregnancyDrugRulesQuery, useUpdatePregnancyDrugRuleMutation } from './pregnancy-drug.queries';
import { isPendingRule } from './pregnancy-drug-view';
import { PregnancyDrugApproveDialog } from './PregnancyDrugApproveDialog';
import { PregnancyDrugConfigCard } from './PregnancyDrugConfigCard';
import { PregnancyDrugFormModal } from './PregnancyDrugFormModal';
import { PregnancyDrugImportDialog } from './PregnancyDrugImportDialog';
import { PregnancyDrugViewDialog } from './PregnancyDrugViewDialog';

type TierFilter = 'all' | PregnancyDrugTier;
const TIER_FILTER_ITEMS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'DEFAULT', label: 'Mặc định' },
  { id: 'CLINIC', label: 'Phòng khám' },
] as const;

type DialogState = { kind: 'create' | 'approve' | 'import' } | { kind: 'edit' | 'view' | 'delete'; item: PregnancyDrugRuleItem };

/**
 * Danh mục "Thuốc cho thai phụ" (docs/DECISIONS.md #364), chung cả công ty. Quy tắc mặc định chỉ xem, duyệt xong mới áp dụng; quy tắc phòng khám thêm thì sửa, xoá tự do.
 * Xem cần `drug_interaction.read`; thêm, sửa, xoá, duyệt cần `drug_interaction.manage`; thẻ cấu hình cần `clinic_config.update`.
 */
export function PregnancyDrugPane() {
  const canManage = useHasPermission('drug_interaction', 'manage');
  const canConfigure = useHasPermission('clinic_config', 'update');
  const [search, setSearch] = useState('');
  const [tier, setTier] = useState<TierFilter>('all');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const query = usePregnancyDrugRulesQuery();
  const createMutation = useCreatePregnancyDrugRuleMutation();
  const updateMutation = useUpdatePregnancyDrugRuleMutation();
  const deleteMutation = useDeletePregnancyDrugRuleMutation();

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const pending = useMemo(() => items.filter(isPendingRule), [items]);
  const visible = useMemo(() => {
    const q = foldText(search);
    return items.filter((i) => (tier === 'all' || i.tier === tier) && (q === '' || foldText(`${i.label} ${i.names.join(' ')}`).includes(q)));
  }, [items, search, tier]);

  const close = () => setDialog(null);
  const editing = dialog?.kind === 'edit' ? dialog.item : undefined;
  const guard = useEditedRecordGuard({
    editing,
    watchKey: 'pregnancy-drug',
    fetchLatest: (id) => fetchOneFromList(listPregnancyDrugRules, id),
    onFresh: (fresh) => setDialog(fresh ? { kind: 'edit', item: fresh } : null),
    onReloaded: () => void query.refetch(),
  });

  function handleDelete(item: PregnancyDrugRuleItem) {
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
      await exportPregnancyDrugRules();
    } catch (err) {
      setActionError(describeSaveError(err));
    } finally {
      setExporting(false);
    }
  }

  const rowActions = (item: PregnancyDrugRuleItem) => (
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
      {canConfigure && <PregnancyDrugConfigCard />}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <MagnifyingGlass size={15} weight="bold" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo hoạt chất, nhóm"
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
      {query.isError && <ErrorBanner message="Không tải được danh mục thuốc cho thai phụ." onRetry={() => void query.refetch()} />}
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
      {query.isSuccess && items.length === 0 && <EmptyState icon={Pill} title="Chưa có quy tắc nào" description="Chưa có quy tắc thì tab Kê đơn không cảnh báo thuốc cho thai phụ." action={addButton} />}
      {query.isSuccess && items.length > 0 && visible.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Không có quy tắc nào khớp.</p>}
      {query.isSuccess && visible.length > 0 && (
        <DataTable
          fill
          minWidth={960}
          ariaLabel="Danh sách quy tắc thuốc cho thai phụ"
          rows={visible}
          getRowKey={(i) => i.id}
          columns={[
            {
              key: 'label',
              header: 'Hoạt chất, nhóm',
              cell: (i) => (
                <span className="inline-flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  {i.label}
                  {isPendingRule(i) && <StatusBadge tone="warning">Chờ duyệt</StatusBadge>}
                </span>
              ),
            },
            ...LEVEL_COLUMNS,
            { key: 'reason', header: 'Lý do', cell: (i) => i.reason ?? '' },
            { key: 'tier', header: 'Nguồn', nowrap: true, cell: (i) => (i.tier === 'DEFAULT' ? 'Mặc định' : 'Phòng khám') },
            { key: 'actions', header: 'Thao tác', align: 'right', nowrap: true, cell: rowActions },
          ]}
        />
      )}
      <p className="mt-3 text-xs text-slate-500">Quy tắc mặc định do NEXAMed cập nhật, chỉ xem. Quy tắc phòng khám thêm thì sửa, xoá tự do.</p>

      {(dialog?.kind === 'create' || editing) && (
        <PregnancyDrugFormModal
          key={editing ? `${editing.id}:${editing.version}` : 'new'}
          item={editing}
          stale={guard.stale}
          onReload={guard.reload}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={close}
          onSubmit={async (dto) => {
            if (editing) await updateMutation.mutateAsync({ id: editing.id, body: { ...dto, version: editing.version } });
            else await createMutation.mutateAsync(dto);
          }}
        />
      )}
      {dialog?.kind === 'view' && <PregnancyDrugViewDialog rule={dialog.item} onClose={close} />}
      {dialog?.kind === 'approve' && <PregnancyDrugApproveDialog rules={pending} onClose={close} />}
      {dialog?.kind === 'import' && <PregnancyDrugImportDialog onClose={close} />}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          icon={Trash}
          tone="danger"
          title="Xoá quy tắc"
          rows={[{ label: 'Hoạt chất, nhóm', value: dialog.item.label }]}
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
