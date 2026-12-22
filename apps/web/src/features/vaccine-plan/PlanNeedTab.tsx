import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { VaccinePlan } from '@nexamed/shared';
import { ReportPrintAction } from '../../shared/print/ReportPrintAction';
import { formatVndPlain } from '../../shared/format/currency';
import { formatDobDisplay } from '../../shared/format/date';
import { useDebouncedValue } from '../../shared/hooks/useDebouncedValue';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { FilterChips, FilterField, FilterPopover, type FilterChip } from '../../shared/ui/FilterPopover';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { ReportKpiStrip } from '../../shared/ui/ReportKpiStrip';
import { SectionCard } from '../../shared/ui/SectionCard';
import { SelectionCheckbox } from '../../shared/ui/SelectionCheckbox';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { formatCount } from '../report/operations/operations-model';
import { ReportActionBar } from '../report/ReportActionBar';
import { ReportGridTable, type ReportGridColumn } from '../report/ReportGridTable';
import { CreateOrdersDialog, type CreatedOrders } from './CreateOrdersDialog';
import { OrdersCreatedNotice } from './OrdersCreatedNotice';
import { PlanControlFields } from './PlanControlFields';
import { PlanDetailDialog } from './PlanDetailDialog';
import type { PlanBranchState } from './usePlanBranch';
import type { PlanQueryParams } from './vaccine-plan.api';
import { useCreateVaccineEstimateMutation, useExportVaccinePlanMutation, useVaccinePlanQuery } from './vaccine-plan.queries';
import { NEED_STATUS_OPTIONS, VACCINE_PLAN_PATH, branchLabel, needBadge, orderLinesFromPlan, rangeLabel, runOutLabel, sumBy, toPlanParams, type NeedStatus, type PlanControls } from './vaccine-plan-model';
import { buildVaccinePlanPrintSpec } from './vaccine-plan-print';

function kpis(plan: VaccinePlan) {
  const s = plan.summary;
  return [
    { label: 'Mũi của gói đã bán', value: formatCount(s.pack), tone: 'blue' as const, sub: 'Gói đã thu tiền, đến hạn trong kỳ' },
    { label: 'Tồn dùng được', value: formatCount(s.stock), sub: s.incoming > 0 ? `Đang đặt thêm ${formatCount(s.incoming)} liều` : 'Chưa có hàng đang đặt' },
    { label: 'Cần đặt thêm', value: formatCount(s.order), tone: 'rose' as const, sub: `${formatCount(s.orderVaccines)} loại vắc-xin` },
    { label: 'Tiền dự kiến', value: formatVndPlain(s.amount), tone: 'amber' as const, sub: s.unpricedVaccines > 0 ? `Chưa gồm ${formatCount(s.unpricedVaccines)} loại chưa có giá nhập` : 'Theo giá nhập gần nhất' },
  ];
}

const num = (header: string, width = 'minmax(72px, 1fr)'): ReportGridColumn => ({ header, align: 'right', width });

