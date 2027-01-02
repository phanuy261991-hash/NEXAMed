import { useState } from 'react';
import { Package, Plus, Warning } from '@phosphor-icons/react';
import type { MaternityPackTemplate, MaternityService } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { Button } from '../../shared/ui/Button';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { SaveErrorBanner } from '../../shared/ui/SaveErrorBanner';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { RadioField } from '../care-episode/EpisodeDialog';
import { useHasPermission } from '../auth/usePermission';
import { GynDialog } from '../gyn-care/GynDialog';
import { CheckField, Field, InputField } from '../obgyn-history/fields';
import { createMaternityPackTemplate, deleteMaternityPackTemplate, updateMaternityPackTemplate } from './maternity-pack.api';
import { useMaternityPackAction, useMaternityPackTemplatesQuery } from './maternity-pack.queries';
import { PACK_LIMITS, emptyRow, type PackRow } from './maternity-pack-sale-form';
import { hasTemplateIssues, templateForm, toTemplateRequest, validateTemplate, type TemplateForm } from './maternity-pack-template-form';
import { ServicePicker, WeekFields, countInputClass } from './PackRowFields';

const PRICING_OPTIONS = [
  { value: 'SUM_MINUS_DISCOUNT', label: 'Cộng giá lẻ rồi giảm' },
  { value: 'FIXED', label: 'Giá cố định' },
];

/** Gói kèm phần mềm chưa ai chỉnh giá: chưa giảm, chưa đủ giá. */
function pricingText(t: MaternityPackTemplate): string {
  if (t.pricingMode === 'FIXED') return 'Giá cố định';
  if (t.discountPercent > 0) return `Giảm ${t.discountPercent}%`;
  return t.unpricedCount > 0 ? 'Chưa đặt' : 'Cộng giá lẻ';
}

