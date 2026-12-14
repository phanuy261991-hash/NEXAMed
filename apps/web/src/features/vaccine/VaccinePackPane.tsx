import { useEffect, useMemo, useState } from 'react';
import { Plus, Syringe, Trash, Warning } from '@phosphor-icons/react';
import type { VaccinePackCatalogVaccine, VaccinePackTemplate } from '@nexamed/shared';
import { EMPTY_LIST } from '../../shared/empty-list';
import { formatVnd } from '../../shared/format/currency';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useSaveFlash } from '../../shared/hooks/useSaveFlash';
import { describeSaveError } from '../../shared/api/save-error';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { MoneyInput } from '../../shared/ui/MoneyInput';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { RowActionButton } from '../../shared/ui/RowActionButton';
import { SaveFlashBanner } from '../../shared/ui/SaveFlashBanner';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ToggleSwitch } from '../../shared/ui/ToggleSwitch';
import { useHasPermission } from '../auth/usePermission';
import { useReferenceCatalogQuery } from '../reference-catalog/reference-catalog.queries';
import { vaccineInputClassName } from './vaccine-form';
import { AGE_UNIT_OPTIONS, formatAge, type AgeUnit } from './vaccine-schedule';
import {
  MAX_VACCINE_PACK_ITEMS,
  VACCINE_PACK_NAME_MAX,
  VACCINE_PACK_PRICING_MODE_OPTIONS,
  buildPackRequest,
  emptyPackForm,
  emptyPackItemRow,
  formFromTemplate,
  formatAgeRange,
  isPackFormDirty,
  priceOfRow,
  productLabel,
  summarizePack,
  validatePackForm,
  type PackField,
  type PackForm,
  type PackItemRow,
} from './vaccine-pack-form';
import { useCreateVaccinePackTemplateMutation, useUpdateVaccinePackTemplateMutation, useVaccinePackTemplatesQuery } from './vaccine.queries';

const AGE_UNIT_COMBO: ComboboxOption[] = [...AGE_UNIT_OPTIONS];
const PRICING_MODE_COMBO: ComboboxOption[] = [...VACCINE_PACK_PRICING_MODE_OPTIONS];
const LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800';
const READONLY_BOX = 'flex min-h-[42px] items-center rounded-md border border-slate-200 bg-slate-50 px-3 text-[15px] tabular-nums text-slate-800';
const numberInput = `${vaccineInputClassName} !w-20 flex-none text-center tabular-nums`;
/** Bảng nhập liệu kẻ ô đầy đủ (`ui-guidelines.md` 9i). */
const TH = 'border-r border-slate-300 px-3 py-2 text-left align-middle last:border-r-0';
const TD = 'border-r border-slate-200 px-3 py-2 align-top last:border-r-0';

type Selection = { kind: 'template'; id: string } | { kind: 'new' } | null;

/**
 * "Gói tiêm" (Danh mục Chuyên môn, gói "Tiêm chủng" — docs/DECISIONS.md #341 lát 3a, mockup màn G). Cột trái: gói mẫu dùng chung cả công ty theo độ tuổi; bên phải: khối
 * "Gói mẫu" (tên, khoảng tuổi, cách tính giá, chiết khấu, hạn dùng, mức người bán hạ thêm) và khối "Các mũi trong gói" (vắc-xin, sản phẩm mặc định hoặc "Chọn khi bán",
 * mũi, mốc tiêm, đơn giá). Giá lấy từ mặt hàng kho hôm nay; dòng "Chọn khi bán" hiện "từ" giá thấp nhất và giá gói là tạm tính.
 */
