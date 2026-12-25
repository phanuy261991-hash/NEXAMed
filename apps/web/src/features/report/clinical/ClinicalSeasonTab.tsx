import { useState } from 'react';
import { Stethoscope } from '@phosphor-icons/react';
import type { ClinicalSeasonGroupBy, ClinicalSeasonReport } from '@nexamed/shared';
import { formatDobDisplay } from '../../../shared/format/date';
import { CompareLineChart } from '../../../shared/ui/charts/CompareLineChart';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { ReportKpiStrip, type ReportKpiItem } from '../../../shared/ui/ReportKpiStrip';
import { SegmentedToggle } from '../../../shared/ui/SegmentedToggle';
import type { ReportScopeState } from '../../branch/useReportScope';
import { formatCount, formatPercent } from '../operations/operations-model';
import { PeriodReportTab } from '../operations/PeriodReportTab';
import { ReportCard } from '../ReportCard';
import { ReportPeriodControl } from '../ReportPeriodControl';
import { useAgeGroupFilter } from '../useAgeGroupFilter';
import type { ReportPeriodState } from '../useReportPeriod';
import { YEARLY_FILTER_WIDTH, YEARLY_PERIOD_KINDS, YEARLY_PERIOD_LABELS } from '../yearly-period';
import { exportClinicalSeasonExcel, type ClinicalSeasonParams } from './clinical.api';
import { useClinicalSeasonQuery } from './clinical.queries';
import { SEASON_GROUP_BY_ITEMS, SEASON_MIN_PREVIOUS, formatChange, monthColumnLabels, seasonSeriesNames } from './clinical-model';
import { buildClinicalSeasonPrintSpec } from './clinical-print-builders';
import { SeasonHeatTable } from './SeasonHeatTable';

function kpis(report: ClinicalSeasonReport): ReportKpiItem[] {
  const s = report.summary;
  const unit = report.groupBy === 'CODE' ? 'Mã bệnh' : 'Nhóm bệnh';
  const noCompare = report.previous.state === 'FULL' ? 'cùng kỳ năm trước không có lượt nào' : 'chưa đủ số liệu cùng kỳ năm trước';
  const oneYear = new Set(report.months.map((m) => m.slice(0, 4))).size === 1;
  const peak = s.peakMonth;
  return [
    { label: 'Lượt khám', value: formatCount(s.visits), tone: 'blue', sub: s.changePercent === null ? noCompare : `${formatChange(s.changePercent)} so với cùng kỳ năm trước` },
    { label: 'Tháng đông nhất', value: peak ? `Tháng ${Number(peak.month.slice(5))}${oneYear ? '' : `/${peak.month.slice(0, 4)}`}` : '—', sub: peak ? `${formatCount(peak.visits)} lượt` : undefined },
    { label: `${unit} nhiều nhất`, value: formatPercent(s.topGroup?.percent ?? null), sub: s.topGroup?.name },
    {
      label: `${report.groupBy === 'CODE' ? 'Mã' : 'Nhóm'} tăng nhiều nhất`,
      value: s.fastestGroup ? formatChange(s.fastestGroup.changePercent) : '—',
      tone: s.fastestGroup ? 'amber' : 'default',
      sub: s.fastestGroup?.name ?? (report.previous.state === 'FULL' ? `chỉ xét nhóm có từ ${SEASON_MIN_PREVIOUS} lượt ở cùng kỳ` : 'chưa đủ số liệu cùng kỳ năm trước'),
    },
  ];
}

/** Dòng ghi chú dưới bảng: chỉ hiện khi có điều người xem cần biết để hiểu đúng số. */
function notes(report: ClinicalSeasonReport): string[] {
  return [
    ...(report.previous.state === 'PARTIAL' ? [`Phòng khám có lượt khám đầu tiên ngày ${formatDobDisplay(report.previous.firstVisitDate!)} nên cùng kỳ năm trước chưa đủ để so sánh.`] : []),
    ...(report.summary.withoutDiagnosis > 0 ? [`Chưa tính ${formatCount(report.summary.withoutDiagnosis)} lượt đã hoàn tất nhưng chưa ghi chẩn đoán chính.`] : []),
  ];
}

