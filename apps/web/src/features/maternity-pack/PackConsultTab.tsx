import { useEffect, useState } from 'react';
import { ArrowCounterClockwise, Plus, Warning } from '@phosphor-icons/react';
import type { MaternityPackDetail, MaternityPackTemplate, MaternityService } from '@nexamed/shared';
import { formatVnd } from '../../shared/format/currency';
import { formatShortDateTimeVn } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { PrintButton } from '../../shared/print/PrintButton';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { InfoStrip } from '../../shared/ui/InfoStrip';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { useAuthStore } from '../auth/auth.store';
import { formatDay, formatGestationalAge } from '../care-episode/pregnancy-view';
import { InputField } from '../obgyn-history/fields';
import { PatientSearchField } from '../patient/PatientSearchField';
import { createMaternityPack, updateMaternityPack } from './maternity-pack.api';
import { useMaternityPackAction, useMaternityPackContextQuery } from './maternity-pack.queries';
import { PACK_LIMITS, emptyRow, hasIssues, isCustomized, isReducedByAge, parseCount, priceOfForm, rowsFromTemplate, selectedRows, serviceValue, toSaleRequest, validateSale, type PackRow, type SaleForm } from './maternity-pack-sale-form';
import { episodeOption, episodeText, weeksText } from './maternity-pack-view';
import { emptySession, isSessionDirty, quoteFromForm, sessionFromDetail, type PackSession } from './pack-session';
import { ExistingPackDialog, OpenEpisodeForPackDialog } from './PackBuyerDialogs';
import { priceLines, type QuoteSheet } from './PackPrintViews';
import { ServicePicker, WeekFields, countInputClass } from './PackRowFields';
import { SumBox } from './SumBox';

interface Props {
  session: PackSession;
  onSessionChange: (next: PackSession, notice?: string) => void;
  templates: readonly MaternityPackTemplate[];
  services: readonly MaternityService[];
  onPrint: (sheet: QuoteSheet) => void;
  /** Mở gói chờ thu hoặc nháp để sửa; cũng dùng khi gói vừa bị người khác sửa. */
  onEditPack: (id: string) => void;
  onViewPack: (id: string, start: 'view' | 'switch') => void;
}

