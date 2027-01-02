import { useState } from 'react';
import { Lock, Plus, Trash } from '@phosphor-icons/react';
import type { RestrictedIcd10Item } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { Icd10SearchPicker } from '../../shared/ui/Icd10SearchPicker';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { useHasPermission } from '../auth/usePermission';
import { GynDialog } from '../gyn-care/GynDialog';
import { useAddRestrictedIcd10Mutation, useRemoveRestrictedIcd10Mutation, useRestrictedIcd10Query } from './icd10.queries';

const SOURCE_GROUP: Record<RestrictedIcd10Item['source'], string> = { HIV: 'HIV', STI: 'Bệnh lây qua đường tình dục', ABORTION: 'Phá thai', CLINIC: 'Khác' };

/** Danh mục "Mã bệnh hạn chế xem" (docs/DECISIONS.md #373): mã đi kèm phần mềm không bỏ được, phòng khám thêm mã khác. Chung cả công ty. */
export function RestrictedIcd10Pane() {
  const canManage = useHasPermission('reference_catalog', 'manage');
  const query = useRestrictedIcd10Query();
  const { flashVisible, triggerFlash } = useSaveFlash();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<RestrictedIcd10Item | null>(null);
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được danh mục mã bệnh hạn chế xem." onRetry={() => void query.refetch()} />;
  if (!query.data) return <Skeleton className="h-80 w-full rounded-lg" />;

  const columns: DataTableColumn<RestrictedIcd10Item>[] = [
    { key: 'code', header: 'Mã', nowrap: true, cell: (r) => <span className="font-semibold tabular-nums">{r.code}</span> },
    { key: 'name', header: 'Tên bệnh', cell: (r) => r.name },
    { key: 'group', header: 'Nhóm', nowrap: true, cell: (r) => SOURCE_GROUP[r.source] },
    { key: 'source', header: 'Nguồn', nowrap: true, cell: (r) => <StatusBadge tone={r.id === null ? 'info' : 'dark'}>{r.id === null ? 'Mặc định' : 'Phòng khám thêm'}</StatusBadge> },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: <span className="sr-only">Thao tác</span>,
            align: 'right' as const,
            nowrap: true,
            cell: (r: RestrictedIcd10Item) =>
              r.id !== null && (
                <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" aria-label={`Bỏ mã ${r.code}`} onClick={() => setRemoving(r)}>
                  Bỏ
                </Button>
              ),
          },
        ]
      : []),
  ];
  const done = () => {
    triggerFlash();
    setAdding(false);
    setRemoving(null);
  };
  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-sm text-slate-600">Người không có quyền sẽ thấy "Có thông tin hạn chế" thay cho các bệnh này.</p>
        {canManage && (
          <Button type="button" className="flex-none" onClick={() => setAdding(true)}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Thêm mã
          </Button>
        )}
      </div>
      <SaveFlashBanner visible={flashVisible} message="Đã lưu danh mục mã bệnh hạn chế xem." />
      <DataTable ariaLabel="Mã bệnh hạn chế xem" columns={columns} rows={query.data.items} getRowKey={(r) => r.code} />
      {adding && <AddDialog existing={query.data.items.map((r) => r.code)} onSaved={done} onClose={() => setAdding(false)} />}
      {removing && <RemoveDialog item={removing} onRemoved={done} onClose={() => setRemoving(null)} />}
    </div>
  );
}

function AddDialog({ existing, onSaved, onClose }: { existing: string[]; onSaved: () => void; onClose: () => void }) {
  const mutation = useAddRestrictedIcd10Mutation();
  const { saveError, run, clear } = useSaveAttempt();
  const [picked, setPicked] = useState<{ icd10Code: string; icd10Name: string } | null>(null);
  const [checked, setChecked] = useState(false);

  async function handleSubmit() {
    setChecked(true);
    if (picked && (await run(() => mutation.mutateAsync(picked.icd10Code)))) onSaved();
  }
  return (
    <GynDialog
      icon={Lock}
      title="Thêm mã bệnh hạn chế xem"
      subtitle="Áp dụng cho cả lượt khám cũ"
      pending={mutation.isPending}
      onSubmit={() => void handleSubmit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          <Button type="submit" loading={mutation.isPending}>
            Lưu
          </Button>
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} />}
      {checked && !picked && !saveError && <SaveErrorBanner message="Chọn một mã bệnh." />}
      <div>
        <p className="mb-1 text-sm font-semibold text-slate-800">
          Mã bệnh <span className="text-rose-500">*</span>
        </p>
        <Icd10SearchPicker
          excludeCodes={existing}
          onSelect={(item) => {
            clear();
            setPicked(item);
          }}
        />
      </div>
      {picked && (
        <p className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-slate-900">
          <span className="font-semibold tabular-nums text-blue-700">{picked.icd10Code}</span> {picked.icd10Name}
        </p>
      )}
      <p className="text-[13px] text-slate-600">Chọn mã nhóm (ví dụ F20) thì các mã con cũng bị hạn chế.</p>
    </GynDialog>
  );
}

function RemoveDialog({ item, onRemoved, onClose }: { item: RestrictedIcd10Item; onRemoved: () => void; onClose: () => void }) {
  const mutation = useRemoveRestrictedIcd10Mutation();
  const { saveError, run } = useSaveAttempt();
  return (
    <ConfirmDialog
      icon={Trash}
      tone="danger"
      title="Bỏ mã bệnh hạn chế xem"
      rows={[{ label: 'Mã bệnh', value: item.code, sub: item.name }]}
      note="Mọi người xem được chẩn đoán sẽ thấy lại bệnh này."
      error={saveError?.message}
      onClose={onClose}
      actions={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button
            type="button"
            variant="danger"
            autoFocus
            loading={mutation.isPending}
            onClick={async () => {
              if (item.id !== null && (await run(() => mutation.mutateAsync(item.id!)))) onRemoved();
            }}
          >
            Bỏ mã
          </Button>
        </>
      }
    />
  );
}
