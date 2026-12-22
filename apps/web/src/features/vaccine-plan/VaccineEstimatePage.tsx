import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircle, DownloadSimple } from '@phosphor-icons/react';
import { useNavigate, useParams } from 'react-router-dom';
import type { VaccineEstimateDetail } from '@nexamed/shared';
import { formatVndPlain } from '../../shared/format/currency';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { Button } from '../../shared/ui/Button';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { RecordLoadError } from '../../shared/ui/RecordLoadError';
import { SectionCard } from '../../shared/ui/SectionCard';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { TabBar } from '../../shared/ui/TabBar';
import { useAuthStore } from '../auth/auth.store';
import { useHasPermission } from '../auth/usePermission';
import { formatCount } from '../report/operations/operations-model';
import { ReportGridTable, type ReportGridColumn } from '../report/ReportGridTable';
import { TwoLineCell } from '../report/vaccination/VaccinationReportParts';
import { CreateOrdersDialog, type CreatedOrders } from './CreateOrdersDialog';
import { OrdersCreatedNotice } from './OrdersCreatedNotice';
import { useExportVaccineEstimateMutation, useUpdateVaccineEstimateMutation, useVaccineEstimateQuery } from './vaccine-plan.queries';
import { ESTIMATES_TAB_PATH, ESTIMATE_STATUS, VACCINE_PLAN_PATH, VACCINE_PLAN_TABS, branchLabel, isWholeNumber, orderLinesFromEstimate, rangeLabel, sliceLabel, sumBy } from './vaccine-plan-model';
import { buildVaccineEstimatePrintSpec } from './vaccine-plan-print';

const LABEL = 'mb-1.5 block text-sm font-semibold text-slate-800';
const INPUT = 'w-full rounded-md border border-slate-300 px-2.5 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';
const NAME_MAX = 200;
const NOTE_MAX = 1000;

interface EstimateForm {
  name: string;
  note: string;
  quantities: Record<string, string>;
}
const formOf = (e: VaccineEstimateDetail): EstimateForm => ({ name: e.name, note: e.note ?? '', quantities: Object.fromEntries(e.lines.map((l) => [l.id, String(l.orderQuantity)])) });

/** Chi tiết bảng dự toán. Nháp của chi nhánh đang làm thì sửa được tên, ghi chú, số cần đặt; đã gửi đơn đặt hàng thì chỉ xem. */
export function VaccineEstimatePage() {
  const { id = '' } = useParams<{ id: string }>();
  const navigate = useNavigate();
  useBreadcrumb([{ label: 'Tiêm chủng' }, { label: 'Bảng dự toán', to: ESTIMATES_TAB_PATH }]);
  const query = useVaccineEstimateQuery(id);
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6">
      <h1 className="flex-shrink-0 text-[22px] font-semibold text-slate-900">Kế hoạch vắc-xin</h1>
      <TabBar tabs={[...VACCINE_PLAN_TABS]} active="estimates" onChange={(next) => navigate(next === 'need' ? VACCINE_PLAN_PATH : ESTIMATES_TAB_PATH)} variant="underline" className="flex-shrink-0" />
      {query.isPending ? (
        <div className="space-y-2" aria-busy="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : query.isError ? (
        <RecordLoadError error={query.error} fallbackMessage="Không tải được bảng dự toán." onRetry={() => void query.refetch()} fallbackTo={ESTIMATES_TAB_PATH} fallbackLabel="Về danh sách bảng dự toán" />
      ) : (
        <EstimateView key={query.data.id} estimate={query.data} onReload={async () => void (await query.refetch())} />
      )}
    </div>
  );
}

