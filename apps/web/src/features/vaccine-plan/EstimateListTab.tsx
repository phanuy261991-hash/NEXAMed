import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { VaccineEstimateStatus } from '@nexamed/shared';
import { formatVndPlain } from '../../shared/format/currency';
import { useSaveAttempt } from '../../shared/hooks/useSaveAttempt';
import { Button } from '../../shared/ui/Button';
import { Combobox } from '../../shared/ui/Combobox';
import { FilterChips, FilterField, FilterPopover } from '../../shared/ui/FilterPopover';
import { ListLoadError } from '../../shared/ui/ListLoadError';
import { RecordFormNotice } from '../../shared/ui/RecordFormNotice';
import { SectionCard } from '../../shared/ui/SectionCard';
import { Skeleton } from '../../shared/ui/Skeleton';
import { StatusBadge } from '../../shared/ui/StatusBadge';
import { getVietnamTodayDateString } from '../appointment/schedule-grid.utils';
import { useHasPermission } from '../auth/usePermission';
import { formatCount } from '../report/operations/operations-model';
import { ReportGridTable } from '../report/ReportGridTable';
import { PlanControlFields } from './PlanControlFields';
import { PlanDialogShell } from './PlanDialogShell';
import type { PlanBranchState } from './usePlanBranch';
import { useCreateVaccineEstimateMutation, useVaccineEstimatesQuery } from './vaccine-plan.queries';
import { DEFAULT_CONTROLS, ESTIMATE_STATUS, VACCINE_PLAN_PATH, rangeLabel, toPlanParams } from './vaccine-plan-model';

const STATUS_OPTIONS = [{ value: '', label: 'Tất cả' }, ...Object.entries(ESTIMATE_STATUS).map(([value, s]) => ({ value, label: s.label }))];
const FORM_ID = 'vaccine-estimate-create';

function CreateEstimateDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [controls, setControls] = useState(DEFAULT_CONTROLS);
  const [showError, setShowError] = useState(false);
  const mutation = useCreateVaccineEstimateMutation();
  const { saveError, run } = useSaveAttempt();
  const { params, error } = toPlanParams(controls, getVietnamTodayDateString());
  return (
    <PlanDialogShell
      title="Lập bảng dự toán"
      width="max-w-[760px]"
      onClose={onClose}
      footer={
        <>
          <Button type="button" variant="secondary" disabled={mutation.isPending} onClick={onClose}>
            Huỷ
          </Button>
          <Button type="submit" form={FORM_ID} loading={mutation.isPending}>
            Lập bảng dự toán
          </Button>
        </>
      }
    >
      <form
        id={FORM_ID}
        noValidate
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          setShowError(true);
          if (!params) return;
          void run(async () => {
            const saved = await mutation.mutateAsync(params);
            navigate(`${VACCINE_PLAN_PATH}/estimates/${saved.id}`);
          });
        }}
      >
        <PlanControlFields idPrefix="vaccine-estimate" value={controls} onChange={setControls} error={showError ? error : null} />
        <p className="text-[13px] text-slate-600">Bảng gồm mọi vắc-xin có nhu cầu trong kỳ.</p>
        <RecordFormNotice saveError={saveError} />
      </form>
    </PlanDialogShell>
  );
}

/** Tab "Bảng dự toán": các bảng đã lập của chi nhánh, mới nhất trước. */
export function EstimateListTab({ branch }: { branch: PlanBranchState }) {
  const [status, setStatus] = useState<VaccineEstimateStatus | ''>('');
  const [creating, setCreating] = useState(false);
  const canEstimate = useHasPermission('vaccine_plan', 'estimate');
  const query = useVaccineEstimatesQuery({ branchId: branch.branchId, status });
  const data = query.data;
  return (
    <>
      <div className="flex flex-shrink-0 flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <FilterPopover
            activeCount={(status ? 1 : 0) + (branch.branchId ? 1 : 0)}
            onReset={() => {
              setStatus('');
              branch.setBranchId('');
            }}
          >
            {branch.canChoose && (
              <FilterField label="Chi nhánh" htmlFor="vaccine-estimate-branch">
                <Combobox id="vaccine-estimate-branch" value={branch.selectedId} options={branch.options} onChange={branch.setBranchId} placeholder="Chi nhánh đang làm" floating />
              </FilterField>
            )}
            <FilterField label="Tình trạng" htmlFor="vaccine-estimate-status">
              <Combobox id="vaccine-estimate-status" value={status} options={STATUS_OPTIONS} onChange={(v) => setStatus(v as VaccineEstimateStatus | '')} placeholder="Tất cả" floating />
            </FilterField>
          </FilterPopover>
          {canEstimate && !branch.branchId && (
            <Button type="button" onClick={() => setCreating(true)}>
              Lập bảng dự toán
            </Button>
          )}
        </div>
        <FilterChips chips={[...branch.chips(data?.branchName), ...(status ? [{ key: 'status', label: 'Tình trạng', value: ESTIMATE_STATUS[status].label, onRemove: () => setStatus('') }] : [])]} />
      </div>
      {query.isPending ? (
        <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4 shadow-sm" aria-busy="true">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : query.isError || !data ? (
        <ListLoadError error={query.error} fallbackMessage="Không tải được bảng dự toán." onRetry={() => void query.refetch()} fallbackTo="/" fallbackLabel="Về Tổng quan" />
      ) : (
        <div className="flex-shrink-0">
          <SectionCard title="Bảng dự toán đã lập" hint={data.items.length < data.total ? `${formatCount(data.items.length)} bảng mới nhất trên ${formatCount(data.total)}` : `${formatCount(data.total)} bảng`}>
            <ReportGridTable
              ariaLabel="Bảng dự toán đã lập"
              minWidth={972}
              columns={[
                { header: 'Số', width: 'minmax(80px, 0.6fr)' },
                { header: 'Tên', width: 'minmax(170px, 2fr)' },
                { header: 'Kỳ', width: 'minmax(188px, 1.2fr)' },
                { header: 'Liều cần đặt', align: 'right', width: 'minmax(84px, 0.8fr)' },
                { header: 'Tiền dự kiến', align: 'right', width: 'minmax(104px, 0.9fr)' },
                { header: 'Người lập', width: 'minmax(140px, 1.2fr)', indent: true },
                { header: 'Tình trạng', width: 'minmax(100px, 0.8fr)' },
              ]}
              rows={data.items.map((e) => [
                <Link key="n" to={`${VACCINE_PLAN_PATH}/estimates/${e.id}`} className="font-semibold text-blue-700 hover:underline">
                  {e.estimateNo}
                </Link>,
                e.name,
                rangeLabel(e.from, e.to),
                formatCount(e.orderQuantity),
                formatVndPlain(e.amount),
                e.createdByName,
                <StatusBadge key="s" tone={ESTIMATE_STATUS[e.status].tone}>{ESTIMATE_STATUS[e.status].label}</StatusBadge>,
              ])}
              emptyText={status ? 'Không có bảng dự toán nào khớp bộ lọc.' : 'Chưa lập bảng dự toán nào.'}
            />
          </SectionCard>
        </div>
      )}
      {creating && <CreateEstimateDialog onClose={() => setCreating(false)} />}
    </>
  );
}
