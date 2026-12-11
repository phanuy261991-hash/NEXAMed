import { useMemo, useState } from 'react';
import { ArrowCounterClockwise, DownloadSimple, MagnifyingGlass, PencilSimple, Pill, Plus, Prohibit, Trash, UploadSimple } from '@phosphor-icons/react';
import type { DrugInteractionItem, DrugInteractionSide } from '@nexamed/shared';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { fetchOneFromList } from '../../shared/api/fetch-one-from-list';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { exportDrugInteractions, listDrugInteractions } from './drug-interaction.api';
import {
  useCreateDrugInteractionMutation,
  useDeleteDrugInteractionMutation,
  useDisableDrugInteractionMutation,
  useDrugInteractionsQuery,
  useEnableDrugInteractionMutation,
  useUpdateDrugInteractionMutation,
} from './drug-interaction.queries';
import { DrugInteractionFormModal } from './DrugInteractionFormModal';
import { DrugInteractionImportDialog } from './DrugInteractionImportDialog';
import { InteractionConfigCard } from './InteractionConfigCard';

type SourceFilter = 'all' | 'BYT' | 'CLINIC';
const SOURCE_FILTER_ITEMS = [
  { id: 'all', label: 'Tất cả' },
  { id: 'BYT', label: 'Bộ Y tế' },
  { id: 'CLINIC', label: 'Phòng khám' },
] as const;

/** Tìm không phân biệt hoa thường và dấu tiếng Việt (web không import giá trị `stripVietnameseDiacritics` từ `@nexamed/core`, #073). */
function normalizeForSearch(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd');
}

function sideSearchText(side: DrugInteractionSide): string {
  return `${side.label} ${side.names.join(' ')}`;
}

interface ModalState {
  mode: 'create' | 'edit';
  item?: DrugInteractionItem;
}

function SideLabel({ side, muted }: { side: DrugInteractionSide; muted: boolean }) {
  const isGroup = side.groupCodes.length > 0 && side.names.length === 0;
  return (
    <span className={muted ? 'text-slate-400' : 'text-slate-900'}>
      {side.label}
      {isGroup && <span className="ml-1.5 rounded bg-slate-200 px-1.5 py-px text-[11px] font-semibold text-slate-700">nhóm</span>}
    </span>
  );
}

function SeverityBadge({ item }: { item: DrugInteractionItem }) {
  if (!item.isActive) return <StatusBadge tone="neutral">Đã tắt</StatusBadge>;
  return item.severity === 'CONTRAINDICATED' ? <StatusBadge tone="danger">Chống chỉ định</StatusBadge> : <StatusBadge tone="warning">Thận trọng</StatusBadge>;
}

/**
 * Danh mục "Tương tác thuốc" (pill của "Danh mục Chuyên môn", docs/DECISIONS.md #338). Hai tầng: cặp "Bộ Y tế" (QĐ 5948, phòng khám chỉ tạm tắt/bật lại kèm lý do) và cặp "Phòng khám tự thêm" (sửa/xoá tự do).
 * Dữ liệu chung cả công ty. Xem cần `drug_interaction.read`; thêm/sửa/xoá/tạm tắt cần `drug_interaction.manage`; khung cấu hình ở đầu màn cần `clinic_config.update`.
 */
