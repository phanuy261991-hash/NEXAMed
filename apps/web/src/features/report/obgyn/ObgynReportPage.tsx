import { useSearchParams } from 'react-router-dom';
import { useBreadcrumb } from '../../../shared/layout/breadcrumb.context';
import { TabBar } from '../../../shared/ui/TabBar';
import { useHasPermission } from '../../auth/usePermission';
import { useReportScope } from '../../branch/useReportScope';
import { useReportPeriod } from '../useReportPeriod';
import { GynecologyTab, PacksTab, PregnanciesTab, QualityTab } from './ObgynReportTabs';
import { obgynReportTabs, parseObgynReportTab } from './obgyn-report-model';

/** Trang báo cáo "Sản phụ khoa" (docs/DECISIONS.md #370). Quyền `obgyn_report.read`; tab Gói thai sản cần thêm quyền xem doanh thu. */
export function ObgynReportPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const canSeeMoney = useHasPermission('revenue_report', 'read');
  const tabs = obgynReportTabs(canSeeMoney);
  const tab = parseObgynReportTab(searchParams.get('tab'), canSeeMoney);
  useBreadcrumb([{ label: 'Báo cáo' }, { label: 'Sản phụ khoa' }, { label: tabs.find((t) => t.id === tab)?.label ?? '' }]);
  const scope = useReportScope();
  const period = useReportPeriod('thisMonth');
  const onReset = () => {
    scope.setScope('current');
    period.setKind('thisMonth');
  };
  const shared = { period, scope, onReset };
  return (
    <div className="flex h-full min-h-0 flex-col gap-4 overflow-y-auto p-6">
      <h1 className="flex-shrink-0 text-[22px] font-semibold text-slate-900">Sản phụ khoa</h1>
      <TabBar tabs={[...tabs]} active={tab} onChange={(next) => setSearchParams(next === 'pregnancies' ? {} : { tab: next }, { replace: true })} variant="underline" className="flex-shrink-0" />
      {tab === 'pregnancies' && <PregnanciesTab {...shared} />}
      {tab === 'quality' && <QualityTab {...shared} />}
      {tab === 'gynecology' && <GynecologyTab {...shared} />}
      {tab === 'packs' && <PacksTab {...shared} />}
    </div>
  );
}
