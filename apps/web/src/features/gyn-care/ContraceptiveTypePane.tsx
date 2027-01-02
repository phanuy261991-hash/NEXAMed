import { useState } from 'react';
import { Plus, ShieldCheck } from '@phosphor-icons/react';
import type { ContraceptiveTypeView } from '@nexamed/shared';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { radioOptions } from '../abortion-record/abortion-view';
import { useHasPermission } from '../auth/usePermission';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import { parseWhole } from '../obgyn-history/obgyn-history-view';
import { GynDialog } from './GynDialog';
import { CONTRACEPTION_LIMITS, CONTRACEPTIVE_GROUP_LABELS, contraceptiveDurationText } from './contraception-model';
import { lateText } from './gyn-care-view';
import { useContraceptiveTypesQuery, useSaveContraceptiveTypeMutation } from './gyn-care.queries';

/** Danh mục "Loại tránh thai" (gói Sản phụ khoa S7): loại theo Bộ Y tế đi kèm phần mềm chỉ xem, phòng khám thêm loại khác. */
export function ContraceptiveTypePane() {
  const canManage = useHasPermission('reference_catalog', 'manage');
  const query = useContraceptiveTypesQuery();
  const { flashVisible, triggerFlash } = useSaveFlash();
  const [open, setOpen] = useState<ContraceptiveTypeView | 'new' | null>(null);
  if (query.isError) return <ErrorBanner error={query.error} message="Không tải được danh mục loại tránh thai." onRetry={() => void query.refetch()} />;
  if (!query.data) return <Skeleton className="h-80 w-full rounded-lg" />;

  const columns: DataTableColumn<ContraceptiveTypeView>[] = [
    { key: 'name', header: 'Tên loại', cell: (t) => <span className="font-semibold">{t.name}</span> },
    { key: 'group', header: 'Nhóm', nowrap: true, cell: (t) => CONTRACEPTIVE_GROUP_LABELS[t.group] },
    { key: 'months', header: 'Thời hạn', nowrap: true, cell: (t) => contraceptiveDurationText(t.months) },
    { key: 'late', header: 'Được trễ', nowrap: true, cell: (t) => lateText(t.lateDays) },
    {
      key: 'source',
      header: 'Nguồn',
      nowrap: true,
      cell: (t) => (
        <span className="flex gap-1.5">
          <StatusBadge tone={t.isDefault ? 'info' : 'dark'}>{t.isDefault ? 'Mặc định' : 'Phòng khám thêm'}</StatusBadge>
          {!t.isActive && <StatusBadge tone="neutral">Ngừng dùng</StatusBadge>}
        </span>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (t) => (
        <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setOpen(t)}>
          {t.isDefault || !canManage ? 'Xem' : 'Sửa'}
        </Button>
      ),
    },
  ];
  return (
    <div className="flex h-full flex-col gap-4">
      {canManage && (
        <div className="flex justify-end">
          <Button type="button" onClick={() => setOpen('new')}>
            <Plus size={16} weight="bold" aria-hidden="true" />
            Thêm loại
          </Button>
        </div>
      )}
      <SaveFlashBanner visible={flashVisible} message="Đã lưu loại tránh thai." />
      <DataTable ariaLabel="Loại tránh thai" columns={columns} rows={query.data.items} getRowKey={(t) => t.code} />
      {open && (
        <TypeDialog
          type={open === 'new' ? null : open}
          readOnly={!canManage || (open !== 'new' && open.isDefault)}
          onReload={() => query.refetch()}
          onSaved={() => {
            triggerFlash();
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

const inRange = (n: number | null, min: number, max: number): n is number => n !== null && n >= min && n <= max;

function TypeDialog({ type, readOnly, onReload, onSaved, onClose }: { type: ContraceptiveTypeView | null; readOnly: boolean; onReload: () => Promise<unknown>; onSaved: () => void; onClose: () => void }) {
  const mutation = useSaveContraceptiveTypeMutation();
  const { saveError, run } = useSaveAttempt();
  const [name, setName] = useState(type?.name ?? '');
  const [group, setGroup] = useState<ContraceptiveTypeView['group'] | ''>(type?.group ?? '');
  // Vòng, que nhập theo năm; thuốc tiêm theo tháng.
  const byYear = group !== 'INJECTION' && (type?.months ?? 12) % 12 === 0;
  const [duration, setDuration] = useState(type ? String(byYear ? type.months / 12 : type.months) : '');
  const [late, setLate] = useState(type?.lateDays == null ? '' : String(type.lateDays));
  const [isActive, setIsActive] = useState(type?.isActive ?? true);
  const [checked, setChecked] = useState(false);
  const months = parseWhole(duration) === null ? null : parseWhole(duration)! * (byYear ? 12 : 1);
  const lateDays = parseWhole(late);
  const found = {
    name: name.trim() === '' ? 'Nhập tên loại.' : undefined,
    group: group === '' ? 'Chọn nhóm.' : undefined,
    duration: inRange(months, 1, CONTRACEPTION_LIMITS.maxMonths) ? undefined : duration.trim() === '' ? 'Nhập thời hạn.' : 'Nhập từ 1 tháng đến 20 năm.',
    late: group !== 'INJECTION' || inRange(lateDays, 0, CONTRACEPTION_LIMITS.maxLateDays) ? undefined : `Nhập từ 0 đến ${CONTRACEPTION_LIMITS.maxLateDays} ngày.`,
  };
  const errors: Partial<typeof found> = checked ? found : {};

  async function handleSubmit() {
    setChecked(true);
    if (Object.values(found).some(Boolean) || group === '' || months === null) return;
    const body = { ...(type?.version ? { version: type.version } : {}), name: name.trim(), group, months, lateDays: group === 'INJECTION' ? lateDays : null, isActive };
    if (await run(() => mutation.mutateAsync({ id: type?.code ?? null, body }))) onSaved();
  }
  return (
    <GynDialog
      icon={ShieldCheck}
      title={type === null ? 'Thêm loại tránh thai' : readOnly ? type.name : 'Sửa loại tránh thai'}
      subtitle={type?.isDefault ? 'Loại đi kèm phần mềm' : 'Danh mục chuyên môn'}
      pending={mutation.isPending}
      onSubmit={readOnly ? undefined : () => void handleSubmit()}
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
          {!readOnly && (
            <Button type="submit" loading={mutation.isPending}>
              Lưu
            </Button>
          )}
        </>
      }
    >
      {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void onReload().then(onClose) : undefined} />}
      <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4 border-0 p-0">
        <InputField id="ct-name" label="Tên loại" required value={name} onChange={setName} maxLength={CONTRACEPTION_LIMITS.name} error={errors.name} autoFocus={!readOnly} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="ct-group" label="Nhóm" required error={errors.group}>
            <Combobox id="ct-group" value={group} options={radioOptions(CONTRACEPTIVE_GROUP_LABELS)} onChange={(v) => setGroup(v as ContraceptiveTypeView['group'])} placeholder="Chọn nhóm" disabled={readOnly} />
          </Field>
          <InputField id="ct-duration" label="Thời hạn" required numeric suffix={byYear ? 'năm' : 'tháng'} value={duration} onChange={setDuration} maxLength={3} error={errors.duration} />
          {group === 'INJECTION' && <InputField id="ct-late" label="Được trễ" required numeric suffix="ngày" value={late} onChange={setLate} maxLength={3} error={errors.late} />}
        </div>
        {type !== null && !type.isDefault && <CheckField id="ct-active" label="Đang dùng" checked={isActive} onChange={setIsActive} />}
      </fieldset>
    </GynDialog>
  );
}
