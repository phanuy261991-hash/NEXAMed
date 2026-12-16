import { useMemo, useState } from 'react';
import { MagnifyingGlass, Plus, Warning, X } from '@phosphor-icons/react';
import type { PatientGender, PatientSummary, VaccinePackCatalogVaccine, VaccinePackDetail, VaccinePackTemplate } from '@nexamed/shared';
import { formatAgeLabel } from '../../shared/format/age';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { formatShortDateTimeVn } from '../../shared/format/time';
import { formatWeightKg } from '../../shared/format/weight';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DateInput } from '../../shared/ui/DateInput';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SegmentedToggle } from '../../shared/ui/SegmentedToggle';
import { PrintButton } from '../../shared/print/PrintButton';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useAuthStore } from '../auth/auth.store';
import { useBranchCapabilities } from '../branch/specialty-capabilities';
import { GENDER_LABEL } from '../patient/patient-form.utils';
import { usePatientSearchQuery } from '../patient/patient.queries';
import type { ProductNameLookup } from './useProductNameLookup';
import { productLabel } from './vaccine-pack-form';
import { quoteFromForm } from './vaccine-pack-quote';
import {
  AUTO_CANCEL_DAYS,
  MAX_SALE_ITEMS,
  buildSaleRequest,
  computeSalePrice,
  emptyExtraRow,
  emptySaleForm,
  findProduct,
  formFromDetail,
  lowestPrice,
  packRows,
  planSaleDates,
  rowDiffersFromTemplate,
  rowProductChanged,
  rowsFromTemplate,
  saleFormSnapshot,
  templateFitsAge,
  validateSale,
  type BuyerMode,
  type SaleField,
  type SaleForm,
  type SaleRow,
} from './vaccine-pack-sale-form';
import { useCreateVaccinePackMutation, useUpdateVaccinePackMutation, useVaccinePackOtherDosesQuery } from './vaccine-pack-sale.queries';
import { vaccineInputClassName } from './vaccine-form';
import type { QuoteData } from './VaccinePackQuotePrintView';

const LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800';
const HINT = 'mt-1 text-[13px] text-slate-500';
/** Bảng nhập liệu kẻ ô đầy đủ (`ui-guidelines.md` 9i). */
const TH = 'border-r border-slate-300 px-3 py-2 align-middle last:border-r-0';
const TD = 'border-r border-slate-200 px-3 py-2 align-middle last:border-r-0';
const BUYER_MODES = [
  { id: 'PATIENT' as const, label: 'Đã có hồ sơ' },
  { id: 'NEW' as const, label: 'Khách mới (tạo hồ sơ)' },
];
const GENDER_OPTIONS: ComboboxOption[] = (['male', 'female', 'other'] as const).map((g) => ({ value: g, label: GENDER_LABEL[g] ?? g }));

/** Phiên tư vấn đang mở — giữ ở trang để chuyển tab không mất dữ liệu đang nhập. `pack` = gói đã lưu đang sửa (nháp hoặc chờ thu). */
export interface ConsultSession {
  form: SaleForm;
  pack: VaccinePackDetail | null;
  baseline: string;
}

export function emptySession(): ConsultSession {
  const form = emptySaleForm();
  return { form, pack: null, baseline: saleFormSnapshot(form) };
}

export function sessionFromDetail(detail: VaccinePackDetail, templates: readonly VaccinePackTemplate[]): ConsultSession {
  const form = formFromDetail(detail, templates.find((t) => t.id === detail.templateId));
  return { form, pack: detail, baseline: saleFormSnapshot(form) };
}

export function isSessionDirty(session: ConsultSession): boolean {
  return saleFormSnapshot(session.form) !== session.baseline;
}

