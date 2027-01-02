import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { CaretDown, CheckCircle, Lock, Plus, Prohibit, Syringe } from '@phosphor-icons/react';
import type { GetVaccinationOrderResponse, PatientGender, VaccinationOrder, VaccinationOrderItem } from '@nexamed/shared';
import { VACCINATION_NOT_GIVEN_REASON_LABELS } from '../vaccination-queue/vaccination-labels';
import { formatVnd } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { formatClockTime, formatShortDateTimeVn } from '../../shared/format/time';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { PrintButton } from '../../shared/print/PrintButton';
import { BoxedSection } from '../../shared/ui/BoxedSection';
import { Button } from '../../shared/ui/Button';
import { Combobox, type ComboboxOption } from '../../shared/ui/Combobox';
import { EmptyState } from '../../shared/ui/EmptyState';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ReasonConfirmDialog } from '../../shared/ui/ReasonConfirmDialog';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { ENTRY_TABLE_FRAME_CLASS, ENTRY_TABLE_HEAD_ROW_CLASS, TABLE_BODY_ROW_CLASS, TABLE_FRAME_CLASS, TABLE_HEAD_ROW_CLASS, entryCellClass, headCellClass } from '../../shared/ui/table-style';
import { useHasPermission } from '../auth/usePermission';
import { useProductNameLookup, type ProductNameLookup } from '../vaccine/useProductNameLookup';
import { productLabel } from '../vaccine/vaccine-pack-form';
import { SingleStockDialog } from '../vaccine-plan/SingleStockDialog';
import { singleShortages, type SingleShortage } from '../vaccine-plan/stock-warning';
import { useCheckOrderAvailability } from '../vaccine-plan/vaccine-plan.queries';
import { VaccinationKindBadge } from './VaccinationKindBadge';
import { QuickPackDialog } from './QuickPackDialog';
import {
  SCHEDULE_TAG_BADGE,
  VACCINATION_NOTE_MAX,
  VACCINATION_REASON_MAX,
  buildDraftRequest,
  draftOrderOf,
  draftSignature,
  dueDoses,
  initialDraft,
  packAlternativeOf,
  productOfRow,
  rowFromPackDose,
  signedOrdersOf,
  signedVaccineIds,
  singleRow,
  singleTotal,
  validateDraft,
  type Draft,
  type DraftRow,
} from './vaccination-order-form';
import { useCancelVaccinationItemMutation, usePrintVaccinationOrderMutation, useSaveAndSignVaccinationMutation, useSaveVaccinationDraftMutation, useVaccinationOrdersQuery } from './vaccination-order.queries';
import { VaccinationOrderPrintView, type VaccinationPrintPatient } from './VaccinationOrderPrintView';

/** Ô bảng danh sách (9f) và bảng nhập liệu (9i) của tab này: chữ trái, mã mũi/ngày/trạng thái giữa, tiền/thao tác phải. */
const LIST = { left: headCellClass('left'), center: headCellClass('center'), right: headCellClass('right') };
const ENTRY = { left: entryCellClass('left'), center: entryCellClass('center'), right: entryCellClass('right') };
const INPUT = 'w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-sm font-normal text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-50';

export interface VaccinationOrderPatient extends VaccinationPrintPatient {
  id: string;
  gender: PatientGender;
}

/**
 * Tab "Chỉ định tiêm" của màn khám (docs/DECISIONS.md #341 lát 4a, mockup J/A/F/K). Lần đầu mở khi bệnh nhân có mũi gói đến hạn → màn J (tick các mũi hôm nay, bỏ tick ghi lý do);
 * còn lại → màn A (mũi trong gói / tiêm lẻ / tạo gói nhanh). "In & ký phiếu chỉ định tiêm" lưu nháp rồi ký: tiền tiêm lẻ vào Thu ngân ngay, lượt khám vẫn đang khám. Phiếu đã ký
 * chỉ "Huỷ chỉ định" từng mũi (có lý do); thêm mũi sau khi ký = phiếu bổ sung. Nháp còn mũi chưa ký thì "Hoàn tất khám" bị chặn (`onPendingChange`).
 */