/** Tư vấn và bán gói: chọn người mua, chọn gói mẫu, bớt hoặc thêm dịch vụ, giá tính ngay; lưu nháp hoặc chốt sang Thu ngân. */
export function PackConsultTab({ session, onSessionChange, templates, services, onPrint, onEditPack, onViewPack }: Props) {
  const { form, pack } = session;
  const staffName = useAuthStore((s) => s.user?.displayName ?? s.user?.fullName ?? '');
  const context = useMaternityPackContextQuery(form.patient?.id ?? null);
  const [checked, setChecked] = useState<'draft' | 'confirm' | null>(null);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const action = useMaternityPackAction();
  const { saveError, run, clear } = useSaveAttempt();

  const locked = pack?.status === 'PENDING_PAYMENT';
  const template = templates.find((t) => t.id === form.templateId);
  const episode = context.data?.episode ?? null;
  const gestDays = episode?.gestationalDays ?? null;
  const other = context.data?.currentPack && context.data.currentPack.id !== pack?.id ? context.data.currentPack : null;
  const validate = (mode: 'draft' | 'confirm') => validateSale(form, template, { confirm: mode === 'confirm', hasEpisode: episode !== null });
  const issues = checked ? validate(checked) : { rows: {} as Record<string, string> };
  const dirty = isSessionDirty(session);
  const saving = action.isPending;
  const price = template ? priceOfForm(form, template) : null;

  const setForm = (patch: Partial<SaleForm>, touched = session.touched) => onSessionChange({ ...session, form: { ...form, ...patch }, touched });
  const setRows = (rows: PackRow[]) => setForm({ rows }, true);
  const patchRow = (key: string, patch: Partial<PackRow>) => setRows(form.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  // Biết tuổi thai sau khi đã chọn gói mẫu: bớt lại số lượt, trừ khi người bán đã sửa bảng.
  useEffect(() => {
    if (template && !session.touched && !pack) setForm({ rows: rowsFromTemplate(template, gestDays) });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chỉ tính lại khi tuổi thai đổi
  }, [gestDays]);

  async function save(mode: 'draft' | 'confirm') {
    setChecked(mode);
    if (mode === 'confirm' && form.patient && context.data && (!episode || other)) setDismissedFor(null);
    if (other || (form.patient && !context.data) || hasIssues(validate(mode))) return;
    const body = toSaleRequest(form, mode === 'confirm' || locked);
    let saved: MaternityPackDetail | undefined;
    const ok = await run(async () => {
      saved = (await action.mutateAsync(() => (pack ? updateMaternityPack(pack.id, { ...body, version: pack.version }) : createMaternityPack(body)))) as MaternityPackDetail;
    });
    if (!ok || !saved) return;
    setChecked(null);
    if (saved.status === 'DRAFT') return onSessionChange(sessionFromDetail(saved, templates, services), `Đã lưu nháp ${saved.packNo}.`);
    const amount = formatVnd(saved.totalAmount ?? 0);
    onSessionChange(emptySession(), locked ? `Đã lưu gói ${saved.packNo}, phiếu ở Thu ngân đổi thành ${amount}.` : `Đã chốt gói ${saved.packNo}, ${amount}. Mời người mua sang Thu ngân.`);
  }
  function reset() {
    clear();
    setChecked(null);
    setConfirmReset(false);
    onSessionChange(emptySession());
  }

  const showDialog = context.data && form.patient && dismissedFor !== form.patient.id && !locked;
  const dismiss = () => setDismissedFor(form.patient?.id ?? null);

  const columns: DataTableColumn<PackRow>[] = [
    { key: 'pick', header: 'Chọn', align: 'center', widthClassName: 'w-16', cell: (r) => <input type="checkbox" checked={r.selected} aria-label={`Chọn ${r.name || 'dịch vụ thêm'}`} className="h-4 w-4 accent-blue-600" onChange={() => (r.templateQuantity === null ? setRows(form.rows.filter((x) => x.key !== r.key)) : patchRow(r.key, { selected: !r.selected }))} /> },
    {
      key: 'name',
      header: 'Dịch vụ',
      cell: (r) => (
        <>
          {r.templateQuantity === null ? <ServicePicker id={`pack-row-${r.key}`} row={r} services={services} onChange={(patch) => patchRow(r.key, patch)} /> : <span className={r.selected ? 'font-semibold' : 'text-slate-500'}>{r.name}</span>}
          {issues.rows[r.key] && (
            <span role="alert" className="mt-1 block text-xs font-medium text-rose-600">
              {issues.rows[r.key]}
            </span>
          )}
        </>
      ),
    },
    { key: 'weeks', header: 'Tuần thai', widthClassName: 'w-60', cell: (r) => (r.templateQuantity === null ? <WeekFields row={r} onChange={(patch) => patchRow(r.key, patch)} /> : weeksText({ fromWeek: parseCount(r.fromWeek), toWeek: parseCount(r.toWeek), postpartum: r.postpartum })) },
    { key: 'quantity', header: 'Số lượt', align: 'center', widthClassName: 'w-24', cell: (r) => (r.selected ? <input value={r.quantity} inputMode="numeric" maxLength={2} aria-label={`Số lượt ${r.name || 'dịch vụ thêm'}`} className={countInputClass} onChange={(e) => patchRow(r.key, { quantity: e.target.value })} /> : '0') },
    { key: 'price', header: 'Đơn giá', align: 'right', nowrap: true, cell: (r) => (r.listPrice !== null ? formatVnd(r.listPrice) : r.ref ? <span className="text-amber-700">Chưa có giá</span> : '') },
    { key: 'amount', header: 'Thành tiền', align: 'right', nowrap: true, cell: (r) => r.selected && r.listPrice !== null && <span className="font-semibold">{formatVnd(r.listPrice * (parseCount(r.quantity) ?? 0))}</span> },
  ];

  // Hộp thoại có form riêng nên để ngoài form của tab.
  return (
    <>
      <form
        noValidate
        aria-label="Tư vấn gói thai sản"
        className="flex min-h-full flex-col gap-7 pt-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (!saving) void save(locked ? 'confirm' : 'draft');
        }}
      >
        {pack && (
          <InfoStrip>
            {locked ? `Đang sửa gói ${pack.packNo} chờ thu` : `Đang mở nháp ${pack.packNo}, lưu ${formatShortDateTimeVn(pack.savedAt)}`}
            {pack.autoCancelOn ? `, tự huỷ ${formatDay(pack.autoCancelOn)}` : ''}.
          </InfoStrip>
        )}

        <BoxedSection badge="Người mua gói">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <span id="pack-buyer-label" className="mb-1.5 block text-sm font-semibold text-slate-800">
                Bệnh nhân <span className="text-rose-500">*</span>
              </span>
              {locked ? (
                <p className="py-2 text-[15px] font-semibold text-slate-900">
                  {form.patient?.fullName} · {form.patient?.patientCode}
                </p>
              ) : (
                <PatientSearchField
                  value={form.patient}
                  labelledBy="pack-buyer-label"
                  emptyText="Không có hồ sơ khớp. Tạo hồ sơ ở màn Bệnh nhân trước."
                  onClear={() => setForm({ patient: null })}
                  onPick={(p) => {
                    setDismissedFor(null);
                    setForm({ patient: { id: p.id, fullName: p.fullName, patientCode: p.patientCode, dob: p.dob, gender: p.gender } });
                  }}
                />
              )}
              <Issue text={issues.patient} />
            </div>
            {form.patient && context.data && <InputField id="pack-episode" label="Hồ sơ thai kỳ" required disabled value={episode ? episodeOption(episode) : episodeText(null)} onChange={() => undefined} />}
          </div>
          {context.isError && (
            <div className="mt-3">
              <RecordLoadError error={context.error} fallbackMessage="Không tải được hồ sơ thai kỳ." onRetry={() => void context.refetch()} fallbackTo="/maternity-packs" fallbackLabel="Về Gói thai sản" />
            </div>
          )}
          {context.data && !showDialog && !locked && (other || !episode) && (
            <InfoStrip
              className="mt-3"
              action={
                <Button type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" onClick={() => setDismissedFor(null)}>
                  {other ? 'Xem' : 'Mở hồ sơ thai kỳ'}
                </Button>
              }
            >
              {other ? `Thai kỳ này đang có ${other.name}.` : 'Lưu nháp được, chốt gói cần hồ sơ thai kỳ.'}
            </InfoStrip>
          )}
        </BoxedSection>

        <BoxedSection badge="Nội dung gói">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-end gap-2.5">
              <div className="min-w-72 flex-1">
                <label htmlFor="pack-template" className="mb-1.5 block text-sm font-semibold text-slate-800">
                  Gói mẫu <span className="text-rose-500">*</span>
                </label>
                <Combobox
                  id="pack-template"
                  value={form.templateId}
                  disabled={locked}
                  placeholder={templates.some((t) => t.isActive) ? 'Chọn gói mẫu' : 'Chưa có gói mẫu nào đang bán'}
                  options={templates.filter((t) => t.isActive || t.id === form.templateId).map((t) => ({ value: t.id, label: t.name }))}
                  onChange={(id) => {
                    const next = templates.find((t) => t.id === id);
                    setForm({ templateId: id, rows: next ? rowsFromTemplate(next, gestDays) : [], extraDiscountPercent: '0' }, false);
                  }}
                />
              </div>
              <Button type="button" variant="secondary" disabled={!template || form.rows.length >= PACK_LIMITS.items} onClick={() => setRows([...form.rows, emptyRow()])}>
                <Plus size={15} weight="bold" aria-hidden="true" />
                Thêm dịch vụ
              </Button>
              <Button type="button" variant="secondary" disabled={!template || !isCustomized(form.rows)} onClick={() => template && setRows(rowsFromTemplate(template, null))}>
                <ArrowCounterClockwise size={15} weight="bold" aria-hidden="true" />
                Về đúng gói mẫu
              </Button>
            </div>
            <Issue text={issues.template ?? issues.items} />
            {!pack && !session.touched && gestDays !== null && isReducedByAge(template, gestDays) && <InfoStrip>Thai {formatGestationalAge(gestDays).replace(/ \d+ ngày$/, '')}: đã bớt các lượt của tuần trước. Tích lại nếu vẫn cần.</InfoStrip>}
            <DataTable ariaLabel="Dịch vụ của gói đang tư vấn" entry columns={columns} rows={form.rows} getRowKey={(r) => r.key} minWidth={900} empty="Chọn gói mẫu để bắt đầu." />
            {template && price && (
              <div className="flex flex-wrap items-end justify-between gap-4">
                {template.maxExtraDiscountPercent > 0 ? <InputField id="pack-extra" className="w-52" label={`Giảm thêm (tối đa ${template.maxExtraDiscountPercent}%)`} numeric maxLength={3} suffix="%" value={form.extraDiscountPercent} error={issues.extra} onChange={(extraDiscountPercent) => setForm({ extraDiscountPercent })} /> : <span />}
                <div>
                  <SumBox boxed={false} rows={priceLines(price)} />
                  {price.unpricedCount > 0 && !price.fixed && <p className="mt-1 text-right text-[13px] font-semibold text-amber-800">Còn {price.unpricedCount} dịch vụ chưa có giá.</p>}
                </div>
              </div>
            )}
          </div>
        </BoxedSection>

        <RecordFormNotice saveError={saveError} onReload={pack ? () => onEditPack(pack.id) : undefined} />

        <div className="sticky bottom-0 z-10 -mx-1 mt-auto flex flex-wrap justify-end gap-2 border-t border-slate-200 bg-white px-1 py-3">
          {(pack || dirty) && (
            <Button type="button" variant="secondary" disabled={saving} onClick={() => (dirty ? setConfirmReset(true) : reset())}>
              {pack ? 'Thôi sửa' : 'Bỏ phiên tư vấn'}
            </Button>
          )}
          {!locked && (
            <Button type="submit" variant="secondary" loading={saving && checked === 'draft'} disabled={saving}>
              Lưu nháp
            </Button>
          )}
          <PrintButton
            documentType="REPORT"
            disabled={!template || !context.data || selectedRows(form.rows).every((r) => r.ref === '')}
            onPrint={() => template && context.data && onPrint(quoteFromForm({ ...form, rows: form.rows.filter((r) => serviceValue(r) !== '') }, template, context.data.buyer, episode, pack?.packNo ?? null, pack?.sellerName ?? staffName))}
          >
            In báo giá
          </PrintButton>
          {locked ? (
            <Button type="submit" loading={saving} disabled={!dirty}>
              Lưu thay đổi
            </Button>
          ) : (
            <Button type="button" loading={saving && checked === 'confirm'} disabled={saving} onClick={() => void save('confirm')}>
              Chốt gói &amp; chuyển Thu ngân
            </Button>
          )}
        </div>

      </form>
      {confirmReset && (
        <ConfirmDialog
          icon={Warning}
          tone="danger"
          title="Bỏ thay đổi chưa lưu"
          note={pack ? `Gói ${pack.packNo} giữ như lần lưu trước.` : 'Thông tin đang nhập sẽ mất.'}
          onClose={() => setConfirmReset(false)}
          actions={
            <>
              <Button type="button" variant="secondary" onClick={() => setConfirmReset(false)}>
                Ở lại
              </Button>
              <Button type="button" variant="danger" onClick={reset}>
                Bỏ thay đổi
              </Button>
            </>
          }
        />
      )}
      {showDialog && other && <ExistingPackDialog context={context.data} onClose={dismiss} onView={() => onViewPack(other.id, 'view')} onChangePack={() => onViewPack(other.id, 'switch')} onEdit={() => onEditPack(other.id)} />}
      {showDialog && !other && !episode && <OpenEpisodeForPackDialog buyer={context.data.buyer} onClose={dismiss} />}
    </>
  );
}

function Issue({ text }: { text: string | undefined }) {
  return text ? (
    <p role="alert" className="mt-1 text-xs font-medium text-rose-600">
      {text}
    </p>
  ) : null;
}
