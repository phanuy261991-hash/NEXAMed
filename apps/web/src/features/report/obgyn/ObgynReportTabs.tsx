import { useMemo, useState, type ReactNode } from 'react';
import type { ObgynGynecologyReport, ObgynPackReport, ObgynPregnancyReport, ObgynQualityReport } from '@nexamed/shared';
import { formatVndPlain } from '../../../shared/format/currency';
import { Button } from '../../../shared/ui/Button';
import { ReportKpiStrip } from '../../../shared/ui/ReportKpiStrip';
import type { ReportScopeState } from '../../branch/useReportScope';
import { SCREENING_METHOD_LABELS } from '../../gyn-care/screening-model';
import { formatCount } from '../operations/operations-model';
import { PeriodReportTab } from '../operations/PeriodReportTab';
import { ReportCard } from '../ReportCard';
import { ReportGridTable } from '../ReportGridTable';
import type { ReportPeriodState } from '../useReportPeriod';
import { PregnancyListDialog, ScreeningOverdueDialog } from './ObgynListDialogs';
import { PACK_NOTE, buildObgynGynecologyPrintSpec, buildObgynPacksPrintSpec, buildObgynPregnanciesPrintSpec, buildObgynQualityPrintSpec, deliveryRows, notBornNote } from './obgyn-print-builders';
import { OBGYN_PROCEDURE_LABELS, monthText, partPercentText, partText, percentText, type PregnancyListTarget } from './obgyn-report-model';
import { exportObgynGynecology, exportObgynPacks, exportObgynPregnancies, exportObgynQuality } from './obgyn-report.api';
import { useObgynGynecologyQuery, useObgynPacksQuery, useObgynPregnanciesQuery, useObgynQualityQuery } from './obgyn-report.queries';

interface TabProps {
  period: ReportPeriodState;
  scope: ReportScopeState;
  onReset: () => void;
}
const center = (header: string, width = 'minmax(90px, 1fr)') => ({ header, align: 'center' as const, width });
const right = (header: string, width = 'minmax(90px, 1fr)') => ({ header, align: 'right' as const, width });
const name = (header: string) => ({ header, width: 'minmax(160px, 2fr)' });
const strong = (value: string): ReactNode => <span className="font-semibold text-slate-900">{value}</span>;
const Note = ({ children }: { children: ReactNode }) => <p className="text-[13px] text-slate-600">{children}</p>;

