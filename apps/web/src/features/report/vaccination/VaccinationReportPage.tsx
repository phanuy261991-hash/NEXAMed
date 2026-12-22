import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useBreadcrumb } from '../../../shared/layout/breadcrumb.context';
import { TabBar } from '../../../shared/ui/TabBar';
import { useReportScope } from '../../branch/useReportScope';
import { useReportPeriod } from '../useReportPeriod';
import { parseVaccinationReportTab, VACCINATION_REPORT_DEFAULT_TAB, VACCINATION_REPORT_TABS } from './vaccination-report-model';
import { VaccinationDosesTab } from './VaccinationDosesTab';
import { VaccinationNotGivenTab } from './VaccinationNotGivenTab';
import { VaccinationPacksTab } from './VaccinationPacksTab';
import { VaccinationRegisterTab } from './VaccinationRegisterTab';
import { useVaccineFilter } from './VaccinationReportParts';

/**
 * Trang báo cáo "Tiêm chủng" (docs/DECISIONS.md #344, mockup đã duyệt 22/12/2026): 4 tab nhớ trong `?tab=`; kỳ, phạm vi chi nhánh và bộ lọc vắc-xin giữ chung giữa các tab.
 * Quyền `vaccination_report.read` (mặc định chỉ quản lý phòng khám), route bọc `ModulePackGate` nên gói "Tiêm chủng" tắt thì không vào được.
 */
export function VaccinationReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = parseVaccinationReportTab(searchParams.get('tab'));
  useBreadcrumb([{ label: 'Báo cáo' }, { label: 'Tiêm chủng' }, { label: VACCINATION_REPORT_TABS.find((t) => t.id === tab)?.label ?? '' }]);
  const scope = useReportScope();
  const period = useReportPeriod('thisMonth');
  const [vaccineId, setVaccineId] = useState('');
  const vaccine = useVaccineFilter(vaccineId, setVaccineId);
  const onReset = () => {
    scope.setScope('current');
    period.setKind('thisMonth');
    setVaccineId('');
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6">
      <h1 className="flex-shrink-0 text-[22px] font-semibold text-slate-900">Tiêm chủng</h1>
      <TabBar tabs={[...VACCINATION_REPORT_TABS]} active={tab} onChange={(next) => setSearchParams(next === VACCINATION_REPORT_DEFAULT_TAB ? {} : { tab: next }, { replace: true })} variant="underline" className="flex-shrink-0" />
      {tab === 'doses' && <VaccinationDosesTab period={period} scope={scope} vaccine={vaccine} onReset={onReset} />}
      {tab === 'register' && <VaccinationRegisterTab period={period} scope={scope} vaccine={vaccine} onReset={onReset} />}
      {tab === 'not-given' && <VaccinationNotGivenTab period={period} scope={scope} vaccine={vaccine} onReset={onReset} />}
      {tab === 'packs' && <VaccinationPacksTab period={period} scope={scope} onReset={onReset} />}
    </div>
  );
}
