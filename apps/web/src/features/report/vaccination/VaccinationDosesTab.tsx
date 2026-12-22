import { useCallback } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { VaccinationDoseReport } from '@nexamed/shared';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { ReportKpiStrip, type ReportKpiItem } from '../../../shared/ui/ReportKpiStrip';
import type { ReportScopeState } from '../../branch/useReportScope';
import { formatCount } from '../operations/operations-model';
import { PeriodReportTab, type PrintContext } from '../operations/PeriodReportTab';
import { ReportCard } from '../ReportCard';
import { ReportGridTable } from '../ReportGridTable';
import type { ReportPeriodState } from '../useReportPeriod';
import { buildVaccinationDosesPrintSpec } from './vaccination-print-builders';
import { AGE_GROUP_LABEL, countOrDash, describeDoseChange, percentFixed, sumBy } from './vaccination-report-model';
import { exportVaccinationDoses, type VaccinationDoseParams } from './vaccination-report.api';
import { useVaccinationDosesQuery } from './vaccination-report.queries';
import { VaccineFilterField, vaccineChips, type VaccineFilterState } from './VaccinationReportParts';

function kpis({ summary: s }: VaccinationDoseReport): ReportKpiItem[] {
  const change = describeDoseChange(s.changePercent);
  return [
    { label: 'Mũi đã tiêm', value: formatCount(s.total), sub: change.text, subTone: change.tone },
    { label: 'Người tiêm', value: formatCount(s.patients), tone: 'blue', sub: `Trung bình ${String(s.dosesPerPatient ?? 0).replace('.', ',')} mũi mỗi người` },
    { label: 'Mũi trong gói', value: formatCount(s.pack), tone: 'teal', sub: `${percentFixed(s.packPercent)} tổng số mũi` },
    { label: 'Mũi tiêm lẻ', value: formatCount(s.single), sub: `${percentFixed(s.singlePercent)} tổng số mũi` },
  ];
}

const right = (header: string, width = 'minmax(64px, 1fr)') => ({ header, align: 'right' as const, width });

function Body({ report }: { report: VaccinationDoseReport }) {
  const { summary: s, byVaccine: v } = report;
  if (s.total === 0) return <EmptyState icon={Syringe} title="Chưa có mũi tiêm nào trong kỳ" description="Đổi kỳ, vắc-xin hoặc phạm vi chi nhánh." />;
  return (
    <>
      <ReportKpiStrip items={kpis(report)} ariaLabel="Số liệu mũi đã tiêm" />
      <ReportCard title="Theo vắc-xin và mũi" hint="Mũi">
        <ReportGridTable
          ariaLabel="Theo vắc-xin và mũi"
          minWidth={860}
          columns={[{ header: 'Vắc-xin', width: 'minmax(200px, 3fr)' }, right('Mũi 1'), right('Mũi 2'), right('Mũi 3'), right('Mũi 4 trở lên', 'minmax(120px, 1fr)'), right('Trong gói', 'minmax(88px, 1fr)'), right('Tiêm lẻ', 'minmax(72px, 1fr)'), right('Tổng')]}
          rows={v.map((r) => [
            <span key="n" className="font-semibold text-slate-900">{r.vaccineName}</span>,
            ...[r.dose1, r.dose2, r.dose3, r.dose4Plus, r.pack, r.single].map(countOrDash),
            <span key="t" className="font-semibold text-slate-900">{formatCount(r.total)}</span>,
          ])}
          footer={['Tổng cộng', ...[sumBy(v, (r) => r.dose1), sumBy(v, (r) => r.dose2), sumBy(v, (r) => r.dose3), sumBy(v, (r) => r.dose4Plus), s.pack, s.single, s.total].map(countOrDash)]}
        />
      </ReportCard>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ReportCard title="Theo nhóm tuổi" hint="Mũi">
          <ReportGridTable
            ariaLabel="Theo nhóm tuổi"
            columns={[{ header: 'Nhóm tuổi lúc tiêm', width: 'minmax(0, 2.4fr)' }, right('Người tiêm', 'minmax(0, 1fr)'), right('Mũi', 'minmax(0, 0.8fr)'), right('Tỷ lệ', 'minmax(0, 1fr)')]}
            rows={report.byAge.map((a) => [AGE_GROUP_LABEL[a.group], countOrDash(a.patients), countOrDash(a.doses), percentFixed(a.percent)])}
            footer={['Tổng cộng', formatCount(s.patients), formatCount(s.total), '100%']}
          />
        </ReportCard>
        {report.branchCount > 1 && (
          <ReportCard title="Theo chi nhánh" hint="Mũi">
            <ReportGridTable
              ariaLabel="Theo chi nhánh"
              columns={[{ header: 'Chi nhánh', width: 'minmax(0, 2fr)' }, right('Trong gói', 'minmax(0, 1fr)'), right('Tiêm lẻ', 'minmax(0, 1fr)'), right('Tổng', 'minmax(0, 1fr)')]}
              rows={report.byBranch.map((b) => [b.branchName, countOrDash(b.pack), countOrDash(b.single), countOrDash(b.total)])}
              footer={['Tổng cộng', formatCount(s.pack), formatCount(s.single), formatCount(s.total)]}
            />
          </ReportCard>
        )}
      </div>
    </>
  );
}

/** Tab "Mũi đã tiêm": số mũi theo vắc-xin, thứ tự mũi, hình thức, nhóm tuổi lúc tiêm và chi nhánh. */
export function VaccinationDosesTab({ period, scope, vaccine, onReset }: { period: ReportPeriodState; scope: ReportScopeState; vaccine: VaccineFilterState; onReset: () => void }) {
  const buildPrint = useCallback((report: VaccinationDoseReport, ctx: PrintContext) => buildVaccinationDosesPrintSpec(report, { ...ctx, filterLines: vaccine.name ? [`Vắc-xin: ${vaccine.name}`] : [] }), [vaccine.name]);
  return (
    <PeriodReportTab<VaccinationDoseReport, VaccinationDoseParams>
      period={period}
      scope={scope}
      controls={<VaccineFilterField filter={vaccine} />}
      extraChips={vaccineChips(vaccine)}
      extraParams={{ vaccineId: vaccine.id }}
      onResetFilters={onReset}
      exportFile={exportVaccinationDoses}
      useReport={useVaccinationDosesQuery}
      buildPrint={buildPrint}
      errorMessage="Không tải được báo cáo mũi đã tiêm."
    >
      {(report) => <Body report={report} />}
    </PeriodReportTab>
  );
}
