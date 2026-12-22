import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBreadcrumb } from '../../shared/layout/breadcrumb.context';
import { TabBar } from '../../shared/ui/TabBar';
import { EstimateListTab } from './EstimateListTab';
import { PlanNeedTab } from './PlanNeedTab';
import { usePlanBranch } from './usePlanBranch';
import { DEFAULT_CONTROLS, VACCINE_PLAN_TABS } from './vaccine-plan-model';

/**
 * "Kế hoạch vắc-xin" (menu Tiêm chủng, docs/DECISIONS.md #345, mockup duyệt 22/12/2026): định lượng vắc-xin cần cho gói đã bán và tiêm lẻ, lập bảng dự toán, tạo đơn đặt hàng nhà cung cấp.
 * Chi nhánh đang xem và điều kiện tính giữ nguyên khi đổi tab.
 */
export function VaccinePlanPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') === 'estimates' ? 'estimates' : 'need';
  useBreadcrumb([{ label: 'Tiêm chủng' }, { label: tab === 'estimates' ? 'Bảng dự toán' : 'Kế hoạch vắc-xin' }]);
  const branch = usePlanBranch();
  const [controls, setControls] = useState(DEFAULT_CONTROLS);
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6">
      <h1 className="flex-shrink-0 text-[22px] font-semibold text-slate-900">Kế hoạch vắc-xin</h1>
      <TabBar tabs={[...VACCINE_PLAN_TABS]} active={tab} onChange={(next) => setSearchParams(next === 'need' ? {} : { tab: next }, { replace: true })} variant="underline" className="flex-shrink-0" />
      {tab === 'need' ? <PlanNeedTab branch={branch} controls={controls} onControlsChange={setControls} /> : <EstimateListTab branch={branch} />}
    </div>
  );
}