/** Tab "Thai phụ": tính đến hôm nay, bấm vào con số để mở danh sách. */
export function PregnanciesTab({ period, scope, onReset }: TabProps) {
  const [target, setTarget] = useState<PregnancyListTarget | null>(null);
  const today = useMemo<ReportPeriodState>(() => ({ ...period, kind: 'custom', range: { from: period.today, to: period.today }, error: null }), [period]);
  const link = (count: number, next: PregnancyListTarget, label: string) =>
    count === 0 ? (
      '0'
    ) : (
      <button type="button" aria-label={`${label}: ${count}, mở danh sách`} className="font-semibold text-blue-700 hover:underline" onClick={() => setTarget(next)}>
        {formatCount(count)}
      </button>
    );
  return (
    <>
      <PeriodReportTab<ObgynPregnancyReport>
        period={today}
        snapshot
        scope={scope}
        onResetFilters={onReset}
        exportFile={exportObgynPregnancies}
        useReport={useObgynPregnanciesQuery}
        buildPrint={buildObgynPregnanciesPrintSpec}
        printSuspended={target !== null}
        errorMessage="Không tải được báo cáo thai phụ."
      >
        {({ summary: s, months }) => (
          <>
            <ReportKpiStrip
              ariaLabel="Số liệu thai phụ"
              items={[
                { label: 'Đang theo dõi', value: formatCount(s.total) },
                { label: 'Nguy cơ cao', value: formatCount(s.highRisk), tone: 'rose', onOpen: s.highRisk > 0 ? () => setTarget({ kind: 'HIGH_RISK' }) : undefined },
                { label: 'Quá hẹn khám thai', value: formatCount(s.overdue), tone: 'amber', onOpen: s.overdue > 0 ? () => setTarget({ kind: 'OVERDUE' }) : undefined },
                { label: 'Dự sinh trong 30 ngày', value: formatCount(s.dueSoon), tone: 'blue', onOpen: s.dueSoon > 0 ? () => setTarget({ kind: 'DUE_SOON' }) : undefined },
              ]}
            />
            <ReportCard title="Theo tháng dự sinh">
              <ReportGridTable
                ariaLabel="Thai phụ theo tháng dự sinh"
                minWidth={640}
                columns={[name('Tháng dự sinh'), center('Thai phụ'), center('Nguy cơ cao'), center('Quá hẹn khám'), { ...right('Thao tác', '110px'), headerNode: <span className="sr-only">Thao tác</span> }]}
                rows={months.map((m) => {
                  const month = m.month ?? 'NONE';
                  const label = monthText(m.month);
                  return [
                    strong(label),
                    formatCount(m.total),
                    link(m.highRisk, { kind: 'HIGH_RISK', month }, `${label}, nguy cơ cao`),
                    link(m.overdue, { kind: 'OVERDUE', month }, `${label}, quá hẹn khám`),
                    <Button key="open" type="button" variant="secondary" className="px-3 py-1.5 text-[13px]" aria-label={`Danh sách ${label}`} onClick={() => setTarget({ kind: 'ALL', month })}>
                      Danh sách
                    </Button>,
                  ];
                })}
                footer={['Tổng', formatCount(s.total), formatCount(s.highRisk), formatCount(s.overdue), '']}
                emptyText="Chưa có thai phụ đang theo dõi."
              />
            </ReportCard>
          </>
        )}
      </PeriodReportTab>
      {target && <PregnancyListDialog target={target} params={{ ...today.range, ...scope.selection }} onClose={() => setTarget(null)} />}
    </>
  );
}

export function QualityTab({ period, scope, onReset }: TabProps) {
  return (
    <PeriodReportTab<ObgynQualityReport> period={period} scope={scope} onResetFilters={onReset} exportFile={exportObgynQuality} useReport={useObgynQualityQuery} buildPrint={buildObgynQualityPrintSpec} errorMessage="Không tải được báo cáo chất lượng theo dõi.">
      {(r) => {
        const s = r.summary;
        return (
          <>
            <ReportKpiStrip
              ariaLabel="Số liệu chất lượng theo dõi"
              items={[
                { label: 'Thai kỳ kết thúc', value: formatCount(s.ended) },
                { label: 'Đã sinh', value: formatCount(s.births) },
                { label: 'Khám đủ mốc', value: partPercentText(s.fullMilestones, s.births) },
                { label: 'Khám lại sau sinh', value: partPercentText(s.postpartumReturn, s.births) },
              ]}
            />
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <ReportCard title="Khám đủ mốc trước sinh">
                <ReportGridTable ariaLabel="Khám đủ mốc trước sinh" columns={[name('Mốc'), center('Đã làm'), right('Tỷ lệ', '70px')]} rows={r.milestones.map((m) => [strong(m.name), partText(m.done, m.eligible), percentText(m.done, m.eligible)])} emptyText="Chưa bật mốc khám thai nào." />
              </ReportCard>
              <ReportCard title="Kết quả sinh">
                <ReportGridTable ariaLabel="Kết quả sinh" columns={[name('Kết quả'), center('Số ca'), right('Tỷ lệ', '70px')]} rows={deliveryRows(r).map(([label, count]) => [strong(label), formatCount(count), percentText(count, s.births)])} />
              </ReportCard>
            </div>
            {notBornNote(r) && <Note>{notBornNote(r)}</Note>}
          </>
        );
      }}
    </PeriodReportTab>
  );
}