/**
 * Tab "Tư vấn gói mới" của màn "Bán gói tiêm" (docs/DECISIONS.md #341 lát 3b mục 5a, mockup H): (1) người mua — chọn hồ sơ có sẵn hoặc nhập nhanh khách mới (hồ sơ chỉ tạo khi chốt);
 * (2) chọn gói mẫu rồi bỏ/thêm mũi, đổi sản phẩm — dòng khác mẫu tô vàng, lịch dự kiến và giá gói tính ngay (máy chủ tính lại khi lưu). Lưu nháp, In danh sách đã chốt, Chốt gói &
 * chuyển Thu ngân (tạo hoá đơn chờ thu). Mở lại gói chờ thu thì khoá người mua và gói mẫu; lưu xong hoá đơn chờ thu cập nhật theo.
 */
export function VaccinePackConsultTab({
  session,
  onSessionChange,
  templates,
  vaccines,
  productNames,
  onPrint,
  onReloadPack,
}: {
  session: ConsultSession;
  onSessionChange: (next: ConsultSession, notice?: string) => void;
  templates: readonly VaccinePackTemplate[];
  vaccines: readonly VaccinePackCatalogVaccine[];
  productNames: ProductNameLookup;
  onPrint: (data: QuoteData) => void;
  onReloadPack: (id: string) => void;
}) {
  const { form, pack } = session;
  const user = useAuthStore((s) => s.user);
  const caps = useBranchCapabilities();
  const today = getVietnamTodayDateString();
  const [showIssues, setShowIssues] = useState<'draft' | 'confirm' | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const { saveError, run, clear } = useSaveAttempt();
  const createMutation = useCreateVaccinePackMutation();
  const updateMutation = useUpdateVaccinePackMutation();
  const saving = createMutation.isPending || updateMutation.isPending;

  const isPending = pack?.status === 'PENDING_PAYMENT';
  const locked = isPending;
  const vaccineById = useMemo(() => new Map(vaccines.map((v) => [v.id, v])), [vaccines]);
  const template = templates.find((t) => t.id === form.templateId);
  const otherDoses = useVaccinePackOtherDosesQuery(form.buyerMode === 'PATIENT' ? (form.patient?.id ?? null) : null, pack?.id);
  const dob = form.buyerMode === 'PATIENT' ? (form.patient?.dob ?? null) : /^\d{4}-\d{2}-\d{2}$/.test(form.newBuyer.dob) && form.newBuyer.dob <= today ? form.newBuyer.dob : null;
  const rowsInPack = packRows(form);
  const plannedDates = useMemo(() => (dob ? planSaleDates(dob, today, packRows(form), vaccineById) : new Map<string, string>()), [dob, today, form, vaccineById]);
  const price = computeSalePrice(form, template, vaccineById);
  const issues = showIssues ? validateSale(form, { confirm: showIssues === 'confirm', template, vaccineById, today }) : [];
  const issueOf = (field: SaleField) => issues.find((i) => i.field === field && i.row === undefined)?.message;
  const dirty = isSessionDirty(session);

  const setForm = (patch: Partial<SaleForm>) => onSessionChange({ ...session, form: { ...form, ...patch } });
  const setRow = (key: string, patch: Partial<SaleRow>) => setForm({ rows: form.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) });

  const weightGram = otherDoses.data?.latestWeightGram ?? null;
  const weightText = weightGram !== null ? `${formatWeightKg(weightGram, caps.weightStepGram)} kg` : null;
  const otherPacks = new Map<string, { name: string; doseCount: number }>();
  for (const item of otherDoses.data?.items ?? []) otherPacks.set(item.vaccineId, { name: item.name, doseCount: item.doseCount });
  const otherPackCount = new Set((otherDoses.data?.items ?? []).map((i) => i.packId)).size;

  // Gói mẫu đang dùng, hợp tuổi xếp trước; gói mẫu đã tắt chỉ hiện khi đang mở lại một gói của nó.
  const templateOptions: ComboboxOption[] = templates
    .filter((t) => t.isActive || t.id === form.templateId)
    .map((t) => ({ t, fits: dob !== null && templateFitsAge(t, dob, today) }))
    .sort((a, b) => Number(b.fits) - Number(a.fits))
    .map(({ t, fits }) => ({ value: t.id, label: `${t.name}${fits ? ' · đúng độ tuổi' : ''}${t.isActive ? '' : ' (tạm tắt)'}` }));

  function chooseTemplate(id: string) {
    const next = templates.find((t) => t.id === id);
    setForm({ templateId: id, rows: next ? rowsFromTemplate(next) : [], extraDiscountPercent: '0' });
  }

  function buyerForQuote(): { buyerName: string; patientCode: string | null; dob: string; gender: PatientGender; weightText: string | null } | null {
    if (form.buyerMode === 'PATIENT') return form.patient ? { buyerName: form.patient.fullName, patientCode: form.patient.patientCode || null, dob: form.patient.dob, gender: form.patient.gender, weightText } : null;
    const b = form.newBuyer;
    return b.fullName.trim() && dob && b.gender ? { buyerName: b.fullName.trim(), patientCode: null, dob, gender: b.gender, weightText: null } : null;
  }
  const quoteBuyer = buyerForQuote();
  const canPrint = quoteBuyer !== null && template !== undefined && rowsInPack.length > 0;

  function print() {
    if (!quoteBuyer || !template) return;
    onPrint(
      quoteFromForm({
        form,
        buyer: quoteBuyer,
        template,
        price,
        plannedDates,
        vaccineById,
        productNames,
        packNo: pack?.packNo ?? null,
        sellerName: pack?.sellerName ?? user?.displayName ?? user?.fullName ?? '—',
      }),
    );
  }

  async function save(confirm: boolean) {
    const mode = confirm ? 'confirm' : 'draft';
    setShowIssues(mode);
    if (validateSale(form, { confirm, template, vaccineById, today }).length > 0) return;
    const body = buildSaleRequest(form, confirm);
    let saved: VaccinePackDetail | null = null;
    const ok = await run(async () => {
      saved = pack ? await updateMutation.mutateAsync({ id: pack.id, body: { ...body, version: pack.version } }) : await createMutation.mutateAsync(body);
    });
    if (!ok || !saved) return;
    const result: VaccinePackDetail = saved;
    setShowIssues(null);
    if (result.status === 'DRAFT') {
      onSessionChange(sessionFromDetail(result, templates), `Đã lưu nháp ${result.packNo}.`);
      return;
    }
    onSessionChange(
      emptySession(),
      isPending
        ? `Đã lưu gói ${result.packNo}. Hoá đơn chờ thu ở Thu ngân đã cập nhật: ${formatVnd(result.totalAmount)}.`
        : `Đã chốt gói ${result.packNo} cho ${result.buyer.fullName} (${formatVnd(result.totalAmount)}). Mời người mua sang Thu ngân thanh toán.`,
    );
  }

  function resetSession() {
    clear();
    setShowIssues(null);
    setConfirmReset(false);
    onSessionChange(emptySession());
  }

  return (
    <form
      className="space-y-7 pt-3"
      aria-label="Tư vấn gói tiêm"
      onSubmit={(e) => {
        e.preventDefault();
        // Enter = lưu an toàn (nháp, hoặc lưu thay đổi gói chờ thu) — chốt gói phải bấm nút riêng.
        void save(isPending);
      }}
    >
      {pack && (
        <p role="status" className="rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
          {isPending ? (
            <>
              Đang sửa gói <span className="font-semibold">{pack.packNo}</span> đang chờ thu (chốt {pack.confirmedAt ? formatShortDateTimeVn(pack.confirmedAt) : '—'}). Lưu xong, hoá đơn chờ thu ở Thu ngân cập nhật theo; người mua và gói mẫu không đổi được.
            </>
          ) : (
            <>
              Đang mở nháp <span className="font-semibold">{pack.packNo}</span> (lưu lần cuối {formatShortDateTimeVn(pack.savedAt)}
              {pack.autoCancelOn ? `, tự huỷ ${formatDobDisplay(pack.autoCancelOn)}` : ''}).
            </>
          )}
        </p>
      )}

      <BoxedSection badge="1 · Người mua gói">
        {locked ? (
          <BuyerSummary form={form} weightText={weightText} />
        ) : (
          <>
            <div className="mb-3">
              <SegmentedToggle<BuyerMode> items={BUYER_MODES} value={form.buyerMode} ariaLabel="Người mua" onChange={(mode) => setForm({ buyerMode: mode })} />
            </div>
            {form.buyerMode === 'PATIENT' ? (
              <div className="max-w-xl">
                <span className={LABEL} id="sale-patient-label">
                  Chọn bệnh nhân trong danh sách <span className="text-rose-500">*</span>
                </span>
                <PatientPicker value={form.patient} onChange={(patient) => setForm({ patient })} />
                <p className={HINT}>
                  {form.patient
                    ? [
                        formatAgeLabel(form.patient.dob),
                        GENDER_LABEL[form.patient.gender] ?? form.patient.gender,
                        weightText,
                        otherDoses.isSuccess ? (otherPackCount === 0 ? 'chưa có gói nào còn mũi' : `đang có ${otherPackCount} gói còn mũi`) : null,
                      ]
                        .filter(Boolean)
                        .join(' · ') + '.'
                    : 'Gõ tên, mã bệnh nhân hoặc số điện thoại người giám hộ để tìm.'}
                </p>
                <FieldIssue message={issueOf('patient')} />
              </div>
            ) : (
              <NewBuyerFields form={form} onChange={(newBuyer) => setForm({ newBuyer })} issueOf={issueOf} />
            )}
          </>
        )}
      </BoxedSection>

      <BoxedSection badge="2 · Tư vấn gói theo nhu cầu">
        <div className="space-y-3">
          <div className="grid grid-cols-1 items-start gap-x-4 gap-y-3 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <label htmlFor="sale-template" className={LABEL}>
                Gói mẫu để bắt đầu <span className="text-rose-500">*</span>
              </label>
              <Combobox id="sale-template" value={form.templateId} options={templateOptions} placeholder="Chọn gói mẫu" disabled={locked} onChange={chooseTemplate} />
              <p className={HINT}>Gợi ý gói mẫu đúng độ tuổi. Chọn xong, bỏ/thêm mũi, đổi sản phẩm theo nhu cầu người mua.</p>
              <FieldIssue message={issueOf('template')} />
            </div>
            <div className="flex flex-wrap gap-2 lg:pt-7">
              <Button type="button" variant="secondary" disabled={!template || form.rows.length >= MAX_SALE_ITEMS} onClick={() => setForm({ rows: [...form.rows, emptyExtraRow()] })}>
                <Plus size={16} weight="bold" aria-hidden="true" />
                Thêm vắc-xin ngoài mẫu
              </Button>
              <Button type="button" variant="secondary" disabled={!template || !price.isCustomized} onClick={() => template && setForm({ rows: rowsFromTemplate(template) })}>
                Về đúng gói mẫu
              </Button>
            </div>
          </div>

          <div className="scroll-hover overflow-x-auto rounded-lg border border-slate-400">
            <table className="w-full min-w-[880px] border-collapse text-sm" aria-label="Các mũi trong gói đang tư vấn">
              <thead>
                <tr className="border-b-2 border-blue-600 bg-slate-200 text-[13px] font-semibold text-slate-700">
                  <th scope="col" className={`${TH} w-14 text-center`}>Chọn</th>
                  <th scope="col" className={`${TH} w-[26%] text-left`}>Vắc-xin</th>
                  <th scope="col" className={`${TH} text-left`}>Sản phẩm (hãng · nước SX)</th>
                  <th scope="col" className={`${TH} w-24 text-center`}>Mũi</th>
                  <th scope="col" className={`${TH} w-28 text-center`}>Lịch dự kiến</th>
                  <th scope="col" className={`${TH} w-32 text-right`}>Đơn giá</th>
                </tr>
              </thead>
              <tbody>
                {form.rows.map((row, index) => (
                  <SaleRowView
                    key={row.key}
                    row={row}
                    index={index}
                    vaccine={vaccineById.get(row.vaccineId)}
                    vaccines={vaccines}
                    template={template}
                    plannedDate={plannedDates.get(row.key) ?? null}
                    otherPack={row.selected ? otherPacks.get(row.vaccineId) : undefined}
                    issue={issues.find((i) => i.row === index + 1)?.message}
                    productNames={productNames}
                    onChange={(patch) => setRow(row.key, patch)}
                    onRemove={() => setForm({ rows: form.rows.filter((r) => r.key !== row.key) })}
                  />
                ))}
                {form.rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      Chọn gói mẫu để bắt đầu tư vấn.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <FieldIssue message={issueOf('items')} />

          <div className="flex flex-col gap-3.5 lg:flex-row lg:items-stretch">
            <p className="flex-1 rounded-md bg-slate-100 px-3 py-2.5 text-[13px] leading-relaxed text-slate-600">
              <span className="font-semibold">Gói đang tư vấn chỉ thuộc người mua này</span>; gói mẫu giữ nguyên. Dòng vàng là chỗ khác gói mẫu. Lịch dự kiến tự tính từ ngày sinh và khoảng cách tối thiểu
              giữa các mũi, chỉ để tham khảo cho đến khi thanh toán.
            </p>
            <div className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 leading-7 lg:w-80">
              <PriceLine label="Tổng đơn giá" value={formatVnd(price.subtotal)} />
              {price.pricingMode === 'FIXED' ? (
                <PriceLine label="Giá cố định của gói mẫu" value={formatVnd(price.basePrice)} />
              ) : (
                price.discountPercent > 0 && <PriceLine label={`Chiết khấu mẫu ${price.discountPercent}%`} value={`− ${formatVnd(price.templateDiscountAmount)}`} />
              )}
              {template && template.maxExtraDiscountPercent > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="sale-extra" className="text-slate-600">
                    Hạ thêm (tối đa {template.maxExtraDiscountPercent}%)
                  </label>
                  <span className="flex items-center gap-1.5 tabular-nums">
                    <input
                      id="sale-extra"
                      inputMode="numeric"
                      value={form.extraDiscountPercent}
                      onChange={(e) => setForm({ extraDiscountPercent: e.target.value })}
                      className="w-12 rounded-md border border-slate-300 px-1.5 py-0.5 text-center text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                    />
                    % · − {formatVnd(price.extraDiscountAmount)}
                  </span>
                </div>
              )}
              <PriceLine label="Giá gói" value={formatVnd(price.total)} strong />
              {price.unpricedCount > 0 && <p className="text-[13px] leading-snug text-amber-700">Còn {price.unpricedCount} mũi chưa chọn sản phẩm — giá đang tạm tính.</p>}
              <FieldIssue message={issueOf('extraDiscount')} />
            </div>
          </div>
        </div>
      </BoxedSection>

      <RecordFormNotice saveError={saveError} onReload={pack ? () => onReloadPack(pack.id) : undefined} />

      <div className="flex flex-wrap items-center gap-2.5 pb-4">
        <p className="max-w-xl text-[13px] leading-relaxed text-slate-600">
          {isPending ? (
            <>Sửa xong bấm <span className="font-semibold">Lưu thay đổi</span>; in lại danh sách cho khách nếu giá đổi.</>
          ) : (
            <>
              Khi khách chốt: bấm <span className="font-semibold">In danh sách đã chốt</span> đưa khách xem, rồi <span className="font-semibold">Chốt gói &amp; chuyển Thu ngân</span>. Chưa thu sau {AUTO_CANCEL_DAYS} ngày thì gói tự huỷ.
            </>
          )}
        </p>
        <div className="ml-auto flex flex-wrap gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={() => (dirty ? setConfirmReset(true) : resetSession())}>
            {pack ? 'Thôi sửa' : 'Huỷ phiên tư vấn'}
          </Button>
          {!isPending && (
            <Button type="submit" variant="secondary" loading={saving && showIssues === 'draft'} disabled={saving}>
              Lưu nháp
            </Button>
          )}
          <PrintButton documentType="REPORT" onPrint={print} disabled={!canPrint}>
            In danh sách đã chốt
          </PrintButton>
          {isPending ? (
            <Button type="submit" loading={saving} disabled={!dirty}>
              Lưu thay đổi
            </Button>
          ) : (
            <Button type="button" loading={saving && showIssues === 'confirm'} disabled={saving} onClick={() => void save(true)}>
              Chốt gói &amp; chuyển Thu ngân
            </Button>
          )}
        </div>
      </div>

      {confirmReset && (
        <ConfirmDialog
          icon={Warning}
          tone="danger"
          title={pack ? 'Bỏ thay đổi chưa lưu?' : 'Huỷ phiên tư vấn?'}
          note={pack ? `Gói ${pack.packNo} giữ nguyên như lần lưu trước; các thay đổi vừa nhập sẽ bỏ.` : 'Thông tin đang nhập sẽ bỏ, chưa có gì được lưu.'}
          onClose={() => setConfirmReset(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setConfirmReset(false)}>
                Ở lại
              </Button>
              <Button type="button" variant="danger" onClick={resetSession}>
                {pack ? 'Bỏ thay đổi' : 'Huỷ phiên'}
              </Button>
            </>
          }
        />
      )}
    </form>
  );
}

