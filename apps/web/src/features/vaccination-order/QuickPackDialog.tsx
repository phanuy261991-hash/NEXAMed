import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Package } from '@phosphor-icons/react';
import type { PatientGender, SaveVaccinationOrderRequest } from '@nexamed/shared';
import { formatAgeLabel } from '../../shared/format/age';
import { formatVnd } from '../../shared/format/currency';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ENTRY_TABLE_HEAD_ROW_CLASS, entryCellClass } from '../../shared/ui/table-style';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import type { ProductNameLookup } from '../vaccine/useProductNameLookup';
import { PriceLine, SaleRowView } from '../vaccine/VaccinePackConsultTab';
import { buildSaleRequest, computeSalePrice, emptySaleForm, packRows, planSaleDates, rowsFromTemplate, templateFitsAge, validateSale, type SaleForm, type SaleRow } from '../vaccine/vaccine-pack-sale-form';
import { useVaccinePackOtherDosesQuery, useVaccinePackSaleCatalogQuery } from '../vaccine/vaccine-pack-sale.queries';
import { useQuickVaccinationPackMutation } from './vaccination-order.queries';

export interface QuickPackPatient {
  id: string;
  fullName: string;
  patientCode: string;
  dob: string;
  gender: PatientGender;
}

/**
 * "Tạo gói nhanh tại đây" (docs/DECISIONS.md #341 lát 4a, mockup K): cùng thành phần tư vấn với menu "Bán gói tiêm" nhưng người mua là bệnh nhân đang khám. Chốt = gói "Chờ thanh
 * toán" (hoá đơn ở Thu ngân) + các mũi có lịch hôm nay thêm vào chỉ định đang soạn, một lần gửi. Lỗi giữ nguyên lựa chọn.
 */