/** Tab "Nhu cầu và đặt hàng": tính nhu cầu theo kỳ, chọn vắc-xin rồi lập bảng dự toán hoặc tạo đơn đặt hàng. */
export function PlanNeedTab({ branch, controls, onControlsChange }: { branch: PlanBranchState; controls: PlanControls; onControlsChange: (next: PlanControls) => void }) {
  const navigate = useNavigate();
  const today = getVietnamTodayDateString();
  const [status, setStatus] = useState<NeedStatus>('ALL');
  const { params: valid, error } = toPlanParams(controls, today);
  // Đợi ngừng gõ ô "Dự phòng" rồi mới tính lại.
  const debounced = useDebouncedValue(valid ? JSON.stringify({ ...valid, status, branchId: branch.branchId }) : '', 300);
  const params = useMemo(() => (debounced ? (JSON.parse(debounced) as PlanQueryParams) : null), [debounced]);
  const query = useVaccinePlanQuery(error ? null : params);
  const plan = error ? undefined : query.data;
  const exportMutation = useExportVaccinePlanMutation();
  const estimateMutation = useCreateVaccineEstimateMutation();
  const { saveError, run, clear } = useSaveAttempt();
  const canEstimate = useHasPermission('vaccine_plan', 'estimate');
  const canOrder = useHasPermission('purchase_order', 'create');
  const [detailId, setDetailId] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);
  const [created, setCreated] = useState<CreatedOrders | null>(null);

  // Mặc định tick các vắc-xin cần đặt; bỏ/thêm tick chỉ giữ trên đúng bộ số đang xem.
  const [picked, setPicked] = useState<{ at: string; ids: ReadonlySet<string> } | null>(null);
  const rows = plan?.rows ?? [];
  const selected = picked && picked.at === plan?.generatedAt ? picked.ids : new Set(rows.filter((r) => r.order > 0).map((r) => r.drugId));
  const select = (ids: Iterable<string>) => plan && setPicked({ at: plan.generatedAt, ids: new Set(ids) });
  const selectedRows = rows.filter((r) => selected.has(r.drugId));
  const canAct = plan?.isCurrentBranch === true && (canEstimate || canOrder);

  const printSpec = useMemo(() => (plan ? buildVaccinePlanPrintSpec(plan, branch.multiBranch ? branchLabel(plan.branchName) : null) : null), [plan, branch.multiBranch]);
  const chips: FilterChip[] = [
    ...branch.chips(plan?.branchName),
    ...(plan ? [{ key: 'period', label: 'Kỳ', value: rangeLabel(plan.from, plan.to) }] : []),
    ...(status === 'ALL' ? [] : [{ key: 'status', label: 'Tình trạng', value: NEED_STATUS_OPTIONS.find((o) => o.value === status)!.label, onRemove: () => setStatus('ALL') }]),
  ];

  async function createEstimate() {
    if (!valid || selectedRows.length === 0) return;
    await run(async () => {
      const saved = await estimateMutation.mutateAsync({ ...valid, drugIds: selectedRows.map((r) => r.drugId) });
      navigate(`${VACCINE_PLAN_PATH}/estimates/${saved.id}`);
    });
  }

  const allSelected = rows.length > 0 && selectedRows.length === rows.length;
  const columns: ReportGridColumn[] = [
    ...(canAct
      ? [{ header: 'Chọn', width: '28px', headerNode: <SelectionCheckbox checked={allSelected} indeterminate={selectedRows.length > 0 && !allSelected} onChange={() => select(allSelected ? [] : rows.map((r) => r.drugId))} ariaLabel="Chọn tất cả vắc-xin" /> }]
      : []),
    { header: 'Vắc-xin', width: 'minmax(140px, 2fr)' },
    num('Tồn dùng được', 'minmax(88px, 1fr)'),
    num('Đang đặt nhà cung cấp', 'minmax(100px, 1.2fr)'),
    num('Cần cho gói'),
    num('Tiêm lẻ dự kiến'),
    num('Dự phòng'),
    num('Cần đặt thêm'),
    { header: 'Hết hàng từ', width: 'minmax(104px, 1.2fr)', indent: true },
    { header: 'Tình trạng', width: 'minmax(84px, 0.9fr)' },
  ];
  const s = plan?.summary;
  const detailRow = rows.find((r) => r.drugId === detailId);

  return (
    <>
      <div className="flex flex-shrink-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FilterPopover
            activeCount={(status === 'ALL' ? 0 : 1) + (branch.branchId ? 1 : 0)}
            onReset={() => {
              setStatus('ALL');
              branch.setBranchId('');
            }}
          >
            {branch.canChoose && (
              <FilterField label="Chi nhánh" htmlFor="vaccine-plan-branch">
                <Combobox id="vaccine-plan-branch" value={branch.selectedId} options={branch.options} onChange={branch.setBranchId} placeholder="Chi nhánh đang làm" floating />
              </FilterField>
            )}
            <FilterField label="Tình trạng" htmlFor="vaccine-plan-status">
              <Combobox id="vaccine-plan-status" value={status} options={NEED_STATUS_OPTIONS} onChange={(v) => setStatus((v || 'ALL') as NeedStatus)} placeholder="Tất cả" floating />
            </FilterField>
          </FilterPopover>
          <ReportActionBar
            generatedAt={plan?.generatedAt}
            onRefresh={() => void query.refetch()}
            refreshing={query.isFetching && !query.isPending}
            onExport={() => plan && params && exportMutation.mutate({ params, from: plan.from, to: plan.to })}
            exporting={exportMutation.isPending}
            exportDisabled={!plan}
            print={<ReportPrintAction spec={printSpec} disabled={!plan} />}
          />
        </div>
        <FilterChips chips={chips} />
      </div>

      <div className="flex-shrink-0 rounded-lg border border-slate-200 bg-white px-4 py-3.5 shadow-sm">
        <PlanControlFields idPrefix="vaccine-plan" value={controls} onChange={onControlsChange} error={error} />
      </div>

      {created && <OrdersCreatedNotice result={created} />}

      {error ? null : query.isError ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được nhu cầu vắc-xin." onRetry={() => void query.refetch()} fallbackTo="/" fallbackLabel="Về Tổng quan" />
      ) : !plan || !s ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true" aria-label="Đang tính nhu cầu vắc-xin">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : (
        <>
          <div className="flex-shrink-0">
            <ReportKpiStrip items={kpis(plan)} ariaLabel="Số liệu nhu cầu vắc-xin" />
          </div>
          <div className="flex-shrink-0">
            <SectionCard title="Nhu cầu theo vắc-xin" hint="Liều">
              <ReportGridTable
                ariaLabel="Nhu cầu theo vắc-xin"
                minWidth={972}
                columns={columns}
                rows={rows.map((r) => [
                  ...(canAct
                    ? [
                        <SelectionCheckbox
                          key="c"
                          checked={selected.has(r.drugId)}
                          onChange={() => select(selected.has(r.drugId) ? [...selected].filter((id) => id !== r.drugId) : [...selected, r.drugId])}
                          ariaLabel={`Chọn ${r.vaccineName}, ${r.drugName}`}
                        />,
                      ]
                    : []),
                  <button key="v" type="button" onClick={() => setDetailId(r.drugId)} className="group block w-full min-w-0 text-left">
                    <span className="block font-semibold text-slate-900 group-hover:text-blue-700 group-hover:underline">{r.vaccineName}</span>
                    <span className="block text-[13px] text-slate-600">{r.drugName}</span>
                  </button>,
                  r.expiring > 0 ? (
                    <div key="t">
                      {formatCount(r.stock)}
                      <div className="text-[13px] text-amber-800">{formatCount(r.expiring)} sẽ hết hạn</div>
                    </div>
                  ) : (
                    formatCount(r.stock)
                  ),
                  r.incoming > 0 ? (
                    <div key="i">
                      {formatCount(r.incoming)}
                      {r.incomingDate && <div className="text-[13px] text-slate-600">về {formatDobDisplay(r.incomingDate)}</div>}
                    </div>
                  ) : (
                    '–'
                  ),
                  <span key="p" className="font-semibold text-blue-700">{formatCount(r.pack)}</span>,
                  formatCount(r.single),
                  formatCount(r.reserve),
                  r.order > 0 ? <span key="o" className="font-semibold text-rose-700">{formatCount(r.order)}</span> : '0',
                  runOutLabel(r.runOutDate, plan.from),
                  <StatusBadge key="s" tone={needBadge(r.order).tone}>{needBadge(r.order).label}</StatusBadge>,
                ])}
                footer={[...(canAct ? [''] : []), 'Tổng cộng', formatCount(s.stock), formatCount(s.incoming), formatCount(s.pack), formatCount(s.single), formatCount(s.reserve), formatCount(s.order), '', '']}
                emptyText={status === 'ALL' ? 'Chưa có vắc-xin nào có tồn hoặc nhu cầu trong kỳ.' : 'Không có vắc-xin nào khớp bộ lọc.'}
              />
              {rows.length > 0 && canAct && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3">
                  <span className="text-sm font-semibold text-slate-900">
                    Đã chọn {formatCount(selectedRows.length)} vắc-xin, {formatCount(sumBy(selectedRows, (r) => r.order))} liều
                  </span>
                  <div className="flex gap-2.5">
                    {canEstimate && (
                      <Button type="button" variant="secondary" disabled={selectedRows.length === 0} loading={estimateMutation.isPending} onClick={() => void createEstimate()}>
                        Lập bảng dự toán
                      </Button>
                    )}
                    {canOrder && (
                      <Button
                        type="button"
                        disabled={selectedRows.length === 0}
                        onClick={() => {
                          setCreated(null);
                          clear();
                          setOrdering(true);
                        }}
                      >
                        Tạo đơn đặt hàng
                      </Button>
                    )}
                  </div>
                </div>
              )}
              {!plan.isCurrentBranch && (canEstimate || canOrder) && <p className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600">Chuyển sang làm việc tại {plan.branchName} để lập dự toán và đặt hàng.</p>}
            </SectionCard>
          </div>
          <RecordFormNotice saveError={saveError} />
        </>
      )}

      {detailRow && params && <PlanDetailDialog row={detailRow} params={params} onClose={() => setDetailId(null)} />}
      {ordering && (
        <CreateOrdersDialog
          lines={orderLinesFromPlan(selectedRows)}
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