function SaleRowView({
  row,
  index,
  vaccine,
  vaccines,
  template,
  plannedDate,
  otherPack,
  issue,
  productNames,
  onChange,
  onRemove,
}: {
  row: SaleRow;
  index: number;
  vaccine: VaccinePackCatalogVaccine | undefined;
  vaccines: readonly VaccinePackCatalogVaccine[];
  template: VaccinePackTemplate | undefined;
  plannedDate: string | null;
  otherPack: { name: string; doseCount: number } | undefined;
  issue: string | undefined;
  productNames: ProductNameLookup;
  onChange: (patch: Partial<SaleRow>) => void;
  onRemove: () => void;
}) {
  const differs = rowDiffersFromTemplate(row, template);
  const rowClass = `border-b border-slate-200 last:border-0 ${differs ? 'bg-yellow-50' : ''}`;
  const vaccineName = vaccine?.name ?? '';
  const doseCount = vaccine?.doses.length ?? 0;

  if (!row.selected) {
    return (
      <tr className={`${rowClass} text-slate-400`}>
        <td className={`${TD} text-center`}>
          <input type="checkbox" checked={false} onChange={() => onChange({ selected: true })} aria-label={`Chọn lại ${vaccineName} mũi ${row.doseNo}`} className="h-4 w-4 accent-blue-600" />
        </td>
        <td className={TD}>
          <s>{vaccineName}</s>
        </td>
        <td className={TD}>Bỏ khỏi gói riêng</td>
        <td className={`${TD} text-center`}>—</td>
        <td className={`${TD} text-center`}>—</td>
        <td className={`${TD} text-right tabular-nums`}>{formatVnd(0)}</td>
      </tr>
    );
  }

  const product = findProduct(vaccine, row.drugId);
  const productOptions: ComboboxOption[] = (vaccine?.products ?? []).filter((p) => p.isActive || p.drugId === row.drugId).map((p) => ({ value: p.drugId, label: productLabel(p, productNames) }));
  const vaccineOptions: ComboboxOption[] = vaccines.filter((v) => (v.isActive && v.doses.length > 0) || v.id === row.vaccineId).map((v) => ({ value: v.id, label: v.name }));
  const doseOptions: ComboboxOption[] = (vaccine?.doses ?? []).map((d) => ({ value: String(d.doseNo), label: `${d.doseNo}/${doseCount}${d.isBooster ? ' · nhắc lại' : ''}` }));
  const from = lowestPrice(vaccine);

  return (
    <tr className={rowClass}>
      <td className={`${TD} text-center`}>
        <input
          type="checkbox"
          checked
          onChange={() => (row.fromTemplate ? onChange({ selected: false }) : onRemove())}
          aria-label={row.fromTemplate ? `Bỏ ${vaccineName} mũi ${row.doseNo} khỏi gói` : `Bỏ dòng ${index + 1} thêm ngoài mẫu`}
          className="h-4 w-4 accent-blue-600"
        />
      </td>
      <td className={TD}>
        {row.fromTemplate ? (
          <span className="font-medium text-slate-900">{vaccineName}</span>
        ) : (
          <Combobox
            id={`sale-${row.key}-vaccine`}
            value={row.vaccineId}
            options={vaccineOptions}
            placeholder="Chọn vắc-xin"
            dense
            onChange={(v) => {
              const next = vaccines.find((x) => x.id === v);
              onChange({ vaccineId: v, doseNo: next?.doses[0]?.doseNo ?? null, drugId: '' });
            }}
          />
        )}
        {!row.fromTemplate && row.vaccineId !== '' && <span className="mt-0.5 block text-[13px] text-amber-800">Thêm ngoài mẫu</span>}
        {otherPack && (
          <span className="mt-0.5 flex items-center gap-1 text-[13px] text-amber-800">
            <Warning size={14} weight="fill" aria-hidden="true" />
            Đã có trong gói {otherPack.name} còn {otherPack.doseCount} mũi
          </span>
        )}
        {issue && <span className="mt-0.5 block text-[13px] text-rose-600">{issue}</span>}
      </td>
      <td className={TD}>
        <Combobox id={`sale-${row.key}-product`} value={row.drugId} options={productOptions} placeholder="Chọn sản phẩm" disabled={!vaccine} dense onChange={(v) => onChange({ drugId: v })} />
        {rowProductChanged(row, template) && <span className="mt-0.5 block text-[13px] text-amber-800">(đổi từ mẫu)</span>}
      </td>
      <td className={`${TD} text-center`}>
        {row.fromTemplate ? (
          <span className="font-medium tabular-nums">{`${row.doseNo}/${doseCount || row.doseNo}`}</span>
        ) : (
          <Combobox id={`sale-${row.key}-dose`} value={row.doseNo === null ? '' : String(row.doseNo)} options={doseOptions} placeholder="Mũi" disabled={!vaccine} dense onChange={(v) => onChange({ doseNo: Number(v) })} />
        )}
      </td>
      <td className={`${TD} text-center font-medium tabular-nums`}>{plannedDate ? formatDobDisplay(plannedDate) : '—'}</td>
      <td className={`${TD} text-right font-medium tabular-nums`}>
        {product ? (
          product.unitPrice === null ? <span className="text-amber-700">Chưa có giá</span> : formatVnd(product.unitPrice)
        ) : from !== null ? (
          <span className="text-slate-500">từ {formatVnd(from)}</span>
        ) : (
          '—'
        )}
      </td>
    </tr>
  );
}