export function VaccinationOrderPanel({
  encounterId,
  isEditableEncounter,
  isCancelledEncounter,
  patient,
  onPendingChange,
}: {
  encounterId: string;
  /** Lượt khám đang khám — chỉ lúc này soạn/ký được chỉ định. */
  isEditableEncounter: boolean;
  isCancelledEncounter: boolean;
  patient: VaccinationOrderPatient;
  /** `true` = còn mũi chưa ký (nháp đã lưu có mũi, hoặc vừa thêm/sửa mà chưa ký). */
  onPendingChange: (pending: boolean) => void;
}) {
  const canCreate = useHasPermission('clinical_order', 'create');
  const canSellPack = useHasPermission('vaccine_pack', 'sell');
  const canEdit = canCreate && isEditableEncounter;
  const query = useVaccinationOrdersQuery(encounterId);
  const productNames = useProductNameLookup();
  const data = query.data;

  const serverDraft = draftOrderOf(data);
  const signedOrders = signedOrdersOf(data);
  const serverKey = `${encounterId}:${serverDraft?.id ?? 'none'}:${serverDraft?.version ?? 0}:${signedOrders.length}`;
  const [draft, setDraft] = useState<Draft>({ rows: [], skipped: {} });
  const [baseline, setBaseline] = useState('');
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [view, setView] = useState<'J' | 'A'>('A');
  useEffect(() => {
    if (!data || loadedFor === serverKey) return;
    const next = initialDraft(data);
    setDraft(next);
    setBaseline(draftSignature(next));
    if (loadedFor === null) setView(data.orders.length === 0 && dueDoses(data).length > 0 ? 'J' : 'A');
    setLoadedFor(serverKey);
  }, [data, serverKey, loadedFor]);

  const dirty = loadedFor === serverKey && draftSignature(draft) !== baseline;
  const serverDraftHasItems = (serverDraft?.items ?? []).some((i) => i.status === 'ORDERED');
  const pending = serverDraftHasItems || (dirty && draft.rows.length > 0);
  const pendingRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (pendingRef.current === pending) return;
    pendingRef.current = pending;
    onPendingChange(pending);
  }, [pending, onPendingChange]);

  const saveMutation = useSaveVaccinationDraftMutation(encounterId);
  const signMutation = useSaveAndSignVaccinationMutation(encounterId);
  const { saveError, run, clear } = useSaveAttempt();
  const [issues, setIssues] = useState<string[]>([]);
  const [savedFlash, setSavedFlash] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [shortages, setShortages] = useState<SingleShortage[]>([]);
  const availabilityCheck = useCheckOrderAvailability();
  const [notice, setNotice] = useState<string | null>(null);
  const [printJob, setPrintJob] = useState<{ order: VaccinationOrder; at: string } | null>(null);
  const printMutation = usePrintVaccinationOrderMutation(encounterId);

  useEffect(() => {
    if (!printJob) return;
    const timer = setTimeout(() => window.print(), 300);
    const done = () => setPrintJob(null);
    window.addEventListener('afterprint', done, { once: true });
    return () => {
      clearTimeout(timer);
      window.removeEventListener('afterprint', done);
    };
  }, [printJob]);

  function print(order: VaccinationOrder) {
    // Ghi nhật ký "in" rồi mới in; nhật ký lỗi không chặn việc in.
    void printMutation
      .mutateAsync(order.id)
      .catch(() => undefined)
      .finally(() => setPrintJob({ order, at: new Date().toISOString() }));
  }

  function check(): boolean {
    if (!data) return false;
    const found = validateDraft(draft, data).map((i) => i.message);
    setIssues(found);
    return found.length === 0;
  }

  async function handleSaveDraft() {
    if (!data || !check()) return;
    setSavedFlash(false);
    const ok = await run(() => saveMutation.mutateAsync(buildDraftRequest(draft, data)));
    if (ok) {
      setSavedFlash(true);
      setTimeout(() => setSavedFlash(false), 2500);
    }
  }

  /** `confirmed` = bác sĩ đã xem cảnh báo thiếu hàng và chọn "Vẫn chỉ định" (docs/DECISIONS.md #345: chỉ báo, không chặn). */
  async function handleSign(confirmed = false) {
    if (!data || !check()) return;
    if (draft.rows.length === 0) {
      setIssues(['Chưa có mũi nào để ký.']);
      return;
    }
    if (!confirmed) {
      const singles = draft.rows.flatMap((r) => (r.kind === 'SINGLE' && r.drugId ? [{ drugId: r.drugId, name: productOfRow(r, data)?.name ?? '' }] : []));
      const found = singleShortages(singles, await availabilityCheck.check(singles.map((s) => s.drugId)));
      if (found.length > 0) return setShortages(found);
    }
    setShortages([]);
    const before = new Set(signedOrdersOf(data).map((o) => o.id));
    let signed: VaccinationOrder | undefined;
    const ok = await run(async () => {
      const res = await signMutation.mutateAsync(buildDraftRequest(draft, data));
      signed = signedOrdersOf(res).find((o) => !before.has(o.id));
    });
    if (ok && signed) {
      setView('A');
      print(signed);
    }
  }

  const setRow = (key: string, patch: Partial<DraftRow>) => setDraft((d) => ({ ...d, rows: d.rows.map((r) => (r.key === key ? { ...r, ...patch } : r)) }));
  const removeRow = (row: DraftRow, skipReason?: string) =>
    setDraft((d) => {
      const skipped = { ...d.skipped };
      if (skipReason !== undefined && row.packItemId) skipped[row.packItemId] = skipReason;
      return { rows: d.rows.filter((r) => r.key !== row.key), skipped };
    });

  if (query.isPending) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  if (query.isError || !data) return <ErrorBanner error={query.error} message="Không tải được chỉ định tiêm của lượt khám." onRetry={() => void query.refetch()} />;

  const saving = saveMutation.isPending || signMutation.isPending || availabilityCheck.checking;
  const due = dueDoses(data);
  const showJ = view === 'J' && canEdit && signedOrders.length === 0;

  return (
    <div className="flex flex-col gap-5">
      {!canEdit && (
        <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {!canCreate ? 'Bạn chỉ có quyền xem chỉ định tiêm của lượt khám này.' : isCancelledEncounter ? 'Lượt khám đã huỷ — chỉ xem được chỉ định tiêm.' : 'Lượt khám không còn ở trạng thái đang khám — chỉ xem và huỷ được chỉ định đã ký.'}
        </p>
      )}

      {signedOrders.map((order) => (
        <SignedOrderBlock key={order.id} encounterId={encounterId} order={order} canCancel={canCreate && !isCancelledEncounter} productNames={productNames} onPrint={() => print(order)} printing={printMutation.isPending} />
      ))}

      {showJ ? (
        <DueDosesView data={data} draft={draft} due={due} productNames={productNames} onToggle={(dose, on) => (on ? setDraft((d) => ({ rows: [...d.rows, rowFromPackDose(dose)], skipped: omit(d.skipped, dose.packItemId) })) : setDraft((d) => ({ rows: d.rows.filter((r) => r.packItemId !== dose.packItemId), skipped: { ...d.skipped, [dose.packItemId]: '' } })))} onReason={(id, reason) => setDraft((d) => ({ ...d, skipped: { ...d.skipped, [id]: reason } }))} />
      ) : (
        canEdit && (
          <OrderEditor
            data={data}
            draft={draft}
            supplementary={signedOrders.length > 0}
            productNames={productNames}
            canSellPack={canSellPack}
            onAdd={(row) => setDraft((d) => ({ rows: [...d.rows, row], skipped: row.packItemId ? omit(d.skipped, row.packItemId) : d.skipped }))}
            onChange={setRow}
            onRemove={removeRow}
            onQuickPack={() => setQuickOpen(true)}
          />
        )
      )}

      {!canEdit && signedOrders.length === 0 && <EmptyState icon={Syringe} title="Chưa có chỉ định tiêm" description="Lượt khám này chưa ký phiếu chỉ định tiêm nào." />}

      {canEdit && (
        <>
          {issues.length > 0 && (
            <ul role="alert" className="space-y-0.5 rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-[13px] font-semibold text-rose-700">
              {issues.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
          {notice && <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-[13px] font-semibold text-emerald-800">{notice}</p>}
          <RecordFormNotice saveError={saveError} onReload={() => void query.refetch().then(() => clear())} />
          <OrderFooter
            showJ={showJ}
            draft={draft}
            data={data}
            dirty={dirty}
            savedFlash={savedFlash}
            saving={saving}
            savingDraft={saveMutation.isPending}
            onShowA={() => setView('A')}
            onSave={() => void handleSaveDraft()}
            onSign={() => void handleSign()}
          />
        </>
      )}

      {shortages.length > 0 && <SingleStockDialog shortages={shortages} onBack={() => setShortages([])} onContinue={() => void handleSign(true)} />}

      {quickOpen && (
        <QuickPackDialog
          encounterId={encounterId}
          patient={patient}
          productNames={productNames}
          buildOrder={() => buildDraftRequest(draft, data)}
          takenVaccineIds={new Set([...signedVaccineIds(data).keys(), ...draft.rows.map((r) => r.vaccineId)])}
          onClose={() => setQuickOpen(false)}
          onDone={(count) => {
            setQuickOpen(false);
            setView('A');
            setNotice(count > 0 ? `Đã chốt gói (chờ thanh toán) và thêm ${count} mũi hôm nay vào chỉ định.` : 'Đã chốt gói (chờ thanh toán). Không có mũi nào có lịch hôm nay.');
          }}
        />
      )}

      {printJob && <VaccinationOrderPrintView order={printJob.order} patient={patient} productNames={productNames} printedAt={printJob.at} />}
    </div>
  );
}

function omit(record: Record<string, string>, key: string): Record<string, string> {
  const next = { ...record };
  delete next[key];
  return next;
}

// ------------------------------------------------------------------------------------------ màn J

function DueDosesView({
  data,
  draft,
  due,
  productNames,
  onToggle,
  onReason,
}: {
  data: GetVaccinationOrderResponse;
  draft: Draft;
  due: GetVaccinationOrderResponse['packDoses'];
  productNames: ProductNameLookup;
  onToggle: (dose: GetVaccinationOrderResponse['packDoses'][number], on: boolean) => void;
  onReason: (packItemId: string, reason: string) => void;
}) {
  const ticked = new Set(draft.rows.map((r) => r.packItemId));
  const packNames = [...new Set(due.map((d) => d.pack.name))].join(', ');
  const next = data.packDoses
    .filter((d) => d.plannedDate !== null && !due.some((x) => x.packItemId === d.packItemId))
    .sort((a, b) => (a.plannedDate ?? '').localeCompare(b.plannedDate ?? ''))
    .slice(0, 5);
  return (
    <>
      <p className="text-sm font-semibold text-slate-700">Có mũi đến ngày dự kiến hôm nay</p>
      <BoxedSection badge={`Hôm nay · theo ${packNames}`} className="bg-white !p-4 !pt-7">
        <div className={TABLE_FRAME_CLASS}>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className={TABLE_HEAD_ROW_CLASS}>
                <th className={`${LIST.center} w-16`}>Tiêm</th>
                <th className={LIST.left}>Vắc-xin</th>
                <th className={LIST.left}>Sản phẩm (hãng · nước SX)</th>
                <th className={`${LIST.center} w-20`}>Mũi</th>
                <th className={`${LIST.center} w-48`}>Thanh toán</th>
              </tr>
            </thead>
            <tbody>
              {due.map((dose) => {
                const on = ticked.has(dose.packItemId);
                const reason = draft.skipped[dose.packItemId];
                return (
                  <Fragment key={dose.packItemId}>
                    <tr className={TABLE_BODY_ROW_CLASS}>
                      <td className={LIST.center}>
                        <input type="checkbox" checked={on} onChange={(e) => onToggle(dose, e.target.checked)} aria-label={`Tiêm ${dose.vaccineName} hôm nay`} className="h-4 w-4 accent-blue-600" />
                      </td>
                      <td className={`${LIST.left} font-medium text-slate-900`}>{dose.vaccineName}</td>
                      <td className={LIST.left}>{dose.product ? productLabel(dose.product, productNames) : '—'}</td>
                      <td className={`${LIST.center} tabular-nums`}>{`${dose.doseNo}/${dose.doseCount}`}</td>
                      <td className={LIST.center}>{dose.pack.status === 'PAID' ? <StatusBadge tone="success">Đã trả trong gói</StatusBadge> : <StatusBadge tone="warning">Gói chờ thanh toán</StatusBadge>}</td>
                    </tr>
                    {!on && reason !== undefined && (
                      <tr className="border-b border-slate-200 bg-amber-50/60">
                        <td />
                        <td colSpan={4} className="px-4 py-2">
                          <label className="flex items-center gap-2 text-[13px] font-semibold text-slate-800">
                            <span className="flex-none">Lý do không tiêm hôm nay <span className="text-rose-500">*</span></span>
                            <input value={reason} maxLength={VACCINATION_REASON_MAX} onChange={(e) => onReason(dose.packItemId, e.target.value)} placeholder="VD: bé đang sốt" className={INPUT} />
                          </label>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[13px] text-slate-500">Bỏ tick mũi không tiêm hôm nay và ghi lý do; mũi đó giữ nguyên ngày dự kiến.</p>
      </BoxedSection>

      {next.length > 0 && (
        <BoxedSection badge="Lần tiêm kế tiếp" className="bg-white !p-4 !pt-7">
          <div className={TABLE_FRAME_CLASS}>
            <table className="w-full border-collapse text-sm">
              <tbody>
                {next.map((d) => (
                  <tr key={d.packItemId} className={TABLE_BODY_ROW_CLASS}>
                    <td className={`${LIST.center} w-32 font-semibold tabular-nums`}>{d.plannedDate ? formatDobDisplay(d.plannedDate) : '—'}</td>
                    <td className={`${LIST.left} font-medium text-slate-900`}>{d.vaccineName}</td>
                    <td className={LIST.left}>{d.product ? productLabel(d.product, productNames) : '—'}</td>
                    <td className={`${LIST.center} w-20 tabular-nums`}>{`${d.doseNo}/${d.doseCount}`}</td>
                    <td className={`${LIST.center} w-28 text-slate-600`}>Dự kiến</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </BoxedSection>
      )}
    </>
  );
}

// ------------------------------------------------------------------------------------------ màn A

function OrderEditor({
  data,
  draft,
  supplementary,
  productNames,
  canSellPack,
  onAdd,
  onChange,
  onRemove,
  onQuickPack,
}: {
  data: GetVaccinationOrderResponse;
  draft: Draft;
  supplementary: boolean;
  productNames: ProductNameLookup;
  canSellPack: boolean;
  onAdd: (row: DraftRow) => void;
  onChange: (key: string, patch: Partial<DraftRow>) => void;
  onRemove: (row: DraftRow, skipReason?: string) => void;
  onQuickPack: () => void;
}) {
  const [picking, setPicking] = useState(false);
  const [packMenu, setPackMenu] = useState(false);
  const [skipRow, setSkipRow] = useState<DraftRow | null>(null);
  const inDraft = new Set([...draft.rows.map((r) => r.vaccineId), ...signedVaccineIds(data).keys()]);
  const usedPackItems = new Set(draft.rows.map((r) => r.packItemId));
  const vaccineOptions: ComboboxOption[] = data.catalog.filter((v) => !inDraft.has(v.vaccineId)).map((v) => ({ value: v.vaccineId, label: v.disease ? `${v.name} · ${v.disease}` : v.name }));
  const packChoices = data.packDoses.filter((d) => !usedPackItems.has(d.packItemId) && !inDraft.has(d.vaccineId));

  // Banner "Trong gói": mỗi gói có mũi trong chỉ định đang soạn.
  const packs = useMemo(() => {
    const map = new Map<string, { name: string; paid: boolean; remaining: number; today: number }>();
    for (const row of draft.rows) {
      if (!row.pack) continue;
      const cur = map.get(row.pack.packId) ?? { name: row.pack.name, paid: row.pack.status === 'PAID', remaining: data.packDoses.filter((d) => d.pack.packId === row.pack?.packId).length, today: 0 };
      cur.today += 1;
      map.set(row.pack.packId, cur);
    }
    return [...map.values()];
  }, [draft.rows, data.packDoses]);

  return (
    <BoxedSection badge={supplementary ? 'Phiếu bổ sung · vắc-xin chỉ định thêm hôm nay' : 'Vắc-xin chỉ định hôm nay'} className="bg-white !p-4 !pt-7">
      {packs.map((p) => (
        <div key={p.name} className="mb-3 flex flex-wrap items-center gap-2.5 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-[13px] text-teal-900">
          <VaccinationKindBadge kind="PACK" />
          <span>
            <span className="font-semibold">{p.name}</span> · {p.paid ? 'đã thanh toán khi mua' : 'chờ thanh toán'} · {p.remaining} mũi chưa tiêm · {p.today} mũi hôm nay gắn vào gói
          </span>
        </div>
      ))}

      <div className={ENTRY_TABLE_FRAME_CLASS}>
        <div className="scroll-hover overflow-x-auto">
        <table className="w-full min-w-[840px] border-collapse text-sm">
          <thead>
            <tr className={ENTRY_TABLE_HEAD_ROW_CLASS}>
              <th className={ENTRY.left}>Vắc-xin · sản phẩm (hãng · nước SX)</th>
              <th className={`${ENTRY.center} w-24`}>Mũi</th>
              <th className={`${ENTRY.left} w-44`}>Hình thức</th>
              <th className={`${ENTRY.center} w-24`}>Theo lịch</th>
              <th className={`${ENTRY.right} w-28`}>Thu thêm</th>
              <th className={`${ENTRY.left} w-44`}>Ghi chú cho điều dưỡng</th>
              <th className={`${ENTRY.right} w-20`}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {draft.rows.map((row) => (
              <DraftRowView
                key={row.key}
                row={row}
                data={data}
                draft={draft}
                productNames={productNames}
                onChange={(patch) => onChange(row.key, patch)}
                onRemove={() => (row.kind === 'PACK' && (row.scheduleTag === 'DUE' || row.scheduleTag === 'OVERDUE') ? setSkipRow(row) : onRemove(row))}
              />
            ))}
            {draft.rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                  Chưa có mũi nào. Thêm mũi tiêm lẻ, mũi từ gói đã mua hoặc tạo gói nhanh.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        {picking ? (
          <div className="w-80">
            <Combobox
              id="vaccination-add-single"
              value=""
              options={vaccineOptions}
              placeholder="Gõ tên vắc-xin tiêm lẻ"
              onChange={(id) => {
                const v = data.catalog.find((x) => x.vaccineId === id);
                if (v) onAdd(singleRow(v));
                setPicking(false);
              }}
            />
          </div>
        ) : (
          <Button type="button" variant="secondary" onClick={() => setPicking(true)} disabled={vaccineOptions.length === 0}>
            <Plus size={15} weight="bold" aria-hidden="true" />
            Thêm mũi tiêm lẻ
          </Button>
        )}
        <div className="relative">
          <Button type="button" variant="secondary" onClick={() => setPackMenu((v) => !v)} disabled={packChoices.length === 0}>
            Thêm mũi từ gói đã mua
            <CaretDown size={13} weight="bold" aria-hidden="true" />
          </Button>
          {packMenu && (
            <ul role="menu" aria-label="Mũi còn lại trong gói đã mua" className="absolute left-0 top-full z-30 mt-1 max-h-72 w-[26rem] overflow-y-auto rounded-md border border-slate-200 bg-white py-1 shadow-lg">
              {packChoices.map((d) => {
                const disabledReason = !d.product ? 'chưa chọn sản phẩm' : !d.eligibleToday ? `sớm nhất ${d.eligibleFrom ? formatDobDisplay(d.eligibleFrom) : '—'}` : null;
                return (
                  <li key={d.packItemId} role="none">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={disabledReason !== null}
                      onClick={() => {
                        onAdd(rowFromPackDose(d));
                        setPackMenu(false);
                      }}
                      className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-400 disabled:hover:bg-white"
                    >
                      <span className="min-w-0">
                        <span className="font-semibold">{d.vaccineName}</span> · mũi {d.doseNo}/{d.doseCount}
                        <span className="block text-xs text-slate-500">
                          {d.pack.name} · {d.plannedDate ? `dự kiến ${formatDobDisplay(d.plannedDate)}` : 'chưa có ngày'}
                        </span>
                      </span>
                      <span className="flex-none text-xs font-semibold">{disabledReason ?? (d.pack.status === 'PAID' ? 'đã trả' : 'chờ thanh toán')}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {canSellPack && (
          <>
            <Button type="button" variant="secondary" onClick={onQuickPack}>
              Tạo gói nhanh tại đây
            </Button>
            <Button type="button" variant="secondary" onClick={() => window.open('/vaccination/packs', '_blank', 'noopener')}>
              Mở menu Bán gói tiêm ↗
            </Button>
          </>
        )}
      </div>

      {skipRow && (
        <ReasonConfirmDialog
          title="Không tiêm mũi này hôm nay"
          rows={[{ label: 'Mũi', value: `${skipRow.vaccineName} · ${skipRow.doseNo}/${skipRow.doseCount}`, sub: skipRow.pack?.name }]}
          note="Mũi giữ nguyên ngày dự kiến; lý do ghi vào nhật ký khi lưu."
          confirmLabel="Bỏ mũi"
          confirmVariant="danger"
          onConfirm={async (reason) => onRemove(skipRow, reason.trim().slice(0, VACCINATION_REASON_MAX))}
          onDone={() => setSkipRow(null)}
          onClose={() => setSkipRow(null)}
        />
      )}
    </BoxedSection>
  );
}

function DraftRowView({
  row,
  data,
  draft,
  productNames,
  onChange,
  onRemove,
}: {
  row: DraftRow;
  data: GetVaccinationOrderResponse;
  draft: Draft;
  productNames: ProductNameLookup;
  onChange: (patch: Partial<DraftRow>) => void;
  onRemove: () => void;
}) {
  const product = productOfRow(row, data);
  const badge = SCHEDULE_TAG_BADGE[row.scheduleTag];
  const alternative = packAlternativeOf(row, draft, data);
  const catalog = data.catalog.find((v) => v.vaccineId === row.vaccineId);
  const productOptions: ComboboxOption[] = (catalog?.products ?? []).map((p) => ({ value: p.drugId, label: `${productLabel(p, productNames)}${p.unitPrice === null ? ' · chưa có giá' : ''}` }));
  const doseOptions: ComboboxOption[] = Array.from({ length: Math.max(row.doseCount, 1) }, (_, i) => ({ value: String(i + 1), label: `${i + 1}/${row.doseCount}` }));
  return (
    <tr className={TABLE_BODY_ROW_CLASS}>
      <td className={`${ENTRY.left} min-w-[13rem]`}>
        <span className="font-semibold text-slate-900">{row.vaccineName}</span>
        <div className="mt-1 max-w-xs">
          {row.kind === 'SINGLE' ? (
            <Combobox id={`vax-${row.key}-product`} value={row.drugId} options={productOptions} placeholder="Chọn sản phẩm" dense floating onChange={(v) => onChange({ drugId: v })} />
          ) : (
            <span className="text-[13px] text-slate-700">{product ? productLabel(product, productNames) : '—'}</span>
          )}
        </div>
        {alternative && (
          <input
            aria-label={`Lý do tiêm lẻ ${row.vaccineName}`}
            value={row.singleReason}
            maxLength={VACCINATION_REASON_MAX}
            onChange={(e) => onChange({ singleReason: e.target.value })}
            placeholder={`Còn mũi trong ${alternative.pack.name} — lý do tiêm lẻ *`}
            className={`${INPUT} mt-1.5 border-amber-400`}
          />
        )}
      </td>
      <td className={ENTRY.center}>
        {row.kind === 'SINGLE' ? (
          <Combobox id={`vax-${row.key}-dose`} value={String(row.doseNo)} options={doseOptions} dense floating onChange={(v) => onChange({ doseNo: Number(v) })} />
        ) : (
          <span className="tabular-nums">{`${row.doseNo}/${row.doseCount}`}</span>
        )}
      </td>
      <td className={ENTRY.left}>
        {row.kind === 'PACK' && row.pack ? (
          <>
            <VaccinationKindBadge kind="PACK" />
            <div className="mt-0.5 text-xs text-slate-600">{row.pack.status === 'PAID' ? `${row.pack.name} · mũi ${row.pack.position}/${row.pack.itemCount}` : 'Trong gói · chờ thanh toán'}</div>
          </>
        ) : (
          <>
            <VaccinationKindBadge kind="SINGLE" />
            <div className="mt-0.5 text-xs text-slate-600">Thu riêng ở Thu ngân</div>
          </>
        )}
      </td>
      <td className={ENTRY.center}>
        <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
      </td>
      <td className={ENTRY.right}>
        {row.kind === 'PACK' ? (
          <>
            <span className="font-semibold">{formatVnd(0)}</span>
            <div className="text-xs text-slate-600">{row.pack?.status === 'PAID' ? 'đã trả trong gói' : 'thu theo gói'}</div>
          </>
        ) : product?.unitPrice != null ? (
          <span className="font-semibold tabular-nums">{formatVnd(product.unitPrice)}</span>
        ) : (
          <span className="text-amber-700">Chưa có giá</span>
        )}
      </td>
      <td className={ENTRY.left}>
        <input aria-label={`Ghi chú cho điều dưỡng — ${row.vaccineName}`} value={row.note} maxLength={VACCINATION_NOTE_MAX} onChange={(e) => onChange({ note: e.target.value })} placeholder="VD: tiêm đùi trái" className={INPUT} />
      </td>
      <td className={ENTRY.right}>
        <button type="button" onClick={onRemove} className="text-sm font-semibold text-blue-700 hover:underline">
          Bỏ
        </button>
      </td>
    </tr>
  );
}

function OrderFooter({
  showJ,
  draft,
  data,
  dirty,
  savedFlash,
  saving,
  savingDraft,
  onShowA,
  onSave,
  onSign,
}: {
  showJ: boolean;
  draft: Draft;
  data: GetVaccinationOrderResponse;
  dirty: boolean;
  savedFlash: boolean;
  saving: boolean;
  savingDraft: boolean;
  onShowA: () => void;
  onSave: () => void;
  onSign: () => void;
}) {
  const packCount = draft.rows.filter((r) => r.kind === 'PACK').length;
  const singleCount = draft.rows.length - packCount;
  const total = singleTotal(draft, data);
  const status = (
    <>
      {dirty && <span className="font-semibold text-amber-700">Có thay đổi chưa lưu</span>}
      {!dirty && savedFlash && (
        <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
          <CheckCircle size={14} weight="fill" aria-hidden="true" /> Đã lưu nháp
        </span>
      )}
    </>
  );
  return (
    <div className="sticky bottom-0 -mx-4 -mb-4 flex flex-wrap items-center gap-4 border-t border-slate-200 bg-white px-4 py-3">
      {showJ ? (
        <p className="max-w-[640px] text-[13.5px] text-slate-600">Mũi trong gói đã thu tiền nên không qua Thu ngân. Chỉ định thêm vắc-xin ngoài gói thì tính tiền như bình thường.</p>
      ) : (
        <>
          <div>
            <div className="text-[13px] text-slate-500">Tiêm lẻ cần thu (vào hoá đơn khám)</div>
            <div className="text-[17px] font-semibold tabular-nums text-slate-900">{formatVnd(total)}</div>
          </div>
          <p className="max-w-[560px] text-[13px] text-slate-600">
            {packCount > 0 && `${packCount} mũi trong gói: không thu thêm. `}
            {singleCount > 0 && `${singleCount} mũi tiêm lẻ (${formatVnd(total)}): ký xong tiền vào Thu ngân.`}
          </p>
        </>
      )}
      <div className="text-[13px]">{status}</div>
      <div className="ml-auto flex flex-wrap gap-2">
        {showJ ? (
          <Button type="button" variant="secondary" onClick={onShowA}>
            Thêm vắc-xin ngoài gói
          </Button>
        ) : (
          <Button type="button" variant="secondary" loading={savingDraft} disabled={saving || !dirty} onClick={onSave}>
            Lưu nháp
          </Button>
        )}
        <PrintButton documentType="REPORT" variant="primary" loading={saving && !savingDraft} disabled={saving || draft.rows.length === 0} onPrint={onSign}>
          In &amp; ký phiếu chỉ định tiêm
        </PrintButton>
      </div>
    </div>
  );
}

// -------------------------------------------------------------------------------- phiếu đã ký

const ITEM_STATUS = (item: VaccinationOrderItem): { label: string; tone: 'success' | 'warning' | 'neutral' | 'info' } => {
  if (item.status === 'CANCELLED') return { label: 'Đã huỷ', tone: 'neutral' };
  if (item.status === 'ADMINISTERED') return { label: item.administeredAt ? `Đã tiêm ${formatClockTime(item.administeredAt)}` : 'Đã tiêm', tone: 'success' };
  if (item.status === 'NOT_GIVEN') return { label: item.kind === 'SINGLE' && item.invoiceStatus === 'PAID' ? 'Không tiêm · chờ hoàn tiền' : 'Không tiêm', tone: 'warning' };
  if (item.kind === 'PACK') return item.pack?.status === 'PAID' ? { label: 'Đã trả trong gói', tone: 'success' } : { label: 'Chờ thu gói', tone: 'warning' };
  if (item.invoiceStatus === 'PAID') return { label: 'Đã thu', tone: 'success' };
  return { label: 'Chờ thu', tone: 'warning' };
};

function SignedOrderBlock({
  encounterId,
  order,
  canCancel,
  productNames,
  onPrint,
  printing,
}: {
  encounterId: string;
  order: VaccinationOrder;
  canCancel: boolean;
  productNames: ProductNameLookup;
  onPrint: () => void;
  printing: boolean;
}) {
  const cancelMutation = useCancelVaccinationItemMutation(encounterId);
  const [cancelItem, setCancelItem] = useState<VaccinationOrderItem | null>(null);
  return (
    <section className="overflow-hidden rounded-lg border border-slate-200 bg-white" aria-label={`Phiếu chỉ định tiêm ${order.orderNo}`}>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-600" aria-hidden="true" />
        <h3 className="text-[13.5px] font-semibold text-slate-900">Phiếu chỉ định tiêm {order.orderNo}</h3>
        <span className="text-xs text-slate-500">
          Đã ký {order.signedAt ? formatShortDateTimeVn(order.signedAt) : ''}
          {order.signedByName ? ` · ${order.signedByName}` : ''}
        </span>
        <div className="ml-auto">
          <PrintButton documentType="REPORT" onPrint={onPrint} loading={printing}>
            In phiếu
          </PrintButton>
        </div>
      </div>
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className={TABLE_HEAD_ROW_CLASS}>
            <th className={LIST.left}>Vắc-xin · sản phẩm</th>
            <th className={`${LIST.center} w-20`}>Mũi</th>
            <th className={`${LIST.left} w-44`}>Hình thức</th>
            <th className={`${LIST.right} w-32`}>Thu thêm</th>
            <th className={`${LIST.left} w-[20%]`}>Ghi chú</th>
            <th className={`${LIST.center} w-36`}>Tình trạng</th>
            <th className={`${LIST.right} w-32`}>Thao tác</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => {
            const st = ITEM_STATUS(item);
            const paidSingle = item.kind === 'SINGLE' && item.invoiceStatus === 'PAID';
            return (
              <tr key={item.id} className={`${TABLE_BODY_ROW_CLASS} ${item.status === 'CANCELLED' ? 'text-slate-400' : ''}`}>
                <td className={LIST.left}>
                  <span className="font-semibold">{item.vaccineName}</span>
                  <div className="text-[13px]">{productLabel(item.product, productNames)}</div>
                </td>
                <td className={`${LIST.center} tabular-nums`}>{`${item.doseNo}/${item.doseCount}`}</td>
                <td className={LIST.left}>
                  <VaccinationKindBadge kind={item.kind} />
                  {item.pack && <div className="mt-0.5 text-xs">{`${item.pack.name} · mũi ${item.pack.position}/${item.pack.itemCount}`}</div>}
                </td>
                <td className={LIST.right}>{item.kind === 'PACK' ? formatVnd(0) : item.unitPrice === null ? '—' : formatVnd(item.unitPrice)}</td>
                <td className={`${LIST.left} text-[13px]`}>{item.note ?? '—'}</td>
                <td className={LIST.center}>
                  <StatusBadge tone={st.tone}>{st.label}</StatusBadge>
                  {item.status === 'CANCELLED' && item.cancelReason && <div className="mt-0.5 text-xs">{item.cancelReason}</div>}
                  {item.status === 'NOT_GIVEN' && item.notGivenReason && (
                    <div className="mt-0.5 text-xs text-slate-600">{[VACCINATION_NOT_GIVEN_REASON_LABELS[item.notGivenReason], item.notGivenNote].filter(Boolean).join(' · ')}</div>
                  )}
                </td>
                <td className={LIST.right}>
                  {item.status === 'ORDERED' && canCancel && !paidSingle && (
                    <button type="button" onClick={() => setCancelItem(item)} className="text-sm font-semibold text-rose-700 hover:underline">
                      Huỷ chỉ định
                    </button>
                  )}
                  {item.status === 'ORDERED' && paidSingle && (
                    <span title="Đã thu tiền — không huỷ trực tiếp được" aria-label="Đã khoá" className="inline-flex text-slate-400">
                      <Lock size={15} weight="fill" aria-hidden="true" />
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {cancelItem && (
        <ReasonConfirmDialog
          title="Huỷ chỉ định tiêm"
          icon={Prohibit}
          rows={[
            { label: 'Mũi', value: `${cancelItem.vaccineName} · ${cancelItem.doseNo}/${cancelItem.doseCount}`, sub: productLabel(cancelItem.product, productNames) },
            { label: 'Phiếu', value: order.orderNo },
          ]}
          note={cancelItem.kind === 'PACK' ? 'Mũi trở lại gói, giữ ngày dự kiến.' : 'Dòng tiền chưa thu của mũi này bị gỡ khỏi Thu ngân.'}
          confirmLabel="Huỷ chỉ định"
          confirmVariant="danger"
          onConfirm={(reason) => cancelMutation.mutateAsync({ orderId: order.id, itemId: cancelItem.id, body: { version: order.version, reason: reason.trim().slice(0, VACCINATION_REASON_MAX) } })}
          onDone={() => setCancelItem(null)}
          onClose={() => setCancelItem(null)}
        />
      )}
    </section>
  );
}
