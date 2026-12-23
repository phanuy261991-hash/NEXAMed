import { useCallback, useState } from 'react';
import type { VaccinationDueFilter, VaccinationPackReport } from '@nexamed/shared';
import { formatVndPlain } from '../../../shared/format/currency';
import { formatDobDisplay } from '../../../shared/format/date';
import { Combobox } from '../../../shared/ui/Combobox';
import { FilterField } from '../../../shared/ui/FilterPopover';
import { ReportKpiStrip, type ReportKpiItem } from '../../../shared/ui/ReportKpiStrip';
import type { ReportScopeState } from '../../branch/useReportScope';
import { formatCount } from '../operations/operations-model';
import { PeriodReportTab, type PrintContext } from '../operations/PeriodReportTab';
import { ReportCard } from '../ReportCard';
import { ReportGridTable } from '../ReportGridTable';
import type { ReportPeriodState } from '../useReportPeriod';
import { buildVaccinationPacksPrintSpec } from './vaccination-print-builders';
import { DUE_FILTER_OPTIONS, dueBadge, vaccineDose } from './vaccination-report-model';
import { exportVaccinationPacks, type VaccinationPackParams } from './vaccination-report.api';
import { useVaccinationPacksQuery } from './vaccination-report.queries';
import { TwoLineCell } from '../../../shared/ui/TwoLineCell';
import { BadgeCell } from './VaccinationReportParts';

function kpis(report: VaccinationPackReport): ReportKpiItem[] {
  const s = report.summary;
  return [
    { label: 'Gói bán trong kỳ', value: formatCount(s.packs), tone: 'blue', sub: 'Đã thu tiền' },
    { label: 'Tiền gói', value: formatVndPlain(s.amount), tone: 'green', sub: 'Không tính gói đã hoàn' },
    { label: 'Mũi quá hạn', value: formatCount(s.overdue), tone: 'rose', sub: 'Tính đến hôm nay' },
    { label: 'Mũi đến hạn 30 ngày tới', value: formatCount(s.upcoming), tone: 'amber', sub: `Đến ${formatDobDisplay(report.dueUntil)}` },
  ];
}

const right = (header: string) => ({ header, align: 'right' as const, width: 'minmax(80px, 1fr)' });

function Body({ report }: { report: VaccinationPackReport }) {
  const s = report.summary;
  return (
    <>
      <ReportKpiStrip items={kpis(report)} ariaLabel="Số liệu gói tiêm và mũi đến hạn" />
      <ReportCard title="Gói bán trong kỳ" hint="Theo ngày thu tiền">
        <ReportGridTable
          ariaLabel="Gói bán trong kỳ"
          minWidth={760}
          columns={[{ header: 'Gói', width: 'minmax(180px, 2fr)' }, right('Số gói'), { ...right('Tiền gói'), width: 'minmax(120px, 1.2fr)' }, right('Tổng mũi'), right('Đã tiêm'), right('Còn lại')]}
          rows={report.packs.map((p) => [
            <span key="n" className="font-semibold text-slate-900">{p.name}</span>,
            formatCount(p.packs),
            formatVndPlain(p.amount),
            formatCount(p.doses),
            formatCount(p.given),
            formatCount(p.remaining),
          ])}
          footer={['Tổng cộng', formatCount(s.packs), formatVndPlain(s.amount), formatCount(s.doses), formatCount(s.given), formatCount(s.remaining)]}
          emptyText="Chưa bán gói nào trong kỳ đã chọn."
        />
      </ReportCard>
      <ReportCard title="Mũi cần gọi nhắc" hint={`${formatCount(s.overdue)} quá hạn, ${formatCount(s.upcoming)} đến hạn trong 30 ngày`}>
        <ReportGridTable
          ariaLabel="Mũi cần gọi nhắc"
          minWidth={972}
          columns={[
            { header: 'Bệnh nhân', width: 'minmax(130px, 1.3fr)' },
            { header: 'Ngày sinh', width: '84px' },
            { header: 'Người nhà', width: 'minmax(108px, 1fr)' },
            { header: 'Vắc-xin và mũi', width: 'minmax(140px, 1.4fr)' },
            { header: 'Gói', width: 'minmax(100px, 1fr)' },
            { header: 'Ngày dự kiến', width: '84px' },
            { header: 'Tình trạng', width: '126px' },
            { header: 'Lịch hẹn', width: '84px' },
          ]}
          rows={report.dueItems.map((d) => [
            <TwoLineCell truncate={false} key="p" main={d.patientName} sub={d.patientCode} />,
            formatDobDisplay(d.patientDob),
            d.guardianName ? <TwoLineCell truncate={false} key="g" main={d.guardianName} sub={d.phone} strong={false} /> : d.phone,
            vaccineDose(d.vaccineName, d.doseNo),
            d.packName,
            formatDobDisplay(d.plannedDate),
            <BadgeCell key="s" badge={dueBadge(d.daysLeft)} />,
            d.appointmentDate ? formatDobDisplay(d.appointmentDate) : <span key="a" className="text-slate-600">Chưa có</span>,
          ])}
          emptyText="Không có mũi nào cần gọi nhắc."
        />
        {report.dueTotal > 0 && (
          <div className="border-t border-slate-100 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-900">
            Đang hiện {formatCount(report.dueItems.length)} trên {formatCount(report.dueTotal)} mũi
          </div>
        )}
      </ReportCard>
    </>
  );
}

/** Tab "Gói và mũi đến hạn": gói bán trong kỳ (theo ngày thu tiền) và mũi của gói cần gọi nhắc tính đến hôm nay (không phụ thuộc kỳ). */
export function VaccinationPacksTab({ period, scope, onReset }: { period: ReportPeriodState; scope: ReportScopeState; onReset: () => void }) {
  const [due, setDue] = useState<VaccinationDueFilter>('ALL');
  const dueLabel = DUE_FILTER_OPTIONS.find((o) => o.value === due)!.label;
  const buildPrint = useCallback((report: VaccinationPackReport, ctx: PrintContext) => buildVaccinationPacksPrintSpec(report, { ...ctx, filterLines: due === 'ALL' ? [] : [`Mũi cần gọi: ${dueLabel}`] }), [due, dueLabel]);
  return (
    <PeriodReportTab<VaccinationPackReport, VaccinationPackParams>
      period={period}
      scope={scope}
      controls={
        <FilterField label="Mũi cần gọi" htmlFor="vaccination-report-due">
          <Combobox id="vaccination-report-due" value={due} options={[...DUE_FILTER_OPTIONS]} onChange={(v) => setDue((v || 'ALL') as VaccinationDueFilter)} placeholder="Quá hạn và đến hạn" floating />
        </FilterField>
      }
      extraChips={due === 'ALL' ? [] : [{ key: 'due', label: 'Mũi cần gọi', value: dueLabel, onRemove: () => setDue('ALL') }]}
      extraParams={{ due }}
      onResetFilters={() => {
        setDue('ALL');
        onReset();
      }}
      exportFile={exportVaccinationPacks}
      useReport={useVaccinationPacksQuery}
      buildPrint={buildPrint}
      errorMessage="Không tải được báo cáo gói tiêm và mũi đến hạn."
    >
      {(report) => <Body report={report} />}
    </PeriodReportTab>
  );
}
