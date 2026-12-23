import { useCallback } from 'react';
import { Syringe } from '@phosphor-icons/react';
import type { VaccinationNotGivenReport } from '@nexamed/shared';
import { formatVndPlain } from '../../../shared/format/currency';
import { formatDobDisplay } from '../../../shared/format/date';
import { EmptyState } from '../../../shared/ui/EmptyState';
import { ReportKpiStrip, type ReportKpiItem } from '../../../shared/ui/ReportKpiStrip';
import type { ReportScopeState } from '../../branch/useReportScope';
import { formatCount } from '../operations/operations-model';
import { PeriodReportTab, type PrintContext } from '../operations/PeriodReportTab';
import { ReportCard } from '../ReportCard';
import { ReportGridTable } from '../ReportGridTable';
import type { ReportPeriodState } from '../useReportPeriod';
import { buildVaccinationNotGivenPrintSpec } from './vaccination-print-builders';
import { countOrDash, KIND_BADGE, MONEY_BADGE, percentFixed, reactionBadge, reactionRowLabel, reasonLabel, sumBy, vaccineDose } from './vaccination-report-model';
import { exportVaccinationNotGiven, type VaccinationDoseParams } from './vaccination-report.api';
import { useVaccinationNotGivenQuery } from './vaccination-report.queries';
import { TwoLineCell } from '../../../shared/ui/TwoLineCell';
import { BadgeCell, VaccineFilterField, vaccineChips, type VaccineFilterState } from './VaccinationReportParts';

function kpis({ summary: s }: VaccinationNotGivenReport): ReportKpiItem[] {
  return [
    { label: 'Không tiêm', value: formatCount(s.notGiven), sub: `${percentFixed(s.notGivenPercent)} số mũi chỉ định` },
    { label: 'Chờ hoàn tiền', value: formatVndPlain(s.pendingRefundAmount), tone: 'amber', sub: `${formatCount(s.pendingRefundCount)} mũi tiêm lẻ đã thu tiền` },
    { label: 'Phản ứng nhẹ', value: formatCount(s.mild), tone: 'amber', sub: `${percentFixed(s.mildPercent)} số mũi đã tiêm` },
    { label: 'Phản ứng cần xử lý', value: formatCount(s.severe), tone: 'rose', sub: `${percentFixed(s.severePercent)} số mũi đã tiêm` },
  ];
}

/** "7 mũi", hoặc "2.000 trên 2.310 mũi" khi danh sách bị cắt ở mức tối đa. */
const listHint = (shown: number, total: number): string => (shown < total ? `${formatCount(shown)} trên ${formatCount(total)} mũi` : `${formatCount(total)} mũi`);

const right = (header: string, width = 'minmax(0, 1fr)') => ({ header, align: 'right' as const, width });
const DATE_COLUMN = { header: 'Ngày', width: '84px' };
const PATIENT_COLUMN = { header: 'Bệnh nhân', width: 'minmax(140px, 1.2fr)' };
const VACCINE_COLUMN = { header: 'Vắc-xin và mũi', width: 'minmax(150px, 1.3fr)' };