export function DrugInteractionPane() {
  const canManage = useHasPermission('drug_interaction', 'manage');
  const canConfigure = useHasPermission('clinic_config', 'update');
  const [search, setSearch] = useState('');
  const [source, setSource] = useState<SourceFilter>('all');
  const [modal, setModal] = useState<ModalState | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DrugInteractionItem | null>(null);
  const [disableTarget, setDisableTarget] = useState<DrugInteractionItem | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exporting, setExporting] = useState(false);

  const query = useDrugInteractionsQuery();
  const createMutation = useCreateDrugInteractionMutation();
  const updateMutation = useUpdateDrugInteractionMutation();
  const deleteMutation = useDeleteDrugInteractionMutation();
  const disableMutation = useDisableDrugInteractionMutation();
  const enableMutation = useEnableDrugInteractionMutation();

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const visible = useMemo(() => {
    const q = normalizeForSearch(search.trim());
    return items.filter((i) => (source === 'all' || i.tier === source) && (q === '' || normalizeForSearch(`${sideSearchText(i.a)} ${sideSearchText(i.b)}`).includes(q)));
  }, [items, search, source]);

  const guard = useEditedRecordGuard({
    editing: modal?.mode === 'edit' ? modal.item : undefined,
    watchKey: 'drug-interaction',
    fetchLatest: (id) => fetchOneFromList(listDrugInteractions, id),
    onFresh: (fresh) => setModal(fresh ? { mode: 'edit', item: fresh } : null),
    onReloaded: () => void query.refetch(),
  });

  /** Lỗi thao tác nhanh ở danh sách: xung đột phiên bản → báo rõ + tải lại danh sách; lỗi khác dùng câu thống nhất. */
  function handleActionError(err: unknown) {
    setDeleteTarget(null);
    if (isConflictError(err)) {
      setActionError(ACTION_CONFLICT_MESSAGE);
      void query.refetch();
      return;
    }
    setActionError(describeSaveError(err));
  }

  function handleEnable(item: DrugInteractionItem) {
    setActionError(null);
    enableMutation.mutate({ id: item.id, version: item.version }, { onError: handleActionError });
  }

  function handleDelete(item: DrugInteractionItem) {
    setActionError(null);
    deleteMutation.mutate({ id: item.id, version: item.version }, { onSuccess: () => setDeleteTarget(null), onError: handleActionError });
  }

  /** "Xuất Excel" — tải toàn bộ cặp (cả cặp Bộ Y tế và cặp đã tắt), không theo bộ lọc đang chọn. Lỗi giữ nguyên dữ liệu màn hình, báo ở khung lỗi phía trên bảng. */
  async function handleExport() {
    setActionError(null);
    setExporting(true);
    try {
      await exportDrugInteractions();
    } catch (err) {
      setActionError(describeSaveError(err));
    } finally {
      setExporting(false);
    }
  }

  const openCreate = () => setModal({ mode: 'create' });
  const addButton = canManage ? (
    <Button type="button" onClick={openCreate}>
      <Plus size={16} weight="bold" aria-hidden="true" />
      Thêm cặp
    </Button>
  ) : undefined;

  return (
    <div className="flex h-full flex-col">
      {canConfigure && <InteractionConfigCard />}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <MagnifyingGlass size={15} weight="bold" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo hoạt chất, nhóm…"
              aria-label="Tìm cặp tương tác"
              className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <SegmentedToggle items={SOURCE_FILTER_ITEMS} value={source} onChange={setSource} ariaLabel="Lọc theo nguồn" />
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button type="button" variant="secondary" loading={exporting} onClick={() => void handleExport()}>
            <DownloadSimple size={15} weight="bold" aria-hidden="true" />
            Xuất Excel
          </Button>
          {canManage && (
            <Button type="button" variant="secondary" onClick={() => setImportOpen(true)}>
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
      {query.isError && <ErrorBanner message="Không tải được danh mục tương tác thuốc." onRetry={() => void query.refetch()} />}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}

      {query.isSuccess && items.length === 0 && (
        <EmptyState icon={Pill} title="Chưa có cặp tương tác nào" description="Thêm cặp phòng khám tự đặt, hoặc đợi cập nhật dữ liệu Bộ Y tế." action={addButton} />
      )}
      {query.isSuccess && items.length > 0 && visible.length === 0 && <p className="py-10 text-center text-sm text-slate-500">Không có cặp nào khớp.</p>}

      {query.isSuccess && visible.length > 0 && (
        <div className="min-h-0 flex-1 overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="scroll-hover h-full overflow-auto">
            <table className="w-full min-w-[640px] border-collapse text-sm">
              <thead className="sticky top-0 z-10">
                <tr className="border-b-2 border-blue-600 bg-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-800">
                  <th className="px-4 py-2.5 text-center">Bên thứ nhất</th>
                  <th className="px-4 py-2.5 text-center">Bên thứ hai</th>
                  <th className="w-36 px-4 py-2.5 text-center">Mức</th>
                  <th className="w-44 px-4 py-2.5 text-center">Nguồn</th>
                  {canManage && <th className="w-28 px-4 py-2.5 text-center">Thao tác</th>}
                </tr>
              </thead>
              <tbody>
                {visible.map((i) => (
                  <tr key={i.id} className="border-b border-slate-200 last:border-0">
                    <td className="px-4 py-2.5 text-left font-medium">
                      <SideLabel side={i.a} muted={!i.isActive} />
                    </td>
                    <td className="px-4 py-2.5 text-left font-medium">
                      <SideLabel side={i.b} muted={!i.isActive} />
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      <SeverityBadge item={i} />
                    </td>
                    <td className={`px-4 py-2.5 text-left ${i.isActive ? 'text-slate-700' : 'text-slate-400'}`} title={i.disabledReason ? `Lý do tạm tắt: ${i.disabledReason}` : undefined}>
                      {i.tier === 'BYT' ? 'Bộ Y tế · QĐ 5948' : 'Phòng khám tự thêm'}
                    </td>
                    {canManage && (
                      <td className="px-4 py-2.5 text-center">
                        <div className="flex flex-nowrap items-center justify-center gap-1.5">
                          {i.tier === 'BYT' ? (
                            i.isActive ? (
                              <RowActionButton icon={Prohibit} label="Tạm tắt" tone="danger" onClick={() => setDisableTarget(i)} />
                            ) : (
                              <RowActionButton icon={ArrowCounterClockwise} label="Bật lại" tone="primary" disabled={enableMutation.isPending} onClick={() => handleEnable(i)} />
                            )
                          ) : (
                            <>
                              <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setModal({ mode: 'edit', item: i })} />
                              <RowActionButton icon={Trash} label="Xoá" tone="danger" onClick={() => setDeleteTarget(i)} />
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <p className="mt-3 text-xs text-slate-500">Cặp &quot;Bộ Y tế&quot; do NEXAMed cập nhật theo quy định, phòng khám chỉ tạm tắt được. Cặp &quot;Phòng khám tự thêm&quot; sửa và xoá tự do.</p>

      {modal && (
        <DrugInteractionFormModal
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          mode={modal.mode}
          item={modal.item}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={async (dto) => {
            if (modal.mode === 'create') await createMutation.mutateAsync(dto);
            else if (modal.item) await updateMutation.mutateAsync({ id: modal.item.id, body: { ...dto, version: modal.item.version } });
          }}
        />
      )}

      {importOpen && <DrugInteractionImportDialog onClose={() => setImportOpen(false)} />}

      {deleteTarget && (
        <ConfirmDialog
          icon={Trash}
          tone="danger"
          title="Xoá cặp tương tác"
          rows={[{ label: 'Cặp', value: `${deleteTarget.a.label} + ${deleteTarget.b.label}` }]}
          note="Cặp bị xoá thì không còn cảnh báo ở tab Kê đơn"
          onClose={() => setDeleteTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeleteTarget(null)}>
                Huỷ
              </Button>
              <Button type="button" variant="danger" loading={deleteMutation.isPending} onClick={() => handleDelete(deleteTarget)}>
                Xoá cặp
              </Button>
            </>
          }
        />
      )}

      {disableTarget && (
        <ReasonConfirmDialog
          title="Tạm tắt cặp"
          rows={[{ label: 'Cặp', value: `${disableTarget.a.label} + ${disableTarget.b.label}` }]}
          note="Ghi vào nhật ký. Cặp tắt thì không báo ở tab Kê đơn."
          confirmLabel="Tạm tắt"
          confirmVariant="danger"
          onConfirm={(reason) => disableMutation.mutateAsync({ id: disableTarget.id, body: { version: disableTarget.version, reason: reason.trim() } })}
          onDone={() => setDisableTarget(null)}
          onClose={() => setDisableTarget(null)}
        />
      )}
    </div>
  );
}