/** Danh mục "Gói thai sản" (docs/DECISIONS.md #369): gói mẫu chung cả công ty, có sẵn một gói theo lịch khám của Bộ Y tế chưa bật bán. */
export function MaternityPackTemplatePane() {
  const canManage = useHasPermission('reference_catalog', 'manage');
  const query = useMaternityPackTemplatesQuery();
  const { flashVisible, triggerFlash } = useSaveFlash();
  const [open, setOpen] = useState<MaternityPackTemplate | 'new' | null>(null);
  if (query.isError && !query.data) return <ErrorBanner error={query.error} message="Không tải được gói thai sản mẫu." onRetry={() => void query.refetch()} />;
  if (!query.data) return <Skeleton className="h-80 w-full rounded-lg" />;

  const columns: DataTableColumn<MaternityPackTemplate>[] = [
    {
      key: 'name',
      header: 'Tên gói',
      cell: (t) => (
        <>
          <span className="font-semibold">{t.name}</span>
          {t.isPreset && <span className="block text-[13px] text-slate-600">Kèm phần mềm</span>}
        </>
      ),
    },
    { key: 'count', header: 'Số lượt', align: 'center', nowrap: true, cell: (t) => t.useCount },
    { key: 'pricing', header: 'Cách tính giá', nowrap: true, cell: pricingText },
    { key: 'price', header: 'Giá gói hôm nay', align: 'right', nowrap: true, cell: (t) => (t.packPrice === null ? `Còn ${t.unpricedCount} dịch vụ chưa có giá` : formatVnd(t.packPrice)) },
    { key: 'status', header: 'Trạng thái', nowrap: true, cell: (t) => <StatusBadge tone={t.isActive ? 'success' : 'neutral'}>{t.isActive ? 'Đang bán' : 'Chưa bật'}</StatusBadge> },
    {
      key: 'actions',
      header: <span className="sr-only">Thao tác</span>,
      align: 'right',
      nowrap: true,
      cell: (t) => (
        <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" onClick={() => setOpen(t)}>
          {canManage ? 'Sửa' : 'Xem'}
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
            Thêm gói mẫu
          </Button>
        </div>
      )}
      <SaveFlashBanner visible={flashVisible} message="Đã lưu gói mẫu." />
      <DataTable ariaLabel="Gói thai sản mẫu" columns={columns} rows={query.data.items} getRowKey={(t) => t.id} empty="Chưa có gói mẫu." />
      {open && (
        <TemplateDialog
          template={open === 'new' ? null : open}
          services={query.data.services}
          readOnly={!canManage}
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

function TemplateDialog({ template, services, readOnly, onReload, onSaved, onClose }: { template: MaternityPackTemplate | null; services: readonly MaternityService[]; readOnly: boolean; onReload: () => Promise<unknown>; onSaved: () => void; onClose: () => void }) {
  const action = useMaternityPackAction();
  const { saveError, run } = useSaveAttempt();
  const [form, setForm] = useState<TemplateForm>(() => templateForm(template));
  const [checked, setChecked] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const issues = checked ? validateTemplate(form, services) : { rows: {} as Record<string, string> };
  const patch = (next: Partial<TemplateForm>) => setForm((f) => ({ ...f, ...next }));
  const patchRow = (key: string, next: Partial<PackRow>) => setForm((f) => ({ ...f, rows: f.rows.map((r) => (r.key === key ? { ...r, ...next } : r)) }));

  async function handleSubmit() {
    setChecked(true);
    if (hasTemplateIssues(validateTemplate(form, services))) return;
    const body = toTemplateRequest(form);
    if (await run(() => action.mutateAsync(() => (template ? updateMaternityPackTemplate(template.id, { ...body, version: template.version }) : createMaternityPackTemplate(body))))) onSaved();
  }
  async function handleDelete() {
    if (await run(() => action.mutateAsync(() => deleteMaternityPackTemplate(template!.id, template!.version)))) onSaved();
    else setDeleting(false);
  }

  const columns: DataTableColumn<PackRow>[] = [
    {
      key: 'service',
      header: 'Dịch vụ',
      cell: (r) => (
        <>
          {/* Dòng kèm phần mềm chưa gắn dịch vụ của phòng khám: hiện tên gợi ý phía trên ô chọn. */}
          {!readOnly && r.ref === '' && r.name !== '' && <span className="mb-1 block font-semibold">{r.name}</span>}
          {readOnly ? <span className="font-semibold">{r.name}</span> : <ServicePicker id={`tpl-row-${r.key}`} row={r} services={services} onChange={(next) => patchRow(r.key, next)} />}
          {issues.rows[r.key] && (
            <span role="alert" className="mt-1 block text-xs font-medium text-rose-600">
              {issues.rows[r.key]}
            </span>
          )}
        </>
      ),
    },
    { key: 'weeks', header: 'Từ tuần, đến tuần', widthClassName: 'w-64', cell: (r) => <WeekFields row={r} onChange={(next) => patchRow(r.key, next)} /> },
    { key: 'quantity', header: 'Số lượt', align: 'center', widthClassName: 'w-20', cell: (r) => <input value={r.quantity} inputMode="numeric" maxLength={2} aria-label={`Số lượt ${r.name || 'dịch vụ thêm'}`} className={countInputClass} onChange={(e) => patchRow(r.key, { quantity: e.target.value })} /> },
    { key: 'price', header: 'Giá lẻ hôm nay', align: 'right', nowrap: true, widthClassName: 'w-32', cell: (r) => (r.listPrice !== null ? formatVnd(r.listPrice) : <span className="text-amber-700">Chưa có giá</span>) },
    ...(readOnly
      ? []
      : [
          {
            key: 'remove',
            header: <span className="sr-only">Thao tác</span>,
            align: 'right' as const,
            widthClassName: 'w-16',
            cell: (r: PackRow) => (
              <Button type="button" variant="secondary" className="px-2.5 py-1 text-xs" aria-label={`Bỏ ${r.name || 'dịch vụ thêm'}`} onClick={() => patch({ rows: form.rows.filter((x) => x.key !== r.key) })}>
                Bỏ
              </Button>
            ),
          },
        ]),
  ];

  return (
    <>
      <GynDialog
        icon={Package}
        title={readOnly ? 'Gói mẫu' : template ? 'Sửa gói mẫu' : 'Thêm gói mẫu'}
        subtitle={template?.name}
        width="xl"
        pending={action.isPending}
        onSubmit={readOnly ? undefined : () => void handleSubmit()}
        onClose={onClose}
        footer={
          <>
            {!readOnly && template && (
              <Button type="button" variant="danger" className="mr-auto" disabled={action.isPending} onClick={() => setDeleting(true)}>
                Xoá gói mẫu
              </Button>
            )}
            <Button type="button" variant="secondary" onClick={onClose}>
              Đóng
            </Button>
            {!readOnly && (
              <Button type="submit" loading={action.isPending}>
                Lưu
              </Button>
            )}
          </>
        }
      >
        {saveError && <SaveErrorBanner message={saveError.message} onReload={saveError.conflict ? () => void onReload().then(onClose) : undefined} />}
        <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4 border-0 p-0">
          <InputField id="tpl-name" label="Tên gói" required value={form.name} onChange={(name) => patch({ name })} maxLength={200} error={issues.name} autoFocus={template === null} />
          <RadioField name="tpl-pricing" label="Cách tính giá" options={PRICING_OPTIONS} value={form.pricingMode} onChange={(v) => patch({ pricingMode: v as TemplateForm['pricingMode'] })} />
          <div className="grid gap-3 sm:grid-cols-2">
            {form.pricingMode === 'FIXED' ? (
              <Field id="tpl-fixed" label="Giá gói" required error={issues.fixedPrice}>
                <MoneyInput id="tpl-fixed" value={form.fixedPrice} onChange={(fixedPrice) => patch({ fixedPrice })} className="w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20" />
              </Field>
            ) : (
              <InputField id="tpl-discount" label="Giảm" required numeric suffix="%" maxLength={3} value={form.discountPercent} onChange={(discountPercent) => patch({ discountPercent })} error={issues.discount} />
            )}
            <InputField id="tpl-extra" label="Người bán được giảm thêm tối đa" numeric suffix="%" maxLength={3} value={form.maxExtraDiscountPercent} onChange={(maxExtraDiscountPercent) => patch({ maxExtraDiscountPercent })} error={issues.extra} />
          </div>
          <DataTable ariaLabel="Dịch vụ của gói mẫu" entry columns={columns} rows={form.rows} getRowKey={(r) => r.key} minWidth={820} empty="Chưa có dịch vụ." />
          {issues.items && (
            <p role="alert" className="text-xs font-medium text-rose-600">
              {issues.items}
            </p>
          )}
          {!readOnly && (
            <div>
              <Button type="button" variant="secondary" disabled={form.rows.length >= PACK_LIMITS.items} onClick={() => patch({ rows: [...form.rows, emptyRow()] })}>
                <Plus size={15} weight="bold" aria-hidden="true" />
                Thêm dịch vụ
              </Button>
            </div>
          )}
          <CheckField id="tpl-active" label="Đang bán" checked={form.isActive} onChange={(isActive) => patch({ isActive })} />
        </fieldset>
      </GynDialog>
      {deleting && (
        <ConfirmDialog
          icon={Warning}
          tone="danger"
          title="Xoá gói mẫu"
          note="Gói đã bán theo mẫu này vẫn dùng bình thường."
          onClose={() => setDeleting(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setDeleting(false)}>
                Đóng
              </Button>
              <Button type="button" variant="danger" loading={action.isPending} onClick={() => void handleDelete()}>
                Xoá
              </Button>
            </>
          }
        />
      )}
    </>
  );
}
