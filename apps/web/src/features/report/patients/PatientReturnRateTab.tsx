import { useState } from 'react';
import { UsersThree } from '@phosphor-icons/react';
import type { PatientReturnGroupRow, PatientReturnRateReport, PatientReturnWindowDays } from '@nexamed/shared';
import { StackedPercentChart, type StackedPercentItem } from '../../../shared/ui/charts/StackedPercentChart';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { ReportKpiStrip, type ReportKpiItem } from '../../../shared/ui/ReportKpiStrip';
import { SegmentedToggle } from '../../../shared/ui/SegmentedToggle';
import type { ReportScopeState } from '../../branch/useReportScope';
import { formatCount, formatPercent } from '../operations/operations-model';
import { PeriodReportTab } from '../operations/PeriodReportTab';
import { ReportCard } from '../ReportCard';
import { ReportGridTable } from '../ReportGridTable';
import { ReportPeriodControl } from '../ReportPeriodControl';
import { useAgeGroupFilter } from '../useAgeGroupFilter';
import type { ReportPeriodState } from '../useReportPeriod';
import { YEARLY_FILTER_WIDTH, YEARLY_PERIOD_KINDS, YEARLY_PERIOD_LABELS } from '../yearly-period';
import { exportPatientReturnRateExcel, type PatientReturnRateParams } from './patients.api';
import { usePatientReturnRateQuery } from './patients.queries';
import { RETURN_DEFAULT_WINDOW_DAYS, RETURN_WINDOW_DAYS, formatMonth } from './patients-model';
import { buildPatientReturnRatePrintSpec } from './patients-print-builders';

const SERIES = [
  { name: 'Tự quay lại', color: '#2563eb' },
  { name: 'Theo hẹn tái khám', color: '#0d9488' },
] as const;

const WINDOW_ITEMS = RETURN_WINDOW_DAYS.map((d) => ({ id: String(d), label: `${d} ngày` }));

function kpis(report: PatientReturnRateReport): ReportKpiItem[] {
  const s = report.summary;
  const patients = (count: number) => (s.matured > 0 ? `${formatCount(count)} bệnh nhân` : `chưa ai đủ ${report.windowDays} ngày theo dõi`);
  return [
    { label: 'Bệnh nhân có khám', value: formatCount(s.patients), sub: `${formatCount(s.matured)} người đã đủ ${report.windowDays} ngày theo dõi` },
    { label: 'Quay lại', value: formatPercent(s.returnedPercent), tone: 'blue', sub: s.matured > 0 ? `${formatCount(s.returned)} trên ${formatCount(s.matured)} bệnh nhân` : patients(0) },
    { label: 'Tự quay lại', value: formatPercent(s.selfPercent), sub: patients(s.self) },
    { label: 'Theo hẹn tái khám', value: formatPercent(s.scheduledPercent), tone: 'teal', sub: patients(s.scheduled) },
  ];
}

function chartItems(report: PatientReturnRateReport): StackedPercentItem[] {
  const oneYear = new Set(report.byMonth.map((m) => m.month.slice(0, 4))).size === 1;
  return report.byMonth.map((m) => {
    const label = oneYear ? `Tháng ${Number(m.month.slice(5))}` : formatMonth(m.month);
    const ready = m.selfPercent !== null && m.scheduledPercent !== null;
    return {
      label,
      percents: ready ? [m.selfPercent!, m.scheduledPercent!] : null,
      totalLabel: formatPercent(m.returnedPercent),
      emptyLines: m.patients > 0 ? ['chưa đủ', `${report.windowDays} ngày`] : ['không có', 'bệnh nhân'],
      tooltip: ready
        ? `${label}: ${formatCount(m.returned)} trên ${formatCount(m.matured)} bệnh nhân quay lại\nTự quay lại: ${formatCount(m.self)}\nTheo hẹn tái khám: ${formatCount(m.scheduled)}`
        : `${label}: ${formatCount(m.patients)} bệnh nhân${m.patients > 0 ? `, chưa ai đủ ${report.windowDays} ngày theo dõi` : ''}`,
    };
  });
}