function EstimateView({ estimate: e, onReload }: { estimate: VaccineEstimateDetail; onReload: () => Promise<void> }) {
  const multiBranch = useAuthStore((s) => s.user)?.multiBranchCompany === true;
  const editable = useHasPermission('vaccine_plan', 'estimate') && e.isCurrentBranch && e.status === 'DRAFT';
  const canOrder = useHasPermission('purchase_order', 'create') && e.isCurrentBranch && e.status === 'DRAFT';
  const [form, setForm] = useState(() => formOf(e));
  // Có bản mới (vừa lưu, vừa đặt hàng, hoặc bấm tải lại) thì nạp lại vào form.
  useEffect(() => setForm(formOf(e)), [e]);
  const [issue, setIssue] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [created, setCreated] = useState<CreatedOrders | null>(null);
  const updateMutation = useUpdateVaccineEstimateMutation(e.id);
  const exportMutation = useExportVaccineEstimateMutation();
  const { saveError, run, clear } = useSaveAttempt();
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(e));

  /** Số đang hiện trên bảng: theo ô đang nhập khi còn sửa được. */
  const quantityOf = (lineId: string) => {
    const v = form.quantities[lineId] ?? '';
    return isWholeNumber(v, 0) ? Number(v) : 0;
  };
  const current: VaccineEstimateDetail = {
    ...e,
    name: form.name,
    note: form.note.trim() || null,
    orderQuantity: sumBy(e.lines, (l) => quantityOf(l.id)),
    amount: sumBy(e.lines, (l) => quantityOf(l.id) * (l.unitCost ?? 0)),
    lines: e.lines.map((l) => ({ ...l, orderQuantity: quantityOf(l.id), amount: quantityOf(l.id) * (l.unitCost ?? 0) })),
  };
  const printSpec = useMemo(() => buildVaccineEstimatePrintSpec(e, multiBranch ? branchLabel(e.branchName) : null), [e, multiBranch]);

  async function save(): Promise<boolean> {
    if (!dirty) return true;
    const bad = e.lines.find((l) => !isWholeNumber(form.quantities[l.id] ?? '', 0));
    const found = form.name.trim() === '' ? 'Nhập tên bảng dự toán.' : bad ? `Nhập số cần đặt của ${bad.vaccineName}.` : null;
    setIssue(found);
    if (found) return false;
    return run(() => updateMutation.mutateAsync({ version: e.version, name: form.name.trim(), note: form.note.trim() || null, lines: e.lines.map((l) => ({ id: l.id, orderQuantity: Number(form.quantities[l.id]) })) }));
  }

  async function handleSubmit(ev: FormEvent) {
    ev.preventDefault();
    if (!(await save())) return;
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 3000);
  }

  /** Lưu số đang sửa trước, để đơn đặt hàng khớp bảng đã lưu. */
  async function openOrders() {
    setCreated(null);
    if (!(await save())) return;
    if (current.orderQuantity === 0) return setIssue('Chưa có vắc-xin nào cần đặt.');
    setIssue(null);
    setOrdering(true);
  }

  const num = (header: string, width: string): ReportGridColumn => ({ header, align: 'right', width });
  const status = ESTIMATE_STATUS[e.status];
  return (
    <>
      <form noValidate onSubmit={(ev) => void handleSubmit(ev)} className="flex flex-shrink-0 flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-semibold text-slate-900">{e.estimateNo}</h2>
            <StatusBadge tone={status.tone}>{status.label}</StatusBadge>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {dirty && <span className="text-sm text-amber-700">Lưu dự toán trước khi xuất hoặc in</span>}
            <Button type="button" variant="secondary" disabled={dirty} loading={exportMutation.isPending} onClick={() => exportMutation.mutate(e)}>
              <DownloadSimple size={16} weight="bold" aria-hidden="true" />
              Xuất Excel
            </Button>
            <ReportPrintAction spec={printSpec} disabled={dirty} />
            {editable && (
              <Button type="submit" variant="secondary" loading={updateMutation.isPending}>
                Lưu dự toán
              </Button>
            )}
            {canOrder && (
              <Button type="button" disabled={updateMutation.isPending} onClick={() => void openOrders()}>
                Tạo đơn đặt hàng
              </Button>
            )}
          </div>
        </div>

        {created && <OrdersCreatedNotice result={created} />}
        {savedNotice && (
          <p role="status" className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-900">
            <CheckCircle size={16} weight="fill" aria-hidden="true" />
            Đã lưu bảng dự toán.
          </p>
        )}
        {issue && (
          <p role="alert" className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-700">
            {issue}
          </p>
        )}
        <RecordFormNotice saveError={saveError} onReload={() => onReload().then(clear)} />

        <div
          className={`grid grid-cols-1 gap-x-4 gap-y-3 rounded-lg border border-slate-200 bg-white px-4 py-3.5 shadow-sm sm:grid-cols-2 ${multiBranch ? 'lg:grid-cols-[1.5fr_1fr_1fr_1.3fr]' : 'lg:grid-cols-[1.5fr_1fr_1.3fr]'}`}
        >
          <Field label="Tên bảng dự toán" htmlFor={editable ? 'estimate-name' : undefined} value={e.name}>
            {editable && <input id="estimate-name" maxLength={NAME_MAX} autoComplete="off" value={form.name} onChange={(ev) => setForm({ ...form, name: ev.target.value })} className={INPUT} />}
          </Field>
          <Field label="Kỳ" value={rangeLabel(e.from, e.to)} />
          {multiBranch && <Field label="Chi nhánh" value={e.branchName} />}
          <Field label="Ghi chú" htmlFor={editable ? 'estimate-note' : undefined} value={e.note ?? '–'}>
            {editable && <input id="estimate-note" maxLength={NOTE_MAX} autoComplete="off" value={form.note} onChange={(ev) => setForm({ ...form, note: ev.target.value })} className={INPUT} />}
          </Field>
        </div>

        <SectionCard title="Vắc-xin cần trong kỳ" hint="Liều, đồng">
          <ReportGridTable
            ariaLabel="Vắc-xin cần trong kỳ"
            minWidth={710 + e.slices.length * 76}
            columns={[
              { header: 'Vắc-xin', width: 'minmax(140px, 2fr)' },
              ...e.slices.map((s) => ({ ...num(sliceLabel(s), 'minmax(64px, 1fr)'), headerNode: <SliceHeader label={sliceLabel(s)} oneLine={e.slices.length <= 3} /> })),
              num('Dự phòng', 'minmax(64px, 0.8fr)'),
              num('Tổng cần', 'minmax(64px, 0.8fr)'),
              num('Tồn và đang đặt', 'minmax(78px, 1fr)'),
              num('Cần đặt', '76px'),
              num('Đơn giá', 'minmax(84px, 1fr)'),
              num('Thành tiền', 'minmax(100px, 1.1fr)'),
            ]}
            rows={current.lines.map((l) => [
              <TwoLineCell key="v" main={l.vaccineName} sub={l.drugName} />,
              ...e.slices.map((_, k) => formatCount(l.sliceNeeds[k] ?? 0)),
              formatCount(l.reserve),
              formatCount(l.need),
              formatCount(l.supply),
              editable ? (
                <input
                  key="q"
                  inputMode="numeric"
                  autoComplete="off"
                  aria-label={`Cần đặt ${l.vaccineName}, ${l.drugName}`}
                  value={form.quantities[l.id] ?? ''}
                  onChange={(ev) => setForm({ ...form, quantities: { ...form.quantities, [l.id]: ev.target.value.replace(/\D/g, '').slice(0, 7) } })}
                  className="w-16 rounded-md border border-slate-300 px-2 py-1.5 text-right text-sm tabular-nums text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                />
              ) : (
                formatCount(l.orderQuantity)
              ),
              l.unitCost === null ? '–' : formatVndPlain(l.unitCost),
              formatVndPlain(l.amount),
            ])}
            footer={[
              'Tổng cộng',
              ...e.slices.map((_, k) => formatCount(sumBy(e.lines, (l) => l.sliceNeeds[k] ?? 0))),
              formatCount(sumBy(e.lines, (l) => l.reserve)),
              formatCount(sumBy(e.lines, (l) => l.need)),
              formatCount(sumBy(e.lines, (l) => l.supply)),
              formatCount(current.orderQuantity),
              '',
              formatVndPlain(current.amount),
            ]}
          />
        </SectionCard>
      </form>
      {/* Hộp tạo đơn có form riêng nên đặt ngoài form của bảng dự toán. */}
      {ordering && (
        <CreateOrdersDialog
          lines={orderLinesFromEstimate(e)}
          estimateId={e.id}
          onClose={() => setOrdering(false)}
          onCreated={(result) => {
            setOrdering(false);
            setCreated(result);
          }}
        />
      )}
    </>
  );
}

/** Đầu cột một khoảng ngày: ít khoảng thì một dòng ở màn từ 1440, còn lại luôn hai dòng để các cột xuống dòng giống nhau. */
function SliceHeader({ label, oneLine }: { label: string; oneLine: boolean }) {
  const [from, to] = label.split(' – ');
  const line = `block whitespace-nowrap ${oneLine ? 'min-[1440px]:inline' : ''}`;
  return (
    <>
      <span className={line}>{from} –</span> <span className={line}>{to}</span>
    </>
  );
}

function Field({ label, htmlFor, value, children }: { label: string; htmlFor?: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="min-w-0">
      {htmlFor ? (
        <label htmlFor={htmlFor} className={LABEL}>
          {label}
        </label>
      ) : (
        <span className={LABEL}>{label}</span>
      )}
      {children || <p className="py-2 text-[15px] text-slate-900 wrap-break-word">{value}</p>}
    </div>
  );
}
