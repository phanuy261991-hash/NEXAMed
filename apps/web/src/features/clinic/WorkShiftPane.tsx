import { useMemo, useState } from 'react';
import { ArrowCounterClockwise, MagnifyingGlass, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import type { WorkShiftItem } from '@nexamed/shared';
import { useHasPermission } from '../auth/usePermission';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { Skeleton } from '../../shared/ui/Skeleton';
import { EmptyState } from '../../shared/ui/EmptyState';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { selectionColumn } from '../../shared/ui/selection-column';
import { SelectionToolbar } from '../../shared/ui/SelectionToolbar';
import { useRowSelection } from '../../shared/hooks/useRowSelection';
import { ACTION_CONFLICT_MESSAGE, describeSaveError, isConflictError } from '../../shared/api/save-error';
import { fetchOneFromList } from '../../shared/api/fetch-one-from-list';
import { useEditedRecordGuard } from '../../shared/hooks/useStaleRecordWatch';
import { listWorkShifts } from './clinic.api';
import { useCreateWorkShiftMutation, useUpdateWorkShiftMutation, useWorkShiftsQuery } from './clinic.queries';
import { WORK_SHIFT_COLOR_HEX, WorkShiftFormModal, type WorkShiftSubmitDto } from './WorkShiftFormModal';

const inputClassName =
  'w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

interface ModalState {
  mode: 'create' | 'edit';
  item?: WorkShiftItem;
}

/**
 * "Ca làm việc" (docs/DECISIONS.md #101) — danh mục mẫu ca RIÊNG theo phòng khám (bảng `work_shift`
 * tenant-scoped, KHÔNG dùng chung `reference_catalog`). Dùng làm mục con trong pill "Cấu hình
 * phòng khám" (`ClinicConfigPage.tsx`) — CRUD đúng khuôn `RoomPane.tsx` (PATCH kèm `isActive`+
 * `version`, không endpoint deactivate/reactivate riêng).
 */
export function WorkShiftPane() {
  const canManage = useHasPermission('clinic_config', 'update');

  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<ModalState | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<WorkShiftItem | null>(null);

  const query = useWorkShiftsQuery();
  const createMutation = useCreateWorkShiftMutation();
  const updateMutation = useUpdateWorkShiftMutation();

  const [actionError, setActionError] = useState<string | null>(null);
  const guard = useEditedRecordGuard({
    editing: modal?.mode === 'edit' ? modal.item : undefined,
    watchKey: 'work-shift',
    fetchLatest: (id) => fetchOneFromList(listWorkShifts, id),
    onFresh: (fresh) => setModal(fresh ? { mode: 'edit', item: fresh } : null),
    onReloaded: () => void query.refetch(),
  });

  /** Lỗi thao tác nhanh ở danh sách (Xoá/Khôi phục): xung đột phiên bản → báo rõ + tải lại danh sách; lỗi khác dùng câu thống nhất. */
  function handleActionError(err: unknown) {
    if (isConflictError(err)) {
      setActionError(ACTION_CONFLICT_MESSAGE);
      void query.refetch();
      return;
    }
    setActionError(describeSaveError(err));
  }

  const items = useMemo(() => {
    const all = query.data?.items ?? [];
    const q = search.trim().toLowerCase();
    if (q === '') return all;
    return all.filter((i) => i.name.toLowerCase().includes(q) || i.code.toLowerCase().includes(q));
  }, [query.data, search]);

  const itemIds = useMemo(() => items.map((i) => i.id), [items]);
  const rowSelection = useRowSelection(itemIds);

  // "Lưu và nhập tiếp" (.claude/docs/ui-guidelines.md mục 4.7) — đóng modal hay giữ để nhập tiếp
  // thuộc về form con (nó await Promise này), nơi này chỉ lo gửi request.
  async function handleSubmit(dto: WorkShiftSubmitDto) {
    if (modal?.mode === 'create') {
      await createMutation.mutateAsync(dto);
    } else if (modal?.item) {
      await updateMutation.mutateAsync({ id: modal.item.id, body: { ...dto, version: modal.item.version } });
    }
  }

  const columns: DataTableColumn<WorkShiftItem>[] = [
    selectionColumn(rowSelection, (i) => i.id, (i) => i.name),
    { key: 'code', header: 'Mã', align: 'center', nowrap: true, widthClassName: 'w-28', cell: (i) => <span className="font-semibold">{i.code}</span> },
    {
      key: 'name',
      header: 'Tên hiển thị',
      widthClassName: 'w-1/3',
      cell: (i) => (
        <span className="flex min-w-36 items-center gap-2">
          <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: WORK_SHIFT_COLOR_HEX[i.color] }} />
          {i.name}
          {!i.isActive && <StatusBadge tone="neutral">Đã ẩn</StatusBadge>}
        </span>
      ),
    },
    { key: 'start', header: 'Giờ bắt đầu', align: 'center', nowrap: true, widthClassName: 'w-32', cell: (i) => <span className="font-semibold tabular-nums text-blue-600">{i.startTime}</span> },
    { key: 'end', header: 'Giờ kết thúc', align: 'center', nowrap: true, widthClassName: 'w-32', cell: (i) => <span className="font-semibold tabular-nums text-blue-600">{i.endTime}</span> },
    { key: 'order', header: 'Thứ tự', align: 'right', nowrap: true, widthClassName: 'w-24', cell: (i) => i.sortOrder },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: 'Thao tác',
            align: 'right' as const,
            nowrap: true,
            widthClassName: 'w-32',
            cell: (i: WorkShiftItem) => (
              <div className="flex justify-end gap-1.5">
                {i.isActive ? (
                  <>
                    <RowActionButton icon={PencilSimple} label="Sửa" tone="primary" onClick={() => setModal({ mode: 'edit', item: i })} />
                    <RowActionButton icon={Trash} label="Xoá" tone="danger" onClick={() => setDeactivateTarget(i)} />
                  </>
                ) : (
                  <RowActionButton
                    icon={ArrowCounterClockwise}
                    label="Khôi phục"
                    tone="primary"
                    onClick={() => {
                      setActionError(null);
                      updateMutation.mutate({ id: i.id, body: { isActive: true, version: i.version } }, { onError: handleActionError });
                    }}
                  />
                )}
              </div>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex h-full flex-col">
      <p className="mb-4 text-xs text-slate-500">
        Tạo và quản lý danh sách ca làm việc mẫu (khung giờ bắt đầu - kết thúc) phục vụ việc đăng ký và phân công lịch làm việc cho nhân viên.
      </p>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-64">
          <MagnifyingGlass size={15} weight="regular" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã hoặc tên..."
            className={`${inputClassName} pl-8`}
            style={{ fontSize: '14px' }}
          />
        </div>
        {canManage && (
          <Button type="button" onClick={() => setModal({ mode: 'create' })}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Thêm mới
          </Button>
        )}
      </div>

      {actionError && <ErrorBanner message={actionError} />}
      {query.isError && <ErrorBanner error={query.error} message="Không tải được danh mục ca làm việc." onRetry={() => query.refetch()} />}

      {query.isLoading && (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      )}

      {query.isSuccess && items.length === 0 && (
        <EmptyState icon={MagnifyingGlass} title="Chưa có ca làm việc nào" description="Bấm “Thêm mới” để tạo mẫu ca đầu tiên." />
      )}

      {query.isSuccess && items.length > 0 && (
        <DataTable ariaLabel="Ca làm việc" fill columns={columns} rows={items} getRowKey={(i) => i.id} rowClassName={(i) => (i.isActive ? undefined : 'opacity-50')} />
      )}

      <SelectionToolbar count={rowSelection.selectedCount} onClear={rowSelection.clear} />

      {modal && (
        <WorkShiftFormModal
          key={modal.item ? `${modal.item.id}:${modal.item.version}` : 'new'}
          stale={guard.stale}
          onReload={guard.reload}
          mode={modal.mode}
          item={modal.item}
          submitting={createMutation.isPending || updateMutation.isPending}
          onCancel={() => setModal(null)}
          onSubmit={handleSubmit}
        />
      )}

      {deactivateTarget && (
        <ConfirmDialog
          icon={Trash}
          tone="danger"
          title="Xoá ca làm việc"
          rows={[{ label: 'Ca', value: deactivateTarget.name }]}
          note="Có thể khôi phục lại sau"
          onClose={() => setDeactivateTarget(null)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeactivateTarget(null)}>
                Huỷ
              </Button>
              <Button
                type="button"
                variant="danger"
                loading={updateMutation.isPending}
                onClick={() => {
                  setActionError(null);
                  updateMutation.mutate(
                    { id: deactivateTarget.id, body: { isActive: false, version: deactivateTarget.version } },
                    {
                      onSuccess: () => setDeactivateTarget(null),
                      onError: (err) => {
                        handleActionError(err);
                        setDeactivateTarget(null);
                      },
                    },
                  );
                }}
              >
                Xoá
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}
