import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ChartLineUp, Printer } from '@phosphor-icons/react';
import { usePrintJob } from '../../shared/print/usePrintJob';
import { Button } from '../../shared/ui/Button';
import { DataTable, type DataTableColumn } from '../../shared/ui/DataTable';
import { ErrorBanner } from '../../shared/ui/ErrorBanner';
import { ModalHeader } from '../../shared/ui/ModalHeader';
import { Skeleton } from '../../shared/ui/Skeleton';
import { isoToVietnamDateString } from '../appointment/schedule-grid.utils';
import { formatDay } from '../care-episode/pregnancy-view';
import { GrowthChartCard, GrowthLegend, GrowthSource } from './FetalGrowthCharts';
import { UltrasoundAttachmentsPaper } from './UltrasoundPaper';
import { GROWTH_CHART_KEYS, fetusNames, growthChart, growthScans, type GrowthScan } from './growth-chart-model';
import { BIOMETRY_LABELS, biometryText, biometryValue, percentileOf, weeksText, type BiometryKey } from './ultrasound-model';
import { usePregnancyUltrasoundsQuery } from './ultrasound.queries';

const TABLE_KEYS: readonly BiometryKey[] = ['BPD', 'HC', 'AC', 'FL', 'EFW'];

/** Biểu đồ tăng trưởng thai của cả thai kỳ. `current` là lần đang nhập, chưa duyệt. */
export function FetalGrowthDialog({ patient, careEpisodeId, gestationalDays, current, onClose }: { patient: { id: string; fullName: string; patientCode: string }; careEpisodeId: string; gestationalDays?: number | null; current?: GrowthScan; onClose: () => void }) {
  const query = usePregnancyUltrasoundsQuery(patient.id, careEpisodeId);
  const { job, print } = usePrintJob<GrowthScan[]>();
  const scans = growthScans(query.data, current);
  const names = fetusNames(scans);
  const charts = GROWTH_CHART_KEYS.map((key) => growthChart(key, scans));
  const age = gestationalDays ?? scans.at(-1)?.gestationalDays ?? null;
  const rows = [...scans].reverse().flatMap((s) => s.measurements.fetuses.map((fetus) => ({ id: `${s.itemId}-${fetus.name ?? ''}`, scan: s, fetus })));
  const columns: DataTableColumn<(typeof rows)[number]>[] = [
    { key: 'on', header: 'Ngày siêu âm', nowrap: true, cell: (r) => <span className="font-semibold">{formatDay(r.scan.on)}</span> },
    { key: 'age', header: 'Tuổi thai', nowrap: true, cell: (r) => weeksText(r.scan.gestationalDays) },
    ...(names.length > 1 ? [{ key: 'fetus', header: 'Thai', nowrap: true, cell: (r: (typeof rows)[number]) => r.fetus.name }] : []),
    ...TABLE_KEYS.map((key) => ({
      key,
      header: key === 'BPD' ? 'Lưỡng đỉnh' : key === 'FL' ? 'Xương đùi' : BIOMETRY_LABELS[key],
      nowrap: true,
      cell: (r: (typeof rows)[number]) => {
        const value = biometryValue(r.fetus, key);
        const side = percentileOf(key, r.scan.gestationalDays, value)?.side ?? 'NORMAL';
        return <span className={side === 'NORMAL' ? '' : 'font-semibold text-rose-700'}>{biometryText(key, value)}</span>;
      },
    })),
  ];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4" role="dialog" aria-modal="true" aria-label="Biểu đồ tăng trưởng thai">
      <div className="flex max-h-[94vh] w-full max-w-[1264px] flex-col rounded-lg bg-white shadow-xl">
        <div className="px-6 pt-6">
          <ModalHeader icon={ChartLineUp} title="Biểu đồ tăng trưởng thai" subtitle={[patient.fullName, patient.patientCode, age !== null && `Thai ${weeksText(age)}`].filter(Boolean).join(' · ')} onClose={onClose} />
        </div>
        <div className="scroll-hover min-h-0 flex-1 overflow-y-auto px-6 pb-2">
          {query.isError && <ErrorBanner error={query.error} message="Không tải được các lần siêu âm trước." onRetry={() => void query.refetch()} />}
          {query.isPending && <Skeleton className="h-96 w-full rounded-lg" />}
          {query.data && scans.length === 0 && <p className="py-12 text-center text-sm text-slate-600">Chưa có lần siêu âm nào có số đo tăng trưởng.</p>}
          {query.data && scans.length > 0 && (
            <div className="flex flex-col gap-4">
              <GrowthLegend series={charts[0]!.series} />
              <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                {charts.map((chart) => (
                  <GrowthChartCard key={chart.key} chart={chart} />
                ))}
                <section className="rounded-lg border border-slate-200 p-3.5">
                  <h3 className="mb-2 text-sm font-semibold text-slate-900">Cách đọc</h3>
                  <ul className="flex flex-col gap-1.5 text-sm text-slate-700">
                    <li>Đường đậm ở giữa: bách phân vị 50.</li>
                    <li>Nét liền: 10 và 90. Nét đứt: 5 và 95.</li>
                    <li>Chấm đỏ: ngoài khoảng 10 đến 90.</li>
                  </ul>
                </section>
              </div>
              <DataTable ariaLabel="Các lần siêu âm" columns={columns} rows={rows} getRowKey={(r) => r.id} minWidth={860} />
              <GrowthSource />
            </div>
          )}
        </div>
        <div className="flex justify-end gap-2 px-6 py-4">
          <Button type="button" variant="secondary" disabled={!query.data || scans.length === 0} onClick={() => print(scans)}>
            <Printer size={15} weight="bold" aria-hidden="true" />
            In
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Đóng
          </Button>
        </div>
      </div>
      {job && createPortal(<UltrasoundAttachmentsPaper key={job.key} subtitle={[patient.fullName, patient.patientCode, formatDay(isoToVietnamDateString(job.at))].join(' · ')} images={[]} scans={job.data} />, document.body)}
    </div>
  );
}