export function QuickPackDialog({
  encounterId,
  patient,
  productNames,
  buildOrder,
  takenVaccineIds,
  onDone,
  onClose,
}: {
  encounterId: string;
  patient: QuickPackPatient;
  productNames: ProductNameLookup;
  /** Danh sách chỉ định đang soạn (chưa lưu) — gửi kèm để không mất. */
  buildOrder: () => SaveVaccinationOrderRequest;
  /** Vắc-xin đã có trong chỉ định hôm nay (phiếu đã ký hoặc đang soạn) — mũi có lịch hôm nay của vắc-xin này không thêm lại. */
  takenVaccineIds: ReadonlySet<string>;
  onDone: (todayCount: number) => void;
  onClose: () => void;
}) {
  const catalog = useVaccinePackSaleCatalogQuery();
  const otherDoses = useVaccinePackOtherDosesQuery(patient.id);
  const mutation = useQuickVaccinationPackMutation(encounterId);
  const { saveError, run } = useSaveAttempt();
  const today = getVietnamTodayDateString();
  const [form, setForm] = useState<SaleForm>(() => ({
    ...emptySaleForm(),
    patient: { id: patient.id, fullName: patient.fullName, patientCode: patient.patientCode, dob: patient.dob, gender: patient.gender },
  }));
  const [showIssues, setShowIssues] = useState(false);

  const templates = catalog.data?.items ?? [];
  const vaccines = useMemo(() => catalog.data?.vaccines ?? [], [catalog.data]);
  const vaccineById = useMemo(() => new Map(vaccines.map((v) => [v.id, v])), [vaccines]);
  const template = templates.find((t) => t.id === form.templateId);
  const plannedDates = useMemo(() => planSaleDates(patient.dob, today, packRows(form), vaccineById), [patient.dob, today, form, vaccineById]);
  const price = computeSalePrice(form, template, vaccineById);
  const issues = showIssues ? validateSale(form, { confirm: true, template, vaccineById, today }) : [];
  const isToday = (r: SaleRow) => plannedDates.get(r.key) === today && !takenVaccineIds.has(r.vaccineId);
  const todayRows = packRows(form).filter(isToday);

  const otherPacks = new Map<string, { name: string; doseCount: number }>();
  for (const item of otherDoses.data?.items ?? []) otherPacks.set(item.vaccineId, { name: item.name, doseCount: item.doseCount });

  const templateOptions: ComboboxOption[] = templates
    .filter((t) => t.isActive)
    .map((t) => ({ t, fits: templateFitsAge(t, patient.dob, today) }))
    .sort((a, b) => Number(b.fits) - Number(a.fits))
    .map(({ t, fits }) => ({ value: t.id, label: `${t.name}${fits ? ' · đúng độ tuổi' : ''}` }));

  const setRow = (key: string, patch: Partial<SaleRow>) => setForm((f) => ({ ...f, rows: f.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setShowIssues(true);
    if (validateSale(form, { confirm: true, template, vaccineById, today }).length > 0) return;
    const rows = packRows(form);
    const sale = buildSaleRequest(form, true);
    const todayIndexes = rows.flatMap((r, i) => (isToday(r) ? [i] : []));
    const ok = await run(() => mutation.mutateAsync({ templateId: sale.templateId, extraDiscountPercent: sale.extraDiscountPercent, items: sale.items, todayIndexes, order: buildOrder() }));
    if (ok) onDone(todayIndexes.length);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/45 p-4 pt-8">
      <form onSubmit={(e) => void handleSubmit(e)} className="w-full max-w-[1060px] rounded-xl bg-white p-6 shadow-xl" aria-label="Tạo gói tiêm nhanh">
        <ModalHeader
          icon={Package}
          title={`Tạo gói tiêm nhanh · ${patient.fullName} (${formatAgeLabel(patient.dob)})`}
          right={
            <Link to="/vaccination/packs" target="_blank" rel="noreferrer" className="text-[13px] font-semibold text-blue-700 hover:underline">
              Mở đầy đủ ở menu Bán gói tiêm ↗
            </Link>
          }
          onClose={onClose}
        />

        {catalog.isPending && <Skeleton className="h-48 w-full" />}
        {catalog.isError && <ErrorBanner error={catalog.error} message="Không tải được danh mục gói tiêm mẫu." onRetry={() => void catalog.refetch()} />}
        {catalog.isSuccess && (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 items-end gap-x-4 gap-y-2 lg:grid-cols-[1.2fr_1fr]">
              <div>
                <label htmlFor="quick-pack-template" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Gói mẫu để bắt đầu <span className="text-rose-500">*</span>
                </label>
                <Combobox
                  id="quick-pack-template"
                  value={form.templateId}
                  options={templateOptions}
                  placeholder="Chọn gói mẫu"
                  onChange={(id) => {
                    const next = templates.find((t) => t.id === id);
                    setForm((f) => ({ ...f, templateId: id, rows: next ? rowsFromTemplate(next) : [], extraDiscountPercent: '0' }));
                  }}
                />
                {issues.find((i) => i.field === 'template') && <p className="mt-1 text-[13px] text-rose-600">Chọn gói mẫu.</p>}
              </div>
              <p className="pb-2 text-[13px] text-slate-500">Bệnh nhân đang khám nên chọn sẵn, không phải tìm người mua.</p>
            </div>

            <div className="scroll-hover max-h-[46vh] overflow-auto rounded-lg border border-slate-400">
              <table className="w-full min-w-[880px] border-collapse text-sm" aria-label="Các mũi trong gói tạo nhanh">
                <thead>
                  <tr className={ENTRY_TABLE_HEAD_ROW_CLASS}>
                    <th scope="col" className={entryCellClass('center', 'w-14')}>Chọn</th>
                    <th scope="col" className={entryCellClass('left', 'w-[26%]')}>Vắc-xin</th>
                    <th scope="col" className={entryCellClass('left')}>Sản phẩm (hãng · nước SX)</th>
                    <th scope="col" className={entryCellClass('center', 'w-24')}>Mũi</th>
                    <th scope="col" className={entryCellClass('center', 'w-28')}>Lịch dự kiến</th>
                    <th scope="col" className={entryCellClass('right', 'w-32')}>Đơn giá</th>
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
                      onRemove={() => setForm((f) => ({ ...f, rows: f.rows.filter((r) => r.key !== row.key) }))}
                    />
                  ))}
                  {form.rows.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                        Chọn gói mẫu để bắt đầu.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {issues.find((i) => i.field === 'items' && i.row === undefined) && <p className="text-[13px] text-rose-600">{issues.find((i) => i.field === 'items' && i.row === undefined)?.message}</p>}

            <div className="flex flex-col gap-3.5 lg:flex-row lg:items-stretch">
              <p className="flex-1 rounded-md bg-slate-100 px-3 py-2.5 text-[13px] leading-relaxed text-slate-600">
                {todayRows.length > 0 ? `Mũi có lịch HÔM NAY (${todayRows.length} mũi) được thêm vào chỉ định, nhãn ` : 'Chưa có mũi nào có lịch hôm nay. Mũi trong gói mang nhãn '}
                <StatusBadge tone="teal">Trong gói</StatusBadge> <span className="text-amber-800">chờ thanh toán</span>. Các mũi còn lại xếp lịch sau khi Thu ngân thu tiền gói. Chưa thanh toán thì không vào hàng đợi tiêm.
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
                    <label htmlFor="quick-pack-extra" className="text-slate-600">
                      Hạ thêm (tối đa {template.maxExtraDiscountPercent}%)
                    </label>
                    <span className="flex items-center gap-1.5 tabular-nums">
                      <input
                        id="quick-pack-extra"
                        inputMode="numeric"
                        value={form.extraDiscountPercent}
                        onChange={(e) => setForm((f) => ({ ...f, extraDiscountPercent: e.target.value }))}
                        className="w-12 rounded-md border border-slate-300 px-1.5 py-0.5 text-center text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                      />
                      % · − {formatVnd(price.extraDiscountAmount)}
                    </span>
                  </div>
                )}
                <PriceLine label="Giá gói" value={formatVnd(price.total)} strong />
                {issues.find((i) => i.field === 'extraDiscount') && <p className="text-[13px] text-rose-600">{issues.find((i) => i.field === 'extraDiscount')?.message}</p>}
              </div>
            </div>
          </div>
        )}

        <div className="mt-3">
          <RecordFormNotice saveError={saveError} />
        </div>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Huỷ
          </Button>
          <Button type="button" variant="secondary" onClick={() => window.open('/vaccination/packs', '_blank', 'noopener')}>
            Chuyển sang menu Bán gói tiêm
          </Button>
          <Button type="submit" loading={mutation.isPending} disabled={!catalog.isSuccess}>
            Chốt gói &amp; thêm mũi hôm nay vào chỉ định
          </Button>
        </div>
      </form>
    </div>
  );
}