function GroupCard({ title, hint, first, rows, windowDays, emptyText }: { title: string; hint: string; first: string; rows: readonly PatientReturnGroupRow[]; windowDays: number; emptyText: string }) {
  return (
    <ReportCard title={title} hint={hint}>
      <ReportGridTable
        ariaLabel={title}
        minWidth={560}
        columns={[
          { header: first, width: 'minmax(130px, 1fr)' },
          { header: `Đủ ${windowDays} ngày`, align: 'right', width: '80px' },
          { header: 'Quay lại', align: 'right', width: '60px' },
          { header: 'Tỷ lệ', align: 'right', width: '56px' },
          { header: 'Theo hẹn', align: 'right', width: '64px' },
          { header: 'Tự quay lại', align: 'right', width: '76px' },
        ]}
        rows={rows.map((r) => [
          <span key="n" className="font-semibold text-slate-900">{r.name}</span>,
          formatCount(r.matured),
          <span key="r" className="font-semibold">{formatCount(r.returned)}</span>,
          <span key="p" className="font-semibold">{formatPercent(r.returnedPercent)}</span>,
          formatCount(r.scheduled),
          formatCount(r.self),
        ])}
        emptyText={emptyText}
      />
    </ReportCard>
  );
}

function Body({ report }: { report: PatientReturnRateReport }) {
  if (report.summary.patients === 0) {
    return <EmptyState icon={UsersThree} title="Không có lượt khám nào trong kỳ" description="Đổi kỳ, nhóm tuổi hoặc phạm vi chi nhánh." />;
  }
  return (
    <>
      <ReportKpiStrip items={kpis(report)} ariaLabel="Số liệu tỷ lệ quay lại" />
      <ReportCard title="Tỷ lệ quay lại theo tháng" hint="Tháng của lượt khám đầu tiên trong kỳ" bodyClassName="px-4 pb-2 pt-3">
        <StackedPercentChart items={chartItems(report)} series={SERIES} ariaLabel="Tỷ lệ quay lại theo tháng" />
      </ReportCard>
      <div className="grid items-start gap-4 min-[1400px]:grid-cols-2">
        <GroupCard title="Theo nhóm tuổi" hint="Tuổi ở lượt khám đầu" first="Nhóm tuổi" rows={report.byAge} windowDays={report.windowDays} emptyText="Chưa có dữ liệu." />
        <GroupCard
          title="Theo bệnh của lượt khám đầu"
          hint={report.diseaseGroupCount > report.byDisease.length ? `${report.byDisease.length} nhóm nhiều nhất` : ''}
          first="Nhóm bệnh"
          rows={report.byDisease}
          windowDays={report.windowDays}
          emptyText="Chưa có lượt khám đầu nào ghi chẩn đoán."
        />
      </div>
    </>
  );
}

/** Tab "Tỷ lệ quay lại" (gói Nhi N7, #352): tỷ lệ khám lại trong N ngày sau lượt khám đầu tiên của kỳ, tách theo hẹn và tự quay lại. */
export function PatientReturnRateTab({ period, scope }: { period: ReportPeriodState; scope: ReportScopeState }) {
  const [windowDays, setWindowDays] = useState<PatientReturnWindowDays>(RETURN_DEFAULT_WINDOW_DAYS);
  const age = useAgeGroupFilter();
  return (
    <PeriodReportTab<PatientReturnRateReport, PatientReturnRateParams>
      period={period}
      scope={scope}
      periodControl={<ReportPeriodControl period={period} kinds={YEARLY_PERIOD_KINDS} labels={YEARLY_PERIOD_LABELS} />}
      filterWidth={YEARLY_FILTER_WIDTH}
      controls={
        <>
          {age.control}
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-slate-800">Quay lại trong</span>
            <SegmentedToggle items={WINDOW_ITEMS} value={String(windowDays)} onChange={(v) => setWindowDays(Number(v) as PatientReturnWindowDays)} ariaLabel="Quay lại trong" />
          </div>
        </>
      }
      extraChips={[
        ...age.chips,
        // Số ngày theo dõi quyết định ý nghĩa của mọi số nên chip luôn hiện; chỉ bỏ được khi đang khác mặc định.
        { key: 'windowDays', label: 'Quay lại trong', value: `${windowDays} ngày`, ...(windowDays === RETURN_DEFAULT_WINDOW_DAYS ? {} : { onRemove: () => setWindowDays(RETURN_DEFAULT_WINDOW_DAYS) }) },
      ]}
      extraParams={{ ageGroup: age.ageGroup, windowDays }}
      onResetFilters={() => {
        period.setKind('year');
        scope.setScope('current');
        age.reset();
        setWindowDays(RETURN_DEFAULT_WINDOW_DAYS);
      }}
      exportFile={exportPatientReturnRateExcel}
      useReport={usePatientReturnRateQuery}
      buildPrint={buildPatientReturnRatePrintSpec}
      errorMessage="Không tải được báo cáo tỷ lệ quay lại."
    >
      {(report) => <Body report={report} />}
    </PeriodReportTab>
  );
}