export function GynecologyTab({ period, scope, onReset }: TabProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PeriodReportTab<ObgynGynecologyReport> period={period} scope={scope} onResetFilters={onReset} exportFile={exportObgynGynecology} useReport={useObgynGynecologyQuery} buildPrint={buildObgynGynecologyPrintSpec} printSuspended={open} errorMessage="Không tải được báo cáo phụ khoa.">
        {(r) => {
          const s = r.summary;
          return (
            <>
              <ReportKpiStrip
                ariaLabel="Số liệu phụ khoa"
                items={[
                  { label: 'Đã tầm soát', value: formatCount(s.screened) },
                  { label: 'Kết quả bất thường', value: formatCount(s.abnormal), tone: 'rose' },
                  { label: 'Quá hạn tầm soát lại', value: formatCount(s.overdue), tone: 'amber', sub: 'Tính đến hôm nay' },
                  { label: 'Thủ thuật', value: formatCount(s.procedures), sub: 'Không gồm mũi tiêm' },
                ]}
              />
              <div className="grid items-start gap-4 lg:grid-cols-2">
                <ReportCard title="Tầm soát cổ tử cung">
                  <ReportGridTable ariaLabel="Tầm soát cổ tử cung" columns={[name('Cách làm'), center('Số lần'), center('Bất thường')]} rows={r.screenings.map((x) => [strong(SCREENING_METHOD_LABELS[x.method]), formatCount(x.count), formatCount(x.abnormal)])} emptyText="Chưa tầm soát lần nào trong kỳ." />
                  {s.overdue > 0 && (
                    <div className="px-4 py-3">
                      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
                        Danh sách quá hạn ({formatCount(s.overdue)})
                      </Button>
                    </div>
                  )}
                </ReportCard>
                <ReportCard title="Thủ thuật và tránh thai">
                  <ReportGridTable ariaLabel="Thủ thuật và tránh thai" columns={[name('Loại'), center('Số lần')]} rows={r.procedures.map((x) => [strong(OBGYN_PROCEDURE_LABELS[x.kind]), formatCount(x.count)])} emptyText="Chưa có thủ thuật nào trong kỳ." />
                </ReportCard>
              </div>
            </>
          );
        }}
      </PeriodReportTab>
      {open && <ScreeningOverdueDialog params={{ from: period.today, to: period.today, ...scope.selection }} onClose={() => setOpen(false)} />}
    </>
  );
}

export function PacksTab({ period, scope, onReset }: TabProps) {
  return (
    <PeriodReportTab<ObgynPackReport> period={period} scope={scope} onResetFilters={onReset} exportFile={exportObgynPacks} useReport={useObgynPacksQuery} buildPrint={buildObgynPacksPrintSpec} errorMessage="Không tải được báo cáo gói thai sản.">
      {({ summary: s, packs }) => {
        const cells = (p: ObgynPackReport['summary']) => [formatCount(p.sold), formatVndPlain(p.collected), partText(p.usedTurns, p.totalTurns), formatVndPlain(p.remaining), formatVndPlain(p.refunded)];
        return (
          <>
            <ReportKpiStrip
              ariaLabel="Số liệu gói thai sản"
              items={[
                { label: 'Gói đã bán', value: formatCount(s.sold) },
                { label: 'Đã thu', value: formatVndPlain(s.collected), tone: 'green' },
                { label: 'Còn phải phục vụ', value: formatVndPlain(s.remaining), tone: 'amber' },
                { label: 'Đã hoàn', value: formatVndPlain(s.refunded), tone: 'rose' },
              ]}
            />
            <ReportCard title="Theo gói">
              <ReportGridTable
                ariaLabel="Theo gói"
                minWidth={760}
                columns={[name('Gói'), center('Đã bán'), right('Đã thu', 'minmax(110px, 1.2fr)'), center('Lượt đã dùng', 'minmax(110px, 1fr)'), right('Còn phải phục vụ', 'minmax(130px, 1.2fr)'), right('Đã hoàn', 'minmax(110px, 1.2fr)')]}
                rows={packs.map((p) => [strong(p.name), ...cells(p)])}
                footer={['Tổng', ...cells(s)]}
                emptyText="Không có gói nào trong kỳ."
              />
            </ReportCard>
            <Note>{PACK_NOTE}</Note>
          </>
        );
      }}
    </PeriodReportTab>
  );
}