function Body({ report }: { report: VaccinationNotGivenReport }) {
  const { summary: s, reasons } = report;
  if (s.notGiven === 0 && s.administered === 0) return <EmptyState icon={Syringe} title="Chưa có mũi nào trong kỳ" description="Đổi kỳ, vắc-xin hoặc phạm vi chi nhánh." />;
  return (
    <>
      <ReportKpiStrip items={kpis(report)} ariaLabel="Số liệu không tiêm và phản ứng" />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ReportCard title="Lý do không tiêm" hint="Mũi">
          <ReportGridTable
            ariaLabel="Lý do không tiêm"
            columns={[{ header: 'Lý do', width: 'minmax(0, 2fr)' }, right('Trong gói'), right('Tiêm lẻ'), right('Tổng')]}
            rows={reasons.map((r) => [reasonLabel(r.reason), countOrDash(r.pack), countOrDash(r.single), countOrDash(r.total)])}
            footer={['Tổng cộng', countOrDash(sumBy(reasons, (r) => r.pack)), countOrDash(sumBy(reasons, (r) => r.single)), countOrDash(s.notGiven)]}
          />
        </ReportCard>
        <ReportCard title="Tình trạng sau tiêm" hint={s.earlyLeave > 0 ? `${formatCount(s.earlyLeave)} người về sớm hơn giờ theo dõi` : 'Mũi'}>
          <ReportGridTable
            ariaLabel="Tình trạng sau tiêm"
            columns={[{ header: 'Tình trạng', width: 'minmax(0, 2fr)' }, right('Mũi'), right('Tỷ lệ')]}
            rows={report.reactions.map((r) => [reactionRowLabel(r.reaction), countOrDash(r.doses), percentFixed(r.percent)])}
            footer={['Tổng cộng', countOrDash(s.administered), s.administered > 0 ? '100%' : '–']}
          />
        </ReportCard>
      </div>
      <ReportCard title="Danh sách không tiêm" hint={listHint(report.notGivenItems.length, s.notGiven)}>
        <ReportGridTable
          ariaLabel="Danh sách không tiêm"
          minWidth={960}
          columns={[DATE_COLUMN, PATIENT_COLUMN, VACCINE_COLUMN, { header: 'Hình thức', width: '104px' }, { header: 'Lý do', width: 'minmax(150px, 1.6fr)' }, { header: 'Tiền', width: '116px' }, right('Số tiền', '110px')]}
          rows={report.notGivenItems.map((i) => [
            formatDobDisplay(i.date),
            <TwoLineCell truncate={false} key="p" main={i.patientName} sub={i.patientCode} />,
            vaccineDose(i.vaccineName, i.doseNo),
            <BadgeCell key="k" badge={KIND_BADGE[i.kind]} />,
            <TwoLineCell truncate={false} key="r" main={reasonLabel(i.reason)} sub={i.note} />,
            <BadgeCell key="m" badge={MONEY_BADGE[i.money]} />,
            i.amount === null ? '–' : formatVndPlain(i.amount),
          ])}
          emptyText="Không có mũi nào không tiêm trong kỳ."
        />
      </ReportCard>
      <ReportCard title="Danh sách phản ứng sau tiêm" hint={listHint(report.reactionItems.length, s.mild + s.severe)}>
        <ReportGridTable
          ariaLabel="Danh sách phản ứng sau tiêm"
          minWidth={960}
          columns={[DATE_COLUMN, PATIENT_COLUMN, VACCINE_COLUMN, { header: 'Số lô', width: '120px' }, { header: 'Mức độ', width: '130px' }, { header: 'Mô tả', width: 'minmax(200px, 2fr)' }]}
          rows={report.reactionItems.map((i) => [
            formatDobDisplay(i.date),
            <TwoLineCell truncate={false} key="p" main={i.patientName} sub={i.patientCode} />,
            vaccineDose(i.vaccineName, i.doseNo),
            i.batchNo ?? '–',
            <BadgeCell key="r" badge={reactionBadge(i.reaction)} />,
            i.note ?? '–',
          ])}
          emptyText="Không ghi nhận phản ứng nào trong kỳ."
        />
      </ReportCard>
    </>
  );
}

/** Tab "Không tiêm và phản ứng": lý do không tiêm, tiền chờ hoàn của mũi lẻ đã thu, tình trạng sau tiêm. */
export function VaccinationNotGivenTab({ period, scope, vaccine, onReset }: { period: ReportPeriodState; scope: ReportScopeState; vaccine: VaccineFilterState; onReset: () => void }) {
  const buildPrint = useCallback((report: VaccinationNotGivenReport, ctx: PrintContext) => buildVaccinationNotGivenPrintSpec(report, { ...ctx, filterLines: vaccine.name ? [`Vắc-xin: ${vaccine.name}`] : [] }), [vaccine.name]);
  return (
    <PeriodReportTab<VaccinationNotGivenReport, VaccinationDoseParams>
      period={period}
      scope={scope}
      controls={<VaccineFilterField filter={vaccine} />}
      extraChips={vaccineChips(vaccine)}
      extraParams={{ vaccineId: vaccine.id }}
      onResetFilters={onReset}
      exportFile={exportVaccinationNotGiven}
      useReport={useVaccinationNotGivenQuery}
      buildPrint={buildPrint}
      errorMessage="Không tải được báo cáo không tiêm và phản ứng."
    >
      {(report) => <Body report={report} />}
    </PeriodReportTab>
  );
}