export function VaccinePackPane() {
  const canManage = useHasPermission('vaccine_catalog', 'manage');
  const query = useVaccinePackTemplatesQuery();
  const [selection, setSelection] = useState<Selection>(null);
  const [newFormSeq, setNewFormSeq] = useState(0);
  const [editorDirty, setEditorDirty] = useState(false);
  const [pending, setPending] = useState<Selection | undefined>(undefined);

  const templates = query.data?.items ?? EMPTY_LIST;
  const vaccines = query.data?.vaccines ?? EMPTY_LIST;
  const current: Selection = selection ?? (templates[0] ? { kind: 'template', id: templates[0].id } : null);
  const selectedTemplate = current?.kind === 'template' ? (templates.find((t) => t.id === current.id) ?? null) : null;

  /** Đổi gói đang xem — còn thay đổi chưa lưu thì hỏi lại trước. */
  function select(next: Selection) {
    if (editorDirty) {
      setPending(next);
      return;
    }
    if (next?.kind === 'new') setNewFormSeq((n) => n + 1);
    setSelection(next);
  }

  if (query.isError) return <ErrorBanner message={describeSaveError(query.error)} onRetry={() => void query.refetch()} />;

  return (
    <div className="flex h-full min-h-0 gap-4">
      <div className="flex min-h-0 w-80 flex-shrink-0 flex-col rounded-lg border border-slate-200 bg-white">
        <p className="border-b border-slate-100 px-3 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-slate-700">Gói mẫu theo độ tuổi</p>
        <ul className="scroll-hover min-h-0 flex-1 overflow-y-auto py-1" aria-label="Danh sách gói mẫu">
          {query.isPending && Array.from({ length: 4 }).map((_, i) => <li key={i} className="px-3 py-2"><Skeleton className="h-10 w-full" /></li>)}
          {!query.isPending && templates.length === 0 && <li className="px-3 py-3 text-sm text-slate-400">Chưa có gói mẫu nào.</li>}
          {templates.map((t) => {
            const active = current?.kind === 'template' && current.id === t.id;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  onClick={() => select({ kind: 'template', id: t.id })}
                  aria-current={active ? 'true' : undefined}
                  className={`flex w-full items-start justify-between gap-2 px-3 py-2 text-left ${active ? 'bg-blue-50' : 'hover:bg-slate-50'} ${t.isActive ? '' : 'opacity-60'}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className={`block truncate text-sm ${active ? 'font-semibold text-blue-700' : 'font-medium text-slate-800'}`} title={t.name}>{t.name}</span>
                    <span className="block text-[13px] text-slate-500">{formatAgeRange(t.fromAge, t.toAge)} · {t.items.length} mũi</span>
                  </span>
                  {!t.isActive && <StatusBadge tone="neutral">Tạm tắt</StatusBadge>}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="space-y-2.5 border-t border-slate-100 p-3">
          <p className="text-[13px] text-slate-500">Gói mẫu dùng chung cả công ty. Gói riêng của từng người mua tạo từ gói mẫu khi bán và không hiện ở đây.</p>
          {canManage && (
            <Button type="button" onClick={() => select({ kind: 'new' })}>
              <Plus size={16} weight="bold" aria-hidden="true" />
              Thêm gói mẫu
            </Button>
          )}
        </div>
      </div>

      <div className="scroll-hover min-h-0 min-w-0 flex-1 overflow-y-auto pr-1 pt-3">
        {query.isPending && <Skeleton className="h-64 w-full" />}
        {!query.isPending && current === null && (
          <EmptyState
            icon={Syringe}
            title="Chưa có gói tiêm mẫu"
            description="Tạo gói mẫu theo độ tuổi để người bán lấy làm điểm bắt đầu khi tư vấn gói cho khách."
            action={canManage ? <Button type="button" onClick={() => select({ kind: 'new' })}>Thêm gói mẫu</Button> : undefined}
          />
        )}
        {current?.kind === 'new' && (
          <PackEditor
            key={`new-${newFormSeq}`}
            template={null}
            vaccines={vaccines}
            canManage={canManage}
            onDirtyChange={setEditorDirty}
            onCreated={(id) => setSelection({ kind: 'template', id })}
            onCancel={() => setSelection(null)}
            onReload={() => void query.refetch()}
          />
        )}
        {selectedTemplate && (
          <PackEditor
            key={`${selectedTemplate.id}|${selectedTemplate.version}`}
            template={selectedTemplate}
            vaccines={vaccines}
            canManage={canManage}
            onDirtyChange={setEditorDirty}
            onReload={() => void query.refetch()}
          />
        )}
      </div>

      {pending !== undefined && (
        <ConfirmDialog
          icon={Warning}
          tone="danger"
          title="Bỏ thay đổi chưa lưu?"
          note="Gói đang sửa còn thay đổi chưa lưu. Chuyển sang gói khác sẽ bỏ các thay đổi này."
          onClose={() => setPending(undefined)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setPending(undefined)}>
                Ở lại
              </Button>
              <Button
                type="button"
                variant="danger"
                onClick={() => {
                  const next = pending;
                  setPending(undefined);
                  setEditorDirty(false);
                  if (next?.kind === 'new') setNewFormSeq((n) => n + 1);
                  setSelection(next);
                }}
              >
                Bỏ thay đổi
              </Button>
            </>
          }
        />
      )}
    </div>
  );
}

function PackEditor({
  template,
  vaccines,
  canManage,
  onDirtyChange,
  onCreated,
  onCancel,
  onReload,
}: {
  template: VaccinePackTemplate | null;
  vaccines: readonly VaccinePackCatalogVaccine[];
  canManage: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onCreated?: (id: string) => void;
  onCancel?: () => void;
  onReload: () => void;
}) {
  const isNew = template === null;
  const [form, setForm] = useState<PackForm>(() => (template ? formFromTemplate(template) : emptyPackForm()));
  const [showIssues, setShowIssues] = useState(false);
  const { saveError, run } = useSaveAttempt();
  const { flashVisible, triggerFlash } = useSaveFlash();
  const createMutation = useCreateVaccinePackTemplateMutation();
  const updateMutation = useUpdateVaccinePackTemplateMutation();
  const saving = createMutation.isPending || updateMutation.isPending;
  const manufacturers = useReferenceCatalogQuery('MANUFACTURER');
  const manufacturerName = useMemo(() => {
    const map = new Map((manufacturers.data?.items ?? []).map((m) => [m.code, m.name]));
    return (code: string) => map.get(code) ?? code;
  }, [manufacturers.data]);
  const vaccineById = useMemo(() => new Map(vaccines.map((v) => [v.id, v])), [vaccines]);

  const dirty = isPackFormDirty(form, template);
  useEffect(() => onDirtyChange(dirty), [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const issues = validatePackForm(form);
  const issueOf = (field: PackField) => (showIssues ? issues.find((i) => i.field === field && i.row === undefined)?.message : undefined);
  const summary = summarizePack(form, vaccineById);
  const disabled = !canManage;
  const set = (patch: Partial<PackForm>) => setForm((f) => ({ ...f, ...patch }));
  const setRow = (key: string, patch: Partial<PackItemRow>) => setForm((f) => ({ ...f, items: f.items.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));

  async function save(): Promise<string | null> {
    setShowIssues(true);
    if (issues.length > 0) return null;
    const body = buildPackRequest(form);
    let savedId: string | null = null;
    const ok = await run(async () => {
      const saved = template ? await updateMutation.mutateAsync({ id: template.id, body: { ...body, version: template.version } }) : await createMutation.mutateAsync(body);
      savedId = saved.id;
    });
    return ok ? savedId : null;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    const id = await save();
    if (id && isNew) onCreated?.(id);
  }

  async function handleSaveAndContinue() {
    const id = await save();
    if (!id) return;
    setForm(emptyPackForm());
    setShowIssues(false);
    triggerFlash();
  }

  const vaccineOptions = (row: PackItemRow): ComboboxOption[] =>
    vaccines.filter((v) => (v.isActive && v.doses.length > 0) || v.id === row.vaccineId).map((v) => ({ value: v.id, label: v.isActive ? v.name : `${v.name} (tạm tắt)` }));

  return (
    <form onSubmit={handleSubmit} className="space-y-8" aria-label={isNew ? 'Thêm gói mẫu' : `Gói mẫu ${template.name}`}>
      <SaveFlashBanner visible={flashVisible} />
      <BoxedSection badge="Gói mẫu">
        <div className="grid grid-cols-1 gap-x-4 gap-y-3 lg:grid-cols-[1.6fr_1fr_1fr]">
          <div>
            <label htmlFor="pack-name" className={LABEL}>
              Tên gói <span className="text-rose-500">*</span>
            </label>
            <input id="pack-name" maxLength={VACCINE_PACK_NAME_MAX} disabled={disabled} value={form.name} onChange={(e) => set({ name: e.target.value })} className={vaccineInputClassName} />
            <FieldIssue message={issueOf('name')} />
          </div>
          <div>
            <label htmlFor="pack-from-age" className={LABEL}>
              Từ tuổi <span className="text-rose-500">*</span>
            </label>
            <div className="flex items-start gap-2">
              <input id="pack-from-age" inputMode="numeric" disabled={disabled} value={form.fromAgeValue} onChange={(e) => set({ fromAgeValue: e.target.value })} className={numberInput} />
              <Combobox id="pack-from-age-unit" value={form.fromAgeUnit} options={AGE_UNIT_COMBO} disabled={disabled} onChange={(v) => set({ fromAgeUnit: v as AgeUnit })} className="min-w-0 flex-1" />
            </div>
            <FieldIssue message={issueOf('fromAge')} />
          </div>
          <div>
            <label htmlFor="pack-to-age" className={LABEL}>
              Đến tuổi
            </label>
            <div className="flex items-start gap-2">
              <input id="pack-to-age" inputMode="numeric" placeholder="—" disabled={disabled} value={form.toAgeValue} onChange={(e) => set({ toAgeValue: e.target.value })} className={numberInput} />
              <Combobox id="pack-to-age-unit" value={form.toAgeUnit} options={AGE_UNIT_COMBO} disabled={disabled} onChange={(v) => set({ toAgeUnit: v as AgeUnit })} className="min-w-0 flex-1" />
            </div>
            <FieldIssue message={issueOf('toAge')} />
          </div>

          <div>
            <label htmlFor="pack-pricing-mode" className={LABEL}>
              Cách tính giá
            </label>
            <Combobox id="pack-pricing-mode" value={form.pricingMode} options={PRICING_MODE_COMBO} disabled={disabled} onChange={(v) => set({ pricingMode: v as PackForm['pricingMode'] })} />
          </div>
          {form.pricingMode === 'SUM_MINUS_DISCOUNT' ? (
            <div>
              <label htmlFor="pack-discount" className={LABEL}>
                Chiết khấu mặc định (%)
              </label>
              <input id="pack-discount" inputMode="numeric" disabled={disabled} value={form.discountPercent} onChange={(e) => set({ discountPercent: e.target.value })} className={vaccineInputClassName} />
              <FieldIssue message={issueOf('discountPercent')} />
            </div>
          ) : (
            <div>
              <label htmlFor="pack-fixed-price" className={LABEL}>
                Giá gói <span className="text-rose-500">*</span>
              </label>
              <MoneyInput id="pack-fixed-price" value={form.fixedPrice} disabled={disabled} onChange={(v) => set({ fixedPrice: v })} />
              <FieldIssue message={issueOf('fixedPrice')} />
            </div>
          )}
          <div>
            <span className={LABEL}>{form.pricingMode === 'FIXED' ? 'Tổng đơn giá các mũi' : 'Giá gói'}</span>
            <p className={READONLY_BOX}>
              {formatVnd(form.pricingMode === 'FIXED' ? summary.retailTotal : (summary.packPrice ?? 0))}
              {summary.isEstimate && <span className="ml-1.5 text-[13px] text-slate-500">(tạm tính)</span>}
            </p>
          </div>

          <div>
            <label htmlFor="pack-validity" className={LABEL}>
              Hạn dùng gói <span className="text-rose-500">*</span>
            </label>
            <div className="flex items-center gap-2">
              <input id="pack-validity" inputMode="numeric" disabled={disabled} value={form.validityMonths} onChange={(e) => set({ validityMonths: e.target.value })} className={numberInput} />
              <span className="text-sm text-slate-600">tháng kể từ ngày thanh toán (cũng là hạn của mũi bảo lưu)</span>
            </div>
            <FieldIssue message={issueOf('validityMonths')} />
          </div>
          <div>
            <label htmlFor="pack-max-extra" className={LABEL}>
              Người bán hạ thêm tối đa (%)
            </label>
            <input id="pack-max-extra" inputMode="numeric" disabled={disabled} value={form.maxExtraDiscountPercent} onChange={(e) => set({ maxExtraDiscountPercent: e.target.value })} className={vaccineInputClassName} />
            <FieldIssue message={issueOf('maxExtraDiscountPercent')} />
          </div>
          <div className="flex items-end pb-2.5">
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-800">
              <ToggleSwitch checked={form.isActive} onChange={(v) => set({ isActive: v })} label="Đang dùng" disabled={disabled} />
              Đang dùng
              {!form.isActive && <span className="font-normal text-slate-500">(tạm tắt: không chọn được khi bán)</span>}
            </label>
          </div>
        </div>
      </BoxedSection>

      <BoxedSection badge="Các mũi trong gói">
        <div className="scroll-hover overflow-x-auto rounded-lg border border-slate-400">
          <table className="w-full min-w-[960px] border-collapse text-sm" aria-label="Các mũi trong gói">
            <thead>
              <tr className="border-b-2 border-blue-600 bg-slate-200 text-[13px] font-semibold text-slate-700">
                <th scope="col" className={TH}>Vắc-xin</th>
                <th scope="col" className={TH}>Sản phẩm mặc định</th>
                <th scope="col" className={`${TH} w-32`}>Mũi</th>
                <th scope="col" className={`${TH} w-40`}>Mốc tiêm</th>
                <th scope="col" className={`${TH} w-40 text-right`}>Đơn giá</th>
                {canManage && <th scope="col" className={`${TH} w-14 text-right`}><span className="sr-only">Bỏ</span></th>}
              </tr>
            </thead>
            <tbody>
              {form.items.map((row, index) => {
                const vaccine = vaccineById.get(row.vaccineId);
                const dose = vaccine?.doses.find((d) => String(d.doseNo) === row.doseNo);
                const price = priceOfRow(row, vaccine);
                const rowIssue = showIssues ? issues.find((i) => i.row === index + 1)?.message : undefined;
                const productOptions: ComboboxOption[] = [
                  { value: '', label: 'Chọn khi bán' },
                  ...(vaccine?.products ?? []).filter((p) => p.isActive || p.drugId === row.defaultDrugId).map((p) => ({ value: p.drugId, label: productLabel(p, manufacturerName) })),
                ];
                const doseOptions: ComboboxOption[] = (vaccine?.doses ?? []).map((d) => ({ value: String(d.doseNo), label: `${d.doseNo}/${vaccine!.doses.length}${d.isBooster ? ' · nhắc lại' : ''}` }));
                return (
                  <tr key={row.key} className="border-b border-slate-200 last:border-0">
                    <td className={TD}>
                      <Combobox
                        id={`pack-${row.key}-vaccine`}
                        value={row.vaccineId}
                        options={vaccineOptions(row)}
                        placeholder="Chọn vắc-xin"
                        disabled={disabled}
                        onChange={(v) => {
                          const next = vaccineById.get(v);
                          setRow(row.key, { vaccineId: v, doseNo: next?.doses[0] ? String(next.doses[0].doseNo) : '', defaultDrugId: '' });
                        }}
                      />
                      {rowIssue && <p className="mt-1 text-[13px] text-rose-600">{rowIssue}</p>}
                    </td>
                    <td className={TD}>
                      <Combobox id={`pack-${row.key}-product`} value={row.defaultDrugId} options={productOptions} disabled={disabled || !vaccine} onChange={(v) => setRow(row.key, { defaultDrugId: v })} />
                    </td>
                    <td className={TD}>
                      <Combobox id={`pack-${row.key}-dose`} value={row.doseNo} options={doseOptions} placeholder="Mũi" disabled={disabled || !vaccine} onChange={(v) => setRow(row.key, { doseNo: v })} />
                    </td>
                    <td className={`${TD} pt-4 text-slate-700`}>
                      {dose ? (
                        <>
                          <span className="block">Từ {formatAge(dose.minAge)}</span>
                          {dose.note && <span className="block text-[13px] text-slate-500">{dose.note}</span>}
                        </>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className={`${TD} pt-4 text-right tabular-nums`}>
                      {!vaccine ? '—' : price.unitPrice === null ? <span className="text-amber-700">Chưa có giá</span> : `${price.priceIsFrom ? 'từ ' : ''}${formatVnd(price.unitPrice)}`}
                    </td>
                    {canManage && (
                      <td className={`${TD} pt-3 text-right`}>
                        <RowActionButton icon={Trash} label={`Bỏ dòng ${index + 1} khỏi gói`} tone="danger" onClick={() => setForm((f) => ({ ...f, items: f.items.filter((r) => r.key !== row.key) }))} />
                      </td>
                    )}
                  </tr>
                );
              })}
              {form.items.length === 0 && (
                <tr>
                  <td colSpan={canManage ? 6 : 5} className="px-4 py-6 text-center text-slate-500">Gói chưa có mũi nào.{canManage && ' Bấm "Thêm mũi vào gói".'}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-[13px] text-slate-500">
          Mốc tiêm lấy từ lịch của vắc-xin; ngày tiêm từng mũi tính khi bán. Sản phẩm mặc định đổi được khi bán; để "Chọn khi bán" nếu chưa muốn cố định hãng. Đơn giá theo giá bán của mặt hàng hôm nay.
          {vaccines.every((v) => v.doses.length === 0) && ' Chưa có vắc-xin nào có lịch mũi — khai ở mục "Vắc-xin & lịch tiêm".'}
        </p>
        <FieldIssue message={issueOf('items')} />
        <RecordFormNotice saveError={saveError} onReload={onReload} />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <span className="font-semibold tabular-nums text-slate-900">
            Tổng đơn giá {formatVnd(summary.retailTotal)}
            {form.pricingMode === 'FIXED' ? ' · giá gói cố định ' : ' → giá gói '}
            {summary.packPrice === undefined ? '—' : formatVnd(summary.packPrice)}
            {summary.isEstimate && <span className="ml-1.5 font-normal text-slate-500">(tạm tính)</span>}
          </span>
          {canManage && (
            <span className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" disabled={form.items.length >= MAX_VACCINE_PACK_ITEMS} onClick={() => setForm((f) => ({ ...f, items: [...f.items, emptyPackItemRow()] }))}>
                <Plus size={16} weight="bold" aria-hidden="true" />
                Thêm mũi vào gói
              </Button>
              {isNew && (
                <Button type="button" variant="secondary" onClick={onCancel}>
                  Huỷ
                </Button>
              )}
              <Button type="submit" loading={saving} disabled={!dirty}>
                Lưu
              </Button>
              {isNew && (
                <Button type="button" variant="secondary" disabled={!dirty || saving} onClick={() => void handleSaveAndContinue()}>
                  Lưu và nhập tiếp
                </Button>
              )}
            </span>
          )}
        </div>
      </BoxedSection>
    </form>
  );
}

function FieldIssue({ message }: { message: string | undefined }) {
  if (!message) return null;
  return <p className="mt-1 text-[13px] text-rose-600">{message}</p>;
}