function Body({ report }: { report: ClinicalSeasonReport }) {
  const [picked, setPicked] = useState('');
  if (report.summary.visits === 0) {
    return <EmptyState icon={Stethoscope} title="Không có lượt khám nào có chẩn đoán trong kỳ" description="Đổi kỳ, nhóm tuổi hoặc phạm vi chi nhánh." />;
  }
  // Nhóm đã chọn có thể không còn trong bảng sau khi đổi bộ lọc: rơi về nhóm nhiều nhất.
  const selected = report.rows.find((r) => r.code === picked) ?? report.rows[0]!;
  const names = seasonSeriesNames(report.months);
  const footnotes = notes(report);
  const oneYear = new Set(report.months.map((m) => m.slice(0, 4))).size === 1;
  const axis = oneYear ? report.months.map((m) => `Tháng ${Number(m.slice(5))}`) : monthColumnLabels(report.months);
  return (
    <>
      <ReportKpiStrip items={kpis(report)} ariaLabel="Số liệu mùa bệnh" />
      <ReportCard title="Lượt khám theo tháng" hint={report.months.length > 1 ? `Ô càng đậm, tháng đó càng nhiều so với các tháng khác của cùng ${report.groupBy === 'CODE' ? 'mã' : 'nhóm'} bệnh` : undefined}>
        <SeasonHeatTable report={report} selectedCode={selected.code} onSelect={setPicked} />
        {footnotes.length > 0 && <p className="border-t border-slate-100 px-4 py-2.5 text-[13px] text-slate-600">{footnotes.join(' ')}</p>}
      </ReportCard>
      {report.months.length > 1 && (
        <ReportCard title={selected.name} hint={`Bấm một ${report.groupBy === 'CODE' ? 'mã' : 'nhóm'} bệnh ở bảng trên để đổi`} bodyClassName="px-4 pb-2 pt-3">
          <CompareLineChart
            labels={axis}
            current={{ name: names.current, shortName: names.currentShort, values: selected.months }}
            previous={selected.previousMonths ? { name: names.previous, shortName: names.previousShort, values: selected.previousMonths } : null}
            unit="lượt"
            ariaLabel={`Lượt khám theo tháng của ${selected.name}`}
          />
        </ReportCard>
      )}
    </>
  );
}

/** Tab "Mùa bệnh" (gói Nhi N7, #352): lượt khám từng nhóm bệnh theo tháng, so cùng kỳ năm trước, lọc theo tuổi; mọi loại phòng khám đều xem được. */
export function ClinicalSeasonTab({ period, scope }: { period: ReportPeriodState; scope: ReportScopeState }) {
  const [groupBy, setGroupBy] = useState<ClinicalSeasonGroupBy>('BLOCK');
  const age = useAgeGroupFilter();
  return (
    <PeriodReportTab<ClinicalSeasonReport, ClinicalSeasonParams>
      period={period}
      scope={scope}
      periodControl={<ReportPeriodControl period={period} kinds={YEARLY_PERIOD_KINDS} labels={YEARLY_PERIOD_LABELS} />}
      filterWidth={YEARLY_FILTER_WIDTH}
      controls={
        <>
          {age.control}
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-slate-800">Gom theo</span>
            <SegmentedToggle<ClinicalSeasonGroupBy> items={SEASON_GROUP_BY_ITEMS} value={groupBy} onChange={setGroupBy} ariaLabel="Gom mùa bệnh theo" />
          </div>
        </>
      }
      extraChips={[...age.chips, ...(groupBy === 'CODE' ? [{ key: 'groupBy', label: 'Gom theo', value: 'Từng mã bệnh', onRemove: () => setGroupBy('BLOCK') }] : [])]}
      extraParams={{ ageGroup: age.ageGroup, groupBy }}
      onResetFilters={() => {
        period.setKind('year');
        scope.setScope('current');
        age.reset();
        setGroupBy('BLOCK');
      }}
      exportFile={exportClinicalSeasonExcel}
      useReport={useClinicalSeasonQuery}
      buildPrint={buildClinicalSeasonPrintSpec}
      errorMessage="Không tải được báo cáo mùa bệnh."
    >
      {(report) => <Body report={report} />}
    </PeriodReportTab>
  );
}