/** Người mua của gói chờ thu — chỉ xem, không đổi được. */
function BuyerSummary({ form, weightText }: { form: SaleForm; weightText: string | null }) {
  const p = form.patient;
  if (!p) return null;
  return (
    <p className="text-[15px] text-slate-800">
      <span className="font-semibold">{p.fullName}</span> · {p.patientCode} · {[formatAgeLabel(p.dob), GENDER_LABEL[p.gender] ?? p.gender, weightText].filter(Boolean).join(' · ')}
    </p>
  );
}

function NewBuyerFields({ form, onChange, issueOf }: { form: SaleForm; onChange: (next: SaleForm['newBuyer']) => void; issueOf: (field: SaleField) => string | undefined }) {
  const b = form.newBuyer;
  const set = (patch: Partial<SaleForm['newBuyer']>) => onChange({ ...b, ...patch });
  return (
    <div>
      <div className="grid grid-cols-1 gap-x-4 gap-y-3 md:grid-cols-2 xl:grid-cols-[1.4fr_1fr_0.8fr_1.4fr_1fr]">
        <div>
          <label htmlFor="sale-new-name" className={LABEL}>
            Họ tên <span className="text-rose-500">*</span>
          </label>
          <input id="sale-new-name" maxLength={200} value={b.fullName} onChange={(e) => set({ fullName: e.target.value })} className={vaccineInputClassName} />
          <FieldIssue message={issueOf('fullName')} />
        </div>
        <div>
          <label htmlFor="sale-new-dob" className={LABEL}>
            Ngày sinh <span className="text-rose-500">*</span>
          </label>
          <DateInput id="sale-new-dob" value={b.dob} onChange={(v) => set({ dob: v })} />
          <FieldIssue message={issueOf('dob')} />
        </div>
        <div>
          <label htmlFor="sale-new-gender" className={LABEL}>
            Giới tính <span className="text-rose-500">*</span>
          </label>
          <Combobox id="sale-new-gender" value={b.gender} options={GENDER_OPTIONS} placeholder="Chọn" onChange={(v) => set({ gender: v as PatientGender })} />
          <FieldIssue message={issueOf('gender')} />
        </div>
        <div>
          <label htmlFor="sale-new-guardian" className={LABEL}>
            Người giám hộ <span className="text-rose-500">*</span>
          </label>
          <input id="sale-new-guardian" maxLength={200} value={b.guardianName} onChange={(e) => set({ guardianName: e.target.value })} className={vaccineInputClassName} />
          <FieldIssue message={issueOf('guardianName')} />
        </div>
        <div>
          <label htmlFor="sale-new-phone" className={LABEL}>
            Số điện thoại <span className="text-rose-500">*</span>
          </label>
          <input id="sale-new-phone" inputMode="tel" maxLength={15} value={b.phone} onChange={(e) => set({ phone: e.target.value })} className={vaccineInputClassName} />
          <FieldIssue message={issueOf('phone')} />
        </div>
      </div>
      <p className={HINT}>Hồ sơ bệnh nhân chỉ được tạo khi bấm &quot;Chốt gói&quot; (mã bệnh nhân do hệ thống sinh). Người mua từ 18 tuổi cần CCCD thì tạo hồ sơ ở màn Bệnh nhân trước.</p>
    </div>
  );
}

/** Tìm + chọn hồ sơ bệnh nhân (tên, mã, số điện thoại). */
function PatientPicker({ value, onChange }: { value: SaleForm['patient']; onChange: (v: SaleForm['patient']) => void }) {
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q.trim(), 300);
  const search = usePatientSearchQuery(debouncedQ);

  if (value) {
    return (
      <div className="flex min-h-[42px] items-center justify-between gap-2 rounded-md border border-blue-200 bg-blue-50 px-3">
        <span className="text-[15px] text-slate-900">
          <span className="font-semibold">{value.fullName}</span> · {value.patientCode}
        </span>
        <button type="button" onClick={() => onChange(null)} aria-label="Chọn bệnh nhân khác" className="text-slate-500 hover:text-slate-700">
          <X size={15} weight="bold" />
        </button>
      </div>
    );
  }

  const pick = (p: PatientSummary) => {
    onChange({ id: p.id, fullName: p.fullName, patientCode: p.patientCode, dob: p.dob, gender: p.gender });
    setQ('');
  };
  return (
    <div className="relative">
      <MagnifyingGlass size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-labelledby="sale-patient-label" placeholder="Tên, mã bệnh nhân hoặc số điện thoại" className={`${vaccineInputClassName} pl-9`} />
      {debouncedQ !== '' && (search.isSuccess || search.isError) && (
        <div className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
          {search.isError && <p className="px-3 py-2 text-sm text-rose-600">Không tìm được bệnh nhân. Thử lại sau ít phút.</p>}
          {search.isSuccess && search.data.items.length === 0 && <p className="px-3 py-2 text-sm text-slate-500">Không có hồ sơ khớp. Chọn &quot;Khách mới&quot; để nhập nhanh.</p>}
          {search.isSuccess &&
            search.data.items.map((p) => (
              <button key={p.id} type="button" onClick={() => pick(p)} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50">
                <span className="font-medium text-slate-900">{p.fullName}</span> <span className="text-slate-500">· {p.patientCode} · {formatDobDisplay(p.dob)} · {p.phone}</span>
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

function PriceLine({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={`flex justify-between gap-3 ${strong ? 'text-base font-semibold text-slate-900' : ''}`}>
      <span className={strong ? '' : 'text-slate-600'}>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function FieldIssue({ message }: { message: string | undefined }) {
  if (!message) return null;
  return <p className="mt-1 text-[13px] text-rose-600">{message}</p>;
}
